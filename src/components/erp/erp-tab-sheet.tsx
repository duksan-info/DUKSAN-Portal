"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  X,
  Plus,
  Database,
  MoreHorizontal,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Layers,
  Search,
  Star,
  Smartphone,
} from "lucide-react";
import { ErpTab } from "./types";

type ErpTabSheetProps = {
  tabs: ErpTab[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onCloseAllTabs: () => void;
  onCloseOtherTabs: (tabId: string) => void;
  onAddNewTab: () => void;
  database?: string;
  databaseName?: string;
  isDevDb?: boolean;
  userName?: string;
  favoriteScreenCodes?: Set<string>;
  onToggleFavorite?: (code: string, title?: string) => void;
  onSwitchToMobileMode?: () => void;
  isForcedDesktopOnMobile?: boolean;
};

export function ErpTabSheet({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onCloseAllTabs,
  onCloseOtherTabs,
  onAddNewTab,
  database = "default",
  databaseName,
  isDevDb,
  favoriteScreenCodes,
  onToggleFavorite,
  onSwitchToMobileMode,
  isForcedDesktopOnMobile = false,
}: ErpTabSheetProps) {
  const [contextMenuTabId, setContextMenuTabId] = useState<string | null>(null);
  const [isTabListOpen, setIsTabListOpen] = useState(false);
  const [tabSearch, setTabSearch] = useState("");
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const updateScrollState = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  const scrollActiveTabIntoView = useCallback(
    (behavior: ScrollBehavior = "smooth") => {
      const container = scrollContainerRef.current;
      const activeEl = tabRefs.current.get(activeTabId);
      if (!container || !activeEl) return;

      const containerRect = container.getBoundingClientRect();
      const tabRect = activeEl.getBoundingClientRect();

      if (tabRect.left < containerRect.left + 8) {
        const delta = containerRect.left - tabRect.left + 16;
        container.scrollTo({
          left: Math.max(0, container.scrollLeft - delta),
          behavior,
        });
      } else if (tabRect.right > containerRect.right - 8) {
        const delta = tabRect.right - containerRect.right + 16;
        container.scrollTo({
          left: container.scrollLeft + delta,
          behavior,
        });
      }
      requestAnimationFrame(updateScrollState);
    },
    [activeTabId, updateScrollState]
  );

  // 활성 탭 변경 또는 새 탭 오픈 시 활성 탭이 항상 화면에 보이도록 자동 스크롤
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      scrollActiveTabIntoView("smooth");
      updateScrollState();
    });
    return () => cancelAnimationFrame(raf);
  }, [activeTabId, tabs.length, scrollActiveTabIntoView, updateScrollState]);

  // 사이드바 열림/고정/창 크기 변경 시 스크롤 가능 여부 재계산 및 활성 탭 가시성 유지
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const handleScroll = () => updateScrollState();
    container.addEventListener("scroll", handleScroll, { passive: true });

    const observer = new ResizeObserver(() => {
      updateScrollState();
      scrollActiveTabIntoView("auto");
    });
    observer.observe(container);

    updateScrollState();

    return () => {
      container.removeEventListener("scroll", handleScroll);
      observer.disconnect();
    };
  }, [updateScrollState, scrollActiveTabIntoView]);

  const handleScrollBy = (offset: number) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    container.scrollBy({ left: offset, behavior: "smooth" });
  };

  const handleWheelScroll = (e: React.WheelEvent<HTMLDivElement>) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    if (container.scrollWidth <= container.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      container.scrollLeft += e.deltaY;
    }
  };

  const hasOverflow = canScrollLeft || canScrollRight;

  const filteredOpenTabs = tabs.filter(
    (t) =>
      !tabSearch.trim() ||
      t.title.toLowerCase().includes(tabSearch.toLowerCase()) ||
      t.code.toLowerCase().includes(tabSearch.toLowerCase())
  );

  return (
    <div
      className="w-full shrink-0 min-h-[34px] min-w-0 select-none text-xs flex items-center justify-between border-b z-20 transition-colors"
      style={{
        backgroundColor: "var(--erp-tab-bg, #534685)",
        borderColor: "var(--erp-tab-border, #43376e)",
      }}
    >
      {/* 좌측 스크롤 버튼 (탭이 넘칠 때 표시) */}
      {hasOverflow && (
        <button
          type="button"
          onClick={() => handleScrollBy(-240)}
          disabled={!canScrollLeft}
          className="shrink-0 h-7 w-6 ml-0.5 flex items-center justify-center rounded text-white/90 hover:text-white hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
          title="이전 탭으로 스크롤"
        >
          <ChevronLeft className="size-4" />
        </button>
      )}

      {/* 중앙: 가로 스크롤 가능한 열린 탭 스트립 */}
      <div
        ref={scrollContainerRef}
        onWheel={handleWheelScroll}
        className="flex flex-1 min-w-0 items-end overflow-x-auto no-scrollbar pt-1.5 px-1 gap-1"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          const isFavorite = favoriteScreenCodes
            ? favoriteScreenCodes.has(tab.code)
            : false;

          return (
            <div
              key={tab.id}
              ref={(el) => {
                if (el) {
                  tabRefs.current.set(tab.id, el);
                } else {
                  tabRefs.current.delete(tab.id);
                }
              }}
              onClick={() => onSelectTab(tab.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setIsTabListOpen(false);
                setContextMenuTabId(tab.id);
              }}
              style={
                isActive
                  ? {
                      backgroundColor: "var(--erp-tab-active-bg, #ffffff)",
                      color: "var(--erp-tab-active-text, #382f63)",
                      borderColor: "var(--erp-tab-border, #cbd5e1)",
                    }
                  : {
                      backgroundColor: "var(--erp-tab-inactive-bg, #43376e)",
                      color: "var(--erp-tab-inactive-text, #d1c9e8)",
                    }
              }
              title={tab.title}
              className={`group relative shrink-0 flex items-center gap-1.5 h-7 px-3 rounded-t cursor-pointer border-t border-x transition-all ${
                isActive
                  ? "font-bold border-b-transparent shadow-xs"
                  : "hover:brightness-110 border-transparent"
              }`}
            >
              {/* Tab Title */}
              <span className="truncate max-w-[170px]">{tab.title}</span>

              {/* Star Favorite Toggle Button */}
              {onToggleFavorite && tab.code !== "HOME" && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(tab.code, tab.title);
                  }}
                  className={`size-4 rounded flex items-center justify-center transition-all cursor-pointer ${
                    isFavorite
                      ? "text-amber-500 opacity-100 hover:scale-115"
                      : isActive
                        ? "text-gray-400 hover:text-amber-500 opacity-70 hover:opacity-100"
                        : "text-gray-300 hover:text-amber-300 opacity-0 group-hover:opacity-100"
                  }`}
                  title={
                    isFavorite
                      ? `'${tab.title}' 즐겨찾기 해제`
                      : `'${tab.title}' 즐겨찾기 추가`
                  }
                >
                  <Star className={`size-3 ${isFavorite ? "fill-amber-500" : ""}`} />
                </button>
              )}

              {/* Close Button */}
              {tab.closable && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  className={`size-4 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    isActive
                      ? "text-gray-400 hover:text-red-500 hover:bg-gray-100"
                      : "text-gray-300 hover:text-white hover:bg-white/20"
                  }`}
                  title="탭 닫기"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          );
        })}

        {/* Plus Button to add tab */}
        <button
          type="button"
          onClick={onAddNewTab}
          className="h-6 w-6 shrink-0 flex items-center justify-center rounded text-gray-300 hover:text-white hover:bg-white/10 transition-colors my-auto ml-1 cursor-pointer"
          title="새 탭 열기 (화면 선택)"
        >
          <Plus className="size-3.5" />
        </button>
      </div>

      {/* 우측 스크롤 버튼 (탭이 넘칠 때 표시) */}
      {hasOverflow && (
        <button
          type="button"
          onClick={() => handleScrollBy(240)}
          disabled={!canScrollRight}
          className="shrink-0 h-7 w-6 mr-0.5 flex items-center justify-center rounded text-white/90 hover:text-white hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
          title="다음 탭으로 스크롤"
        >
          <ChevronRight className="size-4" />
        </button>
      )}

      {/* 우측 유틸리티: 열린 탭 전체 목록 선택기 + DB 배지 + 탭 관리 */}
      <div className="shrink-0 flex items-center gap-2 px-2.5 py-1 text-gray-200 border-l border-white/10">
        {/* 열린 탭 전체 목록 드롭다운 (가려진 탭도 한눈에 보고 선택 가능) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setContextMenuTabId(null);
              setIsTabListOpen((prev) => {
                if (!prev) setTabSearch("");
                return !prev;
              });
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors cursor-pointer ${
              isTabListOpen
                ? "bg-white text-slate-900 border-white shadow-xs"
                : hasOverflow
                  ? "bg-amber-400/20 text-amber-100 border-amber-300/40 hover:bg-amber-400/30"
                  : "bg-white/10 text-gray-100 border-white/15 hover:bg-white/20"
            }`}
            title="열려 있는 모든 탭 목록 보기 및 전환"
          >
            <Layers className="size-3 shrink-0" />
            <span className="hidden md:inline">열린 탭</span>
            <span
              className={`px-1 rounded text-[10px] font-extrabold ${
                isTabListOpen
                  ? "bg-purple-100 text-purple-800"
                  : hasOverflow
                    ? "bg-amber-400 text-slate-950"
                    : "bg-black/25 text-white"
              }`}
            >
              {tabs.length}
            </span>
            <ChevronDown className="size-3 shrink-0" />
          </button>

          {isTabListOpen && (
            <>
              <div
                className="fixed inset-0 z-40 bg-transparent"
                onClick={() => setIsTabListOpen(false)}
              />
              <div className="absolute right-0 top-7 w-72 bg-white text-gray-800 rounded-lg shadow-2xl border border-gray-200 z-50 overflow-hidden animate-in fade-in zoom-in-95">
                <div className="px-3 py-2 bg-slate-50 border-b border-gray-200 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                    <Layers className="size-3.5 text-[#7c4dff]" />
                    열려 있는 화면 목록 ({tabs.length}개)
                  </span>
                  {hasOverflow && (
                    <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                      스크롤됨
                    </span>
                  )}
                </div>

                {tabs.length > 5 && (
                  <div className="p-2 border-b border-gray-100">
                    <div className="relative">
                      <Search className="size-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={tabSearch}
                        onChange={(e) => setTabSearch(e.target.value)}
                        placeholder="열린 탭 이름 검색..."
                        autoFocus
                        className="w-full h-7 pl-7 pr-2 text-xs bg-gray-50 border border-gray-200 rounded focus:outline-none focus:border-[#7c4dff]"
                      />
                    </div>
                  </div>
                )}

                <div className="max-h-80 overflow-y-auto py-1 divide-y divide-gray-50">
                  {filteredOpenTabs.length === 0 ? (
                    <div className="py-6 text-center text-xs text-gray-400">
                      일치하는 열린 탭이 없습니다.
                    </div>
                  ) : (
                    filteredOpenTabs.map((tab, idx) => {
                      const isActive = tab.id === activeTabId;
                      const isFav = favoriteScreenCodes
                        ? favoriteScreenCodes.has(tab.code)
                        : false;

                      return (
                        <div
                          key={tab.id}
                          onClick={() => {
                            onSelectTab(tab.id);
                            setIsTabListOpen(false);
                          }}
                          className={`group flex items-center justify-between gap-2 px-3 py-2 cursor-pointer transition-colors ${
                            isActive
                              ? "bg-purple-50/90 text-[#4c1d95] font-bold"
                              : "hover:bg-gray-50 text-gray-700"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {isActive ? (
                              <Check className="size-3.5 text-[#7c4dff] shrink-0 stroke-[2.5]" />
                            ) : (
                              <span className="w-3.5 text-center text-[10px] font-mono text-gray-400 shrink-0">
                                {idx + 1}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs">{tab.title}</div>
                              <div className="text-[10px] font-mono text-gray-400 truncate">
                                {tab.code}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {onToggleFavorite && tab.code !== "HOME" && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleFavorite(tab.code, tab.title);
                                }}
                                className={`p-1 rounded hover:bg-gray-200 transition-colors cursor-pointer ${
                                  isFav
                                    ? "text-amber-500"
                                    : "text-gray-300 hover:text-amber-500"
                                }`}
                                title={isFav ? "즐겨찾기 해제" : "즐겨찾기 추가"}
                              >
                                <Star
                                  className={`size-3 ${isFav ? "fill-amber-500" : ""}`}
                                />
                              </button>
                            )}
                            {tab.closable && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCloseTab(tab.id);
                                }}
                                className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                title="이 탭 닫기"
                              >
                                <X className="size-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="px-2.5 py-1.5 bg-slate-50 border-t border-gray-200 flex items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      onCloseOtherTabs(activeTabId);
                      setIsTabListOpen(false);
                    }}
                    className="px-2 py-1 rounded hover:bg-gray-200 text-gray-700 font-medium cursor-pointer"
                  >
                    현재 탭만 남기기
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onCloseAllTabs();
                      setIsTabListOpen(false);
                    }}
                    className="px-2 py-1 rounded hover:bg-red-50 text-red-600 font-semibold cursor-pointer"
                  >
                    모든 탭 닫기
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Mobile View Switcher (모바일에서 PC모드 전환 시에도 항상 노출하여 즉시 복귀 가능) */}
        {onSwitchToMobileMode && (
          <button
            type="button"
            onClick={onSwitchToMobileMode}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border transition-colors cursor-pointer shrink-0 ${
              isForcedDesktopOnMobile
                ? "bg-emerald-400 hover:bg-emerald-300 text-slate-950 border-emerald-200 shadow-xs"
                : "bg-white/10 hover:bg-white/20 text-gray-100 border-white/15 font-semibold"
            }`}
            title="스마트폰(모바일 메뉴) 화면 모드로 전환"
          >
            <Smartphone
              className={`size-3 shrink-0 ${
                isForcedDesktopOnMobile ? "text-slate-950" : "text-emerald-300"
              }`}
            />
            <span className={isForcedDesktopOnMobile ? "inline" : "hidden xl:inline"}>
              {isForcedDesktopOnMobile ? "모바일" : "모바일뷰"}
            </span>
          </button>
        )}

        {/* Database Badge */}
        <div
          className={`hidden sm:flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors ${
            isDevDb
              ? "bg-red-600/90 text-white border-red-400 shadow-xs"
              : "bg-black/25 text-gray-200 border-white/10"
          }`}
        >
          <Database
            className="size-3"
            style={{ color: isDevDb ? "#ffffff" : "var(--erp-accent, #a855f7)" }}
          />
          <span>{databaseName || (database === "db2" ? "보조 DB" : "기본 DB")}</span>
          {isDevDb && (
            <span className="bg-red-800 text-red-100 text-[9px] font-black px-1 rounded uppercase tracking-wider">
              DEV
            </span>
          )}
        </div>

        {/* Tab Dropdown Actions */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setIsTabListOpen(false);
              setContextMenuTabId((prev) => (prev ? null : activeTabId));
            }}
            className="p-1 rounded text-gray-300 hover:text-white hover:bg-white/10 cursor-pointer"
            title="탭 관리"
          >
            <MoreHorizontal className="size-4" />
          </button>

          {contextMenuTabId && (
            <>
              <div
                className="fixed inset-0 z-40 bg-transparent"
                onClick={() => setContextMenuTabId(null)}
              />
              <div className="absolute right-0 top-7 w-44 bg-white text-gray-800 rounded-md shadow-xl border border-gray-200 py-1 text-xs z-50 animate-in fade-in zoom-in-95">
                {onSwitchToMobileMode && (
                  <button
                    type="button"
                    onClick={() => {
                      onSwitchToMobileMode();
                      setContextMenuTabId(null);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-emerald-50 flex items-center gap-2 font-semibold text-emerald-700 border-b border-gray-100 cursor-pointer"
                  >
                    <Smartphone className="size-3.5 text-emerald-600 shrink-0" />
                    <span>모바일 화면으로 전환</span>
                  </button>
                )}
                {onToggleFavorite &&
                  contextMenuTabId &&
                  (() => {
                    const targetTab = tabs.find((t) => t.id === contextMenuTabId);
                    if (!targetTab || targetTab.code === "HOME") return null;
                    const isFav = favoriteScreenCodes?.has(targetTab.code);
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleFavorite(targetTab.code, targetTab.title);
                          setContextMenuTabId(null);
                        }}
                        className="w-full text-left px-3 py-1.5 hover:bg-amber-50 flex items-center gap-2 font-medium text-gray-700 border-b border-gray-100 cursor-pointer"
                      >
                        <Star
                          className={`size-3.5 ${
                            isFav
                              ? "fill-amber-500 text-amber-500"
                              : "text-gray-400"
                          }`}
                        />
                        <span>{isFav ? "즐겨찾기 해제" : "즐겨찾기 추가"}</span>
                      </button>
                    );
                  })()}
                <button
                  type="button"
                  onClick={() => {
                    onCloseOtherTabs(contextMenuTabId);
                    setContextMenuTabId(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-gray-100 flex items-center justify-between cursor-pointer"
                >
                  <span>다른 탭 닫기</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCloseAllTabs();
                    setContextMenuTabId(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-gray-100 text-red-600 flex items-center justify-between cursor-pointer"
                >
                  <span>모든 탭 닫기</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
