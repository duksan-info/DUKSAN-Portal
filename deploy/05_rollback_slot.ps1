<# =============================================================================
   DUKSAN Portal 운영서버 무중단 1초 즉시 롤백 스크립트 (05_rollback_slot.ps1)
   - 방금 배포한 슬롯에 이상이 발견되었을 때, 재빌드나 Git 작업 없이
     보존되어 있는 직전 슬롯(Slot A ↔ Slot B)을 기동하여 무중단으로 즉시 되돌립니다.

   실행 방법:
     npm run prod:rollback
     또는: powershell -ExecutionPolicy Bypass -File .\deploy\05_rollback_slot.ps1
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
    } else {
        "C:\DUKSAN-Portal"
    }
    Set-Location $ProjectRoot

    $CurrentSlot = (node .\scripts\prebuilt-bundle.mjs get-active-slot).Trim()
    $PrevSlot = if ($CurrentSlot -eq "a") { "b" } else { "a" }
    $PrevBuildId = Join-Path $ProjectRoot ".slots\$PrevSlot\.next\BUILD_ID"

    if (-not (Test-Path $PrevBuildId)) {
        throw "롤백할 이전 슬롯(Slot $($PrevSlot.ToUpper()))의 빌드 산출물이 아직 존재하지 않습니다."
    }

    Write-Host "==========================================================" -ForegroundColor Yellow
    Write-Host "  무중단 긴급 롤백 시작: [Slot $($CurrentSlot.ToUpper())] ➔ [Slot $($PrevSlot.ToUpper())]" -ForegroundColor Yellow
    Write-Host "==========================================================" -ForegroundColor Yellow

    pm2.cmd startOrRestart ecosystem.config.cjs --only "duksan-portal-user-$PrevSlot,duksan-portal-admin-$PrevSlot" --update-env | Out-Null
    node .\scripts\prebuilt-bundle.mjs wait-slot-healthy $PrevSlot
    if ($LASTEXITCODE -ne 0) { throw "이전 슬롯 헬스체크 실패" }

    node .\scripts\prebuilt-bundle.mjs activate-slot $PrevSlot
    Start-Sleep -Seconds 2
    try { pm2.cmd stop "duksan-portal-user-$CurrentSlot" "duksan-portal-admin-$CurrentSlot" 2>$null | Out-Null } catch {}
    pm2.cmd save | Out-Null

    pm2.cmd status
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "  직전 버전 [Slot $($PrevSlot.ToUpper())]으로 무중단 롤백이 완료되었습니다!" -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green
}

