"use client";

import { useState, useTransition, useMemo, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Shield,
  Plus,
  Users,
  Layers,
  Settings2,
  Edit3,
  Trash2,
  X,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Folder,
  FolderOpen,
  FileText,
  ChevronRight,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Check,
} from "lucide-react";
import {
  PermissionGroupItem,
  createPermissionGroup,
  updatePermissionGroup,
  deletePermissionGroup,
} from "@/app/actions/admin-groups";
import { showConfirm } from "@/components/ui/confirm-modal";
import {
  buildThreeTierTreeFromMenus,
  type EnrichedMenuItem,
  type ThreeTierTreeNode,
} from "@/lib/menu-tree";

export function GroupManageClient({
  initialGroups,
  allMenus,
}: {
  initialGroups: PermissionGroupItem[];
  allMenus: EnrichedMenuItem[];
}) {
  const router = useRouter();
  const [groups, setGroups] = useState<PermissionGroupItem[]>(initialGroups);
  const [searchTerm, setSearchTerm] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setGroups(initialGroups);
  }, [initialGroups]);

  // Modal States
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<PermissionGroupItem | null>(null);
  const [menuModalGroup, setMenuModalGroup] = useState<PermissionGroupItem | null>(null);

  // Form States for Create
  const [createCode, setCreateCode] = useState("");
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createIsAdmin, setCreateIsAdmin] = useState(false);
  const [createSelectedMenuIds, setCreateSelectedMenuIds] = useState<Set<string>>(new Set());

  // Form States for Edit
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editIsAdmin, setEditIsAdmin] = useState(false);

  // Menu Selection for Menu Modal
  const [selectedMenuIds, setSelectedMenuIds] = useState<Set<string>>(new Set());
  const [menuSearch, setMenuSearch] = useState("");
  const [expandedNodeIds, setExpandedNodeIds] = useState<Set<string>>(new Set());

  const [toastMessage, setToastMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 3500);
  };

  // 3-Tier 메뉴 트리 (기능 -> 프로세스 -> 프로그램)
  const threeTierTree = useMemo<ThreeTierTreeNode[]>(() => {
    return buildThreeTierTreeFromMenus(allMenus);
  }, [allMenus]);

  // 실제 할당 가능한 리프 프로그램 메뉴 맵 및 전체 ID 목록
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

  // Group creation
  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!createCode.trim() || !createName.trim()) {
      showToast("그룹 코드와 이름을 모두 입력해 주세요.", "error");
      return;
    }

    const finalDesc = createIsAdmin
      ? `${createDesc.trim() ? createDesc.trim() + " " : ""}[관리자 콘솔 접근 권한]`
      : createDesc.trim();

    startTransition(async () => {
      const res = await createPermissionGroup({
        code: createCode,
        name: createName,
        description: finalDesc,
        menuIds: Array.from(createSelectedMenuIds),
      });

      if (res.success) {
        showToast(`'${createName}' 권한 그룹이 생성되었습니다.`);
        setIsCreateOpen(false);
        setCreateCode("");
        setCreateName("");
        setCreateDesc("");
        setCreateIsAdmin(false);
        setCreateSelectedMenuIds(new Set());
        router.refresh();
      } else {
        showToast(res.error || "그룹 생성에 실패했습니다.", "error");
      }
    });
  };

  // Group info update
  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup || !editName.trim()) return;

    let finalDesc = editDesc.trim();
    if (editIsAdmin && !finalDesc.includes("관리자 콘솔")) {
      finalDesc = `${finalDesc ? finalDesc + " " : ""}[관리자 콘솔 접근 권한]`;
    } else if (!editIsAdmin && finalDesc.includes("[관리자 콘솔 접근 권한]")) {
      finalDesc = finalDesc.replace("[관리자 콘솔 접근 권한]", "").trim();
    }

    startTransition(async () => {
      const res = await updatePermissionGroup(editingGroup.id, {
        name: editName,
        description: finalDesc,
        menuIds: editingGroup.menus.map((m) => m.id).filter((id) => assignableMenuMap.has(id)),
      });

      if (res.success) {
        showToast("그룹 정보가 수정되었습니다.");
        setGroups((prev) =>
          prev.map((g) =>
            g.id === editingGroup.id ? { ...g, name: editName, description: finalDesc || null } : g
          )
        );
        setEditingGroup(null);
        router.refresh();
      } else {
        showToast(res.error || "수정에 실패했습니다.", "error");
      }
    });
  };

  // Group menu update
  const handleSaveGroupMenus = () => {
    if (!menuModalGroup) return;

    const cleanSelectedIds = Array.from(selectedMenuIds).filter((id) => assignableMenuMap.has(id));

    startTransition(async () => {
      const res = await updatePermissionGroup(menuModalGroup.id, {
        name: menuModalGroup.name,
        description: menuModalGroup.description || undefined,
        menuIds: cleanSelectedIds,
      });

      if (res.success) {
        showToast(`'${menuModalGroup.name}' 메뉴 권한이 ${cleanSelectedIds.length}개 프로그램으로 갱신되었습니다.`);
        setGroups((prev) =>
          prev.map((g) => {
            if (g.id !== menuModalGroup.id) return g;
            const updatedMenus = cleanSelectedIds
              .map((id) => assignableMenuMap.get(id))
              .filter((m): m is EnrichedMenuItem => Boolean(m))
              .map((m) => ({
                id: m.id,
                code: m.code,
                name: m.name,
                type: m.type,
                functionName: m.resolvedFunctionName || null,
                processName:
                  m.resolvedProcesses && m.resolvedProcesses.length > 0
                    ? m.resolvedProcesses[m.resolvedProcesses.length - 1].name
                    : null,
              }));
            return { ...g, menus: updatedMenus, menuCount: updatedMenus.length };
          })
        );
        setMenuModalGroup(null);
        router.refresh();
      } else {
        showToast(res.error || "메뉴 권한 저장에 실패했습니다.", "error");
      }
    });
  };

  // Delete Group
  const handleDeleteGroup = async (group: PermissionGroupItem) => {
    const ok = await showConfirm({
      title: "권한 그룹 삭제",
      message: `정말로 '${group.name}' 권한 그룹을 삭제하시겠습니까?\n소속된 사용자들의 해당 그룹 권한도 일괄 해제됩니다.`,
      confirmText: "삭제",
      variant: "danger",
    });
    if (!ok) return;

    startTransition(async () => {
      const res = await deletePermissionGroup(group.id);
      if (res.success) {
        showToast(`'${group.name}' 그룹이 삭제되었습니다.`);
        setGroups((prev) => prev.filter((g) => g.id !== group.id));
        router.refresh();
      } else {
        showToast(res.error || "삭제에 실패했습니다.", "error");
      }
    });
  };

  // Open Menu Modal for a group
  const openMenuModal = (group: PermissionGroupItem) => {
    setMenuModalGroup(group);
    const validIds = group.menus
      .map((m) => m.id)
      .filter((id) => assignableMenuMap.has(id));
    setSelectedMenuIds(new Set(validIds));
    setMenuSearch("");
    setExpandedNodeIds(new Set(allFolderNodeIds));
  };

  // Toggle expand/collapse for a folder node
  const toggleExpandNode = (nodeId: string) => {
    setExpandedNodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  };

  // Toggle any node (FUNCTION, PROCESS, or PROGRAM) via its leafMenuIds
  const toggleTreeNodeSelection = (leafIds: string[]) => {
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
  };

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

        // 상위 기능/프로세스명이 검색어와 일치하면 하위 전체 표시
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

  const filteredModalTree = useMemo(() => {
    return filterTreeBySearch(threeTierTree, menuSearch);
  }, [threeTierTree, menuSearch, filterTreeBySearch]);

  // Filter groups
  const filteredGroups = groups.filter(
    (g) =>
      g.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      g.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (g.description && g.description.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  // 프로세스 및 하위 프로그램 재귀 렌더러
  const renderProcessOrProgramNode = (node: ThreeTierTreeNode, depth: number = 0) => {
    if (node.type === "PROGRAM") {
      const isSelected = selectedMenuIds.has(node.id);
      return (
        <label
          key={node.id}
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
            isSelected
              ? "bg-purple-50/80 border-purple-300 text-purple-950 font-semibold shadow-2xs"
              : "bg-white border-gray-100 hover:bg-gray-50 text-gray-700"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative flex items-center justify-center shrink-0">
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => toggleTreeNodeSelection([node.id])}
                className="size-3.5 rounded border-gray-300 text-[#7c4dff] focus:ring-0 cursor-pointer accent-[#7c4dff]"
              />
            </div>
            <FileText
              className={`size-3.5 shrink-0 ${isSelected ? "text-[#7c4dff]" : "text-gray-400"}`}
            />
            <span className="truncate text-xs">{node.name}</span>
          </div>
          <span className="text-[10px] font-mono text-gray-400 shrink-0">{node.code}</span>
        </label>
      );
    }

    // PROCESS 노드 렌더링 (중첩 하위 프로세스 및 프로그램 포함)
    const isExpanded = Boolean(menuSearch.trim()) || expandedNodeIds.has(node.id);
    const totalCount = node.leafMenuIds.length;
    const selectedCount = node.leafMenuIds.filter((id) => selectedMenuIds.has(id)).length;
    const isAllSelected = totalCount > 0 && selectedCount === totalCount;
    const isPartialSelected = selectedCount > 0 && !isAllSelected;

    const childProcesses = node.children.filter((c) => c.type === "PROCESS");
    const childPrograms = node.children.filter((c) => c.type === "PROGRAM");

    return (
      <div
        key={node.id}
        className={`rounded-lg border border-gray-200/80 bg-white overflow-hidden ${
          depth > 0 ? "ml-4 mt-2" : ""
        }`}
      >
        <div className="flex items-center justify-between px-3 py-2 bg-gray-50/70 border-b border-gray-100">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => toggleExpandNode(node.id)}
              className="p-0.5 rounded hover:bg-gray-200/70 text-gray-500 cursor-pointer"
            >
              {isExpanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            </button>

            <label className="flex items-center gap-2 cursor-pointer select-none min-w-0">
              <div className="relative flex items-center justify-center">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  onChange={() => toggleTreeNodeSelection(node.leafMenuIds)}
                  className="size-3.5 rounded border-gray-300 text-[#7c4dff] focus:ring-0 cursor-pointer appearance-none bg-white checked:bg-[#7c4dff] checked:border-[#7c4dff]"
                />
                {isAllSelected && (
                  <Check className="absolute size-2.5 text-white pointer-events-none" strokeWidth={3} />
                )}
                {isPartialSelected && (
                  <div className="absolute w-2 h-0.5 bg-[#7c4dff] rounded-full pointer-events-none" />
                )}
              </div>
              {isExpanded ? (
                <FolderOpen className="size-3.5 text-amber-500 shrink-0" />
              ) : (
                <Folder className="size-3.5 text-amber-500 shrink-0" />
              )}
              <span className="font-semibold text-xs text-gray-800 truncate">{node.name}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 border border-amber-200 font-medium">
                프로세스
              </span>
            </label>
          </div>

          <span
            className={`text-[11px] font-mono px-1.5 py-0.5 rounded ${
              selectedCount > 0 ? "bg-purple-100 text-purple-800 font-bold" : "text-gray-400"
            }`}
          >
            {selectedCount} / {totalCount}
          </span>
        </div>

        {isExpanded && (
          <div className="p-2.5 space-y-2 bg-white">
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
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div
          className={`fixed top-5 right-8 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold text-white animate-in fade-in slide-in-from-top-3 ${
            toastMessage.type === "success" ? "bg-emerald-600" : "bg-rose-600"
          }`}
        >
          {toastMessage.type === "success" ? (
            <CheckCircle2 className="size-4" />
          ) : (
            <AlertCircle className="size-4" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-2.5 size-4 text-gray-400" />
          <input
            type="text"
            placeholder="권한 그룹명 또는 코드 검색..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-[var(--line)] rounded-lg focus:outline-none focus:border-[var(--brand)] shadow-xs"
          />
        </div>

        <button
          onClick={() => setIsCreateOpen(true)}
          className="flex items-center gap-2 px-4 py-2 bg-[var(--brand)] text-white hover:bg-[var(--brand-strong)] text-xs font-bold rounded-lg shadow-sm transition-all cursor-pointer"
        >
          <Plus className="size-4" />
          <span>새 권한 그룹 생성</span>
        </button>
      </div>

      {/* Group Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredGroups.map((group) => (
          <div
            key={group.id}
            className="bg-white border border-[var(--line)] rounded-xl p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
          >
            <div>
              {/* Header: Code & Action Buttons */}
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">
                      {group.code}
                    </span>
                    <h3 className="text-base font-bold text-gray-900">{group.name}</h3>
                    {(group.code === "GRP_SYSTEM" ||
                      group.code === "GRP_ADMIN" ||
                      group.code.startsWith("GRP_ADMIN_") ||
                      group.name.includes("시스템/운영") ||
                      group.name.includes("시스템 관리자") ||
                      group.name.includes("관리자") ||
                      Boolean(group.description && group.description.includes("관리자 콘솔"))) && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300">
                        👑 관리자 콘솔 접근 권한
                      </span>
                    )}
                  </div>
                  {group.description && (
                    <p className="text-xs text-gray-500 leading-relaxed">{group.description}</p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => {
                      setEditingGroup(group);
                      setEditName(group.name);
                      setEditDesc(group.description || "");
                      setEditIsAdmin(
                        group.code === "GRP_SYSTEM" ||
                          group.code === "GRP_ADMIN" ||
                          group.code.startsWith("GRP_ADMIN_") ||
                          group.name.includes("시스템/운영") ||
                          group.name.includes("시스템 관리자") ||
                          group.name.includes("관리자") ||
                          Boolean(group.description && group.description.includes("관리자 콘솔"))
                      );
                    }}
                    className="p-1.5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
                    title="그룹 정보 수정"
                  >
                    <Edit3 className="size-3.5" />
                  </button>
                  <button
                    onClick={() => handleDeleteGroup(group)}
                    className="p-1.5 rounded text-gray-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="그룹 삭제"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>

              {/* Stats Bar */}
              <div className="flex items-center gap-4 py-2 my-2 border-y border-gray-100 text-xs text-gray-600">
                <div className="flex items-center gap-1.5">
                  <Layers className="size-3.5 text-[#7c4dff]" />
                  <span>
                    포함 프로그램: <strong className="text-gray-900">{group.menuCount}</strong>개
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Users className="size-3.5 text-blue-600" />
                  <span>
                    배정 사용자: <strong className="text-gray-900">{group.userCount}</strong>명
                  </span>
                </div>
              </div>

              {/* Menus Tag Preview */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-gray-500">
                  포함된 메뉴(프로그램) 권한
                </span>
                <div className="flex flex-wrap gap-1">
                  {group.menus.length === 0 ? (
                    <span className="text-[11px] text-gray-400">부여된 메뉴가 없습니다.</span>
                  ) : (
                    group.menus.slice(0, 6).map((m) => {
                      const enriched = assignableMenuMap.get(m.id);
                      const fnLabel = m.functionName || enriched?.resolvedFunctionName;
                      return (
                        <span
                          key={m.id}
                          title={enriched?.processBreadcrumb || m.name}
                          className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 bg-gray-50 text-gray-700 rounded border border-gray-200"
                        >
                          {fnLabel && (
                            <span className="text-[9px] font-bold text-[#7c4dff]">{fnLabel} ·</span>
                          )}
                          <span>{m.name}</span>
                        </span>
                      );
                    })
                  )}
                  {group.menus.length > 6 && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 bg-purple-50 text-purple-600 rounded">
                      +{group.menus.length - 6}개 더보기
                    </span>
                  )}
                </div>
              </div>

              {/* Assigned Users Preview */}
              <div className="space-y-1 mt-3">
                <span className="text-[11px] font-semibold text-gray-500">소속 사용자</span>
                <div className="flex flex-wrap gap-1">
                  {group.users.length === 0 ? (
                    <span className="text-[11px] text-gray-400">배정된 사용자가 없습니다.</span>
                  ) : (
                    group.users.slice(0, 4).map((u) => (
                      <span
                        key={u.id}
                        className="text-[10px] font-medium px-2 py-0.5 bg-blue-50 text-blue-700 rounded border border-blue-200"
                      >
                        {u.name} ({u.email})
                      </span>
                    ))
                  )}
                  {group.users.length > 4 && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 bg-blue-50 text-blue-600 rounded">
                      +{group.users.length - 4}명
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Button */}
            <div className="pt-4 mt-4 border-t border-gray-100 flex items-center justify-between">
              <span className="text-[10px] text-gray-400 font-mono">
                생성: {new Date(group.createdAt).toLocaleDateString()}
              </span>
              <button
                onClick={() => openMenuModal(group)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-50 text-[#7c4dff] hover:bg-purple-100 font-bold rounded-lg text-xs transition-colors border border-purple-200 cursor-pointer"
              >
                <Settings2 className="size-3.5" />
                <span>메뉴 권한 설정 ({group.menuCount})</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* 1. Create Group Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#7c4dff] text-white">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Shield className="size-4" />
                새 권한 그룹 생성
              </h3>
              <button onClick={() => setIsCreateOpen(false)} className="text-white/80 hover:text-white cursor-pointer">
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700">
                  그룹 코드 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="예: GRP_MARKETING"
                  value={createCode}
                  onChange={(e) => setCreateCode(e.target.value.toUpperCase())}
                  className="w-full h-8 px-3 mt-1 font-mono uppercase bg-gray-50 border border-gray-300 rounded focus:outline-none focus:border-[#7c4dff]"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700">
                  그룹 명칭 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="예: 마케팅 실적 관리 그룹"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  className="w-full h-8 px-3 mt-1 bg-gray-50 border border-gray-300 rounded focus:outline-none focus:border-[#7c4dff]"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700">설명</label>
                <textarea
                  placeholder="그룹의 역할 및 주요 권한 범위에 대한 설명"
                  value={createDesc}
                  onChange={(e) => setCreateDesc(e.target.value)}
                  className="w-full h-20 p-2 mt-1 bg-gray-50 border border-gray-300 rounded focus:outline-none focus:border-[#7c4dff]"
                />
              </div>

              {/* 관리자 콘솔 접근 권한 설정 체크박스 */}
              <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/60 flex items-start gap-2.5">
                <input
                  type="checkbox"
                  id="createIsAdmin"
                  checked={createIsAdmin}
                  onChange={(e) => {
                    setCreateIsAdmin(e.target.checked);
                    if (e.target.checked && !createCode.startsWith("GRP_ADMIN")) {
                      setCreateCode((prev) =>
                        prev ? `GRP_ADMIN_${prev.replace(/^GRP_/, "")}` : "GRP_ADMIN_"
                      );
                    }
                  }}
                  className="w-4 h-4 mt-0.5 text-amber-600 rounded border-amber-300 focus:ring-amber-500 cursor-pointer"
                />
                <label htmlFor="createIsAdmin" className="cursor-pointer">
                  <span className="font-bold text-gray-900 block text-xs">
                    👑 관리자 콘솔(:3001) 접근 허용 그룹으로 지정
                  </span>
                  <span className="text-[11px] text-gray-500 block mt-0.5 leading-relaxed">
                    이 그룹에 배정된 모든 사용자는 시스템 관리자(ADMIN) 권한을 획득하며 포트 3001 관리자 콘솔에 로그인할 수 있습니다.
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 font-medium cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[#7c4dff] text-white rounded-lg hover:bg-[#6a3ba2] font-bold cursor-pointer"
                >
                  {isPending && <Loader2 className="size-3.5 animate-spin" />}
                  <span>그룹 생성</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Edit Group Info Modal */}
      {editingGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-gray-800 text-white">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Edit3 className="size-4" />
                그룹 정보 수정 ({editingGroup.code})
              </h3>
              <button onClick={() => setEditingGroup(null)} className="text-white/80 hover:text-white cursor-pointer">
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700">그룹 코드</label>
                <input
                  type="text"
                  value={editingGroup.code}
                  disabled
                  className="w-full h-8 px-3 mt-1 font-mono uppercase bg-gray-100 border border-gray-200 rounded text-gray-500 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700">
                  그룹 명칭 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-8 px-3 mt-1 bg-gray-50 border border-gray-300 rounded focus:outline-none focus:border-[#7c4dff]"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700">설명</label>
                <textarea
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full h-20 p-2 mt-1 bg-gray-50 border border-gray-300 rounded focus:outline-none focus:border-[#7c4dff]"
                />
              </div>

              {/* 관리자 콘솔 접근 권한 수정 체크박스 */}
              <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/60 flex items-start gap-2.5">
                <input
                  type="checkbox"
                  id="editIsAdmin"
                  checked={editIsAdmin}
                  disabled={editingGroup.code === "GRP_SYSTEM"}
                  onChange={(e) => setEditIsAdmin(e.target.checked)}
                  className="w-4 h-4 mt-0.5 text-amber-600 rounded border-amber-300 focus:ring-amber-500 cursor-pointer disabled:opacity-50"
                />
                <label htmlFor="editIsAdmin" className="cursor-pointer">
                  <span className="font-bold text-gray-900 block text-xs">
                    👑 관리자 콘솔(:3001) 접근 허용 그룹으로 지정
                  </span>
                  <span className="text-[11px] text-gray-500 block mt-0.5 leading-relaxed">
                    {editingGroup.code === "GRP_SYSTEM"
                      ? "기본 시스템/운영 관리 그룹은 항상 관리자 콘솔 접근 권한을 가집니다."
                      : "체크 시 이 그룹에 배정된 사원들에게 관리자 콘솔(:3001) 로그인 및 관리 권한이 부여됩니다."}
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingGroup(null)}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 font-medium cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[#7c4dff] text-white rounded-lg hover:bg-[#6a3ba2] font-bold cursor-pointer"
                >
                  {isPending && <Loader2 className="size-3.5 animate-spin" />}
                  <span>수정 완료</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Group 3-Tier Menu Permission Checklist Modal */}
      {menuModalGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#7c4dff] text-white">
              <div>
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Shield className="size-4" />
                  [{menuModalGroup.name}] 3-Tier 메뉴 권한 설정 (기능 ➔ 프로세스 ➔ 프로그램)
                </h3>
                <p className="text-[11px] text-white/80 mt-0.5">
                  기능 또는 프로세스 폴더를 체크하면 하위 프로그램이 일괄 선택되며, 배정된 모든 사용자에게 자동 반영됩니다.
                </p>
              </div>
              <button
                onClick={() => setMenuModalGroup(null)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Search & Actions Bar */}
            <div className="px-5 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 bg-gray-50/70">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="size-3.5 absolute left-3 top-2.5 text-gray-400" />
                <input
                  type="text"
                  placeholder="메뉴기능, 프로세스, 프로그램명 또는 코드 검색..."
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  className="w-full h-8 pl-8 pr-7 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:border-[#7c4dff]"
                />
                {menuSearch && (
                  <button
                    type="button"
                    onClick={() => setMenuSearch("")}
                    className="absolute right-2.5 top-2 text-gray-400 hover:text-gray-600 cursor-pointer"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setExpandedNodeIds(new Set(allFolderNodeIds))}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 cursor-pointer"
                  title="모든 기능/프로세스 펼치기"
                >
                  <ChevronsUpDown className="size-3" />
                  <span>전체 펼치기</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExpandedNodeIds(new Set())}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 cursor-pointer"
                  title="모든 기능/프로세스 접기"
                >
                  <ChevronsDownUp className="size-3" />
                  <span>전체 접기</span>
                </button>
                <span className="text-gray-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedMenuIds(new Set(allLeafMenuIds))}
                  className="text-purple-600 hover:text-purple-800 font-semibold cursor-pointer"
                >
                  전체 선택
                </button>
                <span className="text-gray-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedMenuIds(new Set())}
                  className="text-gray-500 hover:text-gray-800 cursor-pointer"
                >
                  선택 해제
                </button>
              </div>
            </div>

            {/* 3-Tier Menu Tree Checklist */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs bg-gray-50/30">
              {filteredModalTree.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  검색 조건과 일치하는 메뉴(기능/프로세스/프로그램)가 없습니다.
                </div>
              ) : (
                filteredModalTree.map((fnNode) => {
                  const isFnExpanded = Boolean(menuSearch.trim()) || expandedNodeIds.has(fnNode.id);
                  const totalLeafCount = fnNode.leafMenuIds.length;
                  const selectedLeafCount = fnNode.leafMenuIds.filter((id) =>
                    selectedMenuIds.has(id)
                  ).length;
                  const isFnAllSelected = totalLeafCount > 0 && selectedLeafCount === totalLeafCount;
                  const isFnPartialSelected = selectedLeafCount > 0 && !isFnAllSelected;

                  return (
                    <div
                      key={fnNode.id}
                      className="border border-gray-200 rounded-xl overflow-hidden bg-white shadow-2xs"
                    >
                      {/* Level 1: MenuFunction Header */}
                      <div className="bg-gray-100/80 px-4 py-2.5 flex items-center justify-between border-b border-gray-200">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleExpandNode(fnNode.id)}
                            className="p-1 rounded hover:bg-gray-200/80 text-gray-600 cursor-pointer"
                          >
                            {isFnExpanded ? (
                              <ChevronDown className="size-4" />
                            ) : (
                              <ChevronRight className="size-4" />
                            )}
                          </button>

                          <label className="flex items-center gap-2 font-bold text-gray-900 cursor-pointer select-none">
                            <div className="relative flex items-center justify-center">
                              <input
                                type="checkbox"
                                checked={isFnAllSelected}
                                onChange={() => toggleTreeNodeSelection(fnNode.leafMenuIds)}
                                className="size-4 rounded border-gray-300 text-[#7c4dff] focus:ring-0 cursor-pointer appearance-none bg-white checked:bg-[#7c4dff] checked:border-[#7c4dff]"
                              />
                              {isFnAllSelected && (
                                <Check
                                  className="absolute size-3 text-white pointer-events-none"
                                  strokeWidth={3}
                                />
                              )}
                              {isFnPartialSelected && (
                                <div className="absolute w-2.5 h-0.5 bg-[#7c4dff] rounded-full pointer-events-none" />
                              )}
                            </div>
                            {isFnExpanded ? (
                              <FolderOpen className="size-4 text-[#7c4dff]" />
                            ) : (
                              <Folder className="size-4 text-[#7c4dff]" />
                            )}
                            <span className="text-sm">{fnNode.name}</span>
                            <span className="text-[10px] text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded font-mono font-semibold">
                              기능 · {fnNode.code}
                            </span>
                          </label>
                        </div>

                        <span
                          className={`text-xs font-mono px-2 py-0.5 rounded-full ${
                            selectedLeafCount > 0
                              ? "bg-[#7c4dff] text-white font-bold"
                              : "bg-gray-200/70 text-gray-600"
                          }`}
                        >
                          {selectedLeafCount} / {totalLeafCount}
                        </span>
                      </div>

                      {/* Level 2: MenuProcess & Level 3: Program */}
                      {isFnExpanded && (
                        <div className="p-3 space-y-2.5 bg-gray-50/40">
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

            {/* Footer */}
            <div className="px-5 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-gray-600">
                <span>
                  선택된 프로그램:{" "}
                  <strong className="text-[#7c4dff]">{selectedMenuIds.size}</strong>개
                </span>
                <span className="text-gray-300">/</span>
                <span className="text-gray-400">전체 {allLeafMenuIds.length}개</span>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMenuModalGroup(null)}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 font-medium text-xs cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleSaveGroupMenus}
                  className="flex items-center gap-1.5 px-5 py-2 bg-[#7c4dff] text-white rounded-lg hover:bg-[#6a3ba2] font-bold text-xs cursor-pointer"
                >
                  {isPending && <Loader2 className="size-3.5 animate-spin" />}
                  <span>그룹 메뉴 권한 저장</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
