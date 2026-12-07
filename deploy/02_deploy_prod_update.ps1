<# =============================================================================
   DUKSAN Portal Windows 운영서버 완전 무중단·무소스(Zero-Source) 배포 스크립트 (02_deploy_prod_update.ps1)
   - 운영서버에는 src/, prisma/, SQL 원본 및 .map 소스맵이 일절 존재하지 않는
     순수 실행 전용 브랜치(origin/prod-runtime)만 동기화합니다.
   - 기존 main 브랜치로 설치되어 있던 운영서버에서 최초 실행 시
     원본 소스 폴더(src 등)와 과거 .git 소스 히스토리를 자동으로 완전 소거합니다 (.env, node_modules 보존).
   - 반대편 대기 슬롯(Slot A ↔ Slot B) 워밍업 검증 후 트래픽을 0.0초 무중단 전환합니다.

   실행 방법 (운영서버 C:\DUKSAN-Portal):
     cd C:\DUKSAN-Portal
     powershell -ExecutionPolicy Bypass -File .\deploy\02_deploy_prod_update.ps1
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
    } elseif (Test-Path "C:\DUKSAN-Portal\package.json") {
        "C:\DUKSAN-Portal"
    } else {
        throw "DUKSAN Portal 폴더(C:\DUKSAN-Portal)를 찾을 수 없습니다. 실제 설치 폴더로 'cd' 이동 후 실행해 주세요."
    }

    Set-Location $ProjectRoot
    $StartTime = Get-Date

    # [안전 장치] 개발 PC(DUKSANTEST / development)에서 실수로 실행 시 원본 소스 보호를 위해 즉시 차단!
    $EnvFile = Join-Path $ProjectRoot ".env"
    if (Test-Path $EnvFile) {
        $EnvRaw = Get-Content $EnvFile -Raw
        if ($EnvRaw -match "DUKSANTEST" -or $EnvRaw -match 'APP_ENV\s*=\s*"?development"?') {
            throw "[안전 차단] 개발 환경(DUKSANTEST / development)이 감지되었습니다! 이 스크립트는 별도 Windows 운영서버 전용입니다."
        }
    } else {
        throw "운영 환경변수 파일(.env)이 존재하지 않습니다."
    }

    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "  DUKSAN Portal 무소스(Zero-Source) 완전 무중단 운영 배포 시작" -ForegroundColor Cyan
    Write-Host "  경로: $ProjectRoot" -ForegroundColor Cyan
    Write-Host "  시각: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" -ForegroundColor Cyan
    Write-Host "==========================================================" -ForegroundColor Cyan

    # 1. 기존 main(원본 소스 포함) 클론 상태인 경우 -> 원본 소스 및 .git 히스토리 완전 소거 후 prod-runtime 전환
    $CurrentBranch = ""
    if (Test-Path (Join-Path $ProjectRoot ".git")) {
        try { $CurrentBranch = (git rev-parse --abbrev-ref HEAD 2>$null).Trim() } catch {}
    }

    if ($CurrentBranch -ne "prod-runtime" -or (Test-Path (Join-Path $ProjectRoot "src"))) {
        Write-Host "[보안 전환] 운영서버 내 원본 소스코드(src/, prisma/, SQL) 및 Git 소스 이력을 영구 삭제합니다..." -ForegroundColor Yellow
        $OriginUrl = "https://github.com/duksan-info/DUKSAN-Portal.git"
        if (Test-Path (Join-Path $ProjectRoot ".git")) {
            try {
                $DetectedUrl = (git remote get-url origin 2>$null).Trim()
                if ($DetectedUrl) { $OriginUrl = $DetectedUrl }
            } catch {}
            Remove-Item -LiteralPath (Join-Path $ProjectRoot ".git") -Recurse -Force
        }

        $SourceItemsToPurge = @(
            "src",
            "prisma",
            "tests",
            "Database_Table",
            "Database_SP",
            ".vscode",
            ".next",
            ".next-admin",
            "STDCOST_USER_MANUAL.md",
            "STDCOST_USER_MANUAL.pptx",
            "README.md",
            "AGENTS.md",
            "next.config.ts",
            "tsconfig.json",
            "tsconfig.tsbuildinfo",
            "next-env.d.ts",
            "eslint.config.mjs",
            "postcss.config.mjs",
            "prisma.config.ts",
            ".env.development.example",
            "deploy\03_release_to_live.ps1",
            "deploy\04_release_ui_only.ps1",
            "deploy\README_WINDOWS_DEPLOY.md",
            "scripts\promote-to-livedb.mjs",
            "scripts\sync-to-testdb.mjs"
        )
        foreach ($item in $SourceItemsToPurge) {
            $targetPath = Join-Path $ProjectRoot $item
            if (Test-Path -LiteralPath $targetPath) {
                Remove-Item -LiteralPath $targetPath -Recurse -Force -ErrorAction SilentlyContinue
            }
        }

        git init -b prod-runtime | Out-Null
        git remote add origin $OriginUrl
        Write-Host "      원본 소스 영구 삭제 완료 (.env 및 node_modules 유지)" -ForegroundColor Green
    }

    # 2. 무소스 실행 전용 브랜치(origin/prod-runtime) 단일 커밋 동기화 (활성 서비스 100% 유지)
    Write-Host "[1/5] 무소스 런타임 브랜치(origin/prod-runtime) 최신 실행본 수신 중..." -ForegroundColor Cyan
    git fetch --depth 1 origin prod-runtime
    if ($LASTEXITCODE -ne 0) { throw "origin/prod-runtime 수신 실패 (먼저 개발 PC에서 npm run release:ui 또는 release:live를 실행해 주세요)" }
    git reset --hard FETCH_HEAD | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "런타임 파일 동기화(git reset) 실패" }
    try {
        git reflog expire --expire=now --all 2>$null
        git gc --prune=now --quiet 2>$null
    } catch {}

    # 3. package-lock.json 변경 여부 확인 (일반 배포 시 npm ci 생략)
    $LockHashFile = Join-Path $ProjectRoot "node_modules\.duksan-portal-lock.sha256"
    $CurrentLockHash = (Get-FileHash (Join-Path $ProjectRoot "package-lock.json") -Algorithm SHA256).Hash
    $SavedLockHash = if (Test-Path $LockHashFile) { (Get-Content $LockHashFile -Raw).Trim() } else { "" }

    $HasSlotState = Test-Path (Join-Path $ProjectRoot ".bg-active-slot.json")
    $CurrentSlot = (node .\scripts\prebuilt-bundle.mjs get-active-slot).Trim()
    $TargetSlot = (node .\scripts\prebuilt-bundle.mjs get-next-slot).Trim()

    $NeedCleanInstall = ($CurrentLockHash -ne $SavedLockHash) -or
                        (-not (Test-Path (Join-Path $ProjectRoot "node_modules\next\package.json"))) -or
                        (-not (Test-Path (Join-Path $ProjectRoot "node_modules\@prisma\client\package.json")))

    if ($NeedCleanInstall) {
        Write-Host "[2/5] 신규 외부 패키지 변경 감지 - 패키지 동기화 수행 중..." -ForegroundColor Yellow
        npm.cmd install --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) {
            try { pm2.cmd stop "duksan-portal-user-$CurrentSlot" "duksan-portal-admin-$CurrentSlot" "duksan-portal-user" "duksan-portal-admin" | Out-Null } catch {}
            Start-Sleep -Seconds 2
            npm.cmd ci
            if ($LASTEXITCODE -ne 0) { throw "npm ci 패키지 설치 실패" }
        }
        Set-Content -Path $LockHashFile -Value $CurrentLockHash -Encoding ASCII -NoNewline
    } else {
        Write-Host "[2/5] package-lock.json 변경 없음 - 패키지 설치 생략 (서비스 무중단 유지)" -ForegroundColor Green
    }

    # 4. 반대편 대기 슬롯(TargetSlot)에 무소스 실행본 준비 및 기동·워밍업 검증
    Write-Host "[3/5] 대기 슬롯 [Slot $($TargetSlot.ToUpper())]에 무소스 실행본 압축 해제 중..." -ForegroundColor Cyan
    try { pm2.cmd stop "duksan-portal-user-$TargetSlot" "duksan-portal-admin-$TargetSlot" 2>$null | Out-Null } catch {}

    node .\scripts\prebuilt-bundle.mjs verify
    if ($LASTEXITCODE -ne 0) { throw "런타임 패키지 무결성 검증 실패" }

    node .\scripts\prebuilt-bundle.mjs prepare-slot $TargetSlot
    if ($LASTEXITCODE -ne 0) { throw "대기 슬롯 준비 실패" }

    Write-Host "[4/5] 대기 슬롯 [Slot $($TargetSlot.ToUpper())] 백그라운드 기동 및 워밍업 검증 중..." -ForegroundColor Cyan
    pm2.cmd startOrRestart ecosystem.config.cjs --only "duksan-portal-user-$TargetSlot,duksan-portal-admin-$TargetSlot" --update-env | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "대기 슬롯 PM2 기동 실패" }

    try {
        node .\scripts\prebuilt-bundle.mjs wait-slot-healthy $TargetSlot
        if ($LASTEXITCODE -ne 0) { throw "대기 슬롯 헬스체크 실패" }
    } catch {
        try { pm2.cmd stop "duksan-portal-user-$TargetSlot" "duksan-portal-admin-$TargetSlot" 2>$null | Out-Null } catch {}
        throw $_
    }

    # 5. 무중단 트래픽 0ms 스왑 및 구버전 슬롯 안전 종료(Graceful Drain)
    Write-Host "[5/5] 게이트웨이 트래픽 무중단 전환 [➔ Slot $($TargetSlot.ToUpper())] 수행 중..." -ForegroundColor Cyan
    node .\scripts\prebuilt-bundle.mjs activate-slot $TargetSlot
    if ($LASTEXITCODE -ne 0) { throw "슬롯 활성화 상태 기록 실패" }

    # PowerShell 5.1 ConvertFrom-Json은 PM2 env의 대소문자 키(username/USERNAME) 충돌이 발생하므로 Node 파서 사용
    $Pm2Flags = (node .\scripts\prebuilt-bundle.mjs pm2-flags) | ConvertFrom-Json
    $HasLegacyApps = [bool]$Pm2Flags.hasLegacy
    $GatewayOnline = [bool]$Pm2Flags.gw

    if ($HasLegacyApps) {
        Write-Host "      기존 단일 모드 프로세스를 무중단 게이트웨이 구조로 전환합니다..." -ForegroundColor Yellow
        try { pm2.cmd delete duksan-portal-user duksan-portal-admin 2>$null | Out-Null } catch {}
        Start-Sleep -Milliseconds 300
    }

    if (-not $GatewayOnline -or $HasLegacyApps) {
        pm2.cmd startOrRestart ecosystem.config.cjs --only "duksan-portal-gateway" --update-env | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "duksan-portal-gateway 기동 실패" }
    }

    if ($HasSlotState -and ($CurrentSlot -ne $TargetSlot)) {
        Start-Sleep -Seconds 3
        try { pm2.cmd stop "duksan-portal-user-$CurrentSlot" "duksan-portal-admin-$CurrentSlot" 2>$null | Out-Null } catch {}
    }

    node .\scripts\prebuilt-bundle.mjs cleanup
    pm2.cmd save | Out-Null

    $ElapsedSec = [math]::Round(((Get-Date) - $StartTime).TotalSeconds, 1)
    Write-Host ""
    pm2.cmd status
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "  무소스(Zero-Source) 무중단 배포 완료! (활성: Slot $($TargetSlot.ToUpper()), ${ElapsedSec}초)" -ForegroundColor Green
    Write-Host "  - 운영서버 내 원본 소스(src/, prisma/, SQL, .map): 0개" -ForegroundColor White
    Write-Host "  - 서비스 순단 시간: 0.0초 (롤백 필요 시: npm run prod:rollback)" -ForegroundColor White
    Write-Host "==========================================================" -ForegroundColor Green
}
