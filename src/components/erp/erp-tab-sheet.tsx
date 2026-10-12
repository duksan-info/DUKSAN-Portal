"use client";

import { useState } from "react";
import { X, Plus, Database, User, MoreHorizontal, ChevronDown, Check, LayoutGrid, Star } from "lucide-react";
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
  userName?: string;
  favoriteScreenCodes?: Set<string>;
  onToggleFavorite?: (code: string, title?: string) => void;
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
  userName = "사용자",
  favoriteScreenCodes,
  onToggleFavorite
}: ErpTabSheetProps) {
  const [contextMenuTabId, setContextMenuTabId] = useState<string | null>(null);

  return (
    <div 
      className="w-full select-none text-xs flex items-center justify-between border-b z-20 transition-colors"
      style={{ 
        backgroundColor: "var(--erp-tab-bg, #534685)", 
        borderColor: "var(--erp-tab-border, #43376e)" 
      }}
    >
      {/* Left: Scrollable Tabs */}
      <div className="flex items-end overflow-x-auto no-scrollbar pt-1.5 px-1 gap-1">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          const isFavorite = favoriteScreenCodes ? favoriteScreenCodes.has(tab.code) : false;

          return (
            <div
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setContextMenuTabId(tab.id);
              }}
              style={isActive ? {
                backgroundColor: "var(--erp-tab-active-bg, #ffffff)",
                color: "var(--erp-tab-active-text, #382f63)",
                borderColor: "var(--erp-tab-border, #cbd5e1)",
              } : {
                backgroundColor: "var(--erp-tab-inactive-bg, #43376e)",
                color: "var(--erp-tab-inactive-text, #d1c9e8)",
              }}
              className={`group relative flex items-center gap-1.5 h-7 px-3 rounded-t cursor-pointer border-t border-x transition-all ${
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
                  title={isFavorite ? `'${tab.title}' 즐겨찾기 해제` : `'${tab.title}' 즐겨찾기 추가`}
                >
                  <Star className={`size-3 ${isFavorite ? "fill-amber-500" : ""}`} />
                </button>
              )}

              {/* Close Button */}
              {tab.closable && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  className={`size-4 rounded-full flex items-center justify-center transition-colors ${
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
          onClick={onAddNewTab}
          className="h-6 w-6 flex items-center justify-center rounded text-gray-300 hover:text-white hover:bg-white/10 transition-colors my-auto ml-1 cursor-pointer"
          title="새 탭 열기 (화면 선택)"
        >
          <Plus className="size-3.5" />
        </button>
      </div>

      {/* Right Utility: DB Indicator, User Info & Tab Actions */}
      <div className="flex items-center gap-3 px-3 py-1 text-gray-200">
        {/* Database Badge */}
        <div className="hidden sm:flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/25 text-[11px] font-semibold text-gray-200 border border-white/10">
          <Database className="size-3" style={{ color: "var(--erp-accent, #a855f7)" }} />
          <span>{databaseName || (database === "db2" ? "보조 DB" : "기본 DB")}</span>
        </div>

        {/* User Info */}
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-200">
          <div 
            className="size-5 rounded-full text-white flex items-center justify-center text-[10px] font-bold shadow-xs"
            style={{ backgroundColor: "var(--erp-accent, #7c4dff)" }}
          >
            {userName.slice(0, 1)}
          </div>
          <span className="hidden md:inline">{userName}</span>
        </div>

        {/* Tab Dropdown Actions */}
        <div className="relative">
          <button
            onClick={() => setContextMenuTabId(prev => prev ? null : activeTabId)}
            className="p-1 rounded text-gray-300 hover:text-white hover:bg-white/10"
            title="탭 관리"
          >
            <MoreHorizontal className="size-4" />
          </button>

          {contextMenuTabId && (
            <div className="absolute right-0 top-7 w-40 bg-white text-gray-800 rounded-md shadow-xl border border-gray-200 py-1 text-xs z-50 animate-in fade-in zoom-in-95">
              {onToggleFavorite && contextMenuTabId && (
                (() => {
                  const targetTab = tabs.find(t => t.id === contextMenuTabId);
                  if (!targetTab || targetTab.code === "HOME") return null;
                  const isFav = favoriteScreenCodes?.has(targetTab.code);
                  return (
                    <button
                      onClick={() => {
                        onToggleFavorite(targetTab.code, targetTab.title);
                        setContextMenuTabId(null);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-amber-50 flex items-center gap-2 font-medium text-gray-700 border-b border-gray-100"
                    >
                      <Star className={`size-3.5 ${isFav ? "fill-amber-500 text-amber-500" : "text-gray-400"}`} />
                      <span>{isFav ? "즐겨찾기 해제" : "즐겨찾기 추가"}</span>
                    </button>
                  );
                })()
              )}
              <button
                onClick={() => {
                  onCloseOtherTabs(contextMenuTabId);
                  setContextMenuTabId(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-gray-100 flex items-center justify-between"
              >
                <span>다른 탭 닫기</span>
              </button>
              <button
                onClick={() => {
                  onCloseAllTabs();
                  setContextMenuTabId(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-gray-100 text-red-600 flex items-center justify-between"
              >
                <span>모든 탭 닫기</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
