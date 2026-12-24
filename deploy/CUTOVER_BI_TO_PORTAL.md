# DuksanBI → 덕산 포탈 전환 절차서 (`192.168.200.65`)

65번 서버의 DuksanBI를 종료하고 **덕산 포탈**로 바꾸는 절차입니다. BI는 삭제하지 않고 보관하며, 되살리는 방법은 8장에 있습니다.

- 결정일: 2026-12-24
- 글로벌 포털은 이번 전환 대상이 아닙니다.
- 서버 명령은 모두 **같은 Windows 계정**의 **관리자 권한 PowerShell**에서 실행합니다.

## 최종 구성

| 서비스 | 폴더 | 주소 | PM2 이름 |
| :--- | :--- | :--- | :--- |
| 덕산 포탈 (사용자) | `C:\DUKSAN-Portal` | `http://192.168.200.65:3000` | `duksan-portal-gateway`, `duksan-portal-user-a/b` |
| 덕산 포탈 (관리자) | `C:\DUKSAN-Portal` | `http://192.168.200.65:3001` | `duksan-portal-gateway`, `duksan-portal-admin-a/b` |
| DuksanBI | 기존 폴더 그대로 보관 | 없음 (종료) | PM2에서 제거 |

내부 포트 3100, 3101, 3200, 3201도 덕산 포탈 전용입니다. BI도 3000/3001을 쓰던 서비스이므로 **BI와 덕산 포탈은 동시에 켤 수 없습니다.**

## 0. 사전 준비 (개발 PC)

1. 변경 내용을 검토하고 GitHub에 올립니다.
2. 덕산 포탈은 서버가 `prod-runtime` 브랜치만 받으므로 릴리즈를 다시 발행해야 수정된 설치 스크립트가 서버에 전달됩니다.
   - `npm run release:live`는 **운영 DB에도 메뉴·SP를 반영**합니다. DB 변경이 없으면 `npm run release:ui`를 사용합니다.
3. 발행 여부를 확인합니다. 한 줄이 출력되면 정상입니다.
   ```powershell
   git ls-remote origin prod-runtime
   ```
4. 덕산 포탈 설치 중에는 접속이 끊기므로 업무 외 시간으로 일정을 잡고 사용자에게 공지합니다.

## 1. 서버 현황 확인 (변경 없음)

```powershell
node -v
pm2.cmd status
Get-CimInstance Win32_OperatingSystem | Select-Object @{n='전체GB';e={[math]::Round($_.TotalVisibleMemorySize/1MB,1)}}, @{n='여유GB';e={[math]::Round($_.FreePhysicalMemory/1MB,1)}}
Get-NetTCPConnection -State Listen -LocalPort 3000,3001,3100,3101,3200,3201 -ErrorAction SilentlyContinue | Select-Object LocalPort, OwningProcess, @{n='프로그램';e={(Get-Process -Id $_.OwningProcess).ProcessName}}
Get-ScheduledTask | Where-Object { ($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -match "pm2|resurrect" } | Select-Object TaskName, State
```

- `pm2.cmd status`에 보이는 **BI 프로세스 이름을 모두 적어 둡니다.**
- 목록이 비어 있거나 `EPERM` 오류가 나오면 BI를 설치한 계정이 다르거나 관리자 권한이 아닌 것입니다. BI를 설치한 계정으로 다시 접속합니다. Windows에서는 PM2가 서버에 하나만 동작하므로 덕산 포탈도 BI와 같은 계정으로 설치합니다.
- 덕산 포탈 배포 중에는 프로세스 4개가 잠시 함께 뜨고, 각각 최대 1GB까지 쓸 수 있습니다. 여유 메모리를 확인합니다.

## 2. BI 데이터 차이 확인 (읽기 전용)

덕산 포탈은 `DuksanPortal_*` 테이블을, BI는 `DuksanBI_*` 테이블을 사용합니다. 데이터는 2026-12-15에 한 번 복사됐으므로, **그 뒤 BI에서 입력하거나 수정한 내용은 덕산 포탈에 없을 수 있습니다.**

SSMS에서 운영 DB(`DUKSAN`)에 접속해 [`check_bi_portal_diff.sql`](./check_bi_portal_diff.sql)을 실행합니다.

- 차이가 없으면 다음 단계로 진행합니다.
- `확인 필요`가 있으면 BI를 종료하기 전에 해당 테이블을 어떻게 옮길지 결정합니다. 덕산 포탈에서 이미 수정한 데이터가 있을 수 있으므로 통째로 덮어쓰지 않습니다.

## 3. BI 종료 (삭제하지 않음)

```powershell
# 1) 되살릴 때 쓸 PM2 목록 백업 (BI가 켜져 있는 상태에서 실행)
$Backup = "C:\Backup\DuksanBI_$(Get-Date -Format yyyyMMdd)"
New-Item -ItemType Directory -Force -Path $Backup | Out-Null
$Pm2Home = if ($env:PM2_HOME) { $env:PM2_HOME } else { "$env:USERPROFILE\.pm2" }
pm2.cmd save
Copy-Item "$Pm2Home\dump.pm2" "$Backup\bi_dump.pm2"

# 2) 1장에서 적어 둔 BI 프로세스만 이름으로 제거 (아래 이름을 실제 이름으로 바꿀 것)
pm2.cmd delete <BI이름1> <BI이름2> <BI이름3>
pm2.cmd save --force

# 3) BI 자동 시작 작업 중지 (삭제하지 않음)
Disable-ScheduledTask -TaskName "<1장에서 확인한 BI 작업 이름>"

# 4) 포트가 비었는지 확인: 아무것도 출력되지 않아야 정상
Get-NetTCPConnection -State Listen -LocalPort 3000,3001,3100,3101,3200,3201 -ErrorAction SilentlyContinue
```

`pm2.cmd delete`는 PM2 목록에서만 빼는 명령이며 BI 폴더와 파일은 그대로 남습니다. **BI 폴더, BI의 `.env`, `DuksanBI_*` 테이블은 삭제하지 마세요.** `bi_dump.pm2`에는 환경변수가 포함될 수 있으므로 외부로 보내지 않습니다.

## 4. 덕산 포탈 설치

```powershell
cd C:\
git clone --branch prod-runtime --single-branch --depth 1 https://github.com/duksan-info/DUKSAN-Portal.git
cd C:\DUKSAN-Portal
copy .env.production.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
notepad .env    # 운영 DB 접속정보 입력, 위에서 출력된 값을 AUTH_SECRET에 입력
powershell -ExecutionPolicy Bypass -File .\deploy\01_setup_windows_prod.ps1
```

`포트를 다른 프로그램이 사용 중입니다`로 멈추면 BI가 아직 켜져 있는 것이므로 3장을 다시 확인합니다.

## 5. 관리자 콘솔 접근 제한

3001은 IT팀만 접속하도록 제한합니다. BI가 쓰던 방화벽 규칙이 3001을 넓게 열어 두고 있을 수 있으므로 함께 확인합니다.

```powershell
Get-NetFirewallPortFilter | Where-Object LocalPort -eq 3001 | Get-NetFirewallRule | Select-Object DisplayName, Enabled, Profile
Set-NetFirewallRule -DisplayName "DUKSAN Portal Admin Portal (3001 - Private)" -RemoteAddress <IT팀 IP 또는 대역>
```

## 6. 확인

서버를 재부팅하고 **서버에 로그인하지 않은 상태에서** 1~2분 뒤 다른 PC로 접속해 확인합니다.

- [ ] `http://192.168.200.65:3000/__bg_health`에서 `"ok":true`가 보인다
- [ ] `http://192.168.200.65:3000`에서 ERP 계정으로 로그인된다
- [ ] 관리자 콘솔(`:3001`)은 IT팀 PC에서만 열린다
- [ ] 기존 BI 화면을 열어 두었던 PC는 새로고침 후 정상 접속된다 (주소가 같아 즐겨찾기는 그대로 덕산 포탈로 연결됨)

재부팅 후 접속되지 않으면 작업 스케줄러의 `DUKSAN_Portal_PM2_AutoResurrect` 마지막 실행 결과를 확인하고, 관리자 PowerShell에서 `pm2.cmd resurrect`를 실행합니다.

## 7. 문제가 생겨 BI로 되돌릴 때

3장에서 백업한 날짜 폴더를 사용합니다. 덕산 포탈은 내려갑니다.

```powershell
$Pm2Home = if ($env:PM2_HOME) { $env:PM2_HOME } else { "$env:USERPROFILE\.pm2" }
Copy-Item "$Pm2Home\dump.pm2" "C:\Backup\portal_dump.pm2"
Copy-Item "C:\Backup\DuksanBI_<날짜>\bi_dump.pm2" "$Pm2Home\dump.pm2" -Force
pm2.cmd kill
pm2.cmd resurrect
Disable-ScheduledTask -TaskName "DUKSAN_Portal_PM2_AutoResurrect"
Enable-ScheduledTask -TaskName "<BI 작업 이름>"
```

다시 덕산 포탈로 돌아올 때는 `portal_dump.pm2`로 같은 작업을 하고, 자동 시작 작업의 사용 여부를 반대로 바꿉니다.

## 8. 나중에 BI를 되살릴 때

| 방법 | 내용 |
| :--- | :--- |
| **다른 서버 또는 VM (권장)** | BI 폴더와 `.env`를 옮겨 기존 포트 그대로 실행합니다. 포트 충돌이 없습니다. |
| 65번 서버에 함께 | BI의 외부 포트와 내부 슬롯 포트를 모두 바꿔야 합니다(예: 3010/3011, 3110/3111, 3210/3211). BI의 `ecosystem.config.cjs`, 게이트웨이, 배포 스크립트에서 포트가 적힌 곳을 함께 수정하고 메모리도 다시 확인합니다. |

BI는 `DuksanBI_*` 테이블을 보므로, 종료 이후 덕산 포탈에 입력한 데이터는 BI에 나타나지 않습니다. 되살리기 전에 어느 테이블을 기준으로 할지 먼저 정합니다.

## 운영 규칙

- 덕산 포탈의 업데이트와 `.env` 변경은 `C:\DUKSAN-Portal\deploy\02_deploy_prod_update.ps1`로 반영합니다. `pm2.cmd restart ecosystem.config.cjs`는 게이트웨이를 재시작하고 대기 슬롯까지 켜므로 순단과 메모리 증가가 생깁니다.
- 모든 PM2 명령은 설치할 때와 같은 Windows 계정의 관리자 권한 PowerShell에서 실행합니다.
- 서버 이미지와 `.env`를 서버 외부의 안전한 곳에 백업합니다.
