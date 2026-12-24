# DUKSAN Portal
덕산약품 통합 업무 포탈 & 경영정보 시스템 (구 `DuksanBI` 계승)

> **[필독] 작업 진행 내역 및 향후 할 일:** 본 프로젝트의 현재까지 완료된 작업과 앞으로 수행해야 할 과제(`prod-runtime` 발행, 65번 서버 통합 전환 등)는 **[WORK_PROGRESS.md](./WORK_PROGRESS.md)** 를 반드시 먼저 읽어 주세요.

- **Git 원격 저장소:** https://github.com/duksan-info/DUKSAN-Portal
- **운영(LIVE) 서버:** `http://192.168.200.65:3000` (사용자) / `http://192.168.200.65:3001` (관리자) — 기존 DuksanBI 서버를 전환
- **글로벌 진입 포털 (같은 서버):** `http://192.168.200.65:4173` ([Duksan-Global-Portal](https://github.com/duksan-info/Duksan-Global-Portal))

Next.js 16 (App Router, Server Actions), React, TypeScript, Tailwind CSS, Prisma (`@prisma/adapter-mssql`), Microsoft SQL Server(영림원 K-System ERP 직접 연동) 기반의 고성능 엔터프라이즈 통합 업무 포탈 및 시스템 관리자 콘솔입니다.

> **DB 접두사 정책:** 모든 자체 생성 테이블·뷰·저장 프로시저는 **`DuksanPortal_*`** 접두사로 분리 운영하며, 종료 후 보관 중인 `DuksanBI`를 되살릴 수 있도록 `DUKSAN` / `DUKSANTEST1` 내 기존 `DuksanBI_*` 객체는 삭제하지 않고 그대로 보존합니다.

---

## 주요 기능 및 아키텍처

- **Web Framework:** Next.js 16 (App Router, React Server Components, Server Actions)
- **UI & Adaptive UX:** Tailwind CSS, Lucide Icons, 데스크톱·스마트폰 겸용 **능동형(Adaptive) 단일 소스 화면 구조** (`Web` / `Mobile` / `Common` 메뉴 분리 지원) + **전역 시트 레이아웃 커스터마이징** (`src/components/ui/sheet-layout/` — 컬럼 순서·너비·숨기기·행높이 저장)
- **ORM & DB Adapter:** Prisma 7 + `@prisma/adapter-mssql` & `mssql` 커넥션 풀링
- **Database:** Microsoft SQL Server (`DUKSANTEST1` 개발 DB ↔ `DUKSAN` 운영 LIVE DB 이원화 및 다중 선택 접속 지원)
- **듀얼 포트 구동 환경:**
  - **사용자 포털 (PC / 모바일 공통):** 로컬 `http://localhost:3000` / 운영 `http://192.168.200.65:3000` (`/user-login`)
  - **시스템 관리자 콘솔:** 로컬 `http://localhost:3001` / 운영 `http://192.168.200.65:3001` (`/login`)
- **핵심 관리 모듈:**
  - **글로벌 포털 접근 권한 관리 (`SYS_GLOBAL_ACCESS` / `/admin/global-access`):** `Duksan-Global-Portal` 로그인 사용자의 서비스별(`덕산 포탈` · `DUKSAN BI` · `Duksan WMS`) 접근 허용/차단 통합 제어 (`dbo.DuksanPortal_GlobalServiceAccess`)
  - **IT팀 전용 통합 자산·인프라·문서 관리 (`IT_0001`~`IT_0005`):** `GRP_IT` 그룹 전용 서버 사이드 RBAC, IP 스캔·자동 배정·070/내선 관리·라이선스·장비·문서 자료실
  - **표준원가·재무·경영정보 (`STDCOST_0001`~`0016`, 손익/재무상태표 등):** 영림원 K-System ERP 실시간 조회 및 원가 산출·차이 분석
- **운영 프로세스 매니저:** Windows Server + PM2 (`ecosystem.config.cjs`) **무소스(Zero-Source) + 완전 무중단 Blue-Green 교대 기동** 지원 (`duksan-portal-gateway`)

---

## 개발(`DUKSANTEST1`) ↔ 운영(`DUKSAN`) 분리 및 릴리즈 파이프라인

DUKSAN Portal은 운영 ERP/포탈 데이터의 무결성을 보호하기 위해 **모든 개발 및 테스트를 `DUKSANTEST1`(개발 DB)에서 수행**하고, 검증이 완료된 기능만 **릴리즈 파이프라인(`release:live` / `release:ui`)**을 통해 `DUKSAN`(LIVE DB)과 별도 Windows 운영서버(`192.168.200.65`)에 반영합니다.

### 1. 전체 개발·검증·무소스 무중단 릴리즈 아키텍처

```mermaid
flowchart LR
    subgraph DEV ["1. 개발 환경 (개발 PC - main 브랜치)"]
        DevApp["Next.js 개발 서버 (:3000 / :3001)"]
        TestDB[("기본 DB: DUKSANTEST1\n(개발·테스트 / 하단 빨간 경고바)")]
        LiveRead[("선택 DB: DUKSAN LIVE\n(로그인 드롭다운 대조용)")]
        DevApp -->|"기본 연결 (default)"| TestDB
        DevApp -.->|"선택 조회 (db2)"| LiveRead
    end

    subgraph RELEASE ["2. 통합 릴리즈 파이프라인 (release:live / release:ui)"]
        Step1["1단계: TypeScript 검증 (typecheck)"]
        Step2["2단계: 프로덕션 선빌드 + 소스맵 제거 패키징 (build:pack)"]
        Step3["3단계: origin/main 커밋 · 버전 태그 Push"]
        Step4["4단계: (release:live) LIVE DB 안전 이관 (db:promote-live)"]
        Step5["5단계: origin/prod-runtime 무소스 실행본 단독 발행"]
        Step1 --> Step2 --> Step3 --> Step4 --> Step5
    end

    subgraph PROD ["3. Windows 운영서버 (192.168.200.65 - prod-runtime)"]
        GW["상시 게이트웨이 (duksan-portal-gateway :3000 / :3001)"]
        Slots["Blue-Green 슬롯 (Slot A :3100/:3101 ↔ Slot B :3200/:3201)"]
        LiveDB[("단독 DB: DUKSAN LIVE\n(현업 전용 / 테스트 DB 차단)")]
        GW ==>|"0ms 무중단 전환"| Slots
        Slots -->|"단독 연결"| LiveDB
    end

    TestDB -->|"DDL · SP · 메타데이터 7종 안전 Upsert"| Step4
    Step4 --> LiveDB
    Step5 -->|"02_deploy_prod_update.ps1"| Slots
```

---

### 2. 표준 개발 ➔ 테스트 ➔ LIVE 릴리즈 절차 (5단계)

#### Step 1. (필요 시) 운영 DB 최신 환경을 개발 DB로 동기화
운영(`DUKSAN`)의 최신 테이블·SP·시스템코드·메뉴 구성을 개발 DB(`DUKSANTEST1`)에 맞출 때 실행합니다.
```powershell
npm run db:sync-test
```

#### Step 2. `DUKSANTEST1` 개발 DB에서 기능 개발 및 검증
개발 서버를 실행하고 일상 개발을 진행합니다.
```powershell
npm run dev
# (pnpm / Node v24 환경에서 직접 기동 시: next dev --webpack -p 3000 / ADMIN_PORTAL=true next dev --webpack -p 3001)
```
- **기본 로그인 (`default`):** `덕산 개발 (DUKSANTEST1)`로 자동 선택되며, 화면 하단에 빨간색 **`개발 DB`** 경고 상태바가 표시됩니다.
- **운영 LIVE 비교 확인 (`db2`):** 로그인 드롭다운에서 **`덕산 운영 LIVE (DUKSAN)`**를 선택해 실제 운영 데이터와 비교 검증할 수 있습니다.

#### Step 3. 신규 DB 객체(테이블/뷰/SP) 추가 시 마스터 SQL 등록
개발 중 `DUKSANTEST1`에 새로운 테이블이나 저장 프로시저를 추가한 경우, 릴리즈 시 `LIVE(DUKSAN)`에도 자동 반영되도록 아래 폴더에 SQL을 함께 등록합니다.
- **신규 테이블/뷰:** `Database_Table/` 폴더에 개별 SQL 추가 및 `Database_Table/00_DuksanPortal_Schema_Master.sql` 반영
- **신규/수정 프로시저:** `Database_SP/` 폴더에 개별 SQL 추가 및 `Database_SP/00_DuksanPortal_SP_Master.sql` 반영

#### Step 4. 테스트 완료 후 릴리즈 실행 (상황별 2가지 명령어)
```powershell
# [A] 화면 UI / 차트 / 조회 쿼리 / 서버 액션만 수정한 경우 (DB 이관 생략 · 약 15~20초 고속 출시)
npm run release:ui

# [B] 신규 테이블 / SP / 시스템 정의 코드 / 메뉴 트리가 추가·변경된 경우 (LIVE DB 안전 이관 포함)
npm run release:live
```
> **자동 수행 내역:**
> 1. `npm run typecheck`: TypeScript 컴파일 및 타입 무결성 검사 (오류 시 즉시 중단)
> 2. `npm run build:pack`: 프로덕션 선(先)빌드 후 `.map` 소스맵을 모두 제거하고 `deploy/prebuilt-dist.tar.gz` 생성
> 3. `origin/main` Push: 원본 소스를 `main` 브랜치에 커밋·태그 동기화 (`release:live` 시 `vYYYY.MM.dd-HHmm` 태그 자동 생성)
> 4. *(`release:live` 전용)* `npm run db:promote-live`: `DUKSANTEST1` ➔ `LIVE(DUKSAN)` DDL·SP·메타데이터 7종 안전 Upsert (**현업 데이터 보존**)
> 5. `origin/prod-runtime` 발행: 원본 소스(`src/`, `prisma/`, SQL)를 뺀 실행본 13개 파일만 운영 전용 브랜치로 단일 Orphan 커밋 발행

#### Step 5. 별도 Windows 운영서버(`192.168.200.65`) 완전 무중단(Blue-Green) 업데이트
```powershell
cd C:\DUKSAN-Portal
powershell -ExecutionPolicy Bypass -File .\deploy\02_deploy_prod_update.ps1
```
> - 외부 포트(`:3000` / `:3001`)는 상시 게이트웨이(`duksan-portal-gateway`)가 끊김 없이 유지합니다.
> - 대기 슬롯(`Slot A` ↔ `Slot B`)에 새 버전을 풀고 먼저 기동해 **HTTP 200 응답이 확인된 순간에만 트래픽을 0ms 즉시 전환**합니다.
> - 배포 직후 이상 발견 시 `npm run prod:rollback` (또는 `deploy\05_rollback_slot.ps1`)으로 재빌드 없이 1초 만에 직전 슬롯으로 즉시 복구됩니다.

---

## 환경 변수 및 다중 데이터베이스 설정 (`.env`)

### 1. 개발 PC / 개발서버용 `.env` (템플릿: [.env.development.example](./.env.development.example))
```env
APP_ENV="development"
NEXT_PUBLIC_APP_ENV="development"

# 1. 기본 선택 DB (default): 개발/테스트 DB
DATABASE_URL="sqlserver://<DB_HOST>:<DB_PORT>;database=DUKSANTEST1;user=<DB_USER>;password=<DB_PASSWORD>;encrypt=true;trustServerCertificate=true"
DATABASE_NAME="덕산 개발 (DUKSANTEST1)"

# 2. 보조 선택 DB (db2): 운영 LIVE DB
DATABASE_URL_2="sqlserver://<DB_HOST>:<DB_PORT>;database=DUKSAN;user=<DB_USER>;password=<DB_PASSWORD>;encrypt=true;trustServerCertificate=true"
DATABASE_NAME_2="덕산 운영 LIVE (DUKSAN)"

# 3. 로그인 드롭다운 목록 및 LIVE 이관 대상 URL
DB_OPTIONS="default:덕산 개발 (DUKSANTEST1),db2:덕산 운영 LIVE (DUKSAN)"
LIVE_DATABASE_URL="sqlserver://<DB_HOST>:<DB_PORT>;database=DUKSAN;user=<DB_USER>;password=<DB_PASSWORD>;encrypt=true;trustServerCertificate=true"

AUTH_SECRET="duksan-portal-dev-local-secret-key-change-in-prod"
```

### 2. Windows 운영서버(`192.168.200.65`)용 `.env` (템플릿: [.env.production.example](./.env.production.example))
```env
NODE_ENV="production"
APP_ENV="production"
NEXT_PUBLIC_APP_ENV="production"

# 같은 서버의 Duksan-Global-Portal AUTH_SECRET 과 반드시 다른 값
AUTH_SECRET="CHANGE_THIS_TO_A_STRONG_RANDOM_PRODUCTION_SECRET_64_CHARS"

# 운영 데이터베이스 단독 연결
DATABASE_URL="sqlserver://<DB_HOST>:<DB_PORT>;database=DUKSAN;user=<DB_USER>;password=<DB_PASSWORD>;encrypt=true;trustServerCertificate=true"
DATABASE_NAME="덕산 포탈 (DUKSAN)"
DB_OPTIONS="default:덕산 포탈 (DUKSAN)"

# 글로벌 포털 자동 로그인: Duksan-Global-Portal 의 npm run sso:link 가 자동으로 입력
SSO_EXCHANGE_SECRET=""
GLOBAL_PORTAL_INTERNAL_URL="http://127.0.0.1:4173"
```

### 3. 세션 격리 및 쿠키 충돌 방지 (`src/lib/auth.ts`, `src/proxy.ts`)
- **세션 쿠키명 독립 분리:** `duksan_portal_user_session`, `duksan_portal_admin_session`, `duksan_portal_session`을 사용하여 기존 `DuksanBI`(`duksanbi_*_session`) 및 `Duksan-Global-Portal`(`duksan_global_session`)과 브라우저 쿠키가 충돌하지 않습니다.
- **글로벌 포털 자동 로그인 (`src/app/api/sso/callback/route.ts`):** 글로벌 포털의 일회용 코드를 서버끼리 확인해 일반 사용자 세션을 발급합니다. `Duksan-Global-Portal`에서 `npm run sso:link`로 설정하며, 관리자 콘솔(:3001)은 대상이 아닙니다.
- **덕산 포탈 접근 권한 (`src/lib/portal-access.ts`):** `글로벌 포털 접근 권한 관리`에서 덕산 포탈을 끈 사용자는 직접 로그인도 할 수 없습니다.
- **동적 DB 컨텍스트:** 선택된 DB 키(`default`, `db2`)가 서명된 세션 토큰에 바인딩되어 요청별 Prisma Client / MSSQL 풀로 라우팅됩니다.

---

## 데이터베이스 객체 현황 및 동기화·이관 도구

### 1. DB 동기화 vs LIVE 이관 스크립트 비교

| 구분 | 명령어 | 방향 | 동작 내용 및 안전 장치 |
| :--- | :--- | :---: | :--- |
| **개발 DB 동기화** | `npm run db:sync-test` (`scripts/sync-to-testdb.mjs`) | `LIVE (DUKSAN)` ➔ `DEV (DUKSANTEST1)` | 마스터 테이블·뷰·SP 생성 후 시스템 코드, 프로그램, 메뉴, 권한 및 초기 기초 데이터를 개발 DB로 복제 |
| **운영 LIVE 이관** | `npm run db:promote-live` (`scripts/promote-to-livedb.mjs`) | `DEV (DUKSANTEST1)` ➔ `LIVE (DUKSAN)` | 신규 테이블/뷰 DDL(`IF NOT EXISTS`) + 최신 SP 7종 반영 + **메타데이터 7개 테이블만 안전 Upsert** (현업 업무 데이터 보존) |

> **`db:promote-live` 자동 Upsert 대상 메타데이터 테이블 (7종):**  
> `DuksanPortal_SysCodeMajor`, `DuksanPortal_SysCodeMinor`, `DuksanPortal_MenuFunction`, `DuksanPortal_MenuProcess`, `DuksanPortal_Program`, `DuksanPortal_Menu`, `DuksanPortal_PermissionGroup`

### 2. 자체 데이터베이스 객체 현황 (`DuksanPortal_*` 접두사)

상세 명세는 [Database_Table/README.md](./Database_Table/README.md) 및 [Database_SP/README.md](./Database_SP/README.md)에서 확인할 수 있습니다.

1. **자체 관리 테이블 (26종, `Database_Table/`):**
   - **시스템 정의 코드 (2종):** `DuksanPortal_SysCodeMajor`, `DuksanPortal_SysCodeMinor`
   - **3-Tier 메뉴 및 프로그램 체계 (4종):** `DuksanPortal_MenuFunction`, `DuksanPortal_MenuProcess`, `DuksanPortal_Program`, `DuksanPortal_Menu` (`AppType`: `Web`/`Mobile`/`Common`)
   - **RBAC 역할 기반 권한 (4종):** `DuksanPortal_PermissionGroup`, `DuksanPortal_UserGroupAssignment`, `DuksanPortal_GroupMenuPermission`, `DuksanPortal_UserMenuPermission`
   - **글로벌 포털 서비스 접근 권한 (1종):** `DuksanPortal_GlobalServiceAccess` (`userId`별 `덕산 포탈`·`DUKSAN BI`·`Duksan WMS` 접근 허용 여부)
   - **시스템 설정·감사 (2종):** `DuksanPortal_SystemSetting`, `DuksanPortal_AuditEvent`
   - **경영·재무·표준원가 분석 (10종):** `DuksanPortal_RevenueChannel`, `DuksanPortal_MonthlyIncomeStatement`, `DuksanPortal_MonthlyFinancialPosition`, `DuksanPortal_StdCostVersion`, `DuksanPortal_StdMaterialPrice`, `DuksanPortal_StdCostCenterRate`, `DuksanPortal_StdBomRouting`, `DuksanPortal_StdCostRollupResult`, `DuksanPortal_StdVsActualVariance`, `DuksanPortal_StdBatchJobLog`
   - **IT팀 통합 자산·인프라·문서 관리 (3종):** `DuksanPortal_IT_Document`, `DuksanPortal_IT_LedgerItem`, `DuksanPortal_IT_ChangeLog`
2. **전용 저장 프로시저 (7종, `Database_SP/`):**
   - `DuksanPortal_USER` (ERP 계정 연동 로그인 검증)
   - `DuksanPortal_SP_GetAccessibleMenus` (사용자/그룹별 접근 가능 메뉴 실시간 조회)
   - `DuksanPortal_SP_GetMonthlyFinancialPosition` / `DuksanPortal_SP_GetMonthlyIncomeStatement`
   - `DuksanPortal_SP_STDCOST_SYNC_MASTER` / `DuksanPortal_SP_STDCOST_ROLLUP_BATCH` / `DuksanPortal_SP_STDCOST_VARIANCE_BATCH`
3. **데이터베이스 뷰 (3종):**
   - `DuksanPortal_V_ActiveMenuTree`, `DuksanPortal_V_UserMenuAccessible`, `DuksanPortal_V_MonthlyFinancialSummary`
4. **영림원 K-System ERP 원천 연동 (Read-Only 원칙):**
   - ERP 원천 테이블/뷰 **23종** (`_TCAUser`, `_TDADept`, `_TDAItem`, `_TESMBDStdCost*` 등) 및 ERP 표준 SP **14종** 직접 호출·참조

---

## 별도 Windows 운영서버(`192.168.200.65`) 구축 및 운영 가이드

DuksanBI 종료부터 시작하는 최초 전환은 [65번 서버 통합 전환 절차서](https://github.com/duksan-info/Duksan-Global-Portal/blob/main/deploy/CUTOVER_65_SINGLE_SERVER.md)를, 이후 운영은 [deploy/README_WINDOWS_DEPLOY.md](./deploy/README_WINDOWS_DEPLOY.md)를 따르세요.

### 1. 최초 1회 Windows 운영서버 구축 (관리자 권한 PowerShell)
```powershell
# 1) 무소스 실행 전용 브랜치(prod-runtime)만 단일 커밋으로 복제 및 운영 전용 .env 작성
cd C:\
git clone --branch prod-runtime --single-branch --depth 1 https://github.com/duksan-info/DUKSAN-Portal.git
cd C:\DUKSAN-Portal
copy .env.production.example .env
notepad .env   # 운영 DB(DUKSAN) 접속정보 및 DUKSAN-Portal 전용 AUTH_SECRET 입력

# 2) 원클릭 초기 구축 (PM2 설치 + 무중단 게이트웨이 & Slot A 기동 + 방화벽 3000/3001 + 재부팅 자동시작)
powershell -ExecutionPolicy Bypass -File .\deploy\01_setup_windows_prod.ps1
```

### 2. PM2 프로덕션 관리 명령어
```powershell
npm run prod:status    # 실행 상태, CPU 및 메모리 점유율 확인
npm run prod:logs      # 사용자(3000)·관리자(3001) 실시간 로그 확인
npm run prod:restart   # 전체 재시작 (순단 발생, 대기 슬롯까지 기동됨. .env 변경은 02_deploy_prod_update.ps1로 반영)
npm run prod:rollback  # 직전 배포 슬롯으로 1초 무중단 즉시 롤백
npm run prod:stop      # 서비스 일시 중지
npm run prod:start     # 서비스 시작 (ecosystem.config.cjs 기준)
```

---

## 빠른 시작 (Quick Start) 및 전체 스크립트

```powershell
# 로컬 개발 및 빌드
npm install              # 의존성 설치 (postinstall 시 prisma generate 자동 실행)
npm run dev              # 사용자(:3000) + 관리자(:3001) 개발 서버 동시 실행
npm run dev:user         # 사용자 포털만 실행 (Port 3000)
npm run dev:admin        # 관리자 콘솔만 실행 (Port 3001)
npm run build:pack       # 사용자 + 관리자 프로덕션 선빌드 및 무소스 패키지 생성
npm run typecheck        # TypeScript 정적 타입 검사
npm run lint             # ESLint 코드 품질 검사

# LIVE 이관 · 정식 릴리즈
npm run db:promote-live  # DEV(DUKSANTEST1) ➔ LIVE(DUKSAN) 스키마·SP·메뉴·코드 안전 Upsert
npm run release:ui       # 화면/로직 전용 고속 무소스 릴리즈 (origin/main + origin/prod-runtime)
npm run release:live     # 타입검증 ➔ 선빌드 ➔ main 태그 Push ➔ LIVE DB 이관 ➔ prod-runtime 발행

# Prisma 유틸리티
npm run db:generate      # 멀티 스키마(prisma/) 기반 Prisma Client 생성
npm run db:studio        # 기본 DB(DUKSANTEST1) Prisma Studio 실행
```

---

## 프로젝트 구조

```text
DUKSAN-Portal/
├── src/
│   ├── app/
│   │   ├── (admin)/admin/          # 시스템 관리자 콘솔 (사용자, 권한그룹, 글로벌 접근권한, 시스템코드, 메뉴 등)
│   │   ├── (auth)/                 # 로그인/회원가입 화면 (동적 DB 선택 드롭다운 포함)
│   │   ├── user-dashboard/         # 사용자 포털 라우트 (재무, 표준원가, IT관리, 시스템 등)
│   │   └── actions/                # Next.js Server Actions (global-access, it/, stdcost/, admin-* 등)
│   ├── components/
│   │   ├── admin/screens/          # 관리자 및 공용 관리 화면 (global-access-screen.tsx 포함)
│   │   ├── ui/sheet-layout/        # 전역 시트 컬럼 순서·너비·숨기기·행높이 커스터마이징 엔진
│   │   ├── erp/
│   │   │   ├── adaptive/           # 데스크톱·스마트폰 겸용 능동형(Adaptive) 공통 UI 프레임워크
│   │   │   ├── screens/            # 업무 모듈별 ERP 화면 (it/, stdcost/, finance/ 등)
│   │   │   ├── erp-workspace.tsx   # 멀티 탭 워크스페이스 및 모바일 상·하단 쉘 통합 레이아웃
│   │   │   └── mobile-erp-shell-bars.tsx
│   │   └── ...
│   ├── lib/
│   │   ├── auth.ts                 # 세션 서명/검증(duksan_portal_*_session) 및 DB 컨텍스트 바인딩
│   │   ├── db.ts                   # 다중 DB Prisma Client / MSSQL 커넥션 풀 관리
│   │   ├── db-config.ts            # .env 기반 DB 목록 파싱 및 개발/운영 DB 판별
│   │   ├── it-asset-auth.ts        # IT팀(GRP_IT) 전용 서버 사이드 RBAC 가드
│   │   ├── it-asset-config.ts      # IT 통합 대장 13개 시트 메타데이터 정의
│   │   └── menu-tree.ts            # Web / Mobile / Common 메뉴 트리 빌드 및 프로그램 코드 정규화
│   └── proxy.ts                    # Next.js 미들웨어 (세션 쿠키 및 포트별 접근 라우팅 보호)
├── Database_Table/                 # 자체 관리 테이블(26종) DDL 및 마스터 스키마 SQL
├── Database_SP/                    # 전용 저장 프로시저(7종) 및 마스터 SP SQL
├── deploy/                         # Windows 운영서버 초기 구축·업데이트·릴리즈·롤백 PowerShell 스크립트
│   ├── 01_setup_windows_prod.ps1   # 운영서버 최초 1회 구축 자동화
│   ├── 02_deploy_prod_update.ps1   # 운영서버 완전 무중단(Blue-Green) 업데이트
│   ├── 03_release_to_live.ps1      # LIVE DB 안전 이관 + 태그 + prod-runtime 정식 릴리즈
│   ├── 04_release_ui_only.ps1      # 화면/로직 전용 고속 무소스 릴리즈
│   ├── 05_rollback_slot.ps1        # 장애 시 1초 즉시 롤백 스크립트
│   └── README_WINDOWS_DEPLOY.md    # Windows 운영서버(192.168.200.65) 상세 매뉴얼
├── scripts/
│   ├── bg-gateway.cjs              # :3000/:3001 무중단 Blue-Green 리버스 프록시 게이트웨이
│   ├── prebuilt-bundle.mjs         # 무소스 패키징·슬롯 준비·헬스체크·prod-runtime 발행 유틸리티
│   ├── sync-to-testdb.mjs          # LIVE(DUKSAN) ➔ DEV(DUKSANTEST1) 동기화 스크립트
│   └── promote-to-livedb.mjs       # DEV(DUKSANTEST1) ➔ LIVE(DUKSAN) 안전 이관 스크립트
├── prisma/                         # 도메인별 분할 Prisma 스키마 (base, system, finance, sale 등)
├── WORK_PROGRESS.md                # ★ 작업 진행 내역 및 앞으로 해야 할 작업(To-Do) 목록
├── ecosystem.config.cjs            # Windows 운영서버용 PM2 Blue-Green 설정 파일
├── .env.development.example        # 개발 환경용 .env 템플릿 (DUKSANTEST1 기본 + DUKSAN 선택)
└── .env.production.example         # Windows 운영서버용 .env 템플릿 (DUKSAN 단독)
```

---

## 업무 구분(모듈) 표준 아키텍처 및 개발 규칙

### 1. 동적 업무 구분(`시스템 정의 코드 1001`) 및 표준 디렉터리 매핑

| 업무 구분 (한글) | 모듈 영문 키 | 프론트엔드(UI) 폴더 경로 | 백엔드(Server Action) 폴더 경로 | 기본 URL 라우팅 접두사 | 담당 업무 도메인 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **재무** | `finance` | `src/components/erp/screens/finance/` | `src/app/actions/finance/` | `/user-dashboard/finance/...` | 재무상태표, 손익계산서, 자금, 회계 결산 |
| **영업** | `sale` | `src/components/erp/screens/sale/` | `src/app/actions/sale/` | `/user-dashboard/sale/...` | 채널별 매출 실적, 수주/매출 대장, 거래처 분석 |
| **생산** | `product` | `src/components/erp/screens/product/` | `src/app/actions/product/` | `/user-dashboard/product/...` | 생산 계획, 제조 공정 관리, 설비 가동률, 품질(QC) |
| **구매** | `purchase` | `src/components/erp/screens/purchase/` | `src/app/actions/purchase/` | `/user-dashboard/purchase/...` | 원자재 발주, 입고 검수, 단가 변동 및 공급사 관리 |
| **예산** | `budget` | `src/components/erp/screens/budget/` | `src/app/actions/budget/` | `/user-dashboard/budget/...` | 부서별 예산 편성, 집행 실적, 예실 대비 분석 |
| **원가** | `cost` | `src/components/erp/screens/cost/` | `src/app/actions/cost/` | `/user-dashboard/cost/...` | 제조원가명세서, 제품별 원가 분석, 간접비 배부 |
| **표준원가** | `stdcost` | `src/components/erp/screens/stdcost/` | `src/app/actions/stdcost/` | `/user-dashboard/stdcost/...` | 표준원가 기준정보, 수율·로스율, 원가 산출 및 차이 분석 |
| **인사** | `hr` | `src/components/erp/screens/hr/` | `src/app/actions/hr/` | `/user-dashboard/hr/...` | 사원 정보 대장, 부서 조직도, 인원/근태 현황 |
| **IT관리** | `it` | `src/components/erp/screens/it/` | `src/app/actions/it/` | `/user-dashboard/it/...` | IT 통합 현황, IP/서버/070·내선, 라이선스, 장비, 문서 자료실 (`GRP_IT` 전용) |
| **실험실** | `lab` | `src/components/erp/screens/lab/` | `src/app/actions/lab/` | `/user-dashboard/lab/...` | 시약·원료 시험성적(COA), 품질 분석 지표 |
| **시스템** | `system` | `src/components/erp/screens/system/` | `src/app/actions/system/` | `/user-dashboard/system/...` | 시스템 정의 코드, 글로벌 포털 접근 권한(`SYS_GLOBAL_ACCESS`), 프로그램·메뉴·권한 관리 |
| **공통** | `common` | `src/components/erp/screens/common/` | `src/app/actions/common/` | `/user-dashboard` | 통합 대시보드 홈, 즐겨찾기, 개인 환경설정 |

---

### 2. 능동형(Adaptive) 화면 개발 및 모바일 메뉴(`AppType`) 원칙

1. **단일 소스 데스크톱·스마트폰 겸용 개발 (`src/components/erp/adaptive/`):**
   - 모바일용 별도 URL이나 중복 페이지를 만들지 않고, 하나의 화면 컴포넌트에서 `useAdaptiveViewport()`, `AdaptiveFilterBar`, `AdaptiveDataTable`, `AdaptiveSplitView`를 사용하여 데스크톱 고밀도 그리드와 스마트폰 터치 카드 UI를 자동 전환합니다.
   - 모든 테이블은 `GlobalTableSheetEnhancer` 및 `sheet-layout`을 통해 컬럼 순서·너비·숨기기·행높이를 개인화 저장할 수 있습니다.
2. **웹(`Web`) / 모바일(`Mobile`) 시스템 메뉴 분리 배치:**
   - `시스템 메뉴 관리`에서 모바일 전용 트리(`구분 = 모바일`, `AppType = Mobile`)에 프로그램을 배치하더라도 기존 데스크톱(`Web`) 메뉴 배치가 이동·삭제되지 않고 양쪽에 독립 유지됩니다(`MOB_` 접두사 자동 정규화 지원).

---

### 3. 명명 규칙 및 Git 보안 수칙

1. **데이터베이스 명명 규칙 (`DuksanPortal_*`):**
   - 모든 자체 생성 테이블은 **`DuksanPortal_`** 접두사로 관리합니다 (영림원 ERP 기본 `_T*` 테이블 및 기존 `DuksanBI_*` 테이블과 엄격히 구분).
   - 모든 자체 생성 저장 프로시저는 **`DuksanPortal_SP_`** 접두사로 관리합니다 (로그인 인증용 `DuksanPortal_USER` 제외).
2. **프론트엔드 / 백엔드 파일 명명 규칙:**
   - **프로그램 코드:** 영문 대문자, 숫자, `_` 사용 (예: `SYS_GLOBAL_ACCESS`, `IT_0001`, `STDCOST_0004`)
   - **프론트엔드 화면:** `src/components/erp/screens/{module}/{slug}-screen.tsx` (`PascalCase` 컴포넌트)
   - **백엔드 액션:** `src/app/actions/{module}/{slug}.ts` (최상단 `"use server";` 선언)
3. **Git 및 보안 원칙:**
   - 실제 DB 비밀번호와 `AUTH_SECRET`이 담긴 `.env` 파일은 절대 Git에 커밋하지 않습니다 (`.gitignore` 등록됨).
   - 모든 기능은 `DUKSANTEST1`에서 충분히 검증한 뒤 `npm run release:live`를 통해 타입 검증과 함께 `LIVE(DUKSAN)` 및 원격 저장소(`https://github.com/duksan-info/DUKSAN-Portal.git`)에 반영합니다.
