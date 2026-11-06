# DuksanBI 멀티 개발자 협업 및 모듈별 표준 아키텍처 가이드

DuksanBI 시스템은 여러 개발자가 각 업무 영역(모듈)을 독립적으로 개발하고 유지보수할 수 있도록 **업무 구분(모듈)의 영문 키**를 기준으로 프론트엔드 및 백엔드 프로그램 폴더를 체계적으로 분리하여 관리합니다.

---

## 1. 업무 구분(모듈) 및 표준 디렉터리 매핑

관리자 화면([프로그램 관리](http://localhost:3001/admin/programs))에서 선택하는 **업무 구분(모듈)**의 영문 키에 따라 소스 코드가 아래와 같이 분리 배치됩니다.

| 업무 구분 (한글) | 모듈 영문 키 | 프론트엔드(UI) 폴더 경로 | 백엔드(Server Action) 폴더 경로 | Prisma 스키마 폴더 경로 | 기본 URL 라우팅 접두사 | 담당 업무 도메인 |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **재무** | `finance` | `src/components/erp/screens/finance/` | `src/app/actions/finance/` | `prisma/finance/` | `/user-dashboard/finance/...` | 재무상태표, 손익계산서, 자금, 회계 결산 |
| **영업** | `sale` | `src/components/erp/screens/sale/` | `src/app/actions/sale/` | `prisma/sale/` | `/user-dashboard/sale/...` | 영업 실적 현황, 수주/매출 대장, 거래처 관리 |
| **생산** | `product` | `src/components/erp/screens/product/` | `src/app/actions/product/` | `prisma/product/` | `/user-dashboard/product/...` | 생산 계획, 제조 공정 관리, 설비 가동률, 품질(QC) |
| **구매** | `purchase` | `src/components/erp/screens/purchase/` | `src/app/actions/purchase/` | `prisma/purchase/` | `/user-dashboard/purchase/...` | 원자재 발주, 입고 검수, 단가 변동 및 공급사 관리 |
| **예산** | `budget` | `src/components/erp/screens/budget/` | `src/app/actions/budget/` | `prisma/budget/` | `/user-dashboard/budget/...` | 부서별 예산 편성, 집행 실적, 예실 대비 분석 |
| **실제원가(재무)** | `cost` | `src/components/erp/screens/cost/` | `src/app/actions/cost/` | `prisma/cost/` | `/user-dashboard/cost/...` | 실제 제조원가명세서, 제품별 실제원가 분석, 간접비 배부 및 재무 원가 결산 |
| **표준원가** | `stdcost` | `src/components/erp/screens/stdcost/` | `src/app/actions/stdcost/` | `prisma/stdcost/` | `/user-dashboard/stdcost/...` | 제품별 표준원가 산정, BOM/공정별 표준단가 관리, 표준 대 실제원가 차이 분석 |
| **인사** | `hr` | `src/components/erp/screens/hr/` | `src/app/actions/hr/` | `prisma/hr/` | `/user-dashboard/hr/...` | 사원 정보 대장, 부서 조직도, 근태 집계 |
| **실험실** | `lab` | `src/components/erp/screens/lab/` | `src/app/actions/lab/` | `prisma/lab/` | `/user-dashboard/lab/...` | 실험 일지, 시험 성적서, 원료/시약 분석, 품질 검사(LIMS) 및 연구 개발(R&D) |
| **시스템** | `system` | `src/components/erp/screens/system/` | `src/app/actions/system/` | `prisma/system/` | `/admin/...` | 메뉴 관리, 프로그램 등록, 사용자/권한 그룹 설정 |
| **공통** | `common` | `src/components/erp/screens/common/` | `src/app/actions/common/` | `prisma/common/` | `/user-dashboard` | 포털 대시보드 홈, 통합 공지사항, 개인 환경설정 |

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

### 2.4 데이터베이스 (Prisma Schema)
- **위치**: `prisma/{module}/{model}.prisma`
- 공통 DB 설정: `prisma/base.prisma` (MSSQL 연결 및 Prisma Client 생성)
- 모듈별 독립 스키마 정의 및 `npx prisma generate`로 전역 타입 생성

---

## 3. 관리자 화면 지원 기능

시스템 관리자 콘솔([http://localhost:3001/admin/programs](http://localhost:3001/admin/programs))의 **프로그램 등록/수정 모달**에서:
1. **업무 구분(모듈)**을 선택하면 해당 모듈의 **프론트엔드/백엔드 표준 파일 경로가 실시간 자동 계산**됩니다.
2. **[표준 URL 적용] 버튼**: 클릭 한 번으로 일관된 URL 형식(`/user-dashboard/{module}/{slug}`)을 입력합니다.
3. **[FE/BE 경로 복사] 버튼**: 개발자가 IDE에서 바로 새 파일을 생성할 수 있도록 파일 경로를 클립보드에 복사해 줍니다.
4. **[코드 템플릿 복사] 버튼**: 기본 React 컴포넌트와 Server Action 템플릿을 즉시 복사하여 빠른 개발을 지원합니다.
5. **목록 테이블**: 각 프로그램 행마다 모듈 배지와 표준 FE/BE 개발 폴더 태그를 시각적으로 노출합니다.
