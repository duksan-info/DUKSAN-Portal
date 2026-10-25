# DuksanBI 저장 프로시저 명세서 (Stored Procedures Specifications)

본 디렉토리(`Database_SP/`)는 덕산약품 **DuksanBI** 엔터프라이즈 시스템에서 사용하는 핵심 저장 프로시저(Stored Procedure)의 소스 코드 및 입출력 명세서를 정의합니다.

DuksanBI의 모듈 아키텍처([MODULE_ARCHITECTURE.md](file:///c:/DuksanBI/MODULE_ARCHITECTURE.md)) 및 백엔드 Server Action([src/app/actions](file:///c:/DuksanBI/src/app/actions))과 연계되어 있습니다.

---

## 1. 저장 프로시저 목록 및 업무 모듈 매핑 (Overview)

| 번호 | DDL 파일명 | 프로시저명 | 업무 모듈 | 호출 Server Action | 주요 기능 |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **00** | `00_DuksanBI_SP_Master.sql` | 전 프로시저 일괄 | 전 모듈 | - | 프로시저 4종 통합 일괄 생성/갱신 스크립트 |
| **01** | `01_DuksanBI_USER.sql` | `dbo.DuksanBI_USER` | `system` | `src/app/actions/auth/` | 사원 로그인 인증 및 SHA2_512 패스워드 검증 |
| **02** | `02_DuksanBI_SP_GetAccessibleMenus.sql` | `dbo.DuksanBI_SP_GetAccessibleMenus` | `system` | `src/app/actions/menu/` | 사용자/권한그룹별 인가 메뉴 트리 실시간 조회 (`isVisible=1`) |
| **03** | `03_DuksanBI_SP_GetMonthlyFinancialPosition.sql` | `dbo.DuksanBI_SP_GetMonthlyFinancialPosition` | `finance` | `src/app/actions/finance/` | 연도/기간별 월별 재무상태표 (대차대조표) 조회 |
| **04** | `04_DuksanBI_SP_GetMonthlyIncomeStatement.sql` | `dbo.DuksanBI_SP_GetMonthlyIncomeStatement` | `finance` | `src/app/actions/finance/` | 연도/기간별 월별 손익계산서 조회 |

---

## 2. 세부 프로시저 명세

### 1) `dbo.DuksanBI_USER`
- **파일명**: `01_DuksanBI_USER.sql`
- **업무 모듈**: `system` (사용자 인증)
- **목적**: 영림원 ERP `_TCAUser` 테이블의 사원 계정 정보를 조회하고, 입력된 패스워드를 `SHA2_512` 해시로 대조하여 로그인 성공 여부를 판정합니다.
- **파라미터**:
  - `@InputUserid` (NVARCHAR(100)): 로그인 시도 사원번호/계정 ID
  - `@InputPWD` (VARCHAR(100)): 평문 비밀번호 (내부에서 `HASHBYTES('SHA2_512', @InputPWD)`로 해싱 대조)
  - `@UserName` (NVARCHAR(100), OPTIONAL): 사용자 이름
  - `@IsReturn` (INT, OPTIONAL): 반환 모드 플래그
- **반환 레코드**:
  - `UserId` (NVARCHAR): 계정 ID
  - `LoginPwd` (VARCHAR): 패스워드 해시값
  - `UserName` (NVARCHAR): 성명
  - `LoginStatus` (INT): **`1` (인증 성공)** / **`2` (인증 실패 또는 계정 없음)**
  - `EmpSeq` (INT): 영림원 ERP 사원 고유 시스템 키
- **테스트 호출**:
  ```sql
  EXEC dbo.DuksanBI_USER @InputUserid = N'admin', @InputPWD = 'admin1234';
  ```

---

### 2) `dbo.DuksanBI_SP_GetAccessibleMenus`
- **파일명**: `02_DuksanBI_SP_GetAccessibleMenus.sql`
- **업무 모듈**: `system` (메뉴/인가)
- **목적**: 특정 사용자가 로그인했을 때 사이드바 및 대시보드에 노출할 인가 메뉴 목록을 실시간으로 계산하여 반환합니다.
- **권한 판정 로직**:
  1. 관리자(`admin` 또는 `GRP_ADMIN` 권한 그룹 소속): `isVisible = 1`인 전체 메뉴 반환
  2. 일반 사용자: 해당 사용자가 속한 권한 그룹 인가 메뉴(`GroupMenuPermission`)와 개인에게 직접 인가된 메뉴(`UserMenuPermission`)를 `UNION` 결합하여 반환 (`isVisible = 1`)
- **파라미터**:
  - `@InputUserId` (NVARCHAR(100)): 조회 대상 사용자 ID
- **반환 레코드**:
  - `DuksanBI_Menu` 테이블의 모든 컬럼 (`id`, `code`, `name`, `type`, `category`, `parentId`, `path`, `icon`, `sortOrder`, `functionId`, `processId`, `programId`, `isVisible`)
- **테스트 호출**:
  ```sql
  EXEC dbo.DuksanBI_SP_GetAccessibleMenus @InputUserId = N'000303';
  ```

---

### 3) `dbo.DuksanBI_SP_GetMonthlyFinancialPosition`
- **파일명**: `03_DuksanBI_SP_GetMonthlyFinancialPosition.sql`
- **업무 모듈**: `finance` (재무 분석)
- **목적**: 월별 재무상태표(유동자산, 비유동자산, 부채, 자본금 등) 데이터를 조회합니다.
- **파라미터**:
  - `@Year` (NVARCHAR(10), 기본값: NULL/빈문자열): 연도 필터 (예: `'2026'`)
- **반환 레코드**:
  - `yearMonth`, `currentAssets`, `nonCurrentAssets`, `totalAssets`, `currentLiabilities`, `nonCurrentLiabilities`, `totalLiabilities`, `capitalStock`, `retainedEarnings`, `totalEquity`
- **테스트 호출**:
  ```sql
  EXEC dbo.DuksanBI_SP_GetMonthlyFinancialPosition @Year = N'2026';
  ```

---

### 4) `dbo.DuksanBI_SP_GetMonthlyIncomeStatement`
- **파일명**: `04_DuksanBI_SP_GetMonthlyIncomeStatement.sql`
- **업무 모듈**: `finance` (손익 분석)
- **목적**: 월별 손익계산서(매출액, 매출원가, 영업이익, 당기순이익 등) 데이터를 조회합니다.
- **파라미터**:
  - `@Year` (NVARCHAR(10), 기본값: NULL/빈문자열): 연도 필터 (예: `'2026'`)
- **반환 레코드**:
  - `yearMonth`, `revenue`, `cogs`, `grossProfit`, `operatingExpenses`, `operatingIncome`, `nonOperatingIncome`, `nonOperatingExpenses`, `netIncome`
- **테스트 호출**:
  ```sql
  EXEC dbo.DuksanBI_SP_GetMonthlyIncomeStatement @Year = N'2026';
  ```

---

## 3. 신규 프로시저 작성 가이드

향후 신규 업무 모듈(생산, 구매, 예산 등) 전용 프로시저를 추가할 때의 표준입니다:

1. **명명 규칙**: `dbo.DuksanBI_SP_{모듈명}_{액션명}` (예: `dbo.DuksanBI_SP_Product_GetWorkOrders`)
2. **개별 파일 생성**: `Database_SP/{번호}_DuksanBI_SP_{모듈명}_{액션명}.sql`
3. **마스터 파일 반영**: `Database_SP/00_DuksanBI_SP_Master.sql`에 추가
4. **멱등성(Idempotency)**: 항상 `CREATE OR ALTER PROCEDURE` 문법 사용

---

## 4. 일괄 배포 방법 (Deployment Instructions)

### 방법 A: SSMS 또는 sqlcmd 사용 시
```bash
# 전체 저장 프로시저 일괄 생성/갱신
sqlcmd -S 220.88.54.76,21433 -d DUKSAN -U genuine -P <PASSWORD> -i Database_SP/00_DuksanBI_SP_Master.sql
```

### 방법 B: Node.js 유틸리티 스크립트를 통한 배포
```bash
node scripts/ensure-sp.mjs
```
