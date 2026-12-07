# DUKSAN Portal
덕산약품 통합 업무 포탈 & 경영정보 시스템 (구 `DuksanBI` 계승)

- **Git 원격 저장소:** https://github.com/duksan-info/DUKSAN-Portal
- **운영(LIVE) 서버 (`PORTAL VM`):** `http://192.168.200.64:3000` (사용자) / `http://192.168.200.64:3001` (관리자)
- **글로벌 진입 포털 (`GLOBAL VM`):** `192.168.200.63` ([Duksan-Global-Portal](https://github.com/duksan-info/Duksan-Global-Portal))

Next.js 16 (App Router, Server Actions), React, TypeScript, Tailwind CSS, Prisma (`@prisma/adapter-mssql`), Microsoft SQL Server(영림원 K-System ERP 직접 연동) 기반의 고성능 엔터프라이즈 통합 업무 포탈 및 시스템 관리자 콘솔입니다.

> **DB 호환성 참고:** 기존 `DUKSAN` / `DUKSANTEST1` 데이터베이스와의 무중단 호환을 위해 테이블·저장 프로시저 접두사(`DuksanBI_*`)는 현 시점에 그대로 유지합니다.

---

## 주요 기능 및 아키텍처

- **Web Framework:** Next.js 16 (App Router, React Server Components, Server Actions)
- **UI & Adaptive UX:** Tailwind CSS, Lucide Icons, 데스크톱·스마트폰 겸용 **능동형(Adaptive) 단일 소스 화면 구조** (`Web` / `Mobile` / `Common` 메뉴 분리 지원)
- **ORM & DB Adapter:** Prisma 7 + `@prisma/adapter-mssql` & `mssql` 커넥션 풀링
- **Database:** Microsoft SQL Server (`DUKSANTEST1` 개발 DB ↔ `DUKSAN` 운영 LIVE DB 이원화 및 다중 선택 접속 지원)
- **듀얼 포트 구동 환경:**
  - **사용자 포털 (PC / 모바일 공통):** `http://localhost:3000` (`/user-login`)
  - **시스템 관리자 콘솔:** `http://localhost:3001` (`/login`)
- **운영 프로세스 매니저:** Windows Server + PM2 (`ecosystem.config.cjs`) 무중단 재시작 지원

---

## 개발(`DUKSANTEST1`) ↔ 운영(`DUKSAN`) 분리 및 릴리즈 파이프라인

DUKSAN Portal은 운영 ERP/포탈 데이터의 무결성을 보호하기 위해 **모든 개발 및 테스트를 `DUKSANTEST1`(개발 DB)에서 수행**하고, 검증이 완료된 기능만 **릴리즈 파이프라인(`npm run release:live`)**을 통해 `DUKSAN`(LIVE DB)과 별도 Windows 운영서버(`192.168.200.64`)에 반영합니다.

### 1. 전체 개발·검증·릴리즈 아키텍처

```mermaid
flowchart LR
    subgraph DEV ["1. 개발 환경 (개발 PC / 개발서버)"]
        DevApp["Next.js 개발 서버 (npm run dev :3000 / :3001)"]
        TestDB[("기본 DB: DUKSANTEST1 (개발·테스트 / 하단 빨간 경고바)")]
        LiveRead[("선택 DB: DUKSAN LIVE (로그인 드롭다운 선택 대조용)")]
        DevApp -->|"기본 연결 (default)"| TestDB
        DevApp -.->|"선택 조회 (db2)"| LiveRead
    end

    subgraph RELEASE ["2. 통합 릴리즈 게이트 (npm run release:live)"]
        Step1["1단계: TypeScript 검증 (typecheck)"]
        Step2["2단계: Git 릴리즈 커밋"]
        Step3["3단계: DB 안전 이관 (db:promote-live)"]
        Step4["4단계: Git 태그 생성 및 Push (vYYYY.MM.dd-HHmm)"]
        Step1 --> Step2 --> Step3 --> Step4
    end

    subgraph PROD ["3. 별도 Windows 운영서버 (Production)"]
        ProdApp["PM2 프로덕션 서버 (02_deploy_prod_update.ps1)"]
        LiveDB[("단독 DB: DUKSAN LIVE (현업 전용 / 테스트 DB 차단)")]
        ProdApp -->|"단독 연결 (default)"| LiveDB
    end

    TestDB -->|"DDL · SP · 코드 · 메뉴 Upsert (현업 데이터 보존)"| Step3
    Step3 --> LiveDB
    Step4 -->|"git pull & build"| ProdApp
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
```
- **기본 로그인 (`default`):** `덕산 개발 (DUKSANTEST1)`로 자동 선택되며, 화면 하단에 빨간색 **`개발 DB`** 경고 상태바가 표시됩니다. 이곳에서 신규 화면, 시스템 정의 코드, 메뉴 구성, 테이블/SP 변경을 안전하게 테스트합니다.
- **운영 LIVE 비교 확인 (`db2`):** 개발서버 로그인 화면(`/user-login`, `/login`) 드롭다운에서 **`덕산 운영 LIVE (DUKSAN)`**를 선택하면 개발서버에서도 LIVE DB에 접속하여 실제 운영 데이터와 비교 검증할 수 있습니다 (`DUKSAN` 접속 시에는 LIVE 상태바로 자동 전환됨).

#### Step 3. 신규 DB 객체(테이블/뷰/SP) 추가 시 마스터 SQL 등록
개발 중 `DUKSANTEST1`에 새로운 테이블이나 저장 프로시저를 추가한 경우, 릴리즈 시 `LIVE(DUKSAN)`에도 자동 생성되도록 반드시 아래 폴더에 SQL 파일을 함께 관리합니다.
- **신규 테이블/뷰:** `Database_Table/` 폴더에 개별 SQL 추가 및 `Database_Table/00_DuksanBI_Schema_Master.sql` 반영 (테이블명 접두사 `DuksanBI_` 필수)
- **신규/수정 프로시저:** `Database_SP/` 폴더에 개별 SQL 추가 및 `Database_SP/00_DuksanBI_SP_Master.sql` 반영 (SP명 접두사 `DuksanBI_SP_` 필수)

#### Step 4. 테스트 완료 후 릴리즈 실행 (상황별 2가지 명령어)
`DUKSANTEST1`에서 테스트가 완료되면 변경 범위에 따라 아래 중 하나를 실행합니다.
```powershell
# [A] 화면 UI / 차트 / 조회 쿼리 / 서버 액션만 수정한 경우 (DB 이관 생략 · 약 15초 고속 출시)
npm run release:ui

# [B] 신규 테이블 / SP / 시스템 정의 코드 / 메뉴 트리가 추가·변경된 경우 (LIVE DB 안전 이관 포함)
npm run release:live
```
> **자동 수행 내역 (`release:ui` vs `release:live`):**
> 1. `npm run typecheck`: TypeScript 컴파일 및 타입 무결성 검사 (오류 발생 시 즉시 중단)
> 2. `npm run build:pack`: 개발 PC의 고성능 멀티코어로 프로덕션 선(先)빌드 후 런타임 산출물만 압축 패키징 (`deploy/prebuilt-dist.tar.gz`)
> 3. `git commit`: 미커밋 변경사항 및 선빌드 패키지 자동 커밋
> 4. *(정식 `release:live` 전용)* `npm run db:promote-live`: `DUKSANTEST1`에서 검증된 **신규 테이블/뷰 DDL, SP 7종+, 시스템 정의 코드, 프로그램 등록, 메뉴 트리, 권한 그룹**만 `LIVE(DUKSAN)`에 안전하게 Upsert 반영 (**현업 데이터 보존**)
> 5. `git push`: 원격 `origin/main`에 동기화 (`release:live`는 버전 태그 함께 생성)

#### Step 5. 별도 Windows 운영서버 완전 무중단(Blue-Green) 업데이트 (순단 0.0초)
릴리즈 완료 후 Windows 운영서버의 PowerShell에서 배포 스크립트를 실행하면 **업무 시간 중에도 단 0.1초의 끊김 없이** 반영됩니다.
```powershell
cd C:\DUKSAN-Portal
powershell -ExecutionPolicy Bypass -File .\deploy\02_deploy_prod_update.ps1
```
> - 외부 포트(`:3000` / `:3001`)는 상시 게이트웨이(`duksan-portal-gateway`)가 끊김 없이 유지합니다.
> - 현재 현업이 사용 중인 활성 슬롯(`Slot A`, `:3100/:3101`)은 건드리지 않은 채, 반대편 대기 슬롯(`Slot B`, `:3200/:3201`)에 새 버전을 풀고 먼저 기동해 **HTTP 200 응답(워밍업)이 확인된 순간에만 트래픽을 0ms 즉시 전환**합니다.
> - 만약 배포 직후 이상이 발견되면 `npm run prod:rollback` 한 줄로 재빌드 없이 1초 만에 직전 슬롯으로 즉시 복구됩니다.

---

## 환경 변수 및 다중 데이터베이스 설정 (`.env`)

개발 환경과 운영서버 환경은 목적에 맞게 서로 다른 `.env` 구성을 사용합니다.

### 1. 개발 PC / 개발서버용 `.env` (템플릿: `.env.development.example`)

기본 접속(`default`)은 **`DUKSANTEST1`**로 연결되어 안전한 개발을 보장하며, 필요 시 로그인 드롭다운에서 **`DUKSAN` (운영 LIVE)**도 선택하여 접속할 수 있습니다.

```env
APP_ENV="development"
NEXT_PUBLIC_APP_ENV="development"

# 1. 기본 선택 DB (default): 개발/테스트 DB
DATABASE_URL="sqlserver://<DB_HOST>:<DB_PORT>;database=DUKSANTEST1;user=<DB_USER>;password=<DB_PASSWORD>;encrypt=true;trustServerCertificate=true"
DATABASE_NAME="덕산 개발 (DUKSANTEST1)"

# 2. 보조 선택 DB (db2): 운영 LIVE DB (개발서버에서도 선택 접속 가능)
DATABASE_URL_2="sqlserver://<DB_HOST>:<DB_PORT>;database=DUKSAN;user=<DB_USER>;password=<DB_PASSWORD>;encrypt=true;trustServerCertificate=true"
DATABASE_NAME_2="덕산 운영 LIVE (DUKSAN)"

# 3. 로그인 드롭다운 표시 목록 및 DB 동기화/이관 기준 LIVE URL
DB_OPTIONS="default:덕산 개발 (DUKSANTEST1),db2:덕산 운영 LIVE (DUKSAN)"
LIVE_DATABASE_URL="sqlserver://<DB_HOST>:<DB_PORT>;database=DUKSAN;user=<DB_USER>;password=<DB_PASSWORD>;encrypt=true;trustServerCertificate=true"

AUTH_SECRET="duksan-portal-dev-local-secret-key-change-in-prod"
```

### 2. 별도 Windows 운영서버용 `.env` (템플릿: `.env.production.example`)

현업 사용자가 실수로 테스트 DB에 접속하지 못하도록 **운영 DB(`DUKSAN`) 1개만 단독 연결**하며, 하단 개발 경고바를 숨깁니다.

```env
NODE_ENV="production"
APP_ENV="production"
NEXT_PUBLIC_APP_ENV="production"

AUTH_SECRET="CHANGE_THIS_TO_A_STRONG_RANDOM_PRODUCTION_SECRET_64_CHARS"

# 운영 데이터베이스 단독 연결
DATABASE_URL="sqlserver://<DB_HOST>:<DB_PORT>;database=DUKSAN;user=<DB_USER>;password=<DB_PASSWORD>;encrypt=true;trustServerCertificate=true"
DATABASE_NAME="덕산 포탈 (DUKSAN)"
DB_OPTIONS="default:덕산 포탈 (DUKSAN)"
```

### 3. 동적 DB 선택 및 환경 감지 원리 (`src/lib/db-config.ts`, `src/lib/auth.ts`)
- **로그인 화면 (`/user-login`, `/login`, `/user-signup`):** `.env`의 `DB_OPTIONS`를 읽어 접속 대상 DB 드롭다운을 자동 구성합니다.
- **세션 격리:** 선택된 DB 키(`default`, `db2`)가 서명된 세션 토큰에 기록되어, 요청별로 해당 DB의 Prisma Client / MSSQL 커넥션 풀로 정확히 라우팅됩니다.
- **실시간 DB 배지 & 개발 경고바:** 접속 중인 데이터베이스 이름에 `TEST` 또는 `DEV`가 포함된 경우(`DUKSANTEST1` 등)에만 하단 빨간색 **`개발 DB`** 상태바가 활성화되며, 개발서버에서 `DUKSAN`(LIVE)을 선택해 로그인하면 일반 운영 상태바로 표시됩니다.

---

## 데이터베이스 객체 현황 및 동기화·이관 도구

### 1. DB 동기화 vs LIVE 이관 스크립트 비교

| 구분 | 명령어 | 방향 | 동작 내용 및 안전 장치 |
| :--- | :--- | :---: | :--- |
| **개발 DB 동기화** | `npm run db:sync-test` (`scripts/sync-to-testdb.mjs`) | `LIVE (DUKSAN)` ➔ `DEV (DUKSANTEST1)` | 마스터 테이블(22종)·뷰(3종)·SP(7종) 생성 후 시스템 코드, 프로그램, 메뉴, 권한 및 초기 기초 데이터를 개발 DB로 복제 |
| **운영 LIVE 이관** | `npm run db:promote-live` (`scripts/promote-to-livedb.mjs`) | `DEV (DUKSANTEST1)` ➔ `LIVE (DUKSAN)` | 신규 테이블/뷰 DDL(`IF NOT EXISTS`) + 최신 SP 7종 반영 + **메타데이터 7개 테이블만 안전 Upsert** (현업 재무·원가·감사로그 데이터 보존) |

> **`db:promote-live` 자동 Upsert 대상 메타데이터 테이블 (7종):**
> `DuksanBI_SysCodeMajor`, `DuksanBI_SysCodeMinor`, `DuksanBI_MenuFunction`, `DuksanBI_MenuProcess`, `DuksanBI_Program`, `DuksanBI_Menu`, `DuksanBI_PermissionGroup`

### 2. DUKSAN Portal 자체 데이터베이스 객체 현황 (기존 `DuksanBI_*` 접두사 유지)

상세 명세는 `Database_Table/README.md` 및 `Database_SP/README.md`에서 확인할 수 있습니다.

1. **DuksanBI 전용 테이블 (22종, `Database_Table/`):**
   - **시스템 정의 코드 (2종):** `DuksanBI_SysCodeMajor` (대분류 — `1001: 업무구분` 등), `DuksanBI_SysCodeMinor` (소분류 상세코드)
   - **3-Tier 메뉴 및 프로그램 체계 (4종):** `DuksanBI_MenuFunction` (메뉴기능), `DuksanBI_MenuProcess` (프로세스 트리), `DuksanBI_Program` (프로그램 카탈로그), `DuksanBI_Menu` (런타임 배포 메뉴 — `AppType`: `Web`/`Mobile`/`Common`)
   - **RBAC 역할 기반 권한 (4종):** `DuksanBI_PermissionGroup`, `DuksanBI_UserGroupAssignment`, `DuksanBI_GroupMenuPermission`, `DuksanBI_UserMenuPermission`
   - **시스템 설정·감사·개인화 (5종):** `DuksanBI_SystemSetting`, `DuksanBI_AuditEvent`, `DuksanBI_UserFavorite`, `DuksanBI_RecentProgram`, `DuksanBI_SavedCondition`
   - **경영·재무·표준원가 분석 (7종):** `DuksanBI_RevenueChannel`, `DuksanBI_MonthlyIncomeStatement`, `DuksanBI_MonthlyFinancialPosition`, `DuksanBI_StdCost_BaseInfo`, `DuksanBI_StdCost_Yield`, `DuksanBI_StdCost_LossRate`, `DuksanBI_StdCost_Result`
2. **DuksanBI 전용 저장 프로시저 (7종, `Database_SP/`):**
   - `DuksanBI_USER` (ERP 계정 연동 로그인 검증)
   - `DuksanBI_SP_GetAccessibleMenus` (사용자/그룹별 접근 가능 메뉴 실시간 조회)
   - `DuksanBI_SP_GetMonthlyFinancialPosition` (월별 재무상태표 집계 조회)
   - `DuksanBI_SP_GetMonthlyIncomeStatement` (월별 손익계산서 집계 조회)
   - `DuksanBI_SP_StdCost_GetItemList` (표준원가 대상 품목 조회)
   - `DuksanBI_SP_StdCost_Calculate` (표준원가 산출 실행)
   - `DuksanBI_SP_StdCost_CompareActual` (표준원가 대 실제원가 차이 분석)
3. **데이터베이스 뷰 (3종):**
   - `DuksanBI_V_ActiveMenuTree`, `DuksanBI_V_UserMenuAccessible`, `DuksanBI_V_MonthlyFinancialSummary`
4. **영림원 K-System ERP 원천 연동 (Read-Only 원칙):**
   - ERP 원천 테이블/뷰 **23종** (`_TCAUser`, `_TDADept`, `_TDAItem`, `_TESMBDStdCost*` 등) 및 ERP 표준 SP **14종**을 읽기 전용으로 직접 호출·참조합니다.

---

## 별도 Windows 운영서버 구축 및 운영 가이드

상세 구축 매뉴얼은 `deploy/README_WINDOWS_DEPLOY.md`에 정리되어 있습니다.

### 1. 최초 1회 Windows 운영서버 구축 (관리자 권한 PowerShell)
운영서버에는 원본 소스(`src/`, `prisma/`, SQL)가 전혀 없는 **`prod-runtime` 전용 브랜치**만 단일 커밋(`--depth 1`)으로 복제합니다.
```powershell
# 1) 무소스 실행 전용 브랜치(prod-runtime)만 복제 및 운영 전용 .env 작성
cd C:\
git clone --branch prod-runtime --single-branch --depth 1 https://github.com/duksan-info/DUKSAN-Portal.git
cd C:\DUKSAN-Portal
copy .env.production.example .env
notepad .env   # 운영 DB(DUKSAN) 접속정보 및 AUTH_SECRET 입력

# 2) 원클릭 초기 구축 (PM2 설치 + 무중단 게이트웨이 & Slot A 기동 + 방화벽 3000/3001 + 재부팅 자동시작)
powershell -ExecutionPolicy Bypass -File .\deploy\01_setup_windows_prod.ps1
```

### 2. PM2 프로덕션 관리 명령어
```powershell
npm run prod:status    # 실행 상태, CPU 및 메모리 점유율 확인
npm run prod:logs      # 사용자(3000)·관리자(3001) 실시간 로그 확인
npm run prod:restart   # 환경변수(.env) 변경 반영 및 서비스 재시작
npm run prod:stop      # 서비스 일시 중지
npm run prod:start     # 서비스 시작 (ecosystem.config.cjs 기준)
```

---

## 빠른 시작 (Quick Start) 및 전체 스크립트

### 로컬 개발 환경 초기 실행
```powershell
npm install            # 의존성 설치 (postinstall 시 prisma generate 자동 실행)
npm run dev            # 사용자 포털(:3000) + 관리자 콘솔(:3001) 동시 실행
```

### 주요 npm 스크립트 요약
```powershell
# 개발 및 빌드
npm run dev              # 사용자(:3000) 및 관리자(:3001) 개발 서버 동시 실행
npm run dev:user         # 사용자 포털만 실행 (Port 3000)
npm run dev:admin        # 관리자 콘솔만 실행 (Port 3001)
npm run build            # 사용자 + 관리자 프로덕션 통합 빌드
npm run typecheck        # TypeScript 정적 타입 검사
npm run lint             # ESLint 코드 품질 검사

# LIVE 이관 · 정식 릴리즈
npm run db:promote-live  # DEV(DUKSANTEST1) ➔ LIVE(DUKSAN) 스키마·SP·메뉴·코드 안전 Upsert
npm run release:live     # 타입검증 ➔ 커밋 ➔ LIVE DB 반영 ➔ Git 태그 생성 및 main Push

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
│   │   ├── (admin)/admin/          # 시스템 관리자 콘솔 (시스템 정의 코드, 프로그램, 메뉴, 권한 등)
│   │   ├── (auth)/                 # 로그인/회원가입 화면 (동적 DB 선택 드롭다운 포함)
│   │   ├── user-dashboard/         # 사용자 포털 라우트 (재무, 영업, 표준원가, 시스템 등)
│   │   └── actions/                # Next.js Server Actions (모듈별 백엔드 비즈니스 로직)
│   ├── components/
│   │   ├── admin/screens/          # 관리자 전용 관리 화면 컴포넌트
│   │   ├── erp/
│   │   │   ├── adaptive/           # 데스크톱·스마트폰 겸용 능동형(Adaptive) 공통 UI 프레임워크
│   │   │   ├── screens/            # 업무 모듈별 실제 ERP/BI 화면 컴포넌트
│   │   │   ├── erp-workspace.tsx   # 멀티 탭 워크스페이스 및 모바일 상·하단 쉘 통합 레이아웃
│   │   │   └── mobile-erp-shell-bars.tsx # 스마트폰 전용 상단 헤더·하단 독(Dock)·전체메뉴 시트
│   │   └── ...
│   └── lib/
│       ├── auth.ts                 # 세션 서명/검증 및 접속 DB 컨텍스트 바인딩
│       ├── db.ts                   # 다중 DB Prisma Client / MSSQL 커넥션 풀 관리
│       ├── db-config.ts            # .env 기반 DB 목록 파싱 및 개발/운영 DB 판별
│       └── menu-tree.ts            # Web / Mobile / Common 메뉴 트리 빌드 및 프로그램 코드 정규화
├── Database_Table/                 # DuksanBI 전용 테이블(22종) DDL 및 마스터 스키마 SQL
├── Database_SP/                    # DuksanBI 전용 저장 프로시저(7종) 및 마스터 SP SQL
├── deploy/                         # Windows 운영서버 초기 구축·업데이트 및 통합 릴리즈 PowerShell 스크립트
│   ├── 01_setup_windows_prod.ps1   # 운영서버 최초 1회 구축 자동화
│   ├── 02_deploy_prod_update.ps1   # 운영서버 무중단 업데이트 스크립트
│   ├── 03_release_to_live.ps1      # 개발 완료분 LIVE DB 이관 + Git 태그 릴리즈 파이프라인
│   └── README_WINDOWS_DEPLOY.md    # Windows 운영서버 분리 상세 가이드
├── scripts/
│   ├── sync-to-testdb.mjs          # LIVE(DUKSAN) ➔ DEV(DUKSANTEST1) 동기화 스크립트
│   └── promote-to-livedb.mjs       # DEV(DUKSANTEST1) ➔ LIVE(DUKSAN) 안전 이관 스크립트
├── prisma/                         # 도메인별 분할 Prisma 스키마 (base, system, finance, sale 등)
├── ecosystem.config.cjs            # Windows 운영서버용 PM2 프로세스 설정 파일
├── .env.development.example        # 개발 환경용 .env 템플릿 (DUKSANTEST1 기본 + DUKSAN 선택)
└── .env.production.example         # Windows 운영서버용 .env 템플릿 (DUKSAN 단독)
```

---

## 업무 구분(모듈) 표준 아키텍처 및 개발 규칙

### 1. 동적 업무 구분(`시스템 정의 코드 1001`) 및 표준 디렉터리 매핑

업무 구분(모듈) 목록은 하드코딩하지 않고 관리자 콘솔의 **`프로그램 및 환경설정 > 시스템 정의 코드` (`1001: 업무구분`)**에서 동적으로 통합 관리하며, 영문 키(`minorCode`)에 따라 프론트엔드·백엔드 폴더가 일관되게 매핑됩니다.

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
| **실험실** | `lab` | `src/components/erp/screens/lab/` | `src/app/actions/lab/` | `/user-dashboard/lab/...` | 시약·원료 시험성적(COA), 품질 분석 지표 |
| **시스템** | `system` | `src/components/erp/screens/system/` | `src/app/actions/system/` | `/user-dashboard/system/...` | 시스템 정의 코드, 프로그램 등록, 메뉴·권한 관리 |
| **공통** | `common` | `src/components/erp/screens/common/` | `src/app/actions/common/` | `/user-dashboard` | 통합 대시보드 홈, 즐겨찾기, 개인 환경설정 |

---

### 2. 능동형(Adaptive) 화면 개발 및 모바일 메뉴(`AppType`) 원칙

1. **단일 소스 데스크톱·스마트폰 겸용 개발 (`src/components/erp/adaptive/`):**
   - 모바일용 별도 URL이나 중복 페이지를 만들지 않고, 하나의 화면 컴포넌트에서 `useAdaptiveViewport()`, `AdaptiveFilterBar`, `AdaptiveDataTable`, `AdaptiveSplitView`를 사용하여 데스크톱 고밀도 그리드와 스마트폰 터치 카드 UI를 자동 전환합니다.
   - 개발 중 상단 헤더의 디바이스 전환 버튼(데스크톱 ↔ 모바일 미리보기)은 탭별 `sessionStorage`로 독립 동작하며, 스마트폰/모바일 브라우저(`User-Agent` 또는 화면 폭 `< 768px`) 접속 시 자동으로 모바일 쉘로 렌더링됩니다.
2. **웹(`Web`) / 모바일(`Mobile`) 시스템 메뉴 분리 배치:**
   - `시스템 메뉴 관리`에서 모바일 전용 트리(`구분 = 모바일`, `AppType = Mobile`)에 프로그램을 배치하더라도 기존 데스크톱(`Web`) 메뉴 배치가 이동·삭제되지 않고 양쪽에 독립 유지됩니다(`MOB_` 접두사 자동 정규화 지원).

---

### 3. 명명 규칙 및 Git 보안 수칙

1. **데이터베이스 명명 규칙:**
   - 모든 자체 생성 테이블은 반드시 **`DuksanBI_`** 접두사로 시작합니다 (영림원 ERP 기본 `_T*` 테이블과 엄격히 구분).
   - 모든 자체 생성 저장 프로시저는 반드시 **`DuksanBI_SP_`** 접두사로 시작합니다 (기존 호환용 `DuksanBI_USER` 제외).
2. **프론트엔드 / 백엔드 파일 명명 규칙:**
   - **프로그램 코드:** 영문 대문자, 숫자, `_` 사용 (예: `STDCOST_0004`, `FIN_INCOME_STMT`)
   - **프론트엔드 화면:** `src/components/erp/screens/{module}/{slug}-screen.tsx` (`PascalCase` 컴포넌트)
   - **백엔드 액션:** `src/app/actions/{module}/{slug}.ts` (최상단 `"use server";` 선언)
3. **Git 및 보안 원칙:**
   - 실제 DB 비밀번호와 `AUTH_SECRET`이 담긴 `.env` 파일은 절대 Git에 커밋하지 않습니다 (`.gitignore` 등록됨). 환경변수 항목이 추가될 경우 `.env.development.example` 및 `.env.production.example` 템플릿만 갱신합니다.
   - 모든 기능은 `DUKSANTEST1`에서 충분히 검증한 뒤 `npm run release:live`를 통해 타입 검증과 함께 `LIVE(DUKSAN)` 및 원격 저장소(`https://github.com/duksan-info/DUKSAN-Portal.git`)에 반영합니다.
