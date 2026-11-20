# DuksanBI 개발서버 / Windows 운영서버 분리 구축 가이드

본 문서는 **개발 PC(또는 개발서버)**와 **별도 Windows 운영서버**를 완전히 분리하여 안전하게 개발·검수·운영하는 표준 절차를 안내합니다.

---

## 1. 전체 분리 아키텍처

```text
┌─────────────────────────────────────┐         ┌──────────────────────┐         ┌─────────────────────────────────────┐
│   1. 개발 PC / 개발 환경 (Dev)       │         │   2. GitHub 저장소    │         │   3. Windows 운영서버 (Prod)         │
│ - 실행: npm run dev (코드 즉시 반영)  │  push   │ - develop: 개발/검수 │  pull   │ - 실행: PM2 + next start (고성능)   │
│ - DB  : DUKSANTEST1 (개발/테스트 DB) │ ──────▶ │ - main   : 운영 배포 │ ──────▶ │ - DB  : DUKSAN (운영 DB 단독 연결)  │
│ - 화면: 하단 빨간색 [개발 DB] 경고바 │         └──────────────────────┘         │ - 포트: :3000(사용자) / :3001(관리) │
└─────────────────────────────────────┘                                          └─────────────────────────────────────┘
```

---

## 2. 개발 환경 (현재 개발 PC) 구성 방법

1. 프로젝트 루트의 [.env.development.example](file:///c:/DuksanBI/.env.development.example)을 참고하여 개발 PC의 `.env`를 설정합니다.
   - `APP_ENV="development"`, `NEXT_PUBLIC_APP_ENV="development"` 설정 시 화면 최하단에 **빨간색 `개발 DB` 경고 상태바**가 항상 표시되어 운영 화면과의 혼동을 방지합니다.
   - `DATABASE_URL`을 테스트 DB(`DUKSANTEST1`)로 지정하면 개발 중 데이터 변경·삭제가 실제 운영 ERP/BI 데이터에 전혀 영향을 주지 않습니다.
2. 운영 DB(`DUKSAN`)의 자체 테이블(`DuksanBI_*` 22종) 구조를 테스트 DB(`DUKSANTEST1`)로 초기 복제할 때는 아래 명령을 실행합니다:
   ```powershell
   npm run db:sync-test
   ```
3. 일상 개발은 `develop` 브랜치에서 진행합니다:
   ```powershell
   git checkout -b develop
   npm run dev
   ```

---

## 3. 별도 Windows 운영서버 최초 구축 절차 (1회)

### 사전 준비물 (운영 Windows Server)
1. **Node.js LTS (v20 또는 v22 권장)** 설치: https://nodejs.org
2. **Git for Windows** 설치: https://git-scm.com

### 설치 단계 (관리자 권한 PowerShell)
```powershell
# 1. 운영서버 배포 폴더로 소스 복제
cd C:\
git clone https://github.com/duksan-info/DuksanBI.git
cd C:\DuksanBI

# 2. 운영용 .env 생성 및 설정
copy .env.production.example .env
notepad .env
# -> DATABASE_URL에 운영 DB(DUKSAN) 접속정보 입력 (테스트 DB는 제외)
# -> AUTH_SECRET에 32자 이상의 운영 전용 난수 문자열 입력 후 저장

# 3. 운영 DB에 DuksanBI 신규 테이블(22종) 및 프로시저(7종) 반영 (SSMS 또는 sqlcmd)
# - Database_Table/00_DuksanBI_Schema_Master.sql 실행
# - Database_SP/00_DuksanBI_SP_Master.sql 실행

# 4. 원클릭 초기 구축 스크립트 실행 (PM2 설치 + 빌드 + 서비스 기동 + 방화벽 + 재부팅 자동시작 등록)
powershell -ExecutionPolicy Bypass -File .\deploy\01_setup_windows_prod.ps1
```

구축 완료 후 상태 확인:
- **사용자 포털 (PC / 스마트폰 공통)**: `http://<운영서버IP>:3000`
- **관리자 콘솔 (사내망 전용)**: `http://<운영서버IP>:3001`

---

## 4. 일상 운영 배포 절차 (기능 개발 → 운영 반영)

1. **개발 PC**: 기능 개발 및 테스트 완료 후 `main` 브랜치에 반영 후 Push
   ```powershell
   git checkout main
   git merge develop
   git push origin main
   ```
2. **Windows 운영서버**: PowerShell에서 업데이트 스크립트 1줄 실행
   ```powershell
   cd C:\DuksanBI
   powershell -ExecutionPolicy Bypass -File .\deploy\02_deploy_prod_update.ps1
   ```
   > 빌드(`npm run build`)가 100% 성공한 경우에만 PM2가 재시작되므로, 만약 빌드 오류가 발생하더라도 기존 운영 중인 서비스는 중단되지 않습니다.

---

## 5. 운영서버 자주 쓰는 관리 명령어 (PM2)

| 작업 | 명령어 |
| :--- | :--- |
| 실행 상태 및 메모리 확인 | `npm run prod:status` (또는 `pm2 status`) |
| 실시간 로그 확인 | `npm run prod:logs` (또는 `pm2 logs`) |
| 환경변수(`.env`) 변경 후 재시작 | `npm run prod:restart` |
| 서비스 일시 중지 | `npm run prod:stop` |
| 장애 시 직전 커밋으로 즉시 롤백 | `git reset --hard HEAD~1` → `npm run build` → `npm run prod:restart` |

---

## 6. (선택) 도메인 및 HTTPS 연결 (Windows IIS 또는 Caddy)

스마트폰 외부 접속 및 보안 쿠키 사용을 위해 HTTPS 도메인(예: `https://bi.duksan.co.kr`)을 연결할 경우:
- **가장 간편한 방법 (Caddy 단일 실행 파일)**: 자동 Let's Encrypt SSL 인증서 발급 및 리버스 프록시(`bi.duksan.co.kr` → `localhost:3000`) 3줄 설정 지원
- **Windows 기본 IIS 활용**: IIS에 `ARR(Application Request Routing)` + `URL Rewrite` 모듈 설치 후 인바운드 규칙을 `http://127.0.0.1:3000/{R:1}`로 포워딩하고, 관리자 포털(`:3001`)은 사내 IP 대역에서만 직접 접속하도록 방화벽에서 제한합니다.

