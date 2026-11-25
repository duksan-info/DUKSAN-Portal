<# =============================================================================
   DuksanBI Windows 운영서버 원클릭 고속 업데이트 배포 스크립트 (02_deploy_prod_update.ps1)
   - 개발 PC에서 미리 빌드된 패키지(deploy/prebuilt-dist.tar.gz)가 일치하면
     운영서버 빌드 없이 스테이징 압축 해제 후 1초 내외 폴더 교체만으로 고속 반영합니다.
   - 만약 선빌드 패키지 없이 소스만 수정된 경우 자동으로 서버 빌드로 폴백(Fallback)합니다.

   실행 방법 (파일 실행 또는 PowerShell 창에 전체 붙여넣기 모두 지원):
     cd C:\DuksanBI
     powershell -ExecutionPolicy Bypass -File .\deploy\02_deploy_prod_update.ps1
============================================================================= #>

param(
    [switch]$ForceBuild
)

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
        throw "DuksanBI 프로젝트 폴더(C:\DuksanBI)를 찾을 수 없습니다. 실제 설치된 폴더로 'cd' 이동 후 다시 실행해 주세요."
    }

    Set-Location $ProjectRoot
    $StartTime = Get-Date

    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "  DuksanBI 운영서버 고속 배포(main 브랜치 동기화) 시작" -ForegroundColor Cyan
    Write-Host "  경로: $ProjectRoot" -ForegroundColor Cyan
    Write-Host "  시각: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" -ForegroundColor Cyan
    Write-Host "==========================================================" -ForegroundColor Cyan

    # 1. 최신 코드 및 선빌드 아티팩트 가져오기 (PM2 온라인 유지)
    Write-Host "[1/4] GitHub origin/main 최신 릴리즈 동기화 중..." -ForegroundColor Cyan
    git fetch origin main
    if ($LASTEXITCODE -ne 0) { throw "git fetch 실패" }
    git checkout main
    if ($LASTEXITCODE -ne 0) { throw "git checkout main 실패" }
    git pull --ff-only origin main
    if ($LASTEXITCODE -ne 0) { throw "git pull --ff-only 실패 (로컬 수정 사항이 있는지 'git status'로 확인해 주세요)" }

    # 2. package-lock.json 변경 여부 점검 (변경 없으면 npm ci 생략 -> PM2 온라인 유지)
    $LockHashFile = Join-Path $ProjectRoot "node_modules\.duksanbi-lock.sha256"
    $CurrentLockHash = (Get-FileHash (Join-Path $ProjectRoot "package-lock.json") -Algorithm SHA256).Hash
    $SavedLockHash = if (Test-Path $LockHashFile) { (Get-Content $LockHashFile -Raw).Trim() } else { "" }

    $NeedCleanInstall = ($CurrentLockHash -ne $SavedLockHash) -or
                        (-not (Test-Path (Join-Path $ProjectRoot "node_modules\next\package.json"))) -or
                        (-not (Test-Path (Join-Path $ProjectRoot "node_modules\@next\swc-win32-x64-msvc\next-swc.win32-x64-msvc.node"))) -or
                        (-not (Test-Path (Join-Path $ProjectRoot "node_modules\@prisma\client\package.json")))

    $Pm2WasStopped = $false
    try {
        if ($NeedCleanInstall) {
            Write-Host "[2/4] 신규 패키지 변경 감지 - Windows DLL 잠금 해제를 위해 PM2를 잠시 중지 후 설치합니다..." -ForegroundColor Yellow
            try { pm2.cmd stop ecosystem.config.cjs | Out-Null } catch {}
            $Pm2WasStopped = $true
            Start-Sleep -Seconds 2

            try {
                $EscapedRoot = [Regex]::Escape($ProjectRoot)
                Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
                    Where-Object { $_.CommandLine -match $EscapedRoot -and $_.CommandLine -notmatch "pm2" } |
                    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
                Start-Sleep -Seconds 1
            } catch {}

            npm.cmd ci
            if ($LASTEXITCODE -ne 0) { throw "npm ci 패키지 설치 실패" }
            Set-Content -Path $LockHashFile -Value $CurrentLockHash -Encoding ASCII -NoNewline
        } else {
            Write-Host "[2/4] package-lock.json 변경 없음 - 패키지 설치(npm ci) 생략 (서비스 무중단 유지)" -ForegroundColor Green
        }

        # 3. 선빌드 패키지 무결성 확인 -> 일치 시 빌드 없이 스테이징 압축 해제 (PM2 온라인 유지)
        $UsePrebuilt = $false
        if (-not $ForceBuild -and (Test-Path ".\scripts\prebuilt-bundle.mjs")) {
            node .\scripts\prebuilt-bundle.mjs verify
            if ($LASTEXITCODE -eq 0) {
                $UsePrebuilt = $true
            }
        }

        if ($UsePrebuilt) {
            Write-Host "[3/4] 개발 PC 선빌드 패키지 적용 중 (운영서버 빌드 생략 - 스테이징 준비)..." -ForegroundColor Cyan
            node .\scripts\prebuilt-bundle.mjs unpack-stage
            if ($LASTEXITCODE -ne 0) { throw "선빌드 패키지 스테이징 압축 해제 실패" }

            Write-Host "[4/4] 빌드 폴더 고속 교체 및 PM2 서비스 재기동 중..." -ForegroundColor Cyan
            if (-not $Pm2WasStopped) {
                try { pm2.cmd stop ecosystem.config.cjs | Out-Null } catch {}
                $Pm2WasStopped = $true
            }
            node .\scripts\prebuilt-bundle.mjs swap
            if ($LASTEXITCODE -ne 0) { throw "빌드 폴더 교체(swap) 실패" }

            pm2.cmd startOrRestart ecosystem.config.cjs --update-env
            if ($LASTEXITCODE -ne 0) { throw "pm2 startOrRestart 실패" }
            $Pm2WasStopped = $false

            node .\scripts\prebuilt-bundle.mjs cleanup
            pm2.cmd save
            if ($LASTEXITCODE -ne 0) { throw "pm2 save 실패" }
        } else {
            Write-Host "[3/4] 선빌드 패키지가 없거나 강제 빌드 모드 - 운영서버에서 직접 빌드를 수행합니다..." -ForegroundColor Yellow
            npx.cmd prisma generate
            if ($LASTEXITCODE -ne 0) { throw "prisma generate 실패" }
            npm.cmd run build
            if ($LASTEXITCODE -ne 0) { throw "프로덕션 빌드(npm run build) 실패" }

            Write-Host "[4/4] PM2 운영 서비스 기동/재기동 중..." -ForegroundColor Cyan
            pm2.cmd startOrRestart ecosystem.config.cjs --update-env
            if ($LASTEXITCODE -ne 0) { throw "pm2 startOrRestart 실패" }
            $Pm2WasStopped = $false
            pm2.cmd save
            if ($LASTEXITCODE -ne 0) { throw "pm2 save 실패" }
        }
    } finally {
        if ($Pm2WasStopped) {
            Write-Host "[복구] 작업 중단으로 인해 중지되었던 PM2 서비스를 다시 기동합니다..." -ForegroundColor Yellow
            try { pm2.cmd startOrRestart ecosystem.config.cjs --update-env } catch {}
        }
    }

    $ElapsedSec = [math]::Round(((Get-Date) - $StartTime).TotalSeconds, 1)
    Write-Host ""
    pm2.cmd status
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "  배포가 정상 완료되었습니다! ($(git rev-parse --short HEAD), 소요시간: ${ElapsedSec}초)" -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green
}
