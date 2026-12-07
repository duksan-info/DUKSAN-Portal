<# =============================================================================
   DUKSAN Portal 화면/코드 전용 빠른 무소스 릴리즈 스크립트 (04_release_ui_only.ps1)
   - DB 테이블·SP·메뉴 추가 없이 특정 화면 UI, 차트, 조회 쿼리, 서버 액션만 수정했을 때 사용합니다.
   - LIVE DB 이관을 생략하고 개발 소스는 origin/main에,
     원본 소스가 완전히 제거된 실행본은 origin/prod-runtime에 빠르게 발행합니다.

   실행 방법:
     npm run release:ui
     또는: powershell -ExecutionPolicy Bypass -File .\deploy\04_release_ui_only.ps1 -Message "손익계산서 화면 UI 개선"
============================================================================= #>

param(
    [string]$Message = "화면 UI 및 기능 개선 빠른 반영"
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"
try { Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force -ErrorAction SilentlyContinue } catch {}

$ProjectRoot = if ($PSScriptRoot) { Split-Path -Parent $PSScriptRoot } else { (Get-Location).Path }
Set-Location $ProjectRoot

$Stamp = Get-Date -Format 'yyyy.MM.dd-HHmm'

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  DUKSAN Portal 화면 전용 빠른 무소스 릴리즈 시작 ($Stamp)" -ForegroundColor Cyan
Write-Host "  내용: $Message (DB 메타데이터 이관 생략)" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. 정적 타입 검증
Write-Host "[1/4] TypeScript 코드 무결성 검증(typecheck) 실행 중..." -ForegroundColor Cyan
npm.cmd run typecheck
if ($LASTEXITCODE -ne 0) { throw "TypeScript 검증(typecheck)에 실패하여 중단합니다." }

# 2. 개발 PC 선빌드 및 무소스(소스맵 제거) 패키징
Write-Host "[2/4] 개발 PC 무소스 런타임 선빌드 패키징(build:pack) 실행 중..." -ForegroundColor Cyan
$PrevAppEnv = $env:APP_ENV
$PrevNextPublicAppEnv = $env:NEXT_PUBLIC_APP_ENV
try {
    $env:APP_ENV = "production"
    $env:NEXT_PUBLIC_APP_ENV = "production"
    npm.cmd run build:pack
    if ($LASTEXITCODE -ne 0) { throw "선빌드 패키징(build:pack) 실패" }
} finally {
    $env:APP_ENV = $PrevAppEnv
    $env:NEXT_PUBLIC_APP_ENV = $PrevNextPublicAppEnv
}

# 3. 개발 소스(origin/main) 동기화
Write-Host "[3/4] 개발 소스 브랜치(origin/main) 동기화 중..." -ForegroundColor Cyan
$GitStatus = git status --porcelain
if ($GitStatus) {
    git add -A
    if ($LASTEXITCODE -ne 0) { throw "git add 실패" }
    git commit -m "release-ui($Stamp): $Message"
    if ($LASTEXITCODE -ne 0) { throw "git commit 실패" }
}
git pull --rebase origin main
if ($LASTEXITCODE -ne 0) { throw "git pull --rebase 실패" }
git push origin main
if ($LASTEXITCODE -ne 0) { throw "git push origin main 실패" }

# 4. 운영서버 전용 무소스(origin/prod-runtime) 브랜치 발행
Write-Host "[4/4] 운영서버 전용 무소스 브랜치(origin/prod-runtime) 발행 중..." -ForegroundColor Cyan
node .\scripts\prebuilt-bundle.mjs publish-runtime "runtime-ui($Stamp): $Message"
if ($LASTEXITCODE -ne 0) { throw "prod-runtime 브랜치 발행 실패" }

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  화면 전용 빠른 무소스 릴리즈 완료! ($Stamp)" -ForegroundColor Green
Write-Host "  - 운영서버에서 .\deploy\02_deploy_prod_update.ps1 실행 시" -ForegroundColor Yellow
Write-Host "    원본 소스 노출 없이 순단 0.0초(Blue-Green)로 즉시 반영됩니다." -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Green
