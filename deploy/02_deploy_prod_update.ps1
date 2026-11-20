<# =============================================================================
   DuksanBI Windows 운영서버 원클릭 업데이트 배포 스크립트 (02_deploy_prod_update.ps1)
   - GitHub main 브랜치의 최신 검증 코드를 받아 빌드 성공 시에만 PM2를 재시작합니다.
   - 빌드 도중 오류가 발생하면 기존 운영 중인 서비스(:3000/:3001)는 중단되지 않습니다.

   실행 방법:
     cd C:\DuksanBI
     powershell -ExecutionPolicy Bypass -File .\deploy\02_deploy_prod_update.ps1
============================================================================= #>

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  DuksanBI 운영서버 배포(main 브랜치 동기화) 시작" -ForegroundColor Cyan
Write-Host "  시각: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. 최신 코드 가져오기 (main 브랜치)
Write-Host "[1/5] GitHub origin/main 최신 코드 동기화 중..." -ForegroundColor Cyan
git fetch origin main
git checkout main
git pull --ff-only origin main

# 2. 패키지 동기화 및 Prisma 클라이언트 갱신
Write-Host "[2/5] 패키지 설치(npm ci) 및 Prisma Client 생성 중..." -ForegroundColor Cyan
npm ci
npx prisma generate

# 3. 기본 저장 프로시저 보장 (선택 실행)
if (Test-Path "$ProjectRoot\scripts\ensure-sp.mjs") {
    Write-Host "[3/5] 핵심 저장 프로시저(SP) 상태 점검 중..." -ForegroundColor Cyan
    node .\scripts\ensure-sp.mjs
}

# 4. 프로덕션 빌드 (실패 시 스크립트 즉시 중단 -> 기존 서비스 보호)
Write-Host "[4/5] 프로덕션 빌드 실행 중 (.next / .next-admin)..." -ForegroundColor Cyan
npm run build

# 5. PM2 프로세스 재기동
Write-Host "[5/5] PM2 운영 서비스 재기동 중..." -ForegroundColor Cyan
pm2 restart ecosystem.config.cjs --update-env
pm2 save

Write-Host ""
pm2 status
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  배포가 정상 완료되었습니다! ($(git rev-parse --short HEAD))" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green

