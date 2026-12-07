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
} from "lucide-react";
import {
  SHEET_ROW_HEIGHT_PRESETS,
  type SheetColumnDef,
  type SheetLayoutApi,
} from "./use-sheet-layout";

type SheetLayoutControlsProps = {
  layout: SheetLayoutApi;
};

/**
 * 공용 시트 컬럼 표시/숨김 · 순서 이동 · 행 높이 조절 팝오버 버튼
 */
export function SheetLayoutControls({ layout }: SheetLayoutControlsProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  const hiddenCount = layout.hiddenSet.size;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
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
              onClick={layout.resetLayout}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold text-slate-600 hover:bg-slate-200/70 cursor-pointer"
              title="컬럼 순서, 너비, 숨김 및 행 높이를 기본값으로 복원"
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
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-slate-700">
                컬럼 표시 · 순서 ({layout.visibleColumns.length}/{layout.allOrderedColumns.length})
              </span>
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
                          isVisible ? "font-semibold text-slate-800" : "text-slate-400 line-through"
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
};

/**
 * 공용 드래그 순서 이동 + 우측 경계선 너비 조절 + 빠른 숨기기 지원 <th>
 */
export function SheetResizableTh({ col, layout }: SheetResizableThProps) {
  const width = layout.widths[col.id] ?? col.defaultWidth;
  const isDragging = layout.draggingColId === col.id;
  const isDragOver = layout.dragOverColId === col.id && layout.draggingColId !== col.id;
  const alignCls =
    col.align === "right"
      ? "justify-end text-right"
      : col.align === "center"
      ? "justify-center text-center"
      : "justify-start text-left";

  return (
    <th
      draggable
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
      className={`relative px-2.5 py-2 font-bold whitespace-nowrap select-none group border-r border-slate-300/60 transition-colors ${
        isDragging ? "opacity-40 bg-indigo-100" : ""
      } ${isDragOver ? "bg-indigo-100/80 ring-2 ring-inset ring-indigo-500" : ""}`}
      title={`${col.label} — 드래그로 순서 이동, 우측 경계선 드래그로 너비 조절`}
    >
      <div className={`flex items-center gap-1 pr-2 ${alignCls}`}>
        <GripVertical className="size-3 text-slate-300 opacity-0 group-hover:opacity-100 shrink-0 cursor-grab transition-opacity" />
        <span className="truncate">{col.label}</span>
        {layout.visibleColumns.length > 1 && (
          <button
            type="button"
            draggable={false}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              layout.toggleColumnVisible(col.id);
            }}
            className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0 cursor-pointer transition-opacity ml-auto"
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
