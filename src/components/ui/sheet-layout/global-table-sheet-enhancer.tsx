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
} from "lucide-react";

type StoredTableLayout = {
  order: number[];
  widths: Record<number, number>;
  hidden: number[];
  rowHeight: number | null;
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

const layoutCache = new WeakMap<HTMLTableElement, StoredTableLayout>();
const scrollHostMap = new WeakMap<HTMLTableElement, HTMLElement>();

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
  const firstRow = thead.rows[0];
  if (!firstRow || firstRow.cells.length < 2) return false;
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
  const headerRow = thead.rows[0];
  const cells = headerRow.cells;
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

/**
 * React가 동일 위치의 <table> DOM 노드를 viewMode 전환 등에 재사용하는 경우를 감지해
 * 이전 뷰모드의 캐시/인덱스를 깔끔하게 초기화한다.
 */
function reconcileReusedTableIfNeeded(table: HTMLTableElement) {
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return;
  const cells = Array.from(thead.rows[0].cells);
  const labelMultiset = cells
    .map((c, i) => getHeaderLabel(c, i))
    .sort()
    .join("\u0001");
  const prevSig = table.dataset.dsHeaderSetSig;
  if (prevSig && prevSig !== `${cells.length}:${labelMultiset}`) {
    // Table structure changed (e.g. viewMode switched on reused <table>)
    layoutCache.delete(table);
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

    table.querySelectorAll("th, td, col").forEach((el) => {
      const h = el as HTMLElement;
      delete h.dataset.dsColOrig;
      delete h.dataset.dsSpanStart;
      delete h.dataset.dsSpanLen;
      delete h.dataset.dsColHidden;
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
  table.dataset.dsHeaderSetSig = `${cells.length}:${labelMultiset}`;
}

function ensureHeaderOriginIndices(table: HTMLTableElement): HTMLTableCellElement[] {
  reconcileReusedTableIfNeeded(table);
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return [];
  const cells = Array.from(thead.rows[0].cells);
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
  const cells = ensureHeaderOriginIndices(table);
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

function createDefaultLayout(colCount: number): StoredTableLayout {
  return {
    order: Array.from({ length: colCount }, (_, i) => i),
    widths: {},
    hidden: [],
    rowHeight: null,
  };
}

function normalizeLayout(raw: Partial<StoredTableLayout> | null | undefined, colCount: number): StoredTableLayout {
  const def = createDefaultLayout(colCount);
  if (!raw || typeof raw !== "object") return def;

  let order = def.order;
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

  let hidden: number[] = [];
  if (Array.isArray(raw.hidden)) {
    const validHidden = Array.from(
      new Set(
        raw.hidden.filter(
          (n): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < colCount
        )
      )
    );
    if (validHidden.length < colCount) {
      hidden = validHidden;
    }
  }

  const rowHeight =
    typeof raw.rowHeight === "number" && Number.isFinite(raw.rowHeight)
      ? Math.max(22, Math.min(120, Math.round(raw.rowHeight)))
      : null;

  return { order, widths, hidden, rowHeight };
}

function isLayoutCustomized(layout: StoredTableLayout, colCount: number): boolean {
  if (layout.rowHeight !== null) return true;
  if (layout.hidden.length > 0) return true;
  if (Object.keys(layout.widths).length > 0) return true;
  if (layout.order.length === colCount && layout.order.some((v, i) => v !== i)) return true;
  return false;
}

function loadTableLayout(table: HTMLTableElement): StoredTableLayout {
  reconcileReusedTableIfNeeded(table);
  const cached = layoutCache.get(table);
  const colCount = table.tHead?.rows[0]?.cells.length ?? 0;
  if (cached) {
    const norm = normalizeLayout(cached, colCount);
    layoutCache.set(table, norm);
    return norm;
  }
  const key = getTableStorageKey(table);
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredTableLayout>;
      const norm = normalizeLayout(parsed, colCount);
      layoutCache.set(table, norm);
      return norm;
    }
  } catch {}
  const def = createDefaultLayout(colCount);
  layoutCache.set(table, def);
  return def;
}

function saveTableLayout(table: HTMLTableElement, layout: StoredTableLayout) {
  const colCount = table.tHead?.rows[0]?.cells.length ?? 0;
  const norm = normalizeLayout(layout, colCount);
  layoutCache.set(table, norm);
  const key = getTableStorageKey(table);
  try {
    if (!isLayoutCustomized(norm, colCount)) {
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
    if (prev && prev.tagName === "TH") {
      return prev;
    }
  }
  return null;
}

export function GlobalTableSheetEnhancer() {
  const [mounted, setMounted] = useState(false);
  const [hoverPill, setHoverPill] = useState<HoverPillState | null>(null);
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
  hoverPillRef.current = hoverPill;
  popoverTableRef.current = popoverTable;

  const lastHoverEdgeElRef = useRef<HTMLElement | null>(null);

  const clearEdgeHoverAttr = useCallback(() => {
    if (lastHoverEdgeElRef.current) {
      delete lastHoverEdgeElRef.current.dataset.dsResizeHover;
      lastHoverEdgeElRef.current = null;
    }
  }, []);

  const applyLayoutToTable = useCallback((table: HTMLTableElement, layout?: StoredTableLayout) => {
    if (!isEnhanceableTable(table)) return;
    reconcileReusedTableIfNeeded(table);
    const activeLayout = layout ?? loadTableLayout(table);
    const simple = isSimpleHeaderTable(table);
    const headerCells = ensureHeaderOriginIndices(table);
    const colCount = headerCells.length;
    if (colCount < 2) return;

    const norm = normalizeLayout(activeLayout, colCount);
    layoutCache.set(table, norm);

    isApplyingRef.current = true;
    try {
      table.dataset.dsSheetActive = "true";

      // 1. Row height
      if (norm.rowHeight !== null) {
        table.dataset.dsRowHeight = "custom";
        table.style.setProperty("--ds-row-h", `${norm.rowHeight}px`);
      } else if (table.dataset.dsRowHeight === "custom") {
        delete table.dataset.dsRowHeight;
        table.style.removeProperty("--ds-row-h");
      }

      if (!simple) return;

      const hiddenSet = new Set(norm.hidden);
      const visibleCount = Math.max(1, colCount - hiddenSet.size);
      const hasCustomWidths = Object.keys(norm.widths).length > 0;

      // Map origColIdx -> visible display position (0..visibleCount-1)
      const orderPosByOrig = new Map<number, number>();
      norm.order.forEach((origIdx, pos) => orderPosByOrig.set(origIdx, pos));

      const syncSpannedSummaryRow = (tr: HTMLTableRowElement) => {
        const cells = Array.from(tr.cells);
        // Skip rows with rowSpan > 1
        if (cells.some((c) => c.rowSpan > 1)) return;

        // Tag original span [start, len] on first encounter
        let anyTagged = cells.some((c) => c.dataset.dsSpanStart !== undefined);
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
          if (tr.cells[i] !== sorted[i].cell) {
            needsReorder = true;
            break;
          }
        }
        if (needsReorder) {
          for (const m of sorted) {
            tr.appendChild(m.cell);
          }
        }
      };

      const syncRow = (tr: HTMLTableRowElement) => {
        // Single full-width empty/banner cell
        if (tr.cells.length === 1 && tr.cells[0].colSpan >= 2) {
          const td = tr.cells[0];
          if (!td.dataset.dsOrigColspan) {
            td.dataset.dsOrigColspan = String(td.colSpan);
          }
          td.colSpan = hiddenSet.size > 0 ? visibleCount : Number(td.dataset.dsOrigColspan);
          return;
        }

        // Row with colSpan > 1 (e.g. sticky TOTAL row in thead/tfoot or subtotal row in tbody)
        let hasSpan = tr.cells.length !== colCount;
        if (!hasSpan) {
          for (let i = 0; i < tr.cells.length; i++) {
            if (tr.cells[i].colSpan > 1 || tr.cells[i].rowSpan > 1) {
              hasSpan = true;
              break;
            }
          }
        }
        if (hasSpan) {
          syncSpannedSummaryRow(tr);
          return;
        }

        const cells = Array.from(tr.cells);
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
          if (Number(tr.cells[i]?.dataset.dsColOrig) !== norm.order[i]) {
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
        const cols = Array.from(colgroup.querySelectorAll(":scope > col")) as HTMLTableColElement[];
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
        let totalW = 0;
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
    const colCount = table.tHead?.rows[0]?.cells.length ?? 0;
    const top = visRect.top >= 34 ? visRect.top - 25 : visRect.top + 4;
    const right = Math.max(8, window.innerWidth - visRect.right + 4);
    setHoverPill({
      table,
      top,
      right,
      hiddenCount: layout.hidden.length,
      isCustomized: isLayoutCustomized(layout, colCount),
      isSimpleHeader: isSimpleHeaderTable(table),
    });
  }, []);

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
        const layout = loadTableLayout(t);
        const colCount = t.tHead?.rows[0]?.cells.length ?? 0;
        if (isLayoutCustomized(layout, colCount) || t.dataset.dsSheetActive === "true") {
          applyLayoutToTable(t, layout);
        }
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
        const layout = loadTableLayout(t as HTMLTableElement);
        const colCount = t.tHead?.rows[0]?.cells.length ?? 0;
        if (isLayoutCustomized(layout, colCount)) {
          applyLayoutToTable(t as HTMLTableElement, layout);
        }
      }
    });

    const observer = new MutationObserver((mutations) => {
      if (isApplyingRef.current) return;
      for (const m of mutations) {
        if (m.type === "childList") {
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

    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [applyLayoutToTable]);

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
            (c) => c.dataset.dsColHidden !== "true"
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
        if (hoverPillRef.current) scheduleHidePill();
        return;
      }

      cancelHideTimer();
      if (hoverPillRef.current?.table !== table) {
        refreshPillForTable(table);
      }

      // 1) Check header divider hover (both sides of border!)
      const th = target.closest("th") as HTMLTableCellElement | null;
      if (th && th.closest("thead") === table.tHead && isSimpleHeaderTable(table)) {
        const resizeTh = hitTestHeaderResizeTarget(th, e.clientX);
        if (resizeTh) {
          const rect = resizeTh.getBoundingClientRect();
          if (lastHoverEdgeElRef.current !== th) {
            clearEdgeHoverAttr();
            th.dataset.dsResizeHover = "col";
            lastHoverEdgeElRef.current = th;
          }
          setGuideLine({
            kind: "col-hover",
            x: rect.right,
            top: rect.top,
            height: rect.height,
          });
          return;
        }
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

      setContextMenu(null);
      if (popoverTableRef.current) {
        setPopoverTable(null);
      }

      if (window.innerWidth < 768) return;
      const table = target.closest("table") as HTMLTableElement | null;
      if (!isEnhanceableTable(table)) return;

      // 1) Column resize on thead th border (right edge or left spill of next th)
      const th = target.closest("th") as HTMLTableCellElement | null;
      if (th && th.closest("thead") === table.tHead && isSimpleHeaderTable(table)) {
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

      setContextMenu({
        table,
        x,
        y,
        origColIdx,
        colLabel,
        isSimpleHeader: simple,
        canHide: simple && visibleCount > 1,
        hasCustomWidths: Object.keys(layout.widths).length > 0,
        isCustomized: isLayoutCustomized(layout, headerCells.length),
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setContextMenu(null);
        setPopoverTable(null);
      }
    };

    const onScrollOrResize = () => {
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
      const colCount = popoverTable.tHead?.rows[0]?.cells.length ?? 0;
      const def = createDefaultLayout(colCount);
      saveTableLayout(popoverTable, def);
      applyLayoutToTable(popoverTable, def);
      refreshPillForTable(popoverTable);
      setPopoverVersion((v) => v + 1);
    };

    popoverContent = (
      <div
        data-ds-sheet-portal="true"
        style={{ position: "fixed", top: `${popoverPos.top}px`, left: `${popoverPos.left}px`, zIndex: 9999 }}
        className="w-80 bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden text-xs text-slate-800"
      >
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <span className="font-bold text-slate-800 inline-flex items-center gap-1.5">
            <Columns3 className="size-3.5 text-indigo-600" />
            시트 컬럼 · 행 설정
          </span>
          <button
            type="button"
            onClick={handleResetAll}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold text-slate-600 hover:bg-slate-200/70 cursor-pointer"
            title="이 시트의 컬럼 순서, 너비, 숨김 및 행 높이를 기본값으로 복원"
          >
            <RotateCcw className="size-3" /> 초기화
          </button>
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
            <div className="py-3 text-[11px] text-slate-500 text-center">
              다단 병합 헤더 테이블입니다. 행 높이 조절을 사용할 수 있습니다.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-slate-700">
                  컬럼 표시 · 순서 ({visibleCount}/{cols.length})
                </span>
                <div className="flex items-center gap-2">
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
      {hoverPill && hoverPill.table.isConnected && !popoverTable && (
        <div
          data-ds-sheet-portal="true"
          style={{
            position: "fixed",
            top: `${hoverPill.top}px`,
            right: `${hoverPill.right}px`,
            zIndex: 9990,
          }}
          onMouseEnter={() => {
            if (hidePillTimerRef.current !== null) {
              window.clearTimeout(hidePillTimerRef.current);
              hidePillTimerRef.current = null;
            }
          }}
          onMouseLeave={() => {
            if (!popoverTableRef.current) {
              hidePillTimerRef.current = window.setTimeout(() => setHoverPill(null), 200);
            }
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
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

      {popoverContent}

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
            onClick={() => openPopoverForTable(contextMenu.table, contextMenu.x, contextMenu.y)}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
          >
            <SlidersHorizontal className="size-3.5" />
            <span>컬럼 · 행 설정 열기</span>
          </button>
          {contextMenu.isCustomized && (
            <button
              type="button"
              onClick={() => {
                const colCount = contextMenu.table.tHead?.rows[0]?.cells.length ?? 0;
                const def = createDefaultLayout(colCount);
                saveTableLayout(contextMenu.table, def);
                applyLayoutToTable(contextMenu.table, def);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 border-t border-slate-100 mt-0.5 pt-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="size-3.5" />
              <span>이 시트 레이아웃 초기화</span>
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
