<# =============================================================================
   DuksanBI Windows 운영서버 최초 1회 구축 스크립트 (01_setup_windows_prod.ps1)
   실행 방법 (관리자 권한 PowerShell - 파일 실행 또는 전체 붙여넣기 모두 지원):
     cd C:\DuksanBI
     powershell -ExecutionPolicy Bypass -File .\deploy\01_setup_windows_prod.ps1
============================================================================= #>

& {
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    $OutputEncoding = [System.Text.Encoding]::UTF8
    $ErrorActionPreference = "Stop"
    try { Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force -ErrorAction SilentlyContinue } catch {}

    $ProjectRoot = if ($PSScriptRoot) {
        Split-Path -Parent $PSScriptRoot
    } elseif (Test-Path ".\package.json") {
        (Get-Location).Path
    } elseif (Test-Path "C:\DuksanBI\package.json") {
        "C:\DuksanBI"
    } else {
        throw "DuksanBI 프로젝트 폴더(C:\DuksanBI)를 찾을 수 없습니다. 먼저 git clone 후 해당 폴더에서 실행해 주세요."
    }

    Set-Location $ProjectRoot

    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "  DuksanBI Windows 운영서버 초기 구축을 시작합니다" -ForegroundColor Cyan
    Write-Host "  경로: $ProjectRoot" -ForegroundColor Cyan
    Write-Host "==========================================================" -ForegroundColor Cyan

    # 1. Node.js 및 Git 설치 확인
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        throw "Node.js(LTS 20 이상)가 설치되어 있지 않습니다. https://nodejs.org 에서 먼저 설치해 주세요."
    }
    if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
        throw "Git이 설치되어 있지 않습니다. https://git-scm.com 에서 먼저 설치해 주세요."
    }
    Write-Host "[1/7] Node $(node -v) / Git 확인 완료" -ForegroundColor Green

    # 2. .env 파일 확인 (.env가 없으면 템플릿으로부터 복사 후 안내)
    if (-not (Test-Path "$ProjectRoot\.env")) {
        Copy-Item "$ProjectRoot\.env.production.example" "$ProjectRoot\.env"
        Write-Host ""
        Write-Host "[주의] .env 파일이 생성되었습니다! $ProjectRoot\.env 파일을 열어" -ForegroundColor Yellow
        Write-Host "       DATABASE_URL(운영 DB 비밀번호)과 AUTH_SECRET(32자 이상 난수)을 입력한 뒤" -ForegroundColor Yellow
        Write-Host "       다시 이 스크립트를 실행해 주세요." -ForegroundColor Yellow
        notepad "$ProjectRoot\.env"
        return
    }
    Write-Host "[2/7] 운영 .env 설정 파일 확인 완료" -ForegroundColor Green

    # 3. 로그 폴더 생성 및 PM2 전역 설치
    New-Item -ItemType Directory -Force -Path "$ProjectRoot\logs" | Out-Null
    if (-not (Get-Command pm2.cmd -ErrorAction SilentlyContinue)) {
        Write-Host "[3/7] PM2 프로세스 매니저 전역 설치 중..." -ForegroundColor Cyan
        npm.cmd install -g pm2
        if ($LASTEXITCODE -ne 0) { throw "PM2 전역 설치 실패" }
    } else {
        Write-Host "[3/7] PM2 설치 확인 완료" -ForegroundColor Green
    }

    # 4. 의존성 설치 및 Prisma 클라이언트 생성 (기존 실행 중인 PM2/Node DLL 잠금 해제 후 설치)
    Write-Host "[4/7] 패키지 설치(npm ci) 및 Prisma Client 생성 중..." -ForegroundColor Cyan
    try { pm2.cmd stop ecosystem.config.cjs | Out-Null; Start-Sleep -Seconds 2 } catch {}
    npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw "npm ci 실패" }
    npx.cmd prisma generate
    if ($LASTEXITCODE -ne 0) { throw "prisma generate 실패" }
    $LockHash = (Get-FileHash (Join-Path $ProjectRoot "package-lock.json") -Algorithm SHA256).Hash
    Set-Content -Path (Join-Path $ProjectRoot "node_modules\.duksanbi-lock.sha256") -Value $LockHash -Encoding ASCII -NoNewline

    # 5. 초기 Slot A 배포 산출물 준비 (선빌드 패키지 우선 사용, 없으면 직접 빌드)
    Write-Host "[5/7] 초기 Blue-Green 슬롯(Slot A) 준비 중..." -ForegroundColor Cyan
    $UsePrebuilt = $false
    if (Test-Path ".\scripts\prebuilt-bundle.mjs") {
        node .\scripts\prebuilt-bundle.mjs verify
        if ($LASTEXITCODE -eq 0) { $UsePrebuilt = $true }
    }
    if ($UsePrebuilt) {
        node .\scripts\prebuilt-bundle.mjs prepare-slot a
        if ($LASTEXITCODE -ne 0) { throw "Slot A 선빌드 준비 실패" }
    } else {
        npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw "프로덕션 빌드(npm run build) 실패" }
        node .\scripts\prebuilt-bundle.mjs prepare-slot a --from-local
        if ($LASTEXITCODE -ne 0) { throw "Slot A 로컬 빌드 준비 실패" }
    }
    node .\scripts\prebuilt-bundle.mjs activate-slot a

    # 6. 무중단 게이트웨이(:3000/:3001) + Slot A 워커(:3100/:3101) 기동 및 저장
    Write-Host "[6/7] 무중단 게이트웨이(:3000/:3001) 및 Slot A 서비스 기동 중..." -ForegroundColor Cyan
    pm2.cmd startOrRestart ecosystem.config.cjs --only "duksanbi-gateway,duksanbi-user-a,duksanbi-admin-a" --update-env
    if ($LASTEXITCODE -ne 0) { throw "pm2 startOrRestart 실패" }
    node .\scripts\prebuilt-bundle.mjs wait-slot-healthy a
    if ($LASTEXITCODE -ne 0) { throw "초기 Slot A 기동 헬스체크 실패" }
    pm2.cmd save
    if ($LASTEXITCODE -ne 0) { throw "pm2 save 실패" }

    # 7. Windows 방화벽 규칙 및 재부팅 자동 시작(작업 스케줄러) 등록 (관리자 권한 시)
    $IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if ($IsAdmin) {
        Write-Host "[7/7] Windows 방화벽(3000/3001) 및 서버 재부팅 자동 기동 스케줄러 등록 중..." -ForegroundColor Cyan

        if (-not (Get-NetFirewallRule -DisplayName "DuksanBI User Portal (3000)" -ErrorAction SilentlyContinue)) {
            New-NetFirewallRule -DisplayName "DuksanBI User Portal (3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow | Out-Null
        }
        if (-not (Get-NetFirewallRule -DisplayName "DuksanBI Admin Portal (3001 - Private)" -ErrorAction SilentlyContinue)) {
            New-NetFirewallRule -DisplayName "DuksanBI Admin Portal (3001 - Private)" -Direction Inbound -Protocol TCP -LocalPort 3001 -Profile Domain,Private -Action Allow | Out-Null
        }

        $Pm2Cmd = (Get-Command pm2.cmd -ErrorAction SilentlyContinue).Source
        if (-not $Pm2Cmd) { $Pm2Cmd = "pm2.cmd" }
        $Action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$Pm2Cmd`" resurrect" -WorkingDirectory $ProjectRoot
        $Trigger = New-ScheduledTaskTrigger -AtStartup
        Register-ScheduledTask -TaskName "DuksanBI_PM2_AutoResurrect" -Action $Action -Trigger $Trigger -Description "Windows 재부팅 시 DuksanBI(3000/3001) PM2 프로세스 자동 복구." -Force | Out-Null
        Write-Host "      방화벽 및 재부팅 자동 복구 작업(DuksanBI_PM2_AutoResurrect) 등록 완료!" -ForegroundColor Green
    } else {
        Write-Host "[7/7] (참고) 관리자 권한 PowerShell이 아니므로 방화벽/재부팅 스케줄러 등록은 건너뛰었습니다." -ForegroundColor Yellow
    }

    Write-Host ""
    pm2.cmd status
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "  DuksanBI 운영서버 초기 구축이 완료되었습니다!" -ForegroundColor Green
    Write-Host "  - 사용자 포털: http://localhost:3000" -ForegroundColor White
    Write-Host "  - 관리자 포털: http://localhost:3001" -ForegroundColor White
    Write-Host "==========================================================" -ForegroundColor Green
}


