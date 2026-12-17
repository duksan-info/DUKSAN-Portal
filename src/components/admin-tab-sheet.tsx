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
  BarChart3, 
  Users, 
  ShieldCheck, 
  LayoutDashboard, 
  FileClock, 
  Sliders, 
  ShieldAlert, 
  ExternalLink,
  Lock,
  Star,
  AppWindow,
  FolderTree,
  BookOpen,
  Globe,
  Sparkles,
} from "lucide-react";

import { getDatabaseDisplayName } from "@/lib/db-config";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  database: string;
  databaseName?: string;
};

export type AdminTab = {
  id: string;
  code: string;
  title: string;
  href: string;
  closable: boolean;
};

export const ADMIN_AVAILABLE_SCREENS = [
  { 
    code: "ADM_DASHBOARD", 
    title: "종합 운영 대시보드", 
    href: "/admin", 
    category: "대시보드 및 지표",
    icon: BarChart3,
    closable: false 
  },
  { 
    code: "ADM_AUDIT", 
    title: "보안 및 감사 로그", 
    href: "/admin/audit", 
    category: "대시보드 및 지표",
    icon: FileClock,
    closable: true 
  },
  { 
    code: "ADM_USERS", 
    title: "사용자 계정 관리", 
    href: "/admin/users", 
    category: "사용자 및 권한 관리 (RBAC)",
    icon: Users,
    closable: true 
  },
  { 
    code: "ADM_GROUPS", 
    title: "권한 그룹(역할) 관리", 
    href: "/admin/permission-groups", 
    category: "사용자 및 권한 관리 (RBAC)",
    icon: ShieldCheck,
    closable: true 
  },
  { 
    code: "ADM_GLOBAL_ACCESS", 
    title: "글로벌 포털 접근 권한", 
    href: "/admin/global-access", 
    category: "사용자 및 권한 관리 (RBAC)",
    icon: Globe,
    closable: true 
  },
  { 
    code: "ADM_SYS_CODES", 
    title: "시스템 정의 코드", 
    href: "/admin/system-codes", 
    category: "프로그램 및 환경설정",
    icon: BookOpen,
    closable: true 
  },
  { 
    code: "ADM_PROGRAMS", 
    title: "프로그램 등록", 
    href: "/admin/programs", 
    category: "프로그램 및 환경설정",
    icon: AppWindow,
    closable: true 
  },
  { 
    code: "ADM_MENUS", 
    title: "시스템 메뉴 관리", 
    href: "/admin/menus", 
    category: "프로그램 및 환경설정",
    icon: FolderTree,
    closable: true 
  },
  { 
    code: "ADM_POLICY", 
    title: "로그인 보안 정책", 
    href: "/admin/settings/login-policy", 
    category: "프로그램 및 환경설정",
    icon: ShieldAlert,
    closable: true 
  },
  { 
    code: "ADM_THEME", 
    title: "시스템 환경설정", 
    href: "/admin/settings/theme", 
    category: "프로그램 및 환경설정",
    icon: Sliders,
    closable: true 
  },
  { 
    code: "ERP_PORTAL", 
    title: "사용자 ERP 포털 바로가기", 
    href: "/user-dashboard", 
    category: "업무 시스템 연동",
    icon: ExternalLink,
    closable: true 
  },
];

type AdminTabSheetProps = {
  tabs: AdminTab[];
  activeHref: string;
  onSelectTab: (href: string) => void;
  onCloseTab: (id: string, href: string) => void;
  onCloseAllTabs: () => void;
  onCloseOtherTabs: (id: string) => void;
  onOpenScreen: (screen: { code: string; title: string; href: string; closable: boolean }) => void;
  user: AdminUser;
  onLogout?: () => void;
  favoriteScreens?: { code: string; title: string; href: string }[];
  onToggleFavorite?: (code: string, title?: string, href?: string) => void;
  onRefreshTab?: (href: string) => void;
  onOpenAiChat?: () => void;
};

export function AdminTabSheet({
  tabs,
  activeHref,
  onSelectTab,
  onCloseTab,
  onCloseAllTabs,
  onCloseOtherTabs,
  onOpenScreen,
  user,
  onLogout,
  favoriteScreens = [],
  onToggleFavorite,
  onRefreshTab,
  onOpenAiChat,
}: AdminTabSheetProps) {
  const [contextMenuTabId, setContextMenuTabId] = useState<string | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState("");
  const [isTabListOpen, setIsTabListOpen] = useState(false);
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
      const activeTab =
        tabs.find((t) => t.href === activeHref || (t.href === "/admin" && activeHref === "/admin")) ||
        tabs[0];
      const activeEl = activeTab ? tabRefs.current.get(activeTab.id) : null;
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
    [activeHref, tabs, updateScrollState]
  );

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      scrollActiveTabIntoView("smooth");
      updateScrollState();
    });
    return () => cancelAnimationFrame(raf);
  }, [activeHref, tabs.length, scrollActiveTabIntoView, updateScrollState]);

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

  const filteredScreens = ADMIN_AVAILABLE_SCREENS.filter(s =>
    !pickerSearch.trim() ||
    s.title.toLowerCase().includes(pickerSearch.toLowerCase()) ||
    s.category.toLowerCase().includes(pickerSearch.toLowerCase()) ||
    s.code.toLowerCase().includes(pickerSearch.toLowerCase())
  );

  return (
    <>
      {/* ======================================================== */}
      {/* 1. Top Admin Tab Sheet Bar (사용자 ERP와 동일한 탭 디자인)  */}
      {/* ======================================================== */}
      <div 
        className="w-full min-h-[34px] min-w-0 select-none text-xs flex items-center justify-between border-b z-20 transition-colors shadow-2xs shrink-0"
        style={{ 
          backgroundColor: "var(--erp-tab-bg, #242f3e)", 
          borderColor: "var(--erp-tab-border, #1a2330)" 
        }}
      >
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

        {/* Left: Scrollable Tabs */}
        <div
          ref={scrollContainerRef}
          onWheel={handleWheelScroll}
          className="flex items-end overflow-x-auto no-scrollbar pt-1.5 px-1.5 gap-1 flex-1 min-w-0"
        >
          {tabs.map((tab) => {
            const isActive = tab.href === activeHref || (tab.href === "/admin" && activeHref === "/admin");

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
                onClick={() => onSelectTab(tab.href)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenuTabId(tab.id);
                }}
                style={isActive ? {
                  backgroundColor: "var(--erp-tab-active-bg, #ffffff)",
                  color: "var(--erp-tab-active-text, #0f172a)",
                  borderColor: "var(--erp-tab-border, #cbd5e1)",
                } : {
                  backgroundColor: "var(--erp-tab-inactive-bg, #313f52)",
                  color: "var(--erp-tab-inactive-text, #cbd5e1)",
                }}
                className={`group relative flex items-center gap-2 h-7 px-3.5 rounded-t cursor-pointer border-t border-x transition-all shrink-0 ${
                  isActive
                    ? "font-bold border-b-transparent shadow-xs"
                    : "hover:brightness-110 border-transparent hover:text-white"
                }`}
                title={tab.title}
              >
                {/* Tab Title */}
                <span className="truncate max-w-[170px] text-xs">{tab.title}</span>

                {/* Star Favorite Toggle Button */}
                {onToggleFavorite && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(tab.code, tab.title, tab.href);
                    }}
                    className={`p-0.5 rounded-full transition-colors cursor-pointer ${
                      favoriteScreens.some(f => f.href === tab.href || f.code === tab.code)
                        ? "text-amber-500 hover:text-amber-600" 
                        : isActive 
                          ? "text-gray-300 hover:text-amber-400" 
                          : "text-gray-400 hover:text-amber-300"
                    }`}
                    title={
                      favoriteScreens.some(f => f.href === tab.href || f.code === tab.code)
                        ? "즐겨찾기 해제" 
                        : "즐겨찾기 추가"
                    }
                  >
                    <Star className={`size-3 ${
                      favoriteScreens.some(f => f.href === tab.href || f.code === tab.code) ? "fill-amber-500 text-amber-500" : ""
                    }`} />
                  </button>
                )}

                {/* Close Button */}
                {tab.closable && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id, tab.href);
                    }}
                    className={`size-3.5 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      isActive
                        ? "text-gray-400 hover:text-red-600 hover:bg-gray-100"
                        : "text-gray-400 hover:text-white hover:bg-white/20"
                    }`}
                    title="탭 닫기"
                  >
                    <X className="size-2.5 stroke-[2.5]" />
                  </button>
                )}

                {/* Tab Context Menu on Right Click */}
                {contextMenuTabId === tab.id && (
                  <div 
                    onClick={(e) => e.stopPropagation()}
                    className="absolute left-0 top-7 w-36 bg-white text-gray-800 rounded-md shadow-xl border border-gray-200 py-1 text-xs z-50 animate-in fade-in zoom-in-95 font-normal"
                  >
                    <button
                      onClick={() => {
                        if (onRefreshTab) onRefreshTab(tab.href);
                        setContextMenuTabId(null);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-gray-100 flex items-center justify-between cursor-pointer text-gray-700"
                    >
                      <span>화면 새로고침</span>
                    </button>
                    <button
                      onClick={() => {
                        onCloseOtherTabs(tab.id);
                        setContextMenuTabId(null);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-gray-100 flex items-center justify-between cursor-pointer text-gray-700"
                    >
                      <span>다른 탭 닫기</span>
                    </button>
                    {tab.closable && (
                      <button
                        onClick={() => {
                          onCloseTab(tab.id, tab.href);
                          setContextMenuTabId(null);
                        }}
                        className="w-full text-left px-3 py-1.5 hover:bg-gray-100 text-red-600 flex items-center justify-between cursor-pointer border-t border-gray-100"
                      >
                        <span>현재 탭 닫기</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Plus Button to add tab (Screen Picker) */}
          <button
            onClick={() => setIsPickerOpen(true)}
            className="h-6 w-6 flex items-center justify-center rounded text-gray-300 hover:text-white hover:bg-white/10 transition-colors my-auto ml-1 cursor-pointer shrink-0"
            title="새 탭 열기 (관리 화면 선택)"
          >
            <Plus className="size-3.5 stroke-[2.2]" />
          </button>
        </div>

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

        {/* Right Utility: AI Chat, Open Tabs List, User Info & Tab Actions */}
        <div className="flex items-center gap-2.5 px-3 py-1 text-gray-200 shrink-0 border-l border-white/10">
          {onOpenAiChat && (
            <button
              type="button"
              onClick={onOpenAiChat}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border border-violet-300/50 bg-gradient-to-r from-violet-500/85 to-indigo-500/85 hover:from-violet-500 hover:to-indigo-500 text-white shadow-xs transition-colors cursor-pointer shrink-0"
              title="DUKSAN AI 챗봇 열기 (Ctrl+Shift+A)"
            >
              <Sparkles className="size-3 text-amber-200 shrink-0" />
              <span className="hidden lg:inline">AI 챗봇</span>
            </button>
          )}

          {/* Open Tabs Switcher */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setContextMenuTabId(null);
                setIsTabListOpen((prev) => !prev);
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
                    ? "bg-slate-200 text-slate-900"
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
                      <Layers className="size-3.5 text-teal-600" />
                      열려 있는 관리 화면 ({tabs.length}개)
                    </span>
                  </div>
                  <div className="max-h-80 overflow-y-auto py-1 divide-y divide-gray-50">
                    {tabs.map((tab, idx) => {
                      const isActive =
                        tab.href === activeHref ||
                        (tab.href === "/admin" && activeHref === "/admin");
                      return (
                        <div
                          key={tab.id}
                          onClick={() => {
                            onSelectTab(tab.href);
                            setIsTabListOpen(false);
                          }}
                          className={`flex items-center justify-between gap-2 px-3 py-2 cursor-pointer transition-colors ${
                            isActive
                              ? "bg-teal-50/90 text-teal-900 font-bold"
                              : "hover:bg-gray-50 text-gray-700"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {isActive ? (
                              <Check className="size-3.5 text-teal-600 shrink-0 stroke-[2.5]" />
                            ) : (
                              <span className="w-3.5 text-center text-[10px] font-mono text-gray-400 shrink-0">
                                {idx + 1}
                              </span>
                            )}
                            <span className="truncate text-xs">{tab.title}</span>
                          </div>
                          {tab.closable && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onCloseTab(tab.id, tab.href);
                              }}
                              className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              title="이 탭 닫기"
                            >
                              <X className="size-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
          {/* User Info Avatar & Name */}
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-200">
            <div 
              className="size-5 rounded-full text-white flex items-center justify-center text-[10px] font-bold shadow-xs bg-[var(--brand,#0d9488)]"
            >
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <span className="hidden md:inline font-semibold">{user.name}</span>
            <span className="hidden lg:inline text-[10px] text-gray-400">({user.role})</span>
          </div>

          {/* Tab Dropdown Actions */}
          <div className="relative">
            <button
              onClick={() => setContextMenuTabId(prev => prev ? null : "MENU")}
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
                {contextMenuTabId === "MENU" && (
                  <div className="absolute right-0 top-7 w-36 bg-white text-gray-800 rounded-md shadow-xl border border-gray-200 py-1 text-xs z-50 animate-in fade-in zoom-in-95">
                    <button
                      onClick={() => {
                        const currentTab = tabs.find(t => t.href === activeHref) || tabs[0];
                        if (currentTab && onRefreshTab) onRefreshTab(currentTab.href);
                        setContextMenuTabId(null);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-gray-100 flex items-center justify-between cursor-pointer"
                    >
                      <span>화면 새로고침</span>
                    </button>
                    <button
                      onClick={() => {
                        const currentTab = tabs.find(t => t.href === activeHref);
                        if (currentTab) onCloseOtherTabs(currentTab.id);
                        setContextMenuTabId(null);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-gray-100 flex items-center justify-between cursor-pointer"
                    >
                      <span>다른 탭 닫기</span>
                    </button>
                    <button
                      onClick={() => {
                        onCloseAllTabs();
                        setContextMenuTabId(null);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-gray-100 text-red-600 flex items-center justify-between cursor-pointer border-t border-gray-100"
                    >
                      <span>모든 탭 닫기</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. Admin Screen Picker Modal (+ 버튼 클릭 시 화면 선택)     */}
      {/* ======================================================== */}
      {isPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 select-none">
          <div className="relative w-full max-w-lg bg-white rounded-lg shadow-2xl border border-gray-300 overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[85vh]">
            {/* Modal Header */}
            <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded bg-[var(--brand,#0d9488)]/10 text-[var(--brand,#0d9488)]">
                  <LayoutDashboard className="size-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">관리 화면 새 탭 열기</h3>
                  <p className="text-[11px] text-gray-500">열고자 하는 관리 콘솔 화면을 선택하세요.</p>
                </div>
              </div>
              <button
                onClick={() => setIsPickerOpen(false)}
                className="p-1 rounded text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Search Input */}
            <div className="p-3 border-b border-gray-100 bg-white">
              <div className="relative">
                <Search className="size-3.5 absolute left-3 top-2.5 text-gray-400" />
                <input
                  type="text"
                  placeholder="화면명, 카테고리 검색..."
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  autoFocus
                  className="w-full h-8 pl-8 pr-3 text-xs bg-gray-50 border border-gray-200 rounded-md focus:outline-none focus:border-[var(--brand,#0d9488)]"
                />
              </div>
            </div>

            {/* Screen List */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredScreens.length === 0 ? (
                <div className="py-12 text-center text-xs text-gray-400">
                  일치하는 관리 화면이 없습니다.
                </div>
              ) : (
                filteredScreens.map((screen) => {
                  const isOpen = tabs.some(t => t.href === screen.href);
                  const Icon = screen.icon;

                  return (
                    <button
                      key={screen.code}
                      onClick={() => {
                        onOpenScreen(screen);
                        setIsPickerOpen(false);
                      }}
                      className="w-full flex items-center justify-between p-2.5 rounded-lg hover:bg-gray-100 text-left transition-colors group cursor-pointer"
                    >
                      <div className="flex items-center gap-3 truncate">
                        <div className="size-8 rounded-lg bg-gray-100 group-hover:bg-[var(--brand,#0d9488)]/10 text-gray-600 group-hover:text-[var(--brand,#0d9488)] flex items-center justify-center shrink-0 transition-colors">
                          <Icon className="size-4" />
                        </div>
                        <div className="truncate">
                          <div className="text-xs font-semibold text-gray-800 group-hover:text-[var(--brand,#0d9488)]">
                            {screen.title}
                          </div>
                          <div className="text-[10px] text-gray-400 font-mono mt-0.5">
                            [{screen.category}] {screen.href}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        {onToggleFavorite && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFavorite(screen.code, screen.title, screen.href);
                            }}
                            className={`p-1 rounded hover:bg-gray-200 transition-colors cursor-pointer ${
                              favoriteScreens.some(f => f.href === screen.href || f.code === screen.code)
                                ? "text-amber-500" 
                                : "text-gray-300 hover:text-amber-500"
                            }`}
                            title={
                              favoriteScreens.some(f => f.href === screen.href || f.code === screen.code)
                                ? "즐겨찾기 해제" 
                                : "즐겨찾기 추가"
                            }
                          >
                            <Star className={`size-3.5 ${
                              favoriteScreens.some(f => f.href === screen.href || f.code === screen.code)
                                ? "fill-amber-500" 
                                : ""
                            }`} />
                          </button>
                        )}
                        {isOpen && (
                          <span className="text-[10px] text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded font-bold border border-emerald-200">
                            열려있음
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
