"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search, ChevronUp, ChevronDown, X } from "lucide-react";
import { extractTableCellText } from "./sheet-filter";

export const SHEET_SEARCH_REQUEST_EVENT = "duksan-sheet-search-request";

export function requestTableSearch(table: HTMLTableElement | null, colId?: string) {
  if (typeof window === "undefined" || !table) return;
  window.dispatchEvent(
    new CustomEvent(SHEET_SEARCH_REQUEST_EVENT, {
      detail: { table, colId: colId ?? "ALL" },
    })
  );
}

export type SearchableColumn = {
  id: string;
  label: string;
  slotIdx: number;
};

function getHeaderLabelSimple(th: HTMLTableCellElement, idx: number): string {
  const explicit = th.dataset.sheetColLabel?.trim();
  if (explicit) return explicit;
  const txt = (th.textContent || "").replace(/\s+/g, " ").trim();
  if (txt) return txt.slice(0, 40);
  if (th.querySelector('input[type="checkbox"]')) return "선택";
  return `컬럼 ${idx + 1}`;
}

export function collectSearchableColumns(table: HTMLTableElement): SearchableColumn[] {
  const thead = table.tHead;
  if (!thead || thead.rows.length === 0) return [];
  const firstRow = thead.rows[0];
  const cols: SearchableColumn[] = [];

  // 단순 단일 헤더 여부 (고정 순번 열 제외)
  let isSimple = true;
  for (let i = 0; i < firstRow.cells.length; i++) {
    const c = firstRow.cells[i];
    if (c.dataset.dsRownumCol === "true") continue;
    if (c.colSpan > 1 || c.rowSpan > 1) {
      isSimple = false;
      break;
    }
  }

  if (isSimple) {
    for (let i = 0; i < firstRow.cells.length; i++) {
      const th = firstRow.cells[i];
      if (th.dataset.dsRownumCol === "true") continue;
      if (th.dataset.dsColHidden === "true") continue;
      const id = th.dataset.dsColOrig !== undefined ? th.dataset.dsColOrig : String(i);
      cols.push({
        id,
        label: getHeaderLabelSimple(th, i),
        slotIdx: i,
      });
    }
    return cols;
  }

  // 다단 병합 헤더: 물리 열 슬롯별 최하단 <th> 매핑
  let thRowCount = 0;
  for (let r = 0; r < thead.rows.length; r++) {
    let hasTh = false;
    for (let c = 0; c < thead.rows[r].cells.length; c++) {
      if (thead.rows[r].cells[c].tagName === "TH") {
        hasTh = true;
        break;
      }
    }
    if (hasTh) thRowCount++;
    else break;
  }
  thRowCount = Math.max(1, thRowCount);

  const grid: Array<Array<HTMLTableCellElement | null>> = [];
  let maxCols = 0;
  for (let r = 0; r < thRowCount; r++) {
    if (!grid[r]) grid[r] = [];
    const row = thead.rows[r];
    let cursor = 0;
    for (let c = 0; c < row.cells.length; c++) {
      const cell = row.cells[c];
      if (cell.dataset.dsRownumCol === "true") continue;
      while (grid[r][cursor]) cursor++;
      const rs = Math.max(1, cell.rowSpan || 1);
      const cs = Math.max(1, cell.colSpan || 1);
      for (let dr = 0; dr < rs; dr++) {
        if (!grid[r + dr]) grid[r + dr] = [];
        for (let dc = 0; dc < cs; dc++) {
          grid[r + dr][cursor + dc] = cell;
        }
      }
      cursor += cs;
      if (cursor > maxCols) maxCols = cursor;
    }
  }

  for (let idx = 0; idx < maxCols; idx++) {
    let leaf: HTMLTableCellElement | null = null;
    for (let r = thRowCount - 1; r >= 0; r--) {
      if (grid[r]?.[idx]) {
        leaf = grid[r][idx];
        break;
      }
    }
    if (leaf?.dataset.dsColHidden === "true") continue;
    cols.push({
      id: String(idx),
      label: leaf ? getHeaderLabelSimple(leaf, idx) : `컬럼 ${idx + 1}`,
      slotIdx: idx,
    });
  }
  return cols;
}

export function clearTableSearchHighlights(table: HTMLTableElement | null) {
  if (!table) return;
  table.querySelectorAll("[data-ds-search-match]").forEach((el) => {
    delete (el as HTMLElement).dataset.dsSearchMatch;
  });
  table.querySelectorAll("[data-ds-search-current]").forEach((el) => {
    delete (el as HTMLElement).dataset.dsSearchCurrent;
  });
}

export function matchesSearchText(
  cellText: string,
  query: string,
  options: { caseSensitive: boolean; exactMatch: boolean }
): boolean {
  const q = query.trim();
  if (!q) return false;
  const hay = options.caseSensitive ? cellText.trim() : cellText.trim().toLowerCase();
  const needle = options.caseSensitive ? q : q.toLowerCase();
  if (!hay || hay === "-") return false;
  return options.exactMatch ? hay === needle : hay.includes(needle);
}

type SheetSearchBarProps = {
  table: HTMLTableElement | null;
  initialColId?: string;
  onClose: () => void;
};

/**
 * 엑셀 Ctrl+F 스타일 범용 시트 항목 검색 바
 * - 전체 컬럼 또는 특정 컬럼(항목) 지정 검색
 * - 모든 일치 셀 노란 하이라이트 + 현재 포커스 셀 주황 강조 및 자동 스크롤
 * - Enter(다음) / Shift+Enter(이전) / Esc(닫기) 단축키 지원
 * - 원본 DOM 텍스트 노드를 변형하지 않아 React 렌더링과 100% 호환
 */
export function SheetSearchBar({
  table,
  initialColId = "ALL",
  onClose,
}: SheetSearchBarProps) {
  const [query, setQuery] = useState("");
  const [colId, setColId] = useState<string>(initialColId);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [exactMatch, setExactMatch] = useState(false);
  const [columns, setColumns] = useState<SearchableColumn[]>([]);
  const [matchCount, setMatchCount] = useState(0);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [position, setPosition] = useState<{ top: number; right: number }>({ top: 56, right: 20 });

  const inputRef = useRef<HTMLInputElement | null>(null);
  const matchesRef = useRef<HTMLTableCellElement[]>([]);

  useEffect(() => {
    setColId(initialColId || "ALL");
  }, [initialColId, table]);

  useEffect(() => {
    if (!table || !table.isConnected) return;
    setColumns(collectSearchableColumns(table));

    const updatePos = () => {
      if (!table.isConnected || table.offsetParent === null) {
        onClose();
        return;
      }
      const rect = table.getBoundingClientRect();
      const top = Math.max(10, Math.min(window.innerHeight - 130, Math.round(rect.top) + 6));
      const right = Math.max(12, Math.min(window.innerWidth - 380, Math.round(window.innerWidth - rect.right) + 8));
      setPosition({ top, right });
    };

    updatePos();
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });

    window.addEventListener("resize", updatePos);
    return () => {
      window.removeEventListener("resize", updatePos);
    };
  }, [table, onClose]);

  const highlightCurrentMatch = useCallback((idx: number) => {
    const list = matchesRef.current;
    list.forEach((cell) => {
      if (cell.dataset.dsSearchCurrent) delete cell.dataset.dsSearchCurrent;
    });
    if (list.length === 0) return;
    const safeIdx = ((idx % list.length) + list.length) % list.length;
    const activeCell = list[safeIdx];
    if (activeCell && activeCell.isConnected) {
      activeCell.dataset.dsSearchCurrent = "true";
      activeCell.scrollIntoView({
        block: "center",
        inline: "center",
        behavior: "smooth",
      });
      // 분할 화면이 열려 있으면 분할 패널 내 동일한 현재 셀도 스크롤
      const splitOverlay = document.querySelector('[data-ds-split-overlay="true"]');
      if (splitOverlay) {
        window.requestAnimationFrame(() => {
          const splitCurrent = splitOverlay.querySelector('[data-ds-search-current="true"]');
          if (splitCurrent instanceof HTMLElement) {
            splitCurrent.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
          }
        });
      }
    }
    setCurrentIdx(safeIdx);
  }, []);

  const runSearch = useCallback(
    (preserveIndex = false) => {
      if (!table || !table.isConnected) return;
      clearTableSearchHighlights(table);
      matchesRef.current = [];

      const q = query.trim();
      if (!q) {
        setMatchCount(0);
        setCurrentIdx(0);
        return;
      }

      const found: HTMLTableCellElement[] = [];
      for (let b = 0; b < table.tBodies.length; b++) {
        const tbody = table.tBodies[b];
        for (let r = 0; r < tbody.rows.length; r++) {
          const tr = tbody.rows[r];
          if (tr.dataset.dsRowFiltered === "true") continue;
          if (tr.cells.length === 1 && tr.cells[0].colSpan >= 2) continue;

          for (let c = 0; c < tr.cells.length; c++) {
            const cell = tr.cells[c];
            if (cell.dataset.dsRownumCol === "true") continue;
            if (cell.dataset.dsColHidden === "true") continue;
            if (colId !== "ALL") {
              const cellColId = cell.dataset.dsColOrig !== undefined ? cell.dataset.dsColOrig : String(c);
              if (cellColId !== colId) continue;
            }
            const text = extractTableCellText(cell);
            if (matchesSearchText(text, q, { caseSensitive, exactMatch })) {
              cell.dataset.dsSearchMatch = "true";
              found.push(cell);
            }
          }
        }
      }

      matchesRef.current = found;
      setMatchCount(found.length);
      if (found.length > 0) {
        const nextIdx = preserveIndex ? Math.min(currentIdx, found.length - 1) : 0;
        highlightCurrentMatch(nextIdx);
      } else {
        setCurrentIdx(0);
      }
    },
    [table, query, colId, caseSensitive, exactMatch, currentIdx, highlightCurrentMatch]
  );

  // 검색어/옵션 변경 시 즉시 실행
  useEffect(() => {
    runSearch(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, query, colId, caseSensitive, exactMatch]);

  // 언마운트 시 하이라이트 정리
  useEffect(() => {
    return () => {
      clearTableSearchHighlights(table);
    };
  }, [table]);

  // 테이블 데이터 변경 시 검색 결과 자동 갱신
  useEffect(() => {
    if (!table || !query.trim()) return;
    let rafId: number | null = null;
    const observer = new MutationObserver(() => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        setColumns(collectSearchableColumns(table));
        runSearch(true);
      });
    });
    observer.observe(table, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-ds-row-filtered", "data-ds-col-hidden"],
    });
    return () => {
      observer.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [table, query, runSearch]);

  if (!table || !table.isConnected || typeof document === "undefined") return null;

  const handleStep = (dir: -1 | 1) => {
    if (matchesRef.current.length === 0) return;
    highlightCurrentMatch(currentIdx + dir);
  };

  return createPortal(
    <div
      data-ds-sheet-portal="true"
      data-ds-search-bar="true"
      style={{
        position: "fixed",
        top: `${position.top}px`,
        right: `${position.right}px`,
        zIndex: 9996,
      }}
      onMouseDown={(e) => e.stopPropagation()}
      className="w-[460px] max-w-[calc(100vw-24px)] bg-white rounded-xl border border-indigo-300 shadow-2xl p-2.5 text-xs text-slate-800 space-y-2"
    >
      {/* Row 1: Column Scope + Search Input + Prev/Next + Close */}
      <div className="flex items-center gap-1.5">
        <select
          value={colId}
          onChange={(e) => setColId(e.target.value)}
          className="w-28 shrink-0 px-2 py-1.5 text-[11px] font-semibold border border-slate-300 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-indigo-500"
          title="검색할 대상 컬럼 선택"
        >
          <option value="ALL">전체 항목</option>
          {columns.map((c) => (
            <option key={`${c.slotIdx}-${c.id}`} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-0">
          <Search className="size-3.5 text-indigo-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleStep(e.shiftKey ? -1 : 1);
              } else if (e.key === "Escape") {
                e.preventDefault();
                clearTableSearchHighlights(table);
                onClose();
              }
            }}
            placeholder="시트 내 항목 검색... (Enter: 다음 / Shift+Enter: 이전)"
            className="w-full pl-8 pr-16 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
          />
          {query.trim() !== "" && (
            <span
              className={`absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[10.5px] font-bold px-1.5 py-0.5 rounded ${
                matchCount > 0
                  ? "bg-amber-100 text-amber-800"
                  : "bg-rose-100 text-rose-700"
              }`}
            >
              {matchCount > 0 ? `${currentIdx + 1}/${matchCount}` : "0건"}
            </span>
          )}
        </div>

        <div className="inline-flex items-center rounded-lg border border-slate-300 overflow-hidden shrink-0">
          <button
            type="button"
            disabled={matchCount === 0}
            onClick={() => handleStep(-1)}
            className="p-1.5 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-35 cursor-pointer"
            title="이전 일치 항목 (Shift+Enter)"
          >
            <ChevronUp className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={matchCount === 0}
            onClick={() => handleStep(1)}
            className="p-1.5 bg-white hover:bg-slate-100 text-slate-600 border-l border-slate-200 disabled:opacity-35 cursor-pointer"
            title="다음 일치 항목 (Enter)"
          >
            <ChevronDown className="size-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            clearTableSearchHighlights(table);
            onClose();
          }}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
          title="검색 닫기 (Esc)"
        >
          <X className="size-3.5" />
        </button>
      </div>

      {/* Row 2: Compact Match Options */}
      <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-slate-500">
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={exactMatch}
              onChange={(e) => setExactMatch(e.target.checked)}
              className="size-3 accent-indigo-600 cursor-pointer"
            />
            <span>정확히 일치</span>
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(e) => setCaseSensitive(e.target.checked)}
              className="size-3 accent-indigo-600 cursor-pointer"
            />
            <span>대소문자 구분</span>
          </label>
        </div>
        <span className="text-[10px] text-slate-400">
          단축키: <kbd className="px-1 py-0.2 rounded bg-slate-100 border border-slate-200 font-mono">Ctrl+F</kbd>
        </span>
      </div>
    </div>,
    document.body
  );
}

