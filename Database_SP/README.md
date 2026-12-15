# DuksanPortal 저장 프로시저 명세서 (Stored Procedures Specifications)

본 디렉토리(`Database_SP/`)는 **DuksanPortal** 프로젝트에서 생성·관리하거나 호출하는 **모든 저장 프로시저(자체 SP 7종 + 영림원 ERP 연동 호출 SP 16종, 총 23종)**의 소스 코드, 호출 규격 및 입출력 명세서를 정의합니다.

---

## 1. DuksanPortal 자체 생성 저장 프로시저 (총 7종)

| 번호 | DDL 파일명 | 프로시저명 | 업무 모듈 | 호출 Server Action / 코드 | 주요 기능 |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **00** | `00_DuksanPortal_SP_Master.sql` | 자체 SP 7종 일괄 | 전 모듈 | - | 자체 저장 프로시저 7종 통합 일괄 생성/갱신(`CREATE OR ALTER`) 스크립트 |
| **01** | `01_DuksanPortal_USER.sql` | `dbo.DuksanPortal_USER` | `system` | `auth.ts`, `user-auth.ts`, `user-password.ts` | 사원 로그인 인증 및 `_TCAUser` 기반 `SHA2_512` 비밀번호 해시 검증 |
| **02** | `02_DuksanPortal_SP_GetAccessibleMenus.sql` | `dbo.DuksanPortal_SP_GetAccessibleMenus` | `system` | `user-menus.ts` | 사용자/권한그룹별 인가 메뉴 트리 실시간 조회 (`isVisible = 1`) |
| **03** | `03_DuksanPortal_SP_GetMonthlyFinancialPosition.sql` | `dbo.DuksanPortal_SP_GetMonthlyFinancialPosition` | `finance` | `finance/financial-position.ts` | 연도별 월별 재무상태표(자산·부채·자본) 조회 |
| **04** | `04_DuksanPortal_SP_GetMonthlyIncomeStatement.sql` | `dbo.DuksanPortal_SP_GetMonthlyIncomeStatement` | `finance` | `finance/get-income-statements.ts` | 연도별 월별 손익계산서(매출·원가·영업이익·당기순이익) 조회 |
| **05** | `05_DuksanPortal_SP_STDCOST_SYNC_MASTER.sql` | `dbo.DuksanPortal_SP_STDCOST_SYNC_MASTER` | `stdcost` | `stdcost-0001.ts`, `stdcost-setup.ts` | 표준원가 버전 간 기준정보(단가·임율·BOM) 복제 및 환율 변경 시 원화 표준단가 일괄 재산출 (`STDCOST_0001`) |
| **06** | `06_DuksanPortal_SP_STDCOST_ROLLUP_BATCH.sql` | `dbo.DuksanPortal_SP_STDCOST_ROLLUP_BATCH` | `stdcost` | `stdcost-0002.ts`, `0003.ts`, `0011~0016.ts`, `stdcost-setup.ts` | 저단계 코드(`Low-Level Code`) 계산 및 원부재료 ➔ 반제품 ➔ 완제품 다단계 BOM 표준원가 당단계·누적 일괄 적상 (`STDCOST_0003` 외) |
| **07** | `07_DuksanPortal_SP_STDCOST_VARIANCE_BATCH.sql` | `dbo.DuksanPortal_SP_STDCOST_VARIANCE_BATCH` | `stdcost` | `stdcost-0004.ts`, `stdcost-setup.ts` | 월별 ERP 실제원가(`_TESMCProdFGoodCostResult`) 대 표준원가 원가요소별·3대 원인별(가격/수량/조업도) 차이분석 배치 (`STDCOST_0004`) |
| **08** | `08_ERP_Referenced_SP_Catalog.sql` | ERP 호출 SP 16종 | `stdcost` (ERP 연동) | `stdcost-0006.ts` ~ `stdcost-0016.ts` | 영림원 ERP 원천 저장 프로시저 16종 호출 규격 카탈로그 및 DB 존재 여부 점검 스크립트 |

---

## 2. 영림원 ERP(K-System) 연동 호출 저장 프로시저 (총 16종, `08_ERP_Referenced_SP_Catalog.sql`)

표준원가 시스템의 **`ERP자료 조회` 화면(`STDCOST_0006` ~ `STDCOST_0016`)**에서 영림원 ERP 표준 XML 프로토콜(`@xmlDocument`, `@xmlFlags = 2`, `@ServiceSeq`, `@WorkingTag`, `@CompanySeq = 1`, `@LanguageSeq = 1`)로 실시간 호출하는 ERP 원천 SP 목록입니다.

| 번호 | ERP 프로시저명 | 연동 화면 코드 | `@ServiceSeq` | `@WorkingTag` | 호출 Server Action | 주요 조회 데이터 및 표준원가 연계 기능 |
| :---: | :--- | :---: | :---: | :---: | :--- | :--- |
| **01** | `dbo._SPUDelvInBuyingAccQuery` | `STDCOST_0006` | `3528` | `N''` | `stdcost-0006.ts` | 구매/외주 입고정산 내역 및 가중평균 매입단가 조회 → 원부재료 표준단가 반영 |
| **02** | `dbo.duksan_SPDSFCMatInputListQuery` | `STDCOST_0007` | `93520055` | `N''` | `stdcost-0007.ts` | 덕산 커스텀 생산 자재 투입 내역(실제 투입량·단위소요량) 조회 → 표준 BOM 소요량 반영 |
| **03** | `dbo._SPDSFCWorkReportQuery` | `STDCOST_0008` | `2909` | `N'S'` | `stdcost-0008.ts` | 생산 실적(양품수량·투입시간·수율) 조회 → 표준수율 및 공정 작업시간 반영 |
| **04** | `dbo._SESMZItemListQuery` | `STDCOST_0009`, `0010` | `4546` | `N''` | `stdcost-0009.ts`, `0010.ts` | 제품별 관리회계 계정과목별(원재료·부재료·노무비·전력비·감가상각비 등) 상세 제조원가 조회 |
| **05** | `dbo._SESMCProdFGoodCostQuery` | `STDCOST_0010` | `3135` | `N''` | `stdcost-0010.ts` | 결산년월별 제품·반제품 실제제조원가 총괄표 조회 및 표준원가 대비 실시간 편차 비교 |
| **06** | `dbo._SPDBOMListQuery` | `STDCOST_0011` | `1874` | `N''` | `stdcost-0011.ts` | 모품목 기준 ERP 표준 BOM 정전개 소요량 리스트 조회 → `DuksanPortal_StdBomRouting` 동기화 |
| **07** | `dbo._SPDBOMTreeQuery` | `STDCOST_0011` | `1874` | `N''` | `stdcost-0011.ts` | 모품목 기준 다단계 ERP BOM 계층 트리 조회 |
| **08** | `dbo._SPDReversBOMQuery` | `STDCOST_0012` | `1730` | `N''` | `stdcost-0012.ts` | 특정 원부재료/반제품이 투입되는 상위 모품목 BOM 역전개 영향도 추적 |
| **09** | `dbo._SSLImpDelvMasterQuery` | `STDCOST_0013` | `4761` | `N''` | `stdcost-0013.ts` | 수입원가 B/L·통관·입고 전표 마스터(통화·적용환율·외화금액) 조회 |
| **10** | `dbo._SSLImpDelvSheetQuery` | `STDCOST_0013` | `4761` | `N''` | `stdcost-0013.ts` | 수입 입고 전표별 품목 상세 내역(입고수량·외화단가·부대비 배부 후 총원가) 조회 |
| **11** | `dbo._SSLImpDelvCostDivQuery` | `STDCOST_0013` | `4761` | `N''` | `stdcost-0013.ts` | 관세·통관수수료·해상/항공운임·보관료 등 수입 부대비용 전표 내역 조회 |
| **12** | `dbo._SSLImpDelvCostDivItemQuery` | `STDCOST_0013` | `4761` | `N''` | `stdcost-0013.ts` | 수입 부대비용의 품목별 배부 금액 상세 내역 조회 → 수입 부대비용률(%) 표준단가 반영 |
| **13** | `dbo._SESMCProdMatInputQuery` | `STDCOST_0014` | `3125` | `N''` | `stdcost-0014.ts` | 기간별 생산 투입 원재료 실제 소모수량·소모금액·평균소모단가 조회 → 원부재료 표준단가 반영 |
| **14** | `dbo._SESMCProdFGoodCostForProcMngQuery` | `STDCOST_0015` | `3135` | `N''` | `stdcost-0015.ts` | 제품별·공정별 누적/당공정 실제제조원가 및 공정대체원가 명세 조회 |
| **15** | `dbo.duksan_SPDSFCWorkReportQuery` | `STDCOST_0016` | `6283` | `N'S'` | `stdcost-0016.ts` | 덕산 커스텀 생산실적 설비가동시간·실작업공수(`MH`)·표준가동율 조회 → 공정 표준공수 반영 |
| **16** | `dbo._SPDSFCWorkReportPharmQueryStatus2` | `STDCOST_0016` | `6283` | `N'S'` | `stdcost-0016.ts` | 생산실적 건별 마감/진행상태 매핑 조회 |

---

## 3. DuksanPortal 자체 저장 프로시저 상세 입출력 명세

### 1) `dbo.DuksanPortal_USER` (`01_DuksanPortal_USER.sql`)
- **파라미터**: `@InputUserid NVARCHAR(100)`, `@InputPWD VARCHAR(100)`, `@UserName NVARCHAR(100) = NULL`, `@IsReturn INT = NULL`
- **동작**: `dbo._TCAUser`의 `LoginPwd`와 `HASHBYTES('SHA2_512', @InputPWD)`를 비교하여 인증 성공(`LoginStatus = 1`) 또는 실패(`LoginStatus = 2`) 및 `EmpSeq`를 반환합니다.

### 2) `dbo.DuksanPortal_SP_GetAccessibleMenus` (`02_DuksanPortal_SP_GetAccessibleMenus.sql`)
- **파라미터**: `@InputUserId NVARCHAR(100)`
- **동작**: 관리자(`admin` 또는 `GRP_ADMIN`/`ADMIN` 그룹)는 전체 활성 메뉴(`isVisible = 1`)를 반환하고, 일반 사용자는 그룹 권한(`DuksanPortal_GroupMenuPermission`)과 개인 직접 권한(`DuksanPortal_UserMenuPermission`)의 합집합 메뉴를 반환합니다.

### 3) `dbo.DuksanPortal_SP_GetMonthlyFinancialPosition` (`03_DuksanPortal_SP_GetMonthlyFinancialPosition.sql`)
- **파라미터**: `@Year NVARCHAR(10) = NULL`
- **동작**: `DuksanPortal_MonthlyFinancialPosition`에서 해당 연도(`YYYY-%`) 또는 전체 기간의 월별 재무상태표를 조회합니다.

### 4) `dbo.DuksanPortal_SP_GetMonthlyIncomeStatement` (`04_DuksanPortal_SP_GetMonthlyIncomeStatement.sql`)
- **파라미터**: `@Year NVARCHAR(10) = NULL`
- **동작**: `DuksanPortal_MonthlyIncomeStatement`에서 해당 연도(`YYYY-%`) 또는 전체 기간의 월별 손익계산서를 조회합니다.

### 5) `dbo.DuksanPortal_SP_STDCOST_SYNC_MASTER` (`05_DuksanPortal_SP_STDCOST_SYNC_MASTER.sql`)
- **파라미터**: `@TargetVersionCode NVARCHAR(50)`, `@SourceVersionCode NVARCHAR(50)`, `@ExecutedBy NVARCHAR(100) = N'SYSTEM'`
- **동작**:
  - `@SourceVersionCode`가 지정된 경우: 원본 버전의 원부재료 단가(`StdMaterialPrice`), 공정 임율(`StdCostCenterRate`), 표준 BOM(`StdBomRouting`)을 대상 버전으로 일괄 복제하면서 대상 버전의 환율(`USD`/`EUR`/`JPY`/`CNY`) 및 관세·부대비용률을 적용해 원화 표준단가를 재계산합니다.
  - 동일 버전인 경우: 변경된 기준환율을 해당 버전의 외화 원부재료 단가에 일괄 재적용합니다.
  - 실행 결과 및 소요시간을 `dbo.DuksanPortal_StdBatchJobLog`에 기록합니다.

### 6) `dbo.DuksanPortal_SP_STDCOST_ROLLUP_BATCH` (`06_DuksanPortal_SP_STDCOST_ROLLUP_BATCH.sql`)
- **파라미터**: `@VersionCode NVARCHAR(50)`, `@ExecutedBy NVARCHAR(100) = N'SYSTEM'`
- **동작**:
  1. 품목별 BOM 계층 깊이를 탐색해 저단계 코드(`Low-Level Code`, `0` = 최상위 완제품 ~ `N` = 최하위 원부재료)를 산출합니다.
  2. 최하위 레벨부터 최상위 레벨(`0`)까지 Bottom-Up 루프를 수행하며 **당단계 원가(`sl*`)** 및 **누적 원가(`ml*`)** 5대 요소(원부재료비, 직접노무비, 변동제조경비, 고정제조경비, 외주가공비)와 최종 단위당 표준원가(`totalStdUnitCost`)를 `DuksanPortal_StdCostRollupResult`에 저장합니다.
  3. 산출된 반제품/완제품 표준단가를 `DuksanPortal_StdMaterialPrice` 및 버전 상태(`CALCULATED`)에 반영하고 `DuksanPortal_StdBatchJobLog`에 기록합니다.

### 7) `dbo.DuksanPortal_SP_STDCOST_VARIANCE_BATCH` (`07_DuksanPortal_SP_STDCOST_VARIANCE_BATCH.sql`)
- **파라미터**: `@VersionCode NVARCHAR(50)`, `@YearMonth NVARCHAR(20)`, `@ExecutedBy NVARCHAR(100) = N'SYSTEM'`
- **동작**:
  1. 귀속년월(`YYYY-MM` → `CostYM`) 기준으로 영림원 ERP 결산 테이블(`_TESMCProdFGoodCostResult`, `_TESMDCostKey`, `_TESMBAccount`)에서 품목별 실제 생산량과 원가요소별 실제제조원가를 집계합니다.
  2. `DuksanPortal_StdCostRollupResult`의 표준원가와 대조하여 재료비·노무비·경비·외주가공비 차이 및 **가격차이(`priceVariance`)**, **수량/수율차이(`usageVariance`)**, **조업도/능률차이(`volumeVariance`)**, **총원가차이(`totalVariance`)**를 `DuksanPortal_StdVsActualVariance`에 저장합니다.

---

## 4. 일괄 배포 및 검증 방법

```bash
# 1. DuksanPortal 자체 저장 프로시저 7종 일괄 생성/갱신
sqlcmd -S <HOST>,<PORT> -d <DB_NAME> -U <USER> -P <PASSWORD> -i Database_SP/00_DuksanPortal_SP_Master.sql

# 2. 영림원 ERP 연동 호출 저장 프로시저 16종 존재 여부 안전 점검
sqlcmd -S <HOST>,<PORT> -d <DB_NAME> -U <USER> -P <PASSWORD> -i Database_SP/08_ERP_Referenced_SP_Catalog.sql
```
