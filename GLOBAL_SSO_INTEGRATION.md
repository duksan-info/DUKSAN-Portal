# DuksanGlobal ↔ DUKSAN Portal RS256 SSO 연동 명세 및 결과 정리

> **최종 갱신일:** `2026-12-29`  
> **연동 시스템:** `DuksanGlobal` (통합 인증 관문 · IdP) ↔ `DUKSAN Portal` (통합 업무 포탈 · SP)  
> **인증 프로토콜:** `RS256` (`RSA-SHA256`, 2048-bit) 비대칭키 서명 일회용 JWT 티켓 (`TTL 60초` · `jti` 1회 소비)

---

## 1. 연동 개요 및 핵심 달성 결과

글로벌 통합 접속 관문인 **`DuksanGlobal`** 에서 1회 인증(본사 영림원 ERP 계정 · 해외 현지 직원 · 해외 바이어 계정, 표준 Google OAuth 2.0 PKCE, 오프라인 TOTP 2차 인증 포함)을 마친 사용자가 **`DUKSAN Portal`** 로 진입할 때, **재로그인 없이 역할별 포털 세션을 자동 발급하여 대시보드로 즉시 연결**하는 무로그인 SSO 체계를 구축했습니다.

### 핵심 보안·아키텍처 원칙
1. **비대칭키(`RS256`) 기반 무위조 검증:** 개인키(Private Key)는 `DuksanGlobal`만 보유하고 `DUKSAN Portal`은 공개키(Public Key)만 보유하여 하위 서비스에서의 토큰 위조가 원천 불가능합니다.
2. **일회용 단기 티켓(`TTL 60초` + `jti` 즉시 소비):** URL 쿼리(`?sso_ticket=...`)로 전달된 티켓은 Next.js 16 엣지 프록시([src/proxy.ts](./src/proxy.ts))가 최우선으로 가로채 `/api/auth/sso`로 위임함으로써 브라우저 주소창 노출을 즉시 제거하고, 최초 검증 직후 `jti`를 소비 캐시에 등록해 재사용(Replay Attack)을 차단합니다.
3. **단일 권한 원천(SSOT) 이중 검증:** 티켓 발급 시점(`DuksanGlobal`)과 세션 생성 시점(`DUKSAN Portal`) 양쪽에서 `dbo.DuksanPortal_GlobalServiceAccess` 테이블의 `canAccessPortal` 허용 여부를 실시간 검증합니다.
4. **포트별 역할 격리 및 쿠키 충돌 방지:** `:3000`(사용자 포털)과 `:3001`(관리자 콘솔) 진입 경로에 따라 권한 검증과 세션 쿠키(`duksan_portal_user_session` / `duksan_portal_admin_session`)를 엄격히 분리하며, `DuksanGlobal`(`duksan_global_session`) 및 기존 `DuksanBI`(`duksanbi_*_session`)와 쿠키가 충돌하지 않습니다.

---

## 2. 전체 시스템 아키텍처 및 End-to-End 인증 시퀀스

### 2.1 구간별 역할 분담

```mermaid
flowchart LR
    subgraph GlobalZone["1. 통합 인증 관문 (DuksanGlobal)"]
        GLogin["통합 로그인 (ERP · 해외직원 · 바이어)"]
        GOAuth["표준 Google OAuth 2.0 (PKCE) + TOTP MFA"]
        GIssue["RS256 티켓 발급기 (POST /api/sso/ticket)"]
        GJwks["공개키 배포 (GET /.well-known/jwks.json)"]
        GLogin --> GIssue
        GOAuth --> GIssue
    end

    subgraph PortalZone["2. 업무 포탈 (DUKSAN Portal :3000 / :3001)"]
        PProxy["Next.js 16 Proxy (src/proxy.ts)"]
        PVerify["RS256 검증 · jti 1회 소비 (src/lib/global-sso.ts)"]
        PRoute["SSO 수신 라우트 (src/app/api/auth/sso/route.ts)"]
        PCookie["포트별 격리 세션 발급 (src/lib/auth.ts)"]
        PProxy -->|"302 위임"| PRoute
        PRoute --> PVerify
        PVerify --> PCookie
    end

    subgraph DbZone["3. 사내 MSSQL (DUKSAN / DUKSANTEST1)"]
        AccessTbl[("DuksanPortal_GlobalServiceAccess")]
        ErpUser[("ERP _TCAUser · PermissionGroup")]
        AuditTbl[("DuksanPortal_AuditEvent")]
    end

    GIssue -->|"?sso_ticket=JWT&lang=ko"| PProxy
    GJwks -.->|"공개키 조회 (10분 캐시)"| PVerify
    GIssue -->|"발급 전 권한 확인"| AccessTbl
    PRoute -->|"진입 시 실시간 재검증"| AccessTbl
    PRoute -->|"실명 · 관리자 그룹 매핑"| ErpUser
    PCookie -->|"SSO 로그인 감사 기록"| AuditTbl
```

### 2.2 브라우저 ↔ Global ↔ Portal 상세 인증 흐름

```mermaid
sequenceDiagram
    autonumber
    actor U as 사용자 브라우저
    participant G as DuksanGlobal (IdP)
    participant P as DUKSAN Portal (proxy.ts / /api/auth/sso)
    participant DB as MSSQL (DUKSAN / DUKSANTEST1)

    U->>G: 통합 로그인 완료 (ERP / 글로벌계정 / Google PKCE + TOTP MFA)
    G-->>U: duksan_global_session (HttpOnly) 발급
    U->>G: "덕산 포탈" 카드 클릭 (POST /api/sso/ticket)
    G->>DB: DuksanPortal_GlobalServiceAccess 실시간 권한 확인
    G-->>U: RS256 서명 티켓 (TTL 60s, aud="portal", jti) + launchUrl 반환
    U->>P: GET http://<PORTAL_HOST>/?sso_ticket=<JWT>&lang=ko
    P-->>U: src/proxy.ts 0순위 감지 ➔ 302 Redirect (/api/auth/sso?sso_ticket=...)
    U->>P: GET /api/auth/sso
    P->>P: RS256 공개키 서명 · exp · aud 검증 및 jti 즉시 소비 처리
    P->>DB: canAccessPortal 재검증 + _TCAUser 실명 조회 (+ :3001은 관리자 그룹 검증)
    P->>DB: DuksanPortal_AuditEvent ("글로벌 포털 SSO 로그인") 기록
    P-->>U: duksan_portal_user_session(:3000) 또는 admin_session(:3001) 발급 + 대시보드 302 이동
```

---

## 3. RS256 SSO 티켓 명세 및 검증 파이프라인

### 3.1 JWT 헤더 및 페이로드 클레임 구조 (`GlobalSsoClaims`)

| 필드 | 예시 값 / 타입 | 검증 및 활용 규칙 |
| :--- | :--- | :--- |
| `alg` / `kid` | `"RS256"` / `"duksan-rs256-a6cc6ee5"` | `alg === "RS256"` 강제(`UNSUPPORTED_ALG` 차단) 및 서명 공개키 매칭 |
| `iss` / `aud` | `"https://global.duksan.kr"` / `"portal"` | `aud === "portal"` 필수 검증 (타 서비스 `bi`·`wms` 용 티켓 교차 사용 차단) |
| `sub` | `"admin"` 또는 ERP `UserId` | 포털 세션 사용자 ID (`EMPTY_SUBJECT` 검증) |
| `jti` | UUID v4 | 티켓 고유 식별자 — 검증 통과 즉시 `consumedJtiCache`에 등록해 **1회 사용 후 폐기** |
| `iat` / `exp` | 발급 시각 / `iat + 60` (`60초`) | 만료 시각(`+30초` 클록 스큐 허용) 및 미래 발급 시각(`-60초` 허용) 검증 |
| `name` / `email` | 사용자 표시명 / 이메일 | `accountType === "ERP"`인 경우 `_TCAUser.userName`을 우선 반영하고 없을 시 클레임 값 사용 |
| `accountType` | `"ERP"` \| `"GLOBAL_STAFF"` \| `"PARTNER"` | 계정 계층 구분 (감사 로그에 계정 유형 함께 기록) |
| `dbName` | `"DUKSANTEST1"` \| `"DUKSAN"` \| `null` | `resolvePortalDatabaseKeyForSso()`를 통해 포털 `DB_OPTIONS`의 대상 DB 키로 자동 바인딩 |
| `services` | `{ portal: true, bi: ..., wms: ... }` | `services.portal === false`이면 DB 조회 없이 즉시 거부 (`FORBIDDEN_SERVICE`) |

### 3.2 공개키 3단계 폴백 해석 ([src/lib/global-sso.ts](./src/lib/global-sso.ts))

포털은 네트워크 단절 상황과 무중단 키 교체를 모두 지원하기 위해 아래 순서로 후보 공개키를 해석합니다.

1. **`GLOBAL_SSO_PUBLIC_KEY` 환경변수 (최우선):** 운영 환경에서 키페어를 교체할 때 소스 재빌드 없이 `.env`에 PEM 공개키를 지정하면 즉시 최우선 적용됩니다.
2. **`GLOBAL_SSO_JWKS_URL` 엔드포인트 조회 (선택):** `https://global.duksan.kr/.well-known/jwks.json` 등을 지정하면 `kid` 기반으로 공개키를 조회해 **10분간 인메모리 캐싱**합니다 (`3.5초` 타임아웃 적용).
3. **내장 기본 공개키 폴백 (`DEFAULT_GLOBAL_SSO_PUBLIC_KEY_PEM`):** 별도 환경변수가 없거나 클라우드 JWKS 통신이 일시 단절되어도 내장 기본 공개키(`kid: duksan-rs256-a6cc6ee5`)로 중단 없이 서명을 검증합니다.

### 3.3 다중 DB 컨텍스트 자동 매핑 (`resolvePortalDatabaseKeyForSso`)
- 개발 서버처럼 `DUKSANTEST1`(`default`)과 `DUKSAN`(`db2`)이 함께 구성된 환경에서는 티켓의 `claims.dbName`과 일치하는 DB 옵션 키를 자동으로 찾아 세션을 바인딩합니다.
- 운영 서버처럼 단일 LIVE DB(`default: DUKSAN`)만 구성된 환경에서는 안전하게 기본 DB(`default`)로 매핑됩니다.

---

## 4. 포트별 세션 격리 · 권한 검증 · 예외 처리

### 4.1 사용자 포털(`:3000`) vs 관리자 콘솔(`:3001`) 처리 비교

| 구분 | 사용자 포털 (`:3000` / `:3002`) | 관리자 콘솔 (`:3001` / `:3003` · `ADMIN_PORTAL=true`) |
| :--- | :--- | :--- |
| **포털 접근 권한 검증** | `DuksanPortal_GlobalServiceAccess.canAccessPortal = 1` | `DuksanPortal_GlobalServiceAccess.canAccessPortal = 1` |
| **관리자 역할 추가 검증** | 해당 없음 (`role: "USER"`) | `admin` 슈퍼계정 또는 관리자 권한 그룹(`GRP_SYSTEM`, `GRP_ADMIN`, `ADMIN`, `GRP_ADMIN_*` 등) 소속 필수 (`role: "ADMIN"`) |
| **발급 세션 쿠키** | `duksan_portal_user_session` + `duksan_portal_session` | `duksan_portal_admin_session` + `duksan_portal_session` |
| **쿠키 보안 속성** | `HttpOnly`, `SameSite=Lax`, `Secure`(HTTPS 자동 감지), `8시간` | `HttpOnly`, `SameSite=Lax`, `Secure`(HTTPS 자동 감지), `8시간` |
| **성공 시 이동 경로** | `/user-dashboard` (`302`, `Cache-Control: no-store`) | `/admin` (`302`, `Cache-Control: no-store`) |
| **감사 로그 (`AuditEvent`)** | `"글로벌 포털 SSO 로그인"` | `"글로벌 포털 SSO 관리자 로그인"` |

### 4.2 SSO 실패 코드별 사용자·관리자 로그인 화면 안내 UX

SSO 검증 실패 시 사용자 로그인([src/app/(auth)/user-login/page.tsx](./src/app/(auth)/user-login/page.tsx)) 및 관리자 로그인([src/app/(auth)/login/page.tsx](./src/app/(auth)/login/page.tsx))으로 안전하게 폴백하며 원인별 안내 문구를 표시합니다.

| 쿼리 에러 파라미터 (`?error=...`) | 발생 사유 | 화면 표시 메시지 |
| :--- | :--- | :--- |
| `sso_TOKEN_EXPIRED`, `sso_TICKET_ALREADY_USED` | 60초 유효시간 경과 또는 이미 소비된 티켓 재호출(뒤로가기/새로고침 등) | *"글로벌 포털 SSO 티켓이 만료되었거나 이미 사용되었습니다. 글로벌 포털에서 다시 접속해 주세요."* |
| `sso_forbidden`, `sso_FORBIDDEN_SERVICE` | `DuksanPortal_GlobalServiceAccess`에서 덕산 포탈 접근이 차단된 계정 | *"해당 계정은 덕산 포탈 접속 권한이 제한되어 있습니다."* |
| `unauthorized` (`:3001` 전용) | 포탈 접근 권한은 있으나 관리자 그룹에 속하지 않은 계정이 `:3001`로 진입 | *"관리자 권한이 있는 활성 계정만 접근할 수 있습니다."* |
| 기타 `sso_*` (`sso_missing`, `sso_INVALID_SIGNATURE` 등) | 티켓 누락, 서명 불일치, `aud` 불일치, 서버 예외 등 | *"글로벌 포털 SSO 인증 검증에 실패했습니다. 글로벌 포털에서 다시 시도해 주세요."* |

---

## 5. 관련 구현 파일 목록

### 5.1 `DUKSAN Portal` 저장소 (`DUKSAN-Portal`)
- **[src/proxy.ts](./src/proxy.ts):** 모든 페이지 진입 요청에서 `?sso_ticket` 쿼리 파라미터를 0순위로 감지해 `x-forwarded-proto` / `x-forwarded-host`를 보존한 채 `/api/auth/sso`로 `302` 위임
- **[src/lib/global-sso.ts](./src/lib/global-sso.ts):** RS256 공개키 3단계 해석, JWT 서명·만료·`aud` 검증, `consumedJtiCache` 1회 소비 처리, `resolvePortalDatabaseKeyForSso()` DB 키 매핑
- **[src/app/api/auth/sso/route.ts](./src/app/api/auth/sso/route.ts):** 티켓 검증 호출, `DuksanPortal_GlobalServiceAccess` 실시간 재검증, `_TCAUser` 실명 조회, `:3000`/`:3001` 역할별 세션 쿠키 설정 및 `DuksanPortal_AuditEvent` 감사 로그 기록
- **[src/lib/auth.ts](./src/lib/auth.ts):** Route Handler(`NextResponse`) 쿠키 설정용 `buildSessionCookieDescriptor()` 제공
- **[src/app/(auth)/user-login/page.tsx](./src/app/(auth)/user-login/page.tsx) & [src/app/(auth)/login/page.tsx](./src/app/(auth)/login/page.tsx):** 사용자·관리자 로그인 화면 `sso_*` 실패 사유별 안내 메시지 렌더링
- **[src/app/actions/global-access.ts](./src/app/actions/global-access.ts) & [Database_Table/26_DuksanPortal_GlobalServiceAccess.sql](./Database_Table/26_DuksanPortal_GlobalServiceAccess.sql):** 계정별 글로벌 서비스(`덕산 포탈` · `DUKSAN BI` · `Duksan WMS` · `AI`) 접근 권한 관리 액션 및 스키마

### 5.2 `DuksanGlobal` 저장소 (`Duksan-Global-Portal`)
- **`scripts/serve.mjs`:** 통합 로그인(ERP / 해외직원 / 바이어), 표준 Google OAuth 2.0(PKCE) 로그인·콜백, TOTP MFA, `GET /.well-known/jwks.json`, `POST /api/sso/ticket`, 관리자 계정·이메일 연동 콘솔 및 `DuksanPortal_GlobalServiceAccess` 우선 조회
- **`scripts/lib/sso-jwt.mjs`:** RSA-2048 키페어 생성·로드, `issueSsoTicket()`(60초 일회용 RS256 티켓 발급), `verifyAndConsumeSsoTicket()`
- **`scripts/onprem-erp-connector.mjs`:** 사내 방화벽 내부용 HMAC-SHA256 타임스탬프 서명 기반 ERP 계정 검증 및 `DuksanPortal_*` 권한 조회 커넥터

---

## 6. 환경 변수 및 운영 전환 가이드

### 6.1 선택 환경 변수 (`DUKSAN Portal` `.env`)
기본 RS256 공개키(`kid: duksan-rs256-a6cc6ee5`)가 코드에 내장되어 있어 별도 설정 없이 즉시 동작하며, **향후 `DuksanGlobal`의 서명 키페어를 교체할 때만** 아래 환경 변수 중 하나를 설정합니다.

```env
# (선택) DuksanGlobal JWKS 공개키 엔드포인트 지정 (10분 캐시 자동 갱신)
# GLOBAL_SSO_JWKS_URL="https://global.duksan.kr/.well-known/jwks.json"

# (선택) 교체된 RS256 공개키 PEM 직접 지정 (줄바꿈은 \n 으로 표기)
# GLOBAL_SSO_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----"
```

### 6.2 운영 전환 체크리스트
1. **`DuksanGlobal` 측 `PORTAL_URL` 확인:** 운영 전환 시 `DuksanGlobal`의 `.env` 내 `PORTAL_URL`이 실제 운영 포털 주소(예: `http://192.168.200.65:3000/` 또는 외부 리버스 프록시 도메인)를 가리키는지 확인합니다.
2. **운영 DB(`DUKSAN`) 권한 테이블 초기 점검:** `DUKSAN Portal`의 `글로벌 포털 접근 권한 관리`(`SYS_GLOBAL_ACCESS` / `/admin/global-access`) 화면에서 임직원별 서비스 허용 여부를 확인합니다.
3. **수평 확장 시 참고사항:** 현재 PM2 Blue-Green 단일 활성 슬롯(`Slot A` 또는 `Slot B`) 구조에서는 프로세스 인메모리 `consumedJtiCache`만으로 1회 소비 차단이 완결됩니다. 향후 다중 워커(Cluster) 동시 활성 구조로 확장할 경우에만 DB 또는 공유 캐시 기반 `jti` 테이블로 확장합니다.
