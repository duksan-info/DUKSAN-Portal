# DUKSAN Portal 개발 · 릴리즈 · 무소스(Zero-Source) 무중단 운영 배포 매뉴얼

본 매뉴얼은 **개발 PC(`DUKSANTEST1`)**에서 기능을 개발·검증한 뒤, **원본 소스코드를 운영서버에 남기지 않고(`Zero-Source`)** **서비스 중단 `0.0초`(`Blue-Green 교대 기동`)**로 **Windows 운영서버(`DUKSAN`, `192.168.200.65`)**에 배포·관리하는 표준 절차를 안내합니다.

> **DuksanBI에서 처음 전환할 때는** [65번 서버 통합 전환 절차서](https://github.com/duksan-info/Duksan-Global-Portal/blob/main/deploy/CUTOVER_65_SINGLE_SERVER.md)를 먼저 따르세요. 이 서버에는 글로벌 포털(`duksan-global-portal`, `:4173`)도 같은 PM2로 함께 실행됩니다.

### 운영(LIVE) 서버 접속 주소
- **사용자 포털 (PC / 모바일 공통)**: http://192.168.200.65:3000
- **시스템 관리자 콘솔**: http://192.168.200.65:3001
- **게이트웨이 활성 슬롯 상태 확인**: http://192.168.200.65:3000/__bg_health
- **글로벌 진입 포털 (같은 서버)**: http://192.168.200.65:4173 ([Duksan-Global-Portal](https://github.com/duksan-info/Duksan-Global-Portal))

---

## 1. 핵심 운영 원칙 (3대 아키텍처 원칙)

1. **개발 DB(`DUKSANTEST1`) ↔ 운영 DB(`DUKSAN`) 엄격 분리**
   - 모든 개발과 테스트는 `DUKSANTEST1`에서 수행하며(화면 하단 빨간색 **`개발 DB`** 표시), 운영서버는 현업 전용 `DUKSAN` DB만 단독 연결합니다.
2. **무소스(Zero-Source) 보안 배포 (`main` ↔ `prod-runtime` 브랜치 이원화)**
   - **개발 PC (`origin/main`)**: `src/`, `prisma/`, `Database_Table/`, `Database_SP/` 등 전체 원본 소스를 관리합니다.
   - **운영 서버 (`origin/prod-runtime`)**: 컴파일된 실행 파일(`.next`, `.next-admin`)만 담긴 단일 커밋 브랜치만 수신합니다. 운영서버 디스크와 `.git` 이력에는 **`src/` 원본 코드, SQL 스크립트, `.js.map` 소스맵이 단 1개도 존재하지 않습니다.**
3. **개발 PC 선(先)빌드 + 운영서버 완전 무중단(Blue-Green) 교대 기동**
   - 빌드는 멀티코어 개발 PC에서 미리 수행하여 압축(`deploy/prebuilt-dist.tar.gz`, 약 4MB)하므로 **운영서버의 빌드 CPU 부하는 `0%`**입니다.
   - 운영서버 외부 포트(`:3000` 사용자 / `:3001` 관리자)는 상시 게이트웨이(`duksan-portal-gateway`)가 끊김 없이 유지하고, 내부 **`Slot A(:3100/:3101)` ↔ `Slot B(:3200/:3201)`** 중 대기 슬롯을 먼저 기동해 `HTTP 200` 정상 응답을 확인한 순간에만 트래픽을 **0ms 즉시 전환**합니다.

---

## 2. 전체 배포 및 구동 구조도

```mermaid
flowchart LR
    subgraph DEV ["1. 개발 PC (C:\DUKSAN-Portal - main 브랜치)"]
        Code["원본 소스 수정 및 검증\n(npm run dev / DUKSANTEST1)"]
        RelUI["화면 전용 빠른 출시\n(npm run release:ui)"]
        RelLive["정식 릴리즈 (DB 이관 포함)\n(npm run release:live)"]
        Code --> RelUI
        Code --> RelLive
    end

    subgraph GIT ["2. GitHub 원격 저장소"]
        MainBr[("origin/main\n(개발자 전용 원본 소스)")]
        RuntimeBr[("origin/prod-runtime\n(무소스 실행본 4MB · 단일 커밋)")]
        RelUI --> MainBr
        RelUI --> RuntimeBr
        RelLive --> MainBr
        RelLive --> RuntimeBr
    end

    subgraph PROD ["3. Windows 운영서버 (C:\DUKSAN-Portal - prod-runtime)"]
        GW["상시 무중단 게이트웨이\n(duksan-portal-gateway :3000 / :3001)"]
        SlotA["Slot A (.slots/a)\nUser :3100 / Admin :3101"]
        SlotB["Slot B (.slots/b)\nUser :3200 / Admin :3201"]
        LiveDB[("운영 LIVE DB\n(DUKSAN)")]
        RuntimeBr -->|"02_deploy_prod_update.ps1"| SlotA
        RuntimeBr -->|"교대 배포"| SlotB
        GW ==>|"활성 트래픽 (0ms 전환)"| SlotA
        GW -.->|"대기 / 워밍업 검증"| SlotB
        SlotA --> LiveDB
        SlotB --> LiveDB
    end

    RelLive -->|"DDL·SP·메뉴 안전 Upsert\n(현업 데이터 보존)"| LiveDB
```

---

## 3. 개발 PC vs 운영 서버 폴더 구조 비교

운영서버에는 보안상 원본 소스 폴더가 일절 존재하지 않으며 아래 파일만 유지됩니다.

```text
[운영서버 C:\DUKSAN-Portal 폴더 구조 (prod-runtime)]
DUKSAN-Portal/
├── .slots/                         # Blue-Green 교대 실행 슬롯 폴더
│   ├── a/                          #   - Slot A 실행 환경 (:3100 / :3101)
│   └── b/                          #   - Slot B 실행 환경 (:3200 / :3201)
├── deploy/
│   ├── 01_setup_windows_prod.ps1   # 최초 1회 운영서버 구축 스크립트
│   ├── 02_deploy_prod_update.ps1   # 일상 무중단 업데이트 배포 스크립트
│   ├── 05_rollback_slot.ps1        # 장애 시 1초 즉시 롤백 스크립트
│   ├── prebuilt-dist.tar.gz        # 소스맵이 제거된 컴파일 실행 압축본 (~4MB)
│   └── prebuilt-manifest.json      # 빌드 해시 및 패키지 링크 매니페스트
├── logs/                           # 게이트웨이 및 슬롯별 실행/에러 로그
├── node_modules/                   # 런타임 실행 패키지
├── scripts/
│   ├── bg-gateway.cjs              # :3000/:3001 무중단 리버스 프록시 게이트웨이
│   └── prebuilt-bundle.mjs         # 슬롯 압축해제·헬스체크·스왑 유틸리티
├── .bg-active-slot.json            # 현재 활성 슬롯 표시 ("a" 또는 "b")
├── .env                            # 운영 DB(DUKSAN) 접속정보 및 AUTH_SECRET (서버 전용)
├── ecosystem.config.cjs            # PM2 프로세스 정의 파일
├── next.config.mjs                 # 런타임 Next.js 설정
├── package.json                    # 런타임 스크립트 및 의존성 명시
└── package-lock.json               # 패키지 버전 고정 파일
```
> **확인 포인트**: `src/`, `prisma/`, `Database_Table/`, `Database_SP/`, `*.map` 파일은 운영서버에 존재하지 않는 것이 정상입니다.

---

## 4. [일상 배포 매뉴얼] 개발 ➔ 릴리즈 생성 ➔ 라이브 반영

일상 업무에서는 **개발 PC에서 1줄**, **운영 서버에서 1줄**만 실행하면 끝납니다.  
*(개발 PC에서 실행 중인 `npm run dev` 개발 서버를 끄지 않고 그대로 실행해도 됩니다.)*

### Step 1. 개발 PC(`C:\DUKSAN-Portal`)에서 릴리즈 만들기

수정 범위에 따라 **A** 또는 **B** 중 하나를 선택해 실행합니다.

#### [방법 A] 특정 화면 UI · 차트 · 조회 쿼리 · 서버 액션만 수정했을 때 *(가장 자주 사용 · 약 15~20초)*
DB 테이블이나 신규 메뉴 추가 없이 화면/로직만 고쳤을 때 사용합니다. LIVE DB 이관을 생략하여 매우 빠릅니다.

```powershell
# 기본 메시지로 빠른 릴리즈 생성
npm run release:ui

# 변경 사유 메시지를 직접 지정할 때
powershell -ExecutionPolicy Bypass -File .\deploy\04_release_ui_only.ps1 -Message "손익계산서 조회 필터 및 차트 개선"
```

#### [방법 B] 신규 테이블 · 저장 프로시저(SP) · 시스템 정의 코드 · 메뉴 트리를 추가했을 때 *(정식 릴리즈)*
`DUKSANTEST1`에서 추가한 신규 테이블/뷰(`Database_Table/`), 프로시저(`Database_SP/`), 시스템 정의 코드, 프로그램 및 메뉴 구성을 운영 `DUKSAN` DB에도 함께 반영할 때 사용합니다.

```powershell
# 기본 메시지로 정식 릴리즈 생성
npm run release:live

# 변경 사유 메시지를 직접 지정할 때
powershell -ExecutionPolicy Bypass -File .\deploy\03_release_to_live.ps1 -Message "표준원가 신규 분석 화면 및 메뉴 추가"
```

> **릴리즈 스크립트가 자동으로 처리하는 일:**
> 1. `npm run typecheck`: TypeScript 타입 오류 전수 검사 (오류 시 즉시 중단)
> 2. `npm run build:pack`: 개발 PC 멀티코어로 프로덕션 빌드 수행 후 `.map` 소스맵을 모두 제거하고 `prebuilt-dist.tar.gz` 생성
> 3. `origin/main` Push: 개발 원본 소스를 `main` 브랜치에 커밋·동기화 (`release:live`는 버전 태그 `vYYYY.MM.dd-HHmm` 자동 생성)
> 4. *(`release:live` 선택 시)* `DUKSANTEST1` ➔ `LIVE(DUKSAN)` 메타데이터 7종·DDL·SP 안전 Upsert **(현업 재무·원가·감사 데이터는 절대 덮어쓰거나 삭제하지 않음)**
> 5. `origin/prod-runtime` 발행: 원본 소스를 뺀 실행본 13개 파일만 운영 전용 브랜치로 발행

---

### Step 2. Windows 운영서버(`C:\DUKSAN-Portal`)에 무중단 반영하기

Step 1이 완료되면 운영서버 PowerShell을 열고 아래 명령어를 실행합니다. **현업 업무 시간 중에도 끊김(`0.0초`) 없이** 반영됩니다.

```powershell
cd C:\DUKSAN-Portal
powershell -ExecutionPolicy Bypass -File .\deploy\02_deploy_prod_update.ps1
```

> **운영 배포 스크립트 내부 자동 동작 (5단계):**
> 1. `origin/prod-runtime`에서 최신 무소스 실행본 수신 (현재 서비스 중인 슬롯은 100% 정상 응답 유지)
> 2. `package-lock.json` 해시 비교 — 변경이 없으면 `npm ci` 패키지 설치 생략
> 3. 현재 활성 슬롯이 `Slot A`이면 반대편 대기 슬롯인 **`Slot B`** 폴더(`.slots\b`)에 새 실행본 압축 해제 (반대의 경우 `Slot A`에 준비)
> 4. 대기 슬롯 백그라운드 기동 후 사용자(`/user-login`) 및 관리자(`/login`) 양쪽 모두 **`HTTP 200` 정상 응답이 올 때까지 워밍업 검증** *(만약 새 버전에 오류가 있으면 트래픽을 전환하지 않고 즉시 중단하여 운영 장애를 원천 차단)*
> 5. `.bg-active-slot.json`을 갱신하여 게이트웨이 트래픽을 **0ms 즉시 신규 슬롯으로 전환**한 뒤, 3초간 기존 슬롯의 진행 중 요청을 안전하게 마무리하고 구 슬롯만 정지하여 메모리를 회수

---

## 5. 긴급 장애 시 1초 즉시 롤백 (`prod:rollback`)

배포 직후 화면에서 예상치 못한 업무 로직 오류를 발견했을 때, **다시 빌드하거나 Git을 되돌릴 필요 없이** 직전 배포본이 그대로 보존되어 있는 반대편 슬롯으로 즉시 되돌릴 수 있습니다.

```powershell
cd C:\DUKSAN-Portal
npm run prod:rollback
# 또는: powershell -ExecutionPolicy Bypass -File .\deploy\05_rollback_slot.ps1
```
- 직전 슬롯 워커를 즉시 재기동 ➔ `HTTP 200` 확인 ➔ 게이트웨이 트래픽 무중단 원복까지 **약 2~3초 내 완료 (서비스 순단 `0.0초`)**됩니다.

---

## 6. 신규 Windows 운영서버 최초 구축 절차 (새 서버 이전 시 1회)

### 사전 준비물
1. **Node.js 24 LTS**: https://nodejs.org (같은 서버의 글로벌 포털이 22.13 이상 필요)
2. **Git for Windows**: https://git-scm.com

### 초기 설치 명령어 (관리자 권한 PowerShell)
```powershell
# 1. 원본 소스가 없는 prod-runtime 브랜치만 단일 커밋(--depth 1)으로 복제
cd C:\
git clone --branch prod-runtime --single-branch --depth 1 https://github.com/duksan-info/DUKSAN-Portal.git
cd C:\DUKSAN-Portal

# 2. 운영 전용 .env 생성 및 설정
copy .env.production.example .env
notepad .env
# -> DATABASE_URL에 운영 DB(DUKSAN) 접속정보 입력 (테스트 DB 제외)
# -> AUTH_SECRET에 32자 이상의 운영 전용 난수 문자열 입력 후 저장 (글로벌 포털과 반드시 다른 값)

# 3. 원클릭 초기 구축 실행 (PM2 설치 + Slot A & 게이트웨이 기동 + 방화벽 3000/3001 + 재부팅 자동복구 스케줄러 등록)
powershell -ExecutionPolicy Bypass -File .\deploy\01_setup_windows_prod.ps1
```

구축 완료 후 접속 주소:
- **사용자 포털 (PC / 모바일 공통)**: http://192.168.200.65:3000 (`http://<운영서버IP>:3000`)
- **시스템 관리자 콘솔**: http://192.168.200.65:3001 (`http://<운영서버IP>:3001`)
- **게이트웨이 활성 슬롯 상태 확인**: http://192.168.200.65:3000/__bg_health (`http://<운영서버IP>:3000/__bg_health`)

---

## 7. 운영서버 일상 관리 명령어 요약

> **공용 PM2 주의:** 글로벌 포털과 PM2를 함께 사용하므로 `pm2.cmd delete all`, `stop all`, `restart all`, `kill`을 사용하지 마세요. 모든 명령은 설치할 때와 같은 Windows 계정의 관리자 권한 PowerShell에서 실행합니다.
> `pm2.cmd restart ecosystem.config.cjs`는 게이트웨이를 재시작하고 대기 슬롯까지 켜므로 `.env` 반영에는 사용하지 않습니다.

운영서버 `C:\DUKSAN-Portal` 경로에서 아래 명령어를 사용할 수 있습니다. *(PowerShell 보안정책이 엄격한 서버에서는 `npm` 대신 `npm.cmd`, `pm2` 대신 `pm2.cmd`를 입력하세요.)*

| 작업 목적 | 실행 명령어 |
| :--- | :--- |
| **프로세스 상태 · 메모리 · 활성 슬롯 확인** | `pm2.cmd status` |
| **현재 연결된 활성 슬롯(`a`/`b`) 확인** | `Get-Content .\.bg-active-slot.json` |
| **실시간 통합 로그 보기** | `pm2.cmd logs` *(종료: `Ctrl + C`)* |
| **에러 로그 최근 30줄 확인 (Slot A 기준)** | `Get-Content .\logs\user-a-error.log -Tail 30` |
| **게이트웨이 로그 확인** | `Get-Content .\logs\gateway-error.log -Tail 30` |
| **`.env` 환경변수 수정 후 반영 (무중단)** | `powershell -ExecutionPolicy Bypass -File .\deploy\02_deploy_prod_update.ps1` |
| **직전 배포 슬롯으로 무중단 롤백** | `powershell -ExecutionPolicy Bypass -File .\deploy\05_rollback_slot.ps1` |

---

## 8. 자주 묻는 질문 (FAQ & 주의사항)

1. **Q. 개발 PC에서 `02_deploy_prod_update.ps1`을 실수로 실행하면 `src/` 소스가 지워지나요?**
   - **아니요.** `02_deploy_prod_update.ps1` 최상단에 안전 장치가 내장되어 있어 `.env`에 `DUKSANTEST` 또는 `APP_ENV="development"`가 있으면 즉시 실행을 차단하고 원본 소스를 보호합니다.
2. **Q. 현업 사용자가 화면을 열어 두고 작업 중일 때 배포하면 창이 닫히거나 튕기나요?**
   - **아니요.** 게이트웨이가 `:3000`/`:3001` 연결을 계속 유지하고 백그라운드에서 새 슬롯이 완전히 준비된 뒤 전환하므로 끊김이 없으며, 사용자가 열어 둔 탭 목록도 브라우저 `localStorage`에 영구 보존됩니다.
3. **Q. 운영서버를 완전히 철거하거나 폴더를 통째로 지워야 할 때는 어떻게 하나요?**
   - 먼저 `.env` 파일을 백업한 뒤, `C:\DUKSAN-Portal`에서 `pm2.cmd delete ecosystem.config.cjs` ➔ `pm2.cmd save --force` 순서로 덕산 포탈 프로세스만 내린 다음 폴더를 삭제하세요. `delete all`이나 `kill`을 쓰면 글로벌 포털도 함께 중단됩니다.
