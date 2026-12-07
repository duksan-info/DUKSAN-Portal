"use client";

import React, { useState, useEffect, useCallback, createContext, useContext } from "react";
import {
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  X,
  ArrowLeft,
  ChevronRight,
} from "lucide-react";

export type ForceViewMode = "auto" | "mobile" | "desktop";

// 탭/창별로 독립 동작하도록 sessionStorage 사용 (데스크톱 창과 모바일 창 간 간섭 원천 차단)
const VIEW_MODE_SESSION_KEY = "erp_session_view_mode";
const LEGACY_LOCAL_STORAGE_KEY = "erp_force_view_mode";
const VIEW_MODE_EVENT = "erp-view-mode-changed";

export function getSavedForceViewMode(): ForceViewMode {
  if (typeof window === "undefined") return "auto";
  try {
    // 과거 localStorage에 남아 있던 전역 강제값이 모바일 창을 고정시키지 않도록 제거
    localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
    const val = sessionStorage.getItem(VIEW_MODE_SESSION_KEY);
    if (val === "mobile" || val === "desktop" || val === "auto") return val;
  } catch {}
  return "auto";
}

export function setSavedForceViewMode(mode: ForceViewMode) {
  if (typeof window === "undefined") return;
  try {
    if (mode === "auto") {
      sessionStorage.removeItem(VIEW_MODE_SESSION_KEY);
    } else {
      sessionStorage.setItem(VIEW_MODE_SESSION_KEY, mode);
    }
    window.dispatchEvent(new CustomEvent(VIEW_MODE_EVENT, { detail: mode }));
  } catch {}
}

function detectClientMobile(): boolean {
  if (typeof window === "undefined") return false;
  if (window.innerWidth > 0 && window.innerWidth < 768) return true;
  if (window.matchMedia("(max-width: 767px)").matches) return true;
  const ua = navigator.userAgent || "";
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return window.innerWidth === 0 || window.innerWidth < 1024;
  }
  return false;
}

const AdaptiveInitialMobileContext = createContext<boolean>(false);

export function AdaptiveViewportProvider({
  initialIsMobile = false,
  children,
}: {
  initialIsMobile?: boolean;
  children: React.ReactNode;
}) {
  return (
    <AdaptiveInitialMobileContext.Provider value={initialIsMobile}>
      {children}
    </AdaptiveInitialMobileContext.Provider>
  );
}

/**
 * 데스크톱(>= 768px)과 스마트폰(< 768px 또는 모바일 UA) 뷰포트를 실시간 감지하며,
 * 현재 창(sessionStorage) 단위의 수동 전환(모바일뷰 / PC모드)도 반영하는 공통 훅입니다.
 */
export function useAdaptiveViewport() {
  const ssrInitialMobile = useContext(AdaptiveInitialMobileContext);
  const [isNarrowScreen, setIsNarrowScreen] = useState<boolean>(ssrInitialMobile);
  const [forceMode, setForceMode] = useState<ForceViewMode>("auto");

  useEffect(() => {
    if (typeof window === "undefined") return;

    setForceMode(getSavedForceViewMode());
    setIsNarrowScreen(detectClientMobile());

    let lastNarrow = detectClientMobile();

    const handleResize = () => {
      const nextNarrow = detectClientMobile();
      if (nextNarrow !== lastNarrow) {
        lastNarrow = nextNarrow;
        // 사용자가 창 크기를 직접 조절하여 경계(768px)를 넘으면 자동 반응형(auto)으로 복귀
        setSavedForceViewMode("auto");
        setForceMode("auto");
      }
      setIsNarrowScreen(nextNarrow);
    };

    window.addEventListener("resize", handleResize, { passive: true });

    const handleModeEvent = (e: Event) => {
      const custom = e as CustomEvent<ForceViewMode>;
      setForceMode(custom.detail || getSavedForceViewMode());
    };
    window.addEventListener(VIEW_MODE_EVENT, handleModeEvent);

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener(VIEW_MODE_EVENT, handleModeEvent);
    };
  }, []);

  const isMobile =
    forceMode === "mobile" ? true : forceMode === "desktop" ? false : isNarrowScreen;

  const setViewMode = useCallback((next: ForceViewMode) => {
    setSavedForceViewMode(next);
    setForceMode(next);
  }, []);

  return {
    isMobile,
    isNarrowScreen,
    forceMode,
    setViewMode,
  };
}

/* ============================================================================
 * 1. AdaptiveFilterBar: 능동형 조회조건 바
 *    - 데스크톱: 기존 고밀도 인라인 검색·액션 바 그대로 표시
 *    - 스마트폰: 1줄 요약 칩 + [조건] 접기/펼치기 드로어로 공간 절약
 * ========================================================================== */
export type AdaptiveFilterBarProps = {
  codeBadge?: string;
  title?: React.ReactNode;
  summaryChips?: string[];
  mobilePrimaryAction?: React.ReactNode;
  defaultMobileExpanded?: boolean;
  children: React.ReactNode;
  className?: string;
};

export function AdaptiveFilterBar({
  codeBadge,
  title,
  summaryChips = [],
  mobilePrimaryAction,
  defaultMobileExpanded = false,
  children,
  className = "",
}: AdaptiveFilterBarProps) {
  const { isMobile } = useAdaptiveViewport();
  const [expanded, setExpanded] = useState(defaultMobileExpanded);

  if (!isMobile) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden shrink-0">
      <div className="px-3 py-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((p) => !p)}
          className="flex-1 min-w-0 flex flex-col gap-1 text-left cursor-pointer"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {codeBadge && (
              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[10px] font-bold shrink-0">
                {codeBadge}
              </span>
            )}
            {title && (
              <span className="text-xs font-bold text-slate-900 truncate">{title}</span>
            )}
          </div>
          {summaryChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {summaryChips.map((chip, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold"
                >
                  {chip}
                </span>
              ))}
            </div>
          )}
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {mobilePrimaryAction}
          <button
            type="button"
            onClick={() => setExpanded((p) => !p)}
            className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
              expanded
                ? "bg-indigo-600 text-white border-indigo-600"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            <SlidersHorizontal className="size-3.5" />
            <span>조건</span>
            {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="px-3 py-2.5 border-t border-slate-100 bg-slate-50/70 space-y-2">
          {children}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. AdaptiveDataTable: 능동형 그리드 ↔ 모바일 카드 + 상세 바텀시트 자동 변환
 * ========================================================================== */
export type AdaptiveColumn<T> = {
  key: string;
  header: React.ReactNode;
  mobileLabel?: string;
  align?: "left" | "center" | "right";
  thClassName?: string;
  tdClassName?: string;
  /**
   * 스마트폰 카드에서의 표시 역할:
   * - title: 카드 상단 대표 제목
   * - subtitle: 카드 제목 아래 보조 코드/규격
   * - badge: 카드 우측 상단 상태 배지
   * - primary: 카드 본문 핵심 지표 (강조)
   * - secondary: 카드 본문 보조 지표
   * - detail: 카드 본문에서는 숨기고 터치 시 상세 바텀시트에만 표시
   * - hidden: 모바일에서 표시 제외 (체크박스 등)
   */
  mobileRole?:
    | "title"
    | "subtitle"
    | "badge"
    | "primary"
    | "secondary"
    | "detail"
    | "hidden";
  render: (row: T, index: number) => React.ReactNode;
};

export type AdaptiveDataTableProps<T> = {
  data: T[];
  columns: AdaptiveColumn<T>[];
  rowKey: (row: T, index: number) => string;
  emptyState?: React.ReactNode;
  selectedKey?: string | null;
  onRowClick?: (row: T, index: number) => void;
  tableClassName?: string;
  theadClassName?: string;
  rowClassName?: (row: T, index: number, isSelected: boolean) => string;
  footer?: React.ReactNode;
  detailSheetTitle?: (row: T) => React.ReactNode;
  renderExtraMobileDetail?: (row: T) => React.ReactNode;
  /** 시트 컬럼 순서·너비·숨기기·행높이 저장용 고유 ID (생략 시 화면코드+헤더 기준으로 자동 생성) */
  sheetId?: string;
  /** true 지정 시 전역 시트 레이아웃 기능 비활성화 */
  disableSheetLayout?: boolean;
};

export function AdaptiveDataTable<T>({
  data,
  columns,
  rowKey,
  emptyState,
  selectedKey,
  onRowClick,
  tableClassName = "w-full text-[11px] text-left border-collapse",
  theadClassName = "bg-slate-50 border-b border-slate-200 text-slate-600 font-bold text-[10px]",
  rowClassName,
  footer,
  detailSheetTitle,
  renderExtraMobileDetail,
  sheetId,
  disableSheetLayout,
}: AdaptiveDataTableProps<T>) {
  const { isMobile } = useAdaptiveViewport();
  const [detailRow, setDetailRow] = useState<{ row: T; index: number } | null>(null);

  if (!isMobile) {
    return (
      <div className="flex-1 min-h-0 overflow-auto">
        <table
          className={tableClassName}
          data-sheet-id={sheetId}
          data-sheet-disable={disableSheetLayout ? "true" : undefined}
        >
          <thead className="sticky top-0 z-10">
            <tr className={theadClassName}>
              {columns.map((col) => {
                const alignCls =
                  col.align === "right"
                    ? "text-right"
                    : col.align === "center"
                      ? "text-center"
                      : "text-left";
                const colLabel =
                  col.mobileLabel || (typeof col.header === "string" ? col.header : undefined);
                return (
                  <th
                    key={col.key}
                    data-sheet-col-label={colLabel}
                    className={`py-1.5 px-2 ${alignCls} ${col.thClassName || ""}`}
                  >
                    {col.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-12 px-4 text-center text-slate-400">
                  {emptyState || "조회된 데이터가 없습니다."}
                </td>
              </tr>
            ) : (
              data.map((row, idx) => {
                const key = rowKey(row, idx);
                const isSelected = selectedKey === key;
                const customRowCls = rowClassName
                  ? rowClassName(row, idx, isSelected)
                  : isSelected
                    ? "bg-indigo-50/70"
                    : "hover:bg-slate-50/80";
                return (
                  <tr
                    key={key}
                    onClick={onRowClick ? () => onRowClick(row, idx) : undefined}
                    className={`${customRowCls} ${onRowClick ? "cursor-pointer" : ""}`}
                  >
                    {columns.map((col) => {
                      const alignCls =
                        col.align === "right"
                          ? "text-right"
                          : col.align === "center"
                            ? "text-center"
                            : "text-left";
                      return (
                        <td
                          key={col.key}
                          className={`py-1.5 px-2 ${alignCls} ${col.tdClassName || ""}`}
                        >
                          {col.render(row, idx)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
          {footer}
        </table>
      </div>
    );
  }

  // 스마트폰(< 768px): 요약 카드 리스트 + 터치 시 상세 바텀시트
  const titleCol = columns.find((c) => c.mobileRole === "title") || columns[0];
  const subtitleCol = columns.find((c) => c.mobileRole === "subtitle");
  const badgeCols = columns.filter((c) => c.mobileRole === "badge");
  const cardMetricCols = columns.filter(
    (c) => c.mobileRole === "primary" || c.mobileRole === "secondary"
  );
  const allDetailCols = columns.filter((c) => c.mobileRole !== "hidden");

  return (
    <>
      <div className="space-y-2 p-2">
        {data.length === 0 ? (
          <div className="py-12 px-4 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-200">
            {emptyState || "조회된 데이터가 없습니다."}
          </div>
        ) : (
          data.map((row, idx) => {
            const key = rowKey(row, idx);
            const isSelected = selectedKey === key;
            return (
              <div
                key={key}
                onClick={() => {
                  if (onRowClick) {
                    onRowClick(row, idx);
                  } else {
                    setDetailRow({ row, index: idx });
                  }
                }}
                className={`rounded-xl border p-3 bg-white shadow-2xs active:scale-[0.99] transition cursor-pointer ${
                  isSelected
                    ? "border-indigo-500 ring-1 ring-indigo-500/40 bg-indigo-50/20"
                    : "border-slate-200"
                }`}
              >
                {/* 카드 상단: 제목 + 배지 */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900 leading-snug">
                      {titleCol?.render(row, idx)}
                    </div>
                    {subtitleCol && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {subtitleCol.render(row, idx)}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {badgeCols.map((bc) => (
                      <span key={bc.key}>{bc.render(row, idx)}</span>
                    ))}
                    <ChevronRight className="size-4 text-slate-400" />
                  </div>
                </div>

                {/* 카드 핵심 지표 그리드 */}
                {cardMetricCols.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-slate-100 grid grid-cols-2 gap-x-3 gap-y-1.5">
                    {cardMetricCols.map((mc) => (
                      <div
                        key={mc.key}
                        className="flex items-baseline justify-between gap-1.5 text-[11px]"
                      >
                        <span className="text-slate-500 truncate">
                          {mc.mobileLabel || mc.header}
                        </span>
                        <span
                          className={
                            mc.mobileRole === "primary"
                              ? "font-extrabold text-slate-900 shrink-0"
                              : "font-semibold text-slate-700 shrink-0"
                          }
                        >
                          {mc.render(row, idx)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 모바일 상세 명세 바텀시트 */}
      {detailRow && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-end justify-center animate-in fade-in duration-150"
          onClick={() => setDetailRow(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[85dvh] bg-white rounded-t-2xl shadow-2xl border-t border-slate-200 flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 duration-200"
          >
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0 flex-1 font-bold text-sm text-slate-900 truncate">
                {detailSheetTitle
                  ? detailSheetTitle(detailRow.row)
                  : titleCol?.render(detailRow.row, detailRow.index)}
              </div>
              <button
                type="button"
                onClick={() => setDetailRow(null)}
                className="p-1.5 rounded-full bg-slate-200/70 text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5 text-xs">
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                {allDetailCols.map((col) => (
                  <div
                    key={col.key}
                    className="px-3 py-2.5 flex items-center justify-between gap-3 bg-white"
                  >
                    <span className="text-slate-500 font-medium shrink-0">
                      {col.mobileLabel || col.header}
                    </span>
                    <div className="text-right font-semibold text-slate-900 min-w-0">
                      {col.render(detailRow.row, detailRow.index)}
                    </div>
                  </div>
                ))}
              </div>
              {renderExtraMobileDetail && renderExtraMobileDetail(detailRow.row)}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ============================================================================
 * 3. AdaptiveSplitView: 능동형 마스터-디테일 2단 분할 뷰
 *    - 데스크톱: 좌측 목록 + 우측 상세 2단 동시 표시
 *    - 스마트폰: 목록 우선 표시 -> 선택 시 상세 슬라이드 뷰 전환
 * ========================================================================== */
export type AdaptiveSplitViewProps = {
  master: React.ReactNode;
  detail: React.ReactNode;
  hasActiveDetail: boolean;
  onBackToMaster: () => void;
  detailTitle?: React.ReactNode;
  desktopGridClassName?: string;
  masterDesktopClassName?: string;
  detailDesktopClassName?: string;
};

export function AdaptiveSplitView({
  master,
  detail,
  hasActiveDetail,
  onBackToMaster,
  detailTitle = "상세 명세",
  desktopGridClassName = "flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-2 overflow-hidden",
  masterDesktopClassName = "xl:col-span-7 h-full min-h-0 overflow-hidden flex flex-col",
  detailDesktopClassName = "xl:col-span-5 h-full min-h-0 overflow-hidden flex flex-col",
}: AdaptiveSplitViewProps) {
  const { isMobile } = useAdaptiveViewport();

  if (!isMobile) {
    return (
      <div className={desktopGridClassName}>
        <div className={masterDesktopClassName}>{master}</div>
        <div className={detailDesktopClassName}>{detail}</div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {!hasActiveDetail ? (
        <div className="flex-1 min-h-0 overflow-y-auto">{master}</div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-3 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={onBackToMaster}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-white cursor-pointer"
            >
              <ArrowLeft className="size-4" />
              <span>목록으로</span>
            </button>
            <div className="text-xs font-semibold text-slate-200 truncate">{detailTitle}</div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">{detail}</div>
        </div>
      )}
    </div>
  );
}

export {
  useSheetLayout,
  SheetLayoutControls,
  SheetResizableTh,
  SheetRowResizeHandle,
  SHEET_ROW_HEIGHT_PRESETS,
  type SheetColumnDef,
  type SheetLayoutApi,
} from "@/components/ui/sheet-layout";


