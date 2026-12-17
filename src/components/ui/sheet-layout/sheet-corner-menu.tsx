"use client";

import { createPortal } from "react-dom";
import {
  Search,
  Filter,
  Columns2,
  Rows2,
  Grid2x2,
  SlidersHorizontal,
  FileSpreadsheet,
  RotateCcw,
  Eye,
  EyeOff,
  ArrowUpDown,
  Plus,
  Layers,
} from "lucide-react";
import type { SheetSplitMode } from "./sheet-split-overlay";

export type SheetCornerActionMenuProps = {
  open: boolean;
  position: { top: number; left: number };
  activeFilterCount: number;
  visibleRows?: number;
  totalRows?: number;
  sortSummary?: string | null;
  splitMode: SheetSplitMode;
  hasAuditColumns: boolean;
  auditColumnsVisible: boolean;
  onSearch: () => void;
  onOpenFilter: () => void;
  onClearFilter?: () => void;
  onClearSort?: () => void;
  onChangeSplit: (mode: SheetSplitMode) => void;
  onToggleAuditColumns?: () => void;
  onOpenLayoutSettings: () => void;
  onOpenGroupConfig?: () => void;
  isGrouped?: boolean;
  onExportCsv?: () => void;
  onAddRow?: () => void;
  onResetAll: () => void;
  onClose: () => void;
};

/**
 * 시트 좌측 상단 순번 헤더의 톱니바퀴(⚙) 버튼 클릭 시 열리는
 * K-System ERP 스타일 통합 시트 기능 팝업 메뉴
 */
export function SheetCornerActionMenu({
  open,
  position,
  activeFilterCount,
  visibleRows,
  totalRows,
  sortSummary,
  splitMode,
  hasAuditColumns,
  auditColumnsVisible,
  onSearch,
  onOpenFilter,
  onClearFilter,
  onClearSort,
  onChangeSplit,
  onToggleAuditColumns,
  onOpenLayoutSettings,
  onOpenGroupConfig,
  isGrouped = false,
  onExportCsv,
  onAddRow,
  onResetAll,
  onClose,
}: SheetCornerActionMenuProps) {
  if (!open || typeof document === "undefined") return null;

  const menuW = 224;
  const menuH = 330;
  const left = Math.max(8, Math.min(window.innerWidth - menuW - 8, position.left));
  const top = Math.max(8, Math.min(window.innerHeight - menuH - 8, position.top));

  return createPortal(
    <div
      data-ds-sheet-portal="true"
      style={{ position: "fixed", top: `${top}px`, left: `${left}px`, zIndex: 10001 }}
      onMouseDown={(e) => e.stopPropagation()}
      className="w-[224px] bg-white rounded-md border border-slate-200/90 shadow-xl overflow-hidden text-[12.5px] text-slate-700 select-none"
    >
      {/* Top K-System Quick Icon Toolbar: 검색 / 화면분할 / 엑셀(CSV) */}
      <div className="px-2 py-2 border-b border-slate-100 grid grid-cols-3 gap-1 bg-white">
        <button
          type="button"
          onClick={() => {
            onClose();
            onSearch();
          }}
          className="h-9 rounded flex flex-col items-center justify-center gap-0.5 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 transition-colors cursor-pointer"
          title="항목 검색 (Ctrl+F)"
        >
          <Search className="size-[17px] stroke-[1.9]" />
          <span className="text-[9.5px] font-medium leading-none">검색</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onChangeSplit(splitMode === "none" ? "vertical" : "none");
            onClose();
          }}
          className={`h-9 rounded flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
            splitMode !== "none"
              ? "bg-emerald-600 text-white hover:bg-emerald-700"
              : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-700"
          }`}
          title={splitMode !== "none" ? "시트 분할 해제" : "시트 좌/우 분할"}
        >
          <Columns2 className="size-[17px] stroke-[1.9]" />
          <span className="text-[9.5px] font-medium leading-none">
            {splitMode !== "none" ? "분할중" : "분할"}
          </span>
        </button>

        <button
          type="button"
          disabled={!onExportCsv}
          onClick={() => {
            if (!onExportCsv) return;
            onClose();
            onExportCsv();
          }}
          className="h-9 rounded flex flex-col items-center justify-center gap-0.5 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
          title="엑셀(CSV) 다운로드 (감사 컬럼 포함)"
        >
          <FileSpreadsheet className="size-[17px] stroke-[1.9]" />
          <span className="text-[9.5px] font-medium leading-none">엑셀</span>
        </button>
      </div>

      {/* K-System Menu List */}
      <div className="py-1">
        {onAddRow && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onAddRow();
            }}
            className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-slate-800 font-semibold hover:bg-[#009966] hover:text-white transition-colors cursor-pointer group"
          >
            <span className="inline-flex items-center gap-2">
              <Plus className="size-3.5 text-[#009966] group-hover:text-white stroke-[2.4]" />
              <span>행추가</span>
            </span>
            <span className="text-[10px] text-slate-400 group-hover:text-emerald-100 font-normal">
              엑셀 Ctrl+V
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onResetAll();
            onClose();
          }}
          className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-slate-700 hover:bg-[#009966] hover:text-white transition-colors cursor-pointer group"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <RotateCcw className="size-3.5 text-slate-400 group-hover:text-white" />
            <span>시트초기화</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenLayoutSettings();
          }}
          className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-slate-700 hover:bg-[#009966] hover:text-white transition-colors cursor-pointer group"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <SlidersHorizontal className="size-3.5 text-slate-400 group-hover:text-white" />
            <span>컬럼보기설정</span>
          </span>
        </button>

        {onOpenGroupConfig && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenGroupConfig();
            }}
            className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-slate-700 hover:bg-[#009966] hover:text-white transition-colors cursor-pointer group"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <Layers className="size-3.5 text-slate-400 group-hover:text-white" />
              <span>소계 · 집계 화면설정</span>
            </span>
            {isGrouped && (
              <span className="px-1.5 py-0.2 rounded-full bg-[#009966] group-hover:bg-white group-hover:text-[#009966] text-white text-[9.5px] font-bold">
                적용중
              </span>
            )}
          </button>
        )}

        <div className="flex items-center hover:bg-[#009966] hover:text-white transition-colors group">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFilter();
            }}
            className="flex-1 px-3.5 py-2 text-left flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <Filter className="size-3.5 text-slate-400 group-hover:text-white" />
              <span>필터 · 정렬</span>
            </span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 group-hover:bg-white group-hover:text-[#009966] text-white font-mono text-[10px] font-bold">
                {visibleRows !== undefined && totalRows !== undefined
                  ? `${visibleRows}/${totalRows}`
                  : activeFilterCount}
              </span>
            )}
          </button>
          {activeFilterCount > 0 && onClearFilter && (
            <button
              type="button"
              onClick={() => {
                onClearFilter();
                onClose();
              }}
              className="mr-2 px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 group-hover:bg-white/20 group-hover:text-white text-[10px] font-semibold cursor-pointer"
              title="필터 해제"
            >
              해제
            </button>
          )}
        </div>

        {sortSummary && onClearSort && (
          <div className="px-3.5 py-1.5 flex items-center justify-between gap-2 bg-teal-50/70 text-teal-800 border-y border-teal-100/80">
            <span className="inline-flex items-center gap-1.5 truncate text-[11px] font-semibold">
              <ArrowUpDown className="size-3 text-teal-600 shrink-0" />
              <span className="truncate">정렬: {sortSummary}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                onClearSort();
                onClose();
              }}
              className="px-1.5 py-0.5 rounded bg-white border border-teal-200 text-teal-700 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-[10px] font-semibold shrink-0 cursor-pointer"
            >
              해제
            </button>
          </div>
        )}

        {hasAuditColumns && onToggleAuditColumns && (
          <button
            type="button"
            onClick={() => {
              onToggleAuditColumns();
              onClose();
            }}
            className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-slate-700 hover:bg-[#009966] hover:text-white transition-colors cursor-pointer group"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              {auditColumnsVisible ? (
                <EyeOff className="size-3.5 text-slate-400 group-hover:text-white" />
              ) : (
                <Eye className="size-3.5 text-slate-400 group-hover:text-white" />
              )}
              <span>{auditColumnsVisible ? "감사컬럼 숨기기" : "감사컬럼 표시"}</span>
            </span>
          </button>
        )}
      </div>

      {/* Split View Sub-row */}
      <div className="px-3 py-2 border-t border-slate-100 bg-slate-50/70 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10.5px] font-semibold text-slate-500">화면분할</span>
          {splitMode !== "none" && (
            <button
              type="button"
              onClick={() => {
                onChangeSplit("none");
                onClose();
              }}
              className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
            >
              해제
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => {
              onChangeSplit(splitMode === "vertical" ? "none" : "vertical");
              onClose();
            }}
            className={`py-1 px-1 rounded border text-[10.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
              splitMode === "vertical"
                ? "bg-[#009966] text-white border-[#009966]"
                : "bg-white text-slate-600 border-slate-200 hover:border-[#009966] hover:text-[#009966]"
            }`}
          >
            <Columns2 className="size-3" /> 좌/우
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeSplit(splitMode === "horizontal" ? "none" : "horizontal");
              onClose();
            }}
            className={`py-1 px-1 rounded border text-[10.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
              splitMode === "horizontal"
                ? "bg-[#009966] text-white border-[#009966]"
                : "bg-white text-slate-600 border-slate-200 hover:border-[#009966] hover:text-[#009966]"
            }`}
          >
            <Rows2 className="size-3" /> 상/하
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeSplit(splitMode === "both" ? "none" : "both");
              onClose();
            }}
            className={`py-1 px-1 rounded border text-[10.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
              splitMode === "both"
                ? "bg-[#009966] text-white border-[#009966]"
                : "bg-white text-slate-600 border-slate-200 hover:border-[#009966] hover:text-[#009966]"
            }`}
          >
            <Grid2x2 className="size-3" /> 4분할
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
