# DuksanBI 데이터베이스 스키마 명세서 (Database Schema Specifications)

본 디렉토리(`Database_Table/`)는 덕산약품 **DuksanBI** 엔터프라이즈 시스템에서 사용하는 모든 데이터베이스 스키마(테이블 13종, 인덱스 18종, 뷰 3종, 제약조건, 외래키 및 프로시저 연동)의 DDL 및 내역을 정의합니다.

DuksanBI의 모듈 아키텍처([MODULE_ARCHITECTURE.md](file:///c:/DuksanBI/MODULE_ARCHITECTURE.md)) 및 Prisma 멀티 파일 스키마(`prisma/{module}/`)와 1:1로 매핑되어 있습니다.

---

## 1. 업무 모듈별 스키마 및 파일 매핑 표

| 번호 | DDL 파일명 | 대상 DB 테이블 | 업무 모듈 | Prisma 스키마 경로 | 설명 |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **00** | `00_DuksanBI_Schema_Master.sql` | 전 객체 일괄 | 전 모듈 | `prisma/base.prisma` 외 | 통합 마스터 DDL (테이블 13종, 뷰 3종, SP 4종, 시드 데이터) |
| **01** | `01_DuksanBI_SystemSetting.sql` | `dbo.DuksanBI_SystemSetting` | `system` | `prisma/system/setting.prisma` | 시스템 전역 환경설정 및 비밀번호/세션 보안 정책 |
| **02** | `02_DuksanBI_MenuFunction.sql` | `dbo.DuksanBI_MenuFunction` | `system` | `prisma/system/menu.prisma` | 3-Tier 메뉴 대분류 기능 (영업, 생산, 구매, 회계 등 20종) |
| **03** | `03_DuksanBI_MenuProcess.sql` | `dbo.DuksanBI_MenuProcess` | `system` | `prisma/system/menu.prisma` | 3-Tier 중/소분류 프로세스 트리 계층 구조 |
| **04** | `04_DuksanBI_Program.sql` | `dbo.DuksanBI_Program` | `system` | `prisma/system/menu.prisma` | 등록 가능한 웹 BI 화면 및 리포트 자산 카탈로그 |
| **05** | `05_DuksanBI_Menu.sql` | `dbo.DuksanBI_Menu` | `system` | `prisma/system/menu.prisma` | 3-Tier 매핑, 최종 메뉴 배치 및 포털 트리 구조 |
| **06** | `06_DuksanBI_PermissionGroup.sql` | `dbo.DuksanBI_PermissionGroup` | `system` | `prisma/system/rbac.prisma` | RBAC 역할 기반 권한 그룹 마스터 |
| **07** | `07_DuksanBI_UserGroupAssignment.sql` | `dbo.DuksanBI_UserGroupAssignment` | `system` | `prisma/system/rbac.prisma` | 사용자(`_TCAUser`)와 권한 그룹 간 매핑 관계 |
| **08** | `08_DuksanBI_GroupMenuPermission.sql` | `dbo.DuksanBI_GroupMenuPermission` | `system` | `prisma/system/rbac.prisma` | 권한 그룹별 메뉴 접근 인가 매핑 |
| **09** | `09_DuksanBI_UserMenuPermission.sql` | `dbo.DuksanBI_UserMenuPermission` | `system` | `prisma/system/rbac.prisma` | 사용자별 개별 직접 메뉴 권한 매핑 |
| **10** | `10_DuksanBI_AuditEvent.sql` | `dbo.DuksanBI_AuditEvent` | `system` | `prisma/system/auth.prisma` | 시스템 작업, 권한 변경, 로그인 등 감사 추적 로그 |
| **11** | `11_DuksanBI_RevenueChannel.sql` | `dbo.DuksanBI_RevenueChannel` | `sale` | `prisma/sale/revenue.prisma` | 채널별 매출 실적 및 구매 전환율 통계 |
| **12** | `12_DuksanBI_MonthlyIncomeStatement.sql` | `dbo.DuksanBI_MonthlyIncomeStatement` | `finance` | `prisma/finance/financial.prisma` | 월별 손익계산서 (매출/원가/영업이익/순이익) |
| **13** | `13_DuksanBI_MonthlyFinancialPosition.sql` | `dbo.DuksanBI_MonthlyFinancialPosition` | `finance` | `prisma/finance/financial.prisma` | 월별 재무상태표 (자산/부채/자본 대차대조표) |
| **14** | `14_DuksanBI_Views.sql` | 뷰 3종 정의 | 공통 | - | 메뉴 트리, 사용자 인가 메뉴, 경영 분석 지표 뷰 |

---

## 2. 데이터베이스 뷰 명세 (`14_DuksanBI_Views.sql`)

| 번호 | 뷰 명칭 (View Name) | 주요 용도 및 산출 지표 | 연동 컴포넌트 / 화면 |
| :---: | :--- | :--- | :--- |
| **01** | `dbo.DuksanBI_V_ActiveMenuTree` | 1차 대메뉴와 2차 프로그램 노드를 결합한 계층형 트리 뷰 | 관리자 메뉴 배포, 사이드바 |
| **02** | `dbo.DuksanBI_V_UserMenuAccessible` | 그룹 권한(`GroupMenuPermission`)과 개인 직접 권한(`UserMenuPermission`)을 결합한 사용자별 실시간 인가 메뉴 뷰 | 사용자 포털 로그인 및 메뉴 필터링 |
| **03** | `dbo.DuksanBI_V_MonthlyFinancialSummary` | 손익계산서 + 재무상태표를 결합하여 영업이익률(%), 순이익률(%), 부채비율(%), 유동비율(%)을 실시간 산출하는 지표 뷰 | 경영 대시보드 요약 위젯 |

---

## 3. 외부 ERP 레거시 연동 참조

- **참조 테이블**: `dbo._TCAUser` (영림원 ERP 계정 마스터)
- **주요 컬럼**: `CompanySeq`, `UserSeq` (PK), `UserId` (사원번호/계정 ID), `UserName` (성명), `LoginPwd` (SHA2_512 해시), `EmpSeq` (사원 고유키)
- **연동 방식**: DuksanBI는 ERP 사용자 테이블을 직접 수정하지 않고, 로그인 검증 및 사용자 ID 외래키 참조(`DuksanBI_UserGroupAssignment`, `DuksanBI_UserMenuPermission`)로 연계합니다.

---

## 4. 향후 업무 모듈 확장 가이드

향후 신규 ERP 모듈(생산, 구매, 예산, 원가, 인사, 실험실 등)의 테이블을 추가할 때의 표준 규칙입니다:

1. **테이블 명명 규칙**: `dbo.DuksanBI_{모듈명}{테이블명}` (예: `DuksanBI_ProductWorkOrder`, `DuksanBI_PurchaseInbound`)
2. **개별 DDL 파일 생성**: `Database_Table/{번호}_DuksanBI_{테이블명}.sql` 형식으로 순차 번호 부여
3. **Prisma 스키마 동기화**: `prisma/{module}/{model}.prisma`에 모델을 정의하고 `npx prisma generate` 실행
4. **마스터 DDL 반영**: `00_DuksanBI_Schema_Master.sql`에 신규 테이블 DDL 추가

---

## 5. 배포 및 동기화 방법 (Deployment Instructions)

### 방법 A: SSMS 또는 sqlcmd를 통한 마스터 배포
```bash
# 전체 스키마 (테이블, 인덱스, 뷰, 프로시저, 기본 시드) 일괄 배포
sqlcmd -S 220.88.54.76,21433 -d DUKSAN -U genuine -P <PASSWORD> -i Database_Table/00_DuksanBI_Schema_Master.sql
```

### 방법 B: 개발/보조 데이터베이스 자동 동기화 스크립트
운영 DB(`DUKSAN`)의 테이블 구조, 저장 프로시저 및 기초 데이터를 보조 DB(`DUKSANTEST1`)로 복제·동기화합니다:
```bash
node scripts/sync-to-testdb.mjs
```
