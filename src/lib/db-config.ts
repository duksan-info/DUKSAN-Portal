export type DatabaseOption = {
  key: string;
  label: string;
};

/**
 * SQL Server 연결 문자열에서 데이터베이스명을 추출합니다.
 * 예: "sqlserver://...;database=DUKSAN;..." -> "DUKSAN"
 */
export function normalizeDatabaseKey(databaseKey: string = "default"): string {
  const raw = (databaseKey || "default").toLowerCase().trim();
  if (!raw || raw === "default" || raw === "primary") {
    return "default";
  }

  if (raw === "secondary") {
    return process.env.DATABASE_URL_2 || process.env.DATABASE_2_URL ? "db2" : "default";
  }

  if (raw === "erpdb") {
    return process.env.ERP_DATABASE_URL ? "erpdb" : "default";
  }

  const dbNumMatch = raw.match(/^db([2-9]|10)$/);
  if (dbNumMatch) {
    const num = dbNumMatch[1];
    const hasEnv = Boolean(
      process.env[`DATABASE_URL_${num}`] ||
      process.env[`DATABASE_${num}_URL`] ||
      process.env[`DATABASE_URL_DB${num}`]
    );
    return hasEnv ? raw : "default";
  }

  if (/^[a-z0-9_]{1,20}$/.test(raw)) {
    const upper = raw.toUpperCase();
    if (process.env[`DATABASE_URL_${upper}`] || process.env[`${upper}_DATABASE_URL`]) {
      return raw;
    }
  }

  return "default";
}

export function extractDatabaseNameFromUrl(url?: string): string | null {
  if (!url) return null;
  const match = url.match(/(?:database|initial\s*catalog)=([^;]+)/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return null;
}

/**
 * .env 환경변수 설정을 기반으로 로그인 시 선택 가능한 데이터베이스 목록을 반환합니다.
 * 
 * 지원 설정 방식:
 * 1. DB_OPTIONS 또는 DATABASE_OPTIONS 환경변수 (직접 목록 정의)
 *    예: DB_OPTIONS="default:덕산 ERP (DUKSAN),db2:덕산 ERP 개발용 (DUKSAN_DEV)"
 * 
 * 2. 개별 환경변수 정의:
 *    - DATABASE_URL 및 DATABASE_NAME (기본 DB)
 *    - DATABASE_URL_2 및 DATABASE_NAME_2 (보조/개발 DB)
 *    - ERP_DATABASE_URL 및 ERP_DATABASE_NAME (ERP 전용 DB)
 */
export function getDatabaseOptions(): DatabaseOption[] {
  // 1. DB_OPTIONS / DATABASE_OPTIONS 직접 지정 여부 확인
  const customOptions =
    process.env.DB_OPTIONS ||
    process.env.DATABASE_OPTIONS ||
    process.env.NEXT_PUBLIC_DB_OPTIONS;

  if (customOptions && customOptions.trim()) {
    const list = customOptions
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => {
        const idx = item.indexOf(":");
        if (idx > -1) {
          const key = item.substring(0, idx).trim();
          const label = item.substring(idx + 1).trim();
          return { key, label };
        }
        return { key: item, label: item };
      });
    if (list.length > 0) return list;
  }

  const options: DatabaseOption[] = [];

  // 기본 DB (default)
  const defaultUrl = process.env.DATABASE_URL || "";
  const defaultExtracted = extractDatabaseNameFromUrl(defaultUrl);
  const defaultName =
    process.env.DATABASE_NAME ||
    process.env.DATABASE_LABEL ||
    process.env.NEXT_PUBLIC_DATABASE_NAME ||
    (defaultExtracted ? `${defaultExtracted} (기본)` : "기본 데이터베이스");

  options.push({
    key: "default",
    label: defaultName,
  });

  // 번호 기반 추가 DB (db2, db3, db4, ... 최대 10개까지 자동 탐색)
  for (let i = 2; i <= 10; i++) {
    const url = process.env[`DATABASE_URL_${i}`] || process.env[`DATABASE_${i}_URL`] || "";
    const extracted = extractDatabaseNameFromUrl(url);
    const name =
      process.env[`DATABASE_NAME_${i}`] ||
      process.env[`DATABASE_${i}_NAME`] ||
      process.env[`DATABASE_LABEL_${i}`] ||
      process.env[`NEXT_PUBLIC_DATABASE_NAME_${i}`] ||
      (extracted ? `${extracted} (DB ${i})` : (url ? `데이터베이스 ${i}` : ""));

    if (url || process.env[`DATABASE_NAME_${i}`] || process.env[`DATABASE_${i}_NAME`]) {
      options.push({
        key: `db${i}`,
        label: name || `데이터베이스 ${i}`,
      });
    }
  }

  // ERP DB (erpdb) - 별도 URL이 있거나 ERP_DATABASE_NAME이 명시된 경우 노출
  const erpUrl = process.env.ERP_DATABASE_URL || "";
  const erpExtracted = extractDatabaseNameFromUrl(erpUrl);
  const erpName =
    process.env.ERP_DATABASE_NAME ||
    process.env.ERP_DATABASE_LABEL ||
    (erpExtracted ? `ERP (${erpExtracted})` : (erpUrl && erpUrl !== defaultUrl ? "ERP 데이터베이스" : ""));

  if (process.env.ERP_DATABASE_NAME || (erpUrl && erpUrl !== defaultUrl)) {
    options.push({
      key: "erpdb",
      label: erpName || "ERP 데이터베이스",
    });
  }

  return options;
}

/**
 * 데이터베이스 식별 키에 해당하는 표시 명칭을 반환합니다.
 */
export function getDatabaseDisplayName(databaseKey: string = "default"): string {
  const normalizedKey = (databaseKey || "default").toLowerCase().trim();
  const options = getDatabaseOptions();

  const found = options.find((opt) => opt.key.toLowerCase().trim() === normalizedKey);
  if (found) {
    return found.label;
  }

  // 매핑되지 않은 번호형 키 (db2, db3, ...)에 대한 폴백
  const dbNumMatch = normalizedKey.match(/^db(\d+)$/);
  if (dbNumMatch) {
    const num = dbNumMatch[1];
    return (
      process.env[`DATABASE_NAME_${num}`] ||
      process.env[`DATABASE_${num}_NAME`] ||
      extractDatabaseNameFromUrl(process.env[`DATABASE_URL_${num}`]) ||
      `데이터베이스 ${num}`
    );
  }

  if (normalizedKey === "secondary") {
    return (
      process.env.DATABASE_NAME_2 ||
      process.env.DATABASE_2_NAME ||
      extractDatabaseNameFromUrl(process.env.DATABASE_URL_2) ||
      "보조 데이터베이스"
    );
  }

  if (normalizedKey === "erpdb") {
    return (
      process.env.ERP_DATABASE_NAME ||
      process.env.DATABASE_NAME ||
      extractDatabaseNameFromUrl(process.env.ERP_DATABASE_URL) ||
      "ERP 데이터베이스"
    );
  }

  return (
    process.env.DATABASE_NAME ||
    process.env.DATABASE_LABEL ||
    extractDatabaseNameFromUrl(process.env.DATABASE_URL) ||
    "기본 데이터베이스"
  );
}

/**
 * 지정된 데이터베이스 식별 키에 해당하는 연결 URL(Connection String)을 반환합니다.
 */
export function getDatabaseUrl(databaseKey: string = "default"): string {
  const normalizedKey = (databaseKey || "default").toLowerCase().trim();

  if (normalizedKey === "default" || normalizedKey === "primary") {
    return process.env.DATABASE_URL || "";
  }

  const dbNumMatch = normalizedKey.match(/^db(\d+)$/);
  if (dbNumMatch) {
    const num = dbNumMatch[1];
    return (
      process.env[`DATABASE_URL_${num}`] ||
      process.env[`DATABASE_${num}_URL`] ||
      process.env[`DATABASE_URL_DB${num}`] ||
      (num === "1" ? process.env.DATABASE_URL || "" : "")
    );
  }

  if (normalizedKey === "secondary") {
    return process.env.DATABASE_URL_2 || process.env.DATABASE_URL || "";
  }

  if (normalizedKey === "erpdb") {
    return process.env.ERP_DATABASE_URL || process.env.DATABASE_URL || "";
  }

  const dynamicKey = `DATABASE_URL_${normalizedKey.toUpperCase()}`;
  const fallbackDynamicKey = `${normalizedKey.toUpperCase()}_DATABASE_URL`;
  return process.env[dynamicKey] || process.env[fallbackDynamicKey] || process.env.DATABASE_URL || "";
}

/**
 * 데이터베이스 식별 키가 첫 번째(live/운영) DB가 아닌 개발(dev) DB인지 여부를 확인합니다.
 * .env에서 설정된 첫 번째 DB가 Live DB이며, 그 외(db2, db3 등)는 모두 개발 DB로 판정합니다.
 */
export function isDevelopmentDatabase(databaseKey: string = "default"): boolean {
  const targetUrl = getDatabaseUrl(databaseKey);
  const extractedDbName = (extractDatabaseNameFromUrl(targetUrl) || "").toUpperCase();

  // 실제 연결된 DB 이름에 TEST 또는 DEV가 포함되면 개발 DB (예: DUKSANTEST1)
  if (extractedDbName.includes("TEST") || extractedDbName.includes("DEV")) {
    return true;
  }

  // 실제 연결된 DB 이름이 운영 DB(DUKSAN)인 경우 개발서버에서 접속하더라도 LIVE DB로 정확히 구분
  if (extractedDbName === "DUKSAN") {
    return false;
  }

  const label = getDatabaseDisplayName(databaseKey).toUpperCase();
  if (label.includes("LIVE") || label.includes("운영")) {
    return false;
  }
  if (label.includes("TEST") || label.includes("DEV") || label.includes("개발")) {
    return true;
  }
  const options = getDatabaseOptions();
  if (options.length === 0) return false;

  const normalizedKey = (databaseKey || "default").toLowerCase().trim();
  const firstKey = (options[0]?.key || "default").toLowerCase().trim();

  // 첫 번째 DB 키와 동일하면 Live DB
  if (normalizedKey === firstKey) {
    return false;
  }

  // 첫 번째 DB가 default 키인데 normalizedKey도 default인 경우
  if ((normalizedKey === "default" || normalizedKey === "primary") && 
      (firstKey === "default" || firstKey === "primary")) {
    return false;
  }

  return true;
}

/**
 * 데이터베이스 연결 문자열(SQL Server 등)에서 접속 호스트 및 DB 정보를 간결하게 추출합니다.
 * 예: "sqlserver://<DB_HOST>:<DB_PORT>;database=DUKSAN;..." -> "<DB_HOST>:<DB_PORT>/DUKSAN"
 */
export function parseDatabaseConnectionSummary(url?: string): string {
  if (!url || !url.trim()) return "미설정 DB";

  try {
    // 1. SQL Server 세미콜론/파라미터 분리 형식 정규식 파싱
    const hostMatch = url.match(/(?:sqlserver:\/\/|server=)([^:;,\/\s]+)/i);
    const portMatch = url.match(/(?:sqlserver:\/\/[^:;,\/\s]+:(\d+)|(?:port=)(\d+))/i);
    const dbMatch = url.match(/(?:database|initial\s*catalog)=([^;]+)/i);

    const host = hostMatch ? hostMatch[1] : "";
    const port = portMatch ? (portMatch[1] || portMatch[2]) : "";
    const db = dbMatch ? dbMatch[1].trim() : "";

    if (host) {
      const hostPort = port ? `${host}:${port}` : host;
      return db ? `${hostPort}/${db}` : hostPort;
    }

    // 2. 표준 URI 형식 파싱 시도 (postgres, mysql 등)
    const parsed = new URL(url);
    const parsedPort = parsed.port ? `:${parsed.port}` : "";
    const parsedPath = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : "";
    return `${parsed.hostname}${parsedPort}${parsedPath}`;
  } catch {
    const db = extractDatabaseNameFromUrl(url);
    return db ? `SQL Server (${db})` : "SQL Server DB";
  }
}
