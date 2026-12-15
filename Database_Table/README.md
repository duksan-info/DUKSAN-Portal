# DuksanPortal 데이터베이스 테이블 및 뷰 명세서 (Database Schema Specifications)

본 디렉토리(`Database_Table/`)는 **DuksanPortal** 프로젝트에서 생성·관리하거나 참조하는 **모든 데이터베이스 테이블 및 뷰(자체 테이블 22종, 자체 뷰 3종, 영림원 ERP 연동 참조 테이블/뷰 23종)**의 DDL과 매핑 내역을 정의합니다.

---

## 1. DuksanPortal 자체 관리 테이블 및 뷰 (총 22개 테이블 + 3개 뷰)

| 번호 | DDL 파일명 | DB 객체명 | 업무 모듈 | Prisma 스키마 경로 | 주요 용도 및 연동 화면 |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **00** | `00_DuksanPortal_Schema_Master.sql` | 전 객체 일괄 | 전 모듈 | `prisma/` 전체 | 자체 테이블 22종·뷰 3종 통합 마스터 DDL 스크립트 |
| **01** | `01_DuksanPortal_SystemSetting.sql` | `dbo.DuksanPortal_SystemSetting` | `system` | `prisma/system/setting.prisma` | 시스템 전역 설정, 비밀번호/로그인 정책, 개인별 테마·글자크기(`USER_THEME_*`, `USER_UI_SETTINGS_*`) |
| **02** | `02_DuksanPortal_MenuFunction.sql` | `dbo.DuksanPortal_MenuFunction` | `system` | `prisma/system/menu.prisma` | 3-Tier 메뉴 1단계 대분류 기능 마스터 (회계관리, 원가관리, 표준원가 등) |
| **03** | `03_DuksanPortal_MenuProcess.sql` | `dbo.DuksanPortal_MenuProcess` | `system` | `prisma/system/menu.prisma` | 3-Tier 메뉴 2단계 중/소분류 프로세스 폴더 계층 구조 |
| **04** | `04_DuksanPortal_Program.sql` | `dbo.DuksanPortal_Program` | `system` | `prisma/system/menu.prisma` | 등록 가능한 웹 BI 화면(프로그램 코드·경로·아이콘) 카탈로그 |
| **05** | `05_DuksanPortal_Menu.sql` | `dbo.DuksanPortal_Menu` | `system` | `prisma/system/menu.prisma` | 사용자 포털 사이드바에 배포되는 최종 메뉴 트리 및 순서 |
| **06** | `06_DuksanPortal_PermissionGroup.sql` | `dbo.DuksanPortal_PermissionGroup` | `system` | `prisma/system/rbac.prisma` | RBAC 역할 기반 권한 그룹 마스터 (`GRP_SYSTEM`, `GRP_ADMIN` 등) |
| **07** | `07_DuksanPortal_UserGroupAssignment.sql` | `dbo.DuksanPortal_UserGroupAssignment` | `system` | `prisma/system/rbac.prisma` | ERP 사용자(`_TCAUser.UserId`)와 권한 그룹 간 다대다 매핑 |
| **08** | `08_DuksanPortal_GroupMenuPermission.sql` | `dbo.DuksanPortal_GroupMenuPermission` | `system` | `prisma/system/rbac.prisma` | 권한 그룹별 메뉴 접근 인가 매핑 |
| **09** | `09_DuksanPortal_UserMenuPermission.sql` | `dbo.DuksanPortal_UserMenuPermission` | `system` | `prisma/system/rbac.prisma` | 사용자별 개별 직접 메뉴 읽기/쓰기 권한 매핑 |
| **10** | `10_DuksanPortal_AuditEvent.sql` | `dbo.DuksanPortal_AuditEvent` | `system` | `prisma/system/auth.prisma` | 로그인, 권한 변경, 비밀번호 초기화 등 보안·감사 추적 로그 |
| **11** | `11_DuksanPortal_RevenueChannel.sql` | `dbo.DuksanPortal_RevenueChannel` | `sale` | `prisma/sale/revenue.prisma` | 채널별 매출 실적 및 전환율 분석 통계 |
| **12** | `12_DuksanPortal_MonthlyIncomeStatement.sql` | `dbo.DuksanPortal_MonthlyIncomeStatement` | `finance` | `prisma/finance/financial.prisma` | 월별 손익계산서 (매출액, 매출원가, 영업이익, 당기순이익) |
| **13** | `13_DuksanPortal_MonthlyFinancialPosition.sql` | `dbo.DuksanPortal_MonthlyFinancialPosition` | `finance` | `prisma/finance/financial.prisma` | 월별 재무상태표 (유동/비유동 자산, 부채, 자본 대차대조표) |
| **14** | `14_DuksanPortal_Views.sql` | 뷰 3종 정의 | 공통 | - | 활성 메뉴 트리 뷰, 사용자 인가 메뉴 뷰, 월별 재무 요약 뷰 |
| **15** | `15_DuksanPortal_StdCostVersion.sql` | `dbo.DuksanPortal_StdCostVersion` | `stdcost` | `prisma/stdcost/stdcost.prisma` | 표준원가 버전(`DRAFT`/`CALCULATED`/`CONFIRMED`) 및 기준환율(`USD`/`EUR`/`JPY`/`CNY`) 마스터 (`STDCOST_0001~0016`) |
| **16** | `16_DuksanPortal_StdMaterialPrice.sql` | `dbo.DuksanPortal_StdMaterialPrice` | `stdcost` | `prisma/stdcost/stdcost.prisma` | 버전별 원재료(`RAW`)·부재료(`SUB`)·반제품(`HALF`)·완제품(`FIN`) 표준단가 마스터 (`STDCOST_0001`, `0005~0016`) |
| **17** | `17_DuksanPortal_StdCostCenterRate.sql` | `dbo.DuksanPortal_StdCostCenterRate` | `stdcost` | `prisma/stdcost/stdcost.prisma` | 공정/워크센터별 직접노무비 임율 및 변동·고정 제조경비 배부율 마스터 (`STDCOST_0001~0003`, `0007`, `0008`, `0016`) |
| **18** | `18_DuksanPortal_StdBomRouting.sql` | `dbo.DuksanPortal_StdBomRouting` | `stdcost` | `prisma/stdcost/stdcost.prisma` | 모·자품목 다단계 표준 BOM 소요량·Loss율·표준수율·표준공수(`MH`)·외주단가 (`STDCOST_0002`, `0003`, `0007`, `0008`, `0011`, `0012`, `0016`) |
| **19** | `19_DuksanPortal_StdCostRollupResult.sql` | `dbo.DuksanPortal_StdCostRollupResult` | `stdcost` | `prisma/stdcost/stdcost.prisma` | 저단계 코드 기반 다단계 BOM 적상(Roll-up) 당단계(`sl*`)·누적(`ml*`) 표준원가 명세 결과 (`STDCOST_0003`, `0004`, `0009`, `0010`, `0015`) |
| **20** | `20_DuksanPortal_StdVsActualVariance.sql` | `dbo.DuksanPortal_StdVsActualVariance` | `stdcost` | `prisma/stdcost/stdcost.prisma` | 월별 표준원가 대 ERP 결산 실제원가 요소별·3대 원인별(가격/수량/조업도) 차이분석 결과 (`STDCOST_0004`, `0009`, `0010`) |
| **21** | `21_DuksanPortal_StdBatchJobLog.sql` | `dbo.DuksanPortal_StdBatchJobLog` | `stdcost` | `prisma/stdcost/stdcost.prisma` | 표준원가 배치 SP 3종 실행 상태, 처리 건수, 소요시간(`ms`), 오류 메시지 이력 (`STDCOST_0001`, `0003`, `0004`) |
| **22** | `22_ERP_Referenced_Tables_Catalog.sql` | ERP 테이블/뷰 23종 | ERP 연동 | - | 영림원 ERP 원천 참조 테이블/뷰 23종 카탈로그 및 DB 존재 여부 점검 스크립트 |
| **23** | `23_DuksanPortal_SysCodeMajor.sql` | `dbo.DuksanPortal_SysCodeMajor` | `system` | `prisma/system/syscode.prisma` | 시스템 정의 코드 **대분류** 마스터 (`1001` 업무구분, `1002` 국가, `1003` 단위사용구분 등 / `ADM_SYS_CODES`, `SYS_CODE_001`) |
| **24** | `24_DuksanPortal_SysCodeMinor.sql` | `dbo.DuksanPortal_SysCodeMinor` | `system` | `prisma/system/syscode.prisma` | 시스템 정의 코드 **소분류** 상세 및 `프로그램 등록 관리` 전체 업무 구분(`1001`) 동적 매핑 (`ADM_SYS_CODES`, `ADM_PROGRAMS`) |

---

## 2. DuksanPortal 자체 뷰 명세 (`14_DuksanPortal_Views.sql`)

| 번호 | 뷰 명칭 (View Name) | 주요 용도 및 산출 지표 | 연동 화면 |
| :---: | :--- | :--- | :--- |
| **01** | `dbo.DuksanPortal_V_ActiveMenuTree` | 대메뉴와 하위 프로그램 노드를 결합한 계층형 활성 메뉴 트리 뷰 | 관리자 메뉴 관리, 사이드바 |
| **02** | `dbo.DuksanPortal_V_UserMenuAccessible` | 그룹 권한(`GroupMenuPermission`)과 개인 직접 권한(`UserMenuPermission`)을 통합한 사용자 인가 메뉴 뷰 | 사용자 포털 메뉴 권한 필터링 |
| **03** | `dbo.DuksanPortal_V_MonthlyFinancialSummary` | 손익계산서 + 재무상태표 결합 영업이익률(%), 순이익률(%), 부채비율(%), 유동비율(%) 산출 뷰 | 경영 대시보드 요약 |

---

## 3. 영림원 ERP(K-System) 연동 참조 테이블/뷰 명세 (총 23종, `22_ERP_Referenced_Tables_Catalog.sql`)

DuksanPortal에서 직접 조회(`SELECT`/`JOIN`)하거나 비밀번호 변경 시 연동하는 영림원 ERP 원천 테이블 및 뷰 목록입니다.

| 번호 | ERP 테이블 / 뷰명 | 도메인 분류 | 접근 방식 | 참조 소스코드 및 연동 화면 | 주요 용도 |
| :---: | :--- | :---: | :---: | :--- | :--- |
| **01** | `dbo._TCAUser` | 시스템/계정 | `SELECT` / `UPDATE` | `auth.ts`, `user-auth.ts`, `user-password.ts`, `user-reset-password.ts` | 사원 로그인 계정 검증(`SHA2_512`) 및 개인 비밀번호 변경/재설정 |
| **02** | `dbo.duksan_TDAItem` | 기준정보/품목 | `SELECT` | `stdcost-0001.ts`, `stdcost-0005.ts` (`STDCOST_0001`, `0005`) | 덕산 확장 품목 마스터(CAS No, MSDS, 유해화학물질 규제, 물성, 분류 포함) 조회 |
| **03** | `dbo._TDAItem` | 기준정보/품목 | `SELECT` | `stdcost-0001~0004.ts`, `0011~0013.ts`, `stdcost-setup.ts` | 영림원 기본 품목 마스터(`ItemSeq`, `ItemNo`, `ItemName`, `Spec`) 조인 |
| **04** | `dbo._TDAItemAsset` | 기준정보/자산구분 | `SELECT` | `stdcost-0009~0012.ts`, `0014.ts`, `0015.ts` | 품목 자산분류(`제품`, `반제품`, `원재료`, `부재료`, `상품`) 필터 및 명칭 조인 |
| **05** | `dbo._TDAUnit` | 기준정보/단위 | `SELECT` | `stdcost-0002.ts`, `0004.ts`, `0011.ts`, `0012.ts` | 기준단위(`KG`, `L`, `EA` 등 `UnitSeq` → `UnitName`) 명칭 조인 |
| **06** | `dbo._TDACurr` | 기준정보/통화 | `SELECT` | `stdcost-0013.ts` (`STDCOST_0013`) | 수입 통화코드(`USD`, `EUR`, `JPY`, `CNY`) 명칭 조인 |
| **07** | `dbo._TDACust` | 기준정보/거래처 | `SELECT` | `stdcost-0013.ts` (`STDCOST_0013`) | 해외 수출자/공급사 거래처명 조인 |
| **08** | `dbo._TDADept` | 기준정보/부서 | `SELECT` | `stdcost-0013.ts` (`STDCOST_0013`) | 수입 담당 부서명 조인 |
| **09** | `dbo._TDAEmp` | 기준정보/사원 | `SELECT` | `stdcost-0013.ts` (`STDCOST_0013`) | 수입 담당자 성명 조인 |
| **10** | `dbo._TACSlipRow` | 회계/전표 | `SELECT` | `stdcost-0013.ts` (`STDCOST_0013`) | 수입 부대비용 회계 전표 번호·적요 연결 조회 |
| **11** | `dbo._TESMDCostKey` | 원가/결산키 | `SELECT` | `stdcost-0001~0004.ts`, `0009~0012.ts`, `0015.ts`, `stdcost-setup.ts` | 원가결산년월(`CostYM`) 및 관리원가 구분(`SMCostMng = 5512001`) 키 조회 |
| **12** | `dbo._TESMCProdFGoodCostResult` | 원가/제품실제원가 | `SELECT` | `stdcost-0001~0004.ts`, `0009~0012.ts`, `0015.ts`, `stdcost-setup.ts` | 월별 제품·반제품 실제 생산량 및 계정별 실제제조원가 결산 결과 조회 |
| **13** | `dbo._TESMBAccount` | 원가/계정과목 | `SELECT` | `stdcost-0001.ts`, `0002.ts`, `0004.ts`, `0009.ts`, `stdcost-setup.ts` | 관리회계 원가계정과목(원재료비, 직접노무비, 전력비, 감가상각비, 외주가공비 등) 분류 |
| **14** | `dbo._TESMGMatInput` | 원가/자재투입 | `SELECT` | `stdcost-0001.ts` (`STDCOST_0001`) | 원가결산 기준 원부재료 투입 단가 보조 조회 |
| **15** | `dbo._TPDBOM` | 생산/BOM | `SELECT` | `stdcost-0011.ts`, `0012.ts` (`STDCOST_0011`, `0012`) | ERP 등록 BOM 모품목/자품목 존재 여부 및 카운트 집계 |
| **16** | `dbo._TPDBaseWorkCenter` | 생산/워크센터 | `SELECT` | `stdcost-0001.ts`, `0002.ts` (`STDCOST_0001`, `0002`) | ERP 작업장(워크센터 코드·명칭) 기준정보 동기화 |
| **17** | `dbo._TPDBaseProcess` | 생산/공정 | `SELECT` | `stdcost-0015.ts` (`STDCOST_0015`) | 공정별 실제원가 조회용 공정 마스터(`ProcSeq`, `ProcName`) 목록 |
| **18** | `dbo._TPDSFCWorkReport` | 생산/작업실적 | `SELECT` | `stdcost-0001.ts`, `0002.ts` (`STDCOST_0001`, `0002`) | 작업실적 기반 워크센터별 실제 작업공수(`WorkHour`) 및 품목별 단위공수 산출 |
| **19** | `dbo._TPDSFCMatInput` | 생산/자재투입 | `SELECT` | `stdcost-0002.ts` (`STDCOST_0002`) | 생산실적 대비 실제 자재투입 소요량 집계 |
| **20** | `dbo._TPUBuyingAcc` | 구매/매입정산 | `SELECT` | `stdcost-0001~0003.ts`, `0011.ts`, `0012.ts` | 최근 국내 구매 매입정산 실단가 조회 및 원부재료 표준단가 참조 |
| **21** | `dbo._TUIImpDelv` | 수입/입고마스터 | `SELECT` | `stdcost-0001.ts`, `0013.ts` (`STDCOST_0001`, `0013`) | 수입 통관/입고 전표 헤더(환율, 통화, 입고일자, 공급사) 조회 |
| **22** | `dbo._TUIImpDelvItem` | 수입/입고품목 | `SELECT` | `stdcost-0001.ts`, `0013.ts` (`STDCOST_0001`, `0013`) | 수입 품목별 외화단가·원화금액·입고수량 상세 조회 |
| **23** | `dbo._TUIImpDelvCostDiv` | 수입/부대비용 | `SELECT` | `stdcost-0013.ts` (`STDCOST_0013`) | 관세·통관비·운임 등 수입 부대비용 배부 집계 |

---

## 4. 일괄 배포 및 검증 방법

```bash
# 1. DuksanPortal 자체 테이블(20종) 및 뷰(3종) 일괄 생성/확인
sqlcmd -S <HOST>,<PORT> -d <DB_NAME> -U <USER> -P <PASSWORD> -i Database_Table/00_DuksanPortal_Schema_Master.sql

# 2. 영림원 ERP 연동 참조 테이블/뷰(23종) 존재 여부 안전 점검
sqlcmd -S <HOST>,<PORT> -d <DB_NAME> -U <USER> -P <PASSWORD> -i Database_Table/22_ERP_Referenced_Tables_Catalog.sql
```
