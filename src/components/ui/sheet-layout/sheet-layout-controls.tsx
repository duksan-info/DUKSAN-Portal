"use client";

import { useEffect, useRef, useState } from "react";
import {
  SlidersHorizontal,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  GripVertical,
  Rows3,
  Filter,
  X,
  Columns2,
  Rows2,
  Grid2x2,
  ArrowUpDown,
  ArrowUpAZ,
  ArrowDownZA,
  Search,
  Settings,
} from "lucide-react";
import {
  SHEET_ROW_HEIGHT_PRESETS,
  type SheetColumnDef,
  type SheetLayoutApi,
} from "./use-sheet-layout";
import type { SheetFilterApi } from "./sheet-filter";
import {
  SheetColumnFilterPopover,
  SheetActiveFilterBar,
} from "./sheet-filter-ui";
import {
  SHEET_SPLIT_STATE_EVENT,
  findNearestNativeTable,
  requestTableSplit,
  type SheetSplitMode,
} from "./sheet-split-overlay";
import {
  requestTableSearch,
  clearTableSearchHighlights,
} from "./sheet-search-bar";
import { SheetCornerActionMenu } from "./sheet-corner-menu";
import { requestTableGroupConfig } from "./sheet-grouping-ui";

type SheetLayoutControlsProps = {
  layout: SheetLayoutApi;
  filter?: SheetFilterApi;
};

/**
 * 공용 시트 컬럼 표시/숨김 · 순서 이동 · 행 높이 조절 + 엑셀형 필터 팝오버 버튼
 */
export function SheetLayoutControls({ layout, filter }: SheetLayoutControlsProps) {
  const [open, setOpen] = useState(false);
  const [splitMenuOpen, setSplitMenuOpen] = useState(false);
  const [activeSplitMode, setActiveSplitMode] = useState<SheetSplitMode>("none");
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onSplitState = (ev: Event) => {
      const detail = (ev as CustomEvent<{ table: HTMLTableElement | null; mode: SheetSplitMode }>).detail;
      const myTable = findNearestNativeTable(wrapRef.current);
      if (detail?.table && myTable && detail.table === myTable) {
        setActiveSplitMode(detail.mode);
      } else {
        setActiveSplitMode("none");
      }
    };
    window.addEventListener(SHEET_SPLIT_STATE_EVENT, onSplitState);
    return () => window.removeEventListener(SHEET_SPLIT_STATE_EVENT, onSplitState);
  }, []);

  useEffect(() => {
    if (!open && !splitMenuOpen && !filter?.popoverAnchor) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-ds-sheet-portal="true"]')) return;
      if ((open || splitMenuOpen) && wrapRef.current && !wrapRef.current.contains(target as Node)) {
        setOpen(false);
        setSplitMenuOpen(false);
      }
      if (filter?.popoverAnchor) {
        filter.closePopover();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setSplitMenuOpen(false);
        filter?.closePopover();
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, splitMenuOpen, filter]);

  const handleSelectSplit = (mode: SheetSplitMode) => {
    const myTable = findNearestNativeTable(wrapRef.current);
    requestTableSplit(myTable, mode);
    setSplitMenuOpen(false);
  };

  const hiddenCount = layout.hiddenSet.size;

  const filterColOptions = filter
    ? layout.allOrderedColumns.map((c) => ({
        id: c.id,
        label: c.label,
        active: filter.isColumnFiltered(c.id),
      }))
    : [];

  return (
    <div ref={wrapRef} className="relative inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          setSplitMenuOpen(false);
          const myTable = findNearestNativeTable(wrapRef.current);
          requestTableSearch(myTable);
        }}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:border-amber-400 hover:text-amber-700 text-xs font-semibold transition-colors cursor-pointer"
        title="시트 내 항목 검색 (Ctrl+F)"
      >
        <Search className="size-3.5" />
        <span>검색</span>
      </button>

      {filter && (
        <div className="inline-flex items-center">
          <button
            type="button"
            onClick={(e) => {
              setOpen(false);
              filter.openPopover(layout.visibleColumns[0]?.id, e.currentTarget);
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 border text-xs font-semibold transition-colors cursor-pointer ${
              filter.activeFilterCount > 0
                ? "rounded-l-lg border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700"
                : "rounded-lg border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
            title="컬럼별 조건·값 필터 열기"
          >
            <Filter className="size-3.5" />
            <span>필터</span>
            {filter.activeFilterCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-white/25 text-[10px] font-bold font-mono">
                {filter.activeFilterCount}
              </span>
            )}
          </button>
          {filter.activeFilterCount > 0 && (
            <button
              type="button"
              onClick={filter.clearAllFilters}
              className="px-1.5 py-1.5 rounded-r-lg border border-l-0 border-indigo-700 bg-indigo-700 hover:bg-rose-600 text-white cursor-pointer transition-colors"
              title="모든 필터 해제"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      )}

      {filter && filter.popoverAnchor && (
        <SheetColumnFilterPopover
          open={true}
          position={{ top: filter.popoverAnchor.top, left: filter.popoverAnchor.left }}
          columns={filterColOptions}
          selectedColId={filter.popoverAnchor.colId}
          onSelectColId={filter.selectPopoverColId}
          filterState={filter.filterState}
          uniqueValues={filter.getUniqueValuesForColumn(filter.popoverAnchor.colId)}
          totalRows={filter.totalCount}
          visibleRows={filter.filteredItems.length}
          onChangeQuickSearch={filter.setQuickSearch}
          onApplyColumnRule={filter.setColumnRule}
          sortState={filter.sortState}
          onChangeSort={filter.setSort}
          onClearAll={filter.clearAllFilters}
          onClose={filter.closePopover}
        />
      )}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setSplitMenuOpen((v) => !v);
          }}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
            activeSplitMode !== "none"
              ? "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700"
              : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          }`}
          title="시트 가로·세로 분할 (좌/우 · 상/하 · 4분할)"
        >
          <Columns2 className="size-3.5" />
          <span>분할</span>
        </button>

        {splitMenuOpen && (
          <div className="absolute right-0 mt-1.5 w-48 bg-white rounded-xl border border-slate-200 shadow-2xl z-40 py-1 text-xs text-slate-700">
            <div className="px-3 py-1 text-[10.5px] font-bold text-slate-400 border-b border-slate-100">
              시트 화면 분할
            </div>
            <button
              type="button"
              onClick={() => handleSelectSplit("vertical")}
              className={`w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer ${
                activeSplitMode === "vertical" ? "bg-indigo-50 font-bold text-indigo-700" : ""
              }`}
            >
              <Columns2 className="size-3.5 text-indigo-600" />
              <span>세로 분할 (좌 / 우)</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectSplit("horizontal")}
              className={`w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer ${
                activeSplitMode === "horizontal" ? "bg-indigo-50 font-bold text-indigo-700" : ""
              }`}
            >
              <Rows2 className="size-3.5 text-indigo-600" />
              <span>가로 분할 (상 / 하)</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectSplit("both")}
              className={`w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer ${
                activeSplitMode === "both" ? "bg-indigo-50 font-bold text-indigo-700" : ""
              }`}
            >
              <Grid2x2 className="size-3.5 text-indigo-600" />
              <span>4분할 (가로 + 세로)</span>
            </button>
            {activeSplitMode !== "none" && (
              <button
                type="button"
                onClick={() => handleSelectSplit("none")}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2 border-t border-slate-100 mt-0.5 pt-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <X className="size-3.5" />
                <span>분할 해제</span>
              </button>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          setSplitMenuOpen(false);
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
          open || layout.isCustomized
            ? "border-indigo-300 bg-indigo-50 text-indigo-700"
            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
        }`}
        title="컬럼 순서·너비·숨기기 및 행 크기 조절"
      >
        <SlidersHorizontal className="size-3.5" />
        <span>컬럼 · 행 설정</span>
        {hiddenCount > 0 && (
          <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
            숨김 {hiddenCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-1.5 w-80 bg-white rounded-xl border border-slate-200 shadow-2xl z-40 overflow-hidden text-xs">
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="font-bold text-slate-800">시트 레이아웃 설정</span>
            <button
              type="button"
              onClick={() => {
                layout.resetLayout();
                filter?.clearAllFilters();
                handleSelectSplit("none");
                clearTableSearchHighlights(findNearestNativeTable(wrapRef.current));
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold text-slate-600 hover:bg-slate-200/70 cursor-pointer"
              title="컬럼 순서, 너비, 숨김, 행 높이, 필터 및 화면 분할을 기본값으로 복원"
            >
              <RotateCcw className="size-3" /> 초기화
            </button>
          </div>

          <div className="px-3.5 py-3 border-b border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                <Rows3 className="size-3.5 text-indigo-600" /> 행 높이 조절
              </span>
              <span className="font-mono text-[11px] font-bold text-indigo-700">
                {layout.rowHeight}px
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {SHEET_ROW_HEIGHT_PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => layout.setRowHeight(p.value)}
                  className={`py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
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
              value={layout.rowHeight}
              onChange={(e) => layout.setRowHeight(Number(e.target.value))}
              className="w-full accent-indigo-600 cursor-pointer"
            />
            <div className="text-[10px] text-slate-400">
              * 테이블 행의 아래쪽 경계선을 드래그해도 행 크기를 직접 조절할 수 있습니다.
            </div>
          </div>

          <div className="px-3.5 py-2.5">
            <div className="flex items-center justify-between mb-2 gap-1.5">
              <span className="font-bold text-slate-700">
                컬럼 표시 · 순서 ({layout.visibleColumns.length}/{layout.allOrderedColumns.length})
              </span>
              <div className="flex items-center gap-2">
                {layout.hasAuditColumns && (
                  <button
                    type="button"
                    onClick={layout.toggleAuditColumns}
                    className={`text-[10.5px] font-semibold px-1.5 py-0.5 rounded border cursor-pointer ${
                      layout.allAuditColumnsVisible
                        ? "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-700"
                    }`}
                    title="최초입력시간·최초 입력자·최종수정시간·최종수정자 4개 컬럼 일괄 토글"
                  >
                    {layout.allAuditColumnsVisible ? "감사 컬럼 숨김" : "감사 컬럼 표시"}
                  </button>
                )}
                {hiddenCount > 0 && (
                  <button
                    type="button"
                    onClick={layout.showAllColumns}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                  >
                    전체 표시
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {layout.allOrderedColumns.map((col, idx) => {
                const isVisible = !layout.hiddenSet.has(col.id);
                const w = layout.widths[col.id] ?? col.defaultWidth;
                return (
                  <div
                    key={col.id}
                    draggable
                    onDragStart={(e) => {
                      layout.setDraggingColId(col.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", col.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (layout.dragOverColId !== col.id) layout.setDragOverColId(col.id);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = layout.draggingColId || e.dataTransfer.getData("text/plain");
                      layout.moveColumn(from, col.id);
                      layout.setDraggingColId(null);
                      layout.setDragOverColId(null);
                    }}
                    onDragEnd={() => {
                      layout.setDraggingColId(null);
                      layout.setDragOverColId(null);
                    }}
                    className={`flex items-center justify-between gap-1.5 px-2 py-1.5 transition-colors ${
                      layout.dragOverColId === col.id ? "bg-indigo-50" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <GripVertical className="size-3.5 text-slate-300 cursor-grab shrink-0" />
                      <button
                        type="button"
                        onClick={() => layout.toggleColumnVisible(col.id)}
                        className={`p-0.5 rounded cursor-pointer shrink-0 ${
                          isVisible
                            ? "text-indigo-600 hover:bg-indigo-50"
                            : "text-slate-300 hover:bg-slate-100"
                        }`}
                        title={isVisible ? "컬럼 숨기기" : "컬럼 표시"}
                      >
                        {isVisible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                      </button>
                      <span
                        className={`truncate ${
                          isVisible
                            ? col.required
                              ? "font-bold text-red-600"
                              : "font-semibold text-slate-800"
                            : "text-slate-400 line-through"
                        }`}
                      >
                        {col.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono text-[10px] text-slate-400 w-10 text-right">
                        {w}px
                      </span>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => layout.stepColumn(col.id, -1)}
                        className="p-0.5 rounded hover:bg-slate-200 text-slate-500 disabled:opacity-30 cursor-pointer"
                        title="위로(왼쪽으로) 이동"
                      >
                        <ArrowUp className="size-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === layout.allOrderedColumns.length - 1}
                        onClick={() => layout.stepColumn(col.id, 1)}
                        className="p-0.5 rounded hover:bg-slate-200 text-slate-500 disabled:opacity-30 cursor-pointer"
                        title="아래로(오른쪽으로) 이동"
                      >
                        <ArrowDown className="size-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-2 text-[10px] text-slate-400 leading-relaxed">
              • 헤더를 드래그해 순서 이동 · 헤더 우측 경계선 드래그로 너비 조절(더블클릭 초기화) · 자동 저장됨
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type SheetResizableThProps = {
  col: SheetColumnDef;
  layout: SheetLayoutApi;
  filter?: SheetFilterApi;
};

/**
 * 공용 드래그 순서 이동 + 우측 경계선 너비 조절 + 빠른 숨기기 + 컬럼 필터 지원 <th>
 */
export function SheetResizableTh({ col, layout, filter }: SheetResizableThProps) {
  const width = layout.widths[col.id] ?? col.defaultWidth;
  const isDragging = layout.draggingColId === col.id;
  const isDragOver = layout.dragOverColId === col.id && layout.draggingColId !== col.id;
  const isFiltered = filter ? filter.isColumnFiltered(col.id) : false;
  const sortDir = filter ? filter.getColumnSortDirection(col.id) : null;
  const alignCls =
    col.align === "right"
      ? "justify-end text-right"
      : col.align === "center"
      ? "justify-center text-center"
      : "justify-start text-left";

  return (
    <th
      draggable
      data-ds-col-filtered={isFiltered ? "true" : undefined}
      data-ds-col-sorted={sortDir ?? undefined}
      onDragStart={(e) => {
        layout.setDraggingColId(col.id);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", col.id);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (layout.dragOverColId !== col.id) layout.setDragOverColId(col.id);
      }}
      onDragLeave={() => {
        if (layout.dragOverColId === col.id) layout.setDragOverColId(null);
      }}
      onDrop={(e) => {
        e.preventDefault();
        const fromId = layout.draggingColId || e.dataTransfer.getData("text/plain");
        layout.moveColumn(fromId, col.id);
        layout.setDraggingColId(null);
        layout.setDragOverColId(null);
      }}
      onDragEnd={() => {
        layout.setDraggingColId(null);
        layout.setDragOverColId(null);
      }}
      style={{ width: `${width}px`, minWidth: `${col.minWidth ?? 48}px`, maxWidth: `${width}px` }}
      className={`relative px-2 py-2 font-bold whitespace-nowrap select-none group border-r border-slate-300/60 transition-colors cursor-grab active:cursor-grabbing ${
        isDragging ? "opacity-40 bg-indigo-100" : ""
      } ${isDragOver ? "bg-indigo-100/80 ring-2 ring-inset ring-indigo-500" : ""}`}
      title={`${col.label}${col.required ? " [필수 입력]" : ""} — 클릭: 정렬, 드래그: 순서 이동, 우측 경계선 드래그: 너비 조절`}
    >
      <div className={`flex items-center gap-1 min-w-0 ${alignCls}`}>
        <span
          onClick={
            filter
              ? (e) => {
                  e.stopPropagation();
                  filter.toggleColumnSort(col.id);
                }
              : undefined
          }
          className={`truncate ${
            col.required
              ? "text-red-600 font-extrabold hover:text-red-700"
              : filter
              ? "hover:text-indigo-700"
              : ""
          } ${filter ? "cursor-pointer" : ""}`}
          title={
            filter
              ? `'${col.label}'${col.required ? " (필수 입력)" : ""} 클릭하여 정렬 (오름차순 → 내림차순 → 해제)`
              : col.required
              ? `${col.label} (필수 입력)`
              : col.label
          }
        >
          {col.label}
        </span>

        {/* 활성화된 정렬/필터 상태만 컴팩트하게 상시 표시 (미호버 시 텍스트 공간 침범 없음) */}
        {sortDir && (
          <span className="shrink-0 inline-flex items-center justify-center size-4 rounded bg-teal-600 text-white">
            {sortDir === "asc" ? (
              <ArrowUpAZ className="size-2.5" />
            ) : (
              <ArrowDownZA className="size-2.5" />
            )}
          </span>
        )}
        {isFiltered && (
          <span className="shrink-0 inline-flex items-center justify-center size-4 rounded bg-indigo-600 text-white">
            <Filter className="size-2.5" />
          </span>
        )}
      </div>

      {/* 호버 시에만 우측에 떠서 나타나는 정렬·필터·숨김 빠른 버튼 (기본 상태에서 필드명 가리지 않음) */}
      <div className="hidden group-hover:inline-flex items-center gap-0.5 absolute right-1.5 top-1/2 -translate-y-1/2 z-20 bg-white/95 backdrop-blur-xs border border-slate-200/90 rounded-md px-0.5 py-0.5 shadow-sm">
        {filter && (
          <button
            type="button"
            draggable={false}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              filter.toggleColumnSort(col.id);
            }}
            className={`p-0.5 rounded cursor-pointer transition-colors ${
              sortDir
                ? "bg-teal-600 text-white hover:bg-teal-700"
                : "text-slate-500 hover:text-teal-700 hover:bg-teal-50"
            }`}
            title={
              sortDir === "asc"
                ? `'${col.label}' 오름차순 (클릭: 내림차순)`
                : sortDir === "desc"
                ? `'${col.label}' 내림차순 (클릭: 정렬 해제)`
                : `'${col.label}' 정렬`
            }
          >
            {sortDir === "asc" ? (
              <ArrowUpAZ className="size-3" />
            ) : sortDir === "desc" ? (
              <ArrowDownZA className="size-3" />
            ) : (
              <ArrowUpDown className="size-3" />
            )}
          </button>
        )}
        {filter && (
          <button
            type="button"
            draggable={false}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              filter.openPopover(col.id, e.currentTarget);
            }}
            className={`p-0.5 rounded cursor-pointer transition-colors ${
              isFiltered
                ? "bg-indigo-600 text-white hover:bg-indigo-700"
                : "text-slate-500 hover:text-indigo-700 hover:bg-indigo-50"
            }`}
            title={`'${col.label}' 컬럼 필터`}
          >
            <Filter className="size-3" />
          </button>
        )}
        {layout.visibleColumns.length > 1 && (
          <button
            type="button"
            draggable={false}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              layout.toggleColumnVisible(col.id);
            }}
            className="p-0.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0 cursor-pointer transition-colors"
            title={`'${col.label}' 컬럼 숨기기`}
          >
            <EyeOff className="size-3" />
          </button>
        )}
      </div>

      <div
        draggable={false}
        onMouseDown={(e) => layout.startColumnResize(col.id, e)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          layout.resetColumnWidth(col.id);
        }}
        className="absolute top-0 right-0 w-2 h-full cursor-col-resize hover:bg-indigo-500/60 active:bg-indigo-600 transition-colors z-10"
        title="드래그하여 너비 조절 (더블클릭: 기본 너비 복원)"
      />
    </th>
  );
}

/**
 * 공용 행 높이 드래그 조절 핸들
 */
export function SheetRowResizeHandle({ layout }: { layout: SheetLayoutApi }) {
  return (
    <div
      onMouseDown={(e) => layout.startRowResize(e)}
      className="absolute left-0 right-0 bottom-0 h-1.5 cursor-row-resize hover:bg-indigo-400/60 active:bg-indigo-600 transition-colors"
      title="드래그하여 행 높이 조절"
    />
  );
}

/**
 * 네이티브 시트 상단에 활성 필터 칩을 표시하는 1줄 배너 컴포넌트
 */
export function SheetFilterBanner({
  layout,
  filter,
}: {
  layout: SheetLayoutApi;
  filter: SheetFilterApi;
}) {
  const columnLabels: Record<string, string> = {};
  for (const c of layout.allOrderedColumns) {
    columnLabels[c.id] = c.label;
  }
  return (
    <SheetActiveFilterBar
      filterState={filter.filterState}
      sortState={filter.sortState}
      columnLabels={columnLabels}
      totalRows={filter.totalCount}
      visibleRows={filter.filteredItems.length}
      onOpenColumnFilter={(colId, anchorEl) => filter.openPopover(colId, anchorEl)}
      onClearColumn={filter.clearColumnFilter}
      onClearSort={filter.clearSort}
      onClearQuickSearch={() => filter.setQuickSearch("")}
      onClearAll={filter.clearAllFilters}
    />
  );
}

/**
 * 네이티브 시트 좌측 상단 순번 헤더의 톱니바퀴(⚙) 기능 버튼 <th>
 */
export function SheetCornerMenuTh({
  layout,
  filter,
  onExportCsv,
  onAddRow,
}: {
  layout: SheetLayoutApi;
  filter?: SheetFilterApi;
  onExportCsv?: () => void;
  onAddRow?: () => void;
}) {
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [activeSplitMode, setActiveSplitMode] = useState<SheetSplitMode>("none");
  const thRef = useRef<HTMLTableCellElement>(null);

  useEffect(() => {
    const onSplitState = (ev: Event) => {
      const detail = (ev as CustomEvent<{ table: HTMLTableElement | null; mode: SheetSplitMode }>).detail;
      const myTable = thRef.current?.closest("table") as HTMLTableElement | null;
      if (detail?.table && myTable && detail.table === myTable) {
        setActiveSplitMode(detail.mode);
      } else {
        setActiveSplitMode("none");
      }
    };
    window.addEventListener(SHEET_SPLIT_STATE_EVENT, onSplitState);
    return () => window.removeEventListener(SHEET_SPLIT_STATE_EVENT, onSplitState);
  }, []);

  useEffect(() => {
    if (!menuPos) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-ds-sheet-portal="true"]')) return;
      if (thRef.current && thRef.current.contains(target as Node)) return;
      setMenuPos(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuPos(null);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuPos]);

  const hasActiveState = Boolean(
    (filter && (filter.activeFilterCount > 0 || filter.sortState !== null)) ||
      activeSplitMode !== "none" ||
      layout.isCustomized
  );

  const sortSummary =
    filter?.sortState
      ? `${layout.allOrderedColumns.find((c) => c.id === filter.sortState!.colId)?.label ?? filter.sortState.colId} ${
          filter.sortState.direction === "asc" ? "▲" : "▼"
        }`
      : null;

  return (
    <th
      ref={thRef}
      data-ds-rownum-col="true"
      className="w-10 min-w-[40px] max-w-[40px] px-1 py-1.5 text-center bg-slate-100/95 border-r border-slate-300/80 select-none"
      title="시트 기능 메뉴 (검색 · 필터 · 정렬 · 분할 · 컬럼/행 · 초기화)"
    >
      <button
        type="button"
        data-ds-corner-gear="true"
        onClick={(e) => {
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          setMenuPos((prev) => (prev ? null : { top: r.bottom + 4, left: r.left }));
        }}
        className={`relative mx-auto size-6 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
          menuPos || hasActiveState
            ? "bg-[#009966] text-white hover:bg-[#008055] shadow-xs"
            : "text-slate-500 hover:bg-slate-200/80 hover:text-[#009966]"
        }`}
      >
        <Settings className="size-3.5" />
      </button>

      <SheetCornerActionMenu
        open={Boolean(menuPos)}
        position={menuPos ?? { top: 0, left: 0 }}
        activeFilterCount={filter?.activeFilterCount ?? 0}
        visibleRows={filter?.filteredItems.length}
        totalRows={filter?.totalCount}
        sortSummary={sortSummary}
        splitMode={activeSplitMode}
        hasAuditColumns={layout.hasAuditColumns}
        auditColumnsVisible={layout.allAuditColumnsVisible}
        onSearch={() => {
          const tbl = thRef.current?.closest("table") as HTMLTableElement | null;
          requestTableSearch(tbl);
        }}
        onOpenFilter={() => {
          if (filter && thRef.current) {
            filter.openPopover(layout.visibleColumns[0]?.id, thRef.current);
          }
        }}
        onClearFilter={filter?.clearAllFilters}
        onClearSort={filter?.clearSort}
        onChangeSplit={(mode) => {
          const tbl = thRef.current?.closest("table") as HTMLTableElement | null;
          requestTableSplit(tbl, mode);
        }}
        onToggleAuditColumns={layout.toggleAuditColumns}
        onOpenLayoutSettings={() => {
          let cur: HTMLElement | null = thRef.current?.parentElement ?? null;
          while (cur && cur !== document.body) {
            const btn = cur.querySelector(
              'button[title="컬럼 순서·너비·숨기기 및 행 크기 조절"]'
            ) as HTMLButtonElement | null;
            if (btn) {
              btn.click();
              return;
            }
            cur = cur.parentElement;
          }
        }}
        onOpenGroupConfig={() => {
          const tbl = thRef.current?.closest("table") as HTMLTableElement | null;
          requestTableGroupConfig(tbl);
        }}
        onExportCsv={onExportCsv}
        onAddRow={onAddRow}
        onResetAll={() => {
          const tbl = thRef.current?.closest("table") as HTMLTableElement | null;
          layout.resetLayout();
          filter?.clearAllFilters();
          filter?.clearSort();
          requestTableSplit(tbl, "none");
          clearTableSearchHighlights(tbl);
        }}
        onClose={() => setMenuPos(null)}
      />
    </th>
  );
}

/**
 * 네이티브 시트 각 행의 맨 앞 순번(1, 2, 3...) 셀 <td>
 */
export function SheetRowNumberTd({
  num,
  layout,
}: {
  num: number;
  layout: SheetLayoutApi;
}) {
  return (
    <td
      data-ds-rownum-col="true"
      className="relative w-10 min-w-[40px] max-w-[40px] px-1 py-1 text-center font-mono text-[11px] text-slate-500 bg-slate-50/90 border-r border-slate-200/90 select-none"
    >
      {num}
      <SheetRowResizeHandle layout={layout} />
    </td>
  );
}
