# DuksanBI 데이터베이스 스키마 명세서 (Database Schema Specifications)

본 디렉토리(`Database_Table/`)는 덕산약품 **DuksanBI** 엔터프라이즈 시스템에서 사용하는 모든 데이터베이스 스키마(테이블, 인덱스, 뷰, 제약조건, 외래키, 저장 프로시저)의 DDL 및 내역을 정의합니다.

---

## 1. 스키마 구성 개요 (Schema Overview)

### A. 3-Tier K-System 스타일 웹 BI 메뉴 아키텍처
| 번호 | 객체 구분 | 객체명 (Object Name) | 설명 (Description) | 주요 인덱스 / 키 |
| :---: | :---: | :--- | :--- | :--- |
| **01** | TABLE | `DuksanBI_MenuFunction` | 메뉴 대분류 기능 정의 (영업, 생산, 구매, 회계 등 20개 모듈) | PK (`functionId`), UQ (`functionCode`), IX (`sortOrder`) |
| **02** | TABLE | `DuksanBI_MenuProcess` | 중/소분류 프로세스 계층 트리 구조 (기본정보, 영업계획 등) | PK (`processId`), IX (`functionId+parentProcessId+processSort`) |
| **03** | TABLE | `DuksanBI_Program` | 웹 BI 화면 및 리포트 자산 카탈로그 마스터 | PK (`programId`), UQ (`programCode`), IX (`category+programName`) |
| **04** | TABLE | `DuksanBI_Menu` | 3-Tier 연동 및 메뉴 배포, 포털 트리 구조 | PK (`id`), UQ (`code`), IX (`functionId+processId+programId`), IX (`parentId`, `type+sortOrder`) |

### B. RBAC 역할 기반 접근 제어 (권한 체계)
| 번호 | 객체 구분 | 객체명 (Object Name) | 설명 (Description) | 주요 인덱스 / 키 |
| :---: | :---: | :--- | :--- | :--- |
| **05** | TABLE | `DuksanBI_PermissionGroup` | RBAC 역할 기반 권한 그룹 마스터 | PK (`id`), UQ (`code`) |
| **06** | TABLE | `DuksanBI_UserGroupAssignment` | 사용자(`_TCAUser`)와 권한 그룹 간 다대다 매핑 | PK (`id`), UQ (`userId+groupId`), FK (`groupId`) |
| **07** | TABLE | `DuksanBI_GroupMenuPermission` | 권한 그룹별 메뉴 접근 인가 매핑 | PK (`id`), UQ (`groupId+menuId`), FK (`groupId`, `menuId`) |
| **08** | TABLE | `DuksanBI_UserMenuPermission` | 사용자별 개별 직접 메뉴 권한 매핑 | PK (`id`), UQ (`userId+menuId`), FK (`menuId`) |

### C. 시스템 환경 및 감사 추적
| 번호 | 객체 구분 | 객체명 (Object Name) | 설명 (Description) | 주요 인덱스 / 키 |
| :---: | :---: | :--- | :--- | :--- |
| **09** | TABLE | `DuksanBI_SystemSetting` | 시스템 전역 환경설정 및 로그인/패스워드 보안 정책 | PK (`key`) |
| **10** | TABLE | `DuksanBI_AuditEvent` | 사용자 작업, 권한 변경, 로그인 등 감사 추적 로그 | PK (`id`), IX (`actorEmail`, `createdAt`) |

### D. 경영 분석 및 재무/매출 지표
| 번호 | 객체 구분 | 객체명 (Object Name) | 설명 (Description) | 주요 인덱스 / 키 |
| :---: | :---: | :--- | :--- | :--- |
| **11** | TABLE | `DuksanBI_RevenueChannel` | 채널별 매출 실적 및 구매 전환율 통계 | PK (`id`), UQ (`channel`) |
| **12** | TABLE | `DuksanBI_MonthlyIncomeStatement` | 월별 손익계산서 (매출액/매출원가/영업이익/순이익) | PK (`id`), UQ/IX (`yearMonth`) |
| **13** | TABLE | `DuksanBI_MonthlyFinancialPosition` | 월별 재무상태표 (자산/부채/자본 대차대조표) | PK (`id`), UQ/IX (`yearMonth`) |

### E. 외부 레거시 참조 (영림원 ERP)
| 번호 | 객체 구분 | 객체명 (Object Name) | 설명 (Description) | 주요 인덱스 / 키 |
| :---: | :---: | :--- | :--- | :--- |
| **14** | REF | `_TCAUser` | 기존 ERP 사용자 마스터 테이블 (계정 및 로그인 인증 연동) | PK (`UserSeq`), UQ (`UserId`) |

### F. 데이터베이스 뷰 (Views)
| 번호 | 객체 구분 | 객체명 (Object Name) | 설명 (Description) | 주요 내용 |
| :---: | :---: | :--- | :--- | :--- |
| **15** | VIEW | `DuksanBI_V_ActiveMenuTree` | 대메뉴-하위프로그램 계층 메뉴 트리 결합 뷰 | 1차 대메뉴 + 2차 프로그램 조인 |
| **16** | VIEW | `DuksanBI_V_UserMenuAccessible` | 사용자별 실시간 인가 메뉴 및 권한 출처 뷰 | 그룹 권한 + 개인 직접 권한 통합 |
| **17** | VIEW | `DuksanBI_V_MonthlyFinancialSummary` | 손익계산서 + 재무상태표 통합 경영분석 지표 뷰 | 영업이익률, 부채비율, 유동비율 산출 |

### G. 저장 프로시저 (Stored Procedures)
| 번호 | 객체 구분 | 객체명 (Object Name) | 설명 (Description) | 파라미터 |
| :---: | :---: | :--- | :--- | :--- |
| **18** | PROCEDURE | `DuksanBI_USER` | 사용자 로그인 인증 및 SHA2_512 패스워드 검증 | `@UserId`, `@LoginPwd` |
| **19** | PROCEDURE | `DuksanBI_SP_GetAccessibleMenus` | 사용자별 인가된 메뉴 트리 실시간 조회 | `@InputUserId` |
| **20** | PROCEDURE | `DuksanBI_SP_GetMonthlyFinancialPosition` | 연도/기간별 월별 재무상태표 조회 | `@Year`, `@EmpSeq` |
| **21** | PROCEDURE | `DuksanBI_SP_GetMonthlyIncomeStatement` | 연도/기간별 월별 손익계산서 조회 | `@Year`, `@EmpSeq` |

---

## 2. 파일 목록 (File Directory)

1. **`00_DuksanBI_Schema_Master.sql`**  
   - 전체 스키마를 한 번에 생성/배포할 수 있는 **통합 단일 마스터 스크립트** (테이블 13종, 인덱스 18종, 뷰 3종, 기본 데이터 포함)
2. **`01_DuksanBI_SystemSetting.sql`** ~ **`10_DuksanBI_MonthlyFinancialPosition.sql`**  
   - 모듈별 유지보수 및 DBA 관리를 위한 **개별 테이블 DDL 스크립트**
   - 특히 `02_DuksanBI_Menu.sql`에는 신규 3-Tier K-System 메뉴 체계(`MenuFunction`, `MenuProcess`, `Program`, `Menu`)가 완전하게 정의되어 있습니다.
3. **`11_DuksanBI_Views.sql`**  
   - BI 대시보드 및 사용자 권한 조회를 최적화하는 **전용 뷰 3종 정의 스크립트**

---

## 3. 실행 방법 (Deployment Instructions)

### SSMS (SQL Server Management Studio) 또는 sqlcmd 사용 시:
```bash
# 마스터 통합 스크립트 실행
sqlcmd -S <DB_SERVER> -d DUKSAN -U <USER> -P <PASSWORD> -i Database_Table/00_DuksanBI_Schema_Master.sql
```

### Node.js 마이그레이션 스크립트를 통한 실행:
```bash
# 테스트 데이터베이스 동기화 시
node scripts/sync-to-testdb.mjs
```
