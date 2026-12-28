"use client";

import { useState, useMemo, useEffect } from "react";
import { ErpSidebar } from "./erp-sidebar";
import { ErpTabSheet } from "./erp-tab-sheet";
import { ProgramManagementScreen } from "./screens/program-management-screen";
import { NoticeScreen } from "./screens/notice-screen";
import { HomeScreen } from "./screens/home-screen";
import { ErpTab, AccessibleMenu, RecentScreenItem, FavoriteScreenItem, FavoriteFolder, TreeNode } from "./types";
import { IncomeStatementViewer } from "@/app/user-dashboard/settlement/income-statement/income-statement-viewer";
import { IncomeStatementForm } from "@/app/user-dashboard/settlement/income-statement-input/income-statement-form";
import { FinancialPositionForm } from "@/app/user-dashboard/settlement/financial-position-input/financial-position-form";
import {
  Stdcost0001Screen,
  Stdcost0002Screen,
  Stdcost0003Screen,
  Stdcost0004Screen,
  Stdcost0005Screen,
  Stdcost0006Screen,
  Stdcost0007Screen,
  Stdcost0008Screen,
  Stdcost0009Screen,
  Stdcost0010Screen,
  Stdcost0011Screen,
  Stdcost0012Screen,
  Stdcost0013Screen,
  Stdcost0014Screen,
  Stdcost0015Screen,
  Stdcost0016Screen,
} from "./screens/stdcost";
import {
  It0001Screen,
  It0002Screen,
  It0003Screen,
  It0004Screen,
  It0005Screen,
  It0006Screen,
} from "./screens/it";
import { Hr0000Screen, Hr0001Screen } from "./screens/hr";
import { GlobalAccessScreen } from "@/components/admin/screens/global-access-screen";
import { AiMailApprovalScreen } from "./screens/common/ai-mail-approval-screen";
import { Layers, FileSpreadsheet, X, Search, ShieldAlert, Lock, CheckCircle2, Star, Smartphone } from "lucide-react";
import {
  ErpSettingsModal,
  applyThemeToDocument,
  applyUiItemSettingsToDocument,
  loadLocalUiItemSettings,
  normalizeUiItemSettings,
  SkinThemeKey,
  UiItemSettings,
} from "./erp-settings-modal";
import { getPersonalUiItemSettings } from "@/app/actions/theme";
import { showConfirm } from "@/components/ui/confirm-modal";
import { normalizeProgramCode } from "@/lib/menu-tree";
import { useAdaptiveViewport } from "./adaptive";
import {
  MobileErpTopBar,
  MobileErpBottomNav,
  MobileErpSheetDrawer,
  type MobileSheetType,
} from "./mobile-erp-shell-bars";
import { AiChatbotWidget, triggerOpenAiChatbot } from "@/components/ai/ai-chatbot-widget";

type ErpWorkspaceProps = {
  user?: any;
  userName?: string;
  database?: string;
  databaseName?: string;
  isDevDb?: boolean;
  onLogout?: () => void;
  menus?: AccessibleMenu[];
  menuTree?: TreeNode[];
  canAccessAi?: boolean;
  initialIsMobile?: boolean;
  children?: React.ReactNode;
};

export function ErpWorkspace({
  user,
  userName = "사용자",
  database = "default",
  databaseName,
  isDevDb,
  onLogout,
  menus = [],
  menuTree = [],
  canAccessAi = false,
  initialIsMobile = false,
  children
}: ErpWorkspaceProps) {
  // 능동형 뷰포트 감지 (데스크톱 >= 768px vs 스마트폰 < 768px 및 수동 전환)
  const { isMobile, isNarrowScreen, setViewMode } = useAdaptiveViewport();
  const [mobileSheet, setMobileSheet] = useState<MobileSheetType>(null);

  // AppType 기반 메뉴 분리:
  // - 데스크톱: Web + Common 메뉴 트리 표시 (모바일 전용 제외)
  // - 스마트폰: Mobile + Common 메뉴 트리 표시
  const desktopMenuTree = useMemo(
    () => menuTree.filter((n) => n.appType !== "Mobile"),
    [menuTree]
  );
  const mobileMenuTree = useMemo(
    () => menuTree.filter((n) => n.appType === "Mobile" || n.appType === "Common"),
    [menuTree]
  );
  const desktopMenus = useMemo(
    () => menus.filter((m) => m.appType !== "Mobile"),
    [menus]
  );

  // 사용자가 접근 가능한 메뉴 코드 Set (다중 배치 MOB_ 코드 및 원천 프로그램 코드 모두 허용)
  const permittedCodeSet = useMemo(() => {
    const set = new Set<string>();
    for (const m of menus) {
      set.add(m.code);
      const norm = normalizeProgramCode(m.code, m.programCode);
      if (norm) set.add(norm);
    }
    set.add("HOME"); // 홈은 기본 허용
    set.add("SETTINGS"); // 설정은 기본 허용
    return set;
  }, [menus]);

  // 로그인 직후 초기 탭 구성: 항상 Home 화면만 첫 번째 기본 탭으로 시작
  const initialTabs = useMemo<ErpTab[]>(
    () => [
      {
        id: "tab-home",
        title: "Home",
        code: "HOME",
        closable: false,
      },
    ],
    []
  );

  const [tabs, setTabs] = useState<ErpTab[]>(initialTabs);
  const [activeTabId, setActiveTabId] = useState<string>("tab-home");
  const [isTabsHydrated, setIsTabsHydrated] = useState(false);
  const [isScreenPickerOpen, setIsScreenPickerOpen] = useState(false);

  const userKey = user?.id || user?.userId || userName;
  const tabsStorageKey = useMemo(
    () => `erp_tabs:${database}:${userKey}`,
    [database, userKey]
  );
  const activeTabStorageKey = useMemo(
    () => `erp_active_tab:${database}:${userKey}`,
    [database, userKey]
  );

  // 관리자 화면(admin_tabs)과 동일하게 열려 있던 탭 목록은 localStorage에 영구 보존하고,
  // 새로고침(F5) 시에는 직전 활성 탭(sessionStorage)까지 그대로 복원 (재로그인 시에는 Home 탭 활성화)
  useEffect(() => {
    try {
      const savedTabsRaw = localStorage.getItem(tabsStorageKey);
      const savedActiveId = sessionStorage.getItem(activeTabStorageKey);

      const restoredTabs: ErpTab[] = [
        {
          id: "tab-home",
          title: "Home",
          code: "HOME",
          closable: false,
        },
      ];
      const seenCodes = new Set<string>(["HOME"]);

      if (savedTabsRaw) {
        const parsedTabs = JSON.parse(savedTabsRaw) as ErpTab[];
        if (Array.isArray(parsedTabs)) {
          for (const t of parsedTabs) {
            if (!t || !t.code || seenCodes.has(t.code)) continue;
            const norm = normalizeProgramCode(t.code, t.programCode);
            if (permittedCodeSet.has(t.code) || (norm && permittedCodeSet.has(norm))) {
              restoredTabs.push({
                ...t,
                closable: t.code !== "HOME",
              });
              seenCodes.add(t.code);
            }
          }
        }
      }

      setTabs(restoredTabs);
      if (savedActiveId && restoredTabs.some((t) => t.id === savedActiveId)) {
        setActiveTabId(savedActiveId);
      } else {
        setActiveTabId("tab-home");
      }
    } catch {}
    setIsTabsHydrated(true);
  }, [tabsStorageKey, activeTabStorageKey, permittedCodeSet]);

  // 탭 열기/닫기 시 localStorage에 영구 저장, 탭 전환 시 sessionStorage에 현재 활성 탭 저장
  useEffect(() => {
    if (!isTabsHydrated) return;
    try {
      localStorage.setItem(tabsStorageKey, JSON.stringify(tabs));
      sessionStorage.setItem(activeTabStorageKey, activeTabId);
    } catch {}
  }, [isTabsHydrated, tabsStorageKey, activeTabStorageKey, tabs, activeTabId]);

  // 로그아웃 시 열린 탭 목록(localStorage)은 관리자 화면처럼 그대로 보존하고,
  // 다음 로그인 시 첫 화면만 Home으로 시작하도록 활성 탭 기록(sessionStorage)만 초기화
  const handleLogout = () => {
    try {
      sessionStorage.removeItem(activeTabStorageKey);
    } catch {}
    onLogout?.();
  };
  const [pickerSearch, setPickerSearch] = useState("");
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [currentSkin, setCurrentSkin] = useState<SkinThemeKey>("genuine");
  // 탭 클릭 시 사이드바를 슬림 바(60px)로 축소하기 위한 트리거
  const [sidebarCollapseTrigger, setSidebarCollapseTrigger] = useState(0);

  // 탭 클릭 핸들러 (탭 선택 및 사이드바 축소)
  const handleSelectTab = (tabId: string) => {
    setActiveTabId(tabId);
    setSidebarCollapseTrigger(prev => prev + 1);
  };

  // 로컬스토리지에 저장된 사용자 테마(Skin) 및 화면항목설정 로드 및 변경 감지
  useEffect(() => {
    try {
      const savedSkin = (localStorage.getItem("erp_skin") as SkinThemeKey) || "genuine";
      setCurrentSkin(savedSkin);
      applyThemeToDocument(savedSkin);
    } catch {}

    try {
      const localUi = loadLocalUiItemSettings(user?.id);
      applyUiItemSettingsToDocument(localUi, { userId: user?.id });
    } catch {}

    getPersonalUiItemSettings()
      .then((remote) => {
        if (remote) {
          const normalized = normalizeUiItemSettings(remote as Partial<UiItemSettings>);
          applyUiItemSettingsToDocument(normalized, { userId: user?.id });
        }
      })
      .catch(() => {});

    const handleSkinChanged = (e: any) => {
      if (e?.detail) {
        setCurrentSkin(e.detail as SkinThemeKey);
      }
    };
    window.addEventListener("erp-skin-changed", handleSkinChanged);
    return () => window.removeEventListener("erp-skin-changed", handleSkinChanged);
  }, []);

  const DEFAULT_FAVORITE_FOLDERS: FavoriteFolder[] = [
    { id: "fld-settle", name: "결산 및 재무관리", isOpen: true },
    { id: "fld-common", name: "공통 및 시스템", isOpen: true },
  ];

  const [recentScreens, setRecentScreens] = useState<RecentScreenItem[]>([]);
  const [favoriteScreens, setFavoriteScreens] = useState<FavoriteScreenItem[]>([]);
  const [favoriteFolders, setFavoriteFolders] = useState<FavoriteFolder[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => prev === msg ? null : prev);
    }, 2500);
  };

  const favoriteScreenCodes = useMemo(() => new Set(favoriteScreens.map(f => f.code)), [favoriteScreens]);

  const activeTab = tabs.find(t => t.id === activeTabId) || tabs[0];

  // 브라우저 탭 타이틀을 'DUKSAN Portal-열려 있는 화면명'으로 실시간 동기화
  useEffect(() => {
    if (activeTab?.title) {
      document.title = `DUKSAN Portal-${activeTab.title}`;
    }
  }, [activeTab?.title]);

  // 로컬 스토리지에서 최근 화면 및 즐겨찾기, 즐겨찾기 폴더 불러오기
  useEffect(() => {
    try {
      // 1. 폴더 목록 불러오기
      const savedFolders = localStorage.getItem("erp_favorite_folders");
      if (savedFolders) {
        try {
          const parsed = JSON.parse(savedFolders);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setFavoriteFolders(parsed);
          } else {
            setFavoriteFolders(DEFAULT_FAVORITE_FOLDERS);
            localStorage.setItem("erp_favorite_folders", JSON.stringify(DEFAULT_FAVORITE_FOLDERS));
          }
        } catch {
          setFavoriteFolders(DEFAULT_FAVORITE_FOLDERS);
        }
      } else {
        setFavoriteFolders(DEFAULT_FAVORITE_FOLDERS);
        try {
          localStorage.setItem("erp_favorite_folders", JSON.stringify(DEFAULT_FAVORITE_FOLDERS));
        } catch {}
      }

      // 2. 즐겨찾기 화면 목록 불러오기 (최초 방문 시 기본 화면을 기본 폴더에 매핑)
      const savedFavorites = localStorage.getItem("erp_favorite_screens");
      if (savedFavorites) {
        setFavoriteScreens(JSON.parse(savedFavorites));
      } else {
        const defaults: FavoriteScreenItem[] = [];
        if (permittedCodeSet.has("SIDE_SUB_INCOME_STATEMENT") || permittedCodeSet.has("P_FIN_INC_01")) {
          defaults.push({ code: "SIDE_SUB_INCOME_STATEMENT", title: "손익계산서 조회", folderId: "fld-settle" });
        }
        if (permittedCodeSet.has("SIDE_SUB_INCOME_STATEMENT_INPUT") || permittedCodeSet.has("P_FIN_INC_02")) {
          defaults.push({ code: "SIDE_SUB_INCOME_STATEMENT_INPUT", title: "손익계산서 입력", folderId: "fld-settle" });
        }
        if (permittedCodeSet.has("P_NOTICE_01")) {
          defaults.push({ code: "P_NOTICE_01", title: "공지사항_duksan", folderId: "fld-common" });
        }
        if (permittedCodeSet.has("SIDE_SUB_BALANCE_SHEET") || permittedCodeSet.has("P_FIN_POS_01")) {
          defaults.push({ code: "SIDE_SUB_BALANCE_SHEET", title: "재무상태표 조회", folderId: "fld-settle" });
        }
        if (defaults.length > 0) {
          setFavoriteScreens(defaults);
          try {
            localStorage.setItem("erp_favorite_screens", JSON.stringify(defaults));
          } catch {}
        }
      }

      // 3. 최근 화면 불러오기
      const savedRecent = localStorage.getItem("erp_recent_screens");
      if (savedRecent) {
        setRecentScreens(JSON.parse(savedRecent));
      }
    } catch {}
  }, [permittedCodeSet]);

  // 활성 탭 방문 시 최근 화면에 자동 기록 (탭 전환, 화면 열기 연동, 홈 대시보드는 제외)
  useEffect(() => {
    if (!activeTab || !activeTab.code || activeTab.code === "HOME") return;

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    let maxLimit = 50;
    try {
      const savedCount = localStorage.getItem("erp_recent_count");
      if (savedCount) {
        const num = parseInt(savedCount, 10);
        if (!isNaN(num) && num > 0) maxLimit = num;
      }
    } catch {}

    setRecentScreens(prev => {
      let currentList = prev;
      if (currentList.length === 0) {
        try {
          const saved = localStorage.getItem("erp_recent_screens");
          if (saved) currentList = JSON.parse(saved);
        } catch {}
      }

      const filtered = currentList.filter(item => item.code !== activeTab.code);
      const updated: RecentScreenItem[] = [
        {
          code: activeTab.code,
          title: activeTab.title,
          visitedAt: timeStr,
          path: activeTab.path || undefined,
        },
        ...filtered,
      ].slice(0, maxLimit);

      try {
        localStorage.setItem("erp_recent_screens", JSON.stringify(updated));
      } catch {}

      // React 렌더링 사이클과 충돌하지 않도록 다음 틱으로 안전하게 비동기 전송
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("erp_recent_screens_changed", { detail: updated }));
      }, 0);

      return updated;
    });
  }, [activeTab?.id, activeTab?.code, activeTab?.title, activeTab?.path]);

  // 탭 열기 (기존 탭이 있으면 활성화, 없으면 새로 추가)
  const handleOpenScreen = (code: string, title: string, path?: string | null) => {
    if (code === "SETTINGS") {
      setIsSettingsModalOpen(true);
      return;
    }

    const existing = tabs.find(t => t.code === code);
    if (existing) {
      setActiveTabId(existing.id);
    } else {
      const newTab: ErpTab = {
        id: `tab-${Date.now()}`,
        title,
        code,
        path: path || undefined,
        closable: code !== "HOME",
      };
      setTabs([...tabs, newTab]);
      setActiveTabId(newTab.id);
    }

    setIsScreenPickerOpen(false);
    setSidebarCollapseTrigger(prev => prev + 1);
  };

  // 최근 화면 개별 삭제
  const handleRemoveRecentScreen = (code: string) => {
    setRecentScreens(prev => {
      const updated = prev.filter(r => r.code !== code);
      try {
        localStorage.setItem("erp_recent_screens", JSON.stringify(updated));
      } catch {}
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("erp_recent_screens_changed", { detail: updated }));
      }, 0);
      return updated;
    });
  };

  // 최근 화면 전체 비우기
  const handleClearRecentScreens = () => {
    setRecentScreens([]);
    try {
      localStorage.removeItem("erp_recent_screens");
    } catch {}
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent("erp_recent_screens_changed", { detail: [] }));
    }, 0);
  };

  // 탭 닫기
  const handleCloseTab = (tabId: string) => {
    if (tabs.length <= 1) return;
    const tabIndex = tabs.findIndex(t => t.id === tabId);
    const newTabs = tabs.filter(t => t.id !== tabId);
    setTabs(newTabs);

    if (activeTabId === tabId) {
      const nextActive = newTabs[Math.max(0, tabIndex - 1)];
      if (nextActive) setActiveTabId(nextActive.id);
    }
  };

  // 모든 탭 닫기 (Home 제외)
  const handleCloseAllTabs = () => {
    const homeTab = tabs.find(t => t.code === "HOME") || {
      id: "tab-home",
      title: "Home",
      code: "HOME",
      closable: false
    };
    setTabs([homeTab]);
    setActiveTabId(homeTab.id);
  };

  // 다른 탭 닫기 (Home 탭은 항상 유지)
  const handleCloseOtherTabs = (tabId: string) => {
    const target = tabs.find(t => t.id === tabId);
    if (!target) return;
    if (target.code === "HOME") {
      setTabs([target]);
      setActiveTabId(target.id);
      return;
    }
    const homeTab = tabs.find(t => t.code === "HOME") || {
      id: "tab-home",
      title: "Home",
      code: "HOME",
      closable: false,
    };
    setTabs([homeTab, target]);
    setActiveTabId(target.id);
  };

  // 1. 폴더 생성
  const handleCreateFolder = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const newFolder: FavoriteFolder = {
      id: `fld_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      name: trimmed,
      isOpen: true,
    };
    setFavoriteFolders(prev => {
      const next = [...prev, newFolder];
      try {
        localStorage.setItem("erp_favorite_folders", JSON.stringify(next));
      } catch {}
      return next;
    });
    showToast(`📁 '${trimmed}' 폴더가 생성되었습니다.`);
  };

  // 2. 폴더명 변경
  const handleRenameFolder = (folderId: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setFavoriteFolders(prev => {
      const next = prev.map(f => f.id === folderId ? { ...f, name: trimmed } : f);
      try {
        localStorage.setItem("erp_favorite_folders", JSON.stringify(next));
      } catch {}
      return next;
    });
    showToast(`폴더명이 '${trimmed}'(으)로 변경되었습니다.`);
  };

  // 3. 폴더 삭제 (내부 항목은 미분류로 안전 이동)
  const handleDeleteFolder = (folderId: string) => {
    const target = favoriteFolders.find(f => f.id === folderId);
    const folderName = target ? target.name : "폴더";
    setFavoriteFolders(prev => {
      const next = prev.filter(f => f.id !== folderId);
      try {
        localStorage.setItem("erp_favorite_folders", JSON.stringify(next));
      } catch {}
      return next;
    });
    setFavoriteScreens(prev => {
      const next = prev.map(item => item.folderId === folderId ? { ...item, folderId: null } : item);
      try {
        localStorage.setItem("erp_favorite_screens", JSON.stringify(next));
      } catch {}
      return next;
    });
    showToast(`'${folderName}' 폴더가 삭제되었습니다. (항목은 미분류로 유지)`);
  };

  // 4. 폴더 접기/펼치기 토글
  const handleToggleFolderOpen = (folderId: string) => {
    setFavoriteFolders(prev => {
      const next = prev.map(f => f.id === folderId ? { ...f, isOpen: !f.isOpen } : f);
      try {
        localStorage.setItem("erp_favorite_folders", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // 5. 항목 폴더 이동
  const handleMoveFavoriteItem = (code: string, targetFolderId: string | null) => {
    setFavoriteScreens(prev => {
      const next = prev.map(item => item.code === code ? { ...item, folderId: targetFolderId } : item);
      try {
        localStorage.setItem("erp_favorite_screens", JSON.stringify(next));
      } catch {}
      return next;
    });
    const targetFolderName = targetFolderId ? favoriteFolders.find(f => f.id === targetFolderId)?.name : "미분류";
    showToast(`해당 프로그램이 '${targetFolderName}'(으)로 이동되었습니다.`);
  };

  // 6. 특정 폴더에 프로그램 메뉴 추가 (또는 변경)
  const handleAddMenuToFolder = (code: string, folderId: string | null, customTitle?: string) => {
    const screenTitle = 
      (customTitle && customTitle !== "현재 화면") 
        ? customTitle 
        : tabs.find(t => t.code === code)?.title 
        || menus.find(m => m.code === code)?.name 
        || code;
    const screenPath = 
      tabs.find(t => t.code === code)?.path 
      || menus.find(m => m.code === code)?.path 
      || undefined;
    const folderName = folderId ? favoriteFolders.find(f => f.id === folderId)?.name : "미분류";

    setFavoriteScreens(prev => {
      const existsIndex = prev.findIndex(p => p.code === code);
      let next: FavoriteScreenItem[];
      if (existsIndex >= 0) {
        next = prev.map((p, idx) => idx === existsIndex ? { ...p, folderId, title: screenTitle, path: screenPath || p.path } : p);
      } else {
        next = [...prev, { code, title: screenTitle, path: screenPath, folderId }];
      }
      try {
        localStorage.setItem("erp_favorite_screens", JSON.stringify(next));
      } catch {}
      return next;
    });
    showToast(`⭐ '${screenTitle}'이(가) '${folderName}'에 추가되었습니다.`);
  };

  // 7. 폴더 순서 변경 (드래그 앤 드롭)
  const handleReorderFolders = (newFolders: FavoriteFolder[]) => {
    setFavoriteFolders(newFolders);
    try {
      localStorage.setItem("erp_favorite_folders", JSON.stringify(newFolders));
    } catch {}
  };

  // 8. 즐겨찾기 항목 순서 및 폴더 변경 (드래그 앤 드롭)
  const handleReorderFavorites = (newFavorites: FavoriteScreenItem[]) => {
    setFavoriteScreens(newFavorites);
    try {
      localStorage.setItem("erp_favorite_screens", JSON.stringify(newFavorites));
    } catch {}
  };

  // 즐겨찾기 토글 (토스트 안내 및 로컬스토리지 동기화)
  const handleToggleFavorite = (code: string, customTitle?: string, targetFolderId?: string | null) => {
    setFavoriteScreens(prev => {
      const exists = prev.some(p => p.code === code);
      let next: FavoriteScreenItem[];
      const screenTitle = 
        (customTitle && customTitle !== "현재 화면") 
          ? customTitle 
          : tabs.find(t => t.code === code)?.title 
          || menus.find(m => m.code === code)?.name 
          || code;

      if (exists && targetFolderId === undefined) {
        next = prev.filter(p => p.code !== code);
        showToast(`'${screenTitle}' 즐겨찾기에서 해제되었습니다.`);
      } else if (exists && targetFolderId !== undefined) {
        next = prev.map(p => p.code === code ? { ...p, folderId: targetFolderId } : p);
        const folderName = targetFolderId ? favoriteFolders.find(f => f.id === targetFolderId)?.name : "미분류";
        showToast(`'${screenTitle}' 화면의 폴더가 '${folderName}'(으)로 변경되었습니다.`);
      } else {
        const screenPath = 
          tabs.find(t => t.code === code)?.path 
          || menus.find(m => m.code === code)?.path 
          || undefined;
        next = [...prev, { code, title: screenTitle, path: screenPath, folderId: targetFolderId || null }];
        const folderName = targetFolderId ? favoriteFolders.find(f => f.id === targetFolderId)?.name : null;
        showToast(
          folderName 
            ? `⭐ '${screenTitle}'이(가) '${folderName}' 폴더에 등록되었습니다.`
            : `⭐ '${screenTitle}' 즐겨찾기에 등록되었습니다.`
        );
      }
      try {
        localStorage.setItem("erp_favorite_screens", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // 즐겨찾기 전체 비우기
  const handleClearFavoriteScreens = async () => {
    const ok = await showConfirm({
      title: "즐겨찾기 초기화",
      message: "즐겨찾기 목록과 폴더를 모두 비우시겠습니까?",
      confirmText: "초기화",
      variant: "danger",
    });
    if (ok) {
      setFavoriteScreens([]);
      setFavoriteFolders([]);
      try {
        localStorage.setItem("erp_favorite_screens", JSON.stringify([]));
        localStorage.setItem("erp_favorite_folders", JSON.stringify([]));
      } catch {}
      showToast("즐겨찾기 목록이 모두 비워졌습니다.");
    }
  };

  // 권한이 부여된 화면 목록 (모달용)
  const availableScreens = useMemo(() => {
    const list = [
      { code: "HOME", title: "Home", category: "공통" },
      ...menus.map(m => ({
        code: m.code,
        title: m.name,
        category: m.type.includes("TOP") ? "경영정보" : "재무/시스템",
      }))
    ];
    return list;
  }, [menus]);

  // AI 챗봇에 전달할 현재 사용자의 허용 화면 요약 목록
  const aiPermittedScreens = useMemo(
    () =>
      menus.map((m) => ({
        code: m.code,
        name: m.name,
        category:
          [m.functionName, m.processName].filter(Boolean).join(" > ") || undefined,
      })),
    [menus]
  );

  // 활성 탭에 대한 권한 검사
  const isCurrentScreenPermitted = activeTab ? permittedCodeSet.has(activeTab.code) : true;

  return (
    <div 
      className={`flex ${isMobile ? "flex-col" : "flex-row"} h-full w-full max-w-full min-h-0 min-w-0 overflow-hidden font-sans transition-colors`}
      style={{ 
        backgroundColor: "var(--erp-content-bg, #ffffff)", 
        color: "var(--foreground, #211f1c)" 
      }}
    >
      {/* [데스크톱 전용] 1. Left Slim Lavender Sidebar (AppType: Web / Common 메뉴 전달) */}
      {!isMobile && (
        <ErpSidebar
          activeScreenCode={activeTab?.code || ""}
          activeScreenTitle={activeTab?.title || ""}
          onOpenScreen={handleOpenScreen}
          recentScreens={recentScreens}
          favoriteScreens={favoriteScreens}
          favoriteFolders={favoriteFolders}
          onCreateFolder={handleCreateFolder}
          onRenameFolder={handleRenameFolder}
          onDeleteFolder={handleDeleteFolder}
          onToggleFolderOpen={handleToggleFolderOpen}
          onMoveFavoriteItem={handleMoveFavoriteItem}
          onAddMenuToFolder={handleAddMenuToFolder}
          onReorderFolders={handleReorderFolders}
          onReorderFavorites={handleReorderFavorites}
          onToggleFavorite={handleToggleFavorite}
          onRemoveRecentScreen={handleRemoveRecentScreen}
          onClearRecentScreens={handleClearRecentScreens}
          onClearFavoriteScreens={handleClearFavoriteScreens}
          onLogout={handleLogout}
          menus={desktopMenus}
          menuTree={desktopMenuTree}
          onOpenSettings={() => setIsSettingsModalOpen(true)}
          collapseTrigger={sidebarCollapseTrigger}
        />
      )}

      {/* 2. Main Workspace Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full overflow-hidden">
        {/* [스마트폰 전용] 상단 슬림 모바일 헤더 바 */}
        {isMobile ? (
          <MobileErpTopBar
            activeTab={activeTab}
            tabsCount={tabs.length}
            databaseName={databaseName || user?.databaseName || (database === "db2" ? "보조 DB" : "덕산 포탈")}
            isFavorite={Boolean(activeTab && favoriteScreenCodes.has(activeTab.code))}
            onToggleFavorite={() => {
              if (activeTab && activeTab.code !== "HOME") {
                handleToggleFavorite(activeTab.code, activeTab.title);
              }
            }}
            onGoHome={() => handleOpenScreen("HOME", "Home")}
            onOpenSheet={(s) => setMobileSheet(s)}
            onSwitchToDesktopMode={() => setViewMode("desktop")}
          />
        ) : (
          /* [데스크톱 전용] Top Tab Sheet Header */
          <ErpTabSheet
            tabs={tabs}
            activeTabId={activeTabId}
            onSelectTab={handleSelectTab}
            onCloseTab={(id) => {
              handleCloseTab(id);
              setSidebarCollapseTrigger(prev => prev + 1);
            }}
            onCloseAllTabs={() => {
              handleCloseAllTabs();
              setSidebarCollapseTrigger(prev => prev + 1);
            }}
            onCloseOtherTabs={(id) => {
              handleCloseOtherTabs(id);
              setSidebarCollapseTrigger(prev => prev + 1);
            }}
            onAddNewTab={() => setIsScreenPickerOpen(true)}
            database={database}
            databaseName={databaseName || user?.databaseName}
            isDevDb={isDevDb}
            userName={userName}
            favoriteScreenCodes={favoriteScreenCodes}
            onToggleFavorite={handleToggleFavorite}
            onSwitchToMobileMode={() => setViewMode("mobile")}
            isForcedDesktopOnMobile={isNarrowScreen && !isMobile}
            canAccessAi={canAccessAi}
            onOpenAiChat={triggerOpenAiChatbot}
          />
        )}

        {/* Active Tab Screen Content - 모든 탭을 DOM에 유지하여 데스크톱↔모바일 전환 및 탭 전환 시 작업 내용 100% 보존 */}
        <div 
          className="flex-1 min-w-0 min-h-0 overflow-hidden relative transition-colors"
          style={{ backgroundColor: "var(--erp-content-bg, #ffffff)" }}
        >
          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            const effCode = normalizeProgramCode(tab.code, tab.programCode);
            const isPermitted =
              permittedCodeSet.has(tab.code) || permittedCodeSet.has(effCode);
            const isStdCost0001 =
              effCode === "STDCOST_0001" ||
              effCode === "PGM_STDCOST_0001" ||
              Boolean(tab.path?.includes("stdcost-0001"));
            const isStdCost0002 =
              effCode === "STDCOST_0002" ||
              effCode === "PGM_STDCOST_0002" ||
              Boolean(tab.path?.includes("stdcost-0002"));
            const isStdCost0003 =
              effCode === "STDCOST_0003" ||
              effCode === "PGM_STDCOST_0003" ||
              Boolean(tab.path?.includes("stdcost-0003"));
            const isStdCost0004 =
              effCode === "STDCOST_0004" ||
              effCode === "PGM_STDCOST_0004" ||
              Boolean(tab.path?.includes("stdcost-0004"));
            const isStdCost0005 =
              effCode === "STDCOST_0005" ||
              effCode === "PGM_STDCOST_0005" ||
              Boolean(tab.path?.includes("stdcost-0005")) ||
              Boolean(tab.title?.includes("duksan_TDAItem"));
            const isStdCost0006 =
              effCode === "STDCOST_0006" ||
              effCode === "PGM_STDCOST_0006" ||
              Boolean(tab.path?.includes("stdcost-0006")) ||
              Boolean(tab.title?.includes("구매외주"));
            const isStdCost0007 =
              effCode === "STDCOST_0007" ||
              effCode === "PGM_STDCOST_0007" ||
              Boolean(tab.path?.includes("stdcost-0007")) ||
              Boolean(tab.title?.includes("생산 자재"));
            const isStdCost0008 =
              effCode === "STDCOST_0008" ||
              effCode === "PGM_STDCOST_0008" ||
              Boolean(tab.path?.includes("stdcost-0008")) ||
              Boolean(tab.title?.includes("생산 실적")) ||
              Boolean(tab.title?.includes("생산실적"));
            const isStdCost0009 =
              effCode === "STDCOST_0009" ||
              effCode === "PGM_STDCOST_0009" ||
              Boolean(tab.path?.includes("stdcost-0009")) ||
              Boolean(tab.title?.includes("계정별 원가")) ||
              Boolean(tab.title?.includes("제품별 계정별"));
            const isStdCost0010 =
              effCode === "STDCOST_0010" ||
              effCode === "PGM_STDCOST_0010" ||
              Boolean(tab.path?.includes("stdcost-0010")) ||
              Boolean(tab.title?.includes("실제원가(제품별)")) ||
              Boolean(tab.title?.includes("제품별제조원가"));
            const isStdCost0011 =
              effCode === "STDCOST_0011" ||
              effCode === "PGM_STDCOST_0011" ||
              Boolean(tab.path?.includes("stdcost-0011")) ||
              Boolean(tab.title?.includes("ERP BOM 조회"));
            const isStdCost0012 =
              effCode === "STDCOST_0012" ||
              effCode === "PGM_STDCOST_0012" ||
              Boolean(tab.path?.includes("stdcost-0012")) ||
              Boolean(tab.title?.includes("BOM역전개"));
            const isStdCost0013 =
              effCode === "STDCOST_0013" ||
              effCode === "PGM_STDCOST_0013" ||
              Boolean(tab.path?.includes("stdcost-0013")) ||
              Boolean(tab.title?.includes("수입원가"));
            const isStdCost0014 =
              effCode === "STDCOST_0014" ||
              effCode === "PGM_STDCOST_0014" ||
              Boolean(tab.path?.includes("stdcost-0014")) ||
              Boolean(tab.title?.includes("소모원가"));
            const isStdCost0015 =
              effCode === "STDCOST_0015" ||
              effCode === "PGM_STDCOST_0015" ||
              Boolean(tab.path?.includes("stdcost-0015")) ||
              Boolean(tab.title?.includes("제품별 공정별")) ||
              Boolean(tab.title?.includes("제품별공정별"));
            const isStdCost0016 =
              effCode === "STDCOST_0016" ||
              effCode === "PGM_STDCOST_0016" ||
              Boolean(tab.path?.includes("stdcost-0016")) ||
              Boolean(tab.title?.includes("가동율"));
            const isAnyStdCost =
              isStdCost0001 ||
              isStdCost0002 ||
              isStdCost0003 ||
              isStdCost0004 ||
              isStdCost0005 ||
              isStdCost0006 ||
              isStdCost0007 ||
              isStdCost0008 ||
              isStdCost0009 ||
              isStdCost0010 ||
              isStdCost0011 ||
              isStdCost0012 ||
              isStdCost0013 ||
              isStdCost0014 ||
              isStdCost0015 ||
              isStdCost0016;
            const isIt0001 =
              effCode === "IT_0001" ||
              effCode === "PGM_IT_0001" ||
              Boolean(tab.path?.includes("it-0001"));
            const isIt0002 =
              effCode === "IT_0002" ||
              effCode === "PGM_IT_0002" ||
              Boolean(tab.path?.includes("it-0002"));
            const isIt0003 =
              effCode === "IT_0003" ||
              effCode === "PGM_IT_0003" ||
              Boolean(tab.path?.includes("it-0003"));
            const isIt0004 =
              effCode === "IT_0004" ||
              effCode === "PGM_IT_0004" ||
              Boolean(tab.path?.includes("it-0004"));
            const isIt0005 =
              effCode === "IT_0005" ||
              effCode === "PGM_IT_0005" ||
              Boolean(tab.path?.includes("it-0005"));
            const isIt0006 =
              effCode === "IT_0006" ||
              effCode === "PGM_IT_0006" ||
              Boolean(tab.path?.includes("it-0006"));
            const isAnyIt = isIt0001 || isIt0002 || isIt0003 || isIt0004 || isIt0005 || isIt0006;
            const isHr0000 =
              effCode === "HR_0000" ||
              effCode === "PGM_HR_0000" ||
              Boolean(tab.path?.includes("hr-0000"));
            const isHr0001 =
              effCode === "HR_0001" ||
              effCode === "PGM_HR_0001" ||
              Boolean(tab.path?.includes("hr-0001"));
            const isAiMail0001 =
              effCode === "MAIL_0001" ||
              effCode === "PGM_MAIL_0001" ||
              Boolean(tab.path?.includes("ai-mail"));

            return (
              <div
                key={tab.id}
                data-screen-code={effCode || tab.code}
                className={`h-full w-full ${isMobile ? "overflow-y-auto overflow-x-hidden" : "overflow-hidden"}`}
                style={{ display: isActive ? "block" : "none" }}
              >
                {!isPermitted ? (
                  <div className="h-full flex items-center justify-center p-4 md:p-8 bg-gray-50">
                    <div className="bg-white p-6 md:p-8 rounded-xl border border-rose-200 shadow-md text-center max-w-md space-y-4">
                      <div className="size-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto border border-rose-200">
                        <ShieldAlert className="size-6" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-gray-900">화면 접근 권한 없음 (403 Forbidden)</h3>
                        <p className="text-xs text-gray-500 mt-1.5 leading-relaxed">
                          현재 로그인한 계정은 <strong>[{tab.title}]</strong> 화면에 대한 접근 권한이 부여되지 않았습니다.
                        </p>
                      </div>
                      <div className="bg-gray-50 rounded-lg p-3 text-[11px] text-gray-600 text-left border border-gray-100">
                        <div>• 사용자: <span className="font-semibold text-gray-800">{userName}</span></div>
                        <div>• 대상 화면 코드: <span className="font-mono text-purple-600 font-bold">{tab.code}</span></div>
                        <div>• 문의: 관리자 포털(<span className="font-mono text-purple-600">:3001</span>)에서 메뉴 권한을 설정하세요.</div>
                      </div>
                      <button
                        onClick={() => handleCloseTab(tab.id)}
                        className="px-4 py-2 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700 transition-colors w-full"
                      >
                        현재 탭 닫기
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* 프로그램명 수정 화면 */}
                    {effCode === "PRG_SYS_001" && <ProgramManagementScreen menus={menus} />}

                    {/* 시스템 정의 코드 화면 — 관리자 콘솔(:3001) 완전 전용 차단 안내 */}
                    {(effCode === "SYS_CODE_001" ||
                      effCode === "PGM_SYS_CODE_001" ||
                      tab.path?.includes("system-codes") ||
                      tab.title.includes("시스템 정의 코드")) && (
                      <div className="h-full flex items-center justify-center p-4 md:p-8 bg-gray-50">
                        <div className="bg-white p-6 md:p-8 rounded-xl border border-rose-200 shadow-md text-center max-w-md space-y-4">
                          <div className="size-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto border border-rose-200">
                            <Lock className="size-6" />
                          </div>
                          <div>
                            <h3 className="text-base font-bold text-gray-900">
                              관리자 콘솔(:3001) 전용 기능
                            </h3>
                            <p className="text-xs text-gray-500 mt-1.5 leading-relaxed">
                              <strong>[시스템 정의 코드]</strong>는 사용자 포털(:3000)에서 조회 및 수정할 수 없으며, 시스템 관리자 콘솔(<span className="font-mono text-purple-600">:3001</span>)에서만 접근할 수 있습니다.
                            </p>
                          </div>
                          <button
                            onClick={() => handleCloseTab(tab.id)}
                            className="px-4 py-2 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700 transition-colors w-full cursor-pointer"
                          >
                            현재 탭 닫기
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 공지사항 화면 */}
                    {effCode === "P_NOTICE_01" && <NoticeScreen />}

                    {/* 홈 대시보드 화면 */}
                    {effCode === "HOME" && (
                      <HomeScreen 
                        onOpenTab={handleOpenScreen} 
                        userName={userName} 
                        recentScreens={recentScreens}
                        onClearRecentScreens={handleClearRecentScreens}
                        menus={menus}
                        mobileMenuTree={mobileMenuTree}
                      />
                    )}

                    {/* 손익계산서 조회 화면 */}
                    {(effCode === "SIDE_SUB_INCOME_STATEMENT" || effCode === "P_FIN_INC_01") && (
                      <div className="h-full overflow-y-auto p-3 md:p-6 bg-gray-50">
                        <div className="max-w-7xl mx-auto space-y-3 md:space-y-4">
                          <div className="flex items-center justify-between border-b pb-2.5 md:pb-3">
                            <div>
                              <h2 className="text-base md:text-xl font-bold text-gray-900">손익계산서 조회</h2>
                              <p className="text-[11px] md:text-xs text-gray-500">연도별/월별 매출 및 영업이익 추이와 YoY 비교</p>
                            </div>
                          </div>
                          <IncomeStatementViewer />
                        </div>
                      </div>
                    )}

                    {/* 손익계산서 입력 화면 (작업 내용 유지) */}
                    {(effCode === "SIDE_SUB_INCOME_STATEMENT_INPUT" || effCode === "P_FIN_INC_02" || tab.title.includes("손익계산서 입력") || tab.title.includes("손익계산서 등록")) && (
                      <div className="h-full overflow-y-auto p-3 md:p-6 bg-gray-50">
                        <div className="max-w-7xl mx-auto space-y-4">
                          <IncomeStatementForm />
                        </div>
                      </div>
                    )}

                    {/* 재무상태표 조회 화면 */}
                    {(effCode === "SIDE_SUB_BALANCE_SHEET" || effCode === "P_FIN_POS_01") && (
                      <div className="h-full flex items-center justify-center p-4 md:p-8 bg-gray-50">
                        <div className="bg-white p-6 md:p-8 rounded-xl border border-gray-200 shadow-sm text-center max-w-md space-y-3">
                          <div className="p-3 bg-purple-50 text-[#7c4dff] rounded-full w-12 h-12 flex items-center justify-center mx-auto">
                            <FileSpreadsheet className="size-6" />
                          </div>
                          <h3 className="text-lg font-bold text-gray-900">월별 재무상태표</h3>
                          <p className="text-xs text-gray-500">
                            수평식 대차대조표(자산 vs 부채/자본) 및 대사 검증 시트입니다.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* 재무상태표 입력 화면 (작업 내용 유지) */}
                    {(effCode === "SIDE_SUB_FINANCIAL_POSITION_INPUT" || effCode === "P_FIN_POS_02" || tab.title.includes("재무상태표 입력") || tab.title.includes("재무상태표 등록")) && (
                      <div className="h-full overflow-y-auto p-3 md:p-6 bg-gray-50">
                        <div className="max-w-7xl mx-auto space-y-4">
                          <FinancialPositionForm />
                        </div>
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0001] 표준원가 버전 및 단가/임율 관리 화면 */}
                    {isStdCost0001 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0001Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0002] 표준 BOM 및 공정/외주 기준 관리 화면 */}
                    {isStdCost0002 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0002Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0003] 표준원가 적상(배치) 및 원가명세서 조회 화면 */}
                    {isStdCost0003 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0003Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0004] 표준원가 대 실제원가 차이분석 화면 */}
                    {isStdCost0004 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0004Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0005] ERP 품목 마스터 조회 (duksan_TDAItem) 화면 */}
                    {isStdCost0005 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0005Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0006] ERP 구매외주 입고정산 단가 조회 (_SPUDelvInBuyingAccQuery) 화면 */}
                    {isStdCost0006 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0006Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0007] ERP 생산 자재 투입 조회 (duksan_SPDSFCMatInputListQuery) 화면 */}
                    {isStdCost0007 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0007Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0008] ERP 생산 실적 조회 (_SPDSFCWorkReportQuery) 화면 */}
                    {isStdCost0008 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0008Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0009] ERP 제품별 계정별 원가 조회 (_SESMZItemListQuery) 화면 */}
                    {isStdCost0009 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0009Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0010] ERP 실제원가(제품별) 조회 (_SESMCProdFGoodCostQuery) 화면 */}
                    {isStdCost0010 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0010Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0011] ERP BOM 조회 (_SPDBOMListQuery / _SPDBOMTreeQuery) 화면 */}
                    {isStdCost0011 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0011Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0012] ERP BOM역전개 조회 (_SPDReversBOMQuery) 화면 */}
                    {isStdCost0012 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0012Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0013] ERP 수입원가 조회 (_SSLImpDelvMasterQuery / SheetQuery / CostDivQuery) 화면 */}
                    {isStdCost0013 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0013Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0014] ERP 원재료 소모원가 조회 (_SESMCProdMatInputQuery) 화면 */}
                    {isStdCost0014 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0014Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0015] ERP 실제원가(제품별 공정별) 조회 (_SESMCProdFGoodCostForProcMngQuery) 화면 */}
                    {isStdCost0015 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0015Screen />
                      </div>
                    )}

                    {/* [표준원가 STDCOST_0016] ERP 생산 가동율 조회 (duksan_SPDSFCWorkReportQuery + _SPDSFCWorkReportPharmQueryStatus2) 화면 */}
                    {isStdCost0016 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Stdcost0016Screen />
                      </div>
                    )}

                    {/* [IT관리 IT_0001] IT 통합 현황 및 변경이력 (IT팀 전용) */}
                    {isIt0001 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <It0001Screen onOpenScreen={handleOpenScreen} />
                      </div>
                    )}

                    {/* [IT관리 IT_0002] IP · 서버 · 내선 통합 관리 (IT팀 전용) */}
                    {isIt0002 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <It0002Screen />
                      </div>
                    )}

                    {/* [IT관리 IT_0003] SW 라이선스 · 구매 · 계정 관리 (IT팀 전용) */}
                    {isIt0003 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <It0003Screen />
                      </div>
                    )}

                    {/* [IT관리 IT_0004] IT 장비 · PC · 프린터 · 모바일 관리 (IT팀 전용) */}
                    {isIt0004 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <It0004Screen />
                      </div>
                    )}

                    {/* [IT관리 IT_0005] IT 문서 · 매뉴얼 · 계약 · 자료실 (IT팀 전용) */}
                    {isIt0005 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <It0005Screen />
                      </div>
                    )}

                    {/* [IT관리 IT_0006] IT팀 업무일지 (IT팀 전용) */}
                    {isIt0006 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <It0006Screen />
                      </div>
                    )}

                    {/* [인사관리 HR_0000] 직무 입력 설정 (L1~L10 직무 트리 · 부서/TF 권한 부여 및 이관) */}
                    {isHr0000 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Hr0000Screen />
                      </div>
                    )}

                    {/* [인사관리 HR_0001] 직무조사 · 인사평가 (직무 → 부서 → 사람) */}
                    {isHr0001 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <Hr0001Screen />
                      </div>
                    )}

                    {/* [시스템 SYS_GLOBAL_ACCESS] 덕산 글로벌 포털 서비스 접근 권한 관리 */}
                    {(effCode === "SYS_GLOBAL_ACCESS" ||
                      effCode === "PGM_SYS_GLOBAL_ACCESS" ||
                      Boolean(tab.path?.includes("global-access"))) && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <GlobalAccessScreen />
                      </div>
                    )}

                    {/* [AI 업무지원 MAIL_0001] AI 메일 승인 · 자동 답장 (Human-in-the-Loop) */}
                    {isAiMail0001 && (
                      <div className={`${isMobile ? "min-h-full" : "h-full overflow-hidden"} bg-gray-50`}>
                        <AiMailApprovalScreen />
                      </div>
                    )}

                    {/* 기타 허용된 메뉴 화면 */}
                    {![
                      "PRG_SYS_001",
                      "SYS_CODE_001",
                      "PGM_SYS_CODE_001",
                      "P_NOTICE_01",
                      "HOME",
                      "SIDE_SUB_INCOME_STATEMENT",
                      "P_FIN_INC_01",
                      "SIDE_SUB_INCOME_STATEMENT_INPUT",
                      "P_FIN_INC_02",
                      "SIDE_SUB_BALANCE_SHEET",
                      "P_FIN_POS_01",
                      "SIDE_SUB_FINANCIAL_POSITION_INPUT",
                      "P_FIN_POS_02",
                      "SYS_GLOBAL_ACCESS",
                      "PGM_SYS_GLOBAL_ACCESS"
                    ].includes(effCode) &&
                      !isAnyStdCost &&
                      !isAnyIt &&
                      !isHr0000 &&
                      !isHr0001 &&
                      !isAiMail0001 &&
                      !tab.path?.includes("global-access") &&
                      !tab.path?.includes("system-codes") &&
                      !tab.title.includes("시스템 정의 코드") &&
                      !tab.title.includes("손익계산서") &&
                      !tab.title.includes("재무상태표") && (
                      <div className="h-full flex flex-col items-center justify-center p-4 md:p-8 bg-gray-50">
                        <div className="bg-white p-6 md:p-8 rounded-xl border border-gray-200 shadow-sm text-center max-w-md space-y-3">
                          <div className="p-3 bg-purple-50 text-[#7c4dff] rounded-full w-12 h-12 flex items-center justify-center mx-auto">
                            <Layers className="size-6" />
                          </div>
                          <h3 className="text-base font-bold text-gray-900">{tab.title}</h3>
                          <p className="text-xs text-gray-500">
                            코드: <span className="font-mono font-bold text-[#7c4dff]">{effCode}</span>
                          </p>
                          <p className="text-xs text-emerald-600 font-semibold flex items-center justify-center gap-1">
                            <CheckCircle2 className="size-3.5" /> 메뉴 권한 확인 완료
                          </p>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* [스마트폰 전용] 하단 5탭 고정 내비게이션 및 모바일 메뉴 시트 */}
        {isMobile && (
          <>
            <MobileErpBottomNav
              activeCode={normalizeProgramCode(activeTab?.code, activeTab?.programCode)}
              activeSheet={mobileSheet}
              favoritesCount={favoriteScreens.length}
              onGoHome={() => {
                setMobileSheet(null);
                handleOpenScreen("HOME", "Home");
              }}
              onToggleSheet={(target) =>
                setMobileSheet((prev) => (prev === target ? null : target))
              }
              onOpenSettings={() => {
                setMobileSheet(null);
                setIsSettingsModalOpen(true);
              }}
            />

            <MobileErpSheetDrawer
              sheet={mobileSheet}
              onClose={() => setMobileSheet(null)}
              mobileMenuTree={mobileMenuTree}
              allMenuTree={menuTree}
              menus={menus}
              tabs={tabs}
              activeTabId={activeTabId}
              favorites={favoriteScreens}
              recentScreens={recentScreens}
              userName={userName}
              onOpenScreen={(code, title, path) => {
                handleOpenScreen(code, title, path);
              }}
              onSelectTab={(id) => handleSelectTab(id)}
              onCloseTab={(id) => handleCloseTab(id)}
              onLogout={handleLogout}
            />
          </>
        )}
      </div>

      {/* Screen Picker Modal (새 탭 열기 - 권한 있는 화면만 표시) */}
      {isScreenPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 bg-[#4a4d52] text-white">
              <h4 className="font-bold text-xs flex items-center gap-1.5">
                <Layers className="size-4 text-[#a855f7]" />
                권한 부여된 화면 선택 ({availableScreens.length}개)
              </h4>
              <button
                onClick={() => setIsScreenPickerOpen(false)}
                className="text-white/70 hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="p-3">
              <div className="relative mb-3">
                <Search className="size-3.5 absolute left-2.5 top-2 text-gray-400" />
                <input
                  type="text"
                  placeholder="화면명 또는 코드 검색..."
                  value={pickerSearch}
                  onChange={e => setPickerSearch(e.target.value)}
                  className="w-full h-8 pl-8 pr-3 text-xs bg-gray-50 border border-gray-200 rounded focus:outline-none focus:border-[#7c4dff]"
                />
              </div>

              <div className="max-h-72 overflow-y-auto space-y-1 text-xs">
                {availableScreens.filter(s =>
                  !pickerSearch ||
                  s.title.toLowerCase().includes(pickerSearch.toLowerCase()) ||
                  s.code.toLowerCase().includes(pickerSearch.toLowerCase())
                ).map((screen) => {
                  const isAlreadyOpen = tabs.some(t => t.code === screen.code);
                  const isFav = favoriteScreenCodes.has(screen.code);
                  return (
                    <div
                      key={screen.code}
                      className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-purple-50 text-left transition-colors border border-transparent hover:border-purple-200 group"
                    >
                      <button
                        onClick={() => {
                          handleOpenScreen(screen.code, screen.title);
                          setSidebarCollapseTrigger(prev => prev + 1);
                        }}
                        className="flex-1 truncate text-left cursor-pointer"
                      >
                        <div className="font-semibold text-gray-800 group-hover:text-[#7c4dff]">
                          {screen.title}
                        </div>
                        <div className="text-[10px] text-gray-400 font-mono mt-0.5">
                          [{screen.category}] {screen.code}
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        {isAlreadyOpen && (
                          <span className="text-[10px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded font-bold">
                            열려있음
                          </span>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleFavorite(screen.code, screen.title);
                          }}
                          className={`p-1 rounded hover:bg-gray-200 transition-opacity cursor-pointer ${
                            isFav ? "opacity-100 text-amber-500" : "opacity-0 group-hover:opacity-100 text-gray-400 hover:text-amber-500"
                          }`}
                          title={isFav ? `'${screen.title}' 즐겨찾기 해제` : `'${screen.title}' 즐겨찾기 추가`}
                        >
                          <Star className={`size-3.5 ${isFav ? "fill-amber-500" : ""}`} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. 환경설정 & 비밀번호 관리 모달 (그림과 동일한 기능) */}
      <ErpSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        user={user}
        userName={userName}
        database={database}
        databaseName={databaseName || user?.databaseName}
        onLogout={handleLogout}
        onCloseAllTabs={handleCloseAllTabs}
        availablePrograms={menus.map(m => ({ code: m.code, name: m.name }))}
      />

      {/* 모바일 화면에서 PC모드로 전환한 경우 우측 하단 빠른 복귀 플로팅 버튼 표시 */}
      {isNarrowScreen && !isMobile && (
        <button
          type="button"
          onClick={() => setViewMode("mobile")}
          className={`fixed ${canAccessAi ? "bottom-20 right-5" : "bottom-8 right-3"} z-40 inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 text-xs font-extrabold shadow-lg border border-emerald-300 transition-all cursor-pointer`}
          title="모바일 화면으로 돌아가기"
        >
          <Smartphone className="size-3.5 shrink-0" />
          <span>모바일 화면</span>
        </button>
      )}

      {/* 사용자별 권한 연동 AI 챗봇 어시스턴트 (권한 허용 시에만 노출) */}
      <AiChatbotWidget
        initialAllowed={Boolean(canAccessAi)}
        userName={userName}
        activeScreenCode={activeTab?.code}
        activeScreenTitle={activeTab?.title}
        permittedScreens={aiPermittedScreens}
        onOpenScreen={(code, title) => handleOpenScreen(code, title)}
        isMobile={isMobile}
      />

      {/* 5. 플로팅 토스트 알림 (즐겨찾기 추가/해제 피드백) */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-gray-900/95 text-white px-4 py-2.5 rounded-xl shadow-2xl text-xs font-semibold backdrop-blur-md border border-gray-700 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <Star className="size-4 fill-amber-400 text-amber-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
