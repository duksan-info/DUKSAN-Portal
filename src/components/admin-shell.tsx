"use client";

import { useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { AdminSidebar } from "@/components/admin-sidebar";
import { AdminTabSheet, AdminTab, AdminUser, ADMIN_AVAILABLE_SCREENS } from "@/components/admin-tab-sheet";
import { DashboardScreen } from "@/components/admin/screens/dashboard-screen";
import { AuditScreen } from "@/components/admin/screens/audit-screen";
import { UsersScreen } from "@/components/admin/screens/users-screen";
import { PermissionGroupsScreen } from "@/components/admin/screens/permission-groups-screen";
import { MenusScreen } from "@/components/admin/screens/menus-screen";
import { ProgramsScreen } from "@/components/admin/screens/programs-screen";
import { SystemCodesScreen } from "@/components/admin/screens/system-codes-screen";
import { LoginPolicyScreen } from "@/components/admin/screens/login-policy-screen";
import { ThemeScreen } from "@/components/admin/screens/theme-screen";
import { GlobalAccessScreen } from "@/components/admin/screens/global-access-screen";
import { 
  ErpSettingsModal, 
  applyThemeToDocument, 
  applyUiItemSettingsToDocument, 
  loadLocalUiItemSettings,
  normalizeUiItemSettings,
  SkinThemeKey,
  UiItemSettings,
} from "@/components/erp/erp-settings-modal";
import { getPersonalUiItemSettings } from "@/app/actions/theme";
import { AiChatbotWidget, triggerOpenAiChatbot } from "@/components/ai/ai-chatbot-widget";

const DEFAULT_ADMIN_TABS: AdminTab[] = [
  { 
    id: "tab-dash", 
    code: "ADM_DASHBOARD", 
    title: "대시보드", 
    href: "/admin", 
    closable: false 
  },
  { 
    id: "tab-users", 
    code: "ADM_USERS", 
    title: "사용자 계정 관리", 
    href: "/admin/users", 
    closable: true 
  },
  { 
    id: "tab-groups", 
    code: "ADM_GROUPS", 
    title: "권한 그룹(역할) 관리", 
    href: "/admin/permission-groups", 
    closable: true 
  },
  { 
    id: "tab-menus", 
    code: "ADM_MENUS", 
    title: "프로그램(메뉴) 관리", 
    href: "/admin/menus", 
    closable: true 
  },
];

export type AdminFavoriteFolder = {
  id: string;
  name: string;
  isOpen?: boolean;
};

export type AdminFavoriteScreen = {
  code: string;
  title: string;
  href: string;
  folderId?: string | null;
};

export const DEFAULT_ADMIN_FAVORITE_FOLDERS: AdminFavoriteFolder[] = [
  { id: "fld-dash", name: "운영 및 대시보드", isOpen: true },
  { id: "fld-iam", name: "사용자 및 권한 관리", isOpen: true },
  { id: "fld-sys", name: "프로그램 및 환경설정", isOpen: true },
];

export const DEFAULT_ADMIN_FAVORITE_SCREENS: AdminFavoriteScreen[] = [
  { code: "ADM_DASHBOARD", title: "종합 운영 대시보드", href: "/admin", folderId: "fld-dash" },
  { code: "ADM_USERS", title: "사용자 계정 관리", href: "/admin/users", folderId: "fld-iam" },
  { code: "ADM_MENUS", title: "프로그램(메뉴) 관리", href: "/admin/menus", folderId: "fld-sys" },
];

function renderAdminScreenContent(
  code: string,
  href: string,
  refreshKey: number = 0,
  fallbackChildren?: React.ReactNode,
  onOpenTab?: (href: string, title?: string) => void
) {
  if (code === "ADM_DASHBOARD" || href === "/admin") {
    return <DashboardScreen refreshKey={refreshKey} onOpenTab={onOpenTab} />;
  }
  if (code === "ADM_AUDIT" || href === "/admin/audit") {
    return <AuditScreen refreshKey={refreshKey} />;
  }
  if (code === "ADM_USERS" || href === "/admin/users") {
    return <UsersScreen refreshKey={refreshKey} />;
  }
  if (code === "ADM_GROUPS" || href === "/admin/permission-groups") {
    return <PermissionGroupsScreen refreshKey={refreshKey} />;
  }
  if (code === "ADM_GLOBAL_ACCESS" || href === "/admin/global-access") {
    return <GlobalAccessScreen refreshKey={refreshKey} />;
  }
  if (code === "ADM_PROGRAMS" || href === "/admin/programs") {
    return <ProgramsScreen refreshKey={refreshKey} onOpenTab={onOpenTab} />;
  }
  if (code === "ADM_SYS_CODES" || href === "/admin/system-codes") {
    return <SystemCodesScreen refreshKey={refreshKey} />;
  }
  if (code === "ADM_MENUS" || href === "/admin/menus") {
    return <MenusScreen refreshKey={refreshKey} />;
  }
  if (code === "ADM_POLICY" || href === "/admin/settings/login-policy") {
    return <LoginPolicyScreen refreshKey={refreshKey} />;
  }
  if (code === "ADM_THEME" || href === "/admin/settings/theme") {
    return <ThemeScreen refreshKey={refreshKey} />;
  }
  return fallbackChildren || null;
}

export function AdminShell({
  children,
  user,
}: {
  children?: React.ReactNode;
  user: AdminUser;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const [tabs, setTabs] = useState<AdminTab[]>(DEFAULT_ADMIN_TABS);
  const [activeHref, setActiveHref] = useState<string>(pathname || "/admin");

  const activeTab = tabs.find(t => t.href === activeHref) || tabs[0];
  const activeScreenTitle = activeTab?.title || "대시보드";

  // 브라우저 탭 타이틀을 'DUKSAN Portal-열려 있는 화면명'으로 실시간 동기화
  useEffect(() => {
    if (activeScreenTitle) {
      document.title = `DUKSAN Portal-${activeScreenTitle}`;
    }
  }, [activeScreenTitle]);
  const [refreshKeys, setRefreshKeys] = useState<Record<string, number>>({});
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [currentSkin, setCurrentSkin] = useState<SkinThemeKey>("genuine");

  // 즐겨찾기 폴더 및 화면 상태
  const [favoriteFolders, setFavoriteFolders] = useState<AdminFavoriteFolder[]>(DEFAULT_ADMIN_FAVORITE_FOLDERS);
  const [favoriteScreens, setFavoriteScreens] = useState<AdminFavoriteScreen[]>(DEFAULT_ADMIN_FAVORITE_SCREENS);

  // 로컬 스토리지에서 스킨 테마 및 화면 항목 설정 복원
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

  // 로컬 스토리지에서 열려 있던 탭 목록 및 즐겨찾기 복원
  useEffect(() => {
    try {
      const savedTabs = localStorage.getItem("admin_tabs");
      if (savedTabs) {
        const parsed = JSON.parse(savedTabs);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setTabs(parsed);
        }
      }
      const savedFolders = localStorage.getItem("admin_favorite_folders");
      if (savedFolders) {
        setFavoriteFolders(JSON.parse(savedFolders));
      }
      const savedFavorites = localStorage.getItem("admin_favorite_screens");
      if (savedFavorites) {
        setFavoriteScreens(JSON.parse(savedFavorites));
      }
    } catch {}
  }, []);

  // 현재 URL 경로 감지 및 탭 동기화
  useEffect(() => {
    if (!pathname) return;

    setActiveHref(pathname);

    setTabs(prev => {
      const exists = prev.find(t => t.href === pathname);
      if (exists) return prev;

      // 새 경로일 경우 스크린 정보 조회
      const screenInfo = ADMIN_AVAILABLE_SCREENS.find(s => s.href === pathname);
      const title = screenInfo?.title || (
        pathname === "/admin" ? "대시보드" : pathname.split("/").pop() || "관리 화면"
      );
      const code = screenInfo?.code || `PAGE_${pathname.replace(/[^a-zA-Z0-9]/g, "_")}`;

      const newTab: AdminTab = {
        id: `tab-${Date.now()}`,
        code,
        title,
        href: pathname,
        closable: pathname !== "/admin",
      };

      const updated = [...prev, newTab];
      try {
        localStorage.setItem("admin_tabs", JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, [pathname]);

  // 브라우저 뒤로가기/앞으로가기 지원
  useEffect(() => {
    const handlePopState = () => {
      const currentPath = window.location.pathname;
      if (currentPath) {
        setActiveHref(currentPath);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // 관리자 최근 화면 기록 (대시보드 제외)
  useEffect(() => {
    if (!activeHref || activeHref === "/admin") return;

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const screenInfo = ADMIN_AVAILABLE_SCREENS.find(s => s.href === activeHref);
    const title = screenInfo?.title || activeHref.split("/").pop() || "관리 화면";

    try {
      const saved = localStorage.getItem("admin_recent_screens");
      const list = saved ? JSON.parse(saved) : [];
      const filtered = list.filter((item: any) => item.href !== activeHref);
      const updated = [{ href: activeHref, title, visitedAt: timeStr }, ...filtered].slice(0, 30);
      localStorage.setItem("admin_recent_screens", JSON.stringify(updated));
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("admin_recent_screens_changed", { detail: updated }));
      }, 0);
    } catch {}
  }, [activeHref]);

  const [sidebarCollapseTrigger, setSidebarCollapseTrigger] = useState(0);

  // 탭 선택 핸들러 (사용자 ERP처럼 0ms 즉시 DOM 전환 & 새로고침 원천 차단)
  const handleSelectTab = (href: string, customTitle?: string) => {
    setSidebarCollapseTrigger(prev => prev + 1);

    if (href === "/user-dashboard") {
      window.open("/user-dashboard", "_blank");
      return;
    }

    // 열린 탭 목록에 없으면 탭 추가
    setTabs(prev => {
      if (prev.some(t => t.href === href)) return prev;
      const screenInfo = ADMIN_AVAILABLE_SCREENS.find(s => s.href === href);
      const title = customTitle || screenInfo?.title || (
        href === "/admin" ? "대시보드" : href.split("/").pop() || "관리 화면"
      );
      const code = screenInfo?.code || `PAGE_${href.replace(/[^a-zA-Z0-9]/g, "_")}`;
      const newTab: AdminTab = {
        id: `tab-${Date.now()}`,
        code,
        title,
        href,
        closable: href !== "/admin",
      };
      const next = [...prev, newTab];
      try { localStorage.setItem("admin_tabs", JSON.stringify(next)); } catch {}
      return next;
    });

    // 1. 활성 탭 즉시 반영 (DOM display 전환으로 작업 상태 100% 보존)
    setActiveHref(href);

    // 2. 브라우저 주소창 동기화 (Next.js App Router 리프레시를 유발하지 않도록 pushState 사용)
    if (typeof window !== "undefined" && window.location.pathname !== href) {
      window.history.pushState(null, "", href);
    }
  };

  // 특정 탭 새로고침 핸들러 (사용자가 우클릭/메뉴에서 명시적으로 새로고침할 때만 해당 화면 데이터 재조회)
  const handleRefreshTab = (href: string) => {
    setRefreshKeys(prev => ({
      ...prev,
      [href]: (prev[href] || 0) + 1,
    }));
  };

  // 탭 닫기 핸들러
  const handleCloseTab = (id: string, href: string) => {
    if (tabs.length <= 1) return;
    setSidebarCollapseTrigger(prev => prev + 1);

    const tabIndex = tabs.findIndex(t => t.id === id);
    const updated = tabs.filter(t => t.id !== id);
    setTabs(updated);

    // 닫은 탭의 새로고침 키 제거
    setRefreshKeys(prev => {
      const next = { ...prev };
      delete next[href];
      return next;
    });

    try {
      localStorage.setItem("admin_tabs", JSON.stringify(updated));
    } catch {}

    // 만약 현재 닫은 탭이 활성 탭이었던 경우, 인접한 탭으로 이동
    if (activeHref === href) {
      const nextActive = updated[Math.max(0, tabIndex - 1)] || updated[0];
      if (nextActive) {
        handleSelectTab(nextActive.href);
      }
    }
  };

  // 모든 탭 닫기 (대시보드 유지)
  const handleCloseAllTabs = () => {
    setSidebarCollapseTrigger(prev => prev + 1);
    const dashTab = tabs.find(t => t.href === "/admin") || DEFAULT_ADMIN_TABS[0];
    const updated = [dashTab];
    setTabs(updated);
    try {
      localStorage.setItem("admin_tabs", JSON.stringify(updated));
    } catch {}
    handleSelectTab(dashTab.href);
  };

  // 다른 탭 닫기
  const handleCloseOtherTabs = (id: string) => {
    setSidebarCollapseTrigger(prev => prev + 1);
    const target = tabs.find(t => t.id === id);
    if (!target) return;

    const dashTab = tabs.find(t => t.href === "/admin");
    let updated: AdminTab[] = [];
    if (dashTab && dashTab.id !== target.id) {
      updated = [dashTab, target];
    } else {
      updated = [target];
    }

    setTabs(updated);
    try {
      localStorage.setItem("admin_tabs", JSON.stringify(updated));
    } catch {}
    handleSelectTab(target.href);
  };

  // 새 화면 탭 열기 (Screen Picker 모달에서 선택 시)
  const handleOpenScreen = (screen: { code: string; title: string; href: string; closable: boolean }) => {
    setSidebarCollapseTrigger(prev => prev + 1);
    const existing = tabs.find(t => t.href === screen.href);
    if (!existing) {
      const newTab: AdminTab = {
        id: `tab-${Date.now()}`,
        code: screen.code,
        title: screen.title,
        href: screen.href,
        closable: screen.closable,
      };
      const updated = [...tabs, newTab];
      setTabs(updated);
      try {
        localStorage.setItem("admin_tabs", JSON.stringify(updated));
      } catch {}
    }
    handleSelectTab(screen.href);
  };

  // 즐겨찾기 토글 (추가/삭제)
  const handleToggleFavorite = (code: string, title?: string, href?: string, folderId?: string | null) => {
    setFavoriteScreens(prev => {
      const exists = prev.some(f => f.code === code || (href && f.href === href));
      let next: AdminFavoriteScreen[];
      if (exists) {
        next = prev.filter(f => f.code !== code && (!href || f.href !== href));
      } else {
        const screenInfo = ADMIN_AVAILABLE_SCREENS.find(s => s.code === code || s.href === href);
        const resolvedTitle = title || screenInfo?.title || code;
        const resolvedHref = href || screenInfo?.href || (code.startsWith("/") ? code : "/admin");
        next = [...prev, {
          code,
          title: resolvedTitle,
          href: resolvedHref,
          folderId: folderId ?? null
        }];
      }
      try {
        localStorage.setItem("admin_favorite_screens", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // 새 즐겨찾기 폴더 생성
  const handleCreateFolder = (name: string) => {
    const newFolder: AdminFavoriteFolder = {
      id: `fld-${Date.now()}`,
      name,
      isOpen: true,
    };
    setFavoriteFolders(prev => {
      const updated = [...prev, newFolder];
      try {
        localStorage.setItem("admin_favorite_folders", JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // 즐겨찾기 폴더 삭제
  const handleDeleteFolder = (folderId: string) => {
    setFavoriteFolders(prev => {
      const updated = prev.filter(f => f.id !== folderId);
      try {
        localStorage.setItem("admin_favorite_folders", JSON.stringify(updated));
      } catch {}
      return updated;
    });
    // 폴더에 속해 있던 항목들은 미분류로 변경
    setFavoriteScreens(prev => {
      const updated = prev.map(f => f.folderId === folderId ? { ...f, folderId: null } : f);
      try {
        localStorage.setItem("admin_favorite_screens", JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // 즐겨찾기 폴더명 수정
  const handleRenameFolder = (folderId: string, newName: string) => {
    setFavoriteFolders(prev => {
      const updated = prev.map(f => f.id === folderId ? { ...f, name: newName } : f);
      try {
        localStorage.setItem("admin_favorite_folders", JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // 즐겨찾기 폴더 열림/닫힘 토글
  const handleToggleFolderOpen = (folderId: string) => {
    setFavoriteFolders(prev => {
      const updated = prev.map(f => f.id === folderId ? { ...f, isOpen: !f.isOpen } : f);
      try {
        localStorage.setItem("admin_favorite_folders", JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // 폴더 순서 변경 (드래그 앤 드롭)
  const handleReorderFolders = (newFolders: AdminFavoriteFolder[]) => {
    setFavoriteFolders(newFolders);
    try {
      localStorage.setItem("admin_favorite_folders", JSON.stringify(newFolders));
    } catch {}
  };

  // 즐겨찾기 항목 순서 변경 (드래그 앤 드롭)
  const handleReorderFavorites = (newFavorites: AdminFavoriteScreen[]) => {
    setFavoriteScreens(newFavorites);
    try {
      localStorage.setItem("admin_favorite_screens", JSON.stringify(newFavorites));
    } catch {}
  };

  // 특정 항목의 폴더 이동
  const handleMoveFavoriteItem = (code: string, targetFolderId: string | null) => {
    setFavoriteScreens(prev => {
      const updated = prev.map(f => f.code === code ? { ...f, folderId: targetFolderId } : f);
      try {
        localStorage.setItem("admin_favorite_screens", JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // 즐겨찾기 전체 초기화
  const handleClearFavoriteScreens = () => {
    setFavoriteScreens([]);
    setFavoriteFolders([]);
    try {
      localStorage.removeItem("admin_favorite_screens");
      localStorage.removeItem("admin_favorite_folders");
    } catch {}
  };

  return (
    <div className="flex h-full w-full max-w-full min-h-0 min-w-0 overflow-hidden bg-[var(--background)]">
      {/* 1. ERP 스타일 좌측 사이드바 (60px 슬림 바 + 슬라이딩 드로어) */}
      <AdminSidebar 
        user={user} 
        onLogout={signOut} 
        collapseTrigger={sidebarCollapseTrigger} 
        favoriteScreens={favoriteScreens}
        favoriteFolders={favoriteFolders}
        onToggleFavorite={handleToggleFavorite}
        onCreateFolder={handleCreateFolder}
        onDeleteFolder={handleDeleteFolder}
        onRenameFolder={handleRenameFolder}
        onToggleFolderOpen={handleToggleFolderOpen}
        onReorderFolders={handleReorderFolders}
        onReorderFavorites={handleReorderFavorites}
        onMoveFavoriteItem={handleMoveFavoriteItem}
        onClearFavoriteScreens={handleClearFavoriteScreens}
        activeHref={activeHref}
        onSelectScreen={handleSelectTab}
        onOpenSettings={() => setIsSettingsModalOpen(true)}
      />

      {/* 2. 메인 워크스페이스 컨테이너 (사용자 ERP와 동일한 상단 탭 시트 구조) */}
      <div 
        className="flex-1 flex flex-col min-w-0 h-full overflow-hidden"
        onClick={() => setSidebarCollapseTrigger(prev => prev + 1)}
      >
        {/* 상단 관리자 Tab Sheet */}
        <AdminTabSheet
          tabs={tabs}
          activeHref={activeHref}
          onSelectTab={handleSelectTab}
          onCloseTab={handleCloseTab}
          onCloseAllTabs={handleCloseAllTabs}
          onCloseOtherTabs={handleCloseOtherTabs}
          onOpenScreen={handleOpenScreen}
          user={user}
          onLogout={signOut}
          favoriteScreens={favoriteScreens}
          onToggleFavorite={handleToggleFavorite}
          onRefreshTab={handleRefreshTab}
          onOpenAiChat={triggerOpenAiChatbot}
        />

        {/* 활성 탭 화면 본문 콘텐츠 - 모든 열린 탭을 DOM에 유지하여 탭 전환 시 작업 내용 100% 보존 (새로고침 방지) */}
        <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden w-full px-3 py-2 md:px-4 md:py-2.5 bg-[var(--background)]">
          <div className="w-full max-w-none">
            {tabs.map((tab) => {
              const isActive = tab.href === activeHref;

              return (
                <div
                  key={tab.href}
                  data-screen-code={tab.code}
                  className="h-full w-full"
                  style={{ display: isActive ? "block" : "none" }}
                >
                  {renderAdminScreenContent(
                    tab.code,
                    tab.href,
                    refreshKeys[tab.href] || 0,
                    tab.href === pathname ? children : null,
                    handleSelectTab
                  )}
                </div>
              );
            })}
          </div>
        </main>
      </div>

      {/* 환경설정 모달 (스킨 테마, 글꼴, 비밀번호 관리) */}
      <ErpSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        user={user}
        userName={user.name}
        database={user.database}
        onLogout={signOut}
        onCloseAllTabs={handleCloseAllTabs}
      />

      {/* 관리자 AI 챗봇 어시스턴트 (엔진 설정 포함) */}
      <AiChatbotWidget
        initialAllowed={true}
        userName={user.name}
        activeScreenCode={activeTab?.code}
        activeScreenTitle={activeScreenTitle}
        permittedScreens={ADMIN_AVAILABLE_SCREENS.map((s) => ({
          code: s.code,
          name: s.title,
          category: s.category,
        }))}
        onOpenScreen={(code) => {
          const found = ADMIN_AVAILABLE_SCREENS.find((s) => s.code === code);
          if (found) {
            handleSelectTab(found.href, found.title);
          }
        }}
      />
    </div>
  );
}
