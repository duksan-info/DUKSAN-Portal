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
ADMIN_EMAIL="admin@yhparksoft.local"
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
   - **K-System 3-Tier 메뉴 체계:** `DuksanBI_MenuFunction` (기능), `DuksanBI_MenuProcess` (프로세스 트리), `DuksanBI_Program` (화면 카탈로그), `DuksanBI_Menu` (메뉴 배포)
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
└── schema.prisma             # MSSQL ERP 매핑 및 DuksanBI 스키마 정의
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

## 협업 및 Git 가이드

1. **환경변수 보안:** DB 비밀번호 및 시크릿이 포함된 `.env` 파일은 Git에 커밋되지 않도록 `.gitignore`에 등록되어 있습니다. 새로운 환경변수 추가 시 `.env.example`을 갱신합니다.
2. **코드 검증:** 커밋 및 푸시 전 반드시 `npm run typecheck`와 `npm run lint`를 실행하여 오류가 없는지 검증합니다.
3. **원격 저장소:**
   - https://github.com/duksan-info/DuksanBI.git
