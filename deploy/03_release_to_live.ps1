<# =============================================================================
   DuksanBI 통합 릴리즈 스크립트 (03_release_to_live.ps1)
   - 개발 PC에서 고성능으로 프로덕션 선(先)빌드 및 패키징(prebuilt-dist.tar.gz)을 수행하여
     운영서버는 빌드 없이 3~5초 만에 고속 무중단 배포할 수 있도록 정식 릴리즈합니다.

   실행 단계:
     1) TypeScript 정적 검증 (npm run typecheck)
     2) 개발 PC 프로덕션 선빌드 및 압축 패키징 (npm run build:pack -> deploy/prebuilt-dist.tar.gz)
     3) Git 릴리즈 커밋 생성 (선빌드 패키지 포함)
     4) DUKSANTEST1 ➔ LIVE(DUKSAN) 스키마·SP·메뉴·코드 안전 이관 (npm run db:promote-live)
     5) Git 릴리즈 태그(vYYYY.MM.DD-HHMM) 생성 및 origin/main Push

   실행 방법:
     npm run release:live
     또는: powershell -ExecutionPolicy Bypass -File .\deploy\03_release_to_live.ps1 -Message "표준원가 신규 화면 릴리즈"
============================================================================= #>

param(
    [string]$Message = "DuksanBI 정기 릴리즈 반영"
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"
try { Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force -ErrorAction SilentlyContinue } catch {}

$ProjectRoot = if ($PSScriptRoot) { Split-Path -Parent $PSScriptRoot } else { (Get-Location).Path }
Set-Location $ProjectRoot

$ReleaseTag = "v$(Get-Date -Format 'yyyy.MM.dd-HHmm')"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  DuksanBI 정식 릴리즈 파이프라인 시작 ($ReleaseTag)" -ForegroundColor Cyan
Write-Host "  내용: $Message" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. 정적 타입 검증
Write-Host "[1/5] TypeScript 코드 무결성 검증(typecheck) 실행 중..." -ForegroundColor Cyan
npm.cmd run typecheck
if ($LASTEXITCODE -ne 0) { throw "TypeScript 검증(typecheck)에 실패하여 릴리즈를 중단합니다." }

# 2. 개발 PC에서 프로덕션 선(先)빌드 및 배포용 압축 아티팩트 생성
Write-Host "[2/5] 개발 PC 프로덕션 선빌드 및 배포 아티팩트 패키징(build:pack) 실행 중..." -ForegroundColor Cyan
$PrevAppEnv = $env:APP_ENV
$PrevNextPublicAppEnv = $env:NEXT_PUBLIC_APP_ENV
try {
    $env:APP_ENV = "production"
    $env:NEXT_PUBLIC_APP_ENV = "production"
    npm.cmd run build:pack
    if ($LASTEXITCODE -ne 0) { throw "프로덕션 선빌드 및 패키징(build:pack)에 실패하여 릴리즈를 중단합니다." }
} finally {
    $env:APP_ENV = $PrevAppEnv
    $env:NEXT_PUBLIC_APP_ENV = $PrevNextPublicAppEnv
}

# 3. 소스코드 및 선빌드 아티팩트 커밋
$GitStatus = git status --porcelain
if ($GitStatus) {
    Write-Host "[3/5] 변경된 소스코드 및 선빌드 패키지 커밋 중..." -ForegroundColor Cyan
    git add -A
    if ($LASTEXITCODE -ne 0) { throw "git add 실패" }
    git commit -m "release($ReleaseTag): $Message"
    if ($LASTEXITCODE -ne 0) { throw "git commit 실패" }
} else {
    Write-Host "[3/5] 워킹 트리 클린 상태 확인 완료" -ForegroundColor Green
}

# 4. DUKSANTEST1 -> LIVE(DUKSAN) DB 스키마·SP·메타데이터 안전 이관
Write-Host "[4/5] DUKSANTEST1 검증 내역을 LIVE(DUKSAN) DB에 안전 반영 중..." -ForegroundColor Cyan
npm.cmd run db:promote-live
if ($LASTEXITCODE -ne 0) { throw "LIVE DB 안전 이관(db:promote-live) 중 오류가 발생하여 중단합니다." }

# 5. Git 릴리즈 태그 생성 및 원격(origin/main) Push
Write-Host "[5/5] Git 릴리즈 태그($ReleaseTag) 생성 및 origin/main 동기화 중..." -ForegroundColor Cyan
git tag -a $ReleaseTag -m $Message
if ($LASTEXITCODE -ne 0) { throw "Git 태그 생성 실패" }
git pull --rebase origin main
if ($LASTEXITCODE -ne 0) { throw "git pull --rebase 실패" }
git push origin main --follow-tags
if ($LASTEXITCODE -ne 0) { throw "git push 실패" }

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  릴리즈($ReleaseTag) 완료!" -ForegroundColor Green
Write-Host "  - 개발 PC 선빌드 아티팩트(deploy/prebuilt-dist.tar.gz) 생성 완료" -ForegroundColor White
Write-Host "  - LIVE DB(DUKSAN) 스키마·SP·메뉴·코드 반영 완료" -ForegroundColor White
Write-Host "  - GitHub main 브랜치 및 태그($ReleaseTag) 동기화 완료" -ForegroundColor White
Write-Host "  - Windows 운영서버에서 .\deploy\02_deploy_prod_update.ps1 실행 시 빌드 없이 3~5초 만에 반영됩니다." -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Green
