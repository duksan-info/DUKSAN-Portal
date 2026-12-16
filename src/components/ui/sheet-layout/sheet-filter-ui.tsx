"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Filter, Search, X, RotateCcw, Check, ArrowUpAZ, ArrowDownZA } from "lucide-react";
import {
  SHEET_FILTER_OPERATORS,
  describeColumnRule,
  isColumnFilterActive,
  type ColumnFilterRule,
  type SheetFilterOperator,
  type SheetFilterState,
  type SheetSortDirection,
  type SheetSortState,
  type UniqueValueCount,
} from "./sheet-filter";

export type FilterableColumnOption = {
  id: string;
  label: string;
  active: boolean;
};

type SheetColumnFilterPopoverProps = {
  open: boolean;
  position: { top: number; left: number };
  columns: FilterableColumnOption[];
  selectedColId: string;
  onSelectColId: (colId: string) => void;
  filterState: SheetFilterState;
  uniqueValues: UniqueValueCount[];
  totalRows: number;
  visibleRows: number;
  onChangeQuickSearch: (q: string) => void;
  onApplyColumnRule: (colId: string, rule: ColumnFilterRule | null) => void;
  sortState?: SheetSortState;
  onChangeSort?: (colId: string, direction: SheetSortDirection | null) => void;
  onClearAll: () => void;
  onClose: () => void;
};

/**
 * 엑셀 스타일 시트 컬럼 필터 · 정렬 팝오버 (전역 테이블 강화기 & 네이티브 시트 공용)
 */
export function SheetColumnFilterPopover({
  open,
  position,
  columns,
  selectedColId,
  onSelectColId,
  filterState,
  uniqueValues,
  totalRows,
  visibleRows,
  onChangeQuickSearch,
  onApplyColumnRule,
  sortState = null,
  onChangeSort,
  onClearAll,
  onClose,
}: SheetColumnFilterPopoverProps) {
  const existingRule = filterState.columns[selectedColId];
  const [operator, setOperator] = useState<SheetFilterOperator>(existingRule?.operator ?? "contains");
  const [query, setQuery] = useState<string>(existingRule?.query ?? "");
  const [valueSearch, setValueSearch] = useState("");
  const [selectedSet, setSelectedSet] = useState<Set<string> | null>(() =>
    existingRule?.selectedValues ? new Set(existingRule.selectedValues) : null
  );

  // 선택 컬럼이 바뀔 때마다 현재 적용된 규칙으로 폼 동기화
  useEffect(() => {
    const r = filterState.columns[selectedColId];
    setOperator(r?.operator ?? "contains");
    setQuery(r?.query ?? "");
    setSelectedSet(r?.selectedValues ? new Set(r.selectedValues) : null);
    setValueSearch("");
  }, [selectedColId, filterState.columns, open]);

  const filteredUniqueValues = useMemo(() => {
    const q = valueSearch.trim().toLowerCase();
    if (!q) return uniqueValues;
    return uniqueValues.filter((u) => u.label.toLowerCase().includes(q));
  }, [uniqueValues, valueSearch]);

  if (!open || typeof document === "undefined") return null;

  const currentColLabel = columns.find((c) => c.id === selectedColId)?.label ?? "컬럼";
  const allTokens = uniqueValues.map((u) => u.token);
  const allChecked =
    selectedSet === null ||
    (filteredUniqueValues.length > 0 &&
      filteredUniqueValues.every((u) => selectedSet.has(u.token)));

  const opMeta = SHEET_FILTER_OPERATORS.find((o) => o.value === operator);
  const needsInput = opMeta ? opMeta.needsInput : true;

  const toggleAllVisible = () => {
    if (allChecked) {
      if (selectedSet === null) {
        const next = new Set(allTokens);
        for (const u of filteredUniqueValues) next.delete(u.token);
        setSelectedSet(next);
      } else {
        const next = new Set(selectedSet);
        for (const u of filteredUniqueValues) next.delete(u.token);
        setSelectedSet(next);
      }
    } else {
      const next = new Set(selectedSet ?? []);
      for (const u of filteredUniqueValues) next.add(u.token);
      if (allTokens.every((t) => next.has(t))) {
        setSelectedSet(null);
      } else {
        setSelectedSet(next);
      }
    }
  };

  const toggleToken = (token: string) => {
    const base = selectedSet === null ? new Set(allTokens) : new Set(selectedSet);
    if (base.has(token)) base.delete(token);
    else base.add(token);
    if (allTokens.every((t) => base.has(t))) {
      setSelectedSet(null);
    } else {
      setSelectedSet(base);
    }
  };

  const handleApply = () => {
    const selectedValues =
      selectedSet === null || allTokens.every((t) => selectedSet.has(t))
        ? null
        : Array.from(selectedSet);
    const rule: ColumnFilterRule = {
      operator,
      query: needsInput ? query : "",
      selectedValues,
    };
    onApplyColumnRule(selectedColId, isColumnFilterActive(rule) ? rule : null);
    onClose();
  };

  const handleClearThisColumn = () => {
    onApplyColumnRule(selectedColId, null);
    setOperator("contains");
    setQuery("");
    setSelectedSet(null);
  };

  const activeRulesList = Object.entries(filterState.columns).filter(([, r]) =>
    isColumnFilterActive(r)
  );
  const hasAnyFilter = Boolean(filterState.quickSearch.trim()) || activeRulesList.length > 0;

  return createPortal(
    <div
      data-ds-sheet-portal="true"
      style={{
        position: "fixed",
        top: `${position.top}px`,
        left: `${position.left}px`,
        zIndex: 10000,
      }}
      className="w-[340px] max-w-[calc(100vw-16px)] bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden text-xs text-slate-800"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Filter className="size-3.5 text-indigo-600 shrink-0" />
          <span className="font-bold text-slate-800 truncate">시트 필터</span>
          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono text-[10px] font-bold shrink-0">
            {visibleRows}/{totalRows}행
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {hasAnyFilter && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10.5px] font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
              title="이 시트의 모든 필터 초기화"
            >
              <RotateCcw className="size-3" /> 전체 해제
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
            title="닫기"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Quick Global Search across all columns of this sheet */}
      <div className="px-3.5 py-2 border-b border-slate-100 bg-white">
        <div className="relative">
          <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filterState.quickSearch}
            onChange={(e) => onChangeQuickSearch(e.target.value)}
            placeholder="이 시트 전체 컬럼 빠른 검색..."
            className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
          />
          {filterState.quickSearch && (
            <button
              type="button"
              onClick={() => onChangeQuickSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      </div>

      {/* Active Filter Chips */}
      {activeRulesList.length > 0 && (
        <div className="px-3.5 py-1.5 bg-indigo-50/50 border-b border-indigo-100 flex flex-wrap gap-1 max-h-20 overflow-y-auto">
          {activeRulesList.map(([cid, rule]) => {
            const lbl = columns.find((c) => c.id === cid)?.label ?? cid;
            return (
              <span
                key={cid}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-indigo-200 text-[10.5px] text-indigo-800"
              >
                <button
                  type="button"
                  onClick={() => onSelectColId(cid)}
                  className="font-bold hover:underline cursor-pointer"
                >
                  {lbl}:
                </button>
                <span className="truncate max-w-[140px]">{describeColumnRule(rule)}</span>
                <button
                  type="button"
                  onClick={() => onApplyColumnRule(cid, null)}
                  className="text-indigo-400 hover:text-rose-600 cursor-pointer"
                  title="이 컬럼 필터 해제"
                >
                  <X className="size-2.5" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {/* Column Selector */}
      <div className="px-3.5 pt-2.5 pb-2 border-b border-slate-100 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label className="font-bold text-slate-700 shrink-0">대상 컬럼</label>
          <select
            value={selectedColId}
            onChange={(e) => onSelectColId(e.target.value)}
            className="flex-1 min-w-0 px-2 py-1 text-xs font-semibold border border-slate-300 rounded-md bg-white focus:outline-none focus:border-indigo-500"
          >
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.active ? `● ${c.label}` : c.label}
              </option>
            ))}
          </select>
        </div>

        {/* Condition Operator + Query */}
        {onChangeSort && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                onChangeSort(
                  selectedColId,
                  sortState?.colId === selectedColId && sortState.direction === "asc" ? null : "asc"
                )
              }
              className={`flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                sortState?.colId === selectedColId && sortState.direction === "asc"
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-700"
              }`}
              title={`'${currentColLabel}' 오름차순 정렬`}
            >
              <ArrowUpAZ className="size-3.5" /> 오름차순
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeSort(
                  selectedColId,
                  sortState?.colId === selectedColId && sortState.direction === "desc" ? null : "desc"
                )
              }
              className={`flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                sortState?.colId === selectedColId && sortState.direction === "desc"
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-700"
              }`}
              title={`'${currentColLabel}' 내림차순 정렬`}
            >
              <ArrowDownZA className="size-3.5" /> 내림차순
            </button>
            {sortState && (
              <button
                type="button"
                onClick={() => onChangeSort(selectedColId, null)}
                className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 text-[10.5px] font-semibold text-slate-500 hover:text-rose-600 hover:border-rose-200 cursor-pointer"
                title="정렬 해제 (원래 순서)"
              >
                해제
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <select
            value={operator}
            onChange={(e) => setOperator(e.target.value as SheetFilterOperator)}
            className="w-28 shrink-0 px-2 py-1 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-indigo-500"
          >
            {SHEET_FILTER_OPERATORS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {needsInput ? (
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleApply();
                }
              }}
              placeholder={`${currentColLabel} 조건값 입력...`}
              className="flex-1 min-w-0 px-2 py-1 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-indigo-500"
            />
          ) : (
            <div className="flex-1 text-[11px] text-slate-500 px-1">
              조건만 선택 후 적용을 누르세요
            </div>
          )}
        </div>
      </div>

      {/* Unique Values Checkbox List */}
      <div className="px-3.5 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-slate-700 text-[11px]">
            값 목록 ({uniqueValues.length}종)
          </span>
          <button
            type="button"
            onClick={toggleAllVisible}
            className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
          >
            {allChecked ? "전체 해제" : "전체 선택"}
          </button>
        </div>

        {uniqueValues.length > 6 && (
          <div className="relative">
            <Search className="size-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={valueSearch}
              onChange={(e) => setValueSearch(e.target.value)}
              placeholder="목록 내 값 찾기..."
              className="w-full pl-6 pr-2 py-1 text-[11px] border border-slate-200 rounded bg-slate-50 focus:bg-white focus:outline-none focus:border-indigo-400"
            />
          </div>
        )}

        <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
          {filteredUniqueValues.length === 0 ? (
            <div className="py-5 text-center text-[11px] text-slate-400">
              일치하는 값이 없습니다.
            </div>
          ) : (
            filteredUniqueValues.slice(0, 200).map((u) => {
              const checked = selectedSet === null || selectedSet.has(u.token);
              return (
                <label
                  key={u.token}
                  className="flex items-center justify-between gap-2 px-2 py-1 hover:bg-slate-50 cursor-pointer select-none"
                >
                  <span className="flex items-center gap-1.5 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleToken(u.token)}
                      className="size-3.5 accent-indigo-600 rounded shrink-0 cursor-pointer"
                    />
                    <span
                      className={`truncate text-[11.5px] ${
                        u.token === "__DS_EMPTY__" ? "italic text-slate-400" : "text-slate-700"
                      }`}
                      title={u.label}
                    >
                      {u.label}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {u.count}
                  </span>
                </label>
              );
            })
          )}
          {filteredUniqueValues.length > 200 && (
            <div className="px-2 py-1 text-[10px] text-slate-400 bg-slate-50 text-center">
              상위 200개 값만 표시됨 — 위 검색창을 이용해 주세요.
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleClearThisColumn}
          disabled={!isColumnFilterActive(existingRule)}
          className="px-2.5 py-1 rounded-md border border-slate-300 bg-white text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
        >
          이 컬럼 초기화
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-md border border-slate-300 bg-white text-[11px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            취소
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-indigo-600 text-white text-[11px] font-bold hover:bg-indigo-700 shadow-xs cursor-pointer"
          >
            <Check className="size-3" /> 적용
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

type SheetActiveFilterBarProps = {
  filterState: SheetFilterState;
  sortState?: SheetSortState;
  columnLabels: Record<string, string>;
  totalRows: number;
  visibleRows: number;
  onOpenColumnFilter: (colId: string, anchorEl: HTMLElement) => void;
  onClearColumn: (colId: string) => void;
  onClearSort?: () => void;
  onClearQuickSearch: () => void;
  onClearAll: () => void;
};

/**
 * 네이티브 시트 상단에 필터·정렬이 활성화되었을 때만 표시되는 콤팩트 칩 바
 */
export function SheetActiveFilterBar({
  filterState,
  sortState = null,
  columnLabels,
  totalRows,
  visibleRows,
  onOpenColumnFilter,
  onClearColumn,
  onClearSort,
  onClearQuickSearch,
  onClearAll,
}: SheetActiveFilterBarProps) {
  const activeCols = Object.entries(filterState.columns).filter(([, r]) =>
    isColumnFilterActive(r)
  );
  const hasQuick = Boolean(filterState.quickSearch.trim());
  if (!hasQuick && activeCols.length === 0 && !sortState) return null;

  return (
    <div className="px-4 py-1.5 bg-indigo-50/70 border-b border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 font-bold text-indigo-800">
          <Filter className="size-3" />
          {hasQuick || activeCols.length > 0
            ? `필터 적용 중 (${visibleRows}/${totalRows}건)`
            : `정렬 적용 중 (${totalRows}건)`}
        </span>
        {sortState && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-800">
            <span className="font-bold">
              정렬: {columnLabels[sortState.colId] ?? sortState.colId}
            </span>
            <span>{sortState.direction === "asc" ? "▲ 오름차순" : "▼ 내림차순"}</span>
            {onClearSort && (
              <button
                type="button"
                onClick={onClearSort}
                className="text-indigo-400 hover:text-rose-600 cursor-pointer"
                title="정렬 해제"
              >
                <X className="size-3" />
              </button>
            )}
          </span>
        )}
        {hasQuick && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-800">
            <span className="font-semibold">전체검색:</span> &quot;{filterState.quickSearch.trim()}&quot;
            <button
              type="button"
              onClick={onClearQuickSearch}
              className="text-indigo-400 hover:text-rose-600 cursor-pointer"
            >
              <X className="size-3" />
            </button>
          </span>
        )}
        {activeCols.map(([colId, rule]) => (
          <span
            key={colId}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-800"
          >
            <button
              type="button"
              onClick={(e) => onOpenColumnFilter(colId, e.currentTarget)}
              className="font-bold hover:underline cursor-pointer"
            >
              {columnLabels[colId] ?? colId}:
            </button>
            <span>{describeColumnRule(rule)}</span>
            <button
              type="button"
              onClick={() => onClearColumn(colId)}
              className="text-indigo-400 hover:text-rose-600 cursor-pointer"
              title="필터 제거"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>
      <button
        type="button"
        onClick={onClearAll}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 font-semibold cursor-pointer"
      >
        <RotateCcw className="size-3" /> 전체 필터 해제
      </button>
    </div>
  );
}

