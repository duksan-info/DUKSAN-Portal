"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  SlidersHorizontal,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  GripVertical,
  Rows3,
  Columns3,
  MoveHorizontal,
  Download,
  Filter,
  X,
  Columns2,
  Rows2,
  Grid2x2,
  ArrowUpDown,
  ArrowUpAZ,
  ArrowDownZA,
  Search,
} from "lucide-react";
import { SHEET_AUDIT_FIELD_SPECS } from "./audit-columns";
import {
  EMPTY_SHEET_FILTER_STATE,
  SHEET_RESET_FILTERS_EVENT,
  collectUniqueValues,
  compareSheetValues,
  countActiveFilters,
  extractTableCellText,
  getNextSortState,
  isColumnFilterActive,
  matchesColumnRule,
  type ColumnFilterRule,
  type SheetFilterState,
  type SheetSortDirection,
  type SheetSortState,
  type UniqueValueCount,
} from "./sheet-filter";
import {
  SheetColumnFilterPopover,
  type FilterableColumnOption,
} from "./sheet-filter-ui";
import {
  SheetSplitOverlay,
  SHEET_SPLIT_REQUEST_EVENT,
  SHEET_SPLIT_STATE_EVENT,
  type SheetSplitMode,
} from "./sheet-split-overlay";
import {
  SheetSearchBar,
  SHEET_SEARCH_REQUEST_EVENT,
  clearTableSearchHighlights,
} from "./sheet-search-bar";
import { SheetCornerActionMenu } from "./sheet-corner-menu";
import { SHEET_ADD_ROW_EVENT } from "./sheet-paste";
import {
  DEFAULT_SHEET_GROUP_CONFIG,
  extractTableSchemaForGrouping,
  loadSheetGroupPrefs,
  saveSheetGroupPrefs,
  type SheetGroupConfig,
  type SheetSavedViewPreset,
} from "./sheet-grouping";
import {
  SheetGroupConfigModal,
  SheetUniversalGroupOverlay,
  SHEET_GROUP_REQUEST_EVENT,
} from "./sheet-grouping-ui";

type StoredTableLayout = {
  order: number[];
  widths: Record<number, number>;
  hidden: number[];
  rowHeight: number | null;
  knownCount?: number;
  showAuditInGrouped?: boolean;
};

type ColumnInfo = {
  origIdx: number;
  label: string;
  width: number;
  hidden: boolean;
};

type HoverPillState = {
  table: HTMLTableElement;
  top: number;
  right: number;
  hiddenCount: number;
  isCustomized: boolean;
  isSimpleHeader: boolean;
  activeFilterCount: number;
  visibleRows: number;
  totalRows: number;
  sortLabel: string | null;
  sortDirection: SheetSortDirection | null;
};

type HeaderFilterTriggerState = {
  table: HTMLTableElement;
  colId: string;
  label: string;
  top: number;
  left: number;
  active: boolean;
  sortDir: SheetSortDirection | null;
};

type FilterPopoverState = {
  table: HTMLTableElement;
  colId: string;
  top: number;
  left: number;
};

type ContextMenuState = {
  table: HTMLTableElement;
  x: number;
  y: number;
  origColIdx: number | null;
  colLabel: string;
  isSimpleHeader: boolean;
  canHide: boolean;
  hasCustomWidths: boolean;
  isCustomized: boolean;
  hasActiveFilters: boolean;
};

type GuideLineState =
  | { kind: "col-hover"; x: number; top: number; height: number }
  | { kind: "col-drag"; x: number; top: number; height: number; badgeX: number; badgeY: number; label: string }
  | { kind: "row-hover"; y: number; left: number; width: number }
  | { kind: "row-drag"; y: number; left: number; width: number; badgeX: number; badgeY: number; label: string }
  | { kind: "col-drop"; x: number; top: number; height: number; ghostX: number; ghostY: number; label: string }
  | null;

const STORAGE_PREFIX = "duksanbi_auto_sheet_v1:";
const ROW_PRESETS = [
  { label: "기본", value: null as number | null },
  { label: "좁게", value: 26 },
  { label: "보통", value: 34 },
  { label: "여유", value: 46 },
  { label: "넓게", value: 62 },
];

const COL_RESIZE_RIGHT_PX = 7;
const COL_RESIZE_LEFT_SPILL_PX = 4;
const ROW_RESIZE_EDGE_PX = 4;
const DRAG_THRESHOLD_PX = 6;
const ROWNUM_COL_WIDTH_PX = 40;

const CORNER_GEAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`;

function isRowNumCell(el: Element | null | undefined): boolean {
  return Boolean(el && (el as HTMLElement).dataset?.dsRownumCol === "true");
}

function getDataHeaderCells(table: HTMLTableElement): HTMLTableCellElement[] {
  const firstRow = table.tHead?.rows[0];
  if (!firstRow) return [];
  return Array.from(firstRow.cells).filter((c) => !isRowNumCell(c));
}

function hasRowNumColumn(table: HTMLTableElement): boolean {
  return Boolean(table.tHead?.rows[0]?.querySelector(':scope > [data-ds-rownum-col="true"]'));
}

const layoutCache = new WeakMap<HTMLTableElement, StoredTableLayout>();
const scrollHostMap = new WeakMap<HTMLTableElement, HTMLElement>();
const filterStateMap = new WeakMap<HTMLTableElement, SheetFilterState>();
const filterStatsMap = new WeakMap<HTMLTableElement, { total: number; visible: number }>();
const sortStateMap = new WeakMap<HTMLTableElement, SheetSortState>();

function getTableSortState(table: HTMLTableElement): SheetSortState {
  return sortStateMap.get(table) ?? null;
}

/**
 * 테이블의 데이터 행을 정렬합니다.
 * - 연속된 일반 데이터 행 구간(run)만 정렬하여 상단/하단 병합 합계(TOTAL) 행은 원래 위치에 고정됩니다.
 * - 각 행의 최초 인덱스(dsRowOrig)를 기억해 정렬 해제 시 원래 순서를 정확히 복원합니다.
 */
function applySortToTable(table: HTMLTableElement) {
  const sortState = getTableSortState(table);
  const simple = isSimpleHeaderTable(table);

  for (let b = 0; b < table.tBodies.length; b++) {
    const tbody = table.tBodies[b];
    const rows = Array.from(tbody.rows);

    // 1) 최초 행 순서 태깅 (새로 추가된 행 포함)
    let maxOrig = -1;
    for (const tr of rows) {
      if (tr.dataset.dsRowOrig !== undefined) {
        const n = Number(tr.dataset.dsRowOrig);
        if (Number.isFinite(n) && n > maxOrig) maxOrig = n;
      }
    }
    for (let i = 0; i < rows.length; i++) {
      const tr = rows[i];
      if (tr.dataset.dsRowOrig === undefined && getRowCellMapForFilter(table, tr, simple) !== null) {
        maxOrig++;
        tr.dataset.dsRowOrig = String(maxOrig);
      }
    }

    // 2) 연속 데이터 행 구간(run) 수집 -> 구간별 정렬 (TOTAL / 병합 행은 경계로 보존)
    let idx = 0;
    while (idx < rows.length) {
      if (getRowCellMapForFilter(table, rows[idx], simple) === null) {
        idx++;
        continue;
      }
      const start = idx;
      const run: HTMLTableRowElement[] = [];
      while (idx < rows.length && getRowCellMapForFilter(table, rows[idx], simple) !== null) {
        run.push(rows[idx]);
        idx++;
      }
      if (run.length <= 1) continue;

      const anchor = idx < rows.length ? rows[idx] : null;
      const desired = [...run];

      if (!sortState) {
        desired.sort((a, bRow) => Number(a.dataset.dsRowOrig ?? 0) - Number(bRow.dataset.dsRowOrig ?? 0));
      } else {
        const { colId, direction } = sortState;
        const valCache = new Map<HTMLTableRowElement, string>();
        for (const tr of run) {
          const cellMap = getRowCellMapForFilter(table, tr, simple);
          const cell = cellMap?.get(colId);
          valCache.set(tr, cell ? extractTableCellText(cell) : "");
        }
        desired.sort((a, bRow) => {
          const cmp = compareSheetValues(valCache.get(a) ?? "", valCache.get(bRow) ?? "", direction);
          if (cmp !== 0) return cmp;
          return Number(a.dataset.dsRowOrig ?? 0) - Number(bRow.dataset.dsRowOrig ?? 0);
        });
      }

      let changed = false;
      for (let i = 0; i < run.length; i++) {
        if (run[i] !== desired[i]) {
          changed = true;
          break;
        }
      }
      if (changed) {
        for (const tr of desired) {
          tbody.insertBefore(tr, anchor);
        }
      }
    }
  }

  // 정렬된 컬럼 <th>에 data-ds-col-sorted 표시
  const cols = getFilterableColumnsForTable(table);
  const sortedTh = sortState ? cols.find((c) => c.id === sortState.colId)?.th ?? null : null;
  if (table.tHead) {
    table.tHead.querySelectorAll("th").forEach((th) => {
      if (sortedTh && th === sortedTh && sortState) {
        th.dataset.dsColSorted = sortState.direction;
      } else if (th.dataset.dsColSorted) {
        delete th.dataset.dsColSorted;
      }
    });
  }
}

function getTableFilterState(table: HTMLTableElement): SheetFilterState {
  return filterStateMap.get(table) ?? EMPTY_SHEET_FILTER_STATE;
}

/**
 * 테이블(단일 헤더 / 다단 병합 헤더 모두)에서 필터 가능한 컬럼 목록(colId, label, th)을 추출합니다.
 */
function getFilterableColumnsForTable(
  table: HTMLTableElement
): Array<{ id: string; label: string; th: HTMLTableCellElement | null }> {
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return [];

  if (isSimpleHeaderTable(table)) {
    const headerCells = ensureHeaderOriginIndices(table);
    const layout = loadTableLayout(table);
    const byOrig = new Map<number, HTMLTableCellElement>();
    headerCells.forEach((c) => byOrig.set(Number(c.dataset.dsColOrig ?? 0), c));

    return layout.order
      .filter((origIdx) => byOrig.has(origIdx))
      .map((origIdx) => {
        const th = byOrig.get(origIdx)!;
        return {
          id: String(origIdx),
          label: getHeaderLabel(th, origIdx),
          th,
        };
      });
  }

  // 다단 병합 헤더: 각 물리 열 슬롯에 대응하는 최하단 <th> 헤더를 매핑
  const thRowCount = getHeaderThRowCount(thead);
  const grid: Array<Array<HTMLTableCellElement | null>> = [];
  let maxCols = 0;

  for (let r = 0; r < thRowCount; r++) {
    if (!grid[r]) grid[r] = [];
    const row = thead.rows[r];
    let colCursor = 0;
    for (let c = 0; c < row.cells.length; c++) {
      const cell = row.cells[c];
      if (isRowNumCell(cell)) continue;
      while (grid[r][colCursor]) colCursor++;
      const rs = Math.max(1, cell.rowSpan || 1);
      const cs = Math.max(1, cell.colSpan || 1);
      for (let dr = 0; dr < rs; dr++) {
        if (!grid[r + dr]) grid[r + dr] = [];
        for (let dc = 0; dc < cs; dc++) {
          grid[r + dr][colCursor + dc] = cell;
        }
      }
      colCursor += cs;
      if (colCursor > maxCols) maxCols = colCursor;
    }
  }

  const cols: Array<{ id: string; label: string; th: HTMLTableCellElement | null }> = [];
  for (let colIdx = 0; colIdx < maxCols; colIdx++) {
    let leaf: HTMLTableCellElement | null = null;
    for (let r = thRowCount - 1; r >= 0; r--) {
      if (grid[r]?.[colIdx]) {
        leaf = grid[r][colIdx];
        break;
      }
    }
    const label = leaf ? getHeaderLabel(leaf, colIdx) : `컬럼 ${colIdx + 1}`;
    cols.push({ id: String(colIdx), label, th: leaf });
  }
  return cols;
}

function getRowCellMapForFilter(
  table: HTMLTableElement,
  tr: HTMLTableRowElement,
  simple: boolean
): Map<string, HTMLTableCellElement> | null {
  const nonRnCells = Array.from(tr.cells).filter((c) => !isRowNumCell(c));
  if (nonRnCells.length === 0) return null;
  if (nonRnCells.length === 1 && nonRnCells[0].colSpan >= 2) return null;
  for (let c = 0; c < nonRnCells.length; c++) {
    if (nonRnCells[c].colSpan > 1 || nonRnCells[c].rowSpan > 1) return null;
  }

  const map = new Map<string, HTMLTableCellElement>();
  if (simple) {
    for (let c = 0; c < nonRnCells.length; c++) {
      const cell = nonRnCells[c];
      const orig = cell.dataset.dsColOrig !== undefined ? cell.dataset.dsColOrig : String(c);
      map.set(orig, cell);
    }
  } else {
    for (let c = 0; c < nonRnCells.length; c++) {
      map.set(String(c), nonRnCells[c]);
    }
  }
  return map;
}

function applyFiltersToTable(table: HTMLTableElement): { total: number; visible: number } {
  const state = getTableFilterState(table);
  const activeCount = countActiveFilters(state);
  const simple = isSimpleHeaderTable(table);
  const quick = state.quickSearch.trim().toLowerCase();
  const activeEntries = Object.entries(state.columns).filter(([, rule]) =>
    isColumnFilterActive(rule)
  );

  let total = 0;
  let visible = 0;

  for (let b = 0; b < table.tBodies.length; b++) {
    const tbody = table.tBodies[b];
    for (let r = 0; r < tbody.rows.length; r++) {
      const tr = tbody.rows[r];
      const cellMap = getRowCellMapForFilter(table, tr, simple);
      if (!cellMap) continue;
      total++;

      let pass = true;
      if (activeCount > 0) {
        for (const [colId, rule] of activeEntries) {
          const cell = cellMap.get(colId);
          const text = cell ? extractTableCellText(cell) : "";
          if (!matchesColumnRule(text, rule)) {
            pass = false;
            break;
          }
        }
        if (pass && quick) {
          let hit = false;
          for (const cell of cellMap.values()) {
            if (extractTableCellText(cell).toLowerCase().includes(quick)) {
              hit = true;
              break;
            }
          }
          if (!hit) pass = false;
        }
      }

      if (pass) {
        visible++;
        if (tr.dataset.dsRowFiltered) delete tr.dataset.dsRowFiltered;
      } else {
        tr.dataset.dsRowFiltered = "true";
      }
    }
  }

  // 필터가 적용된 <th> 헤더 강조 표시
  const cols = getFilterableColumnsForTable(table);
  const filteredThs = new Set<HTMLTableCellElement>();
  for (const col of cols) {
    if (col.th && isColumnFilterActive(state.columns[col.id])) {
      filteredThs.add(col.th);
    }
  }
  if (table.tHead) {
    table.tHead.querySelectorAll("th").forEach((th) => {
      if (filteredThs.has(th)) {
        th.dataset.dsColFiltered = "true";
      } else if (th.dataset.dsColFiltered) {
        delete th.dataset.dsColFiltered;
      }
    });
  }

  const stats = { total, visible };
  filterStatsMap.set(table, stats);
  return stats;
}

function collectTableUniqueValues(table: HTMLTableElement, targetColId: string): UniqueValueCount[] {
  const state = getTableFilterState(table);
  const simple = isSimpleHeaderTable(table);
  const quick = state.quickSearch.trim().toLowerCase();
  const otherEntries = Object.entries(state.columns).filter(
    ([cid, rule]) => cid !== targetColId && isColumnFilterActive(rule)
  );

  const values: string[] = [];
  for (let b = 0; b < table.tBodies.length; b++) {
    const tbody = table.tBodies[b];
    for (let r = 0; r < tbody.rows.length; r++) {
      const tr = tbody.rows[r];
      const cellMap = getRowCellMapForFilter(table, tr, simple);
      if (!cellMap) continue;

      let pass = true;
      for (const [colId, rule] of otherEntries) {
        const cell = cellMap.get(colId);
        if (!matchesColumnRule(cell ? extractTableCellText(cell) : "", rule)) {
          pass = false;
          break;
        }
      }
      if (!pass) continue;

      if (quick) {
        let hit = false;
        for (const cell of cellMap.values()) {
          if (extractTableCellText(cell).toLowerCase().includes(quick)) {
            hit = true;
            break;
          }
        }
        if (!hit) continue;
      }

      const targetCell = cellMap.get(targetColId);
      values.push(targetCell ? extractTableCellText(targetCell) : "");
    }
  }

  return collectUniqueValues(values);
}

function djb2Hash(str: string): string {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

function isEnhanceableTable(table: HTMLTableElement | null): table is HTMLTableElement {
  if (!table || !table.isConnected) return false;
  if (table.dataset.sheetManaged === "native") return false;
  if (table.closest('[data-sheet-disable="true"]')) return false;
  if (table.closest('[data-ds-sheet-portal="true"]')) return false;
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return false;
  const dataCells = getDataHeaderCells(table);
  if (dataCells.length < 2) return false;
  return true;
}

/**
 * 1행이 단순 단일 <th> 헤더이고, 2행 이후가 있는 경우에도 <td> 기반 상단 고정 요약(TOTAL) 행이라면
 * 완전한 컬럼 크기조절·이동·숨기기 대상 시트로 인식한다.
 * (실제 병합 <th> 다단 헤더만 안전하게 제외)
 */
function isSimpleHeaderTable(table: HTMLTableElement): boolean {
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return false;
  const cells = getDataHeaderCells(table);
  if (cells.length < 2) return false;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i].colSpan > 1 || cells[i].rowSpan > 1) return false;
  }
  // Check extra rows in thead: allow <td> summary/TOTAL rows, block grouped <th> sub-header rows
  for (let r = 1; r < thead.rows.length; r++) {
    const row = thead.rows[r];
    for (let c = 0; c < row.cells.length; c++) {
      if (row.cells[c].tagName === "TH") return false;
    }
  }
  return true;
}

function getHeaderLabel(th: HTMLTableCellElement, origIdx: number): string {
  const explicit = th.dataset.sheetColLabel?.trim();
  if (explicit) return explicit;
  const txt = (th.textContent || "").replace(/\s+/g, " ").trim();
  if (txt) return txt.slice(0, 40);
  if (th.querySelector('input[type="checkbox"]') || th.querySelector("button svg")) return "선택";
  return `컬럼 ${origIdx + 1}`;
}

function isAuditInjectionAllowed(table: HTMLTableElement): boolean {
  const mode = table.dataset.sheetAudit;
  if (mode === "manual" || mode === "none") return false;
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return false;
  const firstRow = thead.rows[0];
  for (let i = 0; i < firstRow.cells.length; i++) {
    const cell = firstRow.cells[i];
    if (!cell.dataset.dsAuditCol) {
      const label = (cell.dataset.sheetColLabel || cell.textContent || "").replace(/\s+/g, " ").trim();
      if (label === "최초입력시간") return false;
    }
  }
  return true;
}

function getHeaderThRowCount(thead: HTMLTableSectionElement): number {
  let count = 0;
  for (let r = 0; r < thead.rows.length; r++) {
    const row = thead.rows[r];
    let hasTh = false;
    for (let c = 0; c < row.cells.length; c++) {
      if (row.cells[c].tagName === "TH") {
        hasTh = true;
        break;
      }
    }
    if (hasTh) count++;
    else break;
  }
  return Math.max(1, count);
}

function getBaseHeaderColSpanTotal(table: HTMLTableElement): number {
  const firstRow = table.tHead?.rows[0];
  if (!firstRow) return 0;
  let total = 0;
  for (let i = 0; i < firstRow.cells.length; i++) {
    const c = firstRow.cells[i];
    if (!c.dataset.dsAuditCol && !isRowNumCell(c)) total += c.colSpan || 1;
  }
  return total;
}

function getAllDataHeaderColSpanTotal(table: HTMLTableElement): number {
  const firstRow = table.tHead?.rows[0];
  if (!firstRow) return 0;
  let total = 0;
  for (let i = 0; i < firstRow.cells.length; i++) {
    const c = firstRow.cells[i];
    if (!isRowNumCell(c)) total += c.colSpan || 1;
  }
  return total;
}

function ensureAuditColumnsOnTable(table: HTMLTableElement): boolean {
  if (!isAuditInjectionAllowed(table)) return false;
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return false;

  const headerRow = thead.rows[0];
  const baseColTotal = getBaseHeaderColSpanTotal(table);
  if (baseColTotal < 2) return false;

  const thRowCount = getHeaderThRowCount(thead);
  const simple = isSimpleHeaderTable(table);

  // 1) thead 1행에 4개 감사 컬럼 <th> 주입
  if (!headerRow.querySelector('[data-ds-audit-col="createdAt"]')) {
    for (const spec of SHEET_AUDIT_FIELD_SPECS) {
      const th = document.createElement("th");
      th.dataset.dsAuditCol = spec.key;
      th.dataset.dsDefaultHidden = "true";
      th.dataset.sheetColLabel = spec.label;
      th.dataset.dsColHidden = "true";
      th.className = "px-2.5 py-2 text-left text-[11px] font-semibold whitespace-nowrap text-slate-500";
      th.textContent = spec.label;
      if (thRowCount > 1) {
        th.rowSpan = thRowCount;
      }
      headerRow.appendChild(th);
    }
  }

  // 2) thead 내 상단 요약(TOTAL) 행 (td 기반 행)에 빈 셀 4개 주입
  for (let r = thRowCount; r < thead.rows.length; r++) {
    const tr = thead.rows[r];
    if (tr.cells.length === 1 && tr.cells[0].colSpan >= 2 && !tr.cells[0].dataset.dsAuditCol && !isRowNumCell(tr.cells[0])) {
      continue;
    }
    if (!tr.querySelector('[data-ds-audit-col="createdAt"]')) {
      let rowSpanTotal = 0;
      for (let c = 0; c < tr.cells.length; c++) {
        if (!tr.cells[c].dataset.dsAuditCol && !isRowNumCell(tr.cells[c])) rowSpanTotal += tr.cells[c].colSpan || 1;
      }
      if (rowSpanTotal === baseColTotal) {
        const hadSpanTags = Array.from(tr.cells).some((c) => !isRowNumCell(c) && c.dataset.dsSpanStart !== undefined);
        let cursor = baseColTotal;
        for (const spec of SHEET_AUDIT_FIELD_SPECS) {
          const td = document.createElement("td");
          td.dataset.dsAuditCol = spec.key;
          td.dataset.dsColHidden = "true";
          if (hadSpanTags) {
            td.dataset.dsSpanStart = String(cursor++);
            td.dataset.dsSpanLen = "1";
          }
          td.className = "px-2 py-1 text-[11px] text-slate-400";
          tr.appendChild(td);
        }
      }
    }
  }

  // 3) colgroup 동기화
  const colgroup = table.querySelector(":scope > colgroup");
  if (colgroup && !colgroup.querySelector('[data-ds-audit-col="createdAt"]')) {
    const existingCols = Array.from(colgroup.querySelectorAll(":scope > col")).filter((c) => !isRowNumCell(c));
    if (existingCols.length === baseColTotal) {
      for (const spec of SHEET_AUDIT_FIELD_SPECS) {
        const colEl = document.createElement("col");
        colEl.dataset.dsAuditCol = spec.key;
        colEl.dataset.dsColHidden = "true";
        colEl.style.width = `${spec.defaultWidth}px`;
        colgroup.appendChild(colEl);
      }
    }
  }

  // 4) tbody 각 행에 4개 감사 셀 주입 및 값 동기화
  for (let b = 0; b < table.tBodies.length; b++) {
    const tbody = table.tBodies[b];
    for (let r = 0; r < tbody.rows.length; r++) {
      const tr = tbody.rows[r];
      // 단일 전체폭 빈 상태/로딩 배너 행은 제외
      if (tr.cells.length === 1 && tr.cells[0].colSpan >= 2 && !tr.cells[0].dataset.dsAuditCol && !isRowNumCell(tr.cells[0])) {
        continue;
      }

      const existingAuditCells = tr.querySelectorAll(":scope > [data-ds-audit-col]");
      let isNormalDataRow = true;

      if (existingAuditCells.length === 0) {
        let baseRowSpan = 0;
        let hasRowSpan = false;
        let hasColSpan = false;
        for (let c = 0; c < tr.cells.length; c++) {
          const cell = tr.cells[c];
          if (isRowNumCell(cell)) continue;
          if (cell.rowSpan > 1) hasRowSpan = true;
          if (cell.colSpan > 1) hasColSpan = true;
          baseRowSpan += cell.colSpan || 1;
        }
        if (hasRowSpan || baseRowSpan !== baseColTotal) {
          continue;
        }
        isNormalDataRow = !hasColSpan;
        for (const spec of SHEET_AUDIT_FIELD_SPECS) {
          const td = document.createElement("td");
          td.dataset.dsAuditCol = spec.key;
          td.dataset.dsColHidden = "true";
          if (!simple) {
            td.dataset.dsGroupedAudit = "true";
          }
          tr.appendChild(td);
        }
      } else {
        // 기존 셀이 있을 때 합계/소계 행 여부 확인
        for (let c = 0; c < tr.cells.length; c++) {
          const cell = tr.cells[c];
          if (!cell.dataset.dsAuditCol && !isRowNumCell(cell) && cell.colSpan > 1) {
            isNormalDataRow = false;
            break;
          }
        }
      }

      for (const spec of SHEET_AUDIT_FIELD_SPECS) {
        const td = tr.querySelector(`:scope > [data-ds-audit-col="${spec.key}"]`) as HTMLTableCellElement | null;
        if (!td) continue;
        if (!isNormalDataRow) {
          td.textContent = "";
          td.className = "px-2.5 py-1.5 text-[11px] text-slate-300";
          continue;
        }
        const rawVal = (tr.dataset[spec.datasetProp] || "").trim();
        const displayVal = rawVal || "-";
        if (td.textContent !== displayVal) {
          td.textContent = displayVal;
        }
        td.title = rawVal || `${spec.label} 정보 없음`;
        td.className = rawVal
          ? `px-2.5 py-1.5 whitespace-nowrap text-[11px] text-slate-500 border-l border-slate-100/70 ${spec.isTimestamp ? "font-mono" : ""}`
          : "px-2.5 py-1.5 whitespace-nowrap text-[11px] text-slate-300 border-l border-slate-100/70";
      }
    }
  }

  // 5) tfoot 요약 행에 빈 셀 4개 주입
  if (table.tFoot) {
    for (let r = 0; r < table.tFoot.rows.length; r++) {
      const tr = table.tFoot.rows[r];
      if (tr.cells.length === 1 && tr.cells[0].colSpan >= 2 && !tr.cells[0].dataset.dsAuditCol && !isRowNumCell(tr.cells[0])) {
        continue;
      }
      if (!tr.querySelector('[data-ds-audit-col="createdAt"]')) {
        let baseRowSpan = 0;
        for (let c = 0; c < tr.cells.length; c++) {
          if (!tr.cells[c].dataset.dsAuditCol && !isRowNumCell(tr.cells[c])) baseRowSpan += tr.cells[c].colSpan || 1;
        }
        if (baseRowSpan === baseColTotal) {
          for (const spec of SHEET_AUDIT_FIELD_SPECS) {
            const td = document.createElement("td");
            td.dataset.dsAuditCol = spec.key;
            td.dataset.dsColHidden = "true";
            td.className = "px-2 py-1 text-[11px] text-slate-400";
            tr.appendChild(td);
          }
        }
      }
    }
  }

  return true;
}

/**
 * 모든 전역 시트의 맨 앞(0번 고정 열)에 순번 열과 좌상단 톱니바퀴(⚙) 시트 기능 버튼을 주입한다.
 * 기존에 단순 숫자 No/순번 열이 첫 컬럼으로 중복 존재하는 경우 자동으로 기본 숨김 처리해 '1 | 1' 중복을 방지한다.
 */
function ensureRowNumberColumnOnTable(table: HTMLTableElement): boolean {
  if (table.dataset.sheetRownum === "none") return false;
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return false;

  const headerRow = thead.rows[0];
  const baseColTotal = getBaseHeaderColSpanTotal(table);
  const allDataColTotal = getAllDataHeaderColSpanTotal(table);
  if (baseColTotal < 2) return false;

  const thRowCount = getHeaderThRowCount(thead);

  // 0) 기존 첫 데이터 컬럼이 단순 숫자 'No'/'순번' 중복 컬럼이면 기본 숨김 처리 (체크박스/상태코드 행 제외)
  const dataHeaders = getDataHeaderCells(table).filter((c) => !c.dataset.dsAuditCol);
  if (dataHeaders.length >= 2 && isSimpleHeaderTable(table)) {
    const firstTh = dataHeaders[0];
    if (firstTh && !firstTh.dataset.dsDupRownumChecked) {
      const rawLabel = (firstTh.dataset.sheetColLabel || firstTh.textContent || "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
      const isNoLabel = rawLabel === "no" || rawLabel === "no." || rawLabel === "순번" || rawLabel === "#";
      if (isNoLabel && firstTh.colSpan === 1 && firstTh.rowSpan === 1 && !firstTh.querySelector("input, button")) {
        let checkedRows = 0;
        let allPlainInt = true;
        for (let b = 0; b < table.tBodies.length && allPlainInt; b++) {
          const tbody = table.tBodies[b];
          for (let r = 0; r < tbody.rows.length && checkedRows < 20; r++) {
            const tr = tbody.rows[r];
            const nonRn = Array.from(tr.cells).filter((c) => !isRowNumCell(c));
            if (nonRn.length < 2) continue;
            if (nonRn.some((c) => c.colSpan > 1 || c.rowSpan > 1)) continue;
            const c0 = nonRn[0];
            if (c0.querySelector("input, button, select, textarea")) {
              allPlainInt = false;
              break;
            }
            const txt = (c0.textContent || "").trim();
            if (!/^\d+$/.test(txt)) {
              allPlainInt = false;
              break;
            }
            checkedRows++;
          }
        }
        if (checkedRows > 0) {
          firstTh.dataset.dsDupRownumChecked = "true";
          if (allPlainInt) {
            firstTh.dataset.dsDefaultHidden = "true";
            firstTh.dataset.dsDupRownum = "true";
            // 테이블이 빈 상태로 먼저 마운트되어 캐시된 경우 기본 숨김이 즉시 반영되도록 갱신
            const cached = layoutCache.get(table);
            if (cached) {
              const dupOrig = Number(firstTh.dataset.dsColOrig ?? 0);
              if (!cached.hidden.includes(dupOrig)) {
                layoutCache.set(table, {
                  ...cached,
                  hidden: [...cached.hidden, dupOrig],
                });
              }
            }
          }
        }
      } else {
        firstTh.dataset.dsDupRownumChecked = "true";
      }
    }
  }

  // 1) thead 1행 맨 앞에 톱니바퀴(⚙) 코너 <th> 주입 및 고정
  let rnTh = headerRow.querySelector(':scope > [data-ds-rownum-col="true"]') as HTMLTableCellElement | null;
  if (!rnTh) {
    rnTh = document.createElement("th");
    rnTh.dataset.dsRownumCol = "true";
    rnTh.dataset.sheetColLabel = "순번";
    rnTh.style.width = `${ROWNUM_COL_WIDTH_PX}px`;
    rnTh.style.minWidth = `${ROWNUM_COL_WIDTH_PX}px`;
    rnTh.style.maxWidth = `${ROWNUM_COL_WIDTH_PX}px`;
    if (thRowCount > 1) {
      rnTh.rowSpan = thRowCount;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.dsCornerGear = "true";
    btn.title = "시트 기능 (검색 · 필터 · 정렬 · 분할 · 컬럼설정 · 초기화)";
    btn.setAttribute("aria-label", "시트 기능 메뉴 열기");
    btn.innerHTML = CORNER_GEAR_SVG;
    rnTh.appendChild(btn);
    headerRow.insertBefore(rnTh, headerRow.firstChild);
  } else if (headerRow.firstElementChild !== rnTh) {
    headerRow.insertBefore(rnTh, headerRow.firstChild);
  }

  // 2) thead 내 상단 요약(TOTAL) td 행 맨 앞에 빈 순번 셀 주입
  for (let r = thRowCount; r < thead.rows.length; r++) {
    const tr = thead.rows[r];
    if (tr.cells.length === 1 && tr.cells[0].colSpan >= 2 && !isRowNumCell(tr.cells[0])) {
      continue;
    }
    let rnTd = tr.querySelector(':scope > [data-ds-rownum-col="true"]') as HTMLTableCellElement | null;
    if (!rnTd) {
      let spanTotal = 0;
      for (let c = 0; c < tr.cells.length; c++) {
        if (!isRowNumCell(tr.cells[c])) spanTotal += tr.cells[c].colSpan || 1;
      }
      if (spanTotal === baseColTotal || spanTotal === allDataColTotal) {
        rnTd = document.createElement("td");
        rnTd.dataset.dsRownumCol = "true";
        rnTd.dataset.dsRownumKind = "blank";
        rnTd.style.width = `${ROWNUM_COL_WIDTH_PX}px`;
        rnTd.style.minWidth = `${ROWNUM_COL_WIDTH_PX}px`;
        rnTd.style.maxWidth = `${ROWNUM_COL_WIDTH_PX}px`;
        tr.insertBefore(rnTd, tr.firstChild);
      }
    } else if (tr.firstElementChild !== rnTd) {
      tr.insertBefore(rnTd, tr.firstChild);
    }
  }

  // 3) colgroup 맨 앞에 40px 순번 <col> 주입
  const colgroup = table.querySelector(":scope > colgroup");
  if (colgroup) {
    let rnCol = colgroup.querySelector(':scope > [data-ds-rownum-col="true"]') as HTMLTableColElement | null;
    if (!rnCol) {
      const existingDataCols = Array.from(colgroup.querySelectorAll(":scope > col")).filter((c) => !isRowNumCell(c));
      if (existingDataCols.length === baseColTotal || existingDataCols.length === allDataColTotal) {
        rnCol = document.createElement("col");
        rnCol.dataset.dsRownumCol = "true";
        rnCol.style.width = `${ROWNUM_COL_WIDTH_PX}px`;
        colgroup.insertBefore(rnCol, colgroup.firstChild);
      }
    } else if (colgroup.firstElementChild !== rnCol) {
      colgroup.insertBefore(rnCol, colgroup.firstChild);
    }
  }

  // 4) tbody 각 행 맨 앞에 순번 <td> 주입 (단일 전체폭 빈 상태/로딩 배너 행은 제외)
  for (let b = 0; b < table.tBodies.length; b++) {
    const tbody = table.tBodies[b];
    for (let r = 0; r < tbody.rows.length; r++) {
      const tr = tbody.rows[r];
      if (tr.cells.length === 1 && tr.cells[0].colSpan >= 2 && !isRowNumCell(tr.cells[0])) {
        continue;
      }
      let rnTd = tr.querySelector(':scope > [data-ds-rownum-col="true"]') as HTMLTableCellElement | null;
      if (!rnTd) {
        let spanTotal = 0;
        let hasRowSpan = false;
        for (let c = 0; c < tr.cells.length; c++) {
          const cell = tr.cells[c];
          if (isRowNumCell(cell)) continue;
          if (cell.rowSpan > 1) hasRowSpan = true;
          spanTotal += cell.colSpan || 1;
        }
        if (!hasRowSpan && (spanTotal === baseColTotal || spanTotal === allDataColTotal)) {
          rnTd = document.createElement("td");
          rnTd.dataset.dsRownumCol = "true";
          rnTd.style.width = `${ROWNUM_COL_WIDTH_PX}px`;
          rnTd.style.minWidth = `${ROWNUM_COL_WIDTH_PX}px`;
          rnTd.style.maxWidth = `${ROWNUM_COL_WIDTH_PX}px`;
          tr.insertBefore(rnTd, tr.firstChild);
        }
      } else if (tr.firstElementChild !== rnTd) {
        tr.insertBefore(rnTd, tr.firstChild);
      }
    }
  }

  // 5) tfoot 요약 행 맨 앞에 빈 순번 셀 주입
  if (table.tFoot) {
    for (let r = 0; r < table.tFoot.rows.length; r++) {
      const tr = table.tFoot.rows[r];
      if (tr.cells.length === 1 && tr.cells[0].colSpan >= 2 && !isRowNumCell(tr.cells[0])) {
        continue;
      }
      let rnTd = tr.querySelector(':scope > [data-ds-rownum-col="true"]') as HTMLTableCellElement | null;
      if (!rnTd) {
        let spanTotal = 0;
        for (let c = 0; c < tr.cells.length; c++) {
          if (!isRowNumCell(tr.cells[c])) spanTotal += tr.cells[c].colSpan || 1;
        }
        if (spanTotal === baseColTotal || spanTotal === allDataColTotal) {
          rnTd = document.createElement("td");
          rnTd.dataset.dsRownumCol = "true";
          rnTd.dataset.dsRownumKind = "blank";
          rnTd.style.width = `${ROWNUM_COL_WIDTH_PX}px`;
          rnTd.style.minWidth = `${ROWNUM_COL_WIDTH_PX}px`;
          rnTd.style.maxWidth = `${ROWNUM_COL_WIDTH_PX}px`;
          tr.insertBefore(rnTd, tr.firstChild);
        }
      } else if (tr.firstElementChild !== rnTd) {
        tr.insertBefore(rnTd, tr.firstChild);
      }
    }
  }

  return true;
}

/**
 * 표시 중인 일반 데이터 행에 1, 2, 3... 순번을 실시간으로 다시 매기고
 * 좌상단 톱니바퀴 버튼의 활성(필터/정렬/분할 적용 중) 상태를 동기화한다.
 */
function renumberTableRows(table: HTMLTableElement, isSplitActive = false) {
  let seq = 0;
  for (let b = 0; b < table.tBodies.length; b++) {
    const tbody = table.tBodies[b];
    for (let r = 0; r < tbody.rows.length; r++) {
      const tr = tbody.rows[r];
      const rnTd = tr.querySelector(':scope > [data-ds-rownum-col="true"]') as HTMLTableCellElement | null;
      if (!rnTd) continue;

      if (tr.dataset.dsRowFiltered === "true") {
        if (rnTd.textContent !== "") rnTd.textContent = "";
        rnTd.dataset.dsRownumKind = "blank";
        continue;
      }

      const nonRn = Array.from(tr.cells).filter((c) => !isRowNumCell(c));
      const isSpanned =
        nonRn.length <= 1 || nonRn.some((c) => c.colSpan > 1 || c.rowSpan > 1);
      if (isSpanned) {
        if (rnTd.textContent !== "") rnTd.textContent = "";
        rnTd.dataset.dsRownumKind = "blank";
        continue;
      }

      seq++;
      const label = String(seq);
      if (rnTd.textContent !== label) {
        rnTd.textContent = label;
      }
      rnTd.dataset.dsRownumKind = "seq";
    }
  }

  const gearBtn = table.tHead?.rows[0]?.querySelector(
    '[data-ds-corner-gear="true"]'
  ) as HTMLButtonElement | null;
  if (gearBtn) {
    const hasFilter = countActiveFilters(getTableFilterState(table)) > 0;
    const hasSort = getTableSortState(table) !== null;
    if (hasFilter || hasSort || isSplitActive) {
      gearBtn.dataset.dsCornerActive = "true";
    } else if (gearBtn.dataset.dsCornerActive) {
      delete gearBtn.dataset.dsCornerActive;
    }
  }
}

function getDefaultHiddenIndices(table: HTMLTableElement): number[] {
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return [];
  const cells = ensureHeaderOriginIndices(table);
  const res: number[] = [];
  for (const c of cells) {
    if (c.dataset.dsDefaultHidden === "true" && c.dataset.dsColOrig !== undefined) {
      res.push(Number(c.dataset.dsColOrig));
    }
  }
  return res.sort((a, b) => a - b);
}

function getAuditIndices(table: HTMLTableElement): number[] {
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return [];
  const cells = ensureHeaderOriginIndices(table);
  const res: number[] = [];
  for (const c of cells) {
    if (c.dataset.dsAuditCol && c.dataset.dsColOrig !== undefined) {
      res.push(Number(c.dataset.dsColOrig));
    }
  }
  return res.sort((a, b) => a - b);
}

function exportTableToCsv(table: HTMLTableElement) {
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return;

  const esc = (v: string) => `"${String(v ?? "").replace(/\r?\n/g, " ").replace(/"/g, '""').trim()}"`;
  const allHeaderCells = Array.from(thead.rows[0].cells);
  const skipDupIdxSet = new Set<number>();
  allHeaderCells.forEach((c, idx) => {
    if (c.dataset.dsDupRownum === "true" && c.dataset.dsColHidden === "true") {
      skipDupIdxSet.add(idx);
    }
  });
  const headerCells = allHeaderCells.filter((_, idx) => !skipDupIdxSet.has(idx));
  const headerLabels = headerCells.map((c, i) => getHeaderLabel(c, i));
  const hasAudit = headerCells.some((c) => Boolean(c.dataset.dsAuditCol));
  const auditLabels = SHEET_AUDIT_FIELD_SPECS.map((s) => s.label);
  const lines: string[] = [
    (hasAudit ? headerLabels : [...headerLabels, ...auditLabels]).map(esc).join(","),
  ];

  for (let b = 0; b < table.tBodies.length; b++) {
    const tbody = table.tBodies[b];
    for (let r = 0; r < tbody.rows.length; r++) {
      const tr = tbody.rows[r];
      if (tr.dataset.dsRowFiltered === "true") continue;
      if (tr.cells.length === 1 && tr.cells[0].colSpan >= 2) continue;
      const vals = Array.from(tr.cells)
        .filter((_, idx) => !skipDupIdxSet.has(idx))
        .map((cell) => extractTableCellText(cell));
      if (!hasAudit) {
        for (const spec of SHEET_AUDIT_FIELD_SPECS) {
          vals.push((tr.dataset[spec.datasetProp] || "").trim());
        }
      }
      lines.push(vals.map(esc).join(","));
    }
  }

  const screenHost = table.closest("[data-screen-code]") as HTMLElement | null;
  const scope = (screenHost?.dataset.screenCode || "sheet").replace(/[^a-zA-Z0-9_-]/g, "_");
  const today = new Date().toISOString().slice(0, 10);
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `DUKSAN_Portal_${scope}_${today}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * React가 동일 위치의 <table> DOM 노드를 viewMode 전환 등에 재사용하는 경우를 감지해
 * 이전 뷰모드의 캐시/인덱스를 깔끔하게 초기화한다.
 */
function reconcileReusedTableIfNeeded(table: HTMLTableElement) {
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return;
  const baseCells = Array.from(thead.rows[0].cells).filter(
    (c) => !c.dataset.dsAuditCol && !isRowNumCell(c)
  );
  const labelMultiset = baseCells
    .map((c, i) => getHeaderLabel(c, i))
    .sort()
    .join("\u0001");
  const prevSig = table.dataset.dsHeaderSetSig;
  if (prevSig && prevSig !== `${baseCells.length}:${labelMultiset}`) {
    // Table structure changed (e.g. viewMode switched on reused <table>)
    layoutCache.delete(table);
    filterStateMap.delete(table);
    filterStatsMap.delete(table);
    sortStateMap.delete(table);
    table.querySelectorAll("[data-ds-row-filtered]").forEach((el) => {
      delete (el as HTMLElement).dataset.dsRowFiltered;
    });
    table.querySelectorAll("[data-ds-col-filtered]").forEach((el) => {
      delete (el as HTMLElement).dataset.dsColFiltered;
    });
    table.querySelectorAll("[data-ds-col-sorted]").forEach((el) => {
      delete (el as HTMLElement).dataset.dsColSorted;
    });
    table.querySelectorAll("[data-ds-row-orig]").forEach((el) => {
      delete (el as HTMLElement).dataset.dsRowOrig;
    });
    delete table.dataset.dsSheetKey;
    delete table.dataset.dsSheetSig;
    delete table.dataset.dsCustomWidths;
    delete table.dataset.dsRowHeight;
    table.style.width = "";
    table.style.minWidth = "";
    table.style.maxWidth = "";
    table.style.removeProperty("--ds-row-h");
    const prevHost = scrollHostMap.get(table);
    if (prevHost?.dataset.dsScrollX === "true") {
      delete prevHost.dataset.dsScrollX;
    }
    scrollHostMap.delete(table);

    table.querySelectorAll("[data-ds-audit-col]").forEach((el) => el.remove());
    table.querySelectorAll("[data-ds-rownum-col]").forEach((el) => el.remove());

    table.querySelectorAll("th, td, col").forEach((el) => {
      const h = el as HTMLElement;
      delete h.dataset.dsColOrig;
      delete h.dataset.dsSpanStart;
      delete h.dataset.dsSpanLen;
      delete h.dataset.dsColHidden;
      delete h.dataset.dsDupRownum;
      delete h.dataset.dsDupRownumChecked;
      delete h.dataset.dsDefaultHidden;
      if (h.dataset.dsWidthApplied === "true") {
        h.style.width = "";
        h.style.minWidth = "";
        h.style.maxWidth = "";
        delete h.dataset.dsWidthApplied;
      }
      if (h.dataset.dsOrigColspan && (h.tagName === "TD" || h.tagName === "TH")) {
        (h as HTMLTableCellElement).colSpan = Number(h.dataset.dsOrigColspan);
        delete h.dataset.dsOrigColspan;
      }
    });
  }
  table.dataset.dsHeaderSetSig = `${baseCells.length}:${labelMultiset}`;
}

function ensureHeaderOriginIndices(table: HTMLTableElement): HTMLTableCellElement[] {
  reconcileReusedTableIfNeeded(table);
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return [];
  const cells = getDataHeaderCells(table);
  const used = new Set<number>();
  let anyTagged = false;

  for (const c of cells) {
    if (c.dataset.dsColOrig !== undefined) {
      anyTagged = true;
      used.add(Number(c.dataset.dsColOrig));
    }
  }

  if (!anyTagged) {
    cells.forEach((c, idx) => {
      c.dataset.dsColOrig = String(idx);
    });
  } else {
    let nextIdx = 0;
    for (const c of cells) {
      if (c.dataset.dsColOrig === undefined) {
        while (used.has(nextIdx)) nextIdx++;
        c.dataset.dsColOrig = String(nextIdx);
        used.add(nextIdx);
      }
    }
  }
  return cells;
}

function getTableStorageKey(table: HTMLTableElement): string {
  reconcileReusedTableIfNeeded(table);
  if (table.dataset.dsSheetKey) return table.dataset.dsSheetKey;
  if (table.dataset.sheetId) {
    const key = `${STORAGE_PREFIX}id:${table.dataset.sheetId}`;
    table.dataset.dsSheetKey = key;
    return key;
  }

  const screenHost = table.closest("[data-screen-code]") as HTMLElement | null;
  const scope = screenHost?.dataset.screenCode || (typeof window !== "undefined" ? window.location.pathname : "app");
  const cells = ensureHeaderOriginIndices(table).filter((c) => !c.dataset.dsAuditCol);
  const sortedByOrig = [...cells].sort(
    (a, b) => Number(a.dataset.dsColOrig ?? 0) - Number(b.dataset.dsColOrig ?? 0)
  );
  const sig = sortedByOrig.map((c, idx) => getHeaderLabel(c, idx)).join("|");
  const sigHash = djb2Hash(sig);

  let dupIdx = 0;
  const root = screenHost || document.body;
  const allTables = root.querySelectorAll("table");
  for (let i = 0; i < allTables.length; i++) {
    const t = allTables[i] as HTMLTableElement;
    if (t === table) break;
    if (t.dataset.dsSheetSig === `${scope}:${sigHash}`) {
      dupIdx++;
    }
  }

  table.dataset.dsSheetSig = `${scope}:${sigHash}`;
  const key = `${STORAGE_PREFIX}${scope}:${sigHash}${dupIdx > 0 ? `_${dupIdx}` : ""}`;
  table.dataset.dsSheetKey = key;
  return key;
}

function createDefaultLayout(colCount: number, defaultHidden: number[] = []): StoredTableLayout {
  return {
    order: Array.from({ length: colCount }, (_, i) => i),
    widths: {},
    hidden: [...defaultHidden],
    rowHeight: null,
    knownCount: colCount,
    showAuditInGrouped: false,
  };
}

function normalizeLayout(
  raw: Partial<StoredTableLayout> | null | undefined,
  colCount: number,
  defaultHidden: number[] = []
): StoredTableLayout {
  const def = createDefaultLayout(colCount, defaultHidden);
  if (!raw || typeof raw !== "object") return def;

  let order = def.order;
  const knownBefore =
    typeof raw.knownCount === "number" && Number.isInteger(raw.knownCount)
      ? raw.knownCount
      : Array.isArray(raw.order)
      ? raw.order.length
      : colCount;

  if (Array.isArray(raw.order)) {
    const valid = raw.order.filter(
      (n): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < colCount
    );
    const seen = new Set<number>();
    const dedup: number[] = [];
    for (const n of valid) {
      if (!seen.has(n)) {
        seen.add(n);
        dedup.push(n);
      }
    }
    for (let i = 0; i < colCount; i++) {
      if (!seen.has(i)) dedup.push(i);
    }
    order = dedup;
  }

  const widths: Record<number, number> = {};
  if (raw.widths && typeof raw.widths === "object") {
    for (const [k, v] of Object.entries(raw.widths)) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx >= 0 && idx < colCount && typeof v === "number" && Number.isFinite(v)) {
        widths[idx] = Math.max(32, Math.min(1200, Math.round(v)));
      }
    }
  }

  let hidden: number[] = [...defaultHidden];
  if (Array.isArray(raw.hidden)) {
    const validHidden = Array.from(
      new Set(
        raw.hidden.filter(
          (n): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < colCount
        )
      )
    );
    // 기존 저장 레이아웃보다 컬럼이 새로 늘어난 경우(4개 감사 컬럼 주입), 신규 defaultHidden은 기본 숨김 유지
    if (knownBefore < colCount && defaultHidden.length > 0) {
      for (const idx of defaultHidden) {
        if (idx >= knownBefore && !validHidden.includes(idx)) {
          validHidden.push(idx);
        }
      }
    }
    if (validHidden.length < colCount) {
      hidden = validHidden;
    }
  }

  const rowHeight =
    typeof raw.rowHeight === "number" && Number.isFinite(raw.rowHeight)
      ? Math.max(22, Math.min(120, Math.round(raw.rowHeight)))
      : null;

  return {
    order,
    widths,
    hidden,
    rowHeight,
    knownCount: colCount,
    showAuditInGrouped: Boolean(raw.showAuditInGrouped),
  };
}

function isLayoutCustomized(
  layout: StoredTableLayout,
  colCount: number,
  defaultHidden: number[] = []
): boolean {
  if (layout.rowHeight !== null) return true;
  if (layout.showAuditInGrouped) return true;
  if (
    layout.hidden.length !== defaultHidden.length ||
    layout.hidden.some((idx) => !defaultHidden.includes(idx))
  ) {
    return true;
  }
  if (Object.keys(layout.widths).length > 0) return true;
  if (layout.order.length === colCount && layout.order.some((v, i) => v !== i)) return true;
  return false;
}

function loadTableLayout(table: HTMLTableElement): StoredTableLayout {
  reconcileReusedTableIfNeeded(table);
  ensureAuditColumnsOnTable(table);
  ensureRowNumberColumnOnTable(table);
  const colCount = getDataHeaderCells(table).length;
  const defaultHidden = getDefaultHiddenIndices(table);
  const cached = layoutCache.get(table);
  if (cached) {
    const norm = normalizeLayout(cached, colCount, defaultHidden);
    layoutCache.set(table, norm);
    return norm;
  }
  const key = getTableStorageKey(table);
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredTableLayout>;
      const norm = normalizeLayout(parsed, colCount, defaultHidden);
      layoutCache.set(table, norm);
      return norm;
    }
  } catch {}
  const def = createDefaultLayout(colCount, defaultHidden);
  layoutCache.set(table, def);
  return def;
}

function saveTableLayout(table: HTMLTableElement, layout: StoredTableLayout) {
  const colCount = getDataHeaderCells(table).length;
  const defaultHidden = getDefaultHiddenIndices(table);
  const norm = normalizeLayout(layout, colCount, defaultHidden);
  layoutCache.set(table, norm);
  const key = getTableStorageKey(table);
  try {
    if (!isLayoutCustomized(norm, colCount, defaultHidden)) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(norm));
    }
  } catch {}
}

/**
 * 상단 고정 TOTAL 요약 행 등에서 colSpan > 1 그룹을 찾아 반환한다.
 * 컬럼 이동 시 병합 그룹이 반으로 쪼개져 숫자 합계가 밀리는 현상을 방지하는 데 사용한다.
 */
function getMergedSummarySpans(table: HTMLTableElement): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = [];
  const thead = table.tHead;
  if (!thead || thead.rows.length <= 1) return spans;
  for (let r = 1; r < thead.rows.length; r++) {
    const tr = thead.rows[r];
    let cursor = 0;
    for (let c = 0; c < tr.cells.length; c++) {
      const cell = tr.cells[c];
      if (isRowNumCell(cell)) continue;
      const start = cell.dataset.dsSpanStart !== undefined ? Number(cell.dataset.dsSpanStart) : cursor;
      const len = cell.dataset.dsSpanLen !== undefined ? Number(cell.dataset.dsSpanLen) : cell.colSpan;
      if (len > 1) {
        spans.push({ start, end: start + len - 1 });
      }
      cursor = start + len;
    }
  }
  return spans;
}

/**
 * 컬럼 순서 변경 시 상단 TOTAL 병합 그룹([start..end]) 내부로 외부 컬럼이 끼어들지 않도록
 * 가장 가까운 그룹 경계로 자연스럽게 스냅한다.
 */
function computeSafeColumnOrder(
  table: HTMLTableElement,
  prevOrder: number[],
  fromOrigIdx: number,
  targetOrigIdx: number,
  insertAfter: boolean
): number[] {
  const nextOrder = prevOrder.filter((idx) => idx !== fromOrigIdx);
  const targetPos = nextOrder.indexOf(targetOrigIdx);
  if (targetPos === -1) return prevOrder;
  let insertAt = insertAfter ? targetPos + 1 : targetPos;

  const spans = getMergedSummarySpans(table);
  for (const sp of spans) {
    const fromInSpan = fromOrigIdx >= sp.start && fromOrigIdx <= sp.end;
    const spanPositions: number[] = [];
    for (let i = 0; i < nextOrder.length; i++) {
      if (nextOrder[i] >= sp.start && nextOrder[i] <= sp.end) {
        spanPositions.push(i);
      }
    }
    if (spanPositions.length === 0) continue;
    const minPos = spanPositions[0];
    const maxPos = spanPositions[spanPositions.length - 1];

    if (!fromInSpan) {
      // External column trying to drop strictly inside [minPos+1 .. maxPos] -> snap to nearest edge
      if (insertAt > minPos && insertAt <= maxPos) {
        insertAt = insertAt - minPos <= maxPos + 1 - insertAt ? minPos : maxPos + 1;
      }
    } else {
      // Member of merged span stays within the contiguous merged block
      if (insertAt < minPos) insertAt = minPos;
      if (insertAt > maxPos + 1) insertAt = maxPos + 1;
    }
  }

  nextOrder.splice(insertAt, 0, fromOrigIdx);
  return nextOrder;
}

function getVisibleTableRect(table: HTMLTableElement): DOMRect {
  const rect = table.getBoundingClientRect();
  let left = rect.left;
  let top = rect.top;
  let right = rect.right;
  let bottom = rect.bottom;

  let p = table.parentElement;
  while (p && p !== document.body) {
    const style = window.getComputedStyle(p);
    if (
      style.overflow !== "visible" ||
      style.overflowX !== "visible" ||
      style.overflowY !== "visible"
    ) {
      const pr = p.getBoundingClientRect();
      left = Math.max(left, pr.left);
      top = Math.max(top, pr.top);
      right = Math.min(right, pr.right);
      bottom = Math.min(bottom, pr.bottom);
    }
    p = p.parentElement;
  }

  left = Math.max(0, left);
  top = Math.max(0, top);
  right = Math.min(window.innerWidth, right);
  bottom = Math.min(window.innerHeight, bottom);

  return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
}

function findScrollHost(table: HTMLTableElement): HTMLElement | null {
  let cur: HTMLElement | null = table.parentElement;
  let fallback: HTMLElement | null = table.parentElement;
  for (let depth = 0; depth < 3 && cur && cur !== document.body; depth++) {
    if (cur.dataset.screenCode) break;
    const st = window.getComputedStyle(cur);
    if (st.overflowX === "hidden" || st.overflowX === "auto" || st.overflowX === "scroll") {
      return cur;
    }
    cur = cur.parentElement;
  }
  return fallback;
}

function getColumnsInfo(table: HTMLTableElement, layout: StoredTableLayout): ColumnInfo[] {
  const headerCells = ensureHeaderOriginIndices(table);
  const byOrig = new Map<number, HTMLTableCellElement>();
  headerCells.forEach((c) => byOrig.set(Number(c.dataset.dsColOrig ?? 0), c));
  const hiddenSet = new Set(layout.hidden);

  return layout.order
    .filter((origIdx) => byOrig.has(origIdx))
    .map((origIdx) => {
      const th = byOrig.get(origIdx)!;
      const measured = Math.round(th.getBoundingClientRect().width);
      return {
        origIdx,
        label: getHeaderLabel(th, origIdx),
        width: layout.widths[origIdx] ?? (measured > 0 ? measured : 100),
        hidden: hiddenSet.has(origIdx),
      };
    });
}

function isInteractiveElement(el: HTMLElement | null, stopAt: HTMLElement): boolean {
  let cur: HTMLElement | null = el;
  while (cur && cur !== stopAt) {
    const tag = cur.tagName;
    if (
      tag === "INPUT" ||
      tag === "BUTTON" ||
      tag === "SELECT" ||
      tag === "TEXTAREA" ||
      tag === "A" ||
      tag === "LABEL"
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

/**
 * 헤더 셀 경계선(현재 th 우측 7px 또는 다음 th 좌측 4px) 히트 테스트
 * -> 리사이즈 대상이 되는 th를 반환
 */
function hitTestHeaderResizeTarget(
  th: HTMLTableCellElement,
  clientX: number
): HTMLTableCellElement | null {
  if (isRowNumCell(th)) return null;
  const rect = th.getBoundingClientRect();
  const distRight = rect.right - clientX;
  if (distRight <= COL_RESIZE_RIGHT_PX && distRight >= -3) {
    return th;
  }
  const distLeft = clientX - rect.left;
  if (distLeft >= 0 && distLeft <= COL_RESIZE_LEFT_SPILL_PX) {
    // Look for previous visible th in the same row
    let prev = th.previousElementSibling as HTMLTableCellElement | null;
    while (prev && prev.dataset.dsColHidden === "true") {
      prev = prev.previousElementSibling as HTMLTableCellElement | null;
    }
    if (prev && prev.tagName === "TH" && !isRowNumCell(prev)) {
      return prev;
    }
  }
  return null;
}

export function GlobalTableSheetEnhancer() {
  const [mounted, setMounted] = useState(false);
  const [hoverPill, setHoverPill] = useState<HoverPillState | null>(null);
  const [headerFilterTrigger, setHeaderFilterTrigger] = useState<HeaderFilterTriggerState | null>(null);
  const [filterPopover, setFilterPopover] = useState<FilterPopoverState | null>(null);
  const [filterVersion, setFilterVersion] = useState(0);
  const [splitState, setSplitState] = useState<{ table: HTMLTableElement; mode: SheetSplitMode } | null>(null);
  const [splitMenu, setSplitMenu] = useState<{ table: HTMLTableElement; top: number; left: number } | null>(null);
  const [cornerMenu, setCornerMenu] = useState<{ table: HTMLTableElement; top: number; left: number } | null>(null);
  const [groupModal, setGroupModal] = useState<{
    table: HTMLTableElement;
    storageKey: string;
    config: SheetGroupConfig;
    savedViews: SheetSavedViewPreset[];
  } | null>(null);
  const [activeGroupView, setActiveGroupView] = useState<{
    table: HTMLTableElement;
    storageKey: string;
    config: SheetGroupConfig;
  } | null>(null);
  const [searchBar, setSearchBar] = useState<{ table: HTMLTableElement; colId: string } | null>(null);
  const [popoverTable, setPopoverTable] = useState<HTMLTableElement | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number } | null>(null);
  const [popoverVersion, setPopoverVersion] = useState(0);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [guideLine, setGuideLine] = useState<GuideLineState>(null);
  const [popoverDragOrig, setPopoverDragOrig] = useState<number | null>(null);
  const [popoverDragOverOrig, setPopoverDragOverOrig] = useState<number | null>(null);

  const isApplyingRef = useRef(false);
  const hidePillTimerRef = useRef<number | null>(null);
  const hoverPillRef = useRef<HoverPillState | null>(null);
  const popoverTableRef = useRef<HTMLTableElement | null>(null);
  const filterPopoverRef = useRef<FilterPopoverState | null>(null);
  const splitStateRef = useRef<{ table: HTMLTableElement; mode: SheetSplitMode } | null>(null);
  const activeGroupViewRef = useRef<{
    table: HTMLTableElement;
    storageKey: string;
    config: SheetGroupConfig;
  } | null>(null);
  hoverPillRef.current = hoverPill;
  popoverTableRef.current = popoverTable;
  filterPopoverRef.current = filterPopover;
  splitStateRef.current = splitState;
  activeGroupViewRef.current = activeGroupView;

  const lastHoverEdgeElRef = useRef<HTMLElement | null>(null);

  const clearEdgeHoverAttr = useCallback(() => {
    if (lastHoverEdgeElRef.current) {
      delete lastHoverEdgeElRef.current.dataset.dsResizeHover;
      lastHoverEdgeElRef.current = null;
    }
  }, []);

  const applyLayoutToTable = useCallback((table: HTMLTableElement, layout?: StoredTableLayout) => {
    if (!isEnhanceableTable(table)) return;

    isApplyingRef.current = true;
    try {
      reconcileReusedTableIfNeeded(table);
      ensureAuditColumnsOnTable(table);
      ensureRowNumberColumnOnTable(table);
      const activeLayout = layout ?? loadTableLayout(table);
      const simple = isSimpleHeaderTable(table);
      const headerCells = ensureHeaderOriginIndices(table);
      const colCount = headerCells.length;
      if (colCount < 2) return;

      const defaultHidden = getDefaultHiddenIndices(table);
      const norm = normalizeLayout(activeLayout, colCount, defaultHidden);
      layoutCache.set(table, norm);

      table.dataset.dsSheetActive = "true";

      // 1. Row height
      if (norm.rowHeight !== null) {
        table.dataset.dsRowHeight = "custom";
        table.style.setProperty("--ds-row-h", `${norm.rowHeight}px`);
      } else if (table.dataset.dsRowHeight === "custom") {
        delete table.dataset.dsRowHeight;
        table.style.removeProperty("--ds-row-h");
      }

      if (!simple) {
        // 다단 병합 헤더 테이블도 4개 감사 컬럼 표시/숨김 제어 지원
        const showAudit = Boolean(norm.showAuditInGrouped);
        table.querySelectorAll("[data-ds-audit-col]").forEach((el) => {
          const h = el as HTMLElement;
          if (showAudit) {
            delete h.dataset.dsColHidden;
          } else {
            h.dataset.dsColHidden = "true";
          }
        });
        applyFiltersToTable(table);
        applySortToTable(table);
        renumberTableRows(table, splitStateRef.current?.table === table);
        return;
      }

      const hiddenSet = new Set(norm.hidden);
      const visibleCount = Math.max(1, colCount - hiddenSet.size);
      const hasCustomWidths = Object.keys(norm.widths).length > 0;
      const hasRn = hasRowNumColumn(table);

      // Map origColIdx -> visible display position (0..visibleCount-1)
      const orderPosByOrig = new Map<number, number>();
      norm.order.forEach((origIdx, pos) => orderPosByOrig.set(origIdx, pos));

      const syncSpannedSummaryRow = (tr: HTMLTableRowElement) => {
        const allCells = Array.from(tr.cells);
        const rnCell = allCells.find((c) => isRowNumCell(c)) ?? null;
        const cells = allCells.filter((c) => !isRowNumCell(c));
        // Skip rows with rowSpan > 1
        if (cells.some((c) => c.rowSpan > 1)) return;

        // Tag original span [start, len] on first encounter
        const anyTagged = cells.some((c) => c.dataset.dsSpanStart !== undefined);
        if (!anyTagged) {
          let cursor = 0;
          for (const c of cells) {
            c.dataset.dsSpanStart = String(cursor);
            c.dataset.dsSpanLen = String(c.colSpan);
            cursor += c.colSpan;
          }
          if (cursor !== colCount) {
            // Span doesn't match header colCount — clear tags and skip safely
            cells.forEach((c) => {
              delete c.dataset.dsSpanStart;
              delete c.dataset.dsSpanLen;
            });
            return;
          }
        }

        // Compute visible member positions for each cell
        type CellMeta = {
          cell: HTMLTableCellElement;
          start: number;
          len: number;
          visiblePositions: number[];
          minPos: number;
        };
        const metas: CellMeta[] = cells.map((cell) => {
          const start = Number(cell.dataset.dsSpanStart ?? 0);
          const len = Number(cell.dataset.dsSpanLen ?? 1);
          const visPos: number[] = [];
          for (let col = start; col < start + len; col++) {
            if (!hiddenSet.has(col)) {
              const p = orderPosByOrig.get(col);
              if (p !== undefined) visPos.push(p);
            }
          }
          visPos.sort((a, b) => a - b);
          return {
            cell,
            start,
            len,
            visiblePositions: visPos,
            minPos: visPos.length > 0 ? visPos[0] : 999999 + start,
          };
        });

        // Update visibility, colSpan, and widths
        for (const m of metas) {
          if (m.visiblePositions.length === 0) {
            m.cell.dataset.dsColHidden = "true";
          } else {
            if (m.cell.dataset.dsColHidden) delete m.cell.dataset.dsColHidden;
            if (m.len > 1 || m.cell.colSpan !== m.visiblePositions.length) {
              m.cell.colSpan = m.visiblePositions.length;
            }
          }

          if (m.len === 1) {
            if (hasCustomWidths && norm.widths[m.start]) {
              const px = `${norm.widths[m.start]}px`;
              m.cell.style.width = px;
              m.cell.style.minWidth = px;
              m.cell.style.maxWidth = px;
              m.cell.dataset.dsWidthApplied = "true";
            } else if (m.cell.dataset.dsWidthApplied === "true") {
              m.cell.style.width = "";
              m.cell.style.minWidth = "";
              m.cell.style.maxWidth = "";
              delete m.cell.dataset.dsWidthApplied;
            }
          } else if (m.cell.dataset.dsWidthApplied === "true") {
            m.cell.style.width = "";
            m.cell.style.minWidth = "";
            m.cell.style.maxWidth = "";
            delete m.cell.dataset.dsWidthApplied;
          }
        }

        // Reorder summary cells to match current column order
        const sorted = [...metas].sort((a, b) => a.minPos - b.minPos);
        let needsReorder = false;
        for (let i = 0; i < sorted.length; i++) {
          if (cells[i] !== sorted[i].cell) {
            needsReorder = true;
            break;
          }
        }
        if (needsReorder) {
          for (const m of sorted) {
            tr.appendChild(m.cell);
          }
        }
        if (rnCell && tr.firstElementChild !== rnCell) {
          tr.insertBefore(rnCell, tr.firstChild);
        }
      };

      const syncRow = (tr: HTMLTableRowElement) => {
        // Single full-width empty/banner cell
        if (tr.cells.length === 1 && tr.cells[0].colSpan >= 2 && !isRowNumCell(tr.cells[0])) {
          const td = tr.cells[0];
          if (!td.dataset.dsOrigColspan) {
            td.dataset.dsOrigColspan = String(td.colSpan);
          }
          const baseSpan = hiddenSet.size > 0 ? visibleCount : Number(td.dataset.dsOrigColspan);
          td.colSpan = baseSpan + (hasRn ? 1 : 0);
          return;
        }

        const allCells = Array.from(tr.cells);
        const rnCell = allCells.find((c) => isRowNumCell(c)) ?? null;
        const cells = allCells.filter((c) => !isRowNumCell(c));

        // Row with colSpan > 1 (e.g. sticky TOTAL row in thead/tfoot or subtotal row in tbody)
        let hasSpan = cells.length !== colCount;
        if (!hasSpan) {
          for (let i = 0; i < cells.length; i++) {
            if (cells[i].colSpan > 1 || cells[i].rowSpan > 1) {
              hasSpan = true;
              break;
            }
          }
        }
        if (hasSpan) {
          syncSpannedSummaryRow(tr);
          return;
        }

        let anyTagged = false;
        for (const c of cells) {
          if (c.dataset.dsColOrig !== undefined) {
            anyTagged = true;
            break;
          }
        }
        if (!anyTagged) {
          cells.forEach((c, i) => {
            c.dataset.dsColOrig = String(i);
          });
        }

        const byOrig = new Map<number, HTMLTableCellElement>();
        for (const c of cells) {
          byOrig.set(Number(c.dataset.dsColOrig ?? 0), c);
        }

        let needsReorder = false;
        for (let i = 0; i < norm.order.length; i++) {
          if (Number(cells[i]?.dataset.dsColOrig) !== norm.order[i]) {
            needsReorder = true;
            break;
          }
        }
        if (needsReorder && byOrig.size === colCount) {
          for (const origIdx of norm.order) {
            const cell = byOrig.get(origIdx);
            if (cell) tr.appendChild(cell);
          }
        }
        if (rnCell && tr.firstElementChild !== rnCell) {
          tr.insertBefore(rnCell, tr.firstChild);
        }

        for (const [origIdx, cell] of byOrig.entries()) {
          if (hiddenSet.has(origIdx)) {
            cell.dataset.dsColHidden = "true";
          } else if (cell.dataset.dsColHidden) {
            delete cell.dataset.dsColHidden;
          }

          if (hasCustomWidths && norm.widths[origIdx]) {
            const px = `${norm.widths[origIdx]}px`;
            cell.style.width = px;
            cell.style.minWidth = px;
            cell.style.maxWidth = px;
            cell.dataset.dsWidthApplied = "true";
          } else if (cell.dataset.dsWidthApplied === "true") {
            cell.style.width = "";
            cell.style.minWidth = "";
            cell.style.maxWidth = "";
            delete cell.dataset.dsWidthApplied;
          }
        }
      };

      // Sync colgroup if present and matching colCount
      const colgroup = table.querySelector(":scope > colgroup");
      if (colgroup) {
        const allCols = Array.from(colgroup.querySelectorAll(":scope > col")) as HTMLTableColElement[];
        const rnCol = allCols.find((c) => isRowNumCell(c)) ?? null;
        const cols = allCols.filter((c) => !isRowNumCell(c));
        if (cols.length === colCount) {
          if (!cols.some((c) => c.dataset.dsColOrig !== undefined)) {
            cols.forEach((c, i) => (c.dataset.dsColOrig = String(i)));
          }
          const colByOrig = new Map<number, HTMLTableColElement>();
          cols.forEach((c) => colByOrig.set(Number(c.dataset.dsColOrig ?? 0), c));

          let needsColReorder = false;
          for (let i = 0; i < norm.order.length; i++) {
            if (Number(cols[i]?.dataset.dsColOrig) !== norm.order[i]) {
              needsColReorder = true;
              break;
            }
          }
          if (needsColReorder && colByOrig.size === colCount) {
            for (const origIdx of norm.order) {
              const colEl = colByOrig.get(origIdx);
              if (colEl) colgroup.appendChild(colEl);
            }
          }
          if (rnCol && colgroup.firstElementChild !== rnCol) {
            colgroup.insertBefore(rnCol, colgroup.firstChild);
          }
          for (const [origIdx, colEl] of colByOrig.entries()) {
            if (hiddenSet.has(origIdx)) {
              colEl.dataset.dsColHidden = "true";
            } else if (colEl.dataset.dsColHidden) {
              delete colEl.dataset.dsColHidden;
            }
            if (hasCustomWidths && norm.widths[origIdx]) {
              colEl.style.width = `${norm.widths[origIdx]}px`;
              colEl.dataset.dsWidthApplied = "true";
            } else if (colEl.dataset.dsWidthApplied === "true") {
              colEl.style.width = "";
              delete colEl.dataset.dsWidthApplied;
            }
          }
        }
      }

      if (table.tHead) {
        for (let i = 0; i < table.tHead.rows.length; i++) {
          syncRow(table.tHead.rows[i]);
        }
      }
      for (let b = 0; b < table.tBodies.length; b++) {
        const tbody = table.tBodies[b];
        for (let i = 0; i < tbody.rows.length; i++) {
          syncRow(tbody.rows[i]);
        }
      }
      if (table.tFoot) {
        for (let i = 0; i < table.tFoot.rows.length; i++) {
          syncRow(table.tFoot.rows[i]);
        }
      }

      // Table width & scroll container:
      // Use exact totalW (width = minWidth = maxWidth = totalW) so narrowing columns genuinely shrinks them
      // and widening columns smoothly enables horizontal scrolling.
      if (hasCustomWidths) {
        let totalW = hasRn ? ROWNUM_COL_WIDTH_PX : 0;
        for (const origIdx of norm.order) {
          if (!hiddenSet.has(origIdx)) {
            totalW += norm.widths[origIdx] ?? 100;
          }
        }
        table.dataset.dsCustomWidths = "true";
        table.style.width = `${totalW}px`;
        table.style.minWidth = `${totalW}px`;
        table.style.maxWidth = `${totalW}px`;
        const host = findScrollHost(table);
        if (host) {
          host.dataset.dsScrollX = "true";
          scrollHostMap.set(table, host);
        }
      } else if (table.dataset.dsCustomWidths === "true") {
        delete table.dataset.dsCustomWidths;
        table.style.width = "";
        table.style.minWidth = "";
        table.style.maxWidth = "";
        const host = scrollHostMap.get(table) || table.parentElement;
        if (host?.dataset.dsScrollX === "true") {
          delete host.dataset.dsScrollX;
        }
        scrollHostMap.delete(table);
      }
      applyFiltersToTable(table);
      applySortToTable(table);
      renumberTableRows(table, splitStateRef.current?.table === table);
    } finally {
      isApplyingRef.current = false;
    }
  }, []);

  const refreshPillForTable = useCallback((table: HTMLTableElement) => {
    if (!isEnhanceableTable(table) || window.innerWidth < 768) {
      setHoverPill(null);
      return;
    }
    const visRect = getVisibleTableRect(table);
    if (visRect.width < 120 || visRect.height < 32) {
      setHoverPill(null);
      return;
    }
    const layout = loadTableLayout(table);
    const colCount = getDataHeaderCells(table).length;
    const defaultHidden = getDefaultHiddenIndices(table);
    const defaultHiddenSet = new Set(defaultHidden);
    const userHiddenCount = layout.hidden.filter((idx) => !defaultHiddenSet.has(idx)).length;
    const fState = getTableFilterState(table);
    const activeFilterCount = countActiveFilters(fState);
    const fStats = filterStatsMap.get(table) ?? applyFiltersToTable(table);
    const sState = getTableSortState(table);
    const sortColLabel = sState
      ? getFilterableColumnsForTable(table).find((c) => c.id === sState.colId)?.label ?? null
      : null;
    const top = visRect.top >= 34 ? visRect.top - 25 : visRect.top + 4;
    const right = Math.max(8, window.innerWidth - visRect.right + 4);
    setHoverPill({
      table,
      top,
      right,
      hiddenCount: userHiddenCount,
      isCustomized: isLayoutCustomized(layout, colCount, defaultHidden),
      isSimpleHeader: isSimpleHeaderTable(table),
      activeFilterCount,
      visibleRows: fStats.visible,
      totalRows: fStats.total,
      sortLabel: sortColLabel,
      sortDirection: sState?.direction ?? null,
    });
  }, []);

  const openFilterPopoverForTable = useCallback(
    (table: HTMLTableElement, colId?: string, anchorX?: number, anchorY?: number) => {
      if (!isEnhanceableTable(table)) return;
      applyLayoutToTable(table);
      const cols = getFilterableColumnsForTable(table);
      if (cols.length === 0) return;
      const targetColId =
        colId && cols.some((c) => c.id === colId)
          ? colId
          : cols.find((c) => c.th?.dataset.dsColHidden !== "true")?.id ?? cols[0].id;
      const visRect = getVisibleTableRect(table);
      const popW = 344;
      const popH = 470;
      const rawLeft = anchorX !== undefined ? anchorX : visRect.right - popW;
      const rawTop = anchorY !== undefined ? anchorY : visRect.top + 6;
      const left = Math.max(8, Math.min(window.innerWidth - popW - 8, rawLeft));
      const top = Math.max(8, Math.min(window.innerHeight - popH - 8, rawTop));
      setPopoverTable(null);
      setContextMenu(null);
      setFilterPopover({ table, colId: targetColId, top, left });
      setFilterVersion((v) => v + 1);
    },
    [applyLayoutToTable]
  );

  const updateTableFilterState = useCallback(
    (table: HTMLTableElement, updater: (prev: SheetFilterState) => SheetFilterState) => {
      const prev = getTableFilterState(table);
      const next = updater(prev);
      if (countActiveFilters(next) === 0) {
        filterStateMap.delete(table);
      } else {
        filterStateMap.set(table, next);
      }
      isApplyingRef.current = true;
      try {
        applyFiltersToTable(table);
        renumberTableRows(table, splitStateRef.current?.table === table);
      } finally {
        isApplyingRef.current = false;
      }
      refreshPillForTable(table);
      setFilterVersion((v) => v + 1);
    },
    [refreshPillForTable]
  );

  const updateTableSortState = useCallback(
    (table: HTMLTableElement, next: SheetSortState) => {
      if (!next) {
        sortStateMap.delete(table);
      } else {
        sortStateMap.set(table, next);
      }
      isApplyingRef.current = true;
      try {
        applySortToTable(table);
        renumberTableRows(table, splitStateRef.current?.table === table);
      } finally {
        isApplyingRef.current = false;
      }
      refreshPillForTable(table);
      setFilterVersion((v) => v + 1);
    },
    [refreshPillForTable]
  );

  const openPopoverForTable = useCallback((table: HTMLTableElement, anchorX?: number, anchorY?: number) => {
    if (!isEnhanceableTable(table)) return;
    const visRect = getVisibleTableRect(table);
    const popW = 320;
    const popH = 440;
    const rawLeft = anchorX !== undefined ? anchorX : visRect.right - popW;
    const rawTop = anchorY !== undefined ? anchorY : visRect.top + 6;
    const left = Math.max(8, Math.min(window.innerWidth - popW - 8, rawLeft));
    const top = Math.max(8, Math.min(window.innerHeight - popH - 8, rawTop));
    setPopoverPos({ top, left });
    setPopoverTable(table);
    setPopoverVersion((v) => v + 1);
    setContextMenu(null);
  }, []);

  const updateTableLayout = useCallback(
    (table: HTMLTableElement, updater: (prev: StoredTableLayout) => StoredTableLayout) => {
      const prev = loadTableLayout(table);
      const next = updater(prev);
      saveTableLayout(table, next);
      applyLayoutToTable(table, next);
      if (hoverPillRef.current?.table === table) {
        refreshPillForTable(table);
      }
      if (popoverTableRef.current === table) {
        setPopoverVersion((v) => v + 1);
      }
    },
    [applyLayoutToTable, refreshPillForTable]
  );

  // Mount hydration + MutationObserver for all existing and dynamically rendered tables
  useEffect(() => {
    setMounted(true);

    const dirtyTables = new Set<HTMLTableElement>();
    let rafId: number | null = null;

    const flushDirty = () => {
      rafId = null;
      dirtyTables.forEach((t) => {
        if (!isEnhanceableTable(t)) return;
        applyLayoutToTable(t);
      });
      dirtyTables.clear();
    };

    const scheduleTable = (t: HTMLTableElement) => {
      dirtyTables.add(t);
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushDirty);
      }
    };

    document.querySelectorAll("table").forEach((t) => {
      if (isEnhanceableTable(t as HTMLTableElement)) {
        applyLayoutToTable(t as HTMLTableElement);
      }
    });

    const observer = new MutationObserver((mutations) => {
      if (isApplyingRef.current) return;
      for (const m of mutations) {
        if (m.type === "attributes") {
          const el = m.target instanceof HTMLElement ? m.target : null;
          const closestTable = el?.closest("table") as HTMLTableElement | null;
          if (closestTable) scheduleTable(closestTable);
        } else if (m.type === "childList") {
          const targetEl = m.target instanceof HTMLElement ? m.target : m.target.parentElement;
          const closestTable = targetEl?.closest("table") as HTMLTableElement | null;
          if (closestTable) {
            scheduleTable(closestTable);
          }
          m.addedNodes.forEach((node) => {
            if (!(node instanceof HTMLElement)) return;
            if (node.tagName === "TABLE") {
              scheduleTable(node as HTMLTableElement);
            } else {
              node.querySelectorAll("table").forEach((t) => scheduleTable(t as HTMLTableElement));
            }
          });
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "data-audit-created-at",
        "data-audit-created-by",
        "data-audit-updated-at",
        "data-audit-updated-by",
      ],
    });

    const onResetFiltersEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scopeEl?: HTMLElement | null }>).detail;
      const root: ParentNode = detail?.scopeEl ?? document.body;
      isApplyingRef.current = true;
      try {
        root.querySelectorAll("table").forEach((t) => {
          const tbl = t as HTMLTableElement;
          if (!isEnhanceableTable(tbl)) return;
          filterStateMap.delete(tbl);
          sortStateMap.delete(tbl);
          applyFiltersToTable(tbl);
          applySortToTable(tbl);
          renumberTableRows(tbl, false);
        });
      } finally {
        isApplyingRef.current = false;
      }
      setFilterPopover(null);
      setSplitState(null);
      setSplitMenu(null);
      setCornerMenu(null);
      setGroupModal(null);
      setActiveGroupView(null);
      setSearchBar((prev) => {
        if (prev) clearTableSearchHighlights(prev.table);
        return null;
      });
      setFilterVersion((v) => v + 1);
      if (hoverPillRef.current?.table && hoverPillRef.current.table.isConnected) {
        refreshPillForTable(hoverPillRef.current.table);
      }
    };

    const onSplitRequestEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ table: HTMLTableElement | null; mode: SheetSplitMode }>).detail;
      if (!detail || !detail.table || detail.mode === "none") {
        setSplitState(null);
        setSplitMenu(null);
        return;
      }
      setPopoverTable(null);
      setContextMenu(null);
      setSplitMenu(null);
      setSplitState({ table: detail.table, mode: detail.mode });
    };

    const onSearchRequestEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ table: HTMLTableElement | null; colId?: string }>).detail;
      if (!detail?.table || !detail.table.isConnected) return;
      setPopoverTable(null);
      setContextMenu(null);
      setSplitMenu(null);
      setSearchBar({ table: detail.table, colId: detail.colId ?? "ALL" });
    };

    const openUniversalGroupModal = (targetTable: HTMLTableElement) => {
      if (targetTable.dataset.sheetNativeGroup === "true") {
        targetTable.dispatchEvent(new CustomEvent("duksan-sheet-native-group-open", { bubbles: true }));
        return;
      }
      const sKey = getTableStorageKey(targetTable);
      const prefs = loadSheetGroupPrefs(sKey);
      setPopoverTable(null);
      setContextMenu(null);
      setSplitMenu(null);
      setCornerMenu(null);
      setGroupModal({
        table: targetTable,
        storageKey: sKey,
        config:
          activeGroupViewRef.current?.table === targetTable
            ? activeGroupViewRef.current.config
            : prefs.activeConfig,
        savedViews: prefs.savedViews,
      });
    };

    const onGroupRequestEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ table: HTMLTableElement | null }>).detail;
      if (!detail?.table || !detail.table.isConnected) return;
      openUniversalGroupModal(detail.table);
    };

    window.addEventListener(SHEET_RESET_FILTERS_EVENT, onResetFiltersEvent);
    window.addEventListener(SHEET_SPLIT_REQUEST_EVENT, onSplitRequestEvent);
    window.addEventListener(SHEET_SEARCH_REQUEST_EVENT, onSearchRequestEvent);
    window.addEventListener(SHEET_GROUP_REQUEST_EVENT, onGroupRequestEvent);

    return () => {
      window.removeEventListener(SHEET_RESET_FILTERS_EVENT, onResetFiltersEvent);
      window.removeEventListener(SHEET_SPLIT_REQUEST_EVENT, onSplitRequestEvent);
      window.removeEventListener(SHEET_SEARCH_REQUEST_EVENT, onSearchRequestEvent);
      window.removeEventListener(SHEET_GROUP_REQUEST_EVENT, onGroupRequestEvent);
      observer.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [applyLayoutToTable, refreshPillForTable]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    document.querySelectorAll('table[data-ds-sheet-active="true"]').forEach((t) => {
      const tbl = t as HTMLTableElement;
      if (isEnhanceableTable(tbl)) {
        renumberTableRows(tbl, splitState?.table === tbl);
      }
    });
    window.dispatchEvent(
      new CustomEvent(SHEET_SPLIT_STATE_EVENT, {
        detail: {
          table: splitState?.table ?? null,
          mode: splitState?.mode ?? "none",
        },
      })
    );
  }, [splitState]);

  // Global pointer & context menu listeners
  useEffect(() => {
    if (!mounted) return;

    type ActiveInteraction =
      | {
          kind: "col-resize";
          table: HTMLTableElement;
          origIdx: number;
          startX: number;
          startWidth: number;
          tableTop: number;
          tableHeight: number;
        }
      | {
          kind: "row-resize";
          table: HTMLTableElement;
          startY: number;
          startHeight: number;
          tableLeft: number;
          tableWidth: number;
        }
      | {
          kind: "col-drag";
          table: HTMLTableElement;
          fromOrigIdx: number;
          label: string;
          startX: number;
          startY: number;
          active: boolean;
          targetOrigIdx: number | null;
          insertAfter: boolean;
          canClickSort: boolean;
        };

    let interaction: ActiveInteraction | null = null;

    const cancelHideTimer = () => {
      if (hidePillTimerRef.current !== null) {
        window.clearTimeout(hidePillTimerRef.current);
        hidePillTimerRef.current = null;
      }
    };

    const scheduleHidePill = () => {
      cancelHideTimer();
      hidePillTimerRef.current = window.setTimeout(() => {
        if (!popoverTableRef.current) {
          setHoverPill(null);
        }
      }, 220);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (interaction) {
        if (interaction.kind === "col-resize") {
          const { table: activeTable, origIdx, startX, startWidth, tableTop, tableHeight } = interaction;
          const delta = e.clientX - startX;
          const nextW = Math.max(32, Math.min(1200, Math.round(startWidth + delta)));
          updateTableLayout(activeTable, (prev) => ({
            ...prev,
            widths: { ...prev.widths, [origIdx]: nextW },
          }));
          setGuideLine({
            kind: "col-drag",
            x: e.clientX,
            top: tableTop,
            height: tableHeight,
            badgeX: e.clientX + 10,
            badgeY: e.clientY - 12,
            label: `${nextW}px`,
          });
          return;
        }

        if (interaction.kind === "row-resize") {
          const { table: activeTable, startY, startHeight, tableLeft, tableWidth } = interaction;
          const delta = e.clientY - startY;
          const nextH = Math.max(22, Math.min(120, Math.round(startHeight + delta)));
          updateTableLayout(activeTable, (prev) => ({
            ...prev,
            rowHeight: nextH,
          }));
          setGuideLine({
            kind: "row-drag",
            y: e.clientY,
            left: tableLeft,
            width: tableWidth,
            badgeX: e.clientX + 10,
            badgeY: e.clientY - 14,
            label: `행 높이 ${nextH}px`,
          });
          return;
        }

        if (interaction.kind === "col-drag") {
          const dist = Math.hypot(e.clientX - interaction.startX, e.clientY - interaction.startY);
          if (!interaction.active && dist >= DRAG_THRESHOLD_PX) {
            interaction.active = true;
            document.body.style.userSelect = "none";
            document.body.style.cursor = "grabbing";
          }
          if (!interaction.active) return;

          const headerRow = interaction.table.tHead?.rows[0];
          if (!headerRow) return;
          const headerCells = Array.from(headerRow.cells).filter(
            (c) => c.dataset.dsColHidden !== "true" && !isRowNumCell(c)
          );
          let bestCell: HTMLTableCellElement | null = null;
          let insertAfter = false;
          for (const th of headerCells) {
            const r = th.getBoundingClientRect();
            if (e.clientX >= r.left && e.clientX <= r.right) {
              bestCell = th;
              insertAfter = e.clientX > r.left + r.width / 2;
              break;
            }
          }
          if (!bestCell && headerCells.length > 0) {
            const firstR = headerCells[0].getBoundingClientRect();
            const lastR = headerCells[headerCells.length - 1].getBoundingClientRect();
            if (e.clientX < firstR.left) {
              bestCell = headerCells[0];
              insertAfter = false;
            } else if (e.clientX > lastR.right) {
              bestCell = headerCells[headerCells.length - 1];
              insertAfter = true;
            }
          }

          if (bestCell) {
            const r = bestCell.getBoundingClientRect();
            const visRect = getVisibleTableRect(interaction.table);
            interaction.targetOrigIdx = Number(bestCell.dataset.dsColOrig ?? 0);
            interaction.insertAfter = insertAfter;
            setGuideLine({
              kind: "col-drop",
              x: insertAfter ? r.right : r.left,
              top: visRect.top,
              height: visRect.height,
              ghostX: e.clientX + 12,
              ghostY: e.clientY + 12,
              label: interaction.label,
            });
          } else {
            setGuideLine({
              kind: "col-drop",
              x: -999,
              top: 0,
              height: 0,
              ghostX: e.clientX + 12,
              ghostY: e.clientY + 12,
              label: interaction.label,
            });
          }
          return;
        }
      }

      if (window.innerWidth < 768) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;

      if (target.closest('[data-ds-sheet-portal="true"]')) {
        cancelHideTimer();
        clearEdgeHoverAttr();
        setGuideLine(null);
        return;
      }

      const table = target.closest("table") as HTMLTableElement | null;
      if (!isEnhanceableTable(table)) {
        clearEdgeHoverAttr();
        setGuideLine(null);
        setHeaderFilterTrigger(null);
        if (hoverPillRef.current && hoverPillRef.current.activeFilterCount === 0 && !hoverPillRef.current.sortDirection) {
          scheduleHidePill();
        }
        return;
      }

      cancelHideTimer();
      if (hoverPillRef.current?.table !== table) {
        refreshPillForTable(table);
      }

      // 1) Check header divider hover (both sides of border!) + header funnel trigger
      const th = target.closest("th") as HTMLTableCellElement | null;
      if (th && th.closest("thead") === table.tHead) {
        if (isRowNumCell(th)) {
          clearEdgeHoverAttr();
          setGuideLine(null);
          setHeaderFilterTrigger(null);
          return;
        }
        if (isSimpleHeaderTable(table)) {
          const resizeTh = hitTestHeaderResizeTarget(th, e.clientX);
          if (resizeTh) {
            const rect = resizeTh.getBoundingClientRect();
            if (lastHoverEdgeElRef.current !== th) {
              clearEdgeHoverAttr();
              th.dataset.dsResizeHover = "col";
              lastHoverEdgeElRef.current = th;
            }
            setHeaderFilterTrigger(null);
            setGuideLine({
              kind: "col-hover",
              x: rect.right,
              top: rect.top,
              height: rect.height,
            });
            return;
          }
        }

        // 호버 중인 헤더 셀 우측에 엑셀 스타일 정렬 · 필터 아이콘 표시
        const cols = getFilterableColumnsForTable(table);
        const matchedCol = cols.find((c) => c.th === th);
        if (matchedCol) {
          const thRect = th.getBoundingClientRect();
          if (thRect.width >= 38 && thRect.height >= 16) {
            const fState = getTableFilterState(table);
            const active = isColumnFilterActive(fState.columns[matchedCol.id]);
            const sState = getTableSortState(table);
            const sortDir = sState && sState.colId === matchedCol.id ? sState.direction : null;
            const top = Math.round(thRect.top + (thRect.height - 18) / 2);
            const left = Math.round(thRect.right - 42);
            setHeaderFilterTrigger((prev) =>
              prev &&
              prev.table === table &&
              prev.colId === matchedCol.id &&
              prev.top === top &&
              prev.left === left &&
              prev.active === active &&
              prev.sortDir === sortDir
                ? prev
                : {
                    table,
                    colId: matchedCol.id,
                    label: matchedCol.label,
                    top,
                    left,
                    active,
                    sortDir,
                  }
            );
          }
        }
      } else {
        setHeaderFilterTrigger(null);
      }

      // 2) Check body row bottom-edge resize hover
      const tr = target.closest("tr") as HTMLTableRowElement | null;
      if (tr && tr.parentElement?.tagName === "TBODY" && tr.closest("table") === table) {
        const trRect = tr.getBoundingClientRect();
        const distBottom = trRect.bottom - e.clientY;
        if (distBottom <= ROW_RESIZE_EDGE_PX && distBottom >= -2) {
          if (lastHoverEdgeElRef.current !== tr) {
            clearEdgeHoverAttr();
            tr.dataset.dsResizeHover = "row";
            lastHoverEdgeElRef.current = tr;
          }
          const visRect = getVisibleTableRect(table);
          setGuideLine({
            kind: "row-hover",
            y: trRect.bottom,
            left: visRect.left,
            width: visRect.width,
          });
          return;
        }
      }

      clearEdgeHoverAttr();
      setGuideLine(null);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;

      if (target.closest('[data-ds-sheet-portal="true"]')) return;

      // 좌상단 순번 코너 톱니바퀴(⚙) 버튼 클릭 시 통합 시트 기능 메뉴 열기/닫기
      const cornerGearBtn = target.closest('[data-ds-corner-gear="true"]') as HTMLButtonElement | null;
      if (cornerGearBtn) {
        const gearTable = cornerGearBtn.closest("table") as HTMLTableElement | null;
        if (isEnhanceableTable(gearTable)) {
          e.preventDefault();
          e.stopPropagation();
          const rect = cornerGearBtn.getBoundingClientRect();
          setContextMenu(null);
          setSplitMenu(null);
          setPopoverTable(null);
          setFilterPopover(null);
          setCornerMenu((prev) =>
            prev?.table === gearTable
              ? null
              : { table: gearTable, top: rect.bottom + 4, left: rect.left }
          );
          return;
        }
      }

      setContextMenu(null);
      setSplitMenu(null);
      setCornerMenu(null);
      if (popoverTableRef.current) {
        setPopoverTable(null);
      }
      if (filterPopoverRef.current) {
        setFilterPopover(null);
      }

      if (window.innerWidth < 768) return;
      const table = target.closest("table") as HTMLTableElement | null;
      if (!isEnhanceableTable(table)) return;

      // 1) Column resize on thead th border (right edge or left spill of next th)
      const th = target.closest("th") as HTMLTableCellElement | null;
      if (th && th.closest("thead") === table.tHead && isSimpleHeaderTable(table) && !isRowNumCell(th)) {
        const resizeTh = hitTestHeaderResizeTarget(th, e.clientX);
        if (resizeTh) {
          e.preventDefault();
          e.stopPropagation();
          const headerCells = ensureHeaderOriginIndices(table);
          const origIdx = Number(resizeTh.dataset.dsColOrig ?? 0);
          const currentLayout = loadTableLayout(table);

          // Snapshot all column widths on first resize so other columns stay at their current widths
          if (Object.keys(currentLayout.widths).length === 0) {
            const snap: Record<number, number> = {};
            headerCells.forEach((cell) => {
              const o = Number(cell.dataset.dsColOrig ?? 0);
              const w = Math.round(cell.getBoundingClientRect().width);
              snap[o] = w > 0 ? Math.max(32, w) : 100;
            });
            updateTableLayout(table, (prev) => ({ ...prev, widths: snap }));
          }

          const startWidth = Math.max(32, Math.round(resizeTh.getBoundingClientRect().width));
          const visRect = getVisibleTableRect(table);
          document.body.style.cursor = "col-resize";
          document.body.style.userSelect = "none";
          interaction = {
            kind: "col-resize",
            table,
            origIdx,
            startX: e.clientX,
            startWidth,
            tableTop: visRect.top,
            tableHeight: visRect.height,
          };
          return;
        }

        // 2) Column drag-and-drop reorder
        if (!isInteractiveElement(target, th)) {
          ensureHeaderOriginIndices(table);
          const fromOrigIdx = Number(th.dataset.dsColOrig ?? 0);
          const label = getHeaderLabel(th, fromOrigIdx);
          const hasNativePointer = window.getComputedStyle(th).cursor === "pointer";
          interaction = {
            kind: "col-drag",
            table,
            fromOrigIdx,
            label,
            startX: e.clientX,
            startY: e.clientY,
            active: false,
            targetOrigIdx: null,
            insertAfter: false,
            canClickSort: !hasNativePointer,
          };
          return;
        }
      }

      // 3) Row height resize on tbody tr bottom edge
      const tr = target.closest("tr") as HTMLTableRowElement | null;
      if (tr && tr.parentElement?.tagName === "TBODY" && tr.closest("table") === table) {
        const trRect = tr.getBoundingClientRect();
        const distBottom = trRect.bottom - e.clientY;
        if (distBottom <= ROW_RESIZE_EDGE_PX && distBottom >= -2) {
          e.preventDefault();
          e.stopPropagation();
          const visRect = getVisibleTableRect(table);
          document.body.style.cursor = "row-resize";
          document.body.style.userSelect = "none";
          interaction = {
            kind: "row-resize",
            table,
            startY: e.clientY,
            startHeight: Math.round(trRect.height),
            tableLeft: visRect.left,
            tableWidth: visRect.width,
          };
        }
      }
    };

    const onMouseUp = () => {
      if (!interaction) return;
      const done = interaction;
      interaction = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setGuideLine(null);

      if (done.kind === "col-drag" && !done.active && done.canClickSort) {
        const nextSort = getNextSortState(
          getTableSortState(done.table),
          String(done.fromOrigIdx)
        );
        updateTableSortState(done.table, nextSort);
        return;
      }

      if (done.kind === "col-drag" && done.active) {
        const suppressClick = (ev: MouseEvent) => {
          ev.preventDefault();
          ev.stopPropagation();
        };
        window.addEventListener("click", suppressClick, { capture: true, once: true });
        window.setTimeout(() => {
          window.removeEventListener("click", suppressClick, { capture: true });
        }, 160);

        if (done.targetOrigIdx !== null && done.targetOrigIdx !== done.fromOrigIdx) {
          updateTableLayout(done.table, (prev) => ({
            ...prev,
            order: computeSafeColumnOrder(
              done.table,
              prev.order,
              done.fromOrigIdx,
              done.targetOrigIdx!,
              done.insertAfter
            ),
          }));
        }
      }
    };

    const onDblClick = (e: MouseEvent) => {
      if (window.innerWidth < 768) return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-ds-sheet-portal="true"]')) return;
      const table = target.closest("table") as HTMLTableElement | null;
      if (!isEnhanceableTable(table)) return;

      const th = target.closest("th") as HTMLTableCellElement | null;
      if (th && th.closest("thead") === table.tHead && isSimpleHeaderTable(table)) {
        const resizeTh = hitTestHeaderResizeTarget(th, e.clientX);
        if (resizeTh) {
          e.preventDefault();
          e.stopPropagation();
          updateTableLayout(table, (prev) => ({ ...prev, widths: {} }));
          return;
        }
      }

      const tr = target.closest("tr") as HTMLTableRowElement | null;
      if (tr && tr.parentElement?.tagName === "TBODY" && tr.closest("table") === table) {
        const trRect = tr.getBoundingClientRect();
        const distBottom = trRect.bottom - e.clientY;
        if (distBottom <= ROW_RESIZE_EDGE_PX && distBottom >= -2) {
          e.preventDefault();
          e.stopPropagation();
          updateTableLayout(table, (prev) => ({ ...prev, rowHeight: null }));
        }
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (window.innerWidth < 768) return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-ds-sheet-portal="true"]')) return;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;

      const th = target.closest("th") as HTMLTableCellElement | null;
      if (!th) return;
      const table = th.closest("table") as HTMLTableElement | null;
      if (!isEnhanceableTable(table) || th.closest("thead") !== table.tHead) return;

      e.preventDefault();
      if (isRowNumCell(th)) {
        setContextMenu(null);
        setSplitMenu(null);
        setPopoverTable(null);
        setFilterPopover(null);
        setCornerMenu({ table, top: e.clientY + 4, left: e.clientX });
        return;
      }
      const simple = isSimpleHeaderTable(table);
      const headerCells = ensureHeaderOriginIndices(table);
      const origColIdx = simple ? Number(th.dataset.dsColOrig ?? 0) : null;
      const colLabel = origColIdx !== null ? getHeaderLabel(th, origColIdx) : "컬럼";
      const layout = loadTableLayout(table);
      const visibleCount = headerCells.length - layout.hidden.length;

      const menuW = 216;
      const menuH = 165;
      const x = Math.max(8, Math.min(window.innerWidth - menuW - 8, e.clientX));
      const y = Math.max(8, Math.min(window.innerHeight - menuH - 8, e.clientY));

      const defaultHidden = getDefaultHiddenIndices(table);
      const hasActiveFilters =
        countActiveFilters(getTableFilterState(table)) > 0 || getTableSortState(table) !== null;
      setContextMenu({
        table,
        x,
        y,
        origColIdx,
        colLabel,
        isSimpleHeader: simple,
        canHide: simple && visibleCount > 1,
        hasCustomWidths: Object.keys(layout.widths).length > 0,
        isCustomized: isLayoutCustomized(layout, headerCells.length, defaultHidden),
        hasActiveFilters,
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        // 분할 중이거나 호버/포커스된 시트 또는 현재 화면의 주 시트가 있으면 시트 검색 바 오픈
        const activeEl = document.activeElement as HTMLElement | null;
        let candidate: HTMLTableElement | null =
          splitStateRef.current?.table ??
          hoverPillRef.current?.table ??
          (activeEl?.closest("table") as HTMLTableElement | null) ??
          null;

        if (!candidate || !candidate.isConnected || candidate.offsetParent === null) {
          const visibleTables = Array.from(document.querySelectorAll("table")).filter((t) => {
            const tbl = t as HTMLTableElement;
            if (tbl.closest('[data-ds-sheet-portal="true"]')) return false;
            if (tbl.closest('[data-sheet-disable="true"]')) return false;
            if (!tbl.isConnected || tbl.offsetParent === null) return false;
            return Boolean(tbl.tHead && tbl.tHead.rows.length > 0 && tbl.tBodies.length > 0);
          }) as HTMLTableElement[];
          candidate = visibleTables[0] ?? null;
        }

        if (candidate) {
          e.preventDefault();
          setPopoverTable(null);
          setContextMenu(null);
          setSplitMenu(null);
          setSearchBar({ table: candidate, colId: "ALL" });
        }
        return;
      }

      if (e.key === "Escape") {
        setContextMenu(null);
        setPopoverTable(null);
        setFilterPopover(null);
        setSplitMenu(null);
        setCornerMenu(null);
      }
    };

    const onScrollOrResize = () => {
      setHeaderFilterTrigger(null);
      if (hoverPillRef.current) {
        if (!hoverPillRef.current.table.isConnected || hoverPillRef.current.table.offsetParent === null) {
          setHoverPill(null);
        } else {
          refreshPillForTable(hoverPillRef.current.table);
        }
      }
      if (popoverTableRef.current && (!popoverTableRef.current.isConnected || popoverTableRef.current.offsetParent === null)) {
        setPopoverTable(null);
      }
      if (filterPopoverRef.current && (!filterPopoverRef.current.table.isConnected || filterPopoverRef.current.table.offsetParent === null)) {
        setFilterPopover(null);
      }
    };

    document.addEventListener("mousemove", onMouseMove, true);
    document.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mouseup", onMouseUp, true);
    document.addEventListener("dblclick", onDblClick, true);
    document.addEventListener("contextmenu", onContextMenu, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);

    return () => {
      cancelHideTimer();
      clearEdgeHoverAttr();
      document.removeEventListener("mousemove", onMouseMove, true);
      document.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mouseup", onMouseUp, true);
      document.removeEventListener("dblclick", onDblClick, true);
      document.removeEventListener("contextmenu", onContextMenu, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [mounted, clearEdgeHoverAttr, refreshPillForTable, updateTableLayout]);

  if (!mounted || typeof document === "undefined") return null;

  let popoverContent: React.ReactNode = null;
  if (popoverTable && popoverTable.isConnected && popoverPos) {
    void popoverVersion;
    const layout = loadTableLayout(popoverTable);
    const simple = isSimpleHeaderTable(popoverTable);
    const cols = simple ? getColumnsInfo(popoverTable, layout) : [];
    const visibleCount = cols.filter((c) => !c.hidden).length;
    const hiddenCount = cols.length - visibleCount;

    const handleToggleCol = (origIdx: number) => {
      updateTableLayout(popoverTable, (prev) => {
        if (prev.hidden.includes(origIdx)) {
          return { ...prev, hidden: prev.hidden.filter((i) => i !== origIdx) };
        }
        if (prev.hidden.length >= cols.length - 1) return prev;
        return { ...prev, hidden: [...prev.hidden, origIdx] };
      });
    };

    const handleStepCol = (origIdx: number, dir: -1 | 1) => {
      updateTableLayout(popoverTable, (prev) => {
        const idx = prev.order.indexOf(origIdx);
        const targetIdx = idx + dir;
        if (idx === -1 || targetIdx < 0 || targetIdx >= prev.order.length) return prev;
        const targetOrig = prev.order[targetIdx];
        return {
          ...prev,
          order: computeSafeColumnOrder(popoverTable, prev.order, origIdx, targetOrig, dir > 0),
        };
      });
    };

    const handleMoveCol = (fromOrig: number, toOrig: number) => {
      if (fromOrig === toOrig) return;
      updateTableLayout(popoverTable, (prev) => {
        const fromIdx = prev.order.indexOf(fromOrig);
        const toIdx = prev.order.indexOf(toOrig);
        if (fromIdx === -1 || toIdx === -1) return prev;
        return {
          ...prev,
          order: computeSafeColumnOrder(popoverTable, prev.order, fromOrig, toOrig, fromIdx < toIdx),
        };
      });
    };

    const handleResetAll = () => {
      const colCount = getDataHeaderCells(popoverTable).length;
      const defaultHidden = getDefaultHiddenIndices(popoverTable);
      const def = createDefaultLayout(colCount, defaultHidden);
      filterStateMap.delete(popoverTable);
      sortStateMap.delete(popoverTable);
      clearTableSearchHighlights(popoverTable);
      setSearchBar((prev) => (prev?.table === popoverTable ? null : prev));
      setSplitState((prev) => (prev?.table === popoverTable ? null : prev));
      saveTableLayout(popoverTable, def);
      applyLayoutToTable(popoverTable, def);
      refreshPillForTable(popoverTable);
      setPopoverVersion((v) => v + 1);
      setFilterVersion((v) => v + 1);
    };

    const auditIndices = simple ? getAuditIndices(popoverTable) : [];
    const hasInjectedAudit = Boolean(popoverTable.querySelector("[data-ds-audit-col]"));
    const allAuditVisible = simple
      ? auditIndices.length > 0 && auditIndices.every((idx) => !layout.hidden.includes(idx))
      : Boolean(layout.showAuditInGrouped);

    const handleToggleAuditCols = () => {
      if (simple) {
        if (auditIndices.length === 0) return;
        updateTableLayout(popoverTable, (prev) => {
          const visibleNow = auditIndices.every((idx) => !prev.hidden.includes(idx));
          if (visibleNow) {
            const nextHidden = Array.from(new Set([...prev.hidden, ...auditIndices]));
            return nextHidden.length < cols.length ? { ...prev, hidden: nextHidden } : prev;
          }
          const auditSet = new Set(auditIndices);
          return { ...prev, hidden: prev.hidden.filter((idx) => !auditSet.has(idx)) };
        });
      } else {
        updateTableLayout(popoverTable, (prev) => ({
          ...prev,
          showAuditInGrouped: !prev.showAuditInGrouped,
        }));
      }
    };

    popoverContent = (
      <div
        data-ds-sheet-portal="true"
        style={{ position: "fixed", top: `${popoverPos.top}px`, left: `${popoverPos.left}px`, zIndex: 9999 }}
        className="w-80 bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden text-xs text-slate-800"
      >
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-1.5">
          <span className="font-bold text-slate-800 inline-flex items-center gap-1.5">
            <Columns3 className="size-3.5 text-indigo-600" />
            시트 컬럼 · 행 설정
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => exportTableToCsv(popoverTable)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
              title="현재 시트를 감사 컬럼(최초/최종 입력·수정) 포함 CSV로 다운로드"
            >
              <Download className="size-3" /> CSV
            </button>
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold text-slate-600 hover:bg-slate-200/70 cursor-pointer"
              title="이 시트의 컬럼 순서, 너비, 숨김, 행 높이 및 적용된 필터를 기본값으로 복원"
            >
              <RotateCcw className="size-3" /> 초기화
            </button>
          </div>
        </div>

        {/* Row Height */}
        <div className="px-3.5 py-3 border-b border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 font-bold text-slate-700">
              <Rows3 className="size-3.5 text-indigo-600" /> 행 높이 조절
            </span>
            <span className="font-mono text-[11px] font-bold text-indigo-700">
              {layout.rowHeight !== null ? `${layout.rowHeight}px` : "기본"}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {ROW_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => updateTableLayout(popoverTable, (prev) => ({ ...prev, rowHeight: p.value }))}
                className={`py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                  layout.rowHeight === p.value
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={22}
            max={100}
            step={2}
            value={layout.rowHeight ?? 34}
            onChange={(e) =>
              updateTableLayout(popoverTable, (prev) => ({
                ...prev,
                rowHeight: Number(e.target.value),
              }))
            }
            className="w-full accent-indigo-600 cursor-pointer"
          />
          <div className="text-[10px] text-slate-400">
            * 행 아래쪽 경계선을 직접 드래그해도 높이를 조절할 수 있습니다. (더블클릭: 기본값)
          </div>
        </div>

        {/* Columns */}
        <div className="px-3.5 py-2.5">
          {!simple ? (
            <div className="py-2 space-y-2.5">
              <div className="text-[11px] text-slate-500 text-center">
                다단 병합 헤더 테이블입니다. 행 높이 조절 및 감사 컬럼 토글을 사용할 수 있습니다.
              </div>
              {hasInjectedAudit && (
                <button
                  type="button"
                  onClick={handleToggleAuditCols}
                  className={`w-full py-1.5 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    allAuditVisible
                      ? "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                      : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:text-indigo-700"
                  }`}
                >
                  {allAuditVisible ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  <span>
                    {allAuditVisible
                      ? "감사 컬럼 숨기기 (최초/최종 입력·수정)"
                      : "감사 컬럼 표시 (최초/최종 입력·수정)"}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between mb-2 gap-1.5">
                <span className="font-bold text-slate-700">
                  컬럼 표시 · 순서 ({visibleCount}/{cols.length})
                </span>
                <div className="flex items-center gap-1.5">
                  {auditIndices.length > 0 && (
                    <button
                      type="button"
                      onClick={handleToggleAuditCols}
                      className={`text-[10.5px] font-semibold px-1.5 py-0.5 rounded border cursor-pointer ${
                        allAuditVisible
                          ? "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-700"
                      }`}
                      title="최초입력시간·최초 입력자·최종수정시간·최종수정자 4개 컬럼 일괄 토글"
                    >
                      {allAuditVisible ? "감사 숨김" : "감사 표시"}
                    </button>
                  )}
                  {Object.keys(layout.widths).length > 0 && (
                    <button
                      type="button"
                      onClick={() => updateTableLayout(popoverTable, (prev) => ({ ...prev, widths: {} }))}
                      className="text-[10.5px] font-semibold text-slate-500 hover:text-indigo-600 hover:underline cursor-pointer"
                    >
                      너비 초기화
                    </button>
                  )}
                  {hiddenCount > 0 && (
                    <button
                      type="button"
                      onClick={() => updateTableLayout(popoverTable, (prev) => ({ ...prev, hidden: [] }))}
                      className="text-[10.5px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                    >
                      전체 표시
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {cols.map((col, idx) => (
                  <div
                    key={col.origIdx}
                    draggable
                    onDragStart={(e) => {
                      setPopoverDragOrig(col.origIdx);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", String(col.origIdx));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (popoverDragOverOrig !== col.origIdx) setPopoverDragOverOrig(col.origIdx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = popoverDragOrig ?? Number(e.dataTransfer.getData("text/plain"));
                      if (!Number.isNaN(from)) handleMoveCol(from, col.origIdx);
                      setPopoverDragOrig(null);
                      setPopoverDragOverOrig(null);
                    }}
                    onDragEnd={() => {
                      setPopoverDragOrig(null);
                      setPopoverDragOverOrig(null);
                    }}
                    className={`flex items-center justify-between gap-1.5 px-2 py-1.5 transition-colors ${
                      popoverDragOverOrig === col.origIdx ? "bg-indigo-50" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <GripVertical className="size-3.5 text-slate-300 cursor-grab shrink-0" />
                      <button
                        type="button"
                        onClick={() => handleToggleCol(col.origIdx)}
                        className={`p-0.5 rounded cursor-pointer shrink-0 ${
                          !col.hidden
                            ? "text-indigo-600 hover:bg-indigo-50"
                            : "text-slate-300 hover:bg-slate-100"
                        }`}
                        title={!col.hidden ? "컬럼 숨기기" : "컬럼 표시"}
                      >
                        {!col.hidden ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                      </button>
                      <span
                        className={`truncate ${
                          !col.hidden ? "font-semibold text-slate-800" : "text-slate-400 line-through"
                        }`}
                      >
                        {col.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono text-[10px] text-slate-400 w-10 text-right">
                        {col.width}px
                      </span>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleStepCol(col.origIdx, -1)}
                        className="p-0.5 rounded hover:bg-slate-200 text-slate-500 disabled:opacity-30 cursor-pointer"
                        title="왼쪽으로 이동"
                      >
                        <ArrowUp className="size-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === cols.length - 1}
                        onClick={() => handleStepCol(col.origIdx, 1)}
                        className="p-0.5 rounded hover:bg-slate-200 text-slate-500 disabled:opacity-30 cursor-pointer"
                        title="오른쪽으로 이동"
                      >
                        <ArrowDown className="size-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-2 text-[10px] text-slate-400 leading-relaxed">
                • 헤더 드래그: 순서 이동 · 헤더 구분선 드래그: 너비 조절(더블클릭 초기화) · 헤더 우클릭: 빠른 숨기기 · 자동 저장
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return createPortal(
    <>
      {hoverPill && hoverPill.table.isConnected && !popoverTable && !filterPopover && (
        <div
          data-ds-sheet-portal="true"
          style={{
            position: "fixed",
            top: `${hoverPill.top}px`,
            right: `${hoverPill.right}px`,
            zIndex: 9990,
          }}
          className="inline-flex items-center gap-1"
          onMouseEnter={() => {
            if (hidePillTimerRef.current !== null) {
              window.clearTimeout(hidePillTimerRef.current);
              hidePillTimerRef.current = null;
            }
          }}
          onMouseLeave={() => {
            if (
              !popoverTableRef.current &&
              !filterPopoverRef.current &&
              hoverPill.activeFilterCount === 0 &&
              !hoverPill.sortDirection
            ) {
              hidePillTimerRef.current = window.setTimeout(() => setHoverPill(null), 200);
            }
          }}
        >
          {hoverPill.sortDirection && hoverPill.sortLabel && (
            <div className="inline-flex items-center rounded-md shadow-md overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  const s = getTableSortState(hoverPill.table);
                  if (s) {
                    updateTableSortState(hoverPill.table, {
                      colId: s.colId,
                      direction: s.direction === "asc" ? "desc" : "asc",
                    });
                  }
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-teal-600 hover:bg-teal-700 text-white border border-teal-600 rounded-l-md text-[11px] font-semibold cursor-pointer"
                title="클릭하여 오름차순/내림차순 전환"
              >
                {hoverPill.sortDirection === "asc" ? (
                  <ArrowUpAZ className="size-3" />
                ) : (
                  <ArrowDownZA className="size-3" />
                )}
                <span className="max-w-[90px] truncate">{hoverPill.sortLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => updateTableSortState(hoverPill.table, null)}
                className="px-1.5 py-0.5 bg-teal-700 hover:bg-rose-600 text-white border border-l-0 border-teal-700 rounded-r-md cursor-pointer transition-colors"
                title="정렬 해제 (원래 순서)"
              >
                <X className="size-3" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setPopoverTable(null);
              setFilterPopover(null);
              setSplitMenu(null);
              setSearchBar({ table: hoverPill.table, colId: "ALL" });
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold shadow-md backdrop-blur-xs transition-all cursor-pointer ${
              searchBar?.table === hoverPill.table
                ? "bg-amber-500 text-white border-amber-500 hover:bg-amber-600"
                : "bg-white/95 text-slate-700 border-slate-300 hover:border-amber-400 hover:text-amber-700"
            }`}
            title="시트 내 항목 검색 (Ctrl+F)"
          >
            <Search className="size-3" />
            <span>검색</span>
          </button>

          <div className="inline-flex items-center rounded-md shadow-md overflow-hidden">
            <button
              type="button"
              onClick={(e) => {
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                openFilterPopoverForTable(hoverPill.table, undefined, r.right - 344, r.bottom + 6);
              }}
              className={`inline-flex items-center gap-1 px-2 py-0.5 border text-[11px] font-semibold backdrop-blur-xs transition-all cursor-pointer ${
                hoverPill.activeFilterCount > 0
                  ? "bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700 rounded-l-md"
                  : "bg-white/95 text-slate-700 border-slate-300 hover:border-indigo-400 hover:text-indigo-700 rounded-md"
              }`}
              title="시트 컬럼별 조건·값 필터 열기"
            >
              <Filter className="size-3" />
              <span>필터</span>
              {hoverPill.activeFilterCount > 0 && (
                <span className="px-1 rounded-full bg-white/25 text-[10px] font-bold font-mono">
                  {hoverPill.activeFilterCount} · {hoverPill.visibleRows}/{hoverPill.totalRows}
                </span>
              )}
            </button>
            {hoverPill.activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => updateTableFilterState(hoverPill.table, () => EMPTY_SHEET_FILTER_STATE)}
                className="px-1.5 py-0.5 bg-indigo-700 hover:bg-rose-600 text-white border border-l-0 border-indigo-700 rounded-r-md cursor-pointer transition-colors"
                title="이 시트의 모든 필터 즉시 해제"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              const menuW = 190;
              const left = Math.max(8, Math.min(window.innerWidth - menuW - 8, r.right - menuW));
              const top = Math.max(8, Math.min(window.innerHeight - 170, r.bottom + 6));
              setPopoverTable(null);
              setFilterPopover(null);
              setContextMenu(null);
              setSplitMenu((prev) =>
                prev?.table === hoverPill.table ? null : { table: hoverPill.table, top, left }
              );
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold shadow-md backdrop-blur-xs transition-all cursor-pointer ${
              splitState?.table === hoverPill.table
                ? "bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700"
                : "bg-white/95 text-slate-700 border-slate-300 hover:border-indigo-400 hover:text-indigo-700"
            }`}
            title="시트 가로·세로 분할 (좌/우 · 상/하 · 4분할)"
          >
            <Columns2 className="size-3" />
            <span>분할</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setSplitMenu(null);
              openPopoverForTable(hoverPill.table, r.right - 320, r.bottom + 6);
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold shadow-md backdrop-blur-xs transition-all cursor-pointer ${
              hoverPill.isCustomized
                ? "bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700"
                : "bg-white/95 text-slate-700 border-slate-300 hover:border-indigo-400 hover:text-indigo-700"
            }`}
            title="시트 컬럼 이동·너비·숨기기 및 행 크기 조절"
          >
            <SlidersHorizontal className="size-3" />
            <span>컬럼 · 행</span>
            {hoverPill.hiddenCount > 0 && (
              <span className="px-1 rounded-full bg-white/25 text-[10px] font-bold">
                숨김 {hoverPill.hiddenCount}
              </span>
            )}
          </button>
        </div>
      )}

      {headerFilterTrigger && headerFilterTrigger.table.isConnected && !filterPopover && !popoverTable && (
        <div
          data-ds-sheet-portal="true"
          style={{
            position: "fixed",
            top: `${headerFilterTrigger.top}px`,
            left: `${headerFilterTrigger.left}px`,
            zIndex: 9992,
          }}
          className="inline-flex items-center gap-0.5"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const nextSort = getNextSortState(
                getTableSortState(headerFilterTrigger.table),
                headerFilterTrigger.colId
              );
              updateTableSortState(headerFilterTrigger.table, nextSort);
              setHeaderFilterTrigger((prev) =>
                prev ? { ...prev, sortDir: nextSort?.direction ?? null } : null
              );
            }}
            className={`size-[18px] rounded flex items-center justify-center border shadow-xs transition-colors cursor-pointer ${
              headerFilterTrigger.sortDir
                ? "bg-teal-600 text-white border-teal-600 hover:bg-teal-700"
                : "bg-white/95 text-slate-500 border-slate-300 hover:border-teal-500 hover:text-teal-700"
            }`}
            title={
              headerFilterTrigger.sortDir === "asc"
                ? `'${headerFilterTrigger.label}' 오름차순 적용 중 (클릭: 내림차순)`
                : headerFilterTrigger.sortDir === "desc"
                ? `'${headerFilterTrigger.label}' 내림차순 적용 중 (클릭: 정렬 해제)`
                : `'${headerFilterTrigger.label}' 정렬 (오름차순 → 내림차순 → 해제)`
            }
          >
            {headerFilterTrigger.sortDir === "asc" ? (
              <ArrowUpAZ className="size-2.5" />
            ) : headerFilterTrigger.sortDir === "desc" ? (
              <ArrowDownZA className="size-2.5" />
            ) : (
              <ArrowUpDown className="size-2.5" />
            )}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openFilterPopoverForTable(
                headerFilterTrigger.table,
                headerFilterTrigger.colId,
                headerFilterTrigger.left - 260,
                headerFilterTrigger.top + 22
              );
            }}
            className={`size-[18px] rounded flex items-center justify-center border shadow-xs transition-colors cursor-pointer ${
              headerFilterTrigger.active
                ? "bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700"
                : "bg-white/95 text-slate-500 border-slate-300 hover:border-indigo-500 hover:text-indigo-700"
            }`}
            title={`'${headerFilterTrigger.label}' 컬럼 필터`}
          >
            <Filter className="size-2.5" />
          </button>
        </div>
      )}

      {cornerMenu && cornerMenu.table.isConnected && (() => {
        void filterVersion;
        void popoverVersion;
        const cTable = cornerMenu.table;
        const cSimple = isSimpleHeaderTable(cTable);
        const cLayout = loadTableLayout(cTable);
        const cFilterState = getTableFilterState(cTable);
        const cActiveFilterCount = countActiveFilters(cFilterState);
        const cStats = filterStatsMap.get(cTable);
        const cSort = getTableSortState(cTable);
        const cSortLabel = cSort
          ? `${getFilterableColumnsForTable(cTable).find((c) => c.id === cSort.colId)?.label ?? "컬럼"} ${
              cSort.direction === "asc" ? "▲" : "▼"
            }`
          : null;
        const cSplitMode: SheetSplitMode = splitState?.table === cTable ? splitState.mode : "none";
        const cAuditIndices = cSimple ? getAuditIndices(cTable) : [];
        const cHasAudit = cSimple
          ? cAuditIndices.length > 0
          : Boolean(cTable.querySelector("[data-ds-audit-col]"));
        const cAuditVisible = cSimple
          ? cAuditIndices.length > 0 && cAuditIndices.every((idx) => !cLayout.hidden.includes(idx))
          : Boolean(cLayout.showAuditInGrouped);

        return (
          <SheetCornerActionMenu
            open={true}
            position={{ top: cornerMenu.top, left: cornerMenu.left }}
            activeFilterCount={cActiveFilterCount}
            visibleRows={cStats?.visible}
            totalRows={cStats?.total}
            sortSummary={cSortLabel}
            splitMode={cSplitMode}
            hasAuditColumns={cHasAudit}
            auditColumnsVisible={cAuditVisible}
            onSearch={() => setSearchBar({ table: cTable, colId: "ALL" })}
            onOpenFilter={() =>
              openFilterPopoverForTable(cTable, undefined, cornerMenu.left, cornerMenu.top)
            }
            onClearFilter={() => updateTableFilterState(cTable, () => EMPTY_SHEET_FILTER_STATE)}
            onClearSort={() => updateTableSortState(cTable, null)}
            onChangeSplit={(nextMode) => {
              if (nextMode === "none") {
                setSplitState((prev) => (prev?.table === cTable ? null : prev));
              } else {
                setSplitState({ table: cTable, mode: nextMode });
              }
            }}
            onToggleAuditColumns={() => {
              if (cSimple) {
                if (cAuditIndices.length === 0) return;
                const colCount = getDataHeaderCells(cTable).length;
                updateTableLayout(cTable, (prev) => {
                  const visibleNow = cAuditIndices.every((idx) => !prev.hidden.includes(idx));
                  if (visibleNow) {
                    const nextHidden = Array.from(new Set([...prev.hidden, ...cAuditIndices]));
                    return nextHidden.length < colCount ? { ...prev, hidden: nextHidden } : prev;
                  }
                  const auditSet = new Set(cAuditIndices);
                  return { ...prev, hidden: prev.hidden.filter((idx) => !auditSet.has(idx)) };
                });
              } else {
                updateTableLayout(cTable, (prev) => ({
                  ...prev,
                  showAuditInGrouped: !prev.showAuditInGrouped,
                }));
              }
            }}
            onOpenLayoutSettings={() => openPopoverForTable(cTable, cornerMenu.left, cornerMenu.top)}
            onOpenGroupConfig={() => {
              if (cTable.dataset.sheetNativeGroup === "true") {
                cTable.dispatchEvent(new CustomEvent("duksan-sheet-native-group-open", { bubbles: true }));
                return;
              }
              const sKey = getTableStorageKey(cTable);
              const prefs = loadSheetGroupPrefs(sKey);
              setGroupModal({
                table: cTable,
                storageKey: sKey,
                config:
                  activeGroupView?.table === cTable ? activeGroupView.config : prefs.activeConfig,
                savedViews: prefs.savedViews,
              });
            }}
            isGrouped={activeGroupView?.table === cTable}
            onExportCsv={() => exportTableToCsv(cTable)}
            onAddRow={
              cTable.dataset.sheetCanAddRow === "true"
                ? () => {
                    cTable.dispatchEvent(new CustomEvent(SHEET_ADD_ROW_EVENT, { bubbles: true }));
                  }
                : undefined
            }
            onResetAll={() => {
              const colCount = getDataHeaderCells(cTable).length;
              const defaultHidden = getDefaultHiddenIndices(cTable);
              const def = createDefaultLayout(colCount, defaultHidden);
              filterStateMap.delete(cTable);
              sortStateMap.delete(cTable);
              clearTableSearchHighlights(cTable);
              setSearchBar((prev) => (prev?.table === cTable ? null : prev));
              setSplitState((prev) => (prev?.table === cTable ? null : prev));
              setActiveGroupView((prev) => (prev?.table === cTable ? null : prev));
              saveTableLayout(cTable, def);
              applyLayoutToTable(cTable, def);
              refreshPillForTable(cTable);
              setPopoverVersion((v) => v + 1);
              setFilterVersion((v) => v + 1);
            }}
            onClose={() => setCornerMenu(null)}
          />
        );
      })()}

      {splitMenu && splitMenu.table.isConnected && (
        <div
          data-ds-sheet-portal="true"
          style={{
            position: "fixed",
            top: `${splitMenu.top}px`,
            left: `${splitMenu.left}px`,
            zIndex: 9999,
          }}
          className="w-48 bg-white rounded-lg border border-slate-200 shadow-2xl py-1 text-xs text-slate-700"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="px-3 py-1 text-[10.5px] font-bold text-slate-400 border-b border-slate-100">
            시트 화면 분할
          </div>
          <button
            type="button"
            onClick={() => {
              setSplitState({ table: splitMenu.table, mode: "vertical" });
              setSplitMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
          >
            <Columns2 className="size-3.5 text-indigo-600" />
            <span>세로 분할 (좌 / 우)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSplitState({ table: splitMenu.table, mode: "horizontal" });
              setSplitMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
          >
            <Rows2 className="size-3.5 text-indigo-600" />
            <span>가로 분할 (상 / 하)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSplitState({ table: splitMenu.table, mode: "both" });
              setSplitMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
          >
            <Grid2x2 className="size-3.5 text-indigo-600" />
            <span>4분할 (가로 + 세로)</span>
          </button>
          {splitState?.table === splitMenu.table && (
            <button
              type="button"
              onClick={() => {
                setSplitState(null);
                setSplitMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 border-t border-slate-100 mt-0.5 pt-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <X className="size-3.5" />
              <span>분할 해제</span>
            </button>
          )}
        </div>
      )}

      {splitState && (
        <SheetSplitOverlay
          table={splitState.table}
          mode={splitState.mode}
          onChangeMode={(nextMode) =>
            setSplitState((prev) => (prev ? { ...prev, mode: nextMode } : null))
          }
          onClose={() => setSplitState(null)}
          onOpenSearch={() => setSearchBar({ table: splitState.table, colId: "ALL" })}
          onOpenFilter={
            isEnhanceableTable(splitState.table)
              ? (anchorEl) => {
                  const r = anchorEl.getBoundingClientRect();
                  openFilterPopoverForTable(splitState.table, undefined, r.right - 344, r.bottom + 6);
                }
              : undefined
          }
          activeFilterCount={
            isEnhanceableTable(splitState.table)
              ? countActiveFilters(getTableFilterState(splitState.table))
              : 0
          }
        />
      )}

      {popoverContent}

      {searchBar && searchBar.table.isConnected && (
        <SheetSearchBar
          table={searchBar.table}
          initialColId={searchBar.colId}
          onClose={() => setSearchBar(null)}
        />
      )}

      {groupModal && groupModal.table.isConnected && (() => {
        const schema = extractTableSchemaForGrouping(groupModal.table);
        const groupOpts = schema.columns.filter((c) => !c.isNumeric).map((c) => ({ id: c.id, label: c.label }));
        const fallbackGroupOpts =
          groupOpts.length > 0 ? groupOpts : schema.columns.map((c) => ({ id: c.id, label: c.label }));
        const metricOpts = schema.columns
          .filter((c) => c.isNumeric)
          .map((c) => ({ id: c.id, label: c.label, defaultOp: "sum" as const }));

        return (
          <SheetGroupConfigModal
            open={true}
            groupOptions={fallbackGroupOpts}
            metricOptions={metricOpts}
            savedViews={groupModal.savedViews}
            config={groupModal.config}
            onApply={(nextCfg) => {
              saveSheetGroupPrefs(groupModal.storageKey, {
                activeConfig: nextCfg,
                savedViews: groupModal.savedViews,
              });
              if (nextCfg.viewMode === "none" || nextCfg.groupByCols.length === 0) {
                setActiveGroupView((prev) => (prev?.table === groupModal.table ? null : prev));
              } else {
                setSplitState(null);
                setActiveGroupView({
                  table: groupModal.table,
                  storageKey: groupModal.storageKey,
                  config: nextCfg,
                });
              }
            }}
            onSavePreset={(name, cfg) => {
              const preset: SheetSavedViewPreset = {
                id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                config: { ...cfg, groupByCols: [...cfg.groupByCols], aggOps: { ...cfg.aggOps } },
              };
              const nextViews = [...groupModal.savedViews, preset];
              saveSheetGroupPrefs(groupModal.storageKey, {
                activeConfig: cfg,
                savedViews: nextViews,
              });
              setGroupModal((prev) => (prev ? { ...prev, config: cfg, savedViews: nextViews } : null));
            }}
            onDeletePreset={(id) => {
              const nextViews = groupModal.savedViews.filter((v) => v.id !== id);
              saveSheetGroupPrefs(groupModal.storageKey, {
                activeConfig: groupModal.config,
                savedViews: nextViews,
              });
              setGroupModal((prev) => (prev ? { ...prev, savedViews: nextViews } : null));
            }}
            onClose={() => setGroupModal(null)}
          />
        );
      })()}

      {activeGroupView && activeGroupView.table.isConnected && (
        <SheetUniversalGroupOverlay
          table={activeGroupView.table}
          storageKey={activeGroupView.storageKey}
          config={activeGroupView.config}
          onChangeConfig={(nextCfg) => {
            const prefs = loadSheetGroupPrefs(activeGroupView.storageKey);
            saveSheetGroupPrefs(activeGroupView.storageKey, {
              activeConfig: nextCfg,
              savedViews: prefs.savedViews,
            });
            setActiveGroupView((prev) => (prev ? { ...prev, config: nextCfg } : null));
          }}
          onOpenConfig={() => {
            const prefs = loadSheetGroupPrefs(activeGroupView.storageKey);
            setGroupModal({
              table: activeGroupView.table,
              storageKey: activeGroupView.storageKey,
              config: activeGroupView.config,
              savedViews: prefs.savedViews,
            });
          }}
          onClose={() => {
            const prefs = loadSheetGroupPrefs(activeGroupView.storageKey);
            saveSheetGroupPrefs(activeGroupView.storageKey, {
              activeConfig: { ...DEFAULT_SHEET_GROUP_CONFIG },
              savedViews: prefs.savedViews,
            });
            setActiveGroupView(null);
          }}
        />
      )}

      {filterPopover && filterPopover.table.isConnected && (() => {
        void filterVersion;
        const fTable = filterPopover.table;
        const fState = getTableFilterState(fTable);
        const rawCols = getFilterableColumnsForTable(fTable);
        const colOptions: FilterableColumnOption[] = rawCols.map((c) => ({
          id: c.id,
          label: c.label,
          active: isColumnFilterActive(fState.columns[c.id]),
        }));
        const uniqueValues = collectTableUniqueValues(fTable, filterPopover.colId);
        const fStats = filterStatsMap.get(fTable) ?? applyFiltersToTable(fTable);
        return (
          <SheetColumnFilterPopover
            open={true}
            position={{ top: filterPopover.top, left: filterPopover.left }}
            columns={colOptions}
            selectedColId={filterPopover.colId}
            onSelectColId={(nextId) =>
              setFilterPopover((prev) => (prev ? { ...prev, colId: nextId } : null))
            }
            filterState={fState}
            uniqueValues={uniqueValues}
            totalRows={fStats.total}
            visibleRows={fStats.visible}
            onChangeQuickSearch={(q) =>
              updateTableFilterState(fTable, (prev) => ({ ...prev, quickSearch: q }))
            }
            onApplyColumnRule={(cid, rule) =>
              updateTableFilterState(fTable, (prev) => {
                const nextCols = { ...prev.columns };
                if (!rule || !isColumnFilterActive(rule)) {
                  delete nextCols[cid];
                } else {
                  nextCols[cid] = rule;
                }
                return { ...prev, columns: nextCols };
              })
            }
            sortState={getTableSortState(fTable)}
            onChangeSort={(cid, dir) =>
              updateTableSortState(fTable, dir ? { colId: cid, direction: dir } : null)
            }
            onClearAll={() => {
              updateTableFilterState(fTable, () => EMPTY_SHEET_FILTER_STATE);
              updateTableSortState(fTable, null);
            }}
            onClose={() => setFilterPopover(null)}
          />
        );
      })()}

      {contextMenu && (
        <div
          data-ds-sheet-portal="true"
          style={{
            position: "fixed",
            top: `${contextMenu.y}px`,
            left: `${contextMenu.x}px`,
            zIndex: 9999,
          }}
          className="w-54 bg-white rounded-lg border border-slate-200 shadow-2xl py-1 text-xs text-slate-700"
        >
          <div className="px-3 py-1 text-[10.5px] font-bold text-slate-400 border-b border-slate-100 truncate">
            {contextMenu.colLabel}
          </div>
          <button
            type="button"
            onClick={() => {
              const colId = contextMenu.origColIdx !== null ? String(contextMenu.origColIdx) : "ALL";
              setSearchBar({ table: contextMenu.table, colId });
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
          >
            <Search className="size-3.5 text-amber-600" />
            <span>이 컬럼에서 검색...</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const colId = contextMenu.origColIdx !== null ? String(contextMenu.origColIdx) : undefined;
              openFilterPopoverForTable(contextMenu.table, colId, contextMenu.x, contextMenu.y);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
          >
            <Filter className="size-3.5 text-indigo-600" />
            <span>이 컬럼 필터...</span>
          </button>
          {contextMenu.origColIdx !== null && (
            <>
              <button
                type="button"
                onClick={() => {
                  updateTableSortState(contextMenu.table, {
                    colId: String(contextMenu.origColIdx),
                    direction: "asc",
                  });
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-teal-50 hover:text-teal-700 cursor-pointer"
              >
                <ArrowUpAZ className="size-3.5 text-teal-600" />
                <span>오름차순 정렬 (▲)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  updateTableSortState(contextMenu.table, {
                    colId: String(contextMenu.origColIdx),
                    direction: "desc",
                  });
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-teal-50 hover:text-teal-700 cursor-pointer"
              >
                <ArrowDownZA className="size-3.5 text-teal-600" />
                <span>내림차순 정렬 (▼)</span>
              </button>
              {getTableSortState(contextMenu.table) && (
                <button
                  type="button"
                  onClick={() => {
                    updateTableSortState(contextMenu.table, null);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-50 text-slate-600 cursor-pointer"
                >
                  <RotateCcw className="size-3.5 text-slate-400" />
                  <span>정렬 해제 (원래 순서)</span>
                </button>
              )}
            </>
          )}
          {contextMenu.isSimpleHeader && contextMenu.origColIdx !== null && (
            <button
              type="button"
              disabled={!contextMenu.canHide}
              onClick={() => {
                const idx = contextMenu.origColIdx!;
                updateTableLayout(contextMenu.table, (prev) =>
                  prev.hidden.includes(idx) ? prev : { ...prev, hidden: [...prev.hidden, idx] }
                );
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 cursor-pointer"
            >
              <EyeOff className="size-3.5" />
              <span>이 컬럼 숨기기</span>
            </button>
          )}
          {contextMenu.hasCustomWidths && (
            <button
              type="button"
              onClick={() => {
                updateTableLayout(contextMenu.table, (prev) => ({ ...prev, widths: {} }));
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-50 cursor-pointer"
            >
              <MoveHorizontal className="size-3.5 text-slate-500" />
              <span>컬럼 너비 초기화</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSplitState({ table: contextMenu.table, mode: "vertical" });
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
          >
            <Columns2 className="size-3.5 text-indigo-600" />
            <span>시트 세로 분할 (좌/우)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSplitState({ table: contextMenu.table, mode: "horizontal" });
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
          >
            <Rows2 className="size-3.5 text-indigo-600" />
            <span>시트 가로 분할 (상/하)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSplitState({ table: contextMenu.table, mode: "both" });
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
          >
            <Grid2x2 className="size-3.5 text-indigo-600" />
            <span>시트 4분할 (가로+세로)</span>
          </button>
          <button
            type="button"
            onClick={() => openPopoverForTable(contextMenu.table, contextMenu.x, contextMenu.y)}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
          >
            <SlidersHorizontal className="size-3.5" />
            <span>컬럼 · 행 설정 열기</span>
          </button>
          {(contextMenu.isCustomized || contextMenu.hasActiveFilters || splitState?.table === contextMenu.table) && (
            <button
              type="button"
              onClick={() => {
                const targetTable = contextMenu.table;
                const colCount = getDataHeaderCells(targetTable).length;
                const defaultHidden = getDefaultHiddenIndices(targetTable);
                const def = createDefaultLayout(colCount, defaultHidden);
                filterStateMap.delete(targetTable);
                sortStateMap.delete(targetTable);
                clearTableSearchHighlights(targetTable);
                setSearchBar((prev) => (prev?.table === targetTable ? null : prev));
                setSplitState((prev) => (prev?.table === targetTable ? null : prev));
                saveTableLayout(targetTable, def);
                applyLayoutToTable(targetTable, def);
                refreshPillForTable(targetTable);
                setFilterVersion((v) => v + 1);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 border-t border-slate-100 mt-0.5 pt-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="size-3.5" />
              <span>이 시트 초기화 (레이아웃 · 필터 · 정렬)</span>
            </button>
          )}
        </div>
      )}

      {guideLine?.kind === "col-hover" && (
        <div
          data-ds-sheet-portal="true"
          style={{
            position: "fixed",
            left: `${guideLine.x - 1}px`,
            top: `${guideLine.top}px`,
            height: `${guideLine.height}px`,
            width: "3px",
            zIndex: 9995,
          }}
          className="bg-indigo-500/80 pointer-events-none rounded-full"
        />
      )}

      {guideLine?.kind === "col-drag" && (
        <>
          <div
            data-ds-sheet-portal="true"
            style={{
              position: "fixed",
              left: `${guideLine.x - 1}px`,
              top: `${guideLine.top}px`,
              height: `${guideLine.height}px`,
              width: "2px",
              zIndex: 9998,
            }}
            className="bg-indigo-600 pointer-events-none"
          />
          <div
            data-ds-sheet-portal="true"
            style={{
              position: "fixed",
              left: `${guideLine.badgeX}px`,
              top: `${guideLine.badgeY}px`,
              zIndex: 9999,
            }}
            className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-bold shadow-lg pointer-events-none"
          >
            {guideLine.label}
          </div>
        </>
      )}

      {guideLine?.kind === "row-hover" && (
        <div
          data-ds-sheet-portal="true"
          style={{
            position: "fixed",
            left: `${guideLine.left}px`,
            top: `${guideLine.y - 1}px`,
            width: `${guideLine.width}px`,
            height: "2px",
            zIndex: 9995,
          }}
          className="bg-indigo-500/70 pointer-events-none"
        />
      )}

      {guideLine?.kind === "row-drag" && (
        <>
          <div
            data-ds-sheet-portal="true"
            style={{
              position: "fixed",
              left: `${guideLine.left}px`,
              top: `${guideLine.y - 1}px`,
              width: `${guideLine.width}px`,
              height: "2px",
              zIndex: 9998,
            }}
            className="bg-indigo-600 pointer-events-none"
          />
          <div
            data-ds-sheet-portal="true"
            style={{
              position: "fixed",
              left: `${guideLine.badgeX}px`,
              top: `${guideLine.badgeY}px`,
              zIndex: 9999,
            }}
            className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-bold shadow-lg pointer-events-none"
          >
            {guideLine.label}
          </div>
        </>
      )}

      {guideLine?.kind === "col-drop" && (
        <>
          {guideLine.x >= 0 && (
            <div
              data-ds-sheet-portal="true"
              style={{
                position: "fixed",
                left: `${guideLine.x - 1.5}px`,
                top: `${guideLine.top}px`,
                height: `${guideLine.height}px`,
                width: "3px",
                zIndex: 9998,
              }}
              className="bg-indigo-600 pointer-events-none rounded-full shadow-xs"
            />
          )}
          <div
            data-ds-sheet-portal="true"
            style={{
              position: "fixed",
              left: `${guideLine.ghostX}px`,
              top: `${guideLine.ghostY}px`,
              zIndex: 9999,
            }}
            className="px-2.5 py-1 rounded-md bg-indigo-600 text-white text-[11px] font-bold shadow-xl pointer-events-none inline-flex items-center gap-1"
          >
            <GripVertical className="size-3 opacity-80" />
            <span>{guideLine.label}</span>
          </div>
        </>
      )}
    </>,
    document.body
  );
}
