# DuksanBI
덕산약품 BI 시스템

Next.js App Router, React Server Components, Server Actions, TypeScript, Tailwind CSS, Prisma, Microsoft SQL Server(ERP 직접 연동) 기반의 고성능 비즈니스 인텔리전스(BI) 대시보드 및 관리자 콘솔입니다.

---

## 주요 기능 및 아키텍처

- **Web Framework:** Next.js (App Router, Server Actions)
- **UI & Styling:** React, Tailwind CSS, Lucide Icons
- **ORM & DB Adapter:** Prisma with `@prisma/adapter-mssql`
- **Database:** Microsoft SQL Server (운영 ERP 및 개발용 데이터베이스 다중 연동 지원)
- **듀얼 포트 구동 환경:**
  - 사용자 포털: `http://127.0.0.1:3000` (`/user-login`)
  - 시스템 관리자 콘솔: `http://127.0.0.1:3001` (`/login`)

---

## 환경 변수 및 다중 데이터베이스 설정 (`.env`)

여러 개발자가 협업하거나 운영/개발 환경을 분리하여 사용할 수 있도록, `.env` 파일 설정을 기반으로 로그인 시 대상 데이터베이스를 동적으로 선택하고 이름을 표기할 수 있습니다.

### 1. 환경 설정 파일 구성 (`.env`)

프로젝트 루트의 `.env` 파일에 데이터베이스 연결 정보 및 표시 명칭을 구성합니다 (샘플: [.env.example](file:///c:/DuksanBI/.env.example)):

```env
AUTH_SECRET="your-strong-random-secret"
ADMIN_EMAIL="admin@duksan.local"
ADMIN_PASSWORD="your-admin-password"

# ==========================================
# 데이터베이스 연결 및 명칭 설정
# ==========================================
# 1. 기본 데이터베이스 (운영 DB - 로그인 기본 선택)
DATABASE_URL="sqlserver://<HOST>:<PORT>;database=<DB_NAME>;user=<USER>;password=<PASSWORD>;encrypt=true;trustServerCertificate=true"
DATABASE_NAME="덕산 BI (DUKSAN)"

# 2. 보조 / 개발용 데이터베이스 (필요 시 주석 해제)
DATABASE_URL_2="sqlserver://<HOST>:<PORT>;database=<DEV_DB_NAME>;user=<USER>;password=<PASSWORD>;encrypt=true;trustServerCertificate=true"
DATABASE_NAME_2="덕산 ERP 개발용 (DUKSAN_DEV)"

# 3. 로그인 드롭다운 목록 직접 정의 (선택사항 - 미설정 시 위 URL/NAME 기반으로 자동 구성)
# 형식: key:표시명,key2:표시명2
# DB_OPTIONS="default:덕산 BI (DUKSAN),db2:덕산 ERP 개발용 (DUKSAN_DEV)"
```

### 2. 동적 DB 선택 및 인터페이스 반영 원리
- **로그인 화면 (`/login`, `/user-login`, `/user-signup`):** `.env`에 등록된 DB 목록을 읽어 드롭다운 메뉴로 자동 구성합니다.
- **인증 및 세션:** 선택된 데이터베이스 키(`default`, `db2` 등)와 표시 명칭(`databaseName`)이 세션에 안전하게 저장됩니다.
- **실시간 표시 배지:** 관리자 상단 탭, 사용자 상단 바, ERP 작업영역 및 환경설정 모달에서 현재 접속 중인 데이터베이스 명칭이 실시간으로 표시됩니다.

---

## 개발용/신규 데이터베이스 스키마 동기화

새로운 개발용 데이터베이스나 보조 DB(예: `DUKSANTEST1`)를 연결한 경우, DuksanBI 운영에 필요한 전용 테이블 10종 및 로그인/메뉴 프로시저를 동기화 스크립트로 즉시 세팅할 수 있습니다.

```bash
# 운영 DB(DATABASE_URL)의 DuksanBI 테이블, 프로시저 및 기본 권한 데이터를
# 보조 DB(DATABASE_URL_2)로 자동 생성 및 동기화
node scripts/sync-to-testdb.mjs
```

### 동기화 대상 객체:
1. **저장 프로시저 (Stored Procedures):**
   - `DuksanBI_USER` (로그인 인증 및 패스워드 검증)
   - `DuksanBI_SP_GetAccessibleMenus` (사용자/그룹별 메뉴 접근 권한 실시간 조회)
   - `DuksanBI_SP_GetMonthlyFinancialPosition` (월별 재무상태표 조회)
   - `DuksanBI_SP_GetMonthlyIncomeStatement` (월별 손익계산서 조회)
2. **DuksanBI 전용 테이블 (13종):**
   - **덕산 BI 3-Tier 메뉴 체계:** `DuksanBI_MenuFunction` (기능), `DuksanBI_MenuProcess` (프로세스 트리), `DuksanBI_Program` (화면 카탈로그), `DuksanBI_Menu` (메뉴 배포)
   - **RBAC 역할 기반 권한:** `DuksanBI_PermissionGroup`, `DuksanBI_UserGroupAssignment`, `DuksanBI_GroupMenuPermission`, `DuksanBI_UserMenuPermission`
   - **시스템 설정 및 보안 감사:** `DuksanBI_SystemSetting`, `DuksanBI_AuditEvent`
   - **경영분석 및 재무 지표:** `DuksanBI_RevenueChannel`, `DuksanBI_MonthlyIncomeStatement`, `DuksanBI_MonthlyFinancialPosition`
3. **데이터베이스 뷰 (3종):**
   - `DuksanBI_V_ActiveMenuTree`, `DuksanBI_V_UserMenuAccessible`, `DuksanBI_V_MonthlyFinancialSummary`

---

## 빠른 시작 (Quick Start)

### 1. 패키지 설치
```bash
npm install
```

### 2. Prisma Client 생성
```bash
npm run db:generate
```

### 3. 개발 서버 실행
```bash
npm run dev
```

서버가 듀얼 포트로 동시 구동됩니다:
- **사용자 포털 (User Portal):** `http://127.0.0.1:3000` (`/user-login`)
- **관리자 포털 (Admin Portal):** `http://127.0.0.1:3001` (`/login`)

---

## 프로젝트 구조

```
src/
├── app/
│   ├── (admin)/admin/        # 시스템 관리자 화면 (사용자, 메뉴, 권한, 테마 등)
│   ├── (auth)/               # 인증 화면 (관리자 로그인, 사용자 로그인, 회원가입)
│   ├── user-dashboard/       # 사용자 포털 화면 (경영 대시보드, 손익/재무 화면 등)
│   └── actions/              # Next.js Server Actions (인증, 사용자, 메뉴, 재무 등)
├── components/
│   ├── admin-shell.tsx       # 관리자 쉘 레이아웃
│   ├── admin-tab-sheet.tsx   # 관리자 상단 탭 시스템 및 DB 표시 배지
│   ├── erp/                  # ERP 전용 컴포넌트 (작업영역, 탭시트, 사이드바, 환경설정 모달)
│   └── user-top-nav.tsx      # 사용자 상단 네비게이션
├── lib/
│   ├── auth.ts               # 세션 토큰 발행/검증 및 인증 로직
│   ├── db.ts                 # Prisma Client 인스턴스 풀링 및 연결 관리
│   └── db-config.ts          # .env 기반 동적 DB 목록 및 명칭 파싱
scripts/
├── sync-to-testdb.mjs        # 운영 DB 스키마/프로시저를 개발용 DB로 동기화하는 도구
├── check-db.mjs              # DB 연결 및 테이블 상태 진단 도구
└── ensure-sp.mjs             # 필수 프로시저 생성/확인 도구
prisma/
├── base.prisma               # MSSQL ERP 매핑 및 Prisma Client 공통 설정
├── system/                   # 시스템 모듈 (인증, 3-Tier 메뉴, RBAC 권한, 환경설정)
├── finance/                  # 재무 모듈 (손익계산서, 재무상태표)
├── sale/                     # 영업 모듈 (채널별 매출실적)
└── [product, purchase...]    # 생산, 구매, 예산, 원가, 인사, 실험실 등 확장 모듈
```

---

## 사용 가능한 스크립트 (Scripts)

```bash
npm run dev          # 사용자(3000) 및 관리자(3001) 개발 서버 동시 실행
npm run dev:user     # 사용자 개발 서버만 실행 (Port 3000)
npm run dev:admin    # 관리자 개발 서버만 실행 (Port 3001)
npm run build        # 프로덕션 빌드
npm run start        # 프로덕션 서버 실행
npm run lint         # ESLint 코드 품질 검사
npm run typecheck    # TypeScript 타입 검사
npm run db:generate  # Prisma Client 생성
npm run db:studio    # Prisma Studio 실행
```

---
# DuksanBI 멀티 개발자 협업 및 모듈별 표준 아키텍처 가이드

DuksanBI 시스템은 여러 개발자가 각 업무 영역(모듈)을 독립적으로 개발하고 유지보수할 수 있도록 **업무 구분(모듈)의 영문 키**를 기준으로 프론트엔드 및 백엔드 프로그램 폴더를 체계적으로 분리하여 관리합니다.

---

## 1. 업무 구분(모듈) 및 표준 디렉터리 매핑

관리자 화면([프로그램 관리](http://localhost:3001/admin/programs))에서 선택하는 **업무 구분(모듈)**의 영문 키에 따라 소스 코드가 아래와 같이 분리 배치됩니다.

| 업무 구분 (한글) | 모듈 영문 키 | 프론트엔드(UI) 폴더 경로 | 백엔드(Server Action) 폴더 경로 | 기본 URL 라우팅 접두사 | 담당 업무 도메인 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **재무** | `finance` | `src/components/erp/screens/finance/` | `src/app/actions/finance/` | `/user-dashboard/finance/...` | 재무상태표, 손익계산서, 자금, 회계 결산 |
| **영업** | `sale` | `src/components/erp/screens/sale/` | `src/app/actions/sale/` | `/user-dashboard/sale/...` | 영업 실적 현황, 수주/매출 대장, 거래처 관리 |
| **생산** | `product` | `src/components/erp/screens/product/` | `src/app/actions/product/` | `/user-dashboard/product/...` | 생산 계획, 제조 공정 관리, 설비 가동률, 품질(QC) |
| **구매** | `purchase` | `src/components/erp/screens/purchase/` | `src/app/actions/purchase/` | `/user-dashboard/purchase/...` | 원자재 발주, 입고 검수, 단가 변동 및 공급사 관리 |
| **예산** | `budget` | `src/components/erp/screens/budget/` | `src/app/actions/budget/` | `/user-dashboard/budget/...` | 부서별 예산 편성, 집행 실적, 예실 대비 분석 |
| **원가** | `cost` | `src/components/erp/screens/cost/` | `src/app/actions/cost/` | `/user-dashboard/cost/...` | 제조원가명세서, 제품별 원가 분석, 간접비 배부 |
| **인사** | `hr` | `src/components/erp/screens/hr/` | `src/app/actions/hr/` | `/user-dashboard/hr/...` | 사원 정보 대장, 부서 조직도, 근태 집계 |
| **시스템** | `system` | `src/components/erp/screens/system/` | `src/app/actions/system/` | `/admin/...` | 메뉴 관리, 프로그램 등록, 사용자/권한 그룹 설정 |
| **공통** | `common` | `src/components/erp/screens/common/` | `src/app/actions/common/` | `/user-dashboard` | 포털 대시보드 홈, 통합 공지사항, 개인 환경설정 |

---

## 2. 파일 명명 및 개발 규칙 (Naming Conventions)

### 2.1 프로그램 코드
- 형식: 영문 대문자, 숫자, `_` 권장 (예: `PRG_FIN_001`, `SIDE_SUB_BALANCE_SHEET`)

### 2.2 프론트엔드 (Frontend UI)
- **위치**: `src/components/erp/screens/{module}/{slug}-screen.tsx`
- **컴포넌트명**: PascalCase (예: `BalanceSheetScreen`, `SalesPerformanceScreen`)
- **라우트 페이지**: `src/app/user-dashboard/{module}/{slug}/page.tsx` (필요 시 직접 라우팅 구현)

### 2.3 백엔드 (Backend Server Actions)
- **위치**: `src/app/actions/{module}/{slug}.ts`
- 파일 최상단에 `"use server";` 선언
- 데이터베이스 트랜잭션, ERP Stored Procedure 호출, 비즈니스 로직 캡슐화
- 해당 모듈의 `index.ts`에서 공통 export

---

## 3. 관리자 화면 지원 기능

시스템 관리자 콘솔([http://localhost:3001/admin/programs](http://localhost:3001/admin/programs))의 **프로그램 등록/수정 모달**에서:
1. **업무 구분(모듈)**을 선택하면 해당 모듈의 **프론트엔드/백엔드 표준 파일 경로가 실시간 자동 계산**됩니다.
2. **[표준 URL 적용] 버튼**: 클릭 한 번으로 일관된 URL 형식(`/user-dashboard/{module}/{slug}`)을 입력합니다.
3. **[FE/BE 경로 복사] 버튼**: 개발자가 IDE에서 바로 새 파일을 생성할 수 있도록 파일 경로를 클립보드에 복사해 줍니다.
4. **[코드 템플릿 복사] 버튼**: 기본 React 컴포넌트와 Server Action 템플릿을 즉시 복사하여 빠른 개발을 지원합니다.
5. **목록 테이블**: 각 프로그램 행마다 모듈 배지와 표준 FE/BE 개발 폴더 태그를 시각적으로 노출합니다.

---

## 4. 멀티 개발자 데이터베이스(DB) 운영 및 협업 가이드

DuksanBI는 운영 ERP 데이터의 무결성을 보호하고, 여러 개발자가 스키마 변경이나 테스트 데이터로 인해 상호 간섭받지 않도록 **"3단계 계층 구조"**와 **"사내 개발 SQL Server 내 개별 DB(카탈로그) 분리(방안 A)"** 방식을 표준으로 채택합니다.

### 4.1 데이터베이스 3단계 계층 구조

```mermaid
flowchart TD
    subgraph PROD ["1. 운영 환경 (Production)"]
        LiveERP[("운영 ERP DB (DUKSAN)<br/>• 읽기 전용 연동 / 쓰기 제한<br/>• 배포 서버만 접근 가능")]
    end

    subgraph STAGING ["2. 통합 개발/스테이징 환경 (Staging)"]
        DevERP[("통합 개발 DB (DUKSAN_DEV)<br/>• 정기 운영 백업본 복원<br/>• QA 및 메인 브랜치 통합 검증용")]
    end

    subgraph LOCAL ["3. 개발자별 샌드박스 환경 (방안 A: 개별 DB 분리)"]
        DevA[("개발자 A DB<br/>DUKSAN_DEV_PARK<br/>(독립 스키마 / 테스트)")]
        DevB[("개발자 B DB<br/>DUKSAN_DEV_KIM<br/>(독립 스키마 / 테스트)")]
        DevC[("개발자 C DB<br/>DUKSAN_DEV_LEE<br/>(독립 스키마 / 테스트)")]
    end

    LiveERP -.->|"정기 백업 & 마스킹 복원"| DevERP
    DevERP -->|"동기화 스크립트로 1분 세팅"| DevA
    DevERP -->|"동기화 스크립트로 1분 세팅"| DevB
    DevERP -->|"동기화 스크립트로 1분 세팅"| DevC
```

---

### 4.2 방안 A: 사내 개발 SQL Server 내 "개별 DB(카탈로그) 분리" 운영 원칙

1. **독립된 개발 샌드박스 제공:**
   - 사내 개발용 SQL Server 인스턴스 하나에 개발자/모듈별로 개별 DB(`DUKSAN_DEV_{개발자ID}`)를 생성합니다.
   - 다른 개발자가 테이블 스키마를 변경하거나 테스트 데이터를 삭제·수정해도 **내 개발 환경에 영향이 전혀 없습니다**.
   - 로컬 PC에 무거운 MSSQL을 직접 설치할 필요가 없습니다.

2. **데이터 성격별 접근 분리:**
   - **ERP 원천 데이터 (`_TCAUser`, 매출/회계 원장 등):** 읽기 전용(Read-Only) 원칙으로 참조합니다.
   - **DuksanBI 전용 데이터 (`DuksanBI_*` 13종 테이블, 4종 프로시저, 3종 뷰):** 개발자별 DB에서 독립적으로 생성·수정하며, Git([schema.prisma](file:///c:/DuksanBI/prisma/schema.prisma) 및 SQL 스크립트)을 통해 코드로 형상 관리합니다.

3. **개인별 `.env` 환경 변수 설정:**
   - 각 개발자는 자신의 로컬 [.env](file:///c:/DuksanBI/.env) 파일에 본인 전용 DB 연결 정보를 등록합니다:
   ```env
   # 개발자 본인 전용 샌드박스 DB 지정 (예: 박용현 개발자)
   DATABASE_URL="sqlserver://192.168.45.131:1433;database=DUKSAN_DEV_PARK;user=sa;password=your-password;encrypt=true;trustServerCertificate=true"
   DATABASE_NAME="박용현 개발 샌드박스 (DUKSAN_DEV_PARK)"

   # 필요 시 통합 개발 DB를 보조 DB로 연결
   DATABASE_URL_2="sqlserver://192.168.45.131:1433;database=DUKSAN_DEV;user=sa;password=your-password;encrypt=true;trustServerCertificate=true"
   DATABASE_NAME_2="통합 개발 DB (DUKSAN_DEV)"
   ```

---

### 4.3 신규 개발자 온보딩 및 일상 개발 워크플로우

1. **신규 개발자 온보딩 (최초 1회, 1분 완료):**
   - 사내 개발 SQL Server에 신규 개발자 전용 DB(`DUKSAN_DEV_{ID}`) 생성
   - 동기화 스크립트([sync-to-testdb.mjs](file:///c:/DuksanBI/scripts/sync-to-testdb.mjs))를 실행하여 DuksanBI 필수 객체 20종(테이블 13종, SP 4종, 뷰 3종)을 자동 생성:
     ```bash
     node scripts/sync-to-testdb.mjs
     ```
   - 로컬 [.env](file:///c:/DuksanBI/.env)에 본인 DB 연결 문자열 설정 후 즉시 개발 착수

2. **기능 개발 및 로컬 테스트:**
   - 본인 샌드박스 DB에서 자유롭게 쿼리, 프로시저, UI 화면 개발 및 테스트

3. **코드 커밋 및 통합 검증:**
   - DB 스키마 변경 사항이 있는 경우 `prisma/schema.prisma` 및 마이그레이션 스크립트를 함께 커밋
   - PR(Pull Request) 생성 후 메인 브랜치 머지 시 `DUKSAN_DEV`(통합 개발 DB)에 우선 적용하여 전체 기능 통합 검증
   - 스테이징 검증 완료 후 운영 DB(`DUKSAN`) 배포

---

## Git 가이드

1. **환경변수 보안:** DB 비밀번호 및 시크릿이 포함된 `.env` 파일은 Git에 커밋되지 않도록 `.gitignore`에 등록되어 있습니다. 새로운 환경변수 추가 시 `.env.example`을 갱신합니다.
2. **코드 검증:** 커밋 및 푸시 전 반드시 `npm run typecheck`와 `npm run lint`를 실행하여 오류가 없는지 검증합니다.
3. **원격 저장소:**
   - https://github.com/duksan-info/DuksanBI.git
