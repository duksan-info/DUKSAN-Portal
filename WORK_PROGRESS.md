# DUKSAN Portal 작업 진행 내역 및 향후 할 일 (`WORK_PROGRESS.md`)

> **최종 갱신일:** `2026-12-23`  
> **프로젝트 경로:** `D:\Rev_work\07_Project\DUKSAN-Portal`  
> **Git 원격 저장소:** https://github.com/duksan-info/DUKSAN-Portal (`main`)  
> **운영 목표 서버:** `192.168.200.64` (`:3000` 사용자 포털 / `:3001` 관리자 콘솔, Hyper-V `PORTAL VM`)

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

### 3) 전사 범용 업무일지 · 직무조사표(인사평가 연계) 통합 구축 (`IT_0006` 선검증 후 전사 확대 구조)
- [x] 첫 화면은 엑셀 방식 그리드(`it-worklog-grid.tsx`): 맨 위 새 행에 바로 입력, 칸 단위 자동 저장, 제목 칸에서 이어쓰기, 업무난이도(1~5점 기준표 연동), 여러 건 구분·상태·난이도 바꾸기, 엑셀 붙여넣기, 기간·부서 조회
- [x] 휴대폰용 `빠른 입력` 탭: 빠른 입력(`@요청자`, `#구분`, 글 끝 `1.5h`, `+ 난이도 1~5`), 이어쓰기, 날짜별 기록 수정·삭제. CSV 내보내기는 그리드·빠른 입력 공통
- [x] **인사팀 직무조사표(직무기술서+직무명세서) Ⅰ~Ⅴ장 및 인사평가 실적 연계 탭 (`it-job-survey-panel.tsx`, `it-job-survey-spec-section.tsx`)**:
  - 인사팀 작성지침(10대 유의사항, 희망·추측·모호 표현 실시간 점검 안내, 난이도 1~5단계·숙련도 1~5단계 공식 루브릭) 내장
  - 직무량(발생빈도: 일/주/월/분기/반기/년 × 1회 소요시간: M분/H시간/D일·8시간) ➔ **연간 표준공수(H) 및 업무비중(합계 100.0%) 자동 환산**
  - **실제 업무일지(WorkLog) 기반 초안 자동 채우기 & 계획 대비 실적 비교**: 단위업무·세부업무별 계획 비중 vs 실제 일지 투입 비중(%p 편차), 일치도(%), 가중 직무난이도(계획/실적), 고난도(4~5점) 업무 비중, 미반영 실제 수행업무 원클릭 편입 및 근거 업무 제목 열람
  - 인사팀 원본 양식(Ⅰ~Ⅴ장 + 인사평가 실적 비교표) 엑셀(`.xls`) 다운로드 및 부서원 열람 전용 검토 모드 지원
- [x] **전사 모든 부서 확장 아키텍처 (`src/lib/worklog-context.ts`)**: 영림원 ERP 부서(`_TDADept`)·직위(`_THRAdmOrdEmp`) 자동 연동 및 부서별 구분 코드(`WL_DEPT_*`) 자동 부트스트랩 (현재 `IT_0006` 메뉴 권한으로 선검증 후 메뉴 권한만으로 전사 즉시 오픈 가능)
- [x] 테이블 5종: `DuksanPortal_WorkTask`, `DuksanPortal_WorkLog`, `DuksanPortal_WorkTaskRequester`, `DuksanPortal_JobSurvey`, `DuksanPortal_JobSurveyDuty` (`Database_Table/28_DuksanPortal_WorkLog.sql`, `src/lib/worklog-schema.ts`)
- [x] 도메인 로직 및 단위 테스트: `src/lib/worklog-parse.ts`(`worklog-parse.test.ts`), `src/lib/job-survey.ts`(`job-survey.test.ts`)

---

## 2. 앞으로 해야 될 작업 (To-Do)

### [진행 중] IT팀 업무일지 (`IT_0006`)
- [ ] `DUKSANTEST1`에서 저장·수정·삭제·붙여넣기 실제 확인 (개발은 DB 연결 없이 진행됨)
- [ ] 2단계: 엑셀 이관 스크립트, 업무·미결 탭. (전체 조회는 그리드의 기간·팀 보기로 대신함) `db:promote-live`는 일지 데이터를 옮기지 않으므로 이관 스크립트를 운영 DB에서 따로 실행
- [ ] 3단계: 주간보고 취합, 작업시간 집계

### [우선순위 높음] 타 작업자 협의 및 LIVE DB · `prod-runtime` 최초 발행
- [x] **DB 테이블·뷰·저장 프로시저 접두사 `DuksanBI_*` ➔ `DuksanPortal_*` 전면 전환 완료 (2026-12-15)**
  - SQL 파일(`Database_Table/`, `Database_SP/`), Prisma 스키마(`prisma/`), 서버 액션(`src/`), 이관 스크립트(`scripts/`) 일괄 전환
  - `DUKSANTEST1`(개발) 및 `DUKSAN`(운영) 양쪽 DB에 `DuksanPortal_*` 테이블 26종·뷰 3종·SP 7종 신규 생성 및 기존 `DuksanBI_*` 데이터 전량 복제 완료 (기존 `DuksanBI_*` 객체 무중단 보존)
  - ⚠️ 후속: `Duksan-Global-Portal` 프로젝트의 `DuksanBI_GlobalServiceAccess` / `DuksanBI_USER` 참조도 `DuksanPortal_*`로 맞춰 전환 필요
- [ ] **`DUKSAN-Portal` 전용 무소스 런타임 브랜치(`origin/prod-runtime`) 최초 발행**
  - `DUKSANTEST1`에서 `SYS_GLOBAL_ACCESS` 권한 관리 화면 및 전체 주요 메뉴 최종 테스트 완료 후 정식 릴리즈 수행
  - `DUKSANTEST1` ➔ `LIVE(DUKSAN)` 안전 이관(`promote-to-livedb.mjs`)으로 운영 DB에 `dbo.DuksanPortal_GlobalServiceAccess` 테이블 및 `SYS_GLOBAL_ACCESS` 메뉴/프로그램 반영
- [ ] **운영 LIVE DB(`DUKSAN`) 사용자별 글로벌 포털 접근 권한 초기 부여**
  - 관리자 콘솔 또는 사용자 포털에서 부서/임직원별 `덕산 포탈`, `DUKSAN BI`, `Duksan WMS` 접근 권한 일괄 설정

### [우선순위 중간] Hyper-V `PORTAL VM` (`192.168.200.64`) 최초 구축 및 보안 분리
- [ ] Hyper-V `PORTAL VM`(`192.168.200.64`) 생성 및 Node.js LTS, Git 설치
- [ ] `C:\DUKSAN-Portal` 경로에 `origin/prod-runtime` 단일 커밋 복제 (`--branch prod-runtime --single-branch --depth 1`)
- [ ] 운영 전용 `.env` 작성 (`DUKSAN` LIVE DB 단독 연결, `DUKSAN-Portal` 전용 64자 `AUTH_SECRET` 발급)
- [ ] `deploy/01_setup_windows_prod.ps1` 실행 (PM2 + 무중단 게이트웨이 `duksan-portal-gateway` + Slot A 기동 + 방화벽 + 재부팅 자동 복구)
- [ ] **방화벽 관리망 분리:** `:3000`(사용자 포털)은 사내 사용자망·승인 VPN 허용, `:3001`(관리자 콘솔)은 **관리망 VLAN(IT팀 대역)만 허용**하도록 방화벽 정책 강화
- [ ] `Duksan-Global-Portal`의 `PORTAL_URL`을 `http://127.0.0.1:3000` ➔ `http://192.168.200.64:3000`으로 전환 후 실접속 및 `05_rollback_slot.ps1` 1초 롤백 리허설 검증

### [우선순위 낮음 / 후속 정리] 개발 편의성 및 독립 BI 분리 대응
- [ ] **개발 PC 빌드 스크립트 호환성 보강 (`package.json`, `deploy/03_release_to_live.ps1`, `deploy/04_release_ui_only.ps1`)**
  - 현재 개발 PC(`pnpm` + Node v24 환경)에서 `npm.cmd` 부재 및 Turbopack PostCSS 워커 오류를 우회해 1줄 릴리즈가 가능하도록 `node` 직접 호출 / `--webpack` 폴백 옵션 반영 검토
- [ ] **독립 `DUKSAN BI`(`192.168.200.65`) 범위 확정 시 메뉴 정리**
  - 타 작업자가 독립 `DUKSAN BI`의 분석·경영 리포트 범위를 확정하고 안정화한 이후, `DUKSAN-Portal` 내 중복 분석 메뉴를 숨김 처리(`isVisible = false`)할지 여부 결정
- [ ] 기존 운영서버(`192.168.200.65`) 및 원본 `DuksanBI`와의 전환 완료 후 인수인계 문서 마감
