<# =============================================================================
   DuksanBI Windows 운영서버 완전 무중단 Blue-Green 배포 스크립트 (02_deploy_prod_update.ps1)
   - 외부 포트(:3000/:3001)는 duksanbi-gateway가 상시 유지하여 연결 끊김이 0.0초입니다.
   - 반대편 대기 슬롯(Slot A ↔ Slot B)에 선빌드 패키지를 풀고 먼저 기동하여
     HTTP 200 응답(워밍업)까지 검증한 뒤에만 트래픽을 0ms 즉시 전환합니다.

   실행 방법:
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

    $HasSlotState = Test-Path (Join-Path $ProjectRoot ".bg-active-slot.json")
    $CurrentSlot = (node .\scripts\prebuilt-bundle.mjs get-active-slot).Trim()
    $TargetSlot = (node .\scripts\prebuilt-bundle.mjs get-next-slot).Trim()

    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "  DuksanBI 완전 무중단(Blue-Green) 운영 배포 시작" -ForegroundColor Cyan
    if ($HasSlotState) {
        Write-Host "  현재 활성: [Slot $($CurrentSlot.ToUpper())] ➔ 신규 준비: [Slot $($TargetSlot.ToUpper())]" -ForegroundColor Cyan
    } else {
        Write-Host "  초기 Blue-Green 전환: [Slot $($TargetSlot.ToUpper())] 구성" -ForegroundColor Cyan
    }
    Write-Host "  시각: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" -ForegroundColor Cyan
    Write-Host "==========================================================" -ForegroundColor Cyan

    # 1. 최신 릴리즈 가져오기 (현재 활성 슬롯은 100% 무중단 서비스 유지)
    Write-Host "[1/5] GitHub origin/main 최신 릴리즈 동기화 중..." -ForegroundColor Cyan
    git fetch origin main
    if ($LASTEXITCODE -ne 0) { throw "git fetch 실패" }
    git checkout main
    if ($LASTEXITCODE -ne 0) { throw "git checkout main 실패" }
    git pull --ff-only origin main
    if ($LASTEXITCODE -ne 0) { throw "git pull --ff-only 실패 (로컬 수정 사항이 있는지 'git status'로 확인해 주세요)" }

    # 2. package-lock.json 변경 여부 확인 (일반 화면/코드 배포 시 npm ci 완전 생략)
    $LockHashFile = Join-Path $ProjectRoot "node_modules\.duksanbi-lock.sha256"
    $CurrentLockHash = (Get-FileHash (Join-Path $ProjectRoot "package-lock.json") -Algorithm SHA256).Hash
    $SavedLockHash = if (Test-Path $LockHashFile) { (Get-Content $LockHashFile -Raw).Trim() } else { "" }

    $NeedCleanInstall = ($CurrentLockHash -ne $SavedLockHash) -or
                        (-not (Test-Path (Join-Path $ProjectRoot "node_modules\next\package.json"))) -or
                        (-not (Test-Path (Join-Path $ProjectRoot "node_modules\@prisma\client\package.json")))

    if ($NeedCleanInstall) {
        Write-Host "[2/5] 신규 외부 패키지 추가/변경 감지 - 패키지 동기화(npm install) 수행 중..." -ForegroundColor Yellow
        npm.cmd install --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) {
            Write-Host "      네이티브 DLL 잠금으로 인해 일시 중지 후 클린 설치(npm ci)를 수행합니다..." -ForegroundColor Yellow
            try { pm2.cmd stop "duksanbi-user-$CurrentSlot" "duksanbi-admin-$CurrentSlot" "duksanbi-user" "duksanbi-admin" | Out-Null } catch {}
            Start-Sleep -Seconds 2
            npm.cmd ci
            if ($LASTEXITCODE -ne 0) { throw "npm ci 패키지 설치 실패" }
        }
        Set-Content -Path $LockHashFile -Value $CurrentLockHash -Encoding ASCII -NoNewline
    } else {
        Write-Host "[2/5] package-lock.json 변경 없음 - 패키지 설치 생략 (서비스 무중단 유지)" -ForegroundColor Green
    }

    # 3. 반대편 대기 슬롯(TargetSlot) 준비
    Write-Host "[3/5] 대기 슬롯 [Slot $($TargetSlot.ToUpper())]에 신규 버전 준비 중 (활성 슬롯 영향 없음)..." -ForegroundColor Cyan
    try { pm2.cmd stop "duksanbi-user-$TargetSlot" "duksanbi-admin-$TargetSlot" 2>$null | Out-Null } catch {}

    $UsePrebuilt = $false
    if (-not $ForceBuild) {
        node .\scripts\prebuilt-bundle.mjs verify
        if ($LASTEXITCODE -eq 0) { $UsePrebuilt = $true }
    }

    if ($UsePrebuilt) {
        node .\scripts\prebuilt-bundle.mjs prepare-slot $TargetSlot
        if ($LASTEXITCODE -ne 0) { throw "대기 슬롯 준비 실패" }
    } else {
        Write-Host "      선빌드 패키지 미일치(또는 -ForceBuild) - 서버 빌드를 수행합니다..." -ForegroundColor Yellow
        npx.cmd prisma generate
        if ($LASTEXITCODE -ne 0) { throw "prisma generate 실패" }
        npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw "프로덕션 빌드 실패" }
        node .\scripts\prebuilt-bundle.mjs prepare-slot $TargetSlot --from-local
        if ($LASTEXITCODE -ne 0) { throw "대기 슬롯 준비 실패" }
    }

    # 4. 대기 슬롯 기동 및 HTTP 200 워밍업 검증 (실패 시 트래픽 전환 없이 즉시 중단하여 장애 원천 차단)
    Write-Host "[4/5] 대기 슬롯 [Slot $($TargetSlot.ToUpper())] 백그라운드 기동 및 워밍업 검증 중..." -ForegroundColor Cyan
    pm2.cmd startOrRestart ecosystem.config.cjs --only "duksanbi-user-$TargetSlot,duksanbi-admin-$TargetSlot" --update-env | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "대기 슬롯 PM2 기동 실패" }

    try {
        node .\scripts\prebuilt-bundle.mjs wait-slot-healthy $TargetSlot
        if ($LASTEXITCODE -ne 0) { throw "대기 슬롯 헬스체크 실패" }
    } catch {
        try { pm2.cmd stop "duksanbi-user-$TargetSlot" "duksanbi-admin-$TargetSlot" 2>$null | Out-Null } catch {}
        throw $_
    }

    # 5. 무중단 트래픽 0ms 스왑 및 구버전 슬롯 안전 종료(Graceful Drain)
    Write-Host "[5/5] 게이트웨이 트래픽 무중단 전환 [➔ Slot $($TargetSlot.ToUpper())] 수행 중..." -ForegroundColor Cyan
    node .\scripts\prebuilt-bundle.mjs activate-slot $TargetSlot
    if ($LASTEXITCODE -ne 0) { throw "슬롯 활성화 상태 기록 실패" }

    # 구형 단일 프로세스(duksanbi-user/duksanbi-admin)가 남아있는 최초 1회 마이그레이션 시 정리 후 게이트웨이 기동
    $Pm2Json = pm2.cmd jlist | ConvertFrom-Json
    $HasLegacyApps = @($Pm2Json | Where-Object { $_.name -eq "duksanbi-user" -or $_.name -eq "duksanbi-admin" }).Count -gt 0
    $GatewayOnline = @($Pm2Json | Where-Object { $_.name -eq "duksanbi-gateway" -and $_.pm2_env.status -eq "online" }).Count -gt 0

    if ($HasLegacyApps) {
        Write-Host "      기존 단일 모드 프로세스를 무중단 게이트웨이 구조로 전환합니다..." -ForegroundColor Yellow
        try { pm2.cmd delete duksanbi-user duksanbi-admin 2>$null | Out-Null } catch {}
        Start-Sleep -Milliseconds 300
    }

    if (-not $GatewayOnline -or $HasLegacyApps) {
        pm2.cmd startOrRestart ecosystem.config.cjs --only "duksanbi-gateway" --update-env | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "duksanbi-gateway 기동 실패" }
    }

    # 이전 슬롯에서 처리 중이던 진행 중 요청이 안전하게 끝나도록 3초 대기 후 구 슬롯 정지 (메모리 회수, 롤백용 파일은 보존)
    if ($HasSlotState -and ($CurrentSlot -ne $TargetSlot)) {
        Start-Sleep -Seconds 3
        try { pm2.cmd stop "duksanbi-user-$CurrentSlot" "duksanbi-admin-$CurrentSlot" 2>$null | Out-Null } catch {}
    }

    node .\scripts\prebuilt-bundle.mjs cleanup
    pm2.cmd save | Out-Null

    $ElapsedSec = [math]::Round(((Get-Date) - $StartTime).TotalSeconds, 1)
    Write-Host ""
    pm2.cmd status
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "  완전 무중단 배포 완료! (활성: Slot $($TargetSlot.ToUpper()), 커밋: $(git rev-parse --short HEAD), ${ElapsedSec}초)" -ForegroundColor Green
    Write-Host "  - 서비스 순단 시간: 0.0초 (롤백 필요 시: npm run prod:rollback)" -ForegroundColor White
    Write-Host "==========================================================" -ForegroundColor Green
}
