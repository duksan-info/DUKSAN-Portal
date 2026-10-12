"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { 
  FileText, 
  History, 
  Star, 
  Settings, 
  LayoutGrid, 
  BookmarkPlus, 
  LogOut, 
  ChevronRight, 
  ChevronDown, 
  Search, 
  X,
  Folder,
  FolderOpen,
  FolderPlus,
  Pin,
  Lock,
  Plus,
  Edit2,
  Trash2,
  Check,
  CheckCircle2,
  FolderInput,
  GripVertical
} from "lucide-react";
import { AccessibleMenu, RecentScreenItem, FavoriteScreenItem, FavoriteFolder } from "./types";

type TreeNode = {
  id: string;
  code: string;
  name: string;
  path?: string | null;
  children?: TreeNode[];
};

type ErpSidebarProps = {
  activeScreenCode: string;
  activeScreenTitle?: string;
  onOpenScreen: (code: string, title: string, path?: string | null) => void;
  recentScreens: RecentScreenItem[];
  favoriteScreens: FavoriteScreenItem[];
  favoriteFolders?: FavoriteFolder[];
  onCreateFolder?: (name: string) => void;
  onRenameFolder?: (folderId: string, newName: string) => void;
  onDeleteFolder?: (folderId: string) => void;
  onToggleFolderOpen?: (folderId: string) => void;
  onMoveFavoriteItem?: (code: string, targetFolderId: string | null) => void;
  onAddMenuToFolder?: (code: string, folderId: string | null, customTitle?: string) => void;
  onReorderFolders?: (newFolders: FavoriteFolder[]) => void;
  onReorderFavorites?: (newFavorites: FavoriteScreenItem[]) => void;
  onToggleFavorite: (code: string, title?: string, targetFolderId?: string | null) => void;
  onRemoveRecentScreen?: (code: string) => void;
  onClearRecentScreens?: () => void;
  onClearFavoriteScreens?: () => void;
  onLogout?: () => void;
  menus?: AccessibleMenu[];
  onOpenSettings?: () => void;
  collapseTrigger?: number;
};

const CATEGORY_NAMES: Record<string, string> = {
  SIDE_SETTLEMENT: "결산관리",
  SIDE_BUDGET: "예산관리",
  SIDE_COST: "원가관리",
  SIDE_RESPONSIBILITY: "책임회계",
  SIDE_FUNDS: "자금관리",
  SIDE_SYSTEM: "시스템관리",
  SIDE_COMMON: "공통관리",
  TOP_PERFORMANCE: "경영성과",
  TOP_FUNDS: "자금현황",
  TOP_MANPOWER: "인력현황",
  TOP_RATIO: "경영비율",
  TOP_HR: "인적정보",
  TOP_MEETINGS: "지시 및 회의자료",
};

export function ErpSidebar({
  activeScreenCode,
  activeScreenTitle = "",
  onOpenScreen,
  recentScreens = [],
  favoriteScreens = [],
  favoriteFolders = [],
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onToggleFolderOpen,
  onMoveFavoriteItem,
  onAddMenuToFolder,
  onReorderFolders,
  onReorderFavorites,
  onToggleFavorite,
  onRemoveRecentScreen,
  onClearRecentScreens,
  onClearFavoriteScreens,
  onLogout,
  menus = [],
  onOpenSettings,
  collapseTrigger
}: ErpSidebarProps) {
  const sidebarContainerRef = useRef<HTMLDivElement>(null);

  // 네비게이션 고정(Pin) 상태
  const [isPinned, setIsPinned] = useState<boolean>(false);

  // 네비게이션 너비 조절 상태 (기본 340px, 최소 280px, 최대 650px)
  const [drawerWidth, setDrawerWidth] = useState<number>(340);
  const [isResizing, setIsResizing] = useState(false);

  // 로컬 스토리지 Fallback 상태 (props가 지연될 경우 대비)
  const [localRecent, setLocalRecent] = useState<RecentScreenItem[]>([]);
  const [localFavorites, setLocalFavorites] = useState<FavoriteScreenItem[]>([]);
  const [localFolders, setLocalFolders] = useState<FavoriteFolder[]>([]);

  // 즐겨찾기 폴더 UI 상태
  const [isCreatingFolder, setIsCreatingFolder] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>("");
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState<string>("");
  const [activeMenuPickerFolderId, setActiveMenuPickerFolderId] = useState<string | null>(null);
  const [menuPickerSearch, setMenuPickerSearch] = useState<string>("");
  const [quickAddFolderId, setQuickAddFolderId] = useState<string>("");

  // 로컬 스토리지에서 고정 여부 및 너비, 최근화면/즐겨찾기 불러오기
  useEffect(() => {
    try {
      const savedPinned = localStorage.getItem("erp_nav_pinned");
      if (savedPinned === "true") {
        setIsPinned(true);
        setActiveDrawer("MENU"); // 고정 상태면 기본으로 메뉴 오픈
      }
      const savedWidth = localStorage.getItem("erp_nav_width");
      if (savedWidth) {
        const num = parseInt(savedWidth, 10);
        if (!isNaN(num) && num >= 280 && num <= 650) {
          setDrawerWidth(num);
        } else if (!isNaN(num) && num < 280) {
          setDrawerWidth(340);
        }
      }
      const savedRecent = localStorage.getItem("erp_recent_screens");
      if (savedRecent) {
        setLocalRecent(JSON.parse(savedRecent));
      }
      const savedFavorites = localStorage.getItem("erp_favorite_screens");
      if (savedFavorites) {
        setLocalFavorites(JSON.parse(savedFavorites));
      }
      const savedFolders = localStorage.getItem("erp_favorite_folders");
      if (savedFolders) {
        setLocalFolders(JSON.parse(savedFolders));
      }
    } catch {}
  }, []);

  const displayRecent = recentScreens && recentScreens.length > 0 ? recentScreens : localRecent;
  const displayFavorites = favoriteScreens && favoriteScreens.length > 0 ? favoriteScreens : localFavorites;
  const displayFolders = favoriteFolders && favoriteFolders.length > 0 ? favoriteFolders : localFolders;

  // 폴더별 즐겨찾기 항목 매핑 및 미분류 항목 분류
  const { folderItemsMap, unfiledItems } = useMemo(() => {
    const map: Record<string, FavoriteScreenItem[]> = {};
    const unfiled: FavoriteScreenItem[] = [];

    displayFolders.forEach(f => {
      map[f.id] = [];
    });

    displayFavorites.forEach(item => {
      if (item.folderId && map[item.folderId]) {
        map[item.folderId].push(item);
      } else {
        unfiled.push(item);
      }
    });

    return { folderItemsMap: map, unfiledItems: unfiled };
  }, [displayFolders, displayFavorites]);

  // 프로그램 메뉴 선택 모달에서 사용할 수 있는 메뉴 목록
  const selectableMenus = useMemo(() => {
    const list: { code: string; title: string; category?: string; path?: string | null }[] = [];
    const seenCodes = new Set<string>();

    if (menus && menus.length > 0) {
      menus.forEach(m => {
        if (!seenCodes.has(m.code)) {
          seenCodes.add(m.code);
          list.push({
            code: m.code,
            title: m.name,
            category: CATEGORY_NAMES[m.parentId || ""] || (m.type.includes("TOP") ? "경영정보" : "일반업무"),
            path: m.path
          });
        }
      });
    }

    const knownScreens = [
      { code: "SIDE_SUB_INCOME_STATEMENT", title: "손익계산서 조회", category: "결산관리", path: "/user-dashboard/settlement/income-statement" },
      { code: "SIDE_SUB_INCOME_STATEMENT_INPUT", title: "손익계산서 입력", category: "결산관리", path: "/user-dashboard/settlement/income-statement-input" },
      { code: "SIDE_SUB_BALANCE_SHEET", title: "재무상태표 조회", category: "결산관리", path: "/user-dashboard/settlement/balance-sheet" },
      { code: "SIDE_SUB_FINANCIAL_POSITION_INPUT", title: "재무상태표 입력", category: "결산관리", path: "/user-dashboard/settlement/financial-position-input" },
      { code: "P_NOTICE_01", title: "공지사항_duksan", category: "공통관리", path: "/user-dashboard/notice" },
      { code: "PRG_SYS_001", title: "프로그램 관리", category: "시스템관리", path: "/user-dashboard/system/programs" },
    ];

    knownScreens.forEach(ks => {
      if (!seenCodes.has(ks.code)) {
        seenCodes.add(ks.code);
        list.push(ks);
      }
    });

    return list;
  }, [menus]);

  // 현재 활성화된 화면이 즐겨찾기에 등록되어 있는지 여부
  const isCurrentFav = Boolean(activeScreenCode && displayFavorites.some(f => f.code === activeScreenCode));

  // Drawer 상태: null | "MENU" | "RECENT" | "FAVORITES"
  const [activeDrawer, setActiveDrawer] = useState<"MENU" | "RECENT" | "FAVORITES" | null>(null);
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});
  const [menuSearch, setMenuSearch] = useState("");

  // --- 드래그 앤 드롭 상태 관리 (폴더 및 프로그램 메뉴 순서 변경) ---
  const [dragType, setDragType] = useState<"FOLDER" | "ITEM" | null>(null);
  const [draggedFolderIdx, setDraggedFolderIdx] = useState<number | null>(null);
  const [dragOverFolderIdx, setDragOverFolderIdx] = useState<number | null>(null);
  const [draggedItemCode, setDraggedItemCode] = useState<string | null>(null);
  const [dragOverItemCode, setDragOverItemCode] = useState<string | null>(null);
  const [dragOverFolderHeaderId, setDragOverFolderHeaderId] = useState<string | null>(null);

  // 폴더 (Group) 드래그 핸들러
  const handleFolderDragStart = (e: React.DragEvent, index: number) => {
    setDragType("FOLDER");
    setDraggedFolderIdx(index);
    e.dataTransfer.setData("text/plain", `folder:${index}`);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleFolderDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragType === "FOLDER" && dragOverFolderIdx !== index) {
      setDragOverFolderIdx(index);
    }
  };

  const handleFolderDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    if (dragType === "FOLDER" && draggedFolderIdx !== null && draggedFolderIdx !== targetIndex) {
      const nextFolders = [...displayFolders];
      const [moved] = nextFolders.splice(draggedFolderIdx, 1);
      nextFolders.splice(targetIndex, 0, moved);
      if (onReorderFolders) {
        onReorderFolders(nextFolders);
      }
    }
    setDragType(null);
    setDraggedFolderIdx(null);
    setDragOverFolderIdx(null);
  };

  // 프로그램 메뉴 (Item) 드래그 핸들러
  const handleItemDragStart = (e: React.DragEvent, item: FavoriteScreenItem) => {
    e.stopPropagation();
    setDragType("ITEM");
    setDraggedItemCode(item.code);
    e.dataTransfer.setData("text/plain", `item:${item.code}`);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleItemDragOver = (e: React.DragEvent, targetCode: string) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    if (dragType === "ITEM" && dragOverItemCode !== targetCode) {
      setDragOverItemCode(targetCode);
    }
  };

  const handleItemDrop = (e: React.DragEvent, targetItem: FavoriteScreenItem) => {
    e.preventDefault();
    e.stopPropagation();
    if (dragType === "ITEM" && draggedItemCode && draggedItemCode !== targetItem.code) {
      const dragged = displayFavorites.find(f => f.code === draggedItemCode);
      if (dragged) {
        const withoutDragged = displayFavorites.filter(f => f.code !== draggedItemCode);
        const targetIdx = withoutDragged.findIndex(f => f.code === targetItem.code);
        const updatedItem = { ...dragged, folderId: targetItem.folderId };
        withoutDragged.splice(targetIdx, 0, updatedItem);
        if (onReorderFavorites) {
          onReorderFavorites(withoutDragged);
        }
      }
    }
    setDragType(null);
    setDraggedItemCode(null);
    setDragOverItemCode(null);
    setDragOverFolderHeaderId(null);
  };

  // 메뉴를 폴더 헤더 위로 드래그하여 해당 폴더로 이동시키는 핸들러
  const handleFolderHeaderDragOver = (e: React.DragEvent, folderId: string | null) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragType === "ITEM") {
      setDragOverFolderHeaderId(folderId);
    }
  };

  const handleFolderHeaderDrop = (e: React.DragEvent, folderId: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    if (dragType === "ITEM" && draggedItemCode) {
      const dragged = displayFavorites.find(f => f.code === draggedItemCode);
      if (dragged) {
        if (dragged.folderId !== folderId) {
          const updated = displayFavorites.map(f => 
            f.code === draggedItemCode ? { ...f, folderId } : f
          );
          if (onReorderFavorites) {
            onReorderFavorites(updated);
          }
        }
      }
    }
    setDragType(null);
    setDraggedItemCode(null);
    setDragOverItemCode(null);
    setDragOverFolderHeaderId(null);
  };

  const handleDragEnd = () => {
    setDragType(null);
    setDraggedFolderIdx(null);
    setDragOverFolderIdx(null);
    setDraggedItemCode(null);
    setDragOverItemCode(null);
    setDragOverFolderHeaderId(null);
  };

  // 권한 기반 동적 메뉴 트리 생성
  const menuTree = useMemo<TreeNode[]>(() => {
    if (!menus || menus.length === 0) {
      return [];
    }

    const mainMenus = menus.filter(m => m.type.includes("MAIN") || !m.parentId);
    const subMenus = menus.filter(m => m.type.includes("SUB") || Boolean(m.parentId));

    const tree: TreeNode[] = [];
    const usedSubCodes = new Set<string>();

    // 1. 명시적으로 권한이 부여된 상위 메뉴 처리
    for (const main of mainMenus) {
      const children = subMenus.filter(sub => sub.parentId === main.code);
      if (children.length > 0) {
        children.forEach(c => usedSubCodes.add(c.code));
        tree.push({
          id: main.id || main.code,
          code: main.code,
          name: CATEGORY_NAMES[main.code] || main.name,
          children: children.map(c => ({
            id: c.id || c.code,
            code: c.code,
            name: c.name,
            path: c.path,
          })),
        });
      } else if (main.path) {
        tree.push({
          id: main.id || main.code,
          code: main.code,
          name: main.name,
          path: main.path,
        });
      }
    }

    // 2. 상위 메뉴 체크 없이 하위 메뉴만 권한 부여된 항목도 상위 카테고리로 묶어서 표시
    const orphanSubs = subMenus.filter(s => !usedSubCodes.has(s.code));
    if (orphanSubs.length > 0) {
      const grouped: Record<string, AccessibleMenu[]> = {};
      for (const orphan of orphanSubs) {
        const pKey = orphan.parentId || "기타";
        if (!grouped[pKey]) grouped[pKey] = [];
        grouped[pKey].push(orphan);
      }

      for (const [pCode, items] of Object.entries(grouped)) {
        const existingCategory = tree.find(t => t.code === pCode);
        if (existingCategory) {
          existingCategory.children = [
            ...(existingCategory.children || []),
            ...items.map(c => ({ id: c.id || c.code, code: c.code, name: c.name, path: c.path }))
          ];
        } else {
          tree.push({
            id: `inferred-${pCode}`,
            code: pCode,
            name: CATEGORY_NAMES[pCode] || pCode,
            children: items.map(c => ({
              id: c.id || c.code,
              code: c.code,
              name: c.name,
              path: c.path,
            })),
          });
        }
      }
    }

    return tree;
  }, [menus]);

  // 메뉴 트리 변경 시 모든 노드 자동 펼침
  useEffect(() => {
    if (menuTree.length > 0) {
      const initialExpanded: Record<string, boolean> = {};
      menuTree.forEach(node => {
        initialExpanded[node.id] = true;
      });
      setExpandedNodes(initialExpanded);
    }
  }, [menuTree]);

  // 드로어 토글
  const toggleDrawer = (type: "MENU" | "RECENT" | "FAVORITES") => {
    if (activeDrawer === type) {
      // 고정 모드일 때 같은 버튼을 누르면 고정 해제 및 닫기
      if (isPinned) {
        setIsPinned(false);
        try { localStorage.setItem("erp_nav_pinned", "false"); } catch {}
      }
      setActiveDrawer(null);
    } else {
      setActiveDrawer(type);
    }
  };

  // 고정 토글
  const togglePin = () => {
    const next = !isPinned;
    setIsPinned(next);
    try {
      localStorage.setItem("erp_nav_pinned", String(next));
    } catch {}
    if (next && !activeDrawer) {
      setActiveDrawer("MENU");
    }
  };

  // 리사이즈 드래그 시작
  const startResizing = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);
  }, []);

  // 리사이즈 마우스 이동 및 종료 핸들러
  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      // 사이드바 레일 너비(60px)를 뺀 나머지가 드로어의 너비 (최소 280px, 최대 650px)
      const newWidth = Math.max(280, Math.min(650, e.clientX - 60));
      setDrawerWidth(newWidth);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      try {
        localStorage.setItem("erp_nav_width", String(drawerWidth));
      } catch {}
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isResizing, drawerWidth]);

  const toggleNode = (nodeId: string) => {
    setExpandedNodes(prev => ({ ...prev, [nodeId]: !prev[nodeId] }));
  };

  // 드로어 닫기 및 사이드바 축소(Narrow) - 탭 클릭 또는 외부 요청 시 60px 슬림 바 상태로 전환
  // 단, 고정핀(isPinned)으로 고정되어 있는 경우에는 탭을 클릭해도 사라지지 않고 고정 유지!
  const collapseSidebar = useCallback(() => {
    if (isPinned) return;
    setActiveDrawer(null);
  }, [isPinned]);

  // 외부(탭 클릭 등)에서 축소 요청 시 드로어 닫기
  useEffect(() => {
    if (collapseTrigger !== undefined && collapseTrigger > 0) {
      collapseSidebar();
    }
  }, [collapseTrigger, collapseSidebar]);

  // 전역 축소 이벤트 수신
  useEffect(() => {
    const handleCollapseEvent = () => {
      collapseSidebar();
    };
    window.addEventListener("erp-collapse-sidebar", handleCollapseEvent);
    return () => window.removeEventListener("erp-collapse-sidebar", handleCollapseEvent);
  }, [collapseSidebar]);

  // 플로팅 모드일 때 외부 클릭 시 드로어 닫기
  useEffect(() => {
    if (isPinned || !activeDrawer) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (sidebarContainerRef.current && !sidebarContainerRef.current.contains(e.target as Node)) {
        setActiveDrawer(null);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [isPinned, activeDrawer]);

  const handleSelectScreen = (code: string, title: string, path?: string | null) => {
    onOpenScreen(code, title, path);
    // 고정 상태가 아닐 때만 닫기
    if (!isPinned) {
      setActiveDrawer(null);
    }
  };

  return (
    <div 
      ref={sidebarContainerRef}
      className={`relative z-30 flex h-full select-none ${isPinned ? "flex-shrink-0" : ""}`}
    >
      {/* 1. Slim Left Rail (스킨 테마 연동 60px) */}
      <div 
        className="w-[60px] h-full border-r flex flex-col justify-between items-center py-3 shadow-xs shrink-0 z-40 transition-colors"
        style={{ 
          backgroundColor: "var(--erp-rail-bg, #eee9f7)", 
          borderColor: "var(--erp-rail-border, #d9d0e8)" 
        }}
      >
        {/* Top 3 Navigation Items */}
        <div className="flex flex-col items-center gap-4 w-full">
          {/* 메뉴 (Menu) */}
          <button
            onClick={() => toggleDrawer("MENU")}
            style={activeDrawer === "MENU" ? { 
              backgroundColor: "var(--erp-rail-item-active, #ded5ee)", 
              color: "var(--erp-rail-active-text, #5e2bb8)" 
            } : { 
              color: "var(--erp-rail-text, #6b42b6)" 
            }}
            className="w-full flex flex-col items-center justify-center py-2 px-1 transition-colors group relative cursor-pointer"
            title={isPinned && activeDrawer === "MENU" ? "메뉴 탐색기 (고정됨)" : "메뉴 탐색기 열기"}
          >
            <div className="p-1 rounded group-hover:scale-110 transition-transform" style={{ color: "var(--erp-accent, #7c4dff)" }}>
              <FileText className="size-5 stroke-[2.2]" />
            </div>
            <span className="text-[11px] font-bold mt-0.5 tracking-tight">메뉴</span>
            {isPinned && activeDrawer === "MENU" && (
              <span className="absolute top-1 right-1 size-1.5 rounded-full" style={{ backgroundColor: "var(--erp-accent, #7c4dff)" }} />
            )}
          </button>

          {/* 최근화면 (Recent Screens) */}
          <button
            onClick={() => toggleDrawer("RECENT")}
            style={activeDrawer === "RECENT" ? { 
              backgroundColor: "var(--erp-rail-item-active, #ded5ee)", 
              color: "var(--erp-rail-active-text, #5e2bb8)" 
            } : { 
              color: "var(--erp-rail-text, #6b42b6)" 
            }}
            className="w-full flex flex-col items-center justify-center py-2 px-1 transition-colors group relative cursor-pointer"
            title="최근 열어본 화면"
          >
            <div className="p-1 rounded text-[#ea580c] group-hover:scale-110 transition-transform">
              <History className="size-5 stroke-[2.2]" />
            </div>
            <span className="text-[11px] font-bold mt-0.5 tracking-tight">최근화면</span>
            {isPinned && activeDrawer === "RECENT" && (
              <span className="absolute top-1 right-1 size-1.5 rounded-full bg-[#ea580c]" />
            )}
          </button>

          {/* *즐겨찾기 (Favorites) */}
          <button
            onClick={() => toggleDrawer("FAVORITES")}
            style={activeDrawer === "FAVORITES" ? { 
              backgroundColor: "var(--erp-rail-item-active, #ded5ee)", 
              color: "var(--erp-rail-active-text, #5e2bb8)" 
            } : { 
              color: "var(--erp-rail-text, #6b42b6)" 
            }}
            className="w-full flex flex-col items-center justify-center py-2 px-1 transition-colors group relative cursor-pointer"
            title={`즐겨찾기 목록 (${displayFavorites.length}개)`}
          >
            <div className="p-1 rounded group-hover:scale-110 transition-transform relative" style={{ color: "var(--erp-accent, #7c4dff)" }}>
              <Star className="size-5 stroke-[2.2]" />
              {displayFavorites.length > 0 && (
                <span className="absolute -top-1 -right-1.5 min-w-3.5 h-3.5 px-0.5 bg-amber-500 text-white rounded-full text-[9px] font-bold flex items-center justify-center shadow-xs">
                  {displayFavorites.length}
                </span>
              )}
            </div>
            <span className="text-[11px] font-bold mt-0.5 tracking-tight">*즐겨찾기</span>
            {isPinned && activeDrawer === "FAVORITES" && (
              <span className="absolute top-1 right-1 size-1.5 rounded-full" style={{ backgroundColor: "var(--erp-accent, #7c4dff)" }} />
            )}
          </button>
        </div>

        {/* Bottom Utility Icons */}
        <div className="flex flex-col items-center gap-3.5 w-full pb-2">
          {/* 환경설정 및 시스템 메뉴 */}
          <button
            onClick={() => {
              if (onOpenSettings) {
                onOpenSettings();
              } else {
                handleSelectScreen("SETTINGS", "환경 설정", "/user-dashboard/settings");
              }
            }}
            style={{ color: "var(--erp-rail-text, #7f6ca1)" }}
            className="p-2 rounded hover:opacity-80 transition-colors cursor-pointer"
            title="환경설정 (테마 선택 및 비밀번호 관리)"
          >
            <Settings className="size-4.5" />
          </button>

          {/* 그리드 / 홈 */}
          <button
            onClick={() => handleSelectScreen("HOME", "Home", "/user-dashboard")}
            style={{ color: "var(--erp-rail-text, #7f6ca1)" }}
            className="p-2 rounded hover:opacity-80 transition-colors cursor-pointer"
            title="홈 화면"
          >
            <LayoutGrid className="size-4.5" />
          </button>

          {/* 현재 화면 즐겨찾기 추가/해제 빠른 버튼 */}
          <button
            onClick={() => {
              if (activeScreenCode) {
                onToggleFavorite(activeScreenCode, activeScreenTitle);
              }
            }}
            style={isCurrentFav ? { color: "#f59e0b" } : { color: "var(--erp-rail-text, #7f6ca1)" }}
            className="p-2 rounded hover:opacity-80 transition-colors cursor-pointer group relative"
            title={isCurrentFav ? `현재 화면(${activeScreenTitle || "현재 화면"}) 즐겨찾기 해제` : `현재 화면(${activeScreenTitle || "현재 화면"}) 즐겨찾기 추가`}
          >
            <Star className={`size-4.5 transition-transform group-hover:scale-115 ${isCurrentFav ? "fill-amber-500 text-amber-500" : ""}`} />
          </button>

          {/* 로그아웃 / 나가기 */}
          {onLogout ? (
            <button
              onClick={onLogout}
              className="p-2 rounded text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
              title="로그아웃"
            >
              <LogOut className="size-4.5" />
            </button>
          ) : (
            <a
              href="/"
              className="p-2 rounded text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
              title="메인으로 나가기"
            >
              <LogOut className="size-4.5" />
            </a>
          )}
        </div>
      </div>

      {/* 2. Slide-out & Resizable Drawer Panel (고정 또는 플로팅 모드) */}
      {activeDrawer && (
        <div
          style={{ 
            width: `${drawerWidth}px`,
            backgroundColor: "var(--erp-drawer-bg, #ffffff)",
            borderColor: "var(--erp-rail-border, #cbd5e1)"
          }}
          className={`h-full border-r flex flex-col z-30 transition-shadow ${
            isPinned 
              ? "relative shadow-xs" 
              : "absolute left-[60px] top-0 bottom-0 shadow-2xl animate-in fade-in slide-in-from-left-2 duration-150"
          }`}
        >
          {/* Drawer Header with Title, Pin button and Close button */}
          <div 
            className="h-10 px-3 text-white flex items-center justify-between shrink-0 transition-colors gap-2"
            style={{ backgroundColor: "var(--erp-accent, #7c4dff)" }}
          >
            <span className="text-xs font-bold flex items-center gap-1.5 truncate min-w-0 mr-1">
              {activeDrawer === "MENU" && <><FileText className="size-3.5 shrink-0" /> <span className="truncate">권한 부여된 메뉴 ({menus.length}개)</span></>}
              {activeDrawer === "RECENT" && <><History className="size-3.5 text-orange-300 shrink-0" /> <span className="truncate">최근 열어본 화면 ({displayRecent.length})</span></>}
              {activeDrawer === "FAVORITES" && <><Star className="size-3.5 text-amber-300 shrink-0" /> <span className="truncate">즐겨찾기 ({displayFavorites.length})</span></>}
            </span>

            <div className="flex items-center gap-1 shrink-0 whitespace-nowrap">
              {/* 즐겨찾기 폴더 추가 버튼 */}
              {activeDrawer === "FAVORITES" && (
                <button
                  onClick={() => {
                    setIsCreatingFolder(true);
                    setNewFolderName("");
                  }}
                  className="inline-flex items-center gap-1 text-[11px] bg-white/20 hover:bg-white/30 text-white px-2 py-0.5 rounded font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  title="새 즐겨찾기 폴더 추가"
                >
                  <FolderPlus className="size-3 shrink-0" />
                  <span>+ 폴더</span>
                </button>
              )}

              {/* 최근 화면 전체 비우기 버튼 */}
              {activeDrawer === "RECENT" && displayRecent.length > 0 && onClearRecentScreens && (
                <button
                  onClick={onClearRecentScreens}
                  className="text-[10px] text-white/80 hover:text-white underline mr-1 cursor-pointer shrink-0 whitespace-nowrap"
                  title="최근 기록 전체 비우기"
                >
                  비우기
                </button>
              )}
              {/* 즐겨찾기 전체 비우기 버튼 */}
              {activeDrawer === "FAVORITES" && (displayFavorites.length > 0 || displayFolders.length > 0) && onClearFavoriteScreens && (
                <button
                  onClick={onClearFavoriteScreens}
                  className="text-[10px] text-white/80 hover:text-white underline mr-1 cursor-pointer shrink-0 whitespace-nowrap"
                  title="즐겨찾기 전체 비우기"
                >
                  비우기
                </button>
              )}
              {/* 고정 / 고정 해제 (Pin) 버튼 */}
              <button
                onClick={togglePin}
                className={`p-1.5 rounded transition-all flex items-center justify-center shrink-0 ${
                  isPinned 
                    ? "bg-white/30 text-white shadow-xs" 
                    : "text-white/80 hover:text-white hover:bg-white/10"
                }`}
                title={isPinned ? "네비게이션 고정 해제 (플로팅 모드로 전환)" : "네비게이션 화면에 고정 (항상 표시)"}
              >
                <Pin className={`size-3.5 transition-transform ${isPinned ? "rotate-45 fill-white" : ""}`} />
              </button>

              {/* 닫기 버튼 */}
              <button
                onClick={() => {
                  setActiveDrawer(null);
                  if (isPinned) {
                    setIsPinned(false);
                    try { localStorage.setItem("erp_nav_pinned", "false"); } catch {}
                  }
                }}
                className="p-1.5 rounded text-white/80 hover:text-white hover:bg-white/10 shrink-0"
                title="네비게이션 닫기"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>

          {/* Drawer Body Content */}
          <div className="flex-1 overflow-y-auto p-2">
            {/* [MENU] Drawer */}
            {activeDrawer === "MENU" && (
              <div className="space-y-2">
                {/* Search */}
                <div className="relative mb-2">
                  <Search className="size-3.5 absolute left-2.5 top-2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="허용된 메뉴명 검색..."
                    value={menuSearch}
                    onChange={e => setMenuSearch(e.target.value)}
                    className="w-full h-7 pl-8 pr-2 text-xs bg-gray-50 border border-gray-200 rounded focus:outline-none focus:border-[#7c4dff]"
                  />
                </div>

                {/* 메뉴가 없을 때 (권한 미부여 상태 안내) */}
                {menuTree.length === 0 ? (
                  <div className="py-12 px-3 text-center space-y-3">
                    <div className="size-10 bg-amber-50 rounded-full flex items-center justify-center mx-auto text-amber-500 border border-amber-200">
                      <Lock className="size-5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-gray-800">접근 가능한 메뉴 없음</h4>
                      <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                        현재 계정에 부여된 메뉴 권한이 없습니다.<br />
                        관리자 포털(<span className="font-mono text-purple-600 font-bold">:3003</span>)의 사용자 관리에서 메뉴 권한을 설정하세요.
                      </p>
                    </div>
                  </div>
                ) : (
                  /* Dynamic Tree Structure */
                  <div className="space-y-1 text-xs">
                    {menuTree.map((module) => {
                      const isExpanded = expandedNodes[module.id];
                      const filteredChildren = module.children?.filter(c => 
                        !menuSearch || c.name.toLowerCase().includes(menuSearch.toLowerCase())
                      ) || [];

                      if (menuSearch && filteredChildren.length === 0 && !module.name.toLowerCase().includes(menuSearch.toLowerCase())) {
                        return null;
                      }

                      return (
                        <div key={module.id} className="space-y-0.5">
                          {module.children && module.children.length > 0 ? (
                            <>
                              <button
                                onClick={() => toggleNode(module.id)}
                                className="w-full flex items-center justify-between px-2 py-1.5 rounded hover:bg-[#f1f3f9] text-gray-800 font-bold transition-colors"
                              >
                                <div className="flex items-center gap-1.5 truncate">
                                  {isExpanded ? (
                                    <FolderOpen className="size-4 text-[#7c4dff] shrink-0" />
                                  ) : (
                                    <Folder className="size-4 text-gray-400 shrink-0" />
                                  )}
                                  <span className="truncate">{module.name}</span>
                                  <span className="text-[10px] text-gray-400 font-normal">({module.children.length})</span>
                                </div>
                                {isExpanded ? <ChevronDown className="size-3.5 text-gray-400 shrink-0" /> : <ChevronRight className="size-3.5 text-gray-400 shrink-0" />}
                              </button>

                              {(isExpanded || menuSearch) && (
                                <div className="pl-4 space-y-0.5 border-l border-gray-100 ml-3">
                                  {filteredChildren.map((item) => {
                                    const isActive = activeScreenCode === item.code;
                                    const isFav = displayFavorites.some(f => f.code === item.code);
                                    return (
                                      <div
                                        key={item.code}
                                        className={`group flex items-center justify-between px-2 py-1 rounded transition-colors ${
                                          isActive
                                            ? "bg-[#7c4dff]/10 text-[#7c4dff] font-bold"
                                            : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                                        }`}
                                      >
                                        <button
                                          onClick={() => handleSelectScreen(item.code, item.name, item.path)}
                                          className="flex items-center gap-1.5 flex-1 truncate text-left cursor-pointer"
                                        >
                                          <span className="size-1 rounded-full bg-gray-400 shrink-0" />
                                          <span className="truncate">{item.name}</span>
                                        </button>
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onToggleFavorite(item.code, item.name);
                                          }}
                                          className={`p-0.5 rounded hover:bg-gray-200 transition-opacity ${
                                            isFav ? "opacity-100 text-amber-500" : "opacity-0 group-hover:opacity-100 text-gray-400 hover:text-amber-500"
                                          }`}
                                          title={isFav ? "즐겨찾기 해제" : "즐겨찾기 추가"}
                                        >
                                          <Star className={`size-3 ${isFav ? "fill-amber-500" : ""}`} />
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </>
                          ) : (
                            (() => {
                              const isActive = activeScreenCode === module.code;
                              const isFav = displayFavorites.some(f => f.code === module.code);
                              return (
                                <div
                                  className={`group flex items-center justify-between px-2 py-1.5 rounded transition-colors ${
                                    isActive
                                      ? "bg-[#7c4dff]/10 text-[#7c4dff] font-bold"
                                      : "text-gray-700 hover:bg-gray-100 hover:text-gray-900 font-semibold"
                                  }`}
                                >
                                  <button
                                    onClick={() => handleSelectScreen(module.code, module.name, module.path)}
                                    className="flex items-center gap-1.5 flex-1 truncate text-left cursor-pointer"
                                  >
                                    <FileText className="size-3.5 text-purple-500 shrink-0" />
                                    <span className="truncate">{module.name}</span>
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onToggleFavorite(module.code, module.name);
                                    }}
                                    className={`p-0.5 rounded hover:bg-gray-200 transition-opacity ${
                                      isFav ? "opacity-100 text-amber-500" : "opacity-0 group-hover:opacity-100 text-gray-400 hover:text-amber-500"
                                    }`}
                                    title={isFav ? "즐겨찾기 해제" : "즐겨찾기 추가"}
                                  >
                                    <Star className={`size-3 ${isFav ? "fill-amber-500" : ""}`} />
                                  </button>
                                </div>
                              );
                            })()
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* [RECENT] Drawer */}
            {activeDrawer === "RECENT" && (
              <div className="space-y-1 text-xs">
                {displayRecent.length === 0 ? (
                  <div className="py-12 text-center text-gray-400">
                    <History className="size-8 mx-auto mb-2 text-gray-300 opacity-60" />
                    최근 방문한 화면 기록이 없습니다.
                  </div>
                ) : (
                  displayRecent.map((item, idx) => {
                    const isCurrent = activeScreenCode === item.code;
                    return (
                      <div
                        key={`${item.code}-${idx}`}
                        className={`group flex items-center justify-between p-2 rounded-lg transition-all border ${
                          isCurrent
                            ? "bg-purple-100/70 border-purple-300 text-[#7c4dff] font-bold shadow-xs"
                            : "border-transparent hover:border-purple-200 hover:bg-purple-50/80 text-gray-700 hover:text-[#7c4dff]"
                        }`}
                      >
                        <button
                          onClick={() => handleSelectScreen(item.code, item.title, item.path)}
                          className="flex items-center gap-2 flex-1 truncate text-left cursor-pointer"
                        >
                          <History className={`size-3.5 shrink-0 ${isCurrent ? "text-[#7c4dff]" : "text-orange-500"}`} />
                          <span className="truncate font-medium">{item.title}</span>
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0 ml-2">
                          <span className="text-[10px] text-gray-400 font-mono">
                            {item.visitedAt}
                          </span>
                          {onRemoveRecentScreen && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveRecentScreen(item.code);
                              }}
                              className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-gray-400 hover:text-red-500 hover:bg-gray-100 transition-opacity"
                              title="목록에서 삭제"
                            >
                              <X className="size-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* [FAVORITES] Drawer */}
            {activeDrawer === "FAVORITES" && (
              <div className="space-y-2 text-xs">
                {/* 1. 새 폴더 만들기 인라인 입력 폼 */}
                {isCreatingFolder && (
                  <div className="p-2.5 bg-amber-50/90 border border-amber-300 rounded-lg space-y-2 shadow-xs animate-in fade-in duration-150">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                      <FolderPlus className="size-3.5 text-amber-600" />
                      <span>새 즐겨찾기 폴더 생성</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        placeholder="폴더명 입력 (예: 회계결산, 인사총무)..."
                        value={newFolderName}
                        onChange={e => setNewFolderName(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === "Enter" && newFolderName.trim()) {
                            if (onCreateFolder) {
                              onCreateFolder(newFolderName.trim());
                            }
                            setNewFolderName("");
                            setIsCreatingFolder(false);
                          } else if (e.key === "Escape") {
                            setIsCreatingFolder(false);
                            setNewFolderName("");
                          }
                        }}
                        autoFocus
                        className="flex-1 h-7 px-2 text-xs bg-white border border-amber-300 rounded focus:outline-none focus:border-[#7c4dff]"
                      />
                      <button
                        onClick={() => {
                          if (newFolderName.trim()) {
                            if (onCreateFolder) {
                              onCreateFolder(newFolderName.trim());
                            }
                            setNewFolderName("");
                            setIsCreatingFolder(false);
                          }
                        }}
                        disabled={!newFolderName.trim()}
                        className="h-7 px-2.5 bg-[var(--erp-accent,#7c4dff)] hover:opacity-90 disabled:opacity-40 text-white text-xs font-bold rounded cursor-pointer transition-opacity"
                      >
                        생성
                      </button>
                      <button
                        onClick={() => {
                          setIsCreatingFolder(false);
                          setNewFolderName("");
                        }}
                        className="h-7 px-2 bg-gray-100 hover:bg-gray-200 text-gray-600 text-xs rounded cursor-pointer"
                      >
                        취소
                      </button>
                    </div>
                  </div>
                )}

                {/* 2. 현재 활성 화면 빠른 즐겨찾기 추가 / 폴더 지정 카드 */}
                {activeScreenCode && activeScreenCode !== "HOME" && (
                  <div className="p-2.5 rounded-lg border border-purple-200 bg-purple-50/70 space-y-1.5 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 truncate flex-1 min-w-0">
                        <Star className={`size-3.5 shrink-0 ${isCurrentFav ? "fill-amber-500 text-amber-500" : "text-[#7c4dff]"}`} />
                        <span className="text-xs font-bold text-gray-900 truncate">{activeScreenTitle || "현재 화면"}</span>
                      </div>
                      {isCurrentFav && (
                        <button
                          onClick={() => onToggleFavorite(activeScreenCode, activeScreenTitle)}
                          className="text-[10px] font-semibold text-rose-600 hover:text-rose-700 hover:underline shrink-0 ml-2 cursor-pointer"
                          title="즐겨찾기에서 완전히 제거"
                        >
                          즐겨찾기 해제
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 pt-0.5">
                      <select
                        value={
                          isCurrentFav 
                            ? (displayFavorites.find(f => f.code === activeScreenCode)?.folderId || "") 
                            : quickAddFolderId
                        }
                        onChange={(e) => {
                          const val = e.target.value || null;
                          if (isCurrentFav) {
                            if (onMoveFavoriteItem) {
                              onMoveFavoriteItem(activeScreenCode, val);
                            }
                          } else {
                            setQuickAddFolderId(e.target.value);
                          }
                        }}
                        className="flex-1 h-7 px-2 text-[11px] bg-white border border-purple-200 rounded text-gray-700 focus:outline-none focus:border-[#7c4dff] cursor-pointer"
                        title="소속 폴더 선택"
                      >
                        <option value="">(미분류 기본)</option>
                        {displayFolders.map(f => (
                          <option key={f.id} value={f.id}>📁 {f.name}</option>
                        ))}
                      </select>

                      {!isCurrentFav ? (
                        <button
                          onClick={() => {
                            onToggleFavorite(activeScreenCode, activeScreenTitle, quickAddFolderId || null);
                          }}
                          className="h-7 px-2.5 bg-[var(--erp-accent,#7c4dff)] hover:opacity-90 text-white text-[11px] font-bold rounded flex items-center gap-1 shrink-0 cursor-pointer shadow-xs"
                        >
                          <Star className="size-3 fill-white" />
                          <span>+ 추가</span>
                        </button>
                      ) : (
                        <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-100/90 px-2 py-1 rounded shrink-0 flex items-center gap-1">
                          <CheckCircle2 className="size-3" /> 등록됨
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* 3. 폴더 목록 및 각 폴더 안의 프로그램 메뉴 (드래그 순서 변경 지원) */}
                <div className="space-y-2">
                  {displayFolders.map((folder, folderIdx) => {
                    const items = folderItemsMap[folder.id] || [];
                    const isOpen = folder.isOpen !== false;
                    const isEditing = editingFolderId === folder.id;
                    const isFolderDragged = dragType === "FOLDER" && draggedFolderIdx === folderIdx;
                    const isFolderOver = dragType === "FOLDER" && dragOverFolderIdx === folderIdx;

                    return (
                      <div 
                        key={folder.id} 
                        draggable={!isEditing}
                        onDragStart={(e) => handleFolderDragStart(e, folderIdx)}
                        onDragOver={(e) => handleFolderDragOver(e, folderIdx)}
                        onDrop={(e) => handleFolderDrop(e, folderIdx)}
                        onDragEnd={handleDragEnd}
                        className={`rounded-lg border bg-white overflow-hidden shadow-2xs transition-all ${
                          isFolderOver ? "border-t-2 border-t-[#7c4dff] border-gray-200" : "border-gray-200/90"
                        } ${isFolderDragged ? "opacity-40" : ""}`}
                      >
                        {/* 폴더 헤더 (폴더 순서 드래그 및 메뉴 드롭 타겟 지원) */}
                        <div 
                          className={`flex items-center justify-between px-2 py-1.5 transition-colors cursor-pointer select-none group ${
                            dragType === "ITEM" && dragOverFolderHeaderId === folder.id
                              ? "bg-purple-100 ring-2 ring-[#7c4dff] ring-inset"
                              : "bg-gray-50/90 hover:bg-purple-50/50"
                          }`}
                          onClick={() => {
                            if (!isEditing && onToggleFolderOpen) {
                              onToggleFolderOpen(folder.id);
                            }
                          }}
                          onDragOver={(e) => handleFolderHeaderDragOver(e, folder.id)}
                          onDrop={(e) => handleFolderHeaderDrop(e, folder.id)}
                        >
                          <div className="flex items-center gap-1 flex-1 min-w-0 mr-1">
                            {/* 폴더 드래그 핸들 */}
                            <span 
                              className="cursor-grab active:cursor-grabbing p-0.5 text-gray-300 group-hover:text-gray-500 hover:text-gray-700 rounded transition-colors shrink-0"
                              title="드래그하여 폴더 순서 변경"
                            >
                              <GripVertical className="size-3" />
                            </span>

                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                if (onToggleFolderOpen) onToggleFolderOpen(folder.id);
                              }}
                              className="p-0.5 text-gray-400 hover:text-gray-700 shrink-0"
                            >
                              {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                            </button>
                            
                            {isOpen ? (
                              <FolderOpen className="size-3.5 text-amber-500 shrink-0" />
                            ) : (
                              <Folder className="size-3.5 text-amber-500 shrink-0" />
                            )}

                            {isEditing ? (
                              <div className="flex items-center gap-1 flex-1 min-w-0" onClick={e => e.stopPropagation()}>
                                <input
                                  type="text"
                                  value={editingFolderName}
                                  onChange={e => setEditingFolderName(e.target.value)}
                                  onKeyDown={e => {
                                    if (e.key === "Enter" && editingFolderName.trim()) {
                                      if (onRenameFolder) onRenameFolder(folder.id, editingFolderName.trim());
                                      setEditingFolderId(null);
                                    } else if (e.key === "Escape") {
                                      setEditingFolderId(null);
                                    }
                                  }}
                                  autoFocus
                                  className="h-6 px-1.5 text-xs bg-white border border-[#7c4dff] rounded w-full focus:outline-none"
                                />
                                <button
                                  onClick={() => {
                                    if (editingFolderName.trim() && onRenameFolder) {
                                      onRenameFolder(folder.id, editingFolderName.trim());
                                    }
                                    setEditingFolderId(null);
                                  }}
                                  className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                                >
                                  <Check className="size-3" />
                                </button>
                                <button
                                  onClick={() => setEditingFolderId(null)}
                                  className="p-1 text-gray-400 hover:bg-gray-100 rounded"
                                >
                                  <X className="size-3" />
                                </button>
                              </div>
                            ) : (
                              <div className="font-bold text-xs text-gray-800 truncate flex items-center gap-1 min-w-0 flex-1">
                                <span className="truncate">{folder.name}</span>
                                <span className="text-[10px] text-gray-400 font-normal shrink-0">({items.length})</span>
                              </div>
                            )}
                          </div>

                          {/* 헤더 우측 메뉴 추가 및 편집/삭제 버튼 */}
                          {!isEditing && (
                            <div className="flex items-center gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
                              {/* 메뉴 추가 버튼 */}
                              <button
                                onClick={() => {
                                  setActiveMenuPickerFolderId(folder.id);
                                  setMenuPickerSearch("");
                                }}
                                className="px-1.5 py-0.5 text-[#7c4dff] hover:bg-purple-100 rounded text-[10px] font-semibold flex items-center gap-0.5 cursor-pointer border border-purple-200 bg-purple-50/60 shrink-0 whitespace-nowrap"
                                title="이 폴더에 프로그램 메뉴 추가"
                              >
                                <Plus className="size-2.5" />
                                <span>추가</span>
                              </button>
                              {/* 이름 수정 */}
                              <button
                                onClick={() => {
                                  setEditingFolderId(folder.id);
                                  setEditingFolderName(folder.name);
                                }}
                                className="p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-200/60 rounded cursor-pointer"
                                title="폴더명 변경"
                              >
                                <Edit2 className="size-2.5" />
                              </button>
                              {/* 폴더 삭제 */}
                              <button
                                onClick={() => {
                                  if (onDeleteFolder) onDeleteFolder(folder.id);
                                }}
                                className="p-1 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                title="폴더 삭제 (내부 항목은 미분류로 보존)"
                              >
                                <Trash2 className="size-2.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* 폴더 내부 프로그램 목록 (드래그 순서 변경 지원) */}
                        {isOpen && (
                          <div 
                            className="p-1 space-y-0.5 bg-white border-t border-gray-100 min-h-[30px]"
                            onDragOver={(e) => handleFolderHeaderDragOver(e, folder.id)}
                            onDrop={(e) => handleFolderHeaderDrop(e, folder.id)}
                          >
                            {items.length === 0 ? (
                              <div className="py-2.5 px-2 text-center text-gray-400 space-y-1">
                                <p className="text-[11px]">폴더에 추가된 프로그램이 없습니다.</p>
                                <button
                                  onClick={() => {
                                    setActiveMenuPickerFolderId(folder.id);
                                    setMenuPickerSearch("");
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] text-[#7c4dff] hover:underline font-semibold cursor-pointer"
                                >
                                  <Plus className="size-3" /> 프로그램 메뉴 추가하기
                                </button>
                              </div>
                            ) : (
                              items.map((item) => {
                                const isCurrent = activeScreenCode === item.code;
                                const isItemDragged = dragType === "ITEM" && draggedItemCode === item.code;
                                const isItemOver = dragType === "ITEM" && dragOverItemCode === item.code;

                                return (
                                  <div
                                    key={item.code}
                                    draggable={true}
                                    onDragStart={(e) => handleItemDragStart(e, item)}
                                    onDragOver={(e) => handleItemDragOver(e, item.code)}
                                    onDrop={(e) => handleItemDrop(e, item)}
                                    onDragEnd={handleDragEnd}
                                    className={`group/item flex items-center justify-between px-2 py-1.5 rounded transition-all select-none ${
                                      isItemOver ? "border-t-2 border-t-[#7c4dff] bg-purple-50" : ""
                                    } ${isItemDragged ? "opacity-40" : ""} ${
                                      isCurrent
                                        ? "bg-purple-100/70 border border-purple-300 text-[#7c4dff] font-bold shadow-2xs"
                                        : "hover:bg-purple-50/70 text-gray-700 hover:text-[#7c4dff]"
                                    }`}
                                  >
                                    <div className="flex items-center gap-1.5 flex-1 min-w-0 mr-1">
                                      {/* 메뉴 드래그 핸들 */}
                                      <span 
                                        className="cursor-grab active:cursor-grabbing p-0.5 text-gray-300 group-hover/item:text-gray-500 hover:text-gray-700 rounded transition-colors shrink-0"
                                        title="드래그하여 메뉴 순서 변경 또는 다른 폴더로 이동"
                                      >
                                        <GripVertical className="size-3" />
                                      </span>

                                      <button
                                        onClick={() => handleSelectScreen(item.code, item.title, item.path)}
                                        className="flex items-center gap-1.5 flex-1 min-w-0 text-left cursor-pointer"
                                        title={item.title}
                                      >
                                        <Star className="size-3.5 fill-amber-400 text-amber-400 shrink-0" />
                                        <span className="truncate text-xs font-medium text-gray-700 group-hover/item:text-[#7c4dff]">{item.title}</span>
                                      </button>
                                    </div>

                                    <div className="hidden group-hover/item:flex items-center gap-1 shrink-0 ml-1">
                                      {/* 다른 폴더로 이동 셀렉트 */}
                                      {displayFolders.filter(f => f.id !== folder.id).length > 0 && (
                                        <select
                                          value={folder.id}
                                          onChange={(e) => {
                                            const targetId = e.target.value || null;
                                            if (onMoveFavoriteItem) onMoveFavoriteItem(item.code, targetId);
                                          }}
                                          className="h-5 text-[10px] bg-gray-50 border border-gray-200 rounded text-gray-600 px-1 focus:outline-none cursor-pointer max-w-[80px]"
                                          title="다른 폴더로 이동"
                                        >
                                          <option value={folder.id}>이동...</option>
                                          <option value="">미분류</option>
                                          {displayFolders.filter(f => f.id !== folder.id).map(f => (
                                            <option key={f.id} value={f.id}>{f.name}</option>
                                          ))}
                                        </select>
                                      )}

                                      {/* 즐겨찾기 제거 */}
                                      <button
                                        onClick={() => onToggleFavorite(item.code, item.title)}
                                        className="p-1 text-gray-400 hover:text-rose-500 hover:bg-rose-50 rounded cursor-pointer transition-colors"
                                        title="즐겨찾기에서 제거"
                                      >
                                        <X className="size-3" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* 4. 미분류 화면 목록 (드래그 순서 변경 지원) */}
                {(unfiledItems.length > 0 || displayFolders.length === 0) && (
                  <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50/60 overflow-hidden">
                    <div 
                      className={`flex items-center justify-between px-2.5 py-1.5 select-none transition-colors ${
                        dragType === "ITEM" && dragOverFolderHeaderId === "ROOT"
                          ? "bg-purple-100 ring-2 ring-[#7c4dff] ring-inset"
                          : "bg-gray-100/80"
                      }`}
                      onDragOver={(e) => handleFolderHeaderDragOver(e, "ROOT")}
                      onDrop={(e) => handleFolderHeaderDrop(e, null)}
                    >
                      <span className="font-bold text-xs text-gray-700 flex items-center gap-1.5">
                        <Folder className="size-3.5 text-gray-400" />
                        <span>미분류 화면</span>
                        <span className="text-[10px] text-gray-400 font-normal">({unfiledItems.length})</span>
                      </span>
                      <button
                        onClick={() => {
                          setActiveMenuPickerFolderId("ROOT");
                          setMenuPickerSearch("");
                        }}
                        className="px-1.5 py-0.5 text-[#7c4dff] hover:bg-purple-100 rounded text-[10px] font-bold flex items-center gap-0.5 cursor-pointer border border-purple-200 bg-purple-50/50"
                        title="미분류에 프로그램 메뉴 추가"
                      >
                        <Plus className="size-2.5" />
                        <span>메뉴추가</span>
                      </button>
                    </div>

                    <div className="p-1 space-y-0.5">
                      {unfiledItems.length === 0 ? (
                        <div className="py-2 text-center text-xs text-gray-400">
                          미분류 화면이 없습니다.
                        </div>
                      ) : (
                        unfiledItems.map((item) => {
                          const isCurrent = activeScreenCode === item.code;
                          const isItemDragged = dragType === "ITEM" && draggedItemCode === item.code;
                          const isItemOver = dragType === "ITEM" && dragOverItemCode === item.code;

                          return (
                            <div
                              key={item.code}
                              draggable={true}
                              onDragStart={(e) => handleItemDragStart(e, item)}
                              onDragOver={(e) => handleItemDragOver(e, item.code)}
                              onDrop={(e) => handleItemDrop(e, item)}
                              onDragEnd={handleDragEnd}
                              className={`group/unfiled flex items-center justify-between px-2 py-1.5 rounded transition-all select-none ${
                                isItemOver ? "border-t-2 border-t-[#7c4dff] bg-purple-50" : ""
                              } ${isItemDragged ? "opacity-40" : ""} ${
                                isCurrent
                                  ? "bg-purple-100/70 border border-purple-300 text-[#7c4dff] font-bold shadow-2xs"
                                  : "hover:bg-purple-50/60 text-gray-700 hover:text-[#7c4dff]"
                              }`}
                            >
                              <div className="flex items-center gap-1.5 flex-1 min-w-0 mr-1">
                                {/* 메뉴 드래그 핸들 */}
                                <span 
                                  className="cursor-grab active:cursor-grabbing p-0.5 text-gray-300 group-hover/unfiled:text-gray-500 hover:text-gray-700 rounded transition-colors shrink-0"
                                  title="드래그하여 메뉴 순서 변경 또는 폴더로 이동"
                                >
                                  <GripVertical className="size-3" />
                                </span>

                                <button
                                  onClick={() => handleSelectScreen(item.code, item.title, item.path)}
                                  className="flex items-center gap-1.5 flex-1 min-w-0 text-left cursor-pointer"
                                  title={item.title}
                                >
                                  <Star className="size-3.5 fill-amber-400 text-amber-400 shrink-0" />
                                  <span className="truncate text-xs font-medium text-gray-700 group-hover/unfiled:text-[#7c4dff]">{item.title}</span>
                                </button>
                              </div>

                              <div className="hidden group-hover/unfiled:flex items-center gap-1 shrink-0 ml-1">
                                {displayFolders.length > 0 && (
                                  <select
                                    value=""
                                    onChange={(e) => {
                                      if (e.target.value && onMoveFavoriteItem) {
                                        onMoveFavoriteItem(item.code, e.target.value);
                                      }
                                    }}
                                    className="h-5 text-[10px] bg-white border border-gray-200 rounded text-gray-600 px-1 focus:outline-none cursor-pointer max-w-[80px]"
                                    title="폴더로 이동"
                                  >
                                    <option value="">폴더...</option>
                                    {displayFolders.map(f => (
                                      <option key={f.id} value={f.id}>{f.name}</option>
                                    ))}
                                  </select>
                                )}

                                <button
                                  onClick={() => onToggleFavorite(item.code, item.title)}
                                  className="p-1 text-gray-400 hover:text-rose-500 hover:bg-rose-50 rounded cursor-pointer transition-colors"
                                  title="즐겨찾기에서 제거"
                                >
                                  <X className="size-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* 5. 전체 빈 상태 안내 */}
                {displayFolders.length === 0 && displayFavorites.length === 0 && (
                  <div className="py-8 px-2 text-center text-gray-500 space-y-3">
                    <Star className="size-8 mx-auto text-amber-400 opacity-60" />
                    <div>
                      <div className="font-semibold text-gray-700 text-xs">즐겨찾기 폴더나 화면이 없습니다.</div>
                      <p className="text-[11px] text-gray-400 mt-1 leading-relaxed">
                        새 폴더를 만들어 자주 쓰는 프로그램 메뉴를<br />폴더별로 체계적으로 등록해보세요.
                      </p>
                    </div>
                    <div className="flex flex-col gap-1.5 pt-1">
                      <button
                        onClick={() => {
                          setIsCreatingFolder(true);
                          setNewFolderName("");
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--erp-accent,#7c4dff)] text-white text-xs font-bold hover:opacity-90 transition-all shadow-xs cursor-pointer"
                      >
                        <FolderPlus className="size-3.5" />
                        <span>+ 새 폴더 만들기</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 6. 폴더에 프로그램 메뉴 추가 팝오버 / 모달 */}
          {activeMenuPickerFolderId !== null && (
            <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-2xs flex items-center justify-center p-3 animate-in fade-in duration-150">
              <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden flex flex-col max-h-[82vh] animate-in zoom-in-95 duration-150">
                {/* 모달 헤더 */}
                <div 
                  className="px-3.5 py-2.5 text-white flex items-center justify-between shrink-0"
                  style={{ backgroundColor: "var(--erp-accent, #7c4dff)" }}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold truncate">
                    <FolderPlus className="size-4" />
                    <span className="truncate">
                      {activeMenuPickerFolderId === "ROOT"
                        ? "미분류에 프로그램 메뉴 추가"
                        : `'${displayFolders.find(f => f.id === activeMenuPickerFolderId)?.name || "폴더"}'에 메뉴 추가`}
                    </span>
                  </div>
                  <button
                    onClick={() => setActiveMenuPickerFolderId(null)}
                    className="p-1 rounded text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <X className="size-4" />
                  </button>
                </div>

                {/* 검색 바 */}
                <div className="p-2.5 border-b border-gray-100 bg-gray-50/70">
                  <div className="relative">
                    <Search className="size-3.5 absolute left-2.5 top-2 text-gray-400" />
                    <input
                      type="text"
                      placeholder="프로그램명 또는 코드 검색..."
                      value={menuPickerSearch}
                      onChange={e => setMenuPickerSearch(e.target.value)}
                      autoFocus
                      className="w-full h-7 pl-8 pr-2 text-xs bg-white border border-gray-200 rounded focus:outline-none focus:border-[#7c4dff]"
                    />
                  </div>
                </div>

                {/* 추가 가능한 메뉴 리스트 */}
                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                  {selectableMenus
                    .filter(m => 
                      !menuPickerSearch || 
                      m.title.toLowerCase().includes(menuPickerSearch.toLowerCase()) || 
                      m.code.toLowerCase().includes(menuPickerSearch.toLowerCase())
                    )
                    .map(menuItem => {
                      const currentItem = displayFavorites.find(f => f.code === menuItem.code);
                      const isInThisFolder = currentItem && (
                        activeMenuPickerFolderId === "ROOT" ? !currentItem.folderId : currentItem.folderId === activeMenuPickerFolderId
                      );
                      const otherFolder = currentItem && currentItem.folderId && currentItem.folderId !== activeMenuPickerFolderId
                        ? displayFolders.find(f => f.id === currentItem.folderId)?.name
                        : (currentItem && !currentItem.folderId && activeMenuPickerFolderId !== "ROOT" ? "미분류" : null);

                      return (
                        <div
                          key={menuItem.code}
                          className="flex items-center justify-between p-2 rounded-lg hover:bg-purple-50/60 border border-transparent hover:border-purple-200 transition-colors"
                        >
                          <div className="flex-1 min-w-0 mr-2">
                            <div className="text-xs font-semibold text-gray-800 truncate flex items-center gap-1.5">
                              <FileText className="size-3 text-purple-600 shrink-0" />
                              <span className="truncate">{menuItem.title}</span>
                            </div>
                            <div className="text-[10px] text-gray-400 flex items-center gap-1.5 mt-0.5 font-mono">
                              <span>{menuItem.code}</span>
                              {menuItem.category && (
                                <span className="text-purple-600 bg-purple-50 px-1 rounded font-sans">
                                  {menuItem.category}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isInThisFolder ? (
                              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100/90 px-2 py-1 rounded flex items-center gap-1">
                                <Check className="size-3" /> 추가됨
                              </span>
                            ) : (
                              <button
                                onClick={() => {
                                  const targetId = activeMenuPickerFolderId === "ROOT" ? null : activeMenuPickerFolderId;
                                  if (onAddMenuToFolder) {
                                    onAddMenuToFolder(menuItem.code, targetId, menuItem.title);
                                  } else {
                                    onToggleFavorite(menuItem.code, menuItem.title, targetId);
                                  }
                                }}
                                className="px-2 py-1 text-[11px] font-bold rounded bg-[var(--erp-accent,#7c4dff)] hover:opacity-90 text-white flex items-center gap-1 cursor-pointer transition-opacity shadow-2xs"
                              >
                                <Plus className="size-3" />
                                <span>{otherFolder ? `${otherFolder}에서 이동` : "추가"}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>

                {/* 모달 푸터 */}
                <div className="p-2 border-t border-gray-100 bg-gray-50 text-right">
                  <button
                    onClick={() => setActiveMenuPickerFolderId(null)}
                    className="px-3 py-1 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-semibold rounded cursor-pointer transition-colors"
                  >
                    닫기
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 3. Draggable Right Edge Resizer Bar (너비 크기 조절 핸들) */}
          <div
            onMouseDown={startResizing}
            className={`absolute top-0 right-0 bottom-0 w-2 cursor-col-resize z-50 flex items-center justify-center transition-colors group select-none ${
              isResizing ? "bg-[#7c4dff]" : "hover:bg-[#7c4dff]/30"
            }`}
            title="마우스로 드래그하여 메뉴 네비게이션 크기 변경 (220px ~ 600px)"
          >
            <div className={`w-[2px] h-8 rounded-full transition-colors ${
              isResizing ? "bg-white" : "bg-gray-300 group-hover:bg-[#7c4dff]"
            }`} />
          </div>
        </div>
      )}
    </div>
  );
}
