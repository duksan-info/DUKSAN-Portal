<# =============================================================================
   DuksanBI Windows 운영서버 최초 1회 구축 스크립트 (01_setup_windows_prod.ps1)
   실행 방법 (관리자 권한 PowerShell):
     cd C:\DuksanBI
     powershell -ExecutionPolicy Bypass -File .\deploy\01_setup_windows_prod.ps1
============================================================================= #>

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  DuksanBI Windows 운영서버 초기 구축을 시작합니다" -ForegroundColor Cyan
Write-Host "  경로: $ProjectRoot" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Node.js 및 Git 설치 확인
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js(LTS 20 이상)가 설치되어 있지 않습니다. https://nodejs.org 에서 먼저 설치해 주세요."
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Error "Git이 설치되어 있지 않습니다. https://git-scm.com 에서 먼저 설치해 주세요."
}
Write-Host "[1/7] Node $(node -v) / Git 확인 완료" -ForegroundColor Green

# 2. .env 파일 확인 (.env가 없으면 템플릿으로부터 복사 후 안내)
if (-not (Test-Path "$ProjectRoot\.env")) {
    Copy-Item "$ProjectRoot\.env.production.example" "$ProjectRoot\.env"
    Write-Host ""
    Write-Host "[주의] .env 파일이 생성되었습니다! C:\DuksanBI\.env 파일을 열어" -ForegroundColor Yellow
    Write-Host "       DATABASE_URL(운영 DB 비밀번호)과 AUTH_SECRET(32자 이상 난수)을 입력한 뒤" -ForegroundColor Yellow
    Write-Host "       다시 이 스크립트를 실행해 주세요." -ForegroundColor Yellow
    notepad "$ProjectRoot\.env"
    exit 0
}
Write-Host "[2/7] 운영 .env 설정 파일 확인 완료" -ForegroundColor Green

# 3. 로그 폴더 생성 및 PM2 전역 설치
New-Item -ItemType Directory -Force -Path "$ProjectRoot\logs" | Out-Null
if (-not (Get-Command pm2 -ErrorAction SilentlyContinue)) {
    Write-Host "[3/7] PM2 프로세스 매니저 전역 설치 중..." -ForegroundColor Cyan
    npm install -g pm2
} else {
    Write-Host "[3/7] PM2 설치 확인 완료" -ForegroundColor Green
}

# 4. 의존성 설치 및 Prisma 클라이언트 생성
Write-Host "[4/7] 패키지 설치(npm ci) 및 Prisma Client 생성 중..." -ForegroundColor Cyan
npm ci
npx prisma generate

# 5. 사용자 포털(.next) + 관리자 포털(.next-admin) 프로덕션 빌드
Write-Host "[5/7] 프로덕션 빌드 실행 중 (사용자 포털 + 관리자 포털)..." -ForegroundColor Cyan
npm run build

# 6. PM2 서비스 기동 및 프로세스 목록 저장
Write-Host "[6/7] PM2 백그라운드 서비스 기동 중 (:3000 사용자 / :3001 관리자)..." -ForegroundColor Cyan
pm2 start ecosystem.config.cjs --update-env
pm2 save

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
    if (-not $Pm2Cmd) { $Pm2Cmd = "pm2" }
    $Action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$Pm2Cmd`" resurrect" -WorkingDirectory $ProjectRoot
    $Trigger = New-ScheduledTaskTrigger -AtStartup
    Register-ScheduledTask -TaskName "DuksanBI_PM2_AutoResurrect" -Action $Action -Trigger $Trigger -Description "Windows 재부팅 시 DuksanBI(3000/3001) PM2 프로세스 자동 복구" -Force | Out-Null
    Write-Host "      방화벽 및 재부팅 자동 복구 작업(DuksanBI_PM2_AutoResurrect) 등록 완료!" -ForegroundColor Green
} else {
    Write-Host "[7/7] (참고) 관리자 권한 PowerShell이 아니므로 방화벽/재부팅 스케줄러 등록은 건너뛰었습니다." -ForegroundColor Yellow
}

Write-Host ""
pm2 status
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  DuksanBI 운영서버 초기 구축이 완료되었습니다!" -ForegroundColor Green
Write-Host "  - 사용자 포털: http://localhost:3000" -ForegroundColor White
Write-Host "  - 관리자 포털: http://localhost:3001" -ForegroundColor White
Write-Host "==========================================================" -ForegroundColor Green

