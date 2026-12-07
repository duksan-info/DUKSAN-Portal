<# =============================================================================
   DUKSAN Portal 통합 정식 릴리즈 스크립트 (03_release_to_live.ps1)
   - 개발 PC에서 프로덕션 선(先)빌드 및 무소스(소스맵 제거) 패키징을 수행한 뒤:
     1) 개발용 원본 소스는 origin/main 브랜치에 커밋·태그 Push
     2) DUKSANTEST1 ➔ LIVE(DUKSAN) DB 스키마·SP·메뉴·코드 안전 이관
     3) 운영서버 전용 무소스 실행본만 origin/prod-runtime 브랜치에 단독 발행

   실행 방법:
     npm run release:live
     또는: powershell -ExecutionPolicy Bypass -File .\deploy\03_release_to_live.ps1 -Message "표준원가 신규 화면 릴리즈"
============================================================================= #>

param(
    [string]$Message = "DUKSAN Portal 정기 릴리즈 반영"
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"
try { Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force -ErrorAction SilentlyContinue } catch {}

$ProjectRoot = if ($PSScriptRoot) { Split-Path -Parent $PSScriptRoot } else { (Get-Location).Path }
Set-Location $ProjectRoot

$ReleaseTag = "v$(Get-Date -Format 'yyyy.MM.dd-HHmm')"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  DUKSAN Portal 정식 릴리즈 파이프라인 시작 ($ReleaseTag)" -ForegroundColor Cyan
Write-Host "  내용: $Message" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. 정적 타입 검증
Write-Host "[1/5] TypeScript 코드 무결성 검증(typecheck) 실행 중..." -ForegroundColor Cyan
npm.cmd run typecheck
if ($LASTEXITCODE -ne 0) { throw "TypeScript 검증(typecheck)에 실패하여 릴리즈를 중단합니다." }

# 2. 개발 PC 프로덕션 선빌드 및 무소스(소스맵 제거) 런타임 패키징
Write-Host "[2/5] 개발 PC 무소스 런타임 선빌드 패키징(build:pack) 실행 중..." -ForegroundColor Cyan
$PrevAppEnv = $env:APP_ENV
$PrevNextPublicAppEnv = $env:NEXT_PUBLIC_APP_ENV
try {
    $env:APP_ENV = "production"
    $env:NEXT_PUBLIC_APP_ENV = "production"
    npm.cmd run build:pack
    if ($LASTEXITCODE -ne 0) { throw "프로덕션 선빌드 및 패키징(build:pack) 실패" }
} finally {
    $env:APP_ENV = $PrevAppEnv
    $env:NEXT_PUBLIC_APP_ENV = $PrevNextPublicAppEnv
}

# 3. 개발용 원본 소스(main) 커밋 및 태그 Push
Write-Host "[3/5] 개발 소스 브랜치(origin/main) 커밋 및 태그 동기화 중..." -ForegroundColor Cyan
$GitStatus = git status --porcelain
if ($GitStatus) {
    git add -A
    if ($LASTEXITCODE -ne 0) { throw "git add 실패" }
    git commit -m "release($ReleaseTag): $Message"
    if ($LASTEXITCODE -ne 0) { throw "git commit 실패" }
}
git tag -a $ReleaseTag -m $Message
if ($LASTEXITCODE -ne 0) { throw "Git 태그 생성 실패" }
git pull --rebase origin main
if ($LASTEXITCODE -ne 0) { throw "git pull --rebase 실패" }
git push origin main --follow-tags
if ($LASTEXITCODE -ne 0) { throw "git push origin main 실패" }

# 4. DUKSANTEST1 -> LIVE(DUKSAN) DB 스키마·SP·메타데이터 안전 이관
Write-Host "[4/5] DUKSANTEST1 검증 내역을 LIVE(DUKSAN) DB에 안전 반영 중..." -ForegroundColor Cyan
npm.cmd run db:promote-live
if ($LASTEXITCODE -ne 0) { throw "LIVE DB 안전 이관(db:promote-live) 중 오류가 발생하여 중단합니다." }

# 5. 운영서버 전용 무소스(Zero-Source) 브랜치(origin/prod-runtime) 발행
Write-Host "[5/5] 운영서버 전용 무소스 브랜치(origin/prod-runtime) 발행 중..." -ForegroundColor Cyan
node .\scripts\prebuilt-bundle.mjs publish-runtime "runtime($ReleaseTag): $Message"
if ($LASTEXITCODE -ne 0) { throw "prod-runtime 브랜치 발행 실패" }

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  정식 릴리즈($ReleaseTag) 완료!" -ForegroundColor Green
Write-Host "  - 개발 소스: origin/main 반영 완료" -ForegroundColor White
Write-Host "  - 무소스 실행본: origin/prod-runtime 발행 완료 (원본 소스·소스맵 0개)" -ForegroundColor White
Write-Host "  - LIVE DB(DUKSAN): 스키마·SP·메뉴·코드 반영 완료" -ForegroundColor White
Write-Host "  - 운영서버에서 .\deploy\02_deploy_prod_update.ps1 실행 시 무중단 반영됩니다." -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Green
