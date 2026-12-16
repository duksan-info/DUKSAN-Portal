import type { SheetColumnDef } from "./use-sheet-layout";

export type SheetAuditFields = {
  createdAt?: string | Date | null;
  createdBy?: string | null;
  updatedAt?: string | Date | null;
  updatedBy?: string | null;
};

export const SHEET_AUDIT_COL_IDS = {
  createdAt: "__audit_createdAt",
  createdBy: "__audit_createdBy",
  updatedAt: "__audit_updatedAt",
  updatedBy: "__audit_updatedBy",
} as const;

export const SHEET_AUDIT_COL_ID_LIST: readonly string[] = [
  SHEET_AUDIT_COL_IDS.createdAt,
  SHEET_AUDIT_COL_IDS.createdBy,
  SHEET_AUDIT_COL_IDS.updatedAt,
  SHEET_AUDIT_COL_IDS.updatedBy,
];

export const SHEET_AUDIT_COL_ID_SET = new Set<string>(SHEET_AUDIT_COL_ID_LIST);

export const SHEET_AUDIT_FIELD_SPECS = [
  {
    key: "createdAt" as const,
    colId: SHEET_AUDIT_COL_IDS.createdAt,
    label: "최초입력시간",
    dataAttr: "data-audit-created-at",
    datasetProp: "auditCreatedAt" as const,
    defaultWidth: 148,
    minWidth: 112,
    isTimestamp: true,
  },
  {
    key: "createdBy" as const,
    colId: SHEET_AUDIT_COL_IDS.createdBy,
    label: "최초 입력자",
    dataAttr: "data-audit-created-by",
    datasetProp: "auditCreatedBy" as const,
    defaultWidth: 120,
    minWidth: 84,
    isTimestamp: false,
  },
  {
    key: "updatedAt" as const,
    colId: SHEET_AUDIT_COL_IDS.updatedAt,
    label: "최종수정시간",
    dataAttr: "data-audit-updated-at",
    datasetProp: "auditUpdatedAt" as const,
    defaultWidth: 148,
    minWidth: 112,
    isTimestamp: true,
  },
  {
    key: "updatedBy" as const,
    colId: SHEET_AUDIT_COL_IDS.updatedBy,
    label: "최종수정자",
    dataAttr: "data-audit-updated-by",
    datasetProp: "auditUpdatedBy" as const,
    defaultWidth: 120,
    minWidth: 84,
    isTimestamp: false,
  },
] as const;

export const SHEET_AUDIT_COLUMN_DEFS: SheetColumnDef[] = SHEET_AUDIT_FIELD_SPECS.map((spec) => ({
  id: spec.colId,
  label: spec.label,
  defaultWidth: spec.defaultWidth,
  minWidth: spec.minWidth,
  defaultVisible: false,
}));

export const SHEET_AUDIT_CSV_HEADERS = [
  "최초입력시간",
  "최초 입력자",
  "최종수정시간",
  "최종수정자",
] as const;

export function formatAuditDateTime(val: string | Date | null | undefined): string {
  if (!val) return "";
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return "";
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const d = String(val.getDate()).padStart(2, "0");
    const hh = String(val.getHours()).padStart(2, "0");
    const mm = String(val.getMinutes()).padStart(2, "0");
    const ss = String(val.getSeconds()).padStart(2, "0");
    return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
  }
  const s = String(val).trim();
  if (!s) return "";
  // ISO string -> YYYY-MM-DD HH:mm:ss
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(s)) {
    return s.slice(0, 19).replace("T", " ");
  }
  return s.slice(0, 19);
}

export function normalizeAuditActor(val: string | null | undefined): string {
  if (!val) return "";
  return String(val).trim();
}

/**
 * 일반 <tr>에 spread하여 GlobalTableSheetEnhancer가 자동 주입하는 4개 감사 컬럼에
 * 실제 행별 감사 데이터를 바인딩합니다.
 */
export function getAuditRowDataAttrs(row: SheetAuditFields | null | undefined): Record<string, string> {
  if (!row) return {};
  const attrs: Record<string, string> = {};
  const ca = formatAuditDateTime(row.createdAt);
  const cb = normalizeAuditActor(row.createdBy);
  const ua = formatAuditDateTime(row.updatedAt);
  const ub = normalizeAuditActor(row.updatedBy);
  if (ca) attrs["data-audit-created-at"] = ca;
  if (cb) attrs["data-audit-created-by"] = cb;
  if (ua) attrs["data-audit-updated-at"] = ua;
  if (ub) attrs["data-audit-updated-by"] = ub;
  return attrs;
}

/**
 * CSV 내보내기 시 행 끝에 붙일 4개 감사 필드 값을 반환합니다.
 */
export function getAuditCsvValues(row: SheetAuditFields | null | undefined): [string, string, string, string] {
  if (!row) return ["", "", "", ""];
  return [
    formatAuditDateTime(row.createdAt),
    normalizeAuditActor(row.createdBy),
    formatAuditDateTime(row.updatedAt),
    normalizeAuditActor(row.updatedBy),
  ];
}

export function getAuditCellDisplayValue(
  colId: string,
  row: SheetAuditFields | null | undefined
): { text: string; isTimestamp: boolean } | null {
  switch (colId) {
    case SHEET_AUDIT_COL_IDS.createdAt:
      return { text: formatAuditDateTime(row?.createdAt), isTimestamp: true };
    case SHEET_AUDIT_COL_IDS.createdBy:
      return { text: normalizeAuditActor(row?.createdBy), isTimestamp: false };
    case SHEET_AUDIT_COL_IDS.updatedAt:
      return { text: formatAuditDateTime(row?.updatedAt), isTimestamp: true };
    case SHEET_AUDIT_COL_IDS.updatedBy:
      return { text: normalizeAuditActor(row?.updatedBy), isTimestamp: false };
    default:
      return null;
  }
}

