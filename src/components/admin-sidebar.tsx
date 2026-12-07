"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { 
  FileText, 
  History, 
  Star, 
  Settings, 
  LayoutGrid, 
  LogOut, 
  ChevronRight, 
  ChevronDown, 
  Search, 
  X,
  Folder,
  FolderOpen,
  Pin,
  BarChart3,
  Users,
  ShieldCheck,
  LayoutDashboard,
  FileClock,
  ShieldAlert,
  Sliders,
  Check,
  BookmarkPlus,
  GripVertical,
  Edit2,
  Trash2,
  Plus,
  FolderPlus,
  CheckCircle2,
  AppWindow,
  FolderTree,
  BookOpen,
  Globe
} from "lucide-react";
import { ADMIN_AVAILABLE_SCREENS, type AdminUser as AuthUser } from "@/components/admin-tab-sheet";
import { type AdminFavoriteFolder, type AdminFavoriteScreen } from "@/components/admin-shell";
import { showConfirm } from "@/components/ui/confirm-modal";

type AdminMenuItem = {
  code: string;
  name: string;
  href: string;
  icon: any;
  badge?: string;
};

type AdminCategory = {
  id: string;
  name: string;
  items: AdminMenuItem[];
};

const ADMIN_MENU_CATEGORIES: AdminCategory[] = [
  {
    id: "CAT_ANALYTICS",
    name: "대시보드 및 지표",
    items: [
      { code: "ADM_DASHBOARD", name: "종합 운영 대시보드", href: "/admin", icon: BarChart3 },
      { code: "ADM_AUDIT", name: "보안 및 감사 로그", href: "/admin/audit", icon: FileClock },
    ]
  },
  {
    id: "CAT_IAM",
    name: "사용자 및 권한 관리 (RBAC)",
    items: [
      { code: "ADM_USERS", name: "사용자 계정 관리", href: "/admin/users", icon: Users },
      { code: "ADM_GROUPS", name: "권한 그룹(역할) 관리", href: "/admin/permission-groups", icon: ShieldCheck, badge: "NEW" },
      { code: "ADM_GLOBAL_ACCESS", name: "글로벌 포털 접근 권한", href: "/admin/global-access", icon: Globe, badge: "NEW" },
    ]
  },
  {
    id: "CAT_SYSTEM",
    name: "프로그램 및 환경설정",
    items: [
      { code: "ADM_SYS_CODES", name: "시스템 정의 코드", href: "/admin/system-codes", icon: BookOpen, badge: "NEW" },
      { code: "ADM_PROGRAMS", name: "프로그램 등록", href: "/admin/programs", icon: AppWindow },
      { code: "ADM_MENUS", name: "시스템 메뉴 관리", href: "/admin/menus", icon: FolderTree },
      { code: "ADM_POLICY", name: "로그인 보안 정책", href: "/admin/settings/login-policy", icon: ShieldAlert },
      { code: "ADM_THEME", name: "시스템 환경설정", href: "/admin/settings/theme", icon: Sliders },
    ]
  }
];

type RecentScreen = {
  code: string;
  title: string;
  href: string;
  visitedAt: string;
};

export type AdminSidebarProps = {
  user?: AuthUser;
  onLogout?: () => void;
  collapseTrigger?: number;
  favoriteScreens?: AdminFavoriteScreen[];
  favoriteFolders?: AdminFavoriteFolder[];
  onToggleFavorite?: (code: string, title?: string, href?: string, folderId?: string | null) => void;
  onCreateFolder?: (name: string) => void;
  onDeleteFolder?: (folderId: string) => void;
  onRenameFolder?: (folderId: string, newName: string) => void;
  onToggleFolderOpen?: (folderId: string) => void;
  onReorderFavorites?: (newFavorites: AdminFavoriteScreen[]) => void;
  onReorderFolders?: (newFolders: AdminFavoriteFolder[]) => void;
  onMoveFavoriteItem?: (code: string, targetFolderId: string | null) => void;
  onClearFavoriteScreens?: () => void;
  activeHref?: string;
  onSelectScreen?: (href: string) => void;
  onOpenSettings?: () => void;
};

export function AdminSidebar({
  user,
  onLogout,
  collapseTrigger,
  favoriteScreens,
  favoriteFolders,
  onToggleFavorite,
  onCreateFolder,
  onDeleteFolder,
  onRenameFolder,
  onToggleFolderOpen,
  onReorderFavorites,
  onReorderFolders,
  onMoveFavoriteItem,
  onClearFavoriteScreens,
  activeHref,
  onSelectScreen,
  onOpenSettings,
}: AdminSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const sidebarContainerRef = useRef<HTMLDivElement>(null);
  const currentPath = activeHref || pathname;

  // 네비게이션 고정(Pin) 상태 (기본값: false - 사용자 메뉴와 동일하게 플로팅 모드)
  const [isPinned, setIsPinned] = useState<boolean>(false);

  // 네비게이션 너비 조절 상태 (기본 340px, 최소 280px, 최대 650px)
  const [drawerWidth, setDrawerWidth] = useState<number>(340);
  const [isResizing, setIsResizing] = useState(false);

  // Drawer 상태: null | "MENU" | "RECENT" | "FAVORITES" (기본값: null - 사용자 메뉴와 동일하게 초기에는 닫힘)
  const [activeDrawer, setActiveDrawer] = useState<"MENU" | "RECENT" | "FAVORITES" | null>(null);
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({
    CAT_ANALYTICS: true,
    CAT_IAM: true,
    CAT_SYSTEM: true,
  });
  const [menuSearch, setMenuSearch] = useState("");

  // 최근 화면 상태
  const [recentScreens, setRecentScreens] = useState<RecentScreen[]>([]);

  // 즐겨찾기 로컬 폴백 상태
  const [localFolders, setLocalFolders] = useState<AdminFavoriteFolder[]>([]);
  const [localFavorites, setLocalFavorites] = useState<AdminFavoriteScreen[]>([]);

  // 폴더 생성 폼 상태
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  // 폴더 수정 상태
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState("");

  // 빠른 즐겨찾기 추가용 선택 폴더 ID
  const [quickAddFolderId, setQuickAddFolderId] = useState<string>("");

  // 메뉴 추가 팝오버 / 모달 상태 (folderId 또는 "ROOT")
  const [activeMenuPickerFolderId, setActiveMenuPickerFolderId] = useState<string | null>(null);
  const [menuPickerSearch, setMenuPickerSearch] = useState("");

  // --- 드래그 앤 드롭 상태 관리 (폴더 및 프로그램 메뉴 순서 변경) ---
  const [dragType, setDragType] = useState<"FOLDER" | "ITEM" | null>(null);
  const [draggedFolderIdx, setDraggedFolderIdx] = useState<number | null>(null);
  const [dragOverFolderIdx, setDragOverFolderIdx] = useState<number | null>(null);
  const [draggedItemCode, setDraggedItemCode] = useState<string | null>(null);
  const [dragOverItemCode, setDragOverItemCode] = useState<string | null>(null);
  const [dragOverFolderHeaderId, setDragOverFolderHeaderId] = useState<string | null>(null);

  // 드로어 열기/닫기 토글 (고정 모드에서 같은 버튼을 누르면 고정 해제 및 닫기)
  const toggleDrawer = (drawer: "MENU" | "RECENT" | "FAVORITES") => {
    if (activeDrawer === drawer) {
      if (isPinned) {
        setIsPinned(false);
        try { localStorage.setItem("admin_nav_pinned", "false"); } catch {}
      }
      setActiveDrawer(null);
    } else {
      setActiveDrawer(drawer);
    }
  };

  // 고정 (Pin) 토글
  const togglePin = () => {
    const next = !isPinned;
    setIsPinned(next);
    try {
      localStorage.setItem("admin_nav_pinned", String(next));
    } catch {}
    if (next && !activeDrawer) {
      setActiveDrawer("MENU");
    }
  };

  // 드로어 닫기 및 사이드바 축소 (Narrow) - 탭 클릭 또는 외부 요청 시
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
    window.addEventListener("admin-collapse-sidebar", handleCollapseEvent);
    return () => window.removeEventListener("admin-collapse-sidebar", handleCollapseEvent);
  }, [collapseSidebar]);

  // 플로팅 모드일 때 외부 화면 클릭 / 터치(탭) 시 드로어 닫기 (사용자 메뉴와 동일)
  useEffect(() => {
    if (isPinned || !activeDrawer) return;

    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (sidebarContainerRef.current && !sidebarContainerRef.current.contains(e.target as Node)) {
        setActiveDrawer(null);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
    };
  }, [isPinned, activeDrawer]);

  // 로컬 스토리지에서 고정 여부, 너비, 즐겨찾기 폴백 로드
  useEffect(() => {
    try {
      const savedPinned = localStorage.getItem("admin_nav_pinned");
      if (savedPinned === "true") {
        setIsPinned(true);
        setActiveDrawer("MENU");
      } else {
        setIsPinned(false);
        setActiveDrawer(null);
      }
      const savedWidth = localStorage.getItem("admin_nav_width");
      if (savedWidth) {
        const num = parseInt(savedWidth, 10);
        if (!isNaN(num) && num >= 280 && num <= 650) {
          setDrawerWidth(num);
        } else if (!isNaN(num) && num < 280) {
          setDrawerWidth(340);
        }
      }
      const savedFavorites = localStorage.getItem("admin_favorite_screens");
      if (savedFavorites) {
        setLocalFavorites(JSON.parse(savedFavorites));
      }
      const savedFolders = localStorage.getItem("admin_favorite_folders");
      if (savedFolders) {
        setLocalFolders(JSON.parse(savedFolders));
      }
      const savedRecent = localStorage.getItem("admin_recent_screens");
      if (savedRecent) {
        setRecentScreens(JSON.parse(savedRecent));
      }
    } catch {}
  }, []);

  const displayFolders = favoriteFolders !== undefined ? favoriteFolders : localFolders;
  const displayFavorites = favoriteScreens !== undefined ? favoriteScreens : localFavorites;

  // 폴더별 즐겨찾기 항목 매핑 및 미분류 항목 분류
  const { folderItemsMap, unfiledItems } = useMemo(() => {
    const map: Record<string, AdminFavoriteScreen[]> = {};
    const unfiled: AdminFavoriteScreen[] = [];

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

  // 현재 활성화된 관리 화면 정보 (currentPath와 매칭)
  const activeScreen = useMemo(() => {
    const found = ADMIN_AVAILABLE_SCREENS.find(s => s.href === currentPath);
    if (found) return found;
    for (const cat of ADMIN_MENU_CATEGORIES) {
      const item = cat.items.find(i => i.href === currentPath);
      if (item) return { code: item.code, title: item.name, href: item.href, category: cat.name, icon: item.icon, closable: true };
    }
    return {
      code: `PAGE_${currentPath?.replace(/[^a-zA-Z0-9]/g, "_") || "ADMIN"}`,
      title: currentPath === "/admin" ? "종합 운영 대시보드" : (currentPath?.split("/").pop() || "관리 화면"),
      href: currentPath || "/admin",
      category: "관리 콘솔",
      icon: BarChart3,
      closable: true
    };
  }, [currentPath]);

  // 현재 활성 화면이 즐겨찾기에 등록되어 있는지 여부
  const isCurrentFav = Boolean(
    activeScreen && displayFavorites.some(f => f.href === activeScreen.href || f.code === activeScreen.code)
  );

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
      } else {
        setLocalFolders(nextFolders);
        try { localStorage.setItem("admin_favorite_folders", JSON.stringify(nextFolders)); } catch {}
      }
    }
    setDragType(null);
    setDraggedFolderIdx(null);
    setDragOverFolderIdx(null);
  };

  // 프로그램 메뉴 (Item) 드래그 핸들러
  const handleItemDragStart = (e: React.DragEvent, item: AdminFavoriteScreen) => {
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

  const handleItemDrop = (e: React.DragEvent, targetItem: AdminFavoriteScreen) => {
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
        } else {
          setLocalFavorites(withoutDragged);
          try { localStorage.setItem("admin_favorite_screens", JSON.stringify(withoutDragged)); } catch {}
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
      if (dragged && dragged.folderId !== folderId) {
        if (onMoveFavoriteItem) {
          onMoveFavoriteItem(draggedItemCode, folderId);
        } else {
          const updated = displayFavorites.map(f => 
            f.code === draggedItemCode ? { ...f, folderId } : f
          );
          setLocalFavorites(updated);
          try { localStorage.setItem("admin_favorite_screens", JSON.stringify(updated)); } catch {}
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

  // 즐겨찾기 토글 헬퍼
  const toggleFavorite = (item: { code: string; title: string; href: string }, folderId?: string | null) => {
    if (onToggleFavorite) {
      onToggleFavorite(item.code, item.title, item.href, folderId);
    } else {
      setLocalFavorites(prev => {
        const exists = prev.some(f => f.href === item.href || f.code === item.code);
        const next = exists
          ? prev.filter(f => f.href !== item.href && f.code !== item.code)
          : [...prev, { code: item.code, title: item.title, href: item.href, folderId: folderId ?? null }];
        try {
          localStorage.setItem("admin_favorite_screens", JSON.stringify(next));
        } catch {}
        return next;
      });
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
      const newWidth = Math.max(280, Math.min(650, e.clientX - 60));
      setDrawerWidth(newWidth);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      try {
        localStorage.setItem("admin_nav_width", String(drawerWidth));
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

  const handleSelectScreen = (href: string) => {
    if (onSelectScreen) {
      onSelectScreen(href);
    } else {
      router.push(href);
    }
    if (!isPinned) {
      setActiveDrawer(null);
    }
  };

  return (
    <div
      ref={sidebarContainerRef}
      className={`relative z-30 flex h-full select-none ${isPinned ? "shrink-0" : ""}`}
    >
      {/* 1. Slim Left Rail (60px 너비 슬림 바 - 스킨 테마 연동) */}
      <aside 
        className="w-[60px] h-full border-r flex flex-col justify-between items-center py-3 shadow-xs shrink-0 z-40 transition-colors"
        style={{ 
          backgroundColor: "var(--erp-rail-bg, #eee9f7)", 
          borderColor: "var(--erp-rail-border, #d9d0e8)" 
        }}
      >
        {/* Top Section: Main Navigation Icons */}
        <div className="flex flex-col items-center gap-3.5 w-full">
          {/* YH Admin Logo Badge */}
          <button
            onClick={() => handleSelectScreen("/admin")}
            className="group flex flex-col items-center justify-center p-1.5 rounded-xl hover:opacity-80 transition-opacity cursor-pointer"
            title="관리자 콘솔 홈"
          >
            <div 
              className="grid size-9 place-items-center rounded-lg text-xs font-bold text-white shadow-xs group-hover:scale-105 transition-transform"
              style={{ backgroundColor: "var(--erp-accent, #7c4dff)" }}
            >
              YH
            </div>
            <span 
              className="text-[10px] font-bold mt-1 tracking-tight"
              style={{ color: "var(--erp-rail-text, #6b42b6)" }}
            >
              Admin
            </span>
          </button>

          <div 
            className="w-8 h-px my-0.5" 
            style={{ backgroundColor: "var(--erp-rail-border, #d9d0e8)" }}
          />

          {/* 메뉴 (Menu Drawer Trigger) */}
          <button
            onClick={() => toggleDrawer("MENU")}
            style={activeDrawer === "MENU" ? { 
              backgroundColor: "var(--erp-rail-item-active, #ded5ee)", 
              color: "var(--erp-rail-active-text, #5e2bb8)" 
            } : { 
              color: "var(--erp-rail-text, #6b42b6)" 
            }}
            className="w-full flex flex-col items-center justify-center py-2 px-1 transition-colors group relative cursor-pointer"
            title={isPinned && activeDrawer === "MENU" ? "관리자 메뉴 (고정됨)" : "관리자 메뉴 열기"}
          >
            <div className="p-1 rounded group-hover:scale-110 transition-transform" style={{ color: "var(--erp-accent, #7c4dff)" }}>
              <FileText className="size-5 stroke-[2.2]" />
            </div>
            <span className="text-[11px] font-bold mt-0.5 tracking-tight">메뉴</span>
            {isPinned && activeDrawer === "MENU" && (
              <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full" style={{ backgroundColor: "var(--erp-accent, #7c4dff)" }} />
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
              <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-[#ea580c]" />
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
              <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full" style={{ backgroundColor: "var(--erp-accent, #7c4dff)" }} />
            )}
          </button>
        </div>

        {/* Bottom Section: Utility Shortcuts (사용자 화면과 동일한 그림 버튼 구성) */}
        <div className="flex flex-col items-center gap-3.5 w-full pb-2">
          {/* 환경설정 및 시스템 설정 (Settings - ⚙️) */}
          <button
            onClick={() => {
              if (onOpenSettings) {
                onOpenSettings();
              } else {
                handleSelectScreen("/admin/settings/theme");
              }
            }}
            style={{ color: "var(--erp-rail-text, #7f6ca1)" }}
            className="p-2 rounded hover:opacity-80 transition-colors cursor-pointer"
            title="환경설정 (테마 선택 및 시스템 설정)"
          >
            <Settings className="size-4.5" />
          </button>

          {/* 그리드 / 홈 (LayoutGrid - ⊞) */}
          <button
            onClick={() => handleSelectScreen("/admin")}
            style={{ color: "var(--erp-rail-text, #7f6ca1)" }}
            className="p-2 rounded hover:opacity-80 transition-colors cursor-pointer"
            title="종합 운영 대시보드 (홈)"
          >
            <LayoutGrid className="size-4.5" />
          </button>

          {/* 현재 화면 즐겨찾기 추가/해제 빠른 버튼 (Star - ⭐) */}
          <button
            onClick={() => {
              if (activeScreen) {
                toggleFavorite(activeScreen);
              }
            }}
            style={isCurrentFav ? { color: "#f59e0b" } : { color: "var(--erp-rail-text, #7f6ca1)" }}
            className="p-2 rounded hover:opacity-80 transition-colors cursor-pointer group relative"
            title={isCurrentFav ? `현재 화면(${activeScreen?.title || "현재 화면"}) 즐겨찾기 해제` : `현재 화면(${activeScreen?.title || "현재 화면"}) 즐겨찾기 추가`}
          >
            <Star className={`size-4.5 transition-transform group-hover:scale-115 ${isCurrentFav ? "fill-amber-500 text-amber-500" : ""}`} />
          </button>

          {/* 로그아웃 버튼 (LogOut - 🚪) */}
          {onLogout ? (
            <button
              onClick={onLogout}
              className="p-2 rounded text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
              title="관리자 로그아웃"
            >
              <LogOut className="size-4.5" />
            </button>
          ) : (
            <form action="/login" className="flex">
              <button
                type="submit"
                className="p-2 rounded text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                title="로그아웃"
              >
                <LogOut className="size-4.5" />
              </button>
            </form>
          )}
        </div>
      </aside>

      {/* 2. Slide-out & Resizable Drawer Panel (고정 또는 플로팅 모드) */}
      {activeDrawer && (
        <div
          style={{ width: `${drawerWidth}px` }}
          className={`h-full bg-white border-r border-[#cbd5e1] flex flex-col z-30 transition-shadow ${
            isPinned 
              ? "relative shadow-xs" 
              : "absolute left-[60px] top-0 bottom-0 shadow-2xl animate-in fade-in slide-in-from-left-2 duration-150"
          }`}
        >
          {/* Drawer Header with Title, Pin button and Close button */}
          <div className="h-10 px-3 bg-[var(--brand)] text-white flex items-center justify-between shrink-0 gap-2">
            <span className="text-xs font-bold flex items-center gap-1.5 truncate min-w-0 mr-1">
              {activeDrawer === "MENU" && <><FileText className="size-3.5 shrink-0" /> <span className="truncate">관리자 메뉴 탐색기</span></>}
              {activeDrawer === "RECENT" && <><History className="size-3.5 shrink-0" /> <span className="truncate">최근 열어본 화면</span></>}
              {activeDrawer === "FAVORITES" && <><Star className="size-3.5 shrink-0" /> <span className="truncate">즐겨찾기 ({displayFavorites.length})</span></>}
            </span>

            <div className="flex items-center gap-1 shrink-0 whitespace-nowrap">
              {/* 즐겨찾기 새 폴더 버튼 */}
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

              {/* 즐겨찾기 비우기 버튼 */}
              {activeDrawer === "FAVORITES" && (displayFavorites.length > 0 || displayFolders.length > 0) && (
                <button
                  onClick={async () => {
                    const ok = await showConfirm({
                      title: "즐겨찾기 초기화",
                      message: "즐겨찾기 목록과 폴더를 모두 초기화하시겠습니까?",
                      confirmText: "초기화",
                      variant: "danger",
                    });
                    if (ok) {
                      if (onClearFavoriteScreens) {
                        onClearFavoriteScreens();
                      } else {
                        setLocalFavorites([]);
                        setLocalFolders([]);
                        try {
                          localStorage.removeItem("admin_favorite_screens");
                          localStorage.removeItem("admin_favorite_folders");
                        } catch {}
                      }
                    }
                  }}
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
                    try { localStorage.setItem("admin_nav_pinned", "false"); } catch {}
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
          <div className="flex-1 overflow-y-auto p-2.5">
            {/* [MENU] Drawer */}
            {activeDrawer === "MENU" && (
              <div className="space-y-3">
                {/* Search */}
                <div className="relative">
                  <Search className="size-3.5 absolute left-2.5 top-2.5 text-gray-400" />
                  <input
                    type="text"
                    placeholder="관리자 메뉴명 검색..."
                    value={menuSearch}
                    onChange={e => setMenuSearch(e.target.value)}
                    className="w-full h-8 pl-8 pr-2 text-xs bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-[var(--brand)] focus:ring-1 focus:ring-[var(--brand)]"
                  />
                  {menuSearch && (
                    <button
                      onClick={() => setMenuSearch("")}
                      className="absolute right-2 top-2.5 text-gray-400 hover:text-gray-600"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>

                {/* Categorized Tree Structure */}
                <div className="space-y-2 text-xs">
                  {ADMIN_MENU_CATEGORIES.map((category) => {
                    const isExpanded = expandedNodes[category.id];
                    const matchingItems = category.items.filter(item =>
                      !menuSearch || 
                      item.name.toLowerCase().includes(menuSearch.toLowerCase()) ||
                      category.name.toLowerCase().includes(menuSearch.toLowerCase())
                    );

                    if (menuSearch && matchingItems.length === 0) {
                      return null;
                    }

                    return (
                      <div key={category.id} className="space-y-1">
                        {/* Category Header */}
                        <button
                          onClick={() => toggleNode(category.id)}
                          className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-gray-100 text-gray-800 font-bold transition-colors group"
                        >
                          <div className="flex items-center gap-2 truncate">
                            {isExpanded ? (
                              <FolderOpen className="size-4 text-[var(--brand)] shrink-0" />
                            ) : (
                              <Folder className="size-4 text-gray-400 shrink-0 group-hover:text-[var(--brand)]" />
                            )}
                            <span className="truncate text-xs font-bold text-gray-800">{category.name}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] text-gray-400 font-normal font-mono">({matchingItems.length})</span>
                            {isExpanded ? (
                              <ChevronDown className="size-3.5 text-gray-400" />
                            ) : (
                              <ChevronRight className="size-3.5 text-gray-400" />
                            )}
                          </div>
                        </button>

                        {/* Category Items */}
                        {(isExpanded || menuSearch) && (
                          <div className="pl-3.5 space-y-0.5 border-l border-gray-200 ml-3">
                            {matchingItems.map((item) => {
                              const isActive = currentPath === item.href;
                              const isFavorite = displayFavorites.some(f => f.href === item.href);
                              const ItemIcon = item.icon;

                              return (
                                <div
                                  key={item.code}
                                  className={`group flex items-center justify-between px-2.5 py-1.5 rounded-lg transition-all ${
                                    isActive
                                      ? "bg-[var(--brand)]/10 text-[var(--brand)] font-bold shadow-xs"
                                      : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                                  }`}
                                >
                                  <button
                                    data-menu-code={item.code}
                                    onClick={() => handleSelectScreen(item.href)}
                                    className="flex items-center gap-2 flex-1 truncate text-left"
                                  >
                                    <ItemIcon className={`size-3.5 shrink-0 ${isActive ? "text-[var(--brand)]" : "text-gray-400 group-hover:text-gray-600"}`} />
                                    <span className="truncate text-xs">{item.name}</span>
                                    {item.badge && (
                                      <span className="rounded bg-teal-100 px-1 py-0.2 text-[9px] font-bold text-teal-800 shrink-0">
                                        {item.badge}
                                      </span>
                                    )}
                                  </button>

                                  {/* Star favorite toggle */}
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleFavorite({ code: item.code, title: item.name, href: item.href });
                                    }}
                                    className={`p-1 rounded hover:bg-gray-200 transition-opacity ${
                                      isFavorite ? "opacity-100 text-amber-500" : "opacity-0 group-hover:opacity-100 text-gray-400 hover:text-amber-500"
                                    }`}
                                    title={isFavorite ? "즐겨찾기 해제" : "즐겨찾기 추가"}
                                  >
                                    <Star className={`size-3 ${isFavorite ? "fill-amber-500" : ""}`} />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* [RECENT] Drawer */}
            {activeDrawer === "RECENT" && (
              <div className="space-y-1 text-xs">
                {recentScreens.length === 0 ? (
                  <div className="py-12 text-center text-gray-400">
                    <History className="size-8 mx-auto mb-2 text-gray-300 opacity-60" />
                    최근 방문한 화면 기록이 없습니다.
                  </div>
                ) : (
                  recentScreens.map((item, idx) => (
                    <button
                      key={`${item.code}-${idx}`}
                      onClick={() => handleSelectScreen(item.href)}
                      className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-teal-50 text-left text-gray-700 hover:text-[var(--brand)] transition-colors border border-transparent hover:border-teal-200"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <History className="size-3.5 text-orange-500 shrink-0" />
                        <span className="truncate font-medium">{item.title}</span>
                      </div>
                      <span className="text-[10px] text-gray-400 font-mono shrink-0 ml-2">
                        {item.visitedAt}
                      </span>
                    </button>
                  ))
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
                        placeholder="폴더명 입력 (예: 대시보드, 권한관리)..."
                        value={newFolderName}
                        onChange={e => setNewFolderName(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === "Enter" && newFolderName.trim()) {
                            if (onCreateFolder) onCreateFolder(newFolderName.trim());
                            else {
                              const newFolder: AdminFavoriteFolder = { id: `fld-${Date.now()}`, name: newFolderName.trim(), isOpen: true };
                              const updated = [...displayFolders, newFolder];
                              setLocalFolders(updated);
                              try { localStorage.setItem("admin_favorite_folders", JSON.stringify(updated)); } catch {}
                            }
                            setNewFolderName("");
                            setIsCreatingFolder(false);
                          } else if (e.key === "Escape") {
                            setIsCreatingFolder(false);
                            setNewFolderName("");
                          }
                        }}
                        autoFocus
                        className="flex-1 h-7 px-2 text-xs bg-white border border-amber-300 rounded focus:outline-none focus:border-[var(--brand,#0d9488)]"
                      />
                      <button
                        onClick={() => {
                          if (newFolderName.trim()) {
                            if (onCreateFolder) onCreateFolder(newFolderName.trim());
                            else {
                              const newFolder: AdminFavoriteFolder = { id: `fld-${Date.now()}`, name: newFolderName.trim(), isOpen: true };
                              const updated = [...displayFolders, newFolder];
                              setLocalFolders(updated);
                              try { localStorage.setItem("admin_favorite_folders", JSON.stringify(updated)); } catch {}
                            }
                            setNewFolderName("");
                            setIsCreatingFolder(false);
                          }
                        }}
                        disabled={!newFolderName.trim()}
                        className="h-7 px-2.5 bg-[var(--brand,#0d9488)] hover:opacity-90 disabled:opacity-40 text-white text-xs font-bold rounded cursor-pointer transition-opacity"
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
                {activeScreen && (
                  <div className="p-2.5 rounded-lg border border-teal-200 bg-teal-50/60 space-y-1.5 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 truncate flex-1 min-w-0">
                        <Star className={`size-3.5 shrink-0 ${isCurrentFav ? "fill-amber-500 text-amber-500" : "text-[var(--brand,#0d9488)]"}`} />
                        <span className="text-xs font-bold text-gray-900 truncate">{activeScreen.title}</span>
                      </div>
                      {isCurrentFav && (
                        <button
                          onClick={() => toggleFavorite({ code: activeScreen.code, title: activeScreen.title, href: activeScreen.href })}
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
                            ? (displayFavorites.find(f => f.code === activeScreen.code || f.href === activeScreen.href)?.folderId || "") 
                            : quickAddFolderId
                        }
                        onChange={(e) => {
                          const val = e.target.value || null;
                          if (isCurrentFav) {
                            if (onMoveFavoriteItem) onMoveFavoriteItem(activeScreen.code, val);
                            else {
                              const updated = displayFavorites.map(f => f.code === activeScreen.code ? { ...f, folderId: val } : f);
                              setLocalFavorites(updated);
                              try { localStorage.setItem("admin_favorite_screens", JSON.stringify(updated)); } catch {}
                            }
                          } else {
                            setQuickAddFolderId(e.target.value);
                          }
                        }}
                        className="flex-1 h-7 px-2 text-[11px] bg-white border border-teal-200 rounded text-gray-700 focus:outline-none focus:border-[var(--brand,#0d9488)] cursor-pointer"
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
                            toggleFavorite(
                              { code: activeScreen.code, title: activeScreen.title, href: activeScreen.href },
                              quickAddFolderId || null
                            );
                          }}
                          className="h-7 px-2.5 bg-[var(--brand,#0d9488)] hover:opacity-90 text-white text-[11px] font-bold rounded flex items-center gap-1 shrink-0 cursor-pointer shadow-xs"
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
                          isFolderOver ? "border-t-2 border-t-[var(--brand,#0d9488)] border-gray-200" : "border-gray-200/90"
                        } ${isFolderDragged ? "opacity-40" : ""}`}
                      >
                        {/* 폴더 헤더 (폴더 순서 드래그 및 메뉴 드롭 타겟 지원) */}
                        <div 
                          className={`flex items-center justify-between px-2 py-1.5 transition-colors cursor-pointer select-none group ${
                            dragType === "ITEM" && dragOverFolderHeaderId === folder.id
                              ? "bg-teal-100 ring-2 ring-[var(--brand,#0d9488)] ring-inset"
                              : "bg-gray-50/90 hover:bg-teal-50/50"
                          }`}
                          onClick={() => {
                            if (!isEditing) {
                              if (onToggleFolderOpen) onToggleFolderOpen(folder.id);
                              else {
                                const updated = displayFolders.map(f => f.id === folder.id ? { ...f, isOpen: !f.isOpen } : f);
                                setLocalFolders(updated);
                                try { localStorage.setItem("admin_favorite_folders", JSON.stringify(updated)); } catch {}
                              }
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
                                else {
                                  const updated = displayFolders.map(f => f.id === folder.id ? { ...f, isOpen: !f.isOpen } : f);
                                  setLocalFolders(updated);
                                  try { localStorage.setItem("admin_favorite_folders", JSON.stringify(updated)); } catch {}
                                }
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
                                      else {
                                        const updated = displayFolders.map(f => f.id === folder.id ? { ...f, name: editingFolderName.trim() } : f);
                                        setLocalFolders(updated);
                                        try { localStorage.setItem("admin_favorite_folders", JSON.stringify(updated)); } catch {}
                                      }
                                      setEditingFolderId(null);
                                    } else if (e.key === "Escape") {
                                      setEditingFolderId(null);
                                    }
                                  }}
                                  autoFocus
                                  className="h-6 px-1.5 text-xs bg-white border border-[var(--brand,#0d9488)] rounded w-full focus:outline-none"
                                />
                                <button
                                  onClick={() => {
                                    if (editingFolderName.trim()) {
                                      if (onRenameFolder) onRenameFolder(folder.id, editingFolderName.trim());
                                      else {
                                        const updated = displayFolders.map(f => f.id === folder.id ? { ...f, name: editingFolderName.trim() } : f);
                                        setLocalFolders(updated);
                                        try { localStorage.setItem("admin_favorite_folders", JSON.stringify(updated)); } catch {}
                                      }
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
                                className="px-1.5 py-0.5 text-[var(--brand,#0d9488)] hover:bg-teal-100 rounded text-[10px] font-semibold flex items-center gap-0.5 cursor-pointer border border-teal-200 bg-teal-50/60 shrink-0 whitespace-nowrap"
                                title="이 폴더에 관리자 메뉴 추가"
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
                                onClick={async () => {
                                  const ok = await showConfirm({
                                    title: "폴더 삭제",
                                    message: `'${folder.name}' 폴더를 삭제하시겠습니까?\n내부 화면은 미분류로 안전하게 보존됩니다.`,
                                    confirmText: "삭제",
                                    variant: "danger",
                                  });
                                  if (ok) {
                                    if (onDeleteFolder) onDeleteFolder(folder.id);
                                    else {
                                      const updatedFolders = displayFolders.filter(f => f.id !== folder.id);
                                      setLocalFolders(updatedFolders);
                                      const updatedScreens = displayFavorites.map(f => f.folderId === folder.id ? { ...f, folderId: null } : f);
                                      setLocalFavorites(updatedScreens);
                                      try {
                                        localStorage.setItem("admin_favorite_folders", JSON.stringify(updatedFolders));
                                        localStorage.setItem("admin_favorite_screens", JSON.stringify(updatedScreens));
                                      } catch {}
                                    }
                                  }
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
                                <p className="text-[11px]">폴더에 추가된 메뉴가 없습니다.</p>
                                <button
                                  onClick={() => {
                                    setActiveMenuPickerFolderId(folder.id);
                                    setMenuPickerSearch("");
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] text-[var(--brand,#0d9488)] hover:underline font-semibold cursor-pointer"
                                >
                                  <Plus className="size-3" /> 관리자 메뉴 추가하기
                                </button>
                              </div>
                            ) : (
                              items.map((item) => {
                                const isCurrent = currentPath === item.href || activeScreen?.code === item.code;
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
                                      isItemOver ? "border-t-2 border-t-[var(--brand,#0d9488)] bg-teal-50" : ""
                                    } ${isItemDragged ? "opacity-40" : ""} ${
                                      isCurrent
                                        ? "bg-teal-50 border border-teal-300 text-[var(--brand,#0d9488)] font-bold shadow-2xs"
                                        : "hover:bg-teal-50/50 text-gray-700 hover:text-[var(--brand,#0d9488)]"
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
                                        onClick={() => handleSelectScreen(item.href)}
                                        className="flex items-center gap-1.5 flex-1 min-w-0 text-left cursor-pointer"
                                        title={item.title}
                                      >
                                        <Star className="size-3.5 fill-amber-400 text-amber-400 shrink-0" />
                                        <span className="truncate text-xs font-medium text-gray-700 group-hover/item:text-[var(--brand,#0d9488)]">{item.title}</span>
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
                                            else {
                                              const updated = displayFavorites.map(f => f.code === item.code ? { ...f, folderId: targetId } : f);
                                              setLocalFavorites(updated);
                                              try { localStorage.setItem("admin_favorite_screens", JSON.stringify(updated)); } catch {}
                                            }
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
                                        onClick={() => toggleFavorite(item)}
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
                          ? "bg-teal-100 ring-2 ring-[var(--brand,#0d9488)] ring-inset"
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
                        className="px-1.5 py-0.5 text-[var(--brand,#0d9488)] hover:bg-teal-100 rounded text-[10px] font-bold flex items-center gap-0.5 cursor-pointer border border-teal-200 bg-teal-50/50"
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
                          const isCurrent = currentPath === item.href || activeScreen?.code === item.code;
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
                                isItemOver ? "border-t-2 border-t-[var(--brand,#0d9488)] bg-teal-50" : ""
                              } ${isItemDragged ? "opacity-40" : ""} ${
                                isCurrent
                                  ? "bg-teal-50 border border-teal-300 text-[var(--brand,#0d9488)] font-bold shadow-2xs"
                                  : "hover:bg-teal-50/50 text-gray-700 hover:text-[var(--brand,#0d9488)]"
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
                                  onClick={() => handleSelectScreen(item.href)}
                                  className="flex items-center gap-1.5 flex-1 min-w-0 text-left cursor-pointer"
                                  title={item.title}
                                >
                                  <Star className="size-3.5 fill-amber-400 text-amber-400 shrink-0" />
                                  <span className="truncate text-xs font-medium text-gray-700 group-hover/unfiled:text-[var(--brand,#0d9488)]">{item.title}</span>
                                </button>
                              </div>

                              <div className="hidden group-hover/unfiled:flex items-center gap-1 shrink-0 ml-1">
                                {displayFolders.length > 0 && (
                                  <select
                                    value=""
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        if (onMoveFavoriteItem) onMoveFavoriteItem(item.code, e.target.value);
                                        else {
                                          const updated = displayFavorites.map(f => f.code === item.code ? { ...f, folderId: e.target.value } : f);
                                          setLocalFavorites(updated);
                                          try { localStorage.setItem("admin_favorite_screens", JSON.stringify(updated)); } catch {}
                                        }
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
                                  onClick={() => toggleFavorite(item)}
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
                        새 폴더를 만들어 자주 쓰는 관리자 메뉴를<br />폴더별로 체계적으로 등록해보세요.
                      </p>
                    </div>
                    <div className="flex flex-col gap-1.5 pt-1">
                      <button
                        onClick={() => {
                          setIsCreatingFolder(true);
                          setNewFolderName("");
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--brand,#0d9488)] text-white text-xs font-bold hover:opacity-90 transition-all shadow-xs cursor-pointer"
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

          {/* 6. 폴더에 관리자 프로그램 메뉴 추가 팝오버 / 모달 */}
          {activeMenuPickerFolderId !== null && (
            <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-2xs flex items-center justify-center p-3 animate-in fade-in duration-150">
              <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden flex flex-col max-h-[82vh] animate-in zoom-in-95 duration-150">
                {/* 모달 헤더 */}
                <div 
                  className="px-3.5 py-2.5 text-white flex items-center justify-between shrink-0 bg-[var(--brand,#0d9488)]"
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold truncate">
                    <FolderPlus className="size-4" />
                    <span className="truncate">
                      {activeMenuPickerFolderId === "ROOT"
                        ? "미분류에 관리자 메뉴 추가"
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
                      placeholder="관리자 화면명 또는 코드 검색..."
                      value={menuPickerSearch}
                      onChange={e => setMenuPickerSearch(e.target.value)}
                      autoFocus
                      className="w-full h-7 pl-8 pr-2 text-xs bg-white border border-gray-200 rounded focus:outline-none focus:border-[var(--brand,#0d9488)]"
                    />
                  </div>
                </div>

                {/* 추가 가능한 관리자 메뉴 리스트 */}
                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                  {ADMIN_AVAILABLE_SCREENS
                    .filter(m => 
                      !menuPickerSearch || 
                      m.title.toLowerCase().includes(menuPickerSearch.toLowerCase()) || 
                      m.code.toLowerCase().includes(menuPickerSearch.toLowerCase()) ||
                      m.category.toLowerCase().includes(menuPickerSearch.toLowerCase())
                    )
                    .map(menuItem => {
                      const currentItem = displayFavorites.find(f => f.code === menuItem.code || f.href === menuItem.href);
                      const isInThisFolder = currentItem && (
                        activeMenuPickerFolderId === "ROOT" ? !currentItem.folderId : currentItem.folderId === activeMenuPickerFolderId
                      );
                      const otherFolder = currentItem && currentItem.folderId && currentItem.folderId !== activeMenuPickerFolderId
                        ? displayFolders.find(f => f.id === currentItem.folderId)?.name
                        : (currentItem && !currentItem.folderId && activeMenuPickerFolderId !== "ROOT" ? "미분류" : null);

                      return (
                        <div
                          key={menuItem.code}
                          className="flex items-center justify-between p-2 rounded-lg hover:bg-teal-50/60 border border-transparent hover:border-teal-200 transition-colors"
                        >
                          <div className="flex-1 min-w-0 mr-2">
                            <div className="text-xs font-semibold text-gray-800 truncate flex items-center gap-1.5">
                              <FileText className="size-3 text-[var(--brand,#0d9488)] shrink-0" />
                              <span className="truncate">{menuItem.title}</span>
                            </div>
                            <div className="text-[10px] text-gray-400 flex items-center gap-1.5 mt-0.5 font-mono">
                              <span>{menuItem.code}</span>
                              {menuItem.category && (
                                <span className="text-teal-700 bg-teal-50 px-1 rounded font-sans">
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
                                  toggleFavorite(
                                    { code: menuItem.code, title: menuItem.title, href: menuItem.href },
                                    targetId
                                  );
                                }}
                                className="px-2 py-1 text-[11px] font-bold rounded bg-[var(--brand,#0d9488)] hover:opacity-90 text-white flex items-center gap-1 cursor-pointer transition-opacity shadow-2xs"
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
              isResizing ? "bg-[var(--brand)]" : "hover:bg-[var(--brand)]/30"
            }`}
            title="마우스로 드래그하여 메뉴 네비게이션 크기 변경 (220px ~ 600px)"
          >
            <div className={`w-[2px] h-8 rounded-full transition-colors ${
              isResizing ? "bg-white" : "bg-gray-300 group-hover:bg-[var(--brand)]"
            }`} />
          </div>
        </div>
      )}
    </div>
  );
}
