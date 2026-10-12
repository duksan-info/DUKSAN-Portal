export type DatabaseOption = {
  key: string;
  label: string;
};

/**
 * SQL Server 연결 문자열에서 데이터베이스명을 추출합니다.
 * 예: "sqlserver://...;database=DUKSAN;..." -> "DUKSAN"
 */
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

  // 보조 / 개발용 DB (db2)
  const db2Url = process.env.DATABASE_URL_2 || "";
  const db2Extracted = extractDatabaseNameFromUrl(db2Url);
  const db2Name =
    process.env.DATABASE_NAME_2 ||
    process.env.DATABASE_2_NAME ||
    process.env.DATABASE_LABEL_2 ||
    process.env.NEXT_PUBLIC_DATABASE_NAME_2 ||
    (db2Extracted ? `${db2Extracted} (보조)` : (db2Url ? "보조 데이터베이스" : ""));

  if (db2Url || process.env.DATABASE_NAME_2 || process.env.DATABASE_2_NAME) {
    options.push({
      key: "db2",
      label: db2Name || "보조 데이터베이스",
    });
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

  // 매핑되지 않은 키에 대한 안전한 폴백
  if (normalizedKey === "db2" || normalizedKey === "secondary") {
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
