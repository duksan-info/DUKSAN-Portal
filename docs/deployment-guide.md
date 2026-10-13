# 덕산약품 DuksanBI 엔터프라이즈 운영 배포 가이드 (Production Deployment Guide)

본 문서는 **덕산약품 DuksanBI(Business Intelligence) 플랫폼**을 운영 환경(Linux/Windows Server 또는 컨테이너 환경)에 안정적으로 배포하고 관리하기 위한 공식 가이드입니다.

---

## 1. 시스템 아키텍처 개요 (Architecture Overview)

DuksanBI는 고도의 보안성과 안정성을 위해 **듀얼 포트 물리적 격리 아키텍처(Dual-Port Isolation Architecture)**를 채택하고 있습니다.

```
                              [ 외부 클라이언트 / 사내 사용자 ]
                                            │
                                    ┌───────┴───────┐
                                    ▼               ▼
                             [ bi.duksan.com ] [ admin-bi.duksan.com ]
                             (사내/사외 포털)    (관리자/보안 전용망)
                                    │               │
                                    ▼               ▼
                        ┌───────────────────────────────────────┐
                        │         Nginx Reverse Proxy           │
                        └───────────────────┬───────────────────┘
                                            │
                     ┌──────────────────────┴──────────────────────┐
                     ▼                                             ▼
       ┌───────────────────────────┐                 ┌───────────────────────────┐
       │   사용자 포털 (User Portal) │                 │  시스템 포털 (Admin Portal) │
       │     Port: 3000 (.next)    │                 │  Port: 3001 (.next-admin) │
       │ - 경영/재무/원가 보고서   │                 │ - 계정/권한 그룹/메뉴 관리│
       │ - 사용자 ERP 작업 화면    │                 │ - 실시간 시스템 감사 로깅 │
       └─────────────┬─────────────┘                 └─────────────┬─────────────┘
                     │                                             │
                     └──────────────────────┬──────────────────────┘
                                            ▼
                             ┌─────────────────────────────┐
                             │    MSSQL Enterprise DB      │
                             │  (기본 DB / 보조 DB / ERP)  │
                             └─────────────────────────────┘
```

- **사용자 포털 (Port 3000)**: `.next` 빌드 아티팩트 서빙. 관리자 전용 URL(`/admin`, `/login`) 접근 시 `/user-login`으로 자동 리다이렉트.
- **관리자 포털 (Port 3001)**: `.next-admin` 빌드 아티팩트 서빙. `ADMIN_PORTAL=true` 플래그로 빌드/실행되며, 시스템 관리자 그룹(`GRP_SYSTEM`, `GRP_ADMIN`) 소속 계정만 접근 허용.
- **세션 보안**: Web Crypto API 기반 HMAC-SHA256 전자서명 및 토큰 위변조 방지.

---

## 2. 필수 환경 변수 구성 (.env)

운영 환경 배포 전 반드시 유효하고 강력한 시크릿 키와 DB 연결 정보를 설정해야 합니다.

```env
# 1. 애플리케이션 기본 설정
NODE_ENV=production
NEXT_TELEMETRY_DISABLED=1

# 2. 세션 암호화 보안 키 (최소 32자 이상의 무작위 문자열 필수)
# 개발용 기본값("dev-secret-change-me") 사용 시 프로덕션 부팅 자동 차단
AUTH_SECRET="your-super-strong-random-secret-key-at-least-32-chars-long"

# 3. 데이터베이스 연결 문자열 (MSSQL Enterprise)
# 기본 DB (HQ 및 주 데이터베이스)
DATABASE_URL="sqlserver://db-server.duksan.local:1433;database=DuksanBI;user=sa;password=StrongPassword!;encrypt=true;trustServerCertificate=true"

# 보조 DB (다중 법인 / 지사 연동용)
DATABASE_URL_2="sqlserver://db-server-sub.duksan.local:1433;database=DuksanBI_Sub;user=sa;password=StrongPassword!;encrypt=true;trustServerCertificate=true"

# ERP 연동 전용 DB
ERP_DATABASE_URL="sqlserver://erp-server.duksan.local:1433;database=ERP_PROD;user=erp_reader;password=ErpPassword!;encrypt=true;trustServerCertificate=true"

# 4. 포트 설정
PORT=3000
```

---

## 3. 배포 방식 1: Docker Compose 컨테이너 배포 (권장)

DuksanBI는 경량화된 멀티 스테이지 Docker 이미지를 제공합니다.

### 3.1 빌드 및 컨테이너 실행
```bash
# 1. 저장소 클론 및 디렉토리 이동
git clone https://github.com/duksan-info/DuksanBI.git
cd DuksanBI

# 2. 프로덕션 환경 변수 작성
cp .env.example .env
nano .env

# 3. Docker 이미지 빌드 및 백그라운드 구동
docker compose up -d --build

# 4. 컨테이너 상태 및 로그 확인
docker compose ps
docker compose logs -f duksan-bi
```

### 3.2 헬스체크 및 포트 확인
```bash
curl -I http://localhost:3000/
curl -I http://localhost:3001/
```

---

## 4. 배포 방식 2: PM2 프로세스 매니저 무중단 배포 (Bare-Metal)

Node.js 환경에 직접 배포하는 경우 PM2를 통해 포트 3000과 3001을 독립 프로세스로 운영합니다.

### 4.1 의존성 설치 및 프로덕션 빌드
```bash
# 의존성 설치 및 Prisma Client 생성
npm ci
npx prisma generate

# 프로덕션 DB 스키마 마이그레이션 적용
npx prisma migrate deploy

# 사용자 포털(.next) 및 관리자 포털(.next-admin) 동시 빌드
npm run build
```

### 4.2 PM2 에코시스템 파일 작성 (`ecosystem.config.js`)
```javascript
module.exports = {
  apps: [
    {
      name: "duksan-user-portal",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000",
      instances: "max",
      exec_mode: "cluster",
      env: {
        NODE_ENV: "production",
        PORT: 3000,
      },
    },
    {
      name: "duksan-admin-portal",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3001",
      instances: 2,
      exec_mode: "cluster",
      env: {
        NODE_ENV: "production",
        ADMIN_PORTAL: "true",
        PORT: 3001,
      },
    },
  ],
};
```

### 4.3 PM2 서비스 실행 및 영구 등록
```bash
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

---

## 5. Nginx 리버스 프록시 및 SSL 설정

도메인별로 트래픽을 포트 3000과 3001로 분기 라우팅합니다. 특히 관리자 포털(`admin-bi.duksan.com`)은 사내 사설망(VPN 또는 특정 사내 IP 대역)에서만 접근할 수 있도록 보안 화이트리스트를 적용합니다.

```nginx
# 1. 사용자 포털 (Port 3000)
server {
    listen 80;
    server_name bi.duksan.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name bi.duksan.com;

    ssl_certificate /etc/letsencrypt/live/bi.duksan.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/bi.duksan.com/privkey.pem;

    client_max_body_size 50M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}

# 2. 관리자 포털 (Port 3001) - 사내망 보안 제한 적용
server {
    listen 443 ssl http2;
    server_name admin-bi.duksan.com;

    ssl_certificate /etc/letsencrypt/live/admin-bi.duksan.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/admin-bi.duksan.com/privkey.pem;

    # [보안 권장] 관리자 포털 사내 IP / VPN 허용 설정
    allow 192.168.0.0/16;
    allow 10.0.0.0/8;
    # allow [사외 보안 본사 공인IP];
    # deny all;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

---

## 6. 데이터베이스 관리 및 백업 절차

### 6.1 Prisma 마이그레이션 적용
신규 버전 배포 시 테이블 스키마 변경 사항을 무중단 적용합니다:
```bash
npx prisma migrate deploy
```

### 6.2 데이터 백업 권장 방안 (MSSQL)
- **일일 전체 백업 (Full Backup)**: 매일 새벽 02:00
- **트랜잭션 로그 백업 (Log Backup)**: 매 1시간 주기
- **보존 주기 (Retention)**: 최소 30일 보관 및 원격 S3/NAS 2차 복제

---

## 7. 운영 점검 체크리스트 (Verification Checklist)

| 구분 | 점검 항목 | 통과 기준 |
| :--- | :--- | :--- |
| **빌드 & 타입** | `npm run typecheck` | 오류 0건 (`exit 0`) |
| **단위 테스트** | `npm run test` | 15/15 전 테스트 통과 (회계 공식, HMAC 세션, RBAC) |
| **포트 격리** | Port 3000 /admin 접속 | `/user-login` 리다이렉트 확인 |
| **보안 인증** | `AUTH_SECRET` 강도 | 개발 기본값 사용 시 부팅 실패 여부 확인 |
| **관리자 권한** | 일반 사용자 Port 3001 로그인 | 관리자 그룹(`GRP_SYSTEM`/`GRP_ADMIN`) 미소속 시 차단 |
| **다이얼로그** | 화면 초기화, 삭제 버튼 | 네이티브 `confirm`/`alert` 대신 디자인 시스템 모달 출력 |
| **모듈화** | ERP 환경설정 모달 | 350라인 이내 서브 탭 컴포넌트 정상 로드 및 저장 |
