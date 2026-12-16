"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Columns2,
  Rows2,
  Grid2x2,
  X,
  Maximize2,
  Minimize2,
  Filter,
  RotateCcw,
  Search,
} from "lucide-react";

export type SheetSplitMode = "none" | "vertical" | "horizontal" | "both";

export const SHEET_SPLIT_REQUEST_EVENT = "duksan-sheet-split-request";
export const SHEET_SPLIT_STATE_EVENT = "duksan-sheet-split-state";

export function requestTableSplit(table: HTMLTableElement | null, mode: SheetSplitMode) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(SHEET_SPLIT_REQUEST_EVENT, {
      detail: { table, mode },
    })
  );
}

/**
 * 버튼/컨트롤 요소 기준으로 가장 가까운 네이티브 시트 <table>을 탐색합니다.
 */
export function findNearestNativeTable(anchorEl: HTMLElement | null): HTMLTableElement | null {
  if (!anchorEl) return null;
  let cur: HTMLElement | null = anchorEl.parentElement;
  for (let depth = 0; depth < 8 && cur && cur !== document.body; depth++) {
    const found = cur.querySelector('table[data-sheet-managed="native"]') as HTMLTableElement | null;
    if (found && found.isConnected && found.offsetParent !== null) {
      return found;
    }
    if (cur.dataset.screenCode) break;
    cur = cur.parentElement;
  }
  return null;
}

function findSplitDockHost(table: HTMLTableElement): HTMLElement {
  let cur: HTMLElement | null = table.parentElement;
  let best: HTMLElement = table.parentElement || table;
  for (let depth = 0; depth < 4 && cur && cur !== document.body; depth++) {
    if (cur.dataset.screenCode) break;
    const st = window.getComputedStyle(cur);
    const hasScroll =
      st.overflow === "auto" ||
      st.overflow === "scroll" ||
      st.overflowX === "auto" ||
      st.overflowX === "scroll" ||
      st.overflowY === "auto" ||
      st.overflowY === "scroll";
    if (hasScroll) {
      best = cur;
      if (cur.getBoundingClientRect().height >= 160) {
        return cur;
      }
    }
    cur = cur.parentElement;
  }
  return best;
}

function computeDockRect(
  table: HTMLTableElement,
  mode: SheetSplitMode
): {
  top: number;
  left: number;
  width: number;
  height: number;
} | null {
  if (!table.isConnected || table.offsetParent === null) return null;
  const host = findSplitDockHost(table);
  const rect = host.getBoundingClientRect();
  if (rect.width < 120 || rect.height < 40) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = Math.max(8, Math.round(rect.left));
  const top = Math.max(8, Math.round(rect.top));
  const right = Math.min(vw - 8, Math.round(rect.right));
  const rawBottom = Math.min(vh - 8, Math.round(rect.bottom));

  const width = Math.max(320, right - left);
  const hostVisibleHeight = Math.max(0, rawBottom - top);
  // 좌/우 세로 분할은 원래 시트 높이에 맞춰 아래쪽 다른 테이블을 가리지 않도록 하고,
  // 상/하 가로 분할 및 4분할은 최소 높이를 확보합니다.
  const minHeight = Math.min(mode === "vertical" ? 130 : 240, vh - top - 8);
  const height = Math.max(minHeight, hostVisibleHeight);

  return { top, left, width, height };
}

/**
 * 원본 <table>을 분할 패널에 표시하기 위해 안전하게 복제합니다.
 * - 중복 id 제거, data-sheet-disable="true" 부여
 * - <input>/<select>/<textarea>의 실시간 값/체크 상태 동기화
 */
function cloneTableForSplitPane(sourceTable: HTMLTableElement): HTMLTableElement {
  const clone = sourceTable.cloneNode(true) as HTMLTableElement;
  clone.dataset.sheetDisable = "true";
  clone.removeAttribute("data-sheet-managed");
  clone.removeAttribute("data-ds-sheet-active");
  clone.removeAttribute("id");
  clone.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));

  // 1) 원본 테이블 전체 픽셀 너비 고정 (분할 패널이 좁아져도 컬럼이 찌그러지지 않고 가로 스크롤 생성)
  const sourceRect = sourceTable.getBoundingClientRect();
  const lockedTableW = Math.round(Math.max(sourceRect.width, sourceTable.scrollWidth));
  if (lockedTableW > 0) {
    clone.style.width = `${lockedTableW}px`;
    clone.style.minWidth = `${lockedTableW}px`;
    clone.style.maxWidth = `${lockedTableW}px`;
    clone.style.tableLayout = "fixed";
  }

  // 2) 원본 헤더 셀별 실제 렌더링 픽셀 너비를 그대로 고정
  const srcHead = sourceTable.tHead;
  const dstHead = clone.tHead;
  if (srcHead && dstHead) {
    const rowCount = Math.min(srcHead.rows.length, dstHead.rows.length);
    for (let r = 0; r < rowCount; r++) {
      const srcRow = srcHead.rows[r];
      const dstRow = dstHead.rows[r];
      const rowH = Math.round(srcRow.getBoundingClientRect().height);
      if (rowH > 0) dstRow.style.height = `${rowH}px`;
      const cellCount = Math.min(srcRow.cells.length, dstRow.cells.length);
      for (let c = 0; c < cellCount; c++) {
        const srcCell = srcRow.cells[c];
        const dstCell = dstRow.cells[c];
        if (srcCell.dataset.dsColHidden === "true") continue;
        const w = Math.round(srcCell.getBoundingClientRect().width);
        if (w > 0) {
          dstCell.style.width = `${w}px`;
          dstCell.style.minWidth = `${w}px`;
          dstCell.style.maxWidth = `${w}px`;
        }
      }
    }
  }

  // 3) 원본 각 행의 높이를 동일하게 고정 (좌/우 분할 시 행 수평 정렬 완벽 유지)
  const bodyCount = Math.min(sourceTable.tBodies.length, clone.tBodies.length);
  for (let b = 0; b < bodyCount; b++) {
    const srcBody = sourceTable.tBodies[b];
    const dstBody = clone.tBodies[b];
    const rowCount = Math.min(srcBody.rows.length, dstBody.rows.length);
    for (let r = 0; r < rowCount; r++) {
      const srcTr = srcBody.rows[r];
      const dstTr = dstBody.rows[r];
      if (srcTr.dataset.dsRowFiltered === "true") continue;
      const h = Math.round(srcTr.getBoundingClientRect().height);
      if (h > 0) dstTr.style.height = `${h}px`;
    }
  }

  // 4) 실시간 폼 컨트롤 상태 복사
  const srcControls = sourceTable.querySelectorAll("input, select, textarea");
  const dstControls = clone.querySelectorAll("input, select, textarea");
  const len = Math.min(srcControls.length, dstControls.length);
  for (let i = 0; i < len; i++) {
    const s = srcControls[i];
    const d = dstControls[i];
    if (s instanceof HTMLInputElement && d instanceof HTMLInputElement) {
      if (s.type === "checkbox" || s.type === "radio") {
        d.checked = s.checked;
      } else {
        d.value = s.value;
      }
    } else if (s instanceof HTMLSelectElement && d instanceof HTMLSelectElement) {
      d.selectedIndex = s.selectedIndex;
      d.value = s.value;
    } else if (s instanceof HTMLTextAreaElement && d instanceof HTMLTextAreaElement) {
      d.value = s.value;
    }
  }

  return clone;
}

/**
 * 복제된 테이블 내부의 요소를 원본 React <table>의 정확히 대응되는 요소로 역추적합니다.
 */
function resolveRealElementInSource(
  sourceTable: HTMLTableElement,
  clonedTable: HTMLTableElement,
  clonedTarget: HTMLElement
): HTMLElement | null {
  const clonedTr = clonedTarget.closest("tr") as HTMLTableRowElement | null;
  if (!clonedTr) return null;
  const clonedSection = clonedTr.parentElement as HTMLTableSectionElement | null;
  if (!clonedSection) return null;

  const sectionTag = clonedSection.tagName.toUpperCase();
  const clonedSections = Array.from(clonedTable.children).filter(
    (el) => el.tagName.toUpperCase() === sectionTag
  );
  const sectionIdx = clonedSections.indexOf(clonedSection);
  if (sectionIdx < 0) return null;

  const sourceSections = Array.from(sourceTable.children).filter(
    (el) => el.tagName.toUpperCase() === sectionTag
  );
  const sourceSection = sourceSections[sectionIdx] as HTMLTableSectionElement | undefined;
  if (!sourceSection) return null;

  const rowIdx = Array.from(clonedSection.rows).indexOf(clonedTr);
  if (rowIdx < 0) return null;
  const sourceTr = sourceSection.rows[rowIdx];
  if (!sourceTr) return null;

  if (clonedTarget === clonedTr) return sourceTr;

  const clonedCell = clonedTarget.closest("td, th") as HTMLTableCellElement | null;
  if (!clonedCell) return sourceTr;
  const cellIdx = Array.from(clonedTr.cells).indexOf(clonedCell);
  if (cellIdx < 0) return null;
  const sourceCell = sourceTr.cells[cellIdx];
  if (!sourceCell) return null;

  if (clonedTarget === clonedCell) return sourceCell;

  // 같은 셀 내부에서 동일한 태그의 인덱스를 매칭 (button, input, select, textarea, a 등)
  const tag = clonedTarget.tagName.toLowerCase();
  const clonedMatches = Array.from(clonedCell.querySelectorAll(tag));
  const matchIdx = clonedMatches.indexOf(clonedTarget);
  if (matchIdx < 0) return sourceCell;
  const sourceMatches = Array.from(sourceCell.querySelectorAll(tag));
  return (sourceMatches[matchIdx] as HTMLElement | undefined) ?? sourceCell;
}

function dispatchReactValueChange(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string
) {
  const proto =
    el instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) {
    setter.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

type PaneId = "tl" | "tr" | "bl" | "br";

type SheetSplitOverlayProps = {
  table: HTMLTableElement | null;
  mode: SheetSplitMode;
  onChangeMode: (mode: SheetSplitMode) => void;
  onClose: () => void;
  onOpenSearch?: () => void;
  onOpenFilter?: (anchorEl: HTMLElement) => void;
  activeFilterCount?: number;
};

/**
 * K-System / Excel 스타일 범용 시트 분할 오버레이 (세로 분할 · 가로 분할 · 4분할)
 * - 원본 React <table>의 DOM 계층을 전혀 건드리지 않고 실시간 복제 + 양방향 이벤트 포워딩으로 동작
 * - 좌/우 세로 분할 시 세로 스크롤 동기화 + 가로 스크롤 독립
 * - 상/하 가로 분할 시 가로 스크롤 동기화 + 세로 스크롤 독립
 * - 4분할 시 가로·세로 축별 스크롤 동기화 + 드래그 분할선 지원
 */
export function SheetSplitOverlay({
  table,
  mode,
  onChangeMode,
  onClose,
  onOpenSearch,
  onOpenFilter,
  activeFilterCount = 0,
}: SheetSplitOverlayProps) {
  const [dockRect, setDockRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [splitX, setSplitX] = useState(44); // % (좌측 비율)
  const [splitY, setSplitY] = useState(46); // % (상단 비율)
  const [draggingAxis, setDraggingAxis] = useState<"x" | "y" | "both" | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const paneRefs = useRef<Record<PaneId, HTMLDivElement | null>>({
    tl: null,
    tr: null,
    bl: null,
    br: null,
  });
  const scrollSyncLockRef = useRef(false);

  const syncPanesFromSource = useCallback(() => {
    if (!table || !table.isConnected) return;
    const activeIds: PaneId[] =
      mode === "vertical"
        ? ["tl", "tr"]
        : mode === "horizontal"
        ? ["tl", "bl"]
        : mode === "both"
        ? ["tl", "tr", "bl", "br"]
        : [];

    for (const pid of activeIds) {
      const paneEl = paneRefs.current[pid];
      if (!paneEl) continue;

      // 사용자가 해당 패널 내부 <input>/<textarea>/<select>를 직접 편집 중이면 포커스 보호
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        paneEl.contains(activeEl) &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT")
      ) {
        continue;
      }

      const prevTop = paneEl.scrollTop;
      const prevLeft = paneEl.scrollLeft;
      const cloned = cloneTableForSplitPane(table);
      paneEl.replaceChildren(cloned);
      paneEl.scrollTop = prevTop;
      paneEl.scrollLeft = prevLeft;
    }
  }, [table, mode]);

  // 1) Dock 위치 추적 + 탭 전환/언마운트 감지
  useEffect(() => {
    if (!table || mode === "none") {
      setDockRect(null);
      return;
    }

    const updateRect = () => {
      if (!table.isConnected || table.offsetParent === null) {
        onClose();
        return;
      }
      const next = computeDockRect(table, mode);
      if (!next) {
        onClose();
        return;
      }
      setDockRect((prev) =>
        prev &&
        prev.top === next.top &&
        prev.left === next.left &&
        prev.width === next.width &&
        prev.height === next.height
          ? prev
          : next
      );
    };

    updateRect();
    const host = findSplitDockHost(table);
    const ro = new ResizeObserver(updateRect);
    ro.observe(host);
    ro.observe(table);
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [table, mode, onClose]);

  const isDockReady = dockRect !== null;

  // 2) 원본 테이블 변경 감지(필터/감사컬럼/데이터갱신/정렬/편집) -> 모든 분할 패널 즉시 동기화
  useEffect(() => {
    if (!table || mode === "none" || !isDockReady) return;

    syncPanesFromSource();
    const rafId = window.requestAnimationFrame(() => syncPanesFromSource());

    let scheduled = false;
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      window.requestAnimationFrame(() => {
        scheduled = false;
        syncPanesFromSource();
      });
    };

    const observer = new MutationObserver(schedule);
    observer.observe(table, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        "class",
        "style",
        "data-ds-col-hidden",
        "data-ds-row-filtered",
        "data-ds-col-filtered",
        "data-ds-row-height",
        "data-ds-custom-widths",
        "data-ds-search-match",
        "data-ds-search-current",
      ],
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [table, mode, isDockReady, syncPanesFromSource, expanded]);

  // 3) 분할선 드래그 리사이즈
  useEffect(() => {
    if (!draggingAxis) return;
    document.body.style.userSelect = "none";
    document.body.style.cursor =
      draggingAxis === "x" ? "col-resize" : draggingAxis === "y" ? "row-resize" : "move";

    const onMove = (e: MouseEvent) => {
      const box = containerRef.current?.getBoundingClientRect();
      if (!box || box.width <= 0 || box.height <= 0) return;
      if (draggingAxis === "x" || draggingAxis === "both") {
        const pctX = ((e.clientX - box.left) / box.width) * 100;
        setSplitX(Math.max(15, Math.min(85, Math.round(pctX * 10) / 10)));
      }
      if (draggingAxis === "y" || draggingAxis === "both") {
        const pctY = ((e.clientY - box.top) / box.height) * 100;
        setSplitY(Math.max(15, Math.min(85, Math.round(pctY * 10) / 10)));
      }
    };

    const onUp = () => {
      setDraggingAxis(null);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [draggingAxis]);

  // 4) 축별 스크롤 동기화
  const handlePaneScroll = useCallback(
    (sourceId: PaneId) => {
      if (scrollSyncLockRef.current) return;
      const src = paneRefs.current[sourceId];
      if (!src) return;

      scrollSyncLockRef.current = true;
      try {
        const st = src.scrollTop;
        const sl = src.scrollLeft;

        if (mode === "vertical") {
          const peer = paneRefs.current[sourceId === "tl" ? "tr" : "tl"];
          if (peer && peer.scrollTop !== st) peer.scrollTop = st;
        } else if (mode === "horizontal") {
          const peer = paneRefs.current[sourceId === "tl" ? "bl" : "tl"];
          if (peer && peer.scrollLeft !== sl) peer.scrollLeft = sl;
        } else if (mode === "both") {
          if (sourceId === "tl") {
            if (paneRefs.current.tr && paneRefs.current.tr.scrollTop !== st)
              paneRefs.current.tr.scrollTop = st;
            if (paneRefs.current.bl && paneRefs.current.bl.scrollLeft !== sl)
              paneRefs.current.bl.scrollLeft = sl;
          } else if (sourceId === "tr") {
            if (paneRefs.current.tl && paneRefs.current.tl.scrollTop !== st)
              paneRefs.current.tl.scrollTop = st;
            if (paneRefs.current.br && paneRefs.current.br.scrollLeft !== sl)
              paneRefs.current.br.scrollLeft = sl;
          } else if (sourceId === "bl") {
            if (paneRefs.current.br && paneRefs.current.br.scrollTop !== st)
              paneRefs.current.br.scrollTop = st;
            if (paneRefs.current.tl && paneRefs.current.tl.scrollLeft !== sl)
              paneRefs.current.tl.scrollLeft = sl;
          } else if (sourceId === "br") {
            if (paneRefs.current.bl && paneRefs.current.bl.scrollTop !== st)
              paneRefs.current.bl.scrollTop = st;
            if (paneRefs.current.tr && paneRefs.current.tr.scrollLeft !== sl)
              paneRefs.current.tr.scrollLeft = sl;
          }
        }
      } finally {
        window.requestAnimationFrame(() => {
          scrollSyncLockRef.current = false;
        });
      }
    },
    [mode]
  );

  // 5) 복제 패널 클릭/더블클릭/입력 이벤트를 원본 React 테이블로 정확히 포워딩
  const forwardClickEvent = useCallback(
    (e: React.MouseEvent<HTMLDivElement>, kind: "click" | "dblclick") => {
      if (!table) return;
      const paneEl = e.currentTarget;
      const clonedTable = paneEl.querySelector("table") as HTMLTableElement | null;
      if (!clonedTable) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;

      // 텍스트 입력칸·셀렉트는 직접 포커스/편집 허용 (change/input에서 포워딩)
      if (
        (target.tagName === "INPUT" &&
          (target as HTMLInputElement).type !== "checkbox" &&
          (target as HTMLInputElement).type !== "radio") ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT"
      ) {
        return;
      }

      const clickable =
        (target.closest("button, a, input[type='checkbox'], input[type='radio']") as HTMLElement | null) ??
        (kind === "dblclick" ? (target.closest("tr") as HTMLElement | null) : (target.closest("td, th, tr") as HTMLElement | null));
      if (!clickable || !clonedTable.contains(clickable)) return;

      const realEl = resolveRealElementInSource(table, clonedTable, clickable);
      if (!realEl) return;

      if (kind === "click") {
        // 외부 링크 <a>는 기본 새 창 동작 유지, 나머지는 원본으로 포워딩
        if (clickable.tagName === "A" && (clickable as HTMLAnchorElement).target === "_blank") {
          return;
        }
        if (
          clickable.tagName === "BUTTON" ||
          clickable.tagName === "INPUT" ||
          clickable.tagName === "A" ||
          clickable.tagName === "TR"
        ) {
          e.preventDefault();
          if (clickable.dataset.dsCornerGear === "true") {
            realEl.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
          }
          realEl.click();
        }
      } else {
        realEl.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
      }
    },
    [table]
  );

  const forwardInputChange = useCallback(
    (e: React.FormEvent<HTMLDivElement>) => {
      if (!table) return;
      const paneEl = e.currentTarget;
      const clonedTable = paneEl.querySelector("table") as HTMLTableElement | null;
      if (!clonedTable) return;
      const target = e.target as HTMLElement | null;
      if (
        !target ||
        !(
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target instanceof HTMLSelectElement
        )
      ) {
        return;
      }
      if (target instanceof HTMLInputElement && (target.type === "checkbox" || target.type === "radio")) {
        return;
      }
      const realEl = resolveRealElementInSource(table, clonedTable, target);
      if (
        realEl &&
        (realEl instanceof HTMLInputElement ||
          realEl instanceof HTMLTextAreaElement ||
          realEl instanceof HTMLSelectElement)
      ) {
        dispatchReactValueChange(realEl, target.value);
      }
    },
    [table]
  );

  if (!table || mode === "none" || !dockRect || typeof document === "undefined") return null;

  const boxStyle: React.CSSProperties = expanded
    ? {
        position: "fixed",
        top: "42px",
        left: "14px",
        right: "14px",
        bottom: "14px",
        zIndex: 45,
      }
    : {
        position: "fixed",
        top: `${dockRect.top}px`,
        left: `${dockRect.left}px`,
        width: `${dockRect.width}px`,
        height: `${dockRect.height}px`,
        zIndex: 35,
      };

  const renderPane = (pid: PaneId, extraClass = "") => (
    <div
      ref={(el) => {
        paneRefs.current[pid] = el;
        if (el && el.childElementCount === 0 && table && table.isConnected) {
          el.replaceChildren(cloneTableForSplitPane(table));
        }
      }}
      onScroll={() => handlePaneScroll(pid)}
      onClick={(e) => forwardClickEvent(e, "click")}
      onDoubleClick={(e) => forwardClickEvent(e, "dblclick")}
      onInput={forwardInputChange}
      onChange={forwardInputChange}
      onBlur={() => window.requestAnimationFrame(() => syncPanesFromSource())}
      className={`overflow-auto bg-white min-w-0 min-h-0 relative ${extraClass}`}
    />
  );

  return createPortal(
    <div
      data-ds-split-overlay="true"
      data-ds-sheet-portal="true"
      style={boxStyle}
      className="flex flex-col bg-white border-2 border-indigo-400/90 rounded-lg shadow-2xl overflow-hidden"
    >
      {/* Slim K-System/Excel Split Control Header */}
      <div className="shrink-0 h-7 px-2.5 bg-slate-100 border-b border-slate-300 flex items-center justify-between gap-2 text-[11px] select-none">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="inline-flex items-center gap-1 font-bold text-indigo-700">
            {mode === "vertical" ? (
              <Columns2 className="size-3.5" />
            ) : mode === "horizontal" ? (
              <Rows2 className="size-3.5" />
            ) : (
              <Grid2x2 className="size-3.5" />
            )}
            시트 분할
          </span>

          <div className="inline-flex items-center rounded-md border border-slate-300 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => onChangeMode("vertical")}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                mode === "vertical"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
              title="세로 분할 (좌/우 독립 가로스크롤 · 세로 동기화)"
            >
              <Columns2 className="size-3" /> 좌/우
            </button>
            <button
              type="button"
              onClick={() => onChangeMode("horizontal")}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold border-l border-slate-200 cursor-pointer ${
                mode === "horizontal"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
              title="가로 분할 (상/하 독립 세로스크롤 · 가로 동기화)"
            >
              <Rows2 className="size-3" /> 상/하
            </button>
            <button
              type="button"
              onClick={() => onChangeMode("both")}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold border-l border-slate-200 cursor-pointer ${
                mode === "both"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
              title="4분할 (가로 + 세로 동시 분할)"
            >
              <Grid2x2 className="size-3" /> 4분할
            </button>
          </div>

          <span className="hidden md:inline text-[10px] text-slate-500 truncate">
            {mode === "vertical"
              ? "좌/우 가로 스크롤 독립 · 세로 스크롤 동기화 · 분할선 드래그로 비율 조절"
              : mode === "horizontal"
              ? "상/하 세로 스크롤 독립 · 가로 스크롤 동기화 · 분할선 드래그로 비율 조절"
              : "4개 영역 가로·세로 축별 스크롤 동기화 · 분할선 드래그로 비율 조절"}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onOpenSearch && (
            <button
              type="button"
              onClick={onOpenSearch}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-700 hover:border-amber-400 hover:text-amber-700 text-[10.5px] font-semibold cursor-pointer"
              title="시트 내 항목 검색 (Ctrl+F)"
            >
              <Search className="size-3" />
              <span>검색</span>
            </button>
          )}
          {onOpenFilter && (
            <button
              type="button"
              onClick={(e) => onOpenFilter(e.currentTarget)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer ${
                activeFilterCount > 0
                  ? "bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700"
                  : "bg-white text-slate-700 border-slate-300 hover:border-indigo-400"
              }`}
              title="시트 필터 열기"
            >
              <Filter className="size-3" />
              <span>필터{activeFilterCount > 0 ? ` ${activeFilterCount}` : ""}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSplitX(50);
              setSplitY(50);
            }}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 text-[10.5px] font-semibold cursor-pointer"
            title="분할 비율 50:50 초기화"
          >
            <RotateCcw className="size-3" /> 50:50
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-[10.5px] font-semibold cursor-pointer"
            title={expanded ? "원래 시트 크기로 복원" : "화면 전체로 크게 보기"}
          >
            {expanded ? <Minimize2 className="size-3" /> : <Maximize2 className="size-3" />}
            <span>{expanded ? "원래 크기" : "크게"}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-600 text-white text-[10.5px] font-bold cursor-pointer transition-colors"
            title="시트 분할 해제"
          >
            <X className="size-3" /> 분할 해제
          </button>
        </div>
      </div>

      {/* Split Panes Workspace */}
      <div ref={containerRef} className="flex-1 min-h-0 relative overflow-hidden bg-slate-200">
        {mode === "vertical" && (
          <div className="w-full h-full flex">
            <div style={{ width: `${splitX}%` }} className="h-full min-w-0 flex flex-col">
              {renderPane("tl", "flex-1")}
            </div>
            <div
              onMouseDown={() => setDraggingAxis("x")}
              onDoubleClick={() => setSplitX(50)}
              className="w-1.5 shrink-0 bg-slate-300 hover:bg-indigo-500 active:bg-indigo-600 cursor-col-resize flex items-center justify-center transition-colors relative z-10"
              title="드래그하여 좌/우 분할 비율 조절 (더블클릭: 50:50)"
            >
              <div className="w-0.5 h-8 rounded-full bg-slate-500/60" />
            </div>
            <div className="flex-1 h-full min-w-0 flex flex-col">
              {renderPane("tr", "flex-1")}
            </div>
          </div>
        )}

        {mode === "horizontal" && (
          <div className="w-full h-full flex flex-col">
            <div style={{ height: `${splitY}%` }} className="w-full min-h-0 flex flex-col">
              {renderPane("tl", "flex-1")}
            </div>
            <div
              onMouseDown={() => setDraggingAxis("y")}
              onDoubleClick={() => setSplitY(50)}
              className="h-1.5 shrink-0 bg-slate-300 hover:bg-indigo-500 active:bg-indigo-600 cursor-row-resize flex items-center justify-center transition-colors relative z-10"
              title="드래그하여 상/하 분할 비율 조절 (더블클릭: 50:50)"
            >
              <div className="h-0.5 w-8 rounded-full bg-slate-500/60" />
            </div>
            <div className="flex-1 w-full min-h-0 flex flex-col">
              {renderPane("bl", "flex-1")}
            </div>
          </div>
        )}

        {mode === "both" && (
          <div className="w-full h-full flex flex-col">
            {/* Top row */}
            <div style={{ height: `${splitY}%` }} className="w-full min-h-0 flex">
              <div style={{ width: `${splitX}%` }} className="h-full min-w-0 flex flex-col">
                {renderPane("tl", "flex-1")}
              </div>
              <div
                onMouseDown={() => setDraggingAxis("x")}
                onDoubleClick={() => setSplitX(50)}
                className="w-1.5 shrink-0 bg-slate-300 hover:bg-indigo-500 active:bg-indigo-600 cursor-col-resize transition-colors"
                title="드래그하여 좌/우 비율 조절"
              />
              <div className="flex-1 h-full min-w-0 flex flex-col">
                {renderPane("tr", "flex-1")}
              </div>
            </div>

            {/* Middle horizontal bar + 4-way center drag knob */}
            <div className="h-1.5 shrink-0 flex bg-slate-300 relative z-10">
              <div
                style={{ width: `${splitX}%` }}
                onMouseDown={() => setDraggingAxis("y")}
                onDoubleClick={() => setSplitY(50)}
                className="h-full hover:bg-indigo-500 active:bg-indigo-600 cursor-row-resize transition-colors"
                title="드래그하여 상/하 비율 조절"
              />
              <div
                onMouseDown={() => setDraggingAxis("both")}
                onDoubleClick={() => {
                  setSplitX(50);
                  setSplitY(50);
                }}
                className="w-1.5 shrink-0 bg-indigo-500 hover:bg-indigo-600 cursor-move"
                title="드래그하여 가로·세로 동시 조절 (더블클릭: 50:50)"
              />
              <div
                onMouseDown={() => setDraggingAxis("y")}
                onDoubleClick={() => setSplitY(50)}
                className="flex-1 h-full hover:bg-indigo-500 active:bg-indigo-600 cursor-row-resize transition-colors"
                title="드래그하여 상/하 비율 조절"
              />
            </div>

            {/* Bottom row */}
            <div className="flex-1 w-full min-h-0 flex">
              <div style={{ width: `${splitX}%` }} className="h-full min-w-0 flex flex-col">
                {renderPane("bl", "flex-1")}
              </div>
              <div
                onMouseDown={() => setDraggingAxis("x")}
                onDoubleClick={() => setSplitX(50)}
                className="w-1.5 shrink-0 bg-slate-300 hover:bg-indigo-500 active:bg-indigo-600 cursor-col-resize transition-colors"
                title="드래그하여 좌/우 비율 조절"
              />
              <div className="flex-1 h-full min-w-0 flex flex-col">
                {renderPane("br", "flex-1")}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

