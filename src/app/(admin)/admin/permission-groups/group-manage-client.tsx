"use client";

import { useState, useTransition, useMemo, useEffect } from "react";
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
  Check,
  FolderOpen
} from "lucide-react";
import { 
  PermissionGroupItem, 
  createPermissionGroup, 
  updatePermissionGroup, 
  deletePermissionGroup 
} from "@/app/actions/admin-groups";
import { showConfirm } from "@/components/ui/confirm-modal";

type Menu = {
  id: string;
  code: string;
  name: string;
  type: string;
  parentId: string | null;
  sortOrder: number;
};

export function GroupManageClient({
  initialGroups,
  allMenus
}: {
  initialGroups: PermissionGroupItem[];
  allMenus: Menu[];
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

  const [toastMessage, setToastMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 3500);
  };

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
        menuIds: Array.from(createSelectedMenuIds)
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
        menuIds: editingGroup.menus.map(m => m.id)
      });

      if (res.success) {
        showToast("그룹 정보가 수정되었습니다.");
        setGroups(prev => prev.map(g => g.id === editingGroup.id ? { ...g, name: editName, description: finalDesc || null } : g));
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

    startTransition(async () => {
      const res = await updatePermissionGroup(menuModalGroup.id, {
        name: menuModalGroup.name,
        description: menuModalGroup.description || undefined,
        menuIds: Array.from(selectedMenuIds)
      });

      if (res.success) {
        showToast(`'${menuModalGroup.name}' 메뉴 권한이 ${selectedMenuIds.size}개로 갱신되었습니다.`);
        setGroups(prev => prev.map(g => {
          if (g.id !== menuModalGroup.id) return g;
          const updatedMenus = allMenus.filter(m => selectedMenuIds.has(m.id)).map(m => ({ id: m.id, code: m.code, name: m.name, type: m.type }));
          return { ...g, menus: updatedMenus, menuCount: updatedMenus.length };
        }));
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
        setGroups(prev => prev.filter(g => g.id !== group.id));
        router.refresh();
      } else {
        showToast(res.error || "삭제에 실패했습니다.", "error");
      }
    });
  };

  // Open Menu Modal for a group
  const openMenuModal = (group: PermissionGroupItem) => {
    setMenuModalGroup(group);
    setSelectedMenuIds(new Set(group.menus.map(m => m.id)));
    setMenuSearch("");
  };

  // Toggle main menu and its submenus in modal
  const toggleMainMenuSelection = (mainId: string, childIds: string[]) => {
    setSelectedMenuIds(prev => {
      const next = new Set(prev);
      const isSelected = next.has(mainId);
      if (isSelected) {
        next.delete(mainId);
        childIds.forEach(id => next.delete(id));
      } else {
        next.add(mainId);
        childIds.forEach(id => next.add(id));
      }
      return next;
    });
  };

  // Toggle child menu in modal (auto-selects parent if child is selected)
  const toggleSubMenuSelection = (childId: string, parentMainId: string) => {
    setSelectedMenuIds(prev => {
      const next = new Set(prev);
      if (next.has(childId)) {
        next.delete(childId);
      } else {
        next.add(childId);
        next.add(parentMainId);
      }
      return next;
    });
  };

  // Filter groups
  const filteredGroups = groups.filter(g =>
    g.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    g.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (g.description && g.description.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  // Group menus by category/parent for checklist
  const categorizedMenus = useMemo<Array<{ main: Menu; children: Menu[] }>>(() => {
    const mainMenus = allMenus.filter(m => m.type.includes("MAIN") || !m.parentId);
    const subMenus = allMenus.filter(m => m.type.includes("SUB") || Boolean(m.parentId));

    return mainMenus.map(main => ({
      main,
      children: subMenus.filter(sub => sub.parentId === main.code)
    }));
  }, [allMenus]);

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div className={`fixed top-5 right-8 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold text-white animate-in fade-in slide-in-from-top-3 ${
          toastMessage.type === "success" ? "bg-emerald-600" : "bg-rose-600"
        }`}>
          {toastMessage.type === "success" ? <CheckCircle2 className="size-4" /> : <AlertCircle className="size-4" />}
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
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-[var(--line)] rounded-lg focus:outline-none focus:border-[var(--brand)] shadow-xs"
          />
        </div>

        <button
          onClick={() => setIsCreateOpen(true)}
          className="flex items-center gap-2 px-4 py-2 bg-[var(--brand)] text-white hover:bg-[var(--brand-strong)] text-xs font-bold rounded-lg shadow-sm transition-all"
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
                    <p className="text-xs text-gray-500 leading-relaxed">
                      {group.description}
                    </p>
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
                    className="p-1.5 rounded text-gray-400 hover:text-rose-600 hover:bg-rose-50"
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
                  <span>포함 메뉴: <strong className="text-gray-900">{group.menuCount}</strong>개</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Users className="size-3.5 text-blue-600" />
                  <span>배정 사용자: <strong className="text-gray-900">{group.userCount}</strong>명</span>
                </div>
              </div>

              {/* Menus Tag Preview */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-gray-500">포함된 메뉴 권한</span>
                <div className="flex flex-wrap gap-1">
                  {group.menus.length === 0 ? (
                    <span className="text-[11px] text-gray-400">부여된 메뉴가 없습니다.</span>
                  ) : (
                    group.menus.slice(0, 6).map((m) => (
                      <span
                        key={m.id}
                        className="text-[10px] font-medium px-2 py-0.5 bg-gray-50 text-gray-700 rounded border border-gray-200"
                      >
                        {m.name}
                      </span>
                    ))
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
                className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-50 text-[#7c4dff] hover:bg-purple-100 font-bold rounded-lg text-xs transition-colors border border-purple-200"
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
              <button onClick={() => setIsCreateOpen(false)} className="text-white/80 hover:text-white">
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700">그룹 코드 <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  placeholder="예: GRP_MARKETING"
                  value={createCode}
                  onChange={e => setCreateCode(e.target.value.toUpperCase())}
                  className="w-full h-8 px-3 mt-1 font-mono uppercase bg-gray-50 border border-gray-300 rounded focus:outline-none focus:border-[#7c4dff]"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700">그룹 명칭 <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  placeholder="예: 마케팅 실적 관리 그룹"
                  value={createName}
                  onChange={e => setCreateName(e.target.value)}
                  className="w-full h-8 px-3 mt-1 bg-gray-50 border border-gray-300 rounded focus:outline-none focus:border-[#7c4dff]"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700">설명</label>
                <textarea
                  placeholder="그룹의 역할 및 주요 권한 범위에 대한 설명"
                  value={createDesc}
                  onChange={e => setCreateDesc(e.target.value)}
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
                      setCreateCode((prev) => (prev ? `GRP_ADMIN_${prev.replace(/^GRP_/, "")}` : "GRP_ADMIN_"));
                    }
                  }}
                  className="w-4 h-4 mt-0.5 text-amber-600 rounded border-amber-300 focus:ring-amber-500 cursor-pointer"
                />
                <label htmlFor="createIsAdmin" className="cursor-pointer">
                  <span className="font-bold text-gray-900 block text-xs">👑 관리자 콘솔(:3001) 접근 허용 그룹으로 지정</span>
                  <span className="text-[11px] text-gray-500 block mt-0.5 leading-relaxed">
                    이 그룹에 배정된 모든 사용자는 시스템 관리자(ADMIN) 권한을 획득하며 포트 3001 관리자 콘솔에 로그인할 수 있습니다.
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 font-medium"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[#7c4dff] text-white rounded-lg hover:bg-[#6a3ba2] font-bold"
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
              <button onClick={() => setEditingGroup(null)} className="text-white/80 hover:text-white">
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
                <label className="font-semibold text-gray-700">그룹 명칭 <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  className="w-full h-8 px-3 mt-1 bg-gray-50 border border-gray-300 rounded focus:outline-none focus:border-[#7c4dff]"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700">설명</label>
                <textarea
                  value={editDesc}
                  onChange={e => setEditDesc(e.target.value)}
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
                  <span className="font-bold text-gray-900 block text-xs">👑 관리자 콘솔(:3001) 접근 허용 그룹으로 지정</span>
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
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 font-medium"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[#7c4dff] text-white rounded-lg hover:bg-[#6a3ba2] font-bold"
                >
                  {isPending && <Loader2 className="size-3.5 animate-spin" />}
                  <span>수정 완료</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Group Menu Permission Checklist Modal */}
      {menuModalGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#7c4dff] text-white">
              <div>
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Shield className="size-4" />
                  [{menuModalGroup.name}] 그룹 메뉴 권한 일괄 설정
                </h3>
                <p className="text-[11px] text-white/80 mt-0.5">
                  선택한 메뉴들은 이 그룹에 배정된 모든 사용자에게 자동 부여됩니다.
                </p>
              </div>
              <button onClick={() => setMenuModalGroup(null)} className="text-white/80 hover:text-white">
                <X className="size-4" />
              </button>
            </div>

            {/* Search & Actions Bar */}
            <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between gap-4 bg-gray-50/60">
              <div className="relative flex-1">
                <Search className="size-3.5 absolute left-3 top-2.5 text-gray-400" />
                <input
                  type="text"
                  placeholder="메뉴명 검색..."
                  value={menuSearch}
                  onChange={e => setMenuSearch(e.target.value)}
                  className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-gray-300 rounded focus:outline-none focus:border-[#7c4dff]"
                />
              </div>

              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedMenuIds(new Set(allMenus.map(m => m.id)))}
                  className="text-purple-600 hover:text-purple-800 font-semibold"
                >
                  전체 선택
                </button>
                <span className="text-gray-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedMenuIds(new Set())}
                  className="text-gray-500 hover:text-gray-800"
                >
                  선택 해제
                </button>
              </div>
            </div>

            {/* Menu Tree Checklist */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {categorizedMenus.map(({ main, children }) => {
                const isMainSelected = selectedMenuIds.has(main.id);
                const matchingChildren = children.filter(c =>
                  !menuSearch || c.name.toLowerCase().includes(menuSearch.toLowerCase())
                );

                if (menuSearch && matchingChildren.length === 0 && !main.name.toLowerCase().includes(menuSearch.toLowerCase())) {
                  return null;
                }

                return (
                  <div key={main.id} className="border border-gray-200 rounded-lg overflow-hidden">
                    {/* Category Header */}
                    <div className="bg-gray-50 px-3.5 py-2 flex items-center justify-between border-b border-gray-200">
                      <label className="flex items-center gap-2 font-bold text-gray-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isMainSelected}
                          onChange={() => toggleMainMenuSelection(main.id, children.map(c => c.id))}
                          className="size-3.5 rounded border-gray-300 text-[#7c4dff] focus:ring-0 cursor-pointer"
                        />
                        <Folder className="size-4 text-[#7c4dff]" />
                        <span>{main.name}</span>
                        <span className="text-[10px] text-gray-400 font-mono font-normal">({main.code})</span>
                      </label>

                      <span className="text-[11px] text-gray-500 font-mono">
                        {matchingChildren.filter(c => selectedMenuIds.has(c.id)).length} / {matchingChildren.length}
                      </span>
                    </div>

                    {/* Sub Menus */}
                    {matchingChildren.length > 0 && (
                      <div className="p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 bg-white">
                        {matchingChildren.map((child) => {
                          const isChildSelected = selectedMenuIds.has(child.id);
                          return (
                            <label
                              key={child.id}
                              className={`flex items-center gap-2 p-2 rounded border cursor-pointer transition-colors ${
                                isChildSelected
                                  ? "bg-purple-50/70 border-purple-200 text-purple-900 font-semibold"
                                  : "bg-white border-gray-100 hover:bg-gray-50 text-gray-700"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChildSelected}
                                onChange={() => toggleSubMenuSelection(child.id, main.id)}
                                className="size-3.5 rounded border-gray-300 text-[#7c4dff] focus:ring-0 cursor-pointer"
                              />
                              <span className="truncate">{child.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
              <span className="text-xs text-gray-600">
                선택된 메뉴: <strong className="text-[#7c4dff]">{selectedMenuIds.size}</strong>개
              </span>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMenuModalGroup(null)}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 font-medium text-xs"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleSaveGroupMenus}
                  className="flex items-center gap-1.5 px-5 py-2 bg-[#7c4dff] text-white rounded-lg hover:bg-[#6a3ba2] font-bold text-xs"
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
