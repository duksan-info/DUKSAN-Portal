"use client";

import { useState, useTransition, useMemo, useCallback } from "react";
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
  Layers,
  Info,
  CheckCircle2,
  ShieldCheck,
  Crown,
  Search,
  ChevronsUpDown,
  ChevronsDownUp,
  Sparkles,
} from "lucide-react";
import { saveUserPermissions, getUserPermissions } from "@/app/actions/admin-menus";
import {
  PermissionGroupItem,
  assignUserToGroups,
  getUserAssignedGroups,
} from "@/app/actions/admin-groups";
import {
  getSingleUserAiAccess,
  setSingleUserAiAccess,
} from "@/app/actions/global-access";
import {
  buildThreeTierTreeFromMenus,
  type EnrichedMenuItem,
  type ThreeTierTreeNode,
} from "@/lib/menu-tree";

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
  allMenus: EnrichedMenuItem[];
  availableGroups?: PermissionGroupItem[];
  initialAssignedGroupIds?: string[];
  onSuccess?: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<"groups" | "menus">("groups");

  // Groups and Direct Menu IDs
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<string>>(
    new Set(initialAssignedGroupIds)
  );
  const [selectedMenuIds, setSelectedMenuIds] = useState<Set<string>>(new Set());
  const [canAccessAi, setCanAccessAi] = useState<boolean>(
    userId.toLowerCase() === "admin"
  );
  const [menuSearch, setMenuSearch] = useState("");
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // 3-Tier 메뉴 트리 (기능 -> 프로세스 -> 프로그램)
  const threeTierTree = useMemo<ThreeTierTreeNode[]>(() => {
    return buildThreeTierTreeFromMenus(allMenus);
  }, [allMenus]);

  // 실제 할당 가능한 리프 프로그램 맵 및 ID 목록
  const assignableMenuMap = useMemo(() => {
    const map = new Map<string, EnrichedMenuItem>();
    for (const m of allMenus) {
      if (!m.type.includes("MAIN") && m.isVisible !== false) {
        map.set(m.id, m);
      }
    }
    return map;
  }, [allMenus]);

  const allLeafMenuIds = useMemo(() => {
    return Array.from(assignableMenuMap.keys());
  }, [assignableMenuMap]);

  // 트리 내 모든 폴더(FUNCTION / PROCESS) ID 수집
  const allFolderNodeIds = useMemo(() => {
    const ids: string[] = [];
    const walk = (nodes: ThreeTierTreeNode[]) => {
      for (const n of nodes) {
        if (n.type !== "PROGRAM") {
          ids.push(n.id);
          if (n.children.length > 0) walk(n.children);
        }
      }
    };
    walk(threeTierTree);
    return ids;
  }, [threeTierTree]);

  // UI State: track expanded nodes by unique identifier
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());

  async function openModal() {
    setIsOpen(true);
    setIsLoading(true);
    setMessage(null);
    setMenuSearch("");
    setActiveTab("groups");
    setExpandedNodes(new Set(allFolderNodeIds));
    try {
      const [directPerms, assignedGroups, aiAccess] = await Promise.all([
        getUserPermissions(userId),
        getUserAssignedGroups(userId),
        getSingleUserAiAccess(userId),
      ]);
      setSelectedMenuIds(
        new Set(directPerms.filter((id) => assignableMenuMap.has(id)))
      );
      setSelectedGroupIds(new Set(assignedGroups));
      setCanAccessAi(
        userId.toLowerCase() === "admin" ? true : Boolean(aiAccess.canAccessAi)
      );
    } catch (err) {
      console.error("Failed to load user permissions or groups:", err);
    } finally {
      setIsLoading(false);
    }
  }

  function toggleGroup(groupId: string) {
    setSelectedGroupIds((prev) => {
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
        g.code.startsWith("GRP_ADMIN_") ||
        g.name.includes("시스템/운영") ||
        g.name.includes("관리자") ||
        Boolean(g.description && g.description.includes("관리자 콘솔"))
    );
  }, [availableGroups]);

  const isSuperAdmin = userId.toLowerCase() === "admin";
  const isAdmin =
    isSuperAdmin ||
    availableGroups.some(
      (g) =>
        selectedGroupIds.has(g.id) &&
        (g.code === "GRP_SYSTEM" ||
          g.code === "GRP_ADMIN" ||
          g.code.startsWith("GRP_ADMIN_") ||
          g.name.includes("시스템/운영") ||
          g.name.includes("관리자") ||
          Boolean(g.description && g.description.includes("관리자 콘솔")))
    );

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
    setExpandedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  }

  // 3-Tier 노드(FUNCTION, PROCESS, PROGRAM) 일괄 선택/해제
  function toggleTreeNodeSelection(leafIds: string[]) {
    if (leafIds.length === 0) return;
    setSelectedMenuIds((prev) => {
      const next = new Set(prev);
      const allSelected = leafIds.every((id) => next.has(id));
      if (allSelected) {
        leafIds.forEach((id) => next.delete(id));
      } else {
        leafIds.forEach((id) => next.add(id));
      }
      return next;
    });
  }

  // Set of menu IDs inherited from selected groups
  const inheritedMenuIds = useMemo(() => {
    const set = new Set<string>();
    for (const group of availableGroups) {
      if (selectedGroupIds.has(group.id)) {
        for (const m of group.menus) {
          if (assignableMenuMap.has(m.id)) {
            set.add(m.id);
          }
        }
      }
    }
    return set;
  }, [availableGroups, selectedGroupIds, assignableMenuMap]);

  // 검색어로 3-Tier 트리 필터링
  const filterTreeBySearch = useCallback(
    (nodes: ThreeTierTreeNode[], query: string): ThreeTierTreeNode[] => {
      if (!query.trim()) return nodes;
      const q = query.trim().toLowerCase();

      const filterNode = (node: ThreeTierTreeNode): ThreeTierTreeNode | null => {
        const selfMatches =
          node.name.toLowerCase().includes(q) ||
          node.code.toLowerCase().includes(q) ||
          (node.processBreadcrumb && node.processBreadcrumb.toLowerCase().includes(q));

        if (node.type === "PROGRAM") {
          return selfMatches ? node : null;
        }

        if (selfMatches) {
          return node;
        }

        const matchedChildren = node.children
          .map(filterNode)
          .filter((c): c is ThreeTierTreeNode => Boolean(c));

        if (matchedChildren.length === 0) {
          return null;
        }

        return {
          ...node,
          children: matchedChildren,
          leafMenuIds: matchedChildren.flatMap((c) => c.leafMenuIds),
        };
      };

      return nodes.map(filterNode).filter((n): n is ThreeTierTreeNode => Boolean(n));
    },
    []
  );

  const filteredTree = useMemo(() => {
    return filterTreeBySearch(threeTierTree, menuSearch);
  }, [threeTierTree, menuSearch, filterTreeBySearch]);

  function handleSave() {
    startTransition(async () => {
      setMessage(null);
      try {
        const cleanMenuIds = Array.from(selectedMenuIds).filter((id) =>
          assignableMenuMap.has(id)
        );
        const [groupRes, menuRes, aiRes] = await Promise.all([
          assignUserToGroups(userId, Array.from(selectedGroupIds)),
          saveUserPermissions(userId, cleanMenuIds),
          setSingleUserAiAccess(userId, isSuperAdmin ? true : canAccessAi),
        ]);

        if (groupRes.success && menuRes.success && aiRes.success) {
          setMessage({
            type: "success",
            text: "권한 그룹, 메뉴 권한 및 AI 챗봇 사용 권한이 성공적으로 저장되었습니다.",
          });
          setTimeout(() => {
            setIsOpen(false);
            onSuccess?.();
          }, 1200);
        } else {
          const errorMsg =
            groupRes.error ||
            menuRes.error ||
            aiRes.error ||
            "권한 저장 중 오류가 발생했습니다.";
          setMessage({ type: "error", text: errorMsg });
        }
      } catch (err) {
        console.error(err);
        setMessage({ type: "error", text: "서버 통신 오류가 발생했습니다." });
      }
    });
  }

  // 프로세스 및 프로그램 노드 재귀 렌더러
  const renderProcessOrProgramNode = (node: ThreeTierTreeNode, depth: number = 0) => {
    if (node.type === "PROGRAM") {
      const isSelected = selectedMenuIds.has(node.id);
      const isInherited = inheritedMenuIds.has(node.id);

      return (
        <label
          key={node.id}
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
            isSelected
              ? "bg-[var(--brand)]/10 border-[var(--brand)]/40 text-[var(--foreground)] font-semibold"
              : isInherited
              ? "bg-teal-50/40 border-teal-200/80 text-[var(--foreground)]"
              : "bg-[var(--surface)] border-[var(--line)] hover:bg-[var(--surface-soft)] text-[var(--muted)]"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative flex items-center justify-center shrink-0">
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => toggleTreeNodeSelection([node.id])}
                className="w-3.5 h-3.5 rounded border-[var(--line)] text-[var(--brand)] focus:ring-[var(--brand)] appearance-none bg-[var(--surface)] checked:bg-[var(--brand)] checked:border-[var(--brand)] cursor-pointer"
              />
              {isSelected && (
                <Check
                  className="absolute size-2.5 text-white pointer-events-none"
                  strokeWidth={3}
                />
              )}
            </div>
            <FileText className="size-3.5 text-[var(--muted)] shrink-0" />
            <span
              className={`text-xs truncate ${
                isSelected ? "text-[var(--brand-strong)] font-bold" : "font-medium"
              }`}
            >
              {node.name}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isInherited && (
              <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-teal-50 text-teal-700 border border-teal-200">
                그룹 상속
              </span>
            )}
            <span className="text-[10px] font-mono text-[var(--muted)]">{node.code}</span>
          </div>
        </label>
      );
    }

    // PROCESS 노드 렌더링
    const isExpanded = Boolean(menuSearch.trim()) || expandedNodes.has(node.id);
    const totalCount = node.leafMenuIds.length;
    const selectedCount = node.leafMenuIds.filter((id) => selectedMenuIds.has(id)).length;
    const inheritedCount = node.leafMenuIds.filter((id) => inheritedMenuIds.has(id)).length;
    const isAllSelected = totalCount > 0 && selectedCount === totalCount;
    const isPartialSelected = selectedCount > 0 && !isAllSelected;

    const childProcesses = node.children.filter((c) => c.type === "PROCESS");
    const childPrograms = node.children.filter((c) => c.type === "PROGRAM");

    return (
      <div
        key={node.id}
        className={`rounded-lg border border-[var(--line)] bg-[var(--surface)] overflow-hidden ${
          depth > 0 ? "ml-4 mt-2" : ""
        }`}
      >
        <div className="flex items-center justify-between px-3 py-2 bg-[var(--surface-soft)]/70 border-b border-[var(--line)]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => toggleExpand(node.id)}
              className="p-0.5 rounded hover:bg-[var(--line)] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
            >
              {isExpanded ? (
                <ChevronDown className="size-3.5" />
              ) : (
                <ChevronRight className="size-3.5" />
              )}
            </button>

            <label className="flex items-center gap-2 cursor-pointer select-none min-w-0">
              <div className="relative flex items-center justify-center">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  onChange={() => toggleTreeNodeSelection(node.leafMenuIds)}
                  className="w-3.5 h-3.5 rounded border-[var(--line)] text-[var(--brand)] focus:ring-[var(--brand)] appearance-none bg-[var(--surface)] checked:bg-[var(--brand)] checked:border-[var(--brand)] cursor-pointer"
                />
                {isAllSelected && (
                  <Check
                    className="absolute size-2.5 text-white pointer-events-none"
                    strokeWidth={3}
                  />
                )}
                {isPartialSelected && (
                  <div className="absolute w-2 h-0.5 bg-[var(--brand)] rounded-full pointer-events-none" />
                )}
              </div>
              {isExpanded ? (
                <FolderOpen className="size-3.5 text-amber-500 shrink-0" />
              ) : (
                <Folder className="size-3.5 text-amber-500 shrink-0" />
              )}
              <span className="text-xs font-semibold text-[var(--foreground)] truncate">
                {node.name}
              </span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 border border-amber-200 font-medium">
                프로세스
              </span>
              {inheritedCount > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-teal-50 text-teal-700 border border-teal-200">
                  그룹 상속 {inheritedCount}
                </span>
              )}
            </label>
          </div>

          <span className="text-[11px] font-mono text-[var(--muted)]">
            {selectedCount} / {totalCount}
          </span>
        </div>

        {isExpanded && (
          <div className="p-2.5 space-y-2 bg-[var(--surface)]">
            {childProcesses.length > 0 && (
              <div className="space-y-2">
                {childProcesses.map((cp) => renderProcessOrProgramNode(cp, depth + 1))}
              </div>
            )}
            {childPrograms.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {childPrograms.map((pg) => renderProcessOrProgramNode(pg, depth + 1))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <button
        onClick={openModal}
        className="inline-flex h-8 items-center gap-1.5 rounded bg-[var(--surface-soft)] border border-[var(--line)] px-2.5 text-xs font-semibold text-[var(--foreground)] hover:border-[var(--brand)] hover:text-[var(--brand)] transition-colors cursor-pointer"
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
                    <h3 className="font-bold text-lg text-[var(--foreground)]">
                      {userName} 권한 관리
                    </h3>
                    <p className="text-xs text-[var(--muted)]">
                      권한 그룹을 배정하여 여러 메뉴를 일괄 부여하거나, 3-Tier(기능 ➔ 프로세스 ➔ 프로그램) 구조에서 개별 메뉴 권한을 추가할 수 있습니다.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setIsOpen(false)}
                  className="text-[var(--muted)] hover:text-[var(--foreground)] p-1 rounded-md hover:bg-[var(--line)] transition cursor-pointer"
                >
                  <X className="size-5" />
                </button>
              </div>

              {/* Tabs */}
              <div className="flex gap-2 border-b border-[var(--line)] -mb-5 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("groups")}
                  className={`flex items-center gap-2 pb-3 px-3 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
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
                  className={`flex items-center gap-2 pb-3 px-3 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
                    activeTab === "menus"
                      ? "border-[var(--brand)] text-[var(--brand)]"
                      : "border-transparent text-[var(--muted)] hover:text-[var(--foreground)]"
                  }`}
                >
                  <Folder className="size-4" />
                  개별 메뉴 직접 권한 (3-Tier 상세)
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
                  <div
                    className={`p-4 rounded-xl border transition-all ${
                      isAdmin
                        ? "bg-amber-50/70 border-amber-300 shadow-xs"
                        : "bg-[var(--surface-soft)]/60 border-[var(--line)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`p-2.5 rounded-lg shrink-0 ${
                            isAdmin
                              ? "bg-amber-500 text-white shadow-xs"
                              : "bg-gray-200 text-gray-500"
                          }`}
                        >
                          <Crown className="size-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-sm text-[var(--foreground)]">
                              시스템 관리자(ADMIN) 권한
                            </h4>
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

                  {/* 사용자별 AI 챗봇 사용 권한 설정 카드 */}
                  <div
                    className={`p-4 rounded-xl border transition-all ${
                      canAccessAi
                        ? "bg-violet-50/70 border-violet-300 shadow-xs"
                        : "bg-[var(--surface-soft)]/60 border-[var(--line)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`p-2.5 rounded-lg shrink-0 ${
                            canAccessAi
                              ? "bg-violet-600 text-white shadow-xs"
                              : "bg-gray-200 text-gray-500"
                          }`}
                        >
                          <Sparkles className="size-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-bold text-sm text-[var(--foreground)]">
                              AI 챗봇 사용 권한
                            </h4>
                            {canAccessAi ? (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-violet-100 text-violet-800 border border-violet-300 flex items-center gap-1">
                                <Sparkles className="size-3" />
                                AI 챗봇 허용됨
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 text-gray-600 border border-gray-200">
                                차단됨 (기본값)
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
                            {canAccessAi
                              ? "해당 사용자의 포털 화면에 AI 챗봇 버튼이 표시되며, 본인이 접근 권한을 가진 화면 범위 내에서 안내·검색·질의응답을 이용할 수 있습니다."
                              : "현재 AI 챗봇 사용이 차단되어 있습니다. 스위치를 켜고 저장하면 이 사용자에게만 AI 챗봇 기능이 활성화됩니다."}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-2">
                        {isSuperAdmin ? (
                          <span className="text-xs font-semibold px-2.5 py-1 rounded bg-violet-200/80 text-violet-900 border border-violet-300">
                            기본 허용 (고정)
                          </span>
                        ) : (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={canAccessAi}
                            onClick={() => setCanAccessAi((prev) => !prev)}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                              canAccessAi ? "bg-violet-600" : "bg-gray-300 hover:bg-gray-400"
                            }`}
                            title={canAccessAi ? "AI 챗봇 사용 차단" : "AI 챗봇 사용 허용"}
                          >
                            <span
                              className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                canAccessAi ? "translate-x-5" : "translate-x-0"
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
                        사용자가 속한 그룹에 포함된 모든 프로그램 메뉴는 자동으로 권한이 부여됩니다. 여러 그룹에 동시 가입할 수 있으며, 메뉴 권한은 합집합으로 누적 적용됩니다.
                      </p>
                    </div>
                  </div>

                  {availableGroups.length === 0 ? (
                    <div className="text-center py-12 border border-dashed border-[var(--line)] rounded-xl bg-[var(--surface)]">
                      <Layers className="size-10 text-[var(--muted)] mx-auto mb-2 opacity-50" />
                      <p className="text-sm font-bold text-[var(--foreground)]">
                        등록된 권한 그룹이 없습니다.
                      </p>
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
                          group.code.startsWith("GRP_ADMIN_") ||
                          group.name.includes("시스템/운영") ||
                          group.name.includes("관리자") ||
                          Boolean(group.description && group.description.includes("관리자 콘솔"));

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
                                    onChange={() => {}}
                                    className={`w-4 h-4 rounded cursor-pointer ${
                                      isAdminGroup
                                        ? "border-amber-400 text-amber-500 focus:ring-amber-400"
                                        : "border-[var(--line)] text-[var(--brand)] focus:ring-[var(--brand)]"
                                    }`}
                                  />
                                </div>
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h4 className="font-bold text-sm text-[var(--foreground)]">
                                      {group.name}
                                    </h4>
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
                                    <p className="text-xs text-[var(--muted)] mt-1">
                                      {group.description}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span className="inline-flex items-center gap-1 rounded bg-[var(--surface-soft)] px-2 py-1 text-xs font-semibold text-[var(--muted)] border border-[var(--line)]">
                                  <Folder className="size-3 text-[var(--brand)]" />
                                  프로그램 {group.menuCount}개
                                </span>
                              </div>
                            </div>

                            {/* Menu Preview Badges */}
                            {group.menus && group.menus.length > 0 && (
                              <div className="pt-2 border-t border-[var(--line)] flex flex-wrap gap-1.5 items-center">
                                <span className="text-[11px] text-[var(--muted)] mr-1">
                                  포함 프로그램:
                                </span>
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
                /* Tab 2: 3-Tier Direct Menu Permissions */
                <div className="space-y-4">
                  <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[var(--surface-soft)] border border-[var(--line)] text-xs text-[var(--muted)]">
                    <Info className="size-4 text-[var(--brand)] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-[var(--foreground)]">
                        3-Tier 개별 직접 권한 설정 (기능 ➔ 프로세스 ➔ 프로그램):
                      </span>{" "}
                      특정 사용자에게만 예외적으로 추가 프로그램을 열어주어야 할 때 체크하세요. 소속 그룹으로 이미 부여된 프로그램은{" "}
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-teal-50 text-teal-700 text-[10px] font-bold border border-teal-200">
                        그룹 상속
                      </span>{" "}
                      태그로 표시됩니다.
                    </div>
                  </div>

                  {/* Search & Actions Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-[var(--line)] bg-[var(--surface)]">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="size-3.5 absolute left-3 top-2.5 text-[var(--muted)]" />
                      <input
                        type="text"
                        placeholder="메뉴기능, 프로세스, 프로그램명 또는 코드 검색..."
                        value={menuSearch}
                        onChange={(e) => setMenuSearch(e.target.value)}
                        className="w-full h-8 pl-8 pr-7 text-xs bg-[var(--background)] border border-[var(--line)] rounded-lg focus:outline-none focus:border-[var(--brand)]"
                      />
                      {menuSearch && (
                        <button
                          type="button"
                          onClick={() => setMenuSearch("")}
                          className="absolute right-2.5 top-2 text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setExpandedNodes(new Set(allFolderNodeIds))}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line)] bg-[var(--surface-soft)] text-[var(--foreground)] hover:bg-[var(--line)] cursor-pointer"
                      >
                        <ChevronsUpDown className="size-3" />
                        <span>전체 펼치기</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedNodes(new Set())}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line)] bg-[var(--surface-soft)] text-[var(--foreground)] hover:bg-[var(--line)] cursor-pointer"
                      >
                        <ChevronsDownUp className="size-3" />
                        <span>전체 접기</span>
                      </button>
                      <span className="text-[var(--line)]">|</span>
                      <button
                        type="button"
                        onClick={() => setSelectedMenuIds(new Set(allLeafMenuIds))}
                        className="text-[var(--brand)] hover:underline font-semibold cursor-pointer"
                      >
                        전체 선택
                      </button>
                      <span className="text-[var(--line)]">|</span>
                      <button
                        type="button"
                        onClick={() => setSelectedMenuIds(new Set())}
                        className="text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                      >
                        선택 해제
                      </button>
                    </div>
                  </div>

                  {/* 3-Tier Tree */}
                  <div className="space-y-4">
                    {filteredTree.length === 0 ? (
                      <div className="text-center py-12 text-xs text-[var(--muted)] border border-dashed border-[var(--line)] rounded-xl bg-[var(--surface)]">
                        일치하는 메뉴(기능/프로세스/프로그램)가 없습니다.
                      </div>
                    ) : (
                      filteredTree.map((fnNode) => {
                        const isFnExpanded =
                          Boolean(menuSearch.trim()) || expandedNodes.has(fnNode.id);
                        const totalLeafCount = fnNode.leafMenuIds.length;
                        const selectedLeafCount = fnNode.leafMenuIds.filter((id) =>
                          selectedMenuIds.has(id)
                        ).length;
                        const inheritedLeafCount = fnNode.leafMenuIds.filter((id) =>
                          inheritedMenuIds.has(id)
                        ).length;
                        const isFnAllSelected =
                          totalLeafCount > 0 && selectedLeafCount === totalLeafCount;
                        const isFnPartialSelected = selectedLeafCount > 0 && !isFnAllSelected;

                        return (
                          <div
                            key={fnNode.id}
                            className="border border-[var(--line)] rounded-xl overflow-hidden bg-[var(--surface)] shadow-xs"
                          >
                            {/* Level 1: MenuFunction Header */}
                            <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-[var(--surface-soft)] border-b border-[var(--line)]">
                              <div className="flex items-center gap-2 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(fnNode.id)}
                                  className="p-1 rounded hover:bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                                >
                                  {isFnExpanded ? (
                                    <ChevronDown className="size-4" />
                                  ) : (
                                    <ChevronRight className="size-4" />
                                  )}
                                </button>

                                <label className="flex items-center gap-2.5 cursor-pointer select-none flex-wrap">
                                  <div className="relative flex items-center justify-center">
                                    <input
                                      type="checkbox"
                                      checked={isFnAllSelected}
                                      onChange={() => toggleTreeNodeSelection(fnNode.leafMenuIds)}
                                      className="w-4 h-4 rounded border-[var(--line)] text-[var(--brand)] focus:ring-[var(--brand)] appearance-none bg-[var(--surface)] checked:bg-[var(--brand)] checked:border-[var(--brand)] cursor-pointer"
                                    />
                                    {isFnAllSelected && (
                                      <Check
                                        className="absolute size-3 text-white pointer-events-none"
                                        strokeWidth={3}
                                      />
                                    )}
                                    {isFnPartialSelected && (
                                      <div className="absolute w-2 h-0.5 bg-[var(--brand)] rounded-full pointer-events-none" />
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {isFnExpanded ? (
                                      <FolderOpen className="size-4 text-[var(--brand)]" />
                                    ) : (
                                      <Folder className="size-4 text-[var(--brand)]" />
                                    )}
                                    <span className="font-bold text-sm text-[var(--foreground)]">
                                      {fnNode.name}
                                    </span>
                                    <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[var(--brand)]/10 text-[var(--brand)] border border-[var(--brand)]/20">
                                      기능 · {fnNode.code}
                                    </span>
                                    {inheritedLeafCount > 0 && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200">
                                        그룹 상속 {inheritedLeafCount}개
                                      </span>
                                    )}
                                  </div>
                                </label>
                              </div>

                              <span
                                className={`text-xs font-mono px-2 py-0.5 rounded-full ${
                                  selectedLeafCount > 0
                                    ? "bg-[var(--brand)] text-white font-bold"
                                    : "bg-[var(--background)] text-[var(--muted)]"
                                }`}
                              >
                                {selectedLeafCount} / {totalLeafCount}
                              </span>
                            </div>

                            {/* Level 2: MenuProcess & Level 3: Program */}
                            {isFnExpanded && (
                              <div className="p-3 space-y-2.5 bg-[var(--background)]/40">
                                {fnNode.children.map((childNode) =>
                                  renderProcessOrProgramNode(childNode, 0)
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-[var(--line)] bg-[var(--surface-soft)] flex items-center justify-between rounded-b-xl">
              <div className="text-sm">
                {message && (
                  <span
                    className={`font-semibold flex items-center gap-1.5 ${
                      message.type === "success" ? "text-teal-600" : "text-red-500"
                    }`}
                  >
                    {message.type === "success" && <CheckCircle2 className="size-4" />}
                    {message.text}
                  </span>
                )}
                {!message && !isLoading && (
                  <div className="flex items-center gap-3 text-xs text-[var(--muted)]">
                    <span>
                      선택된 그룹:{" "}
                      <strong className="text-[var(--brand)]">{selectedGroupIds.size}</strong>개
                    </span>
                    <span>•</span>
                    <span>
                      개별 프로그램:{" "}
                      <strong className="text-[var(--brand)]">{selectedMenuIds.size}</strong>개
                    </span>
                    {inheritedMenuIds.size > 0 && (
                      <>
                        <span>•</span>
                        <span className="text-teal-700 font-semibold">
                          그룹 상속 프로그램: {inheritedMenuIds.size}개
                        </span>
                      </>
                    )}
                    <span>•</span>
                    <span
                      className={
                        canAccessAi ? "text-violet-700 font-semibold" : "text-gray-500"
                      }
                    >
                      AI 챗봇: {canAccessAi ? "허용" : "차단"}
                    </span>
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setIsOpen(false)}
                  className="px-4 py-2 rounded text-sm font-semibold text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--line)] transition cursor-pointer"
                >
                  닫기
                </button>
                <button
                  onClick={handleSave}
                  disabled={isPending || isLoading}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded bg-[var(--brand)] hover:bg-[var(--brand-strong)] text-white text-sm font-bold disabled:opacity-50 transition shadow-sm cursor-pointer"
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
