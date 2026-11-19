"use client";

import React, { useState, useMemo } from "react";
import {
  Menu as MenuIcon,
  Home,
  Star,
  History,
  Settings,
  Layers,
  X,
  Search,
  Folder,
  FolderOpen,
  FileText,
  ChevronRight,
  ChevronDown,
  Monitor,
  Smartphone,
  LogOut,
  Database,
  ArrowLeft,
  Check,
} from "lucide-react";
import type {
  ErpTab,
  TreeNode,
  AccessibleMenu,
  RecentScreenItem,
  FavoriteScreenItem,
} from "./types";

export type MobileSheetType = "MENU" | "FAVORITES" | "RECENT" | "TABS" | null;

type MobileErpTopBarProps = {
  activeTab: ErpTab | undefined;
  tabsCount: number;
  databaseName: string;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onGoHome: () => void;
  onOpenSheet: (sheet: MobileSheetType) => void;
  onSwitchToDesktopMode: () => void;
};

export function MobileErpTopBar({
  activeTab,
  tabsCount,
  databaseName,
  isFavorite,
  onToggleFavorite,
  onGoHome,
  onOpenSheet,
  onSwitchToDesktopMode,
}: MobileErpTopBarProps) {
  const isHome = !activeTab || activeTab.code === "HOME";

  return (
    <header
      className="h-12 px-3 flex items-center justify-between gap-2 border-b shrink-0 z-30 select-none text-white shadow-xs"
      style={{
        backgroundColor: "var(--erp-tab-bg, #242f3e)",
        borderColor: "var(--erp-tab-border, #1a2330)",
      }}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {isHome ? (
          <button
            type="button"
            onClick={() => onOpenSheet("MENU")}
            className="size-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
            title="모바일 메뉴 열기"
          >
            <MenuIcon className="size-4.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onGoHome}
            className="size-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
            title="홈으로"
          >
            <ArrowLeft className="size-4.5" />
          </button>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm font-extrabold truncate">
              {activeTab?.title || "DuksanBI 모바일"}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-slate-300">
            <Database className="size-2.5 text-emerald-400 shrink-0" />
            <span className="truncate">{databaseName}</span>
            <span className="px-1 rounded bg-emerald-500/20 text-emerald-300 font-bold">
              Mobile
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {!isHome && (
          <button
            type="button"
            onClick={onToggleFavorite}
            className="size-8 rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer"
            title={isFavorite ? "즐겨찾기 해제" : "즐겨찾기 추가"}
          >
            <Star
              className={`size-4 ${
                isFavorite ? "fill-amber-400 text-amber-400" : "text-slate-300"
              }`}
            />
          </button>
        )}

        <button
          type="button"
          onClick={() => onOpenSheet("TABS")}
          className="h-7 px-2 rounded-lg bg-white/10 hover:bg-white/20 flex items-center gap-1 text-[11px] font-bold cursor-pointer"
          title="열려 있는 화면 전환"
        >
          <Layers className="size-3.5 text-amber-300" />
          <span>{tabsCount}</span>
        </button>

        <button
          type="button"
          onClick={onSwitchToDesktopMode}
          className="h-7 px-2 rounded-lg bg-white/10 hover:bg-white/20 flex items-center gap-1 text-[10px] font-semibold text-slate-200 cursor-pointer"
          title="데스크톱(PC) 다중 탭 모드로 전환"
        >
          <Monitor className="size-3.5" />
          <span className="hidden sm:inline">PC모드</span>
        </button>
      </div>
    </header>
  );
}

type MobileErpBottomNavProps = {
  activeCode: string;
  activeSheet: MobileSheetType;
  favoritesCount: number;
  onGoHome: () => void;
  onToggleSheet: (sheet: Exclude<MobileSheetType, null>) => void;
  onOpenSettings: () => void;
};

export function MobileErpBottomNav({
  activeCode,
  activeSheet,
  favoritesCount,
  onGoHome,
  onToggleSheet,
  onOpenSettings,
}: MobileErpBottomNavProps) {
  const isHome = activeCode === "HOME" && !activeSheet;

  return (
    <nav className="h-14 bg-white border-t border-slate-200 grid grid-cols-5 items-center shrink-0 z-30 select-none shadow-[0_-2px_10px_rgba(0,0,0,0.04)]">
      <button
        type="button"
        onClick={onGoHome}
        className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
          isHome ? "text-[var(--erp-accent,#7c4dff)] font-extrabold" : "text-slate-500"
        }`}
      >
        <Home className="size-4.5" />
        <span className="text-[10px]">홈</span>
      </button>

      <button
        type="button"
        onClick={() => onToggleSheet("MENU")}
        className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
          activeSheet === "MENU"
            ? "text-[var(--erp-accent,#7c4dff)] font-extrabold"
            : "text-slate-500"
        }`}
      >
        <MenuIcon className="size-4.5" />
        <span className="text-[10px]">모바일메뉴</span>
      </button>

      <button
        type="button"
        onClick={() => onToggleSheet("FAVORITES")}
        className={`relative h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
          activeSheet === "FAVORITES"
            ? "text-amber-600 font-extrabold"
            : "text-slate-500"
        }`}
      >
        <div className="relative">
          <Star className="size-4.5" />
          {favoritesCount > 0 && (
            <span className="absolute -top-1 -right-2 min-w-3.5 h-3.5 px-0.5 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center">
              {favoritesCount}
            </span>
          )}
        </div>
        <span className="text-[10px]">즐겨찾기</span>
      </button>

      <button
        type="button"
        onClick={() => onToggleSheet("RECENT")}
        className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
          activeSheet === "RECENT"
            ? "text-orange-600 font-extrabold"
            : "text-slate-500"
        }`}
      >
        <History className="size-4.5" />
        <span className="text-[10px]">최근화면</span>
      </button>

      <button
        type="button"
        onClick={onOpenSettings}
        className="h-full flex flex-col items-center justify-center gap-0.5 text-slate-500 hover:text-slate-800 cursor-pointer"
      >
        <Settings className="size-4.5" />
        <span className="text-[10px]">설정</span>
      </button>
    </nav>
  );
}

type MobileErpSheetDrawerProps = {
  sheet: MobileSheetType;
  onClose: () => void;
  mobileMenuTree: TreeNode[];
  allMenuTree: TreeNode[];
  menus: AccessibleMenu[];
  tabs: ErpTab[];
  activeTabId: string;
  favorites: FavoriteScreenItem[];
  recentScreens: RecentScreenItem[];
  userName: string;
  onOpenScreen: (code: string, title: string, path?: string | null) => void;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onLogout?: () => void;
};

export function MobileErpSheetDrawer({
  sheet,
  onClose,
  mobileMenuTree,
  allMenuTree,
  tabs,
  activeTabId,
  favorites,
  recentScreens,
  userName,
  onOpenScreen,
  onSelectTab,
  onCloseTab,
  onLogout,
}: MobileErpSheetDrawerProps) {
  const [search, setSearch] = useState("");
  const [showAllDesktopMenus, setShowAllDesktopMenus] = useState(false);
  const [closedIds, setClosedIds] = useState<Record<string, boolean>>({});

  const activeTree = showAllDesktopMenus ? allMenuTree : mobileMenuTree;

  const filteredTree = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeTree;

    const filterNode = (node: TreeNode): TreeNode | null => {
      if (!node.children || node.children.length === 0) {
        return node.name.toLowerCase().includes(q) || node.code.toLowerCase().includes(q)
          ? node
          : null;
      }
      const matchedChildren = node.children
        .map(filterNode)
        .filter((c): c is TreeNode => c !== null);
      if (matchedChildren.length > 0 || node.name.toLowerCase().includes(q)) {
        return { ...node, children: matchedChildren };
      }
      return null;
    };

    return activeTree.map(filterNode).filter((n): n is TreeNode => n !== null);
  }, [activeTree, search]);

  if (!sheet) return null;

  const toggleNode = (id: string) => {
    setClosedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderTreeNode = (node: TreeNode, depth = 0): React.ReactNode => {
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const isOpen = !closedIds[node.id];

    if (hasChildren || node.type === "FUNCTION" || node.type === "PROCESS") {
      return (
        <div key={node.id} className={depth === 0 ? "rounded-xl border border-slate-200 bg-white overflow-hidden" : ""}>
          <button
            type="button"
            onClick={() => toggleNode(node.id)}
            className={`w-full flex items-center justify-between gap-2 text-left cursor-pointer ${
              depth === 0
                ? "px-3.5 py-2.5 bg-slate-50 font-extrabold text-xs text-slate-900"
                : "px-3 py-2 font-bold text-xs text-slate-700 hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {isOpen ? (
                <FolderOpen className="size-4 text-[var(--erp-accent,#7c4dff)] shrink-0" />
              ) : (
                <Folder className="size-4 text-slate-400 shrink-0" />
              )}
              <span className="truncate">{node.name}</span>
              {depth === 0 && node.appType && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                    node.appType === "Mobile"
                      ? "bg-rose-100 text-rose-700"
                      : node.appType === "Common"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {node.appType === "Mobile"
                    ? "모바일"
                    : node.appType === "Common"
                      ? "공통"
                      : "PC"}
                </span>
              )}
            </div>
            {isOpen ? (
              <ChevronDown className="size-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronRight className="size-4 text-slate-400 shrink-0" />
            )}
          </button>

          {isOpen && node.children && (
            <div className={depth === 0 ? "p-1.5 space-y-1" : "pl-3 border-l border-slate-100 ml-3 space-y-0.5"}>
              {node.children.map((child) => renderTreeNode(child, depth + 1))}
            </div>
          )}
        </div>
      );
    }

    return (
      <button
        key={node.id}
        type="button"
        onClick={() => {
          onOpenScreen(node.code, node.name, node.path);
          onClose();
        }}
        className="w-full px-3 py-2.5 rounded-lg hover:bg-purple-50 active:bg-purple-100 flex items-center justify-between gap-2 text-left transition cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="size-4 text-emerald-600 shrink-0" />
          <span className="text-xs font-semibold text-slate-800 truncate">{node.name}</span>
        </div>
        <ChevronRight className="size-4 text-slate-300 shrink-0" />
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex flex-col justify-end animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-h-[86dvh] bg-slate-50 rounded-t-2xl shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 duration-200"
      >
        {/* 시트 헤더 */}
        <div
          className="px-4 py-3 text-white flex items-center justify-between shrink-0"
          style={{ backgroundColor: "var(--erp-accent, #7c4dff)" }}
        >
          <div className="flex items-center gap-2">
            <Smartphone className="size-4" />
            <span className="text-sm font-extrabold">
              {sheet === "MENU" && "모바일 시스템 메뉴"}
              {sheet === "FAVORITES" && `즐겨찾기 (${favorites.length})`}
              {sheet === "RECENT" && "최근 열어본 화면"}
              {sheet === "TABS" && `열려 있는 화면 (${tabs.length})`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-white/80 font-medium">{userName}</span>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* [1] 모바일 메뉴 트리 */}
        {sheet === "MENU" && (
          <>
            <div className="p-3 bg-white border-b border-slate-200 space-y-2 shrink-0">
              <div className="relative">
                <Search className="size-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="모바일 메뉴명 검색..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-purple-500"
                />
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">
                  {showAllDesktopMenus
                    ? "전체 메뉴(PC 포함) 표시 중"
                    : "AppType: Mobile / Common 메뉴만 표시"}
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllDesktopMenus((p) => !p)}
                  className="font-bold text-purple-600 hover:underline cursor-pointer"
                >
                  {showAllDesktopMenus ? "모바일 메뉴만 보기" : "PC 전체 메뉴 보기"}
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {filteredTree.length === 0 ? (
                <div className="py-12 px-4 text-center bg-white rounded-xl border border-slate-200 space-y-2">
                  <p className="text-xs font-bold text-slate-700">
                    표시할 모바일 메뉴가 없습니다.
                  </p>
                  <p className="text-[11px] text-slate-500">
                    관리자 콘솔 [시스템 메뉴 관리 &gt; 메뉴기능등록]에서 AppType을{" "}
                    <strong>Mobile</strong> 또는 <strong>Common</strong>으로 지정해 주세요.
                  </p>
                </div>
              ) : (
                filteredTree.map((node) => renderTreeNode(node, 0))
              )}
            </div>

            {onLogout && (
              <div className="p-3 bg-white border-t border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full h-9 rounded-xl border border-rose-200 bg-rose-50 text-rose-600 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="size-3.5" />
                  <span>로그아웃</span>
                </button>
              </div>
            )}
          </>
        )}

        {/* [2] 즐겨찾기 */}
        {sheet === "FAVORITES" && (
          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {favorites.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-200">
                즐겨찾기에 등록된 화면이 없습니다.
              </div>
            ) : (
              favorites.map((fav) => (
                <button
                  key={fav.code}
                  type="button"
                  onClick={() => {
                    onOpenScreen(fav.code, fav.title, fav.path);
                    onClose();
                  }}
                  className="w-full px-3.5 py-3 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Star className="size-4 fill-amber-400 text-amber-400 shrink-0" />
                    <span className="text-xs font-bold text-slate-800 truncate">
                      {fav.title}
                    </span>
                  </div>
                  <ChevronRight className="size-4 text-slate-400 shrink-0" />
                </button>
              ))
            )}
          </div>
        )}

        {/* [3] 최근 화면 */}
        {sheet === "RECENT" && (
          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {recentScreens.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-200">
                최근 열어본 화면이 없습니다.
              </div>
            ) : (
              recentScreens.map((rec, idx) => (
                <button
                  key={`${rec.code}-${idx}`}
                  type="button"
                  onClick={() => {
                    onOpenScreen(rec.code, rec.title, rec.path);
                    onClose();
                  }}
                  className="w-full px-3.5 py-3 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <History className="size-4 text-orange-500 shrink-0" />
                    <span className="text-xs font-semibold text-slate-800 truncate">
                      {rec.title}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {rec.visitedAt}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {/* [4] 열려 있는 화면 탭 스위처 */}
        {sheet === "TABS" && (
          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {tabs.map((tab) => {
              const isActive = tab.id === activeTabId;
              return (
                <div
                  key={tab.id}
                  onClick={() => {
                    onSelectTab(tab.id);
                    onClose();
                  }}
                  className={`px-3.5 py-3 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
                    isActive
                      ? "bg-purple-50 border-purple-300 text-purple-950 font-extrabold"
                      : "bg-white border-slate-200 text-slate-800 font-semibold"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {isActive && <Check className="size-4 text-purple-600 shrink-0" />}
                    <span className="text-xs truncate">{tab.title}</span>
                  </div>
                  {tab.closable && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCloseTab(tab.id);
                      }}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

