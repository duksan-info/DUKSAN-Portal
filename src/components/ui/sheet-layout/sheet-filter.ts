"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

export const SHEET_RESET_FILTERS_EVENT = "duksan-sheet-reset-filters";

/**
 * 화면의 "조건 초기화 / 필터 초기화 / 시트 초기화" 버튼에서 호출하면
 * 현재 화면의 모든 시트(전역 강화 시트 + 네이티브 시트) 필터를 함께 초기화합니다.
 */
export function resetGlobalSheetFilters(scopeEl?: HTMLElement | null) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(SHEET_RESET_FILTERS_EVENT, {
      detail: { scopeEl: scopeEl ?? null },
    })
  );
}

export type SheetFilterOperator =
  | "contains"
  | "not_contains"
  | "equals"
  | "starts_with"
  | "gte"
  | "lte"
  | "empty"
  | "not_empty";

export const SHEET_FILTER_OPERATORS: ReadonlyArray<{
  value: SheetFilterOperator;
  label: string;
  needsInput: boolean;
}> = [
  { value: "contains", label: "포함", needsInput: true },
  { value: "equals", label: "일치 (=)", needsInput: true },
  { value: "starts_with", label: "시작 문자", needsInput: true },
  { value: "not_contains", label: "제외", needsInput: true },
  { value: "gte", label: "이상 (≥)", needsInput: true },
  { value: "lte", label: "이하 (≤)", needsInput: true },
  { value: "not_empty", label: "값 있음", needsInput: false },
  { value: "empty", label: "비어 있음", needsInput: false },
];

export type ColumnFilterRule = {
  operator: SheetFilterOperator;
  query: string;
  /** 선택된 고유값 집합 (null이면 고유값 필터 미적용 = 전체 허용) */
  selectedValues: string[] | null;
};

export type SheetSortDirection = "asc" | "desc";

export type SheetSortState = {
  colId: string;
  direction: SheetSortDirection;
} | null;

export type SheetFilterState = {
  quickSearch: string;
  columns: Record<string, ColumnFilterRule>;
};

export const EMPTY_SHEET_FILTER_STATE: SheetFilterState = {
  quickSearch: "",
  columns: {},
};

export const EMPTY_VALUE_TOKEN = "__DS_EMPTY__";

export function normalizeCellValueForFilter(raw: string | number | boolean | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  const s = String(raw).replace(/\s+/g, " ").trim();
  return s === "-" ? "" : s;
}

export function parseNumericLike(raw: string): number | null {
  const cleaned = raw
    .replace(/,/g, "")
    .replace(/[₩$€¥%원건명개시간]/g, "")
    .trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const DATE_LIKE_RE = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/;

function parseIpv4AsInt(raw: string): number | null {
  const m = raw.match(IPV4_RE);
  if (!m) return null;
  const o1 = Number(m[1]);
  const o2 = Number(m[2]);
  const o3 = Number(m[3]);
  const o4 = Number(m[4]);
  if (o1 > 255 || o2 > 255 || o3 > 255 || o4 > 255) return null;
  return (((o1 * 256 + o2) * 256 + o3) * 256 + o4);
}

function parseDateLikeMs(raw: string): number | null {
  const m = raw.match(DATE_LIKE_RE);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const hh = m[4] ? Number(m[4]) : 0;
  const mm = m[5] ? Number(m[5]) : 0;
  const ss = m[6] ? Number(m[6]) : 0;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return Date.UTC(y, mo - 1, d, hh, mm, ss);
}

/**
 * 엑셀/ERP 스타일 다형식 비교기:
 * 1) 빈 값 / '-' 은 오름차순·내림차순 모두 항상 하단 고정
 * 2) IPv4 주소는 옥텟 숫자순(192.168.1.2 < 192.168.1.10)
 * 3) 날짜·타임스탬프는 시간순
 * 4) 숫자·통화·퍼센트(콤마/₩/%/원 포함)는 수치순
 * 5) 그 외 문자열은 한국어·자연수 정렬(DOC-2 < DOC-10, 가나다순)
 */
export function compareSheetValues(
  rawA: string | number | boolean | null | undefined,
  rawB: string | number | boolean | null | undefined,
  direction: SheetSortDirection = "asc"
): number {
  const a = normalizeCellValueForFilter(rawA);
  const b = normalizeCellValueForFilter(rawB);

  const emptyA = a === "";
  const emptyB = b === "";
  if (emptyA && emptyB) return 0;
  if (emptyA) return 1; // 빈 값은 항상 아래로
  if (emptyB) return -1;

  const mult = direction === "asc" ? 1 : -1;

  // IPv4
  const ipA = parseIpv4AsInt(a);
  const ipB = parseIpv4AsInt(b);
  if (ipA !== null && ipB !== null) {
    return (ipA - ipB) * mult;
  }

  // 날짜/일시
  const dtA = parseDateLikeMs(a);
  const dtB = parseDateLikeMs(b);
  if (dtA !== null && dtB !== null) {
    return (dtA - dtB) * mult;
  }

  // 숫자 / 통화 / 퍼센트
  const numA = parseNumericLike(a);
  const numB = parseNumericLike(b);
  if (numA !== null && numB !== null) {
    if (numA !== numB) return (numA - numB) * mult;
  }

  return a.localeCompare(b, "ko", { numeric: true, sensitivity: "base" }) * mult;
}

export function getNextSortState(current: SheetSortState, colId: string): SheetSortState {
  if (!current || current.colId !== colId) {
    return { colId, direction: "asc" };
  }
  if (current.direction === "asc") {
    return { colId, direction: "desc" };
  }
  return null;
}

export function isColumnFilterActive(rule: ColumnFilterRule | undefined | null): boolean {
  if (!rule) return false;
  if (rule.operator === "empty" || rule.operator === "not_empty") return true;
  if (rule.query.trim() !== "") return true;
  if (rule.selectedValues !== null) return true;
  return false;
}

export function countActiveFilters(state: SheetFilterState): number {
  let cnt = state.quickSearch.trim() ? 1 : 0;
  for (const rule of Object.values(state.columns)) {
    if (isColumnFilterActive(rule)) cnt++;
  }
  return cnt;
}

export function matchesColumnRule(rawValue: string, rule: ColumnFilterRule): boolean {
  const val = normalizeCellValueForFilter(rawValue);
  const token = val === "" ? EMPTY_VALUE_TOKEN : val;

  // 1) 고유값 체크박스 필터
  if (rule.selectedValues !== null) {
    if (!rule.selectedValues.includes(token)) return false;
  }

  // 2) 조건 연산자 필터
  const op = rule.operator;
  if (op === "empty") return val === "";
  if (op === "not_empty") return val !== "";

  const q = rule.query.trim();
  if (!q) return true;

  const valLower = val.toLowerCase();
  const qLower = q.toLowerCase();

  switch (op) {
    case "contains":
      return valLower.includes(qLower);
    case "not_contains":
      return !valLower.includes(qLower);
    case "equals":
      return valLower === qLower;
    case "starts_with":
      return valLower.startsWith(qLower);
    case "gte": {
      const a = parseNumericLike(val);
      const b = parseNumericLike(q);
      if (a !== null && b !== null) return a >= b;
      return val.localeCompare(q, "ko") >= 0;
    }
    case "lte": {
      const a = parseNumericLike(val);
      const b = parseNumericLike(q);
      if (a !== null && b !== null) return a <= b;
      return val.localeCompare(q, "ko") <= 0;
    }
    default:
      return true;
  }
}

export type UniqueValueCount = {
  token: string;
  label: string;
  count: number;
};

export function collectUniqueValues(values: Iterable<string>): UniqueValueCount[] {
  const counts = new Map<string, number>();
  for (const raw of values) {
    const val = normalizeCellValueForFilter(raw);
    const token = val === "" ? EMPTY_VALUE_TOKEN : val;
    counts.set(token, (counts.get(token) || 0) + 1);
  }
  const items: UniqueValueCount[] = [];
  for (const [token, count] of counts.entries()) {
    items.push({
      token,
      label: token === EMPTY_VALUE_TOKEN ? "(비어 있음)" : token,
      count,
    });
  }
  items.sort((a, b) => {
    if (a.token === EMPTY_VALUE_TOKEN) return 1;
    if (b.token === EMPTY_VALUE_TOKEN) return -1;
    const na = parseNumericLike(a.label);
    const nb = parseNumericLike(b.label);
    if (na !== null && nb !== null && /^\s*[-+]?[\d,.]+\s*$/.test(a.label) && /^\s*[-+]?[\d,.]+\s*$/.test(b.label)) {
      return na - nb;
    }
    return a.label.localeCompare(b.label, "ko");
  });
  return items;
}

export function describeColumnRule(rule: ColumnFilterRule): string {
  const parts: string[] = [];
  if (rule.operator === "empty") {
    parts.push("비어 있음");
  } else if (rule.operator === "not_empty") {
    parts.push("값 있음");
  } else if (rule.query.trim()) {
    const opLabel =
      SHEET_FILTER_OPERATORS.find((o) => o.value === rule.operator)?.label ?? rule.operator;
    parts.push(`${opLabel} "${rule.query.trim()}"`);
  }
  if (rule.selectedValues !== null) {
    if (rule.selectedValues.length === 0) {
      parts.push("0개 선택");
    } else if (rule.selectedValues.length === 1) {
      const only =
        rule.selectedValues[0] === EMPTY_VALUE_TOKEN ? "(비어 있음)" : rule.selectedValues[0];
      parts.push(only.length > 18 ? `${only.slice(0, 18)}…` : only);
    } else {
      parts.push(`${rule.selectedValues.length}개 선택`);
    }
  }
  return parts.join(" · ");
}

/**
 * DOM <td> 셀에서 실제 화면 표시 텍스트를 추출합니다.
 * (<input>, <select>, <textarea>, 체크박스가 들어 있는 편집 가능 시트도 지원)
 */
export function extractTableCellText(cell: HTMLTableCellElement): string {
  const inputs = cell.querySelectorAll("input, select, textarea");
  if (inputs.length > 0) {
    const parts: string[] = [];
    inputs.forEach((el) => {
      if (el instanceof HTMLInputElement) {
        if (el.type === "checkbox" || el.type === "radio") {
          parts.push(el.checked ? "선택됨" : "미선택");
        } else if (el.value.trim()) {
          parts.push(el.value.trim());
        }
      } else if (el instanceof HTMLSelectElement) {
        const opt = el.selectedOptions[0];
        const txt = (opt?.textContent || el.value || "").trim();
        if (txt) parts.push(txt);
      } else if (el instanceof HTMLTextAreaElement) {
        if (el.value.trim()) parts.push(el.value.trim());
      }
    });
    const plain = (cell.textContent || "").replace(/\s+/g, " ").trim();
    if (plain && !parts.includes(plain)) {
      parts.push(plain);
    }
    return parts.join(" ").trim();
  }
  return (cell.textContent || "").replace(/\s+/g, " ").trim();
}

export type UseSheetFilterOptions<T> = {
  items: readonly T[];
  columnIds: readonly string[];
  getCellValue: (item: T, colId: string) => string;
};

export type SheetFilterPopoverAnchor = {
  colId: string;
  top: number;
  left: number;
};

/**
 * 네이티브 React 시트(IT 대장 등 페이지네이션 시트)용 전체 데이터 기준 컬럼 필터 훅
 */
export function useSheetFilter<T>({
  items,
  columnIds,
  getCellValue,
}: UseSheetFilterOptions<T>) {
  const [filterState, setFilterState] = useState<SheetFilterState>(EMPTY_SHEET_FILTER_STATE);
  const [sortState, setSortState] = useState<SheetSortState>(null);
  const [popoverAnchor, setPopoverAnchor] = useState<SheetFilterPopoverAnchor | null>(null);

  const activeFilterCount = useMemo(() => countActiveFilters(filterState), [filterState]);

  const setQuickSearch = useCallback((q: string) => {
    setFilterState((prev) => ({ ...prev, quickSearch: q }));
  }, []);

  const setColumnRule = useCallback((colId: string, rule: ColumnFilterRule | null) => {
    setFilterState((prev) => {
      const nextCols = { ...prev.columns };
      if (!rule || !isColumnFilterActive(rule)) {
        delete nextCols[colId];
      } else {
        nextCols[colId] = rule;
      }
      return { ...prev, columns: nextCols };
    });
  }, []);

  const clearColumnFilter = useCallback((colId: string) => {
    setFilterState((prev) => {
      if (!(colId in prev.columns)) return prev;
      const nextCols = { ...prev.columns };
      delete nextCols[colId];
      return { ...prev, columns: nextCols };
    });
  }, []);

  const toggleColumnSort = useCallback((colId: string) => {
    setSortState((prev) => getNextSortState(prev, colId));
  }, []);

  const setSort = useCallback((colId: string, direction: SheetSortDirection | null) => {
    setSortState(direction ? { colId, direction } : null);
  }, []);

  const clearSort = useCallback(() => {
    setSortState(null);
  }, []);

  const getColumnSortDirection = useCallback(
    (colId: string): SheetSortDirection | null =>
      sortState && sortState.colId === colId ? sortState.direction : null,
    [sortState]
  );

  const clearAllFilters = useCallback(() => {
    setFilterState(EMPTY_SHEET_FILTER_STATE);
    setSortState(null);
    setPopoverAnchor(null);
  }, []);

  // 전역 시트 초기화 이벤트 수신 시 네이티브 시트 필터·정렬도 함께 초기화
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onGlobalReset = () => {
      setFilterState(EMPTY_SHEET_FILTER_STATE);
      setSortState(null);
      setPopoverAnchor(null);
    };
    window.addEventListener(SHEET_RESET_FILTERS_EVENT, onGlobalReset);
    return () => window.removeEventListener(SHEET_RESET_FILTERS_EVENT, onGlobalReset);
  }, []);

  const openPopover = useCallback(
    (colId: string | undefined, anchorEl: HTMLElement) => {
      const targetColId =
        colId && columnIds.includes(colId) ? colId : columnIds[0] ?? "";
      if (!targetColId) return;
      const r = anchorEl.getBoundingClientRect();
      const popW = 344;
      const popH = 470;
      const left = Math.max(8, Math.min(window.innerWidth - popW - 8, r.right - popW));
      const top = Math.max(8, Math.min(window.innerHeight - popH - 8, r.bottom + 6));
      setPopoverAnchor({ colId: targetColId, top, left });
    },
    [columnIds]
  );

  const selectPopoverColId = useCallback((colId: string) => {
    setPopoverAnchor((prev) => (prev ? { ...prev, colId } : null));
  }, []);

  const closePopover = useCallback(() => {
    setPopoverAnchor(null);
  }, []);

  const isColumnFiltered = useCallback(
    (colId: string) => isColumnFilterActive(filterState.columns[colId]),
    [filterState.columns]
  );

  const filteredItems = useMemo(() => {
    let base: T[];
    if (activeFilterCount === 0) {
      base = items as T[];
    } else {
      const quick = filterState.quickSearch.trim().toLowerCase();
      const activeEntries = Object.entries(filterState.columns).filter(([, rule]) =>
        isColumnFilterActive(rule)
      );

      base = items.filter((item) => {
        for (const [colId, rule] of activeEntries) {
          if (!matchesColumnRule(getCellValue(item, colId), rule)) {
            return false;
          }
        }
        if (quick) {
          let hit = false;
          for (const cid of columnIds) {
            if (getCellValue(item, cid).toLowerCase().includes(quick)) {
              hit = true;
              break;
            }
          }
          if (!hit) return false;
        }
        return true;
      });
    }

    if (!sortState) return base;
    const { colId, direction } = sortState;
    return base
      .map((item, idx) => ({ item, idx, val: getCellValue(item, colId) }))
      .sort((a, b) => {
        const cmp = compareSheetValues(a.val, b.val, direction);
        return cmp !== 0 ? cmp : a.idx - b.idx;
      })
      .map((x) => x.item);
  }, [items, activeFilterCount, filterState, sortState, columnIds, getCellValue]);

  const getUniqueValuesForColumn = useCallback(
    (colId: string): UniqueValueCount[] => {
      // 다른 컬럼 필터가 적용된 결과 기준으로 현재 컬럼의 선택 가능한 고유값 집계 (엑셀 동일 동작)
      const quick = filterState.quickSearch.trim().toLowerCase();
      const otherEntries = Object.entries(filterState.columns).filter(
        ([k, rule]) => k !== colId && isColumnFilterActive(rule)
      );
      const vals: string[] = [];
      for (const item of items) {
        let pass = true;
        for (const [otherCol, rule] of otherEntries) {
          if (!matchesColumnRule(getCellValue(item, otherCol), rule)) {
            pass = false;
            break;
          }
        }
        if (!pass) continue;
        if (quick) {
          let hit = false;
          for (const cid of columnIds) {
            if (getCellValue(item, cid).toLowerCase().includes(quick)) {
              hit = true;
              break;
            }
          }
          if (!hit) continue;
        }
        vals.push(getCellValue(item, colId));
      }
      return collectUniqueValues(vals);
    },
    [items, filterState, columnIds, getCellValue]
  );

  return {
    filterState,
    sortState,
    activeFilterCount,
    totalCount: items.length,
    filteredItems,
    setQuickSearch,
    setColumnRule,
    clearColumnFilter,
    toggleColumnSort,
    setSort,
    clearSort,
    getColumnSortDirection,
    clearAllFilters,
    isColumnFiltered,
    getUniqueValuesForColumn,
    popoverAnchor,
    openPopover,
    selectPopoverColId,
    closePopover,
  };
}

export type SheetFilterApi = ReturnType<typeof useSheetFilter<any>>;
