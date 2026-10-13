"use client";

import { useState, useTransition, useMemo } from "react";
import { 
  Shield, 
  X, 
  Loader2, 
  Check, 
  ChevronRight, 
  ChevronDown, 
  Folder, 
  FolderOpen, 
  FileText,
  Users,
  Layers,
  Info,
  CheckCircle2,
  ShieldCheck,
  Crown
} from "lucide-react";
import { saveUserPermissions, getUserPermissions } from "@/app/actions/admin-menus";
import { 
  PermissionGroupItem, 
  assignUserToGroups, 
  getUserAssignedGroups 
} from "@/app/actions/admin-groups";

type Menu = {
  id: string;
  code: string;
  name: string;
  type: string;
  parentId: string | null;
  sortOrder: number;
};

export function PermissionModal({ 
  userId, 
  userName, 
  allMenus,
  availableGroups = [],
  initialAssignedGroupIds = [],
  onSuccess,
}: { 
  userId: string;
  userName: string;
  allMenus: Menu[];
  availableGroups?: PermissionGroupItem[];
  initialAssignedGroupIds?: string[];
  onSuccess?: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<"groups" | "menus">("groups");

  // Groups and Direct Menu IDs
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<string>>(new Set(initialAssignedGroupIds));
  const [selectedMenuIds, setSelectedMenuIds] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  
  // UI State: track expanded nodes by unique identifier
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set(["CAT_TOP", "CAT_SIDE"]));

  async function openModal() {
    setIsOpen(true);
    setIsLoading(true);
    setMessage(null);
    setActiveTab("groups");
    setExpandedNodes(new Set(["CAT_TOP", "CAT_SIDE"]));
    try {
      const [directPerms, assignedGroups] = await Promise.all([
        getUserPermissions(userId),
        getUserAssignedGroups(userId),
      ]);
      setSelectedMenuIds(new Set(directPerms));
      setSelectedGroupIds(new Set(assignedGroups));
    } catch (err) {
      console.error("Failed to load user permissions or groups:", err);
    } finally {
      setIsLoading(false);
    }
  }

  function toggleGroup(groupId: string) {
    setSelectedGroupIds(prev => {
      const next = new Set(prev);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  }

  // 관리자 그룹(GRP_SYSTEM / GRP_ADMIN) 탐색 및 관리자 권한 상태 계산
  const adminGroup = useMemo(() => {
    return availableGroups.find(
      (g) =>
        g.code === "GRP_SYSTEM" ||
        g.code === "GRP_ADMIN" ||
        g.name.includes("시스템/운영") ||
        g.name.includes("관리자")
    );
  }, [availableGroups]);

  const isSuperAdmin = userId.toLowerCase() === "admin";
  const isAdmin = isSuperAdmin || (adminGroup ? selectedGroupIds.has(adminGroup.id) : false);

  const handleToggleAdminRole = () => {
    if (isSuperAdmin) return;
    if (!adminGroup) return;
    setSelectedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(adminGroup.id)) {
        next.delete(adminGroup.id);
      } else {
        next.add(adminGroup.id);
      }
      return next;
    });
  };

  function toggleExpand(nodeId: string) {
    setExpandedNodes(prev => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  }

  function toggleMenu(menuId: string, isMainMenu: boolean = false) {
    const next = new Set(selectedMenuIds);
    const isCurrentlySelected = next.has(menuId);
    
    if (isCurrentlySelected) {
      next.delete(menuId);
    } else {
      next.add(menuId);
    }

    if (isMainMenu) {
      const mainMenuCode = allMenus.find(m => m.id === menuId)?.code;
      if (mainMenuCode) {
        const subMenus = allMenus.filter(m => m.parentId === mainMenuCode);
        subMenus.forEach(sub => {
          if (isCurrentlySelected) next.delete(sub.id);
          else next.add(sub.id);
        });
      }
    } else {
      if (!isCurrentlySelected) {
        const subMenu = allMenus.find(m => m.id === menuId);
        if (subMenu?.parentId) {
          const parentMenu = allMenus.find(m => m.code === subMenu.parentId);
          if (parentMenu) next.add(parentMenu.id);
        }
      }
    }

    setSelectedMenuIds(next);
  }

  function toggleCategory(categoryPrefix: "TOP" | "SIDE") {
    const categoryMenus = allMenus.filter(m => m.type.includes(categoryPrefix));
    const allSelected = categoryMenus.every(m => selectedMenuIds.has(m.id));
    
    const next = new Set(selectedMenuIds);
    categoryMenus.forEach(m => {
      if (allSelected) next.delete(m.id);
      else next.add(m.id);
    });
    setSelectedMenuIds(next);
  }

  // Set of menu IDs inherited from selected groups
  const inheritedMenuIds = useMemo(() => {
    const set = new Set<string>();
    for (const group of availableGroups) {
      if (selectedGroupIds.has(group.id)) {
        for (const m of group.menus) {
          set.add(m.id);
        }
      }
    }
    return set;
  }, [availableGroups, selectedGroupIds]);

  function handleSave() {
    startTransition(async () => {
      setMessage(null);
      try {
        const [groupRes, menuRes] = await Promise.all([
          assignUserToGroups(userId, Array.from(selectedGroupIds)),
          saveUserPermissions(userId, Array.from(selectedMenuIds)),
        ]);

        if (groupRes.success && menuRes.success) {
          setMessage({ type: "success", text: "권한 그룹 및 메뉴 권한이 성공적으로 저장되었습니다." });
          setTimeout(() => {
            setIsOpen(false);
            onSuccess?.();
          }, 1200);
        } else {
          const errorMsg = groupRes.error || menuRes.error || "권한 저장 중 오류가 발생했습니다.";
          setMessage({ type: "error", text: errorMsg });
        }
      } catch (err) {
        console.error(err);
        setMessage({ type: "error", text: "서버 통신 오류가 발생했습니다." });
      }
    });
  }

  // Hierarchy Data Structure
  const hierarchy = useMemo(() => {
    const topMains = allMenus.filter(m => m.type === "TOP_MAIN").sort((a, b) => a.sortOrder - b.sortOrder);
    const sideMains = allMenus.filter(m => m.type === "SIDE_MAIN").sort((a, b) => a.sortOrder - b.sortOrder);

    const buildChildren = (mainMenuCode: string) => {
      return allMenus.filter(m => m.parentId === mainMenuCode).sort((a, b) => a.sortOrder - b.sortOrder);
    };

    return [
      {
        id: "CAT_TOP",
        label: "상단 메뉴 (Top Menus)",
        prefix: "TOP",
        children: topMains.map(main => ({ ...main, children: buildChildren(main.code) }))
      },
      {
        id: "CAT_SIDE",
        label: "측면 메뉴 (Side Menus)",
        prefix: "SIDE",
        children: sideMains.map(main => ({ ...main, children: buildChildren(main.code) }))
      }
    ];
  }, [allMenus]);

  return (
    <>
      <button 
        onClick={openModal}
        className="inline-flex h-8 items-center gap-1.5 rounded bg-[var(--surface-soft)] border border-[var(--line)] px-2.5 text-xs font-semibold text-[var(--foreground)] hover:border-[var(--brand)] hover:text-[var(--brand)] transition-colors"
        title="권한 및 그룹 설정"
      >
        <Shield className="size-3.5 text-[var(--brand)]" />
        권한 설정
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[var(--surface)] w-full max-w-3xl rounded-xl shadow-2xl border border-[var(--line)] flex flex-col max-h-[90vh]">
            
            {/* Header */}
            <div className="flex flex-col p-5 border-b border-[var(--line)] gap-3 bg-[var(--surface)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-[var(--brand)]/10 text-[var(--brand)] border border-[var(--brand)]/20">
                    <Shield className="size-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-lg text-[var(--foreground)]">{userName} 권한 관리</h3>
                    <p className="text-xs text-[var(--muted)]">
                      권한 그룹을 배정하여 여러 메뉴를 일괄 부여하거나, 개별 메뉴 권한을 추가로 조정할 수 있습니다.
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsOpen(false)} 
                  className="text-[var(--muted)] hover:text-[var(--foreground)] p-1 rounded-md hover:bg-[var(--line)] transition"
                >
                  <X className="size-5" />
                </button>
              </div>

              {/* Tabs */}
              <div className="flex gap-2 border-b border-[var(--line)] -mb-5 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("groups")}
                  className={`flex items-center gap-2 pb-3 px-3 text-sm font-bold border-b-2 transition-colors ${
                    activeTab === "groups"
                      ? "border-[var(--brand)] text-[var(--brand)]"
                      : "border-transparent text-[var(--muted)] hover:text-[var(--foreground)]"
                  }`}
                >
                  <Layers className="size-4" />
                  소속 권한 그룹 배정 (추천)
                  {selectedGroupIds.size > 0 && (
                    <span className="rounded-full bg-[var(--brand)]/15 px-2 py-0.5 text-xs text-[var(--brand)] font-bold">
                      {selectedGroupIds.size}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("menus")}
                  className={`flex items-center gap-2 pb-3 px-3 text-sm font-bold border-b-2 transition-colors ${
                    activeTab === "menus"
                      ? "border-[var(--brand)] text-[var(--brand)]"
                      : "border-transparent text-[var(--muted)] hover:text-[var(--foreground)]"
                  }`}
                >
                  <Folder className="size-4" />
                  개별 메뉴 직접 권한 (상세)
                  {selectedMenuIds.size > 0 && (
                    <span className="rounded-full bg-[var(--surface-soft)] px-2 py-0.5 text-xs text-[var(--foreground)] font-bold border border-[var(--line)]">
                      {selectedMenuIds.size}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[var(--background)]">
              {isLoading ? (
                <div className="flex justify-center items-center py-24 flex-col gap-3">
                  <Loader2 className="size-8 animate-spin text-[var(--brand)]" />
                  <p className="text-xs text-[var(--muted)]">사용자 권한 정보 불러오는 중...</p>
                </div>
              ) : activeTab === "groups" ? (
                /* Tab 1: Group Assignment */
                <div className="space-y-4">
                  {/* 시스템 관리자(ADMIN) 권한 퀵 설정 카드 */}
                  <div className={`p-4 rounded-xl border transition-all ${
                    isAdmin
                      ? "bg-amber-50/70 border-amber-300 shadow-xs"
                      : "bg-[var(--surface-soft)]/60 border-[var(--line)]"
                  }`}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className={`p-2.5 rounded-lg shrink-0 ${isAdmin ? "bg-amber-500 text-white shadow-xs" : "bg-gray-200 text-gray-500"}`}>
                          <Crown className="size-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-sm text-[var(--foreground)]">시스템 관리자(ADMIN) 권한</h4>
                            {isAdmin ? (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1">
                                <ShieldCheck className="size-3" />
                                👑 관리자 권한 활성화됨
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 text-gray-600 border border-gray-200">
                                일반 사용자 (USER)
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
                            {isAdmin
                              ? "포트 3001 관리자 콘솔 로그인, 사용자 계정 및 권한 설정, 사이트 관리 권한이 모두 활성화되어 있습니다."
                              : "현재 일반 ERP 사용자 권한입니다. 스위치를 켜면 포트 3001 관리자 콘솔에 접근할 수 있습니다."}
                          </p>
                        </div>
                      </div>

                      {/* Toggle Switch */}
                      <div className="shrink-0 flex items-center gap-2">
                        {isSuperAdmin ? (
                          <span className="text-xs font-semibold px-2.5 py-1 rounded bg-amber-200/80 text-amber-900 border border-amber-300">
                            최고 관리자 (고정)
                          </span>
                        ) : (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isAdmin}
                            onClick={handleToggleAdminRole}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                              isAdmin ? "bg-amber-500" : "bg-gray-300 hover:bg-gray-400"
                            }`}
                            title={isAdmin ? "관리자 권한 해제" : "관리자 권한 부여"}
                          >
                            <span
                              className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                isAdmin ? "translate-x-5" : "translate-x-0"
                              }`}
                            />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[var(--brand)]/5 border border-[var(--brand)]/20 text-xs text-[var(--foreground)]">
                    <Info className="size-4 text-[var(--brand)] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-[var(--brand)]">소속 권한 그룹 배정 안내</p>
                      <p className="text-[var(--muted)] mt-0.5 leading-relaxed">
                        사용자가 속한 그룹에 포함된 모든 메뉴는 자동으로 권한이 부여됩니다. 여러 그룹에 동시 가입할 수 있으며, 메뉴 권한은 합집합으로 누적 적용됩니다.
                      </p>
                    </div>
                  </div>

                  {availableGroups.length === 0 ? (
                    <div className="text-center py-12 border border-dashed border-[var(--line)] rounded-xl bg-[var(--surface)]">
                      <Layers className="size-10 text-[var(--muted)] mx-auto mb-2 opacity-50" />
                      <p className="text-sm font-bold text-[var(--foreground)]">등록된 권한 그룹이 없습니다.</p>
                      <p className="text-xs text-[var(--muted)] mt-1">
                        관리자 메뉴의 [권한 그룹 관리]에서 먼저 그룹을 생성해주세요.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3">
                      {availableGroups.map((group) => {
                        const isAssigned = selectedGroupIds.has(group.id);
                        const isAdminGroup =
                          group.code === "GRP_SYSTEM" ||
                          group.code === "GRP_ADMIN" ||
                          group.name.includes("시스템/운영") ||
                          group.name.includes("관리자");

                        return (
                          <div
                            key={group.id}
                            onClick={() => toggleGroup(group.id)}
                            className={`p-4 rounded-xl border transition-all cursor-pointer select-none flex flex-col gap-3 ${
                              isAssigned
                                ? isAdminGroup
                                  ? "bg-amber-50/50 border-amber-400 shadow-sm ring-1 ring-amber-300"
                                  : "bg-[var(--surface)] border-[var(--brand)] shadow-sm ring-1 ring-[var(--brand)]/20"
                                : "bg-[var(--surface)] border-[var(--line)] hover:border-[var(--brand)]/50 opacity-80 hover:opacity-100"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-3">
                                <div className="mt-0.5">
                                  <input
                                    type="checkbox"
                                    checked={isAssigned}
                                    onChange={() => {}} // Handled by container onClick
                                    className={`w-4 h-4 rounded cursor-pointer ${
                                      isAdminGroup
                                        ? "border-amber-400 text-amber-500 focus:ring-amber-400"
                                        : "border-[var(--line)] text-[var(--brand)] focus:ring-[var(--brand)]"
                                    }`}
                                  />
                                </div>
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h4 className="font-bold text-sm text-[var(--foreground)]">{group.name}</h4>
                                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-soft)] text-[var(--muted)] border border-[var(--line)]">
                                      {group.code}
                                    </span>
                                    {isAdminGroup && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                        👑 관리자 콘솔 접근 권한 그룹
                                      </span>
                                    )}
                                  </div>
                                  {group.description && (
                                    <p className="text-xs text-[var(--muted)] mt-1">{group.description}</p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span className="inline-flex items-center gap-1 rounded bg-[var(--surface-soft)] px-2 py-1 text-xs font-semibold text-[var(--muted)] border border-[var(--line)]">
                                  <Folder className="size-3 text-[var(--brand)]" />
                                  메뉴 {group.menuCount}개
                                </span>
                              </div>
                            </div>

                            {/* Menu Preview Badges */}
                            {group.menus && group.menus.length > 0 && (
                              <div className="pt-2 border-t border-[var(--line)] flex flex-wrap gap-1.5 items-center">
                                <span className="text-[11px] text-[var(--muted)] mr-1">포함 메뉴:</span>
                                {group.menus.slice(0, 6).map((m) => (
                                  <span
                                    key={m.id}
                                    className="px-1.5 py-0.5 rounded text-[11px] bg-[var(--surface-soft)] text-[var(--foreground)] border border-[var(--line)] font-medium"
                                  >
                                    {m.name}
                                  </span>
                                ))}
                                {group.menus.length > 6 && (
                                  <span className="text-[11px] text-[var(--muted)] font-semibold">
                                    +{group.menus.length - 6}개 더보기
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                /* Tab 2: Direct Menu Permissions */
                <div className="space-y-4">
                  <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[var(--surface-soft)] border border-[var(--line)] text-xs text-[var(--muted)]">
                    <Info className="size-4 text-[var(--brand)] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-[var(--foreground)]">개별 직접 권한 설정:</span>
                      {" "}특정 사용자에게만 예외적으로 추가 메뉴를 열어주어야 할 때 체크하세요. 그룹으로 이미 부여된 메뉴는{" "}
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-teal-50 text-teal-700 text-[10px] font-bold">
                        그룹 상속
                      </span>{" "}
                      태그로 표시됩니다.
                    </div>
                  </div>

                  <div className="space-y-4">
                    {hierarchy.map(category => {
                      const categoryMenus = allMenus.filter(m => m.type.includes(category.prefix));
                      const isAllSelected = categoryMenus.length > 0 && categoryMenus.every(m => selectedMenuIds.has(m.id));
                      const isPartiallySelected = !isAllSelected && categoryMenus.some(m => selectedMenuIds.has(m.id));
                      const isExpanded = expandedNodes.has(category.id);

                      return (
                        <div key={category.id} className="border border-[var(--line)] rounded-lg overflow-hidden bg-[var(--surface)] shadow-sm">
                          {/* Level 1: Category */}
                          <div className="flex items-center gap-2 p-3 bg-[var(--surface-soft)] hover:bg-[var(--line)] border-b border-[var(--line)] transition-colors">
                            <button onClick={() => toggleExpand(category.id)} className="p-1 rounded hover:bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--foreground)]">
                              {isExpanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                            </button>
                            
                            <label className="flex items-center gap-3 cursor-pointer flex-1">
                              <div className="relative flex items-center justify-center">
                                <input 
                                  type="checkbox"
                                  checked={isAllSelected}
                                  onChange={() => toggleCategory(category.prefix as any)}
                                  className="w-4 h-4 rounded border-[var(--line)] text-[var(--brand)] focus:ring-[var(--brand)] appearance-none bg-[var(--surface)] checked:bg-[var(--brand)] checked:border-[var(--brand)]"
                                />
                                {isAllSelected && !isPartiallySelected && (
                                  <Check className="absolute size-3 text-white pointer-events-none" strokeWidth={3} />
                                )}
                                {isPartiallySelected && (
                                  <div className="absolute w-2 h-0.5 bg-[var(--brand)] rounded-full pointer-events-none" />
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                {isExpanded ? <FolderOpen className="size-4 text-[var(--brand)]" /> : <Folder className="size-4 text-[var(--brand)]" />}
                                <span className="font-bold text-sm text-[var(--foreground)]">{category.label}</span>
                              </div>
                            </label>
                          </div>

                          {/* Level 2: Main Menus */}
                          {isExpanded && (
                            <div className="flex flex-col py-1">
                              {category.children.length === 0 ? (
                                <div className="p-3 text-xs text-[var(--muted)] pl-12">등록된 메뉴가 없습니다.</div>
                              ) : category.children.map(mainMenu => {
                                const isMenuExpanded = expandedNodes.has(mainMenu.id);
                                const isMainSelected = selectedMenuIds.has(mainMenu.id);
                                const isAllSubSelected = mainMenu.children.length > 0 && mainMenu.children.every(s => selectedMenuIds.has(s.id));
                                const isPartiallySubSelected = !isAllSubSelected && mainMenu.children.some(s => selectedMenuIds.has(s.id));
                                const showPartial = !isAllSubSelected && (isMainSelected || isPartiallySubSelected);
                                const isMainInherited = inheritedMenuIds.has(mainMenu.id);

                                return (
                                  <div key={mainMenu.id} className="flex flex-col">
                                    <div className="flex items-center gap-2 py-2 px-3 pl-9 hover:bg-[var(--background)] transition-colors">
                                      <button 
                                        onClick={() => toggleExpand(mainMenu.id)} 
                                        className={`p-1 rounded hover:bg-[var(--surface-soft)] text-[var(--muted)] hover:text-[var(--foreground)] ${mainMenu.children.length === 0 ? 'invisible' : ''}`}
                                      >
                                        {isMenuExpanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                                      </button>

                                      <label className="flex items-center gap-3 cursor-pointer flex-1">
                                        <div className="relative flex items-center justify-center">
                                          <input 
                                            type="checkbox"
                                            checked={isMainSelected}
                                            onChange={() => toggleMenu(mainMenu.id, true)}
                                            className="w-4 h-4 rounded border-[var(--line)] text-[var(--brand)] focus:ring-[var(--brand)] appearance-none bg-[var(--surface)] checked:bg-[var(--brand)] checked:border-[var(--brand)]"
                                          />
                                          {isMainSelected && !showPartial && (
                                            <Check className="absolute size-3 text-white pointer-events-none" strokeWidth={3} />
                                          )}
                                          {showPartial && (
                                            <div className="absolute w-2 h-0.5 bg-[var(--brand)] rounded-full pointer-events-none" />
                                          )}
                                        </div>
                                        <div className="flex items-center gap-2">
                                          {isMenuExpanded ? <FolderOpen className="size-4 text-[var(--brand-strong)]" /> : <Folder className="size-4 text-[var(--brand-strong)]" />}
                                          <span className={`text-sm font-semibold ${isMainSelected ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'}`}>
                                            {mainMenu.name}
                                          </span>
                                          {isMainInherited && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200">
                                              그룹 상속
                                            </span>
                                          )}
                                        </div>
                                      </label>
                                    </div>

                                    {/* Level 3: Sub Menus */}
                                    {isMenuExpanded && mainMenu.children.length > 0 && (
                                      <div className="flex flex-col pb-2 relative">
                                        <div className="absolute left-[3.25rem] top-0 bottom-4 w-px bg-[var(--line)]" />
                                        
                                        {mainMenu.children.map(subMenu => {
                                          const isSubSelected = selectedMenuIds.has(subMenu.id);
                                          const isSubInherited = inheritedMenuIds.has(subMenu.id);
                                          return (
                                            <label key={subMenu.id} className="flex items-center gap-3 py-1.5 px-3 pl-[4.5rem] hover:bg-[var(--background)] cursor-pointer transition-colors relative">
                                              <div className="absolute left-[3.25rem] top-1/2 w-3 h-px bg-[var(--line)]" />
                                              
                                              <div className="relative flex items-center justify-center">
                                                <input 
                                                  type="checkbox"
                                                  checked={isSubSelected}
                                                  onChange={() => toggleMenu(subMenu.id, false)}
                                                  className="w-3.5 h-3.5 rounded border-[var(--line)] text-[var(--brand)] focus:ring-[var(--brand)] appearance-none bg-[var(--surface)] checked:bg-[var(--brand)] checked:border-[var(--brand)]"
                                                />
                                                {isSubSelected && (
                                                  <Check className="absolute size-2.5 text-white pointer-events-none" strokeWidth={3} />
                                                )}
                                              </div>
                                              <div className="flex items-center gap-2">
                                                <FileText className="size-3.5 text-[var(--muted)]" />
                                                <span className={`text-xs ${isSubSelected ? 'text-[var(--brand-strong)] font-bold' : 'text-[var(--muted)] font-medium'}`}>
                                                  {subMenu.name}
                                                </span>
                                                {isSubInherited && (
                                                  <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-teal-50 text-teal-700 border border-teal-200">
                                                    그룹 상속
                                                  </span>
                                                )}
                                              </div>
                                            </label>
                                          );
                                        })}
                                      </div>
                                    )}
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
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-[var(--line)] bg-[var(--surface-soft)] flex items-center justify-between rounded-b-xl">
              <div className="text-sm">
                {message && (
                  <span className={`font-semibold flex items-center gap-1.5 ${message.type === "success" ? "text-teal-600" : "text-red-500"}`}>
                    {message.type === "success" && <CheckCircle2 className="size-4" />}
                    {message.text}
                  </span>
                )}
                {!message && !isLoading && (
                  <div className="flex items-center gap-3 text-xs text-[var(--muted)]">
                    <span>
                      선택된 그룹: <strong className="text-[var(--brand)]">{selectedGroupIds.size}</strong>개
                    </span>
                    <span>•</span>
                    <span>
                      개별 메뉴: <strong className="text-[var(--brand)]">{selectedMenuIds.size}</strong>개
                    </span>
                    {inheritedMenuIds.size > 0 && (
                      <>
                        <span>•</span>
                        <span className="text-teal-700 font-semibold">
                          그룹 상속 메뉴: {inheritedMenuIds.size}개
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                <button 
                  onClick={() => setIsOpen(false)}
                  className="px-4 py-2 rounded text-sm font-semibold text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--line)] transition"
                >
                  닫기
                </button>
                <button 
                  onClick={handleSave}
                  disabled={isPending || isLoading}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded bg-[var(--brand)] hover:bg-[var(--brand-strong)] text-white text-sm font-bold disabled:opacity-50 transition shadow-sm"
                >
                  {isPending ? <Loader2 className="size-4 animate-spin" /> : "저장 적용"}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </>
  );
}
