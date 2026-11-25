<# =============================================================================
   DuksanBI Windows 운영서버 원클릭 업데이트 배포 스크립트 (02_deploy_prod_update.ps1)
   - GitHub main 브랜치의 최신 검증 코드를 받아 빌드 성공 시에만 PM2를 재시작합니다.
   - 빌드 도중 오류가 발생하면 기존 운영 중인 서비스(:3000/:3001)는 중단되지 않습니다.

   실행 방법 (파일 실행 또는 PowerShell 창에 전체 붙여넣기 모두 지원):
     cd C:\DuksanBI
     powershell -ExecutionPolicy Bypass -File .\deploy\02_deploy_prod_update.ps1
============================================================================= #>

& {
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

    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "  DuksanBI 운영서버 배포(main 브랜치 동기화) 시작" -ForegroundColor Cyan
    Write-Host "  경로: $ProjectRoot" -ForegroundColor Cyan
    Write-Host "  시각: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" -ForegroundColor Cyan
    Write-Host "==========================================================" -ForegroundColor Cyan

    # 1. 최신 코드 가져오기 (main 브랜치)
    Write-Host "[1/4] GitHub origin/main 최신 코드 동기화 중..." -ForegroundColor Cyan
    git fetch origin main
    if ($LASTEXITCODE -ne 0) { throw "git fetch 실패" }
    git checkout main
    if ($LASTEXITCODE -ne 0) { throw "git checkout main 실패" }
    git pull --ff-only origin main
    if ($LASTEXITCODE -ne 0) { throw "git pull --ff-only 실패 (로컬 수정 사항이 있는지 'git status'로 확인해 주세요)" }

    # 2. 패키지 동기화 및 Prisma 클라이언트 갱신
    #    Windows에서는 실행 중인 Node(PM2) 프로세스가 next-swc.win32-x64-msvc.node 네이티브 DLL을 점유하므로,
    #    package-lock.json 변경 시(또는 최초/불완전 설치 상태)에만 PM2를 잠시 중지 후 npm ci를 수행하고,
    #    패키지 변경이 없을 때는 npm ci를 건너뛰어 무중단으로 빠르게 빌드합니다.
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
            Write-Host "[2/4] 패키지 변경(또는 초기 동기화) 감지 — Windows DLL 잠금 해제를 위해 PM2 앱을 잠시 중지합니다..." -ForegroundColor Yellow
            try { pm2.cmd stop ecosystem.config.cjs | Out-Null } catch {}
            $Pm2WasStopped = $true
            Start-Sleep -Seconds 2

            # PM2 외에 C:\DuksanBI 경로의 잔존 node.exe가 .node DLL을 잡고 있는 경우 안전 종료
            try {
                $EscapedRoot = [Regex]::Escape($ProjectRoot)
                Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
                    Where-Object { $_.CommandLine -match $EscapedRoot -and $_.CommandLine -notmatch "pm2" } |
                    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
                Start-Sleep -Seconds 1
            } catch {}

            Write-Host "      패키지 클린 설치(npm ci) 및 Prisma Client 생성 중..." -ForegroundColor Cyan
            npm.cmd ci
            if ($LASTEXITCODE -ne 0) { throw "npm ci 패키지 설치 실패" }
            npx.cmd prisma generate
            if ($LASTEXITCODE -ne 0) { throw "prisma generate 실패" }
            Set-Content -Path $LockHashFile -Value $CurrentLockHash -Encoding ASCII -NoNewline
        } else {
            Write-Host "[2/4] package-lock.json 변경 없음 — npm ci 건너뛰고 Prisma Client만 점검합니다..." -ForegroundColor Green
            npx.cmd prisma generate
            if ($LASTEXITCODE -ne 0) { throw "prisma generate 실패" }
        }

        # 3. 프로덕션 빌드 (실패 시 스크립트 즉시 중단 -> 기존 서비스 보호)
        Write-Host "[3/4] 프로덕션 빌드 실행 중 (.next / .next-admin)..." -ForegroundColor Cyan
        npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw "프로덕션 빌드(npm run build) 실패" }

        # 4. PM2 프로세스 기동/재기동
        Write-Host "[4/4] PM2 운영 서비스 기동/재기동 중..." -ForegroundColor Cyan
        pm2.cmd startOrRestart ecosystem.config.cjs --update-env
        if ($LASTEXITCODE -ne 0) { throw "pm2 startOrRestart 실패" }
        $Pm2WasStopped = $false
        pm2.cmd save
        if ($LASTEXITCODE -ne 0) { throw "pm2 save 실패" }
    } finally {
        if ($Pm2WasStopped) {
            Write-Host "[복구] 작업 중단으로 인해 중지되었던 PM2 서비스를 다시 기동합니다..." -ForegroundColor Yellow
            try { pm2.cmd startOrRestart ecosystem.config.cjs --update-env } catch {}
        }
    }

    Write-Host ""
    pm2.cmd status
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "  배포가 정상 완료되었습니다! ($(git rev-parse --short HEAD))" -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green
}


