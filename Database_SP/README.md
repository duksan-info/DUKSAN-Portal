# DuksanBI 저장 프로시저 명세서 (Stored Procedures Specifications)

본 디렉토리(`Database_SP/`)는 덕산약품 **DuksanBI** 엔터프라이즈 시스템에서 사용하는 핵심 저장 프로시저(Stored Procedure)의 소스 코드 및 입출력 명세서를 정의합니다.

---

## 1. 저장 프로시저 목록 (Overview)

| 번호 | 프로시저명 | 기능 및 설명 | 주요 입력 매개변수 | 반환 레코드셋 |
| :---: | :--- | :--- | :--- | :--- |
| **01** | `dbo.DuksanBI_USER` | 사용자 로그인 인증 및 SHA2_512 패스워드 검증 | `@InputUserid`, `@InputPWD` | `UserId`, `LoginStatus`, `EmpSeq` 등 |
| **02** | `dbo.DuksanBI_SP_GetAccessibleMenus` | 사용자/그룹별 인가된 메뉴 트리 실시간 조회 | `@InputUserId` | 인가된 `DuksanBI_Menu` 행 전체 |
| **03** | `dbo.DuksanBI_SP_GetMonthlyFinancialPosition` | 연도/기간별 월별 재무상태표 (대차대조표) 조회 | `@Year` (기본값: 전체) | 월별 자산, 부채, 자본 12개 컬럼 |
| **04** | `dbo.DuksanBI_SP_GetMonthlyIncomeStatement` | 연도/기간별 월별 손익계산서 조회 | `@Year` (기본값: 전체) | 월별 매출, 원가, 이익 12개 컬럼 |

---

## 2. 세부 프로시저 명세

### 1) `dbo.DuksanBI_USER`
- **파일명**: `01_DuksanBI_USER.sql`
- **목적**: 영림원 ERP `_TCAUser` 테이블의 사원 계정 정보를 조회하고, 입력된 패스워드를 `SHA2_512` 해시로 대조하여 로그인 성공 여부를 판정합니다.
- **파라미터**:
  - `@InputUserid` (NVARCHAR(100)): 로그인 시도 사원번호/계정 ID
  - `@InputPWD` (VARCHAR(100)): 평문 비밀번호 (내부에서 `HASHBYTES('SHA2_512', @InputPWD)`로 해싱)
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
  EXEC dbo.DuksanBI_USER @InputUserid = N'000303', @InputPWD = 'password123';
  ```

---

### 2) `dbo.DuksanBI_SP_GetAccessibleMenus`
- **파일명**: `02_DuksanBI_SP_GetAccessibleMenus.sql`
- **목적**: 특정 사용자가 로그인했을 때 사이드바 및 대시보드에 노출할 인가 메뉴 목록을 실시간으로 계산하여 반환합니다.
- **권한 판정 로직**:
  1. 관리자(`admin` 또는 `GRP_ADMIN` 권한 그룹 소속): `isVisible = 1`인 전체 메뉴 반환
  2. 일반 사용자: 해당 사용자가 속한 권한 그룹 인가 메뉴(`GroupMenuPermission`)와 개인에게 직접 인가된 메뉴(`UserMenuPermission`)를 `UNION` 결합하여 반환
- **파라미터**:
  - `@InputUserId` (NVARCHAR(100)): 조회 대상 사용자 ID
- **반환 레코드**:
  - `DuksanBI_Menu` 테이블의 모든 컬럼 (`id`, `code`, `name`, `type`, `category`, `parentId`, `path`, `icon`, `sortOrder`, `functionId`, `processId`, `programId`)
- **테스트 호출**:
  ```sql
  EXEC dbo.DuksanBI_SP_GetAccessibleMenus @InputUserId = N'000303';
  ```

---

### 3) `dbo.DuksanBI_SP_GetMonthlyFinancialPosition`
- **파일명**: `03_DuksanBI_SP_GetMonthlyFinancialPosition.sql`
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

## 3. 일괄 배포 방법 (Deployment Instructions)

### SSMS 또는 sqlcmd 사용 시:
```bash
# 전체 저장 프로시저 일괄 생성/갱신
sqlcmd -S <DB_SERVER> -d DUKSAN -U <USER> -P <PASSWORD> -i Database_SP/00_DuksanBI_SP_Master.sql
```
