"use client";

import { useEffect, useState, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  FolderTree,
  AppWindow,
  Plus,
  RefreshCw,
  FolderPlus,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  CornerDownRight,
  ArrowUp,
  ArrowDown,
  Trash2,
  Edit2,
  AlertCircle,
  X,
  Search,
  Calculator,
  LineChart,
  BarChart3,
  FileSpreadsheet,
  Settings,
  Users,
  ShieldCheck,
  FileText
} from "lucide-react";
import { fetchMenuTreeScreenData } from "@/app/actions/admin-screens";
import {
  createMainMenuNode,
  updateMainMenuNode,
  deleteMainMenuNode,
  assignProgramToMenu,
  detachProgramFromMenu,
  reorderMenuNode
} from "@/app/actions/admin-menus";
import { showConfirm } from "@/components/ui/confirm-modal";
import { getCategoryInfo } from "./programs-screen";
import {
  MenuFunctionRegistryTab,
  MenuProcessRegistryTab,
  MenuProgramAssignmentTab,
} from "./erp-menu-management-screen";

export type MenuItemNode = {
  id: string;
  code: string;
  name: string;
  type: string;
  parentId: string | null;
  path: string | null;
  icon: string | null;
  sortOrder: number;
  category?: string | null;
};

const PRESET_ICONS = [
  { name: "LineChart", label: "차트(선)", icon: LineChart },
  { name: "BarChart3", label: "차트(막대)", icon: BarChart3 },
  { name: "Calculator", label: "계산기", icon: Calculator },
  { name: "FileSpreadsheet", label: "스프레드시트", icon: FileSpreadsheet },
  { name: "Users", label: "사용자", icon: Users },
  { name: "Settings", label: "설정", icon: Settings },
  { name: "ShieldCheck", label: "보안", icon: ShieldCheck },
  { name: "FileText", label: "문서", icon: FileText },
];

export function MenusScreen({ refreshKey }: { refreshKey?: number }) {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<"ERP_FUNCTION" | "ERP_PROCESS" | "ERP_PROGRAM" | "WEB_TREE">("ERP_FUNCTION");
  const [mainMenus, setMainMenus] = useState<MenuItemNode[]>([]);
  const [subMenus, setSubMenus] = useState<MenuItemNode[]>([]);
  const [unassignedPrograms, setUnassignedPrograms] = useState<MenuItemNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  // 트리 접기/펼치기 상태
  const [collapsedParents, setCollapsedParents] = useState<Record<string, boolean>>({});

  // 대메뉴 유형 필터 (SIDE: 사이드바, TOP: 상단)
  const [menuScope, setMenuScope] = useState<"SIDE" | "TOP">("SIDE");

  // 선택된 노드 (상세 인스펙터용)
  const [selectedNode, setSelectedNode] = useState<{
    id: string;
    code: string;
    name: string;
    type: string;
    parentId?: string | null;
    path?: string | null;
    icon?: string | null;
    sortOrder: number;
    category?: string | null;
    isMain: boolean;
  } | null>(null);

  // 대메뉴 등록/수정 모달
  const [isMainMenuModalOpen, setIsMainMenuModalOpen] = useState(false);
  const [editingMainMenu, setEditingMainMenu] = useState<MenuItemNode | null>(null);
  const [mainFormCode, setMainFormCode] = useState("");
  const [mainFormName, setMainFormName] = useState("");
  const [mainFormType, setMainFormType] = useState<"SIDE_MAIN" | "TOP_MAIN">("SIDE_MAIN");
  const [mainFormIcon, setMainFormIcon] = useState("");
  const [mainFormSortOrder, setMainFormSortOrder] = useState(0);

  // 하위 프로그램 메뉴 추가 패널 상태
  const [addingToParentCode, setAddingToParentCode] = useState<string | null>(null);
  const [selectedProgramIdToAdd, setSelectedProgramIdToAdd] = useState("");
  const [programPickerSearch, setProgramPickerSearch] = useState("");

  const loadData = () => {
    startTransition(async () => {
      try {
        const res = await fetchMenuTreeScreenData();
        setMainMenus(res.mainMenus);
        setSubMenus(res.subMenus);
        setUnassignedPrograms(res.unassignedPrograms);
      } catch (e) {
        console.error("메뉴 트리 데이터 로드 오류:", e);
      } finally {
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    loadData();
  }, [refreshKey]);

  // 대메뉴 필터링 (SIDE vs TOP)
  const filteredMainMenus = useMemo(() => {
    return mainMenus.filter((m) =>
      menuScope === "SIDE" ? m.type.startsWith("SIDE") : m.type.startsWith("TOP")
    );
  }, [mainMenus, menuScope]);

  // 대메뉴 접기/펼치기 토글
  const toggleCollapse = (code: string) => {
    setCollapsedParents((prev) => ({
      ...prev,
      [code]: !prev[code],
    }));
  };

  // 모든 대메뉴 펼치기/접기
  const setAllCollapse = (collapsed: boolean) => {
    const next: Record<string, boolean> = {};
    mainMenus.forEach((m) => {
      next[m.code] = collapsed;
    });
    setCollapsedParents(next);
  };

  // 대메뉴 등록 모달 열기
  const openCreateMainMenu = () => {
    setEditingMainMenu(null);
    setMainFormCode(menuScope === "SIDE" ? "SIDE_" : "TOP_");
    setMainFormName("");
    setMainFormType(menuScope === "SIDE" ? "SIDE_MAIN" : "TOP_MAIN");
    setMainFormIcon("");
    setMainFormSortOrder(mainMenus.length);
    setIsMainMenuModalOpen(true);
  };

  // 대메뉴 수정 모달 열기
  const openEditMainMenu = (main: MenuItemNode) => {
    setEditingMainMenu(main);
    setMainFormCode(main.code);
    setMainFormName(main.name);
    setMainFormType(main.type as "SIDE_MAIN" | "TOP_MAIN");
    setMainFormIcon(main.icon || "");
    setMainFormSortOrder(main.sortOrder);
    setIsMainMenuModalOpen(true);
  };

  // 대메뉴 저장
  const handleSaveMainMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingMainMenu) {
      const res = await updateMainMenuNode(editingMainMenu.id, {
        name: mainFormName,
        icon: mainFormIcon || null,
        sortOrder: Number(mainFormSortOrder),
      });
      if (res.success) {
        setIsMainMenuModalOpen(false);
        loadData();
      } else {
        alert(res.error || "수정 실패");
      }
    } else {
      const res = await createMainMenuNode({
        code: mainFormCode,
        name: mainFormName,
        type: mainFormType,
        icon: mainFormIcon || null,
        sortOrder: Number(mainFormSortOrder),
      });
      if (res.success) {
        setIsMainMenuModalOpen(false);
        loadData();
      } else {
        alert(res.error || "생성 실패");
      }
    }
  };

  // 대메뉴 삭제
  const handleDeleteMainMenu = async (main: MenuItemNode) => {
    const ok = await showConfirm({
      title: "대메뉴 삭제 확인",
      message: `'${main.name} (${main.code})' 대메뉴를 삭제하시겠습니까?\n하위에 포함된 프로그램들은 삭제되지 않고 '미배치 프로그램'으로 안전하게 보존됩니다.`,
      confirmText: "삭제",
      cancelText: "취소",
      variant: "danger",
    });
    if (!ok) return;

    const res = await deleteMainMenuNode(main.id);
    if (res.success) {
      if (selectedNode?.id === main.id) setSelectedNode(null);
      loadData();
    } else {
      alert(res.error || "삭제 실패");
    }
  };

  // 프로그램 메뉴를 메뉴 트리에 추가
  const handleAddProgramToParent = async (parentCode: string) => {
    if (!selectedProgramIdToAdd) {
      alert("배치할 프로그램을 선택해 주세요.");
      return;
    }

    const currentChildren = subMenus.filter((s) => s.parentId === parentCode);
    const nextSort = currentChildren.length + 1;

    const res = await assignProgramToMenu({
      programId: selectedProgramIdToAdd,
      parentCode,
      sortOrder: nextSort,
    });

    if (res.success) {
      setAddingToParentCode(null);
      setSelectedProgramIdToAdd("");
      loadData();
    } else {
      alert(res.error || "메뉴 추가 실패");
    }
  };

  // 메뉴 트리에서 프로그램 제외 (미배치로 전환)
  const handleDetachProgram = async (sub: MenuItemNode) => {
    const ok = await showConfirm({
      title: "메뉴 제외 확인",
      message: `'${sub.name}' 화면을 현재 메뉴 트리에서 제외하시겠습니까?\n프로그램 자체는 삭제되지 않으며, '프로그램 등록 관리'에서 계속 유지됩니다.`,
      confirmText: "메뉴에서 제외",
      cancelText: "취소",
    });
    if (!ok) return;

    const res = await detachProgramFromMenu(sub.id);
    if (res.success) {
      if (selectedNode?.id === sub.id) setSelectedNode(null);
      loadData();
    } else {
      alert(res.error || "제외 실패");
    }
  };

  // 순서 변경 (위/아래)
  const handleReorder = async (id: string, dir: "up" | "down") => {
    const res = await reorderMenuNode(id, dir);
    if (res.success) {
      loadData();
    } else {
      alert(res.error || "순서 변경 실패");
    }
  };

  // 프로그램 선택기 필터링 (미배치 우선 + 검색)
  const availableProgramsForPicker = useMemo(() => {
    // 모든 서브메뉴 및 미배치 프로그램
    const allCandidates = [...unassignedPrograms, ...subMenus];
    // 중복 제거
    const uniqueMap = new Map<string, MenuItemNode>();
    allCandidates.forEach((c) => {
      if (!uniqueMap.has(c.id)) uniqueMap.set(c.id, c);
    });
    const list = Array.from(uniqueMap.values());

    if (!programPickerSearch.trim()) return list;
    const q = programPickerSearch.toLowerCase();
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.path && p.path.toLowerCase().includes(q))
    );
  }, [unassignedPrograms, subMenus, programPickerSearch]);

  const renderTopNavigationTabs = () => (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--surface-soft)]/60 px-3 pt-2 rounded-t-xl mb-4">
      <div className="flex items-center gap-1 overflow-x-auto">
        <button
          onClick={() => setViewMode("ERP_FUNCTION")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-t-lg transition-all border-t-2 ${
            viewMode === "ERP_FUNCTION"
              ? "bg-[var(--surface)] text-[var(--foreground)] border-t-[var(--brand)] shadow-sm font-extrabold"
              : "text-[var(--muted)] hover:text-[var(--foreground)] border-t-transparent hover:bg-[var(--surface)]/50 cursor-pointer"
          }`}
        >
          <span>메뉴기능등록</span>
        </button>

        <button
          onClick={() => setViewMode("ERP_PROCESS")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-t-lg transition-all border-t-2 ${
            viewMode === "ERP_PROCESS"
              ? "bg-[var(--surface)] text-[var(--foreground)] border-t-[var(--brand)] shadow-sm font-extrabold"
              : "text-[var(--muted)] hover:text-[var(--foreground)] border-t-transparent hover:bg-[var(--surface)]/50 cursor-pointer"
          }`}
        >
          <span>메뉴프로세스등록</span>
        </button>

        <button
          onClick={() => setViewMode("ERP_PROGRAM")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-t-lg transition-all border-t-2 ${
            viewMode === "ERP_PROGRAM"
              ? "bg-[var(--surface)] text-[var(--foreground)] border-t-[var(--brand)] shadow-sm font-extrabold"
              : "text-[var(--muted)] hover:text-[var(--foreground)] border-t-transparent hover:bg-[var(--surface)]/50 cursor-pointer"
          }`}
        >
          <span>메뉴등록</span>
        </button>

        <button
          onClick={() => setViewMode("WEB_TREE")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-t-lg transition-all border-t-2 ${
            viewMode === "WEB_TREE"
              ? "bg-[var(--surface)] text-[var(--foreground)] border-t-[var(--brand)] shadow-sm font-extrabold"
              : "text-[var(--muted)] hover:text-[var(--foreground)] border-t-transparent hover:bg-[var(--surface)]/50 cursor-pointer"
          }`}
        >
          <span>🌐 웹 BI 메뉴 트리</span>
        </button>
      </div>

      <div className="text-[11px] text-[var(--muted)] font-medium pb-1.5 pr-2">
        {viewMode === "WEB_TREE" ? "BI 웹 내비게이션 빌더" : "ERP 메뉴 관리 시스템"}
      </div>
    </div>
  );

  if (viewMode === "ERP_FUNCTION") {
    return (
      <div className="space-y-4">
        {renderTopNavigationTabs()}
        <MenuFunctionRegistryTab />
      </div>
    );
  }

  if (viewMode === "ERP_PROCESS") {
    return (
      <div className="space-y-4">
        {renderTopNavigationTabs()}
        <MenuProcessRegistryTab />
      </div>
    );
  }

  if (viewMode === "ERP_PROGRAM") {
    return (
      <div className="space-y-4">
        {renderTopNavigationTabs()}
        <MenuProgramAssignmentTab />
      </div>
    );
  }

  if (loading && mainMenus.length === 0) {
    return (
      <div className="space-y-4">
        {renderTopNavigationTabs()}
        <div className="flex flex-col items-center justify-center py-24 text-[var(--muted)] space-y-3">
          <div className="size-8 rounded-full border-2 border-[var(--brand)] border-t-transparent animate-spin" />
          <p className="text-sm font-medium">웹 BI 메뉴 트리 구성을 불러오는 중입니다...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {renderTopNavigationTabs()}
      {/* 헤더 및 빠른 탭 전환 */}
      <div className="flex flex-col gap-4 border-b border-[var(--line)] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--brand)] bg-[var(--brand)]/10 px-2 py-0.5 rounded">
              Navigation Builder
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl font-black text-[var(--foreground)] tracking-tight">
            메뉴 트리 구성
          </h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            대메뉴(1차 그룹)를 생성하고, [프로그램 등록]에서 등록된 화면들을 계층 트리로 연결하여 정렬 순서를 구성합니다.
          </p>
        </div>

        {/* 상단 탭 전환기 & 액션 버튼 */}
        <div className="flex flex-wrap items-center gap-2">
          {/* 상단 탭 전환기 */}
          <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] p-0.5 text-xs font-semibold">
            <button
              onClick={() => {
                const trigger = document.querySelector('[data-menu-code="ADM_PROGRAMS"]') as HTMLElement;
                if (trigger) trigger.click();
                else router.push("/admin/programs");
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
            >
              <AppWindow className="size-3.5" />
              1. 프로그램 등록
            </button>
            <button
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--surface)] px-3 py-1.5 font-bold text-[var(--brand)] shadow-sm cursor-default"
            >
              <FolderTree className="size-3.5" />
              2. 메뉴 트리 구성
            </button>
          </div>

          <button
            onClick={loadData}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
            title="새로고침"
          >
            <RefreshCw className={`size-3.5 ${isPending ? "animate-spin text-[var(--brand)]" : ""}`} />
            새로고침
          </button>

          <button
            onClick={openCreateMainMenu}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-bold rounded-lg bg-[var(--brand)] text-white hover:bg-[var(--brand-strong)] transition-colors shadow-sm cursor-pointer"
          >
            <FolderPlus className="size-4" />
            + 새 대메뉴(폴더) 추가
          </button>
        </div>
      </div>

      {/* 메뉴 스코프 선택기 (SIDE vs TOP) 및 접기 도구 */}
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-[var(--muted)]">메뉴 영역:</span>
          <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] p-0.5 text-xs font-bold">
            <button
              onClick={() => setMenuScope("SIDE")}
              className={`rounded-md px-3 py-1.5 transition-colors cursor-pointer ${
                menuScope === "SIDE"
                  ? "bg-[var(--surface)] text-[var(--brand)] shadow-sm"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              사이드바 메뉴 (SIDE)
            </button>
            <button
              onClick={() => setMenuScope("TOP")}
              className={`rounded-md px-3 py-1.5 transition-colors cursor-pointer ${
                menuScope === "TOP"
                  ? "bg-[var(--surface)] text-[var(--brand)] shadow-sm"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              상단 내비게이션 (TOP)
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={() => setAllCollapse(false)}
            className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
          >
            모두 펼치기
          </button>
          <button
            onClick={() => setAllCollapse(true)}
            className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
          >
            모두 접기
          </button>
          <span className="text-[var(--muted)] border-l border-[var(--line)] pl-3">
            대메뉴: <strong className="text-[var(--foreground)]">{filteredMainMenus.length}</strong>개 / 하위 프로그램: <strong className="text-[var(--foreground)]">{subMenus.length}</strong>개
          </span>
        </div>
      </div>

      {/* 2단 분할 레이아웃: 좌측 트리 뷰 + 우측 인스펙터/추가 도구 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* 좌측: 메뉴 계층 트리 (7/12) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2">
                <FolderTree className="size-4 text-[var(--brand)]" />
                <h2 className="text-sm font-bold text-[var(--foreground)]">메뉴 계층 구조 (Tree View)</h2>
              </div>
              <span className="text-[11px] text-[var(--muted)]">▲▼ 순서 변경 및 클릭하여 선택</span>
            </div>

            {filteredMainMenus.length === 0 ? (
              <div className="py-12 text-center text-[var(--muted)]">
                <FolderTree className="size-8 mx-auto mb-2 opacity-40" />
                <p className="font-semibold text-sm">등록된 대메뉴가 없습니다.</p>
                <p className="text-xs mt-1">상단의 [+ 새 대메뉴 추가] 버튼으로 첫 1차 메뉴를 만들어 보세요.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredMainMenus.map((mainMenu, mainIdx) => {
                  const isCollapsed = Boolean(collapsedParents[mainMenu.code]);
                  const children = subMenus
                    .filter((s) => s.parentId === mainMenu.code)
                    .sort((a, b) => a.sortOrder - b.sortOrder);
                  const isSelected = selectedNode?.id === mainMenu.id;

                  return (
                    <div
                      key={mainMenu.id}
                      className={`rounded-xl border transition-all ${
                        isSelected
                          ? "border-[var(--brand)] bg-[var(--brand)]/5 shadow-sm ring-1 ring-[var(--brand)]"
                          : "border-[var(--line)] bg-[var(--surface-soft)]/50"
                      }`}
                    >
                      {/* 대메뉴 헤더 행 */}
                      <div className="flex items-center justify-between p-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            onClick={() => toggleCollapse(mainMenu.code)}
                            className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                          >
                            {isCollapsed ? (
                              <ChevronRight className="size-4" />
                            ) : (
                              <ChevronDown className="size-4" />
                            )}
                          </button>

                          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--brand)]/10 text-[var(--brand)] font-bold">
                            {isCollapsed ? <Folder className="size-3.5" /> : <FolderOpen className="size-3.5" />}
                          </div>

                          <div
                            onClick={() =>
                              setSelectedNode({
                                ...mainMenu,
                                isMain: true,
                              })
                            }
                            className="cursor-pointer min-w-0"
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-[var(--foreground)] truncate">
                                {mainMenu.name}
                              </span>
                              <span className="font-mono text-[10px] text-[var(--muted)]">
                                {mainMenu.code}
                              </span>
                              {mainMenu.icon && (
                                <span className="rounded bg-[var(--surface)] border border-[var(--line)] px-1.5 py-0.2 text-[9px] text-[var(--brand)] font-medium">
                                  Icon: {mainMenu.icon}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* 대메뉴 우측 컨트롤 */}
                        <div className="flex items-center gap-1">
                          <span className="rounded-full bg-[var(--line)] px-2 py-0.5 text-[10px] font-bold text-[var(--foreground)]">
                            {children.length}개
                          </span>

                          <button
                            onClick={() => handleReorder(mainMenu.id, "up")}
                            disabled={mainIdx === 0}
                            className="p-1 rounded text-[var(--muted)] hover:text-[var(--brand)] disabled:opacity-30 cursor-pointer"
                            title="위로 이동"
                          >
                            <ArrowUp className="size-3.5" />
                          </button>
                          <button
                            onClick={() => handleReorder(mainMenu.id, "down")}
                            disabled={mainIdx === filteredMainMenus.length - 1}
                            className="p-1 rounded text-[var(--muted)] hover:text-[var(--brand)] disabled:opacity-30 cursor-pointer"
                            title="아래로 이동"
                          >
                            <ArrowDown className="size-3.5" />
                          </button>

                          <button
                            onClick={() => openEditMainMenu(mainMenu)}
                            className="p-1 rounded text-[var(--muted)] hover:text-[var(--brand)] cursor-pointer"
                            title="대메뉴 수정"
                          >
                            <Edit2 className="size-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteMainMenu(mainMenu)}
                            className="p-1 rounded text-[var(--muted)] hover:text-red-500 cursor-pointer"
                            title="대메뉴 삭제"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* 하위 프로그램 노드 목록 (펼쳐진 상태) */}
                      {!isCollapsed && (
                        <div className="border-t border-[var(--line)] bg-[var(--surface)] p-2 space-y-1.5">
                          {children.length === 0 ? (
                            <div className="py-4 text-center text-xs text-[var(--muted)]">
                              등록된 하위 프로그램이 없습니다.
                            </div>
                          ) : (
                            children.map((sub, subIdx) => {
                              const isSubSelected = selectedNode?.id === sub.id;
                              return (
                                <div
                                  key={sub.id}
                                  onClick={() =>
                                    setSelectedNode({
                                      ...sub,
                                      isMain: false,
                                    })
                                  }
                                  className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs transition-colors cursor-pointer group ${
                                    isSubSelected
                                      ? "bg-[var(--brand)]/10 text-[var(--brand)] font-bold border border-[var(--brand)]/30"
                                      : "hover:bg-[var(--surface-soft)] border border-transparent"
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <CornerDownRight className="size-3.5 text-[var(--muted)] shrink-0 ml-2" />
                                    <div className="flex size-6 shrink-0 items-center justify-center rounded bg-[var(--surface-soft)] text-[var(--muted)]">
                                      <AppWindow className="size-3" />
                                    </div>
                                    <div className="flex flex-col min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-semibold text-[var(--foreground)] truncate">
                                          {sub.name}
                                        </span>
                                        {sub.category && (() => {
                                          const cat = getCategoryInfo(sub.category);
                                          return cat ? (
                                            <span
                                              className={`inline-flex items-center rounded px-1.5 py-0.2 text-[9px] font-bold border ${cat.badgeClass}`}
                                            >
                                              {cat.name}
                                            </span>
                                          ) : null;
                                        })()}
                                      </div>
                                      <div className="flex items-center gap-2 text-[10px] text-[var(--muted)] font-mono">
                                        <span>{sub.code}</span>
                                        {sub.path && (
                                          <span className="truncate max-w-[200px]">
                                            {sub.path}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <span className="font-mono text-[10px] text-[var(--muted)] mr-1">
                                      #{sub.sortOrder}
                                    </span>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleReorder(sub.id, "up");
                                      }}
                                      disabled={subIdx === 0}
                                      className="p-1 rounded text-[var(--muted)] hover:text-[var(--brand)] disabled:opacity-20 cursor-pointer"
                                      title="위로 이동"
                                    >
                                      <ArrowUp className="size-3" />
                                    </button>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleReorder(sub.id, "down");
                                      }}
                                      disabled={subIdx === children.length - 1}
                                      className="p-1 rounded text-[var(--muted)] hover:text-[var(--brand)] disabled:opacity-20 cursor-pointer"
                                      title="아래로 이동"
                                    >
                                      <ArrowDown className="size-3" />
                                    </button>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDetachProgram(sub);
                                      }}
                                      className="p-1 rounded text-[var(--muted)] hover:text-red-500 cursor-pointer"
                                      title="메뉴 트리에서 제외"
                                    >
                                      <X className="size-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })
                          )}

                          {/* 하위 프로그램 추가 트리거 버튼 */}
                          <div className="pt-1.5 pl-6">
                            <button
                              onClick={() => {
                                setAddingToParentCode(mainMenu.code);
                                setSelectedProgramIdToAdd("");
                                setProgramPickerSearch("");
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[var(--line)] px-3 py-1.5 text-xs font-bold text-[var(--brand)] hover:border-[var(--brand)] hover:bg-[var(--brand)]/5 transition-colors cursor-pointer w-full justify-center"
                            >
                              <Plus className="size-3.5" />
                              &apos;{mainMenu.name}&apos;에 등록된 프로그램 추가
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 우측: 인스펙터 & 프로그램 배치 도구 (5/12) */}
        <div className="lg:col-span-5 space-y-4">
          {/* 모드 1: 하위 프로그램 메뉴 추가 도구 */}
          {addingToParentCode ? (
            <div className="rounded-xl border border-[var(--brand)]/40 bg-[var(--surface)] p-5 shadow-lg space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
                <div className="flex items-center gap-2">
                  <Plus className="size-4 text-[var(--brand)]" />
                  <h3 className="font-bold text-sm text-[var(--foreground)]">하위 프로그램 메뉴 추가</h3>
                </div>
                <button
                  onClick={() => setAddingToParentCode(null)}
                  className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="rounded-lg bg-[var(--brand)]/10 p-3 text-xs border border-[var(--brand)]/20">
                <span className="font-semibold text-[var(--muted)]">선택된 상위 대메뉴: </span>
                <strong className="text-[var(--brand)] font-bold">
                  {mainMenus.find((m) => m.code === addingToParentCode)?.name} ({addingToParentCode})
                </strong>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-[var(--foreground)] mb-1">
                    등록된 프로그램 검색 및 선택
                  </label>
                  <div className="relative mb-2">
                    <Search className="absolute left-2.5 top-2.5 size-3.5 text-[var(--muted)]" />
                    <input
                      type="text"
                      value={programPickerSearch}
                      onChange={(e) => setProgramPickerSearch(e.target.value)}
                      placeholder="프로그램명, 코드 검색..."
                      className="w-full h-8 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] pl-8 pr-2 text-xs focus:outline-none focus:border-[var(--brand)]"
                    />
                  </div>

                  {/* 프로그램 목록 스크롤러 */}
                  <div className="max-h-56 overflow-y-auto rounded-lg border border-[var(--line)] divide-y divide-[var(--line)] bg-[var(--surface-soft)]/50">
                    {availableProgramsForPicker.length === 0 ? (
                      <div className="p-4 text-center text-xs text-[var(--muted)]">
                        추가할 수 있는 프로그램이 없습니다.
                      </div>
                    ) : (
                      availableProgramsForPicker.map((prog) => {
                        const isSelected = selectedProgramIdToAdd === prog.id;
                        const isAlreadyAttached = Boolean(prog.parentId);
                        return (
                          <div
                            key={prog.id}
                            onClick={() => setSelectedProgramIdToAdd(prog.id)}
                            className={`p-2.5 transition-colors cursor-pointer flex items-center justify-between ${
                              isSelected
                                ? "bg-[var(--brand)] text-white font-bold"
                                : "hover:bg-[var(--surface)]"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="truncate font-semibold">{prog.name}</p>
                                {prog.category && (() => {
                                  const cat = getCategoryInfo(prog.category);
                                  return cat ? (
                                    <span
                                      className={`inline-flex items-center rounded px-1.5 py-0.2 text-[9px] font-bold border ${
                                        isSelected ? "bg-white/20 text-white border-white/30" : cat.badgeClass
                                      }`}
                                    >
                                      {cat.name}
                                    </span>
                                  ) : null;
                                })()}
                              </div>
                              <p className={`font-mono text-[10px] ${isSelected ? "text-white/80" : "text-[var(--muted)]"}`}>
                                {prog.code} {prog.path && `• ${prog.path}`}
                              </p>
                            </div>
                            {isAlreadyAttached && (
                              <span
                                className={`text-[9px] rounded px-1.5 py-0.5 shrink-0 ${
                                  isSelected
                                    ? "bg-white/20 text-white"
                                    : "bg-[var(--line)] text-[var(--muted)]"
                                }`}
                              >
                                현재: {prog.parentId}
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--line)]">
                  <button
                    onClick={() => setAddingToParentCode(null)}
                    className="h-8 px-3 rounded-lg border border-[var(--line)] text-xs text-[var(--muted)] hover:bg-[var(--surface-soft)] cursor-pointer"
                  >
                    취소
                  </button>
                  <button
                    onClick={() => handleAddProgramToParent(addingToParentCode)}
                    disabled={!selectedProgramIdToAdd}
                    className="h-8 px-4 rounded-lg bg-[var(--brand)] hover:bg-[var(--brand-strong)] disabled:opacity-40 text-white text-xs font-bold shadow-sm cursor-pointer"
                  >
                    메뉴에 추가 완료
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* 모드 2: 선택된 노드 상세 정보 (Inspector) */}
          {selectedNode ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
                <div className="flex items-center gap-2">
                  <Settings className="size-4 text-[var(--brand)]" />
                  <h3 className="font-bold text-sm text-[var(--foreground)]">
                    선택된 메뉴 노드 속성
                  </h3>
                </div>
                <span className="rounded bg-[var(--brand)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--brand)]">
                  {selectedNode.isMain ? "대메뉴 (Folder)" : "하위 프로그램 (Screen)"}
                </span>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-[var(--muted)] font-semibold mb-1">메뉴명 (표시용)</label>
                  <input
                    type="text"
                    value={selectedNode.name}
                    onChange={(e) =>
                      setSelectedNode({ ...selectedNode, name: e.target.value })
                    }
                    className="w-full h-8 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-xs focus:outline-none focus:border-[var(--brand)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[var(--muted)] font-semibold mb-1">코드 (읽기전용)</label>
                    <input
                      type="text"
                      disabled
                      value={selectedNode.code}
                      className="w-full h-8 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 font-mono text-xs opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--muted)] font-semibold mb-1">정렬순서</label>
                    <input
                      type="number"
                      value={selectedNode.sortOrder}
                      onChange={(e) =>
                        setSelectedNode({ ...selectedNode, sortOrder: Number(e.target.value) })
                      }
                      className="w-full h-8 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 font-mono text-xs focus:outline-none focus:border-[var(--brand)]"
                    />
                  </div>
                </div>

                {!selectedNode.isMain && (
                  <>
                    <div>
                      <label className="block text-[var(--muted)] font-semibold mb-1">상위 대메뉴 변경(이관)</label>
                      <select
                        value={selectedNode.parentId || ""}
                        onChange={(e) =>
                          setSelectedNode({ ...selectedNode, parentId: e.target.value })
                        }
                        className="w-full h-8 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-2.5 text-xs focus:outline-none focus:border-[var(--brand)]"
                      >
                        {mainMenus.map((m) => (
                          <option key={m.id} value={m.code}>
                            {m.name} ({m.code})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[var(--muted)] font-semibold mb-1">실행 URL 경로</label>
                      <input
                        type="text"
                        value={selectedNode.path || ""}
                        onChange={(e) =>
                          setSelectedNode({ ...selectedNode, path: e.target.value })
                        }
                        className="w-full h-8 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 font-mono text-xs focus:outline-none focus:border-[var(--brand)]"
                      />
                    </div>

                    {selectedNode.category && (
                      <div className="rounded-lg bg-[var(--surface-soft)] p-2.5 border border-[var(--line)]">
                        <span className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                          프로그램 업무 구분 (카테고리)
                        </span>
                        <div className="flex items-center gap-2">
                          {(() => {
                            const cat = getCategoryInfo(selectedNode.category);
                            return cat ? (
                              <span
                                className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-bold border ${cat.badgeClass}`}
                              >
                                {cat.label}
                              </span>
                            ) : (
                              <span className="font-mono text-xs text-[var(--foreground)]">
                                {selectedNode.category}
                              </span>
                            );
                          })()}
                          <span className="text-[10px] text-[var(--muted)]">
                            * 업무 구분 변경은 [프로그램 등록] 화면에서 가능합니다.
                          </span>
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div className="pt-2 flex items-center justify-end gap-2 border-t border-[var(--line)]">
                  <button
                    onClick={async () => {
                      if (selectedNode.isMain) {
                        const res = await updateMainMenuNode(selectedNode.id, {
                          name: selectedNode.name,
                          icon: selectedNode.icon || null,
                          sortOrder: selectedNode.sortOrder,
                        });
                        if (res.success) {
                          alert("저장되었습니다.");
                          loadData();
                        }
                      } else {
                        const res = await assignProgramToMenu({
                          programId: selectedNode.id,
                          parentCode: selectedNode.parentId || mainMenus[0]?.code,
                          customName: selectedNode.name,
                          sortOrder: selectedNode.sortOrder,
                        });
                        if (res.success) {
                          alert("저장되었습니다.");
                          loadData();
                        }
                      }
                    }}
                    className="h-8 px-4 rounded-lg bg-[var(--brand)] hover:bg-[var(--brand-strong)] text-white text-xs font-bold shadow-sm cursor-pointer"
                  >
                    속성 변경사항 저장
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface)] p-6 text-center text-xs text-[var(--muted)]">
              <FolderTree className="size-6 mx-auto mb-2 opacity-30" />
              <p className="font-semibold">좌측 메뉴 트리에서 항목을 선택하면</p>
              <p className="mt-1">상세 속성 편집 및 대메뉴 이관 작업을 할 수 있습니다.</p>
            </div>
          )}

          {/* 모드 3: 미배치 프로그램 보관함 */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <div className="flex items-center gap-2">
                <AlertCircle className="size-4 text-amber-500" />
                <h4 className="font-bold text-xs text-[var(--foreground)]">
                  미배치 프로그램 보관함
                </h4>
              </div>
              <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                {unassignedPrograms.length}개
              </span>
            </div>

            {unassignedPrograms.length === 0 ? (
              <p className="py-3 text-center text-xs text-[var(--muted)]">
                모든 프로그램이 메뉴 트리에 배치되었습니다.
              </p>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1 text-xs">
                {unassignedPrograms.map((prog) => (
                  <div
                    key={prog.id}
                    className="flex items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] p-2 hover:border-[var(--brand)]/40 transition-colors"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="font-semibold truncate text-[var(--foreground)]">{prog.name}</p>
                      <p className="font-mono text-[10px] text-[var(--muted)] truncate">{prog.code}</p>
                    </div>
                    <button
                      onClick={() => {
                        setAddingToParentCode(mainMenus[0]?.code || "");
                        setSelectedProgramIdToAdd(prog.id);
                      }}
                      className="shrink-0 text-[10px] font-bold text-[var(--brand)] hover:underline cursor-pointer"
                    >
                      + 메뉴에 배치
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 대메뉴 등록 / 수정 모달 */}
      {isMainMenuModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2">
                <FolderPlus className="size-5 text-[var(--brand)]" />
                <h3 className="font-bold text-base text-[var(--foreground)]">
                  {editingMainMenu ? "대메뉴 수정" : "새 대메뉴(폴더) 추가"}
                </h3>
              </div>
              <button
                onClick={() => setIsMainMenuModalOpen(false)}
                className="text-[var(--muted)] hover:text-[var(--foreground)]"
              >
                <X className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMainMenu} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--foreground)] mb-1">
                    대메뉴 코드 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingMainMenu)}
                    value={mainFormCode}
                    onChange={(e) => setMainFormCode(e.target.value.toUpperCase())}
                    placeholder="예: SIDE_SALES"
                    className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 font-mono text-xs focus:outline-none focus:border-[var(--brand)] disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[var(--foreground)] mb-1">
                    대메뉴명 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={mainFormName}
                    onChange={(e) => setMainFormName(e.target.value)}
                    placeholder="예: 영업관리"
                    className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-xs focus:outline-none focus:border-[var(--brand)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--foreground)] mb-1">메뉴 타입</label>
                  <select
                    value={mainFormType}
                    disabled={Boolean(editingMainMenu)}
                    onChange={(e) => setMainFormType(e.target.value as "SIDE_MAIN" | "TOP_MAIN")}
                    className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-2.5 text-xs focus:outline-none focus:border-[var(--brand)] disabled:opacity-50"
                  >
                    <option value="SIDE_MAIN">SIDE_MAIN (사이드바 대메뉴)</option>
                    <option value="TOP_MAIN">TOP_MAIN (상단 대메뉴)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[var(--foreground)] mb-1">정렬 순서</label>
                  <input
                    type="number"
                    value={mainFormSortOrder}
                    onChange={(e) => setMainFormSortOrder(Number(e.target.value))}
                    className="w-full h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 font-mono text-xs focus:outline-none focus:border-[var(--brand)]"
                  />
                </div>
              </div>

              {/* 프리셋 아이콘 선택 */}
              <div>
                <label className="block font-bold text-[var(--foreground)] mb-1.5">대메뉴 아이콘</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {PRESET_ICONS.map((p) => {
                    const IconComp = p.icon;
                    const isSelected = mainFormIcon === p.name;
                    return (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => setMainFormIcon(isSelected ? "" : p.name)}
                        className={`flex flex-col items-center gap-1 p-2 rounded-lg border text-[10px] transition-all cursor-pointer ${
                          isSelected
                            ? "border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--brand)] font-bold shadow-sm"
                            : "border-[var(--line)] bg-[var(--surface-soft)] text-[var(--muted)] hover:text-[var(--foreground)]"
                        }`}
                      >
                        <IconComp className="size-4" />
                        <span className="truncate w-full text-center">{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => setIsMainMenuModalOpen(false)}
                  className="h-9 px-4 rounded-lg border border-[var(--line)] text-xs text-[var(--muted)] hover:bg-[var(--surface-soft)] cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-lg bg-[var(--brand)] hover:bg-[var(--brand-strong)] text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  {editingMainMenu ? "대메뉴 수정 완료" : "대메뉴 생성 완료"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
