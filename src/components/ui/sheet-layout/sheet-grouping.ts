"use client";

export type SheetGroupViewMode = "none" | "subtotal" | "summary";

export type SheetAggOp = "sum" | "avg" | "count" | "min" | "max";

export type SheetGroupFieldDef<T = Record<string, unknown>> = {
  id: string;
  label: string;
  getValue: (item: T) => string;
};

export type SheetMetricFieldDef<T = Record<string, unknown>> = {
  id: string;
  label: string;
  unit?: string;
  defaultOp?: SheetAggOp;
  digits?: number;
  isPrimaryShare?: boolean;
  getValue: (item: T) => number;
};

export type SheetGroupConfig = {
  viewMode: SheetGroupViewMode;
  groupByCols: string[];
  aggOps: Record<string, SheetAggOp>;
  showGrandTotal: boolean;
  showSharePercent: boolean;
  sortBy: string | null; // "__label__" | "__count__" | metricId
  sortDir: "asc" | "desc";
};

export type SheetSavedViewPreset = {
  id: string;
  name: string;
  config: SheetGroupConfig;
  isBuiltin?: boolean;
};

export const DEFAULT_SHEET_GROUP_CONFIG: SheetGroupConfig = {
  viewMode: "none",
  groupByCols: [],
  aggOps: {},
  showGrandTotal: true,
  showSharePercent: true,
  sortBy: null,
  sortDir: "desc",
};

export type SheetMetricSummary = {
  sum: number;
  avg: number;
  min: number;
  max: number;
  count: number;
  value: number; // configured op value
};

export type SheetGroupNode<T> = {
  key: string;
  fieldId: string;
  fieldLabel: string;
  label: string;
  depth: number;
  pathLabels: string[];
  rowCount: number;
  items: T[];
  children: SheetGroupNode<T>[];
  metrics: Record<string, SheetMetricSummary>;
  sharePercent: number;
};

export type SheetGroupedResult<T> = {
  nodes: SheetGroupNode<T>[];
  grandTotal: {
    rowCount: number;
    metrics: Record<string, SheetMetricSummary>;
  };
  primaryMetricId: string | null;
};

/**
 * 테이블 셀 텍스트("1,234.5", "₩45,000", "256.17 hr", "524.67 MH", "3명", "-12.5%")에서
 * 순수 숫자값을 추출합니다. 숫자 형식이 아니면 null을 반환합니다.
 */
export function parseNumericCellValue(raw: string): number | null {
  const s = String(raw ?? "").trim();
  if (!s || s === "-" || s === "—") return null;
  // 날짜/코드/시간대 패턴 제외 (예: 2026-11-02, 08:30~17:00, M261102-034, Q82118)
  if (/\d{4}[-/.]\d{2}[-/.]\d{2}/.test(s)) return null;
  if (/\d{1,2}:\d{2}/.test(s)) return null;
  if (/^[A-Za-z]{1,4}\d+/.test(s)) return null;
  if (/\d+-\d+/.test(s)) return null;

  // 앞뒤 통화/단위 제거 (예: ₩, $, %, hr, MH, MCH, 명, 건, 원, EA, KG 등)
  const cleaned = s
    .replace(/^[₩$€¥+]/, "")
    .replace(/,/g, "")
    .replace(/\s*(%|hr|hrs|mh|mch|ea|kg|g|l|ml|명|건|원|개|품목|회|일|시간)$/i, "")
    .trim();

  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function formatMetricNumber(value: number, digits = 2, unit?: string): string {
  if (!Number.isFinite(value)) return "-";
  const formatted = value.toLocaleString("ko-KR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
  return unit ? `${formatted} ${unit}` : formatted;
}

function computeMetrics<T>(
  items: T[],
  metricFields: SheetMetricFieldDef<T>[],
  aggOps: Record<string, SheetAggOp>
): Record<string, SheetMetricSummary> {
  const result: Record<string, SheetMetricSummary> = {};
  for (const mf of metricFields) {
    let sum = 0;
    let count = 0;
    let min = Infinity;
    let max = -Infinity;
    for (const it of items) {
      const v = mf.getValue(it);
      if (typeof v === "number" && Number.isFinite(v)) {
        sum += v;
        count++;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    const avg = count > 0 ? sum / count : 0;
    const safeMin = count > 0 ? min : 0;
    const safeMax = count > 0 ? max : 0;
    const op = aggOps[mf.id] ?? mf.defaultOp ?? "sum";
    const value =
      op === "avg"
        ? avg
        : op === "min"
        ? safeMin
        : op === "max"
        ? safeMax
        : op === "count"
        ? count
        : sum;
    result[mf.id] = { sum, avg, min: safeMin, max: safeMax, count, value };
  }
  return result;
}

/**
 * 다단계 그룹핑 및 각 계층별 소계·집계·비중(%)·총합계를 계산합니다.
 */
export function buildGroupedTree<T>(
  items: T[],
  groupFields: SheetGroupFieldDef<T>[],
  metricFields: SheetMetricFieldDef<T>[],
  config: SheetGroupConfig
): SheetGroupedResult<T> {
  const fieldMap = new Map(groupFields.map((f) => [f.id, f]));
  const activeGroupFields = config.groupByCols
    .map((id) => fieldMap.get(id))
    .filter((f): f is SheetGroupFieldDef<T> => Boolean(f));

  const grandMetrics = computeMetrics(items, metricFields, config.aggOps);
  const primaryMetric =
    metricFields.find((m) => m.isPrimaryShare) ?? metricFields[0] ?? null;
  const primaryMetricId = primaryMetric?.id ?? null;
  const grandPrimarySum =
    primaryMetricId && grandMetrics[primaryMetricId]
      ? Math.abs(grandMetrics[primaryMetricId].sum)
      : 0;

  if (activeGroupFields.length === 0) {
    return {
      nodes: [],
      grandTotal: {
        rowCount: items.length,
        metrics: grandMetrics,
      },
      primaryMetricId,
    };
  }

  const sortNodes = (nodes: SheetGroupNode<T>[]): SheetGroupNode<T>[] => {
    const sortBy = config.sortBy;
    const dir = config.sortDir === "asc" ? 1 : -1;
    return [...nodes].sort((a, b) => {
      if (!sortBy || sortBy === "__label__") {
        return a.label.localeCompare(b.label, "ko", { numeric: true }) * (sortBy ? dir : 1);
      }
      if (sortBy === "__count__") {
        return (a.rowCount - b.rowCount) * dir;
      }
      const va = a.metrics[sortBy]?.value ?? 0;
      const vb = b.metrics[sortBy]?.value ?? 0;
      if (va !== vb) return (va - vb) * dir;
      return a.label.localeCompare(b.label, "ko", { numeric: true });
    });
  };

  const buildLevel = (
    subset: T[],
    depth: number,
    parentKey: string,
    parentLabels: string[]
  ): SheetGroupNode<T>[] => {
    const gf = activeGroupFields[depth];
    const buckets = new Map<string, T[]>();

    for (const item of subset) {
      const rawLabel = (gf.getValue(item) || "").trim() || "(미지정)";
      let arr = buckets.get(rawLabel);
      if (!arr) {
        arr = [];
        buckets.set(rawLabel, arr);
      }
      arr.push(item);
    }

    const levelNodes: SheetGroupNode<T>[] = [];
    for (const [label, groupItems] of buckets.entries()) {
      const key = parentKey ? `${parentKey}::${gf.id}=${label}` : `${gf.id}=${label}`;
      const pathLabels = [...parentLabels, label];
      const metrics = computeMetrics(groupItems, metricFields, config.aggOps);
      const sharePercent =
        grandPrimarySum > 0 && primaryMetricId
          ? (Math.abs(metrics[primaryMetricId]?.sum ?? 0) / grandPrimarySum) * 100
          : items.length > 0
          ? (groupItems.length / items.length) * 100
          : 0;

      const children =
        depth + 1 < activeGroupFields.length
          ? buildLevel(groupItems, depth + 1, key, pathLabels)
          : [];

      levelNodes.push({
        key,
        fieldId: gf.id,
        fieldLabel: gf.label,
        label,
        depth,
        pathLabels,
        rowCount: groupItems.length,
        items: groupItems,
        children,
        metrics,
        sharePercent,
      });
    }

    return sortNodes(levelNodes);
  };

  return {
    nodes: buildLevel(items, 0, "", []),
    grandTotal: {
      rowCount: items.length,
      metrics: grandMetrics,
    },
    primaryMetricId,
  };
}

// ============================================================================
// 사용자별 화면 설정(소계/집계 + 저장된 프리셋) localStorage 영속화
// ============================================================================

const GROUP_STORAGE_PREFIX = "duksanbi_sheet_group_v1:";

export type StoredSheetGroupPrefs = {
  activeConfig: SheetGroupConfig;
  savedViews: SheetSavedViewPreset[];
};

export function loadSheetGroupPrefs(storageId: string): StoredSheetGroupPrefs {
  if (typeof window === "undefined" || !storageId) {
    return { activeConfig: { ...DEFAULT_SHEET_GROUP_CONFIG }, savedViews: [] };
  }
  try {
    const raw = window.localStorage.getItem(`${GROUP_STORAGE_PREFIX}${storageId}`);
    if (!raw) {
      return { activeConfig: { ...DEFAULT_SHEET_GROUP_CONFIG }, savedViews: [] };
    }
    const parsed = JSON.parse(raw) as Partial<StoredSheetGroupPrefs>;
    const cfg = parsed.activeConfig;
    const activeConfig: SheetGroupConfig = {
      viewMode:
        cfg?.viewMode === "subtotal" || cfg?.viewMode === "summary" ? cfg.viewMode : "none",
      groupByCols: Array.isArray(cfg?.groupByCols)
        ? cfg.groupByCols.filter((x): x is string => typeof x === "string")
        : [],
      aggOps:
        cfg?.aggOps && typeof cfg.aggOps === "object" ? { ...cfg.aggOps } : {},
      showGrandTotal: cfg?.showGrandTotal !== false,
      showSharePercent: cfg?.showSharePercent !== false,
      sortBy: typeof cfg?.sortBy === "string" ? cfg.sortBy : null,
      sortDir: cfg?.sortDir === "asc" ? "asc" : "desc",
    };
    const savedViews: SheetSavedViewPreset[] = Array.isArray(parsed.savedViews)
      ? parsed.savedViews.filter(
          (v): v is SheetSavedViewPreset =>
            Boolean(v && typeof v.id === "string" && typeof v.name === "string" && v.config)
        )
      : [];
    return { activeConfig, savedViews };
  } catch {
    return { activeConfig: { ...DEFAULT_SHEET_GROUP_CONFIG }, savedViews: [] };
  }
}

export function saveSheetGroupPrefs(storageId: string, prefs: StoredSheetGroupPrefs) {
  if (typeof window === "undefined" || !storageId) return;
  try {
    const isEmpty =
      prefs.activeConfig.viewMode === "none" &&
      prefs.activeConfig.groupByCols.length === 0 &&
      prefs.savedViews.length === 0;
    if (isEmpty) {
      window.localStorage.removeItem(`${GROUP_STORAGE_PREFIX}${storageId}`);
    } else {
      window.localStorage.setItem(
        `${GROUP_STORAGE_PREFIX}${storageId}`,
        JSON.stringify(prefs)
      );
    }
  } catch {}
}

// ============================================================================
// 범용 HTML <table>에서 자동 컬럼 분류(그룹 기준 후보 vs 숫자 집계 후보) 추출
// ============================================================================

export type ExtractedDomRow = {
  rowIndex: number;
  cells: Record<string, string>;
};

export type ExtractedTableSchema = {
  columns: Array<{ id: string; label: string; isNumeric: boolean; unit?: string }>;
  rows: ExtractedDomRow[];
};

export function extractTableSchemaForGrouping(table: HTMLTableElement): ExtractedTableSchema {
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return { columns: [], rows: [] };

  const headerCells = Array.from(thead.rows[0].cells).filter(
    (c) => c.dataset.dsRownumCol !== "true" && c.dataset.dsColHidden !== "true"
  );
  if (headerCells.length === 0) return { columns: [], rows: [] };

  const colMeta = headerCells.map((th, idx) => {
    const id = th.dataset.dsColOrig !== undefined ? th.dataset.dsColOrig : String(idx);
    const label =
      th.dataset.sheetColLabel?.trim() ||
      (th.textContent || "").replace(/\s+/g, " ").trim() ||
      (th.querySelector('input[type="checkbox"]') ? "선택" : `컬럼 ${idx + 1}`);
    return { id, label, th, isCheckbox: Boolean(th.querySelector('input[type="checkbox"]')) };
  });

  const rows: ExtractedDomRow[] = [];
  for (let b = 0; b < table.tBodies.length; b++) {
    const tbody = table.tBodies[b];
    for (let r = 0; r < tbody.rows.length; r++) {
      const tr = tbody.rows[r];
      if (tr.dataset.dsRowFiltered === "true") continue;
      const nonRn = Array.from(tr.cells).filter(
        (c) => c.dataset.dsRownumCol !== "true" && c.dataset.dsColHidden !== "true"
      );
      if (nonRn.length <= 1) continue;
      if (nonRn.some((c) => c.colSpan > 1 || c.rowSpan > 1)) continue;

      const cellMap: Record<string, string> = {};
      for (let i = 0; i < Math.min(nonRn.length, colMeta.length); i++) {
        const cell = nonRn[i];
        const cid =
          cell.dataset.dsColOrig !== undefined ? cell.dataset.dsColOrig : colMeta[i].id;
        cellMap[cid] = (cell.textContent || "").replace(/\s+/g, " ").trim();
      }
      rows.push({ rowIndex: rows.length, cells: cellMap });
    }
  }

  // 숫자 컬럼 자동 감지 (유효 값의 70% 이상이 숫자이면 집계 지표 컬럼으로 분류)
  const columns = colMeta
    .filter((c) => !c.isCheckbox && c.label !== "선택" && c.label !== "관리" && c.label !== "작업")
    .map((c) => {
      let nonEmpty = 0;
      let numeric = 0;
      for (const row of rows.slice(0, 80)) {
        const txt = row.cells[c.id] ?? "";
        if (!txt || txt === "-") continue;
        nonEmpty++;
        if (parseNumericCellValue(txt) !== null) numeric++;
      }
      const isNumeric = nonEmpty > 0 && numeric / nonEmpty >= 0.7;
      return { id: c.id, label: c.label, isNumeric };
    });

  return { columns, rows };
}

