# DUKSAN Portal 작업 진행 내역 및 향후 할 일 (`WORK_PROGRESS.md`)

> **최종 갱신일:** `2026-12-24`  
> **프로젝트 경로:** `D:\Rev_work\07_Project\DUKSAN-Portal`  
> **Git 원격 저장소:** https://github.com/duksan-info/DUKSAN-Portal (`main`)  
> **운영 목표 서버:** `192.168.200.65` (`:3000` 사용자 포털 / `:3001` 관리자 콘솔, 기존 DuksanBI 서버를 전환하며 글로벌 포털 `:4173`과 함께 운영)

본 문서는 기존 `DuksanBI`를 계승하여 통합 업무 포탈로 전환한 **`DUKSAN-Portal`** 프로젝트의 현재까지 완료된 작업 내역과 앞으로 수행해야 할 잔여 작업(To-Do)을 정리한 문서입니다. 작업을 이어서 진행하기 전에 반드시 본 문서를 먼저 확인해 주세요.

---

## 1. 현재까지 완료된 작업 내역 (Done)

### 1) 기존 `DuksanBI` Git 이력 계승 및 `DUKSAN-Portal` 독립 구축
- [x] 기존 `DuksanBI`(릴리즈 `v2026.12.07-1135`, IT 자산관리 `IT_0001~0005` + 전역 시트 레이아웃 포함) 전체 Git 이력을 보존해 `D:\Rev_work\07_Project\DUKSAN-Portal`로 복제
- [x] GitHub 원격 저장소(`https://github.com/duksan-info/DUKSAN-Portal.git`) 연결 및 `main` 브랜치 Push 완료
- [x] **DB 테이블·SP 명칭(`DuksanBI_*`)을 보존한 채 앱·배포·보안 계층 전면 리브랜딩 완료 (44개 파일):**
  - 패키지명(`duksan-portal`), 설치 경로(`C:\DUKSAN-Portal`), Git 배포 URL(`DUKSAN-Portal.git`)
  - PM2 프로세스명(`duksan-portal-gateway`, `duksan-portal-user-a/b`, `duksan-portal-admin-a/b`), Windows 방화벽 규칙명 및 재부팅 자동복구 작업명(`DUKSAN_Portal_PM2_AutoResurrect`)
  - **세션 쿠키 이름 분리 (`src/lib/auth.ts`, `src/proxy.ts`):** `duksan_portal_admin_session`, `duksan_portal_user_session`, `duksan_portal_session` (기존 `DuksanBI`·`Duksan-Global-Portal`과 쿠키 충돌 방지)
  - 전체 UI 브라우저 타이틀, 로그인 화면, 대시보드, CSV 내보내기 파일명 및 배포 매뉴얼(`192.168.200.64`) 전환

### 2) 글로벌 포털 서비스 접근 권한 테이블 및 관리 화면 구축
- [x] **`DUKSANTEST1` 개발 DB에 `dbo.DuksanBI_GlobalServiceAccess` 테이블 생성 및 `admin` 기본 전체 권한 시드 완료**
- [x] DDL SQL 등록: `Database_Table/26_DuksanBI_GlobalServiceAccess.sql` 및 `Database_Table/00_DuksanBI_Schema_Master.sql` (자체 테이블 총 26종)
- [x] **권한 관리 서버 액션 구현 (`src/app/actions/global-access.ts`)**
  - ERP `_TCAUser` 전체 사용자(345명) + 권한 그룹 + `DuksanBI_GlobalServiceAccess` 조인 조회
  - 사용자별 `덕산 포탈` / `DUKSAN BI` / `Duksan WMS` 개별 ON/OFF 토글, 비고 저장, 선택 사용자 일괄 허용/차단, 기본 정책 초기화
  - 변경 이력 감사 로그(`DuksanBI_AuditEvent`) 자동 기록 및 관리자/`GRP_IT` 전용 서버 사이드 접근 통제
- [x] **권한 관리 화면을 사용자 포털(`:3000`)과 관리자 콘솔(`:3001`) 양쪽에 통합 배치 (`src/components/admin/screens/global-access-screen.tsx`)**
  - 사용자 포털(`:3000`): `시스템 > 글로벌 포털 접근 권한 관리` (`SYS_GLOBAL_ACCESS`, 자동 메뉴·권한 부트스트랩 포함)
  - 관리자 콘솔(`:3001`): `사용자 및 권한 관리 (RBAC) > 글로벌 포털 접근 권한` (`/admin/global-access`, `ADM_GLOBAL_ACCESS`)
- [x] TypeScript 정적 타입 검증(`tsc --noEmit`) 오류 0건 통과 및 로컬 서버(`:3000`, `:3001`) 기동·글로벌 포털(`:4173`) 연동 검증 완료

### 3) 전사 범용 업무일지 구축 (`IT_0006` 선검증 후 전사 확대 구조)
- [x] 첫 화면은 엑셀 방식 그리드(`it-worklog-grid.tsx`): 맨 위 새 행에 바로 입력, 칸 단위 자동 저장, 제목 칸에서 이어쓰기, 업무난이도(1~5점 기준표 연동), 여러 건 구분·상태·난이도 바꾸기, 엑셀 붙여넣기, 기간·부서 조회
- [x] **`처리예정` 탭 (`it-worktodo-grid.tsx`, `it-worktodo-paste.tsx`)**: 엑셀 업무일지 시트 아래쪽의 처리예정(미처리) 목록과 미결 LIST를 대신함
  - 일지 없이 할 일만 등록(담당 미정 가능), 담당자별 묶음, 우선순위(긴급·중기·장기), 경과일, 후속일, 여러 건 담당·우선순위·상태 바꾸기
  - `일지 쓰기`를 누르면 그 업무로 오늘 일지에 이어 쓰고, 완료로 바꾸면 목록에서 빠짐(`최근 완료`에서 30일 안에 되돌리기)
  - 엑셀 붙여넣기: 처리예정 목록과 장기미결과제·중단기미결 시트를 열 구성으로 구별하고, 끝난 행·머리글·똑같은 행은 자동으로 뺌
  - 새 테이블·열 없음. `WorkTask`의 `actionPlan`, `priority`, `ownerUserId`, `receivedDate`, `sourceRef`를 사용 (뜻은 `28_DuksanPortal_WorkLog.sql` 머리말 참고)
- [x] 휴대폰용 `빠른 입력` 탭: 빠른 입력(`@요청자`, `#구분`, 글 끝 `1.5h`, `+ 난이도 1~5`), 이어쓰기, 날짜별 기록 수정·삭제. CSV 내보내기는 그리드·빠른 입력 공통
- [x] 업무 구분 추가: 화면 오른쪽 위 폴더 아이콘(`it-work-category-form.tsx`) 또는 관리자 콘솔의 시스템 정의 코드
- [x] **전사 모든 부서 확장 아키텍처 (`src/lib/worklog-context.ts`)**: 영림원 ERP 부서(`_TDADept`)·직위(`_THRAdmOrdEmp`) 자동 연동 및 부서별 구분 코드(`WL_DEPT_*`) 자동 부트스트랩 (현재 `IT_0006` 메뉴 권한으로 선검증 후 메뉴 권한만으로 전사 즉시 오픈 가능)
- [x] 테이블 3종: `DuksanPortal_WorkTask`, `DuksanPortal_WorkLog`, `DuksanPortal_WorkTaskRequester` (`Database_Table/28_DuksanPortal_WorkLog.sql`, `src/lib/worklog-schema.ts`)
- [x] 도메인 로직 및 단위 테스트: `src/lib/worklog-parse.ts`(`worklog-parse.test.ts`)

### 4) 65번 서버 통합 전환 준비 (2026-12-24)
- [x] **결정:** DuksanBI를 종료하고 65번 서버에서 덕산 포탈과 글로벌 포털을 함께 운영 (63번·64번 VM 분리 계획은 보류). BI는 되살릴 수 있도록 폴더, `.env`, `DuksanBI_*` 테이블을 보관
- [x] **`deploy/01_setup_windows_prod.ps1` 수정**
  - 재부팅 자동 시작 작업이 로그인한 상태에서만 실행되던 설정을, 로그인하지 않아도 실행되도록 변경 (`S4U`). 글로벌 포털도 같은 작업으로 복구
  - 3000/3001 등 전용 포트를 BI가 아직 사용 중이면 설치를 중단하고 안내
- [x] 운영 문서의 서버 주소를 65번 기준으로 변경하고, 글로벌 포털까지 중단시키는 `pm2 delete all` 안내를 수정
- [x] 서버 주소는 `src/` 코드에 들어 있지 않아 주소 변경을 위한 소스 수정은 없음
- 상세 절차: [`Duksan-Global-Portal/deploy/CUTOVER_65_SINGLE_SERVER.md`](https://github.com/duksan-info/Duksan-Global-Portal/blob/main/deploy/CUTOVER_65_SINGLE_SERVER.md). **Windows 서버에서는 아직 실행하지 않음** (구문 검사만 완료)

### 5) 인사 직무조사 · 인사평가 (`HR_0001`, 인사관리 > 직무 · 평가)
업무일지에 붙어 있던 직무조사표·인사평가를 HR 기준으로 다시 만들었습니다. 예전 화면은 사람마다 직무명을 자유롭게 적고 업무일지 구분으로 업무를 채워, 직무별로 모을 수 없었습니다.
- [x] **순서는 직무 → 부서 → 사람**: 직무 기준서(`HR_Job`, `HR_JobTask`) → 맡은 부서와 정원(`HR_JobDept`) → 담당자와 1차·2차 확인자(`HR_JobAssign`) → 연도별 조사표(`HR_JobSurvey`, `HR_JobSurveyDuty`). 분석도 같은 순서로 펼쳐 봄
- [x] **조사표**: 인사팀 양식 Ⅰ~Ⅴ장과 같은 순서. 업무비중은 발생빈도 × 소요시간으로 계산(1일 8시간, 52주, 12개월). `작성 중 → 1차 확인 → 2차 확인 → 완료`, 돌려보내기와 다시 열기. 본인 조사표는 관리자라도 스스로 확인할 수 없음
- [x] **기준서를 확정하면** 담당자 조사표의 Ⅱ·Ⅲ·Ⅴ장은 기준서 내용으로 고정. 완료할 때 내용을 조사표에 남겨 기준서가 나중에 바뀌어도 기록은 그대로
- [x] **엑셀 양식**: [양식] 시트 전체를 붙여넣으면 직무·부서·사람·조사표를 한 번에 만듦. 같은 배치로 내려받고, 고친 파일을 다시 붙여넣을 수 있음
- [x] **인사평가**: 완료된 조사표의 단위업무가 평가 항목, 업무비중이 배점. 1차·2차 확인자가 평가하고 HR이 확정. 배점·등급·반영 비율은 `평가 기준` 탭에서 HR이 확정해야 시작됨(처음 값은 초안). 업무일지는 참고로만 보여 주고 점수에 넣지 않음
- [x] **권한**: `GRP_HR`(인사 담당)만 평가 기준과 전사 평가를 봄. 관리자 콘솔 관리자는 직무·부서·조사표만 관리. 확인자는 맡은 사람만, 본인은 자기 것만(결과는 공개한 해에만)
- [x] 테이블 9종(`Database_Table/29_DuksanPortal_HR_JobSurvey.sql`, `src/lib/hr-schema.ts`), 서버 기능(`src/app/actions/hr/`), 화면(`src/components/erp/screens/hr/`), 계산과 테스트(`src/lib/job-survey.ts`, `src/lib/hr-eval.ts`)
- [x] 예전 `DuksanPortal_JobSurvey*` 테이블과 자료는 지우지 않음. `엑셀 가져오기` 화면에서 새 구조로 옮길 수 있음. `it-job-survey-panel.tsx`, `it-job-survey-spec-section.tsx`, `job-survey-actions.ts`는 빈 파일이며 지워도 됨

### 글로벌 포털 자동 로그인(SSO) 및 포탈 권한 적용 (2026-12-24)
- [x] **SSO 수신부 추가 (`src/app/api/sso/callback/route.ts`):** 글로벌 포털이 준 일회용 코드를 서버끼리 확인한 뒤, ERP 계정이고 같은 DB를 쓰고 덕산 포탈 권한이 있을 때만 **일반 사용자(`USER`) 세션**을 발급. 관리자 콘솔(:3001)은 대상이 아님
- [x] **포탈 권한 실제 적용 (`src/lib/portal-access.ts`, `user-auth.ts`):** `글로벌 포털 접근 권한 관리`에서 덕산 포탈을 끈 사용자는 `:3000` 직접 로그인도 거부 (이전에는 글로벌 포털 버튼만 잠겼음). `admin`은 항상 허용. 이미 로그인한 세션은 만료(최대 8시간)까지 유지
- [x] **관리자 역할 검사 강화 (`src/proxy.ts`, `src/lib/auth.ts`):** `USER가 아니면 관리자`에서 `ADMIN / OPERATOR / VIEWER만 관리자`로 변경
- [x] 설정은 `Duksan-Global-Portal`에서 `npm run sso:link` 실행 (이 프로젝트 `.env`에 `SSO_EXCHANGE_SECRET`, `GLOBAL_PORTAL_INTERNAL_URL` 추가). 설정하지 않으면 기존처럼 직접 로그인
- 검증 범위: 변경 파일 타입 검사(실제 Prisma 타입), 모의 DB를 사용한 Next.js 16.4.6 빌드와 브라우저 시험. **전체 프로젝트 `typecheck`와 실제 DB 확인은 남음**

---

## 2. 앞으로 해야 될 작업 (To-Do)

### [진행 중] 직무조사 · 인사평가 (`HR_0001`)
- [ ] 관리자 콘솔의 프로그램 또는 메뉴 화면을 한 번 열어 메뉴를 만들고, `GRP_HR`에 인사 담당자 등록
- [ ] `DUKSANTEST1`에서 가져오기 → 확인자 지정 → 작성·제출·확인 → 분석 → 평가까지 실제 확인 (개발은 SQL Server 연결 없이 진행됨)
- [ ] 인사팀이 정할 것: 직무분류체계표의 단위직무 목록, 평가 배점·등급·반영 비율, 매일 하는 업무의 연간 일수(지금 260일)
- [ ] 전사에 열 때 권한 그룹에 메뉴 권한 부여 (지금은 `GRP_HR`, `GRP_IT`)

### [진행 중] IT팀 업무일지 (`IT_0006`)
- [ ] `DUKSANTEST1`에서 저장·수정·삭제·붙여넣기 실제 확인 (개발은 DB 연결 없이 진행됨)
- [ ] `DUKSANTEST1`에서 처리예정 등록·수정·삭제·일지 쓰기 실제 확인
- [ ] 2단계: 지난 일지 엑셀 이관 스크립트. (처리예정·미결 목록은 처리예정 탭에 붙여넣기로 옮김) `db:promote-live`는 일지 데이터를 옮기지 않으므로 이관 스크립트를 운영 DB에서 따로 실행
- [ ] 3단계: 주간보고 취합, 작업시간 집계

### [우선순위 높음] 타 작업자 협의 및 LIVE DB · `prod-runtime` 최초 발행
- [x] **DB 테이블·뷰·저장 프로시저 접두사 `DuksanBI_*` ➔ `DuksanPortal_*` 전면 전환 완료 (2026-12-15)**
  - SQL 파일(`Database_Table/`, `Database_SP/`), Prisma 스키마(`prisma/`), 서버 액션(`src/`), 이관 스크립트(`scripts/`) 일괄 전환
  - `DUKSANTEST1`(개발) 및 `DUKSAN`(운영) 양쪽 DB에 `DuksanPortal_*` 테이블 26종·뷰 3종·SP 7종 신규 생성 및 기존 `DuksanBI_*` 데이터 전량 복제 완료 (기존 `DuksanBI_*` 객체 무중단 보존)
  - `Duksan-Global-Portal`의 `DuksanBI_GlobalServiceAccess` / `DuksanBI_USER` 참조도 `DuksanPortal_*`로 전환 완료 (2026-12-24, 실제 DB 연결 확인은 남음)
  - ⚠️ 2026-12-15 복사 이후 BI에서 입력·수정한 데이터는 `DuksanPortal_*`에 없을 수 있음. BI 종료 전에 `check_bi_portal_diff.sql`로 확인 필요
- [ ] **`DUKSAN-Portal` 전용 무소스 런타임 브랜치(`origin/prod-runtime`) 최초 발행**
  - `DUKSANTEST1`에서 `SYS_GLOBAL_ACCESS` 권한 관리 화면 및 전체 주요 메뉴 최종 테스트 완료 후 정식 릴리즈 수행
  - `DUKSANTEST1` ➔ `LIVE(DUKSAN)` 안전 이관(`promote-to-livedb.mjs`)으로 운영 DB에 `dbo.DuksanPortal_GlobalServiceAccess` 테이블 및 `SYS_GLOBAL_ACCESS` 메뉴/프로그램 반영
- [ ] **운영 LIVE DB(`DUKSAN`) 사용자별 글로벌 포털 접근 권한 초기 부여**
  - 관리자 콘솔 또는 사용자 포털에서 부서/임직원별 `덕산 포탈`, `Duksan WMS` 접근 권한 일괄 설정 (`DUKSAN BI` 권한 값은 재가동에 대비해 유지)

### [우선순위 높음] 65번 서버(`192.168.200.65`) 전환 — [전환 절차서](https://github.com/duksan-info/Duksan-Global-Portal/blob/main/deploy/CUTOVER_65_SINGLE_SERVER.md) 순서대로 진행
- [ ] 수정된 설치 스크립트가 서버에 전달되도록 `prod-runtime` 재발행 (`release:ui`, DB 변경이 있으면 `release:live`)
- [ ] 운영 DB에서 BI와 포탈 데이터 차이 확인 및 처리
- [ ] BI 종료 (PM2 목록 백업, 자동 시작 작업 사용 안 함, 파일과 테이블은 보관)
- [ ] `C:\DUKSAN-Portal` 설치 및 운영 전용 `.env` 작성 (`AUTH_SECRET`은 글로벌 포털과 다른 값)
- [ ] 글로벌 포털 설치 후 `02_deploy_prod_update.ps1`을 한 번 더 실행해 SSO 설정 반영
- [ ] 글로벌 포털 설치 후 재부팅 시험 (로그인하지 않은 상태에서 두 포탈 접속 확인)
- [ ] **방화벽:** `:3001`(관리자 콘솔)은 IT팀 대역만 허용
- [ ] `05_rollback_slot.ps1` 롤백 리허설

### [우선순위 낮음 / 후속 정리] 개발 편의성 및 독립 BI 분리 대응
- [ ] **개발 PC 빌드 스크립트 호환성 보강 (`package.json`, `deploy/03_release_to_live.ps1`, `deploy/04_release_ui_only.ps1`)**
  - 현재 개발 PC(`pnpm` + Node v24 환경)에서 `npm.cmd` 부재 및 Turbopack PostCSS 워커 오류를 우회해 1줄 릴리즈가 가능하도록 `node` 직접 호출 / `--webpack` 폴백 옵션 반영 검토
- [ ] **DuksanBI를 되살리게 될 경우:** 전환 절차서 9장에 따라 새 주소로 실행하고, 덕산 포탈과 중복되는 분석 메뉴를 숨길지(`isVisible = false`) 결정
- [ ] 65번 서버 전환이 안정화되면 원본 `DuksanBI` 인수인계 문서 마감
