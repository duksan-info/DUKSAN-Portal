"use client";

import React, { useState, useTransition, useMemo, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { resetGlobalSheetFilters } from "@/components/ui/sheet-layout";
import {
  Search,
  Save,
  Trash2,
  Plus,
  Users,
  Grid3X3,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  UserPlus,
  UserMinus,
  RotateCcw,
  X,
  Crown,
  Lock,
} from "lucide-react";
import {
  type PermissionGroupItem,
  type ErpUserSummaryItem,
  saveUserGroupSheetBatch,
  saveGroupMenuMatrixBatch,
  deletePermissionGroup,
} from "@/app/actions/admin-groups";
import { showConfirm } from "@/components/ui/confirm-modal";
import {
  buildThreeTierTreeFromMenus,
  type EnrichedMenuItem,
  type ThreeTierTreeNode,
} from "@/lib/menu-tree";

type DraftGroupRow = {
  id: string;
  isNew?: boolean;
  code: string;
  name: string;
  isAdminGroup: boolean;
  description: string;
  userIds: string[];
};

function stripAdminTag(desc?: string | null): string {
  return (desc || "").replace(/\s*\[관리자 콘솔 접근 권한\]\s*/g, " ").trim();
}

export function GroupManageClient({
  initialGroups,
  allMenus,
  allErpUsers = [],
  onRefresh,
  isRefreshing = false,
}: {
  initialGroups: PermissionGroupItem[];
  allMenus: EnrichedMenuItem[];
  allErpUsers?: ErpUserSummaryItem[];
  onRefresh?: () => void;
  isRefreshing?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // K-System 2대 화면 탭 모드:
  // 1) USER_GROUP : 사용자그룹등록 (좌: 그룹 시트 / 우: 소속 사용자 시트)
  // 2) GROUP_MATRIX : 그룹별권한등록 (좌: 메뉴·업무 트리 / 우: 화면×그룹 체크박스 매트릭스)
  const [activeView, setActiveView] = useState<"USER_GROUP" | "GROUP_MATRIX">("USER_GROUP");

  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const showToast = useCallback((text: string, type: "success" | "error" = "success") => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  }, []);

  // ============================================================================
  // ERP 사용자 사전 (사번 대소문자 무관 조회)
  // ============================================================================
  const erpUserMap = useMemo(() => {
    const map = new Map<string, ErpUserSummaryItem>();
    for (const u of allErpUsers) {
      map.set(u.userId.toLowerCase(), u);
    }
    for (const g of initialGroups) {
      for (const gu of g.users) {
        const key = gu.id.toLowerCase();
        if (!map.has(key)) {
          map.set(key, {
            userId: gu.id,
            userName: gu.name,
            deptName: gu.deptName || "",
            remark: gu.remark || "",
            mailAddr: gu.email || "",
            retireDate: gu.retireDate || "",
            isRetired: gu.isRetired || false,
          });
        }
      }
    }
    return map;
  }, [allErpUsers, initialGroups]);

  const deptOptions = useMemo(() => {
    const set = new Set<string>();
    for (const u of allErpUsers) {
      if (u.deptName) set.add(u.deptName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ko"));
  }, [allErpUsers]);

  // ============================================================================
  // [탭 1: 사용자그룹등록] 상태 및 편집 버퍼
  // ============================================================================
  const buildDraftGroups = useCallback(
    (src: PermissionGroupItem[]): DraftGroupRow[] =>
      src.map((g) => ({
        id: g.id,
        isNew: false,
        code: g.code,
        name: g.name,
        isAdminGroup: g.isAdminGroup,
        description: stripAdminTag(g.description),
        userIds: g.users.map((u) => u.id),
      })),
    []
  );

  const [draftGroups, setDraftGroups] = useState<DraftGroupRow[]>(() =>
    buildDraftGroups(initialGroups)
  );
  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    initialGroups[0]?.id || ""
  );

  // 탭 1 조회조건
  const [groupKeyword, setGroupKeyword] = useState("");
  const [groupTypeFilter, setGroupTypeFilter] = useState<"ALL" | "GENERAL" | "ADMIN">("ALL");
  const [memberKeywordFilter, setMemberKeywordFilter] = useState("");

  // 탭 1 하단 신규 그룹 입력 행 ('A' 행)
  const [newRowCode, setNewRowCode] = useState("");
  const [newRowName, setNewRowName] = useState("");
  const [newRowType, setNewRowType] = useState<"GENERAL" | "ADMIN">("GENERAL");
  const [newRowDesc, setNewRowDesc] = useState("");

  // 탭 1 우측 사용자 시트 필터 & 체크박스 & 빠른 추가 ('A' 행) & 모달
  const [rightUserFilter, setRightUserFilter] = useState("");
  const [hideRetiredInRight, setHideRetiredInRight] = useState(false);
  const [checkedRightUserIds, setCheckedRightUserIds] = useState<Set<string>>(new Set());
  const [quickAddQuery, setQuickAddQuery] = useState("");
  const [isQuickAddFocused, setIsQuickAddFocused] = useState(false);

  // 사원 일괄 검색 모달 상태
  const [isUserPickerOpen, setIsUserPickerOpen] = useState(false);
  const [pickerDept, setPickerDept] = useState("ALL");
  const [pickerStatus, setPickerStatus] = useState<"ACTIVE" | "ALL" | "RETIRED">("ACTIVE");
  const [pickerKeyword, setPickerKeyword] = useState("");
  const [pickerCheckedIds, setPickerCheckedIds] = useState<Set<string>>(new Set());

  // ============================================================================
  // [탭 2: 그룹별권한등록] 상태 및 2D 매트릭스 버퍼
  // ============================================================================
  const buildMatrixMap = useCallback((src: PermissionGroupItem[]) => {
    const map: Record<string, Set<string>> = {};
    for (const g of src) {
      map[g.id] = new Set(g.menus.map((m) => m.id));
    }
    return map;
  }, []);

  const [matrixPerms, setMatrixPerms] = useState<Record<string, Set<string>>>(() =>
    buildMatrixMap(initialGroups)
  );

  // props 갱신 시 동기화
  useEffect(() => {
    const nextDrafts = buildDraftGroups(initialGroups);
    setDraftGroups(nextDrafts);
    setMatrixPerms(buildMatrixMap(initialGroups));
    setSelectedGroupId((prev) => {
      if (prev && nextDrafts.some((g) => g.id === prev)) return prev;
      return nextDrafts[0]?.id || "";
    });
  }, [initialGroups, buildDraftGroups, buildMatrixMap]);

  // 그룹 선택 변경 시 우측 체크 초기화
  useEffect(() => {
    setCheckedRightUserIds(new Set());
    setQuickAddQuery("");
  }, [selectedGroupId]);

  const originalGroupMap = useMemo(() => {
    const map = new Map<string, PermissionGroupItem>();
    for (const g of initialGroups) map.set(g.id, g);
    return map;
  }, [initialGroups]);

  // 탭 1 변경 건수 계산
  const userGroupDirtySummary = useMemo(() => {
    const newGroups: DraftGroupRow[] = [];
    const updatedGroups: DraftGroupRow[] = [];
    const groupUserUpdates: Array<{ groupId: string; userIds: string[] }> = [];

    for (const d of draftGroups) {
      if (d.isNew) {
        newGroups.push(d);
        continue;
      }
      const orig = originalGroupMap.get(d.id);
      if (!orig) continue;

      const origDesc = stripAdminTag(orig.description);
      if (
        d.name.trim() !== orig.name ||
        d.isAdminGroup !== orig.isAdminGroup ||
        d.description.trim() !== origDesc
      ) {
        updatedGroups.push(d);
      }

      const origSet = new Set(orig.users.map((u) => u.id));
      const draftSet = new Set(d.userIds);
      let userDiff = origSet.size !== draftSet.size;
      if (!userDiff) {
        for (const uid of draftSet) {
          if (!origSet.has(uid)) {
            userDiff = true;
            break;
          }
        }
      }
      if (userDiff) {
        groupUserUpdates.push({ groupId: d.id, userIds: d.userIds });
      }
    }

    return {
      newGroups,
      updatedGroups,
      groupUserUpdates,
      totalDirtyCount:
        newGroups.length + updatedGroups.length + groupUserUpdates.length,
    };
  }, [draftGroups, originalGroupMap]);

  // 필터링된 좌측 그룹 시트 목록
  const filteredDraftGroups = useMemo(() => {
    return draftGroups.filter((g) => {
      if (groupTypeFilter === "ADMIN" && !g.isAdminGroup) return false;
      if (groupTypeFilter === "GENERAL" && g.isAdminGroup) return false;

      if (groupKeyword.trim()) {
        const q = groupKeyword.trim().toLowerCase();
        const matchMeta =
          g.name.toLowerCase().includes(q) ||
          g.code.toLowerCase().includes(q) ||
          g.description.toLowerCase().includes(q);
        if (!matchMeta) return false;
      }

      if (memberKeywordFilter.trim()) {
        const mq = memberKeywordFilter.trim().toLowerCase();
        const hasMember = g.userIds.some((uid) => {
          const info = erpUserMap.get(uid.toLowerCase());
          return (
            uid.toLowerCase().includes(mq) ||
            (info?.userName || "").toLowerCase().includes(mq) ||
            (info?.deptName || "").toLowerCase().includes(mq)
          );
        });
        if (!hasMember) return false;
      }

      return true;
    });
  }, [draftGroups, groupTypeFilter, groupKeyword, memberKeywordFilter, erpUserMap]);

  const selectedGroup = useMemo(
    () => draftGroups.find((g) => g.id === selectedGroupId) || filteredDraftGroups[0] || null,
    [draftGroups, selectedGroupId, filteredDraftGroups]
  );

  // 우측 선택 그룹의 소속 사용자 목록
  const selectedGroupUsers = useMemo(() => {
    if (!selectedGroup) return [];
    return selectedGroup.userIds
      .map((uid) => {
        const info = erpUserMap.get(uid.toLowerCase());
        return {
          userId: uid,
          userName: info?.userName || uid,
          deptName: info?.deptName || "",
          remark: info?.remark || "",
          retireDate: info?.retireDate || "",
          isRetired: Boolean(info?.isRetired),
        };
      })
      .filter((u) => {
        if (hideRetiredInRight && u.isRetired) return false;
        if (rightUserFilter.trim()) {
          const q = rightUserFilter.trim().toLowerCase();
          return (
            u.userId.toLowerCase().includes(q) ||
            u.userName.toLowerCase().includes(q) ||
            u.deptName.toLowerCase().includes(q) ||
            u.remark.toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [selectedGroup, erpUserMap, hideRetiredInRight, rightUserFilter]);

  // 우측 하단 빠른 사원 코드헬프 자동완성 후보
  const quickAddCandidates = useMemo(() => {
    if (!selectedGroup || !quickAddQuery.trim()) return [];
    const assignedLower = new Set(selectedGroup.userIds.map((id) => id.toLowerCase()));
    const q = quickAddQuery.trim().toLowerCase();
    return allErpUsers
      .filter(
        (u) =>
          !assignedLower.has(u.userId.toLowerCase()) &&
          (u.userId.toLowerCase().includes(q) ||
            u.userName.toLowerCase().includes(q) ||
            u.deptName.toLowerCase().includes(q))
      )
      .slice(0, 12);
  }, [selectedGroup, quickAddQuery, allErpUsers]);

  // 사원 일괄 추가 모달 필터링 목록
  const pickerFilteredUsers = useMemo(() => {
    const assignedLower = new Set(
      (selectedGroup?.userIds || []).map((id) => id.toLowerCase())
    );
    return allErpUsers.filter((u) => {
      if (assignedLower.has(u.userId.toLowerCase())) return false;
      if (pickerDept !== "ALL" && u.deptName !== pickerDept) return false;
      if (pickerStatus === "ACTIVE" && u.isRetired) return false;
      if (pickerStatus === "RETIRED" && !u.isRetired) return false;
      if (pickerKeyword.trim()) {
        const q = pickerKeyword.trim().toLowerCase();
        const match =
          u.userId.toLowerCase().includes(q) ||
          u.userName.toLowerCase().includes(q) ||
          u.deptName.toLowerCase().includes(q) ||
          u.remark.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [allErpUsers, selectedGroup, pickerDept, pickerStatus, pickerKeyword]);

  // ============================================================================
  // [탭 1] 핸들러
  // ============================================================================
  const handleAppendNewGroupRow = () => {
    const code = newRowCode.trim().toUpperCase();
    const name = newRowName.trim();
    if (!code || !name) {
      showToast("하단 신규 행에 [그룹코드]와 [그룹명]을 입력해 주세요.", "error");
      return;
    }
    if (draftGroups.some((g) => g.code.toUpperCase() === code)) {
      showToast(`이미 존재하는 그룹코드입니다: ${code}`, "error");
      return;
    }

    const tempId = `NEW_${Date.now()}`;
    const nextRow: DraftGroupRow = {
      id: tempId,
      isNew: true,
      code,
      name,
      isAdminGroup: newRowType === "ADMIN",
      description: newRowDesc.trim(),
      userIds: [],
    };
    setDraftGroups((prev) => [...prev, nextRow]);
    setSelectedGroupId(tempId);
    setNewRowCode("");
    setNewRowName("");
    setNewRowType("GENERAL");
    setNewRowDesc("");
    showToast(`'${name}' 신규 그룹 행이 추가되었습니다. 우측에서 인원을 배정 후 [저장]을 누르세요.`);
  };

  const handleUpdateGroupField = (
    groupId: string,
    patch: Partial<Pick<DraftGroupRow, "code" | "name" | "isAdminGroup" | "description">>
  ) => {
    setDraftGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, ...patch } : g))
    );
  };

  const handleAddUsersToSelectedGroup = (userIdsToAdd: string[]) => {
    if (!selectedGroup || userIdsToAdd.length === 0) return;
    setDraftGroups((prev) =>
      prev.map((g) => {
        if (g.id !== selectedGroup.id) return g;
        const existingLower = new Set(g.userIds.map((u) => u.toLowerCase()));
        const merged = [...g.userIds];
        for (const uid of userIdsToAdd) {
          if (!existingLower.has(uid.toLowerCase())) {
            merged.push(uid);
            existingLower.add(uid.toLowerCase());
          }
        }
        return { ...g, userIds: merged };
      })
    );
  };

  const handleRemoveUsersFromSelectedGroup = (userIdsToRemove: string[]) => {
    if (!selectedGroup || userIdsToRemove.length === 0) return;
    const removeLower = new Set(userIdsToRemove.map((u) => u.toLowerCase()));
    setDraftGroups((prev) =>
      prev.map((g) =>
        g.id === selectedGroup.id
          ? {
              ...g,
              userIds: g.userIds.filter((uid) => !removeLower.has(uid.toLowerCase())),
            }
          : g
      )
    );
    setCheckedRightUserIds((prev) => {
      const next = new Set(prev);
      for (const uid of userIdsToRemove) next.delete(uid);
      return next;
    });
  };

  const handleSaveUserGroupSheet = () => {
    if (userGroupDirtySummary.totalDirtyCount === 0) {
      showToast("변경된 내역이 없습니다.");
      return;
    }

    startTransition(async () => {
      const res = await saveUserGroupSheetBatch({
        newGroups: userGroupDirtySummary.newGroups.map((g) => ({
          tempId: g.id,
          code: g.code,
          name: g.name,
          isAdminGroup: g.isAdminGroup,
          description: g.description,
          userIds: g.userIds,
        })),
        updatedGroups: userGroupDirtySummary.updatedGroups.map((g) => ({
          id: g.id,
          code: g.code,
          name: g.name,
          isAdminGroup: g.isAdminGroup,
          description: g.description,
        })),
        groupUserUpdates: userGroupDirtySummary.groupUserUpdates,
      });

      if (res.success) {
        showToast("사용자그룹 시트 변경사항이 일괄 저장되었습니다.");
        if (onRefresh) onRefresh();
        else router.refresh();
      } else {
        showToast(res.error || "저장 중 오류가 발생했습니다.", "error");
      }
    });
  };

  const handleDeleteSelectedGroup = async () => {
    if (!selectedGroup) return;
    if (selectedGroup.code === "GRP_SYSTEM") {
      showToast("시스템 기본 그룹(GRP_SYSTEM)은 삭제할 수 없습니다.", "error");
      return;
    }

    if (selectedGroup.isNew) {
      setDraftGroups((prev) => {
        const next = prev.filter((g) => g.id !== selectedGroup.id);
        setSelectedGroupId(next[0]?.id || "");
        return next;
      });
      showToast("작성 중이던 신규 그룹 행이 제거되었습니다.");
      return;
    }

    const ok = await showConfirm({
      title: "권한 그룹 삭제",
      message: `정말 '${selectedGroup.name} (${selectedGroup.code})' 그룹을 삭제하시겠습니까?\n소속된 사용자(${selectedGroup.userIds.length}명)의 그룹 연결이 함께 해제됩니다.`,
      confirmText: "삭제",
      variant: "danger",
    });
    if (!ok) return;

    startTransition(async () => {
      const res = await deletePermissionGroup(selectedGroup.id);
      if (res.success) {
        showToast(`'${selectedGroup.name}' 그룹이 삭제되었습니다.`);
        if (onRefresh) onRefresh();
        else router.refresh();
      } else {
        showToast(res.error || "삭제에 실패했습니다.", "error");
      }
    });
  };

  // ============================================================================
  // [탭 2: 그룹별권한등록] 트리 & 매트릭스 데이터 가공
  // ============================================================================
  const threeTierTree = useMemo<ThreeTierTreeNode[]>(
    () => buildThreeTierTreeFromMenus(allMenus),
    [allMenus]
  );

  const [treeClassifyMode, setTreeClassifyMode] = useState<"MENU" | "FUNCTION">("MENU");
  const [selectedTreeNodeId, setSelectedTreeNodeId] = useState<string>("ALL");
  const [expandedTreeIds, setExpandedTreeIds] = useState<Set<string>>(() => {
    const s = new Set<string>();
    for (const n of threeTierTree) s.add(n.id);
    return s;
  });

  // 탭 2 조회조건
  const [matrixFnFilter, setMatrixFnFilter] = useState("ALL");
  const [matrixProcKeyword, setMatrixProcKeyword] = useState("");
  const [matrixGroupTypeFilter, setMatrixGroupTypeFilter] = useState<
    "ALL" | "GENERAL" | "ADMIN"
  >("ALL");
  const [matrixScreenCodeQuery, setMatrixScreenCodeQuery] = useState("");
  const [matrixScreenNameQuery, setMatrixScreenNameQuery] = useState("");
  const [matrixGroupNameQuery, setMatrixGroupNameQuery] = useState("");

  // 할당 가능한 리프 프로그램 목록 (트리 정렬 순)
  const orderedPrograms = useMemo(() => {
    const menuById = new Map<string, EnrichedMenuItem>();
    for (const m of allMenus) {
      if (!m.type.includes("MAIN") && m.isVisible !== false) {
        menuById.set(m.id, m);
      }
    }

    const ordered: Array<{
      seqNo: number;
      id: string;
      code: string;
      name: string;
      functionId: string;
      functionName: string;
      processBreadcrumb: string;
    }> = [];
    const visited = new Set<string>();

    const walk = (nodes: ThreeTierTreeNode[]) => {
      for (const n of nodes) {
        if (n.type === "PROGRAM") {
          const raw = menuById.get(n.id);
          if (raw && !visited.has(n.id)) {
            visited.add(n.id);
            ordered.push({
              seqNo: ordered.length + 1,
              id: raw.id,
              code: raw.code,
              name: raw.name,
              functionId: raw.resolvedFunctionId || "",
              functionName: raw.resolvedFunctionName || n.functionName || "공통",
              processBreadcrumb:
                raw.processBreadcrumb || n.processBreadcrumb || "기본",
            });
          }
        } else if (n.children.length > 0) {
          walk(n.children);
        }
      }
    };
    walk(threeTierTree);

    for (const [id, raw] of menuById.entries()) {
      if (!visited.has(id)) {
        ordered.push({
          seqNo: ordered.length + 1,
          id: raw.id,
          code: raw.code,
          name: raw.name,
          functionId: raw.resolvedFunctionId || "",
          functionName: raw.resolvedFunctionName || "공통",
          processBreadcrumb: raw.processBreadcrumb || "기본",
        });
      }
    }
    return ordered;
  }, [allMenus, threeTierTree]);

  const functionOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of orderedPrograms) {
      if (p.functionName) map.set(p.functionName, p.functionName);
    }
    return Array.from(map.values());
  }, [orderedPrograms]);

  // 트리에서 선택한 폴더의 leafMenuIds 집합
  const treeAllowedMenuIdSet = useMemo<Set<string> | null>(() => {
    if (selectedTreeNodeId === "ALL") return null;
    let found: ThreeTierTreeNode | null = null;
    const findNode = (nodes: ThreeTierTreeNode[]) => {
      for (const n of nodes) {
        if (n.id === selectedTreeNodeId) {
          found = n;
          return;
        }
        if (n.children.length > 0) findNode(n.children);
      }
    };
    findNode(threeTierTree);
    return found ? new Set((found as ThreeTierTreeNode).leafMenuIds) : null;
  }, [selectedTreeNodeId, threeTierTree]);

  // 매트릭스 행(프로그램) 필터링
  const filteredMatrixPrograms = useMemo(() => {
    return orderedPrograms.filter((p) => {
      if (treeAllowedMenuIdSet && !treeAllowedMenuIdSet.has(p.id)) return false;
      if (matrixFnFilter !== "ALL" && p.functionName !== matrixFnFilter) return false;
      if (
        matrixProcKeyword.trim() &&
        !p.processBreadcrumb
          .toLowerCase()
          .includes(matrixProcKeyword.trim().toLowerCase())
      ) {
        return false;
      }
      if (
        matrixScreenCodeQuery.trim() &&
        !p.code.toLowerCase().includes(matrixScreenCodeQuery.trim().toLowerCase())
      ) {
        return false;
      }
      if (
        matrixScreenNameQuery.trim() &&
        !p.name.toLowerCase().includes(matrixScreenNameQuery.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [
    orderedPrograms,
    treeAllowedMenuIdSet,
    matrixFnFilter,
    matrixProcKeyword,
    matrixScreenCodeQuery,
    matrixScreenNameQuery,
  ]);

  // 매트릭스 열(그룹) 필터링 (DB 저장된 그룹 대상)
  const persistedGroups = useMemo(
    () => initialGroups,
    [initialGroups]
  );

  const visibleMatrixGroups = useMemo(() => {
    return persistedGroups.filter((g) => {
      if (matrixGroupTypeFilter === "ADMIN" && !g.isAdminGroup) return false;
      if (matrixGroupTypeFilter === "GENERAL" && g.isAdminGroup) return false;
      if (matrixGroupNameQuery.trim()) {
        const q = matrixGroupNameQuery.trim().toLowerCase();
        return (
          g.name.toLowerCase().includes(q) || g.code.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [persistedGroups, matrixGroupTypeFilter, matrixGroupNameQuery]);

  // 매트릭스 변경된 그룹 및 셀 수 계산
  const matrixDirtySummary = useMemo(() => {
    const changedGroups: Array<{ groupId: string; menuIds: string[] }> = [];
    let changedCells = 0;

    for (const g of persistedGroups) {
      const origSet = new Set(g.menus.map((m) => m.id));
      const currSet = matrixPerms[g.id] || new Set<string>();
      let groupDiff = false;

      const allIds = new Set([...origSet, ...currSet]);
      for (const mid of allIds) {
        if (origSet.has(mid) !== currSet.has(mid)) {
          changedCells++;
          groupDiff = true;
        }
      }
      if (groupDiff) {
        changedGroups.push({
          groupId: g.id,
          menuIds: Array.from(currSet),
        });
      }
    }

    return { changedGroups, changedCells };
  }, [persistedGroups, matrixPerms]);

  const toggleMatrixCell = (groupId: string, menuId: string) => {
    setMatrixPerms((prev) => {
      const nextSet = new Set(prev[groupId] || []);
      if (nextSet.has(menuId)) nextSet.delete(menuId);
      else nextSet.add(menuId);
      return { ...prev, [groupId]: nextSet };
    });
  };

  const toggleMatrixColumnAll = (groupId: string) => {
    const targetMenuIds = filteredMatrixPrograms.map((p) => p.id);
    if (targetMenuIds.length === 0) return;

    setMatrixPerms((prev) => {
      const nextSet = new Set(prev[groupId] || []);
      const allChecked = targetMenuIds.every((id) => nextSet.has(id));
      for (const id of targetMenuIds) {
        if (allChecked) nextSet.delete(id);
        else nextSet.add(id);
      }
      return { ...prev, [groupId]: nextSet };
    });
  };

  const toggleMatrixRowAll = (menuId: string) => {
    if (visibleMatrixGroups.length === 0) return;
    setMatrixPerms((prev) => {
      const allChecked = visibleMatrixGroups.every((g) =>
        (prev[g.id] || new Set()).has(menuId)
      );
      const next = { ...prev };
      for (const g of visibleMatrixGroups) {
        const s = new Set(next[g.id] || []);
        if (allChecked) s.delete(menuId);
        else s.add(menuId);
        next[g.id] = s;
      }
      return next;
    });
  };

  const handleSaveMatrix = () => {
    if (matrixDirtySummary.changedGroups.length === 0) {
      showToast("변경된 권한 체크 내역이 없습니다.");
      return;
    }

    startTransition(async () => {
      const res = await saveGroupMenuMatrixBatch({
        updates: matrixDirtySummary.changedGroups,
      });
      if (res.success) {
        showToast(
          `${matrixDirtySummary.changedGroups.length}개 그룹(${matrixDirtySummary.changedCells}개 항목)의 프로그램 권한이 일괄 저장되었습니다.`
        );
        if (onRefresh) onRefresh();
        else router.refresh();
      } else {
        showToast(res.error || "매트릭스 권한 저장 실패", "error");
      }
    });
  };

  const renderFolderTree = (nodes: ThreeTierTreeNode[], depth = 0): React.ReactNode => {
    return nodes
      .filter((n) => n.type !== "PROGRAM")
      .map((node) => {
        if (treeClassifyMode === "FUNCTION" && depth > 0) return null;

        const childFolders =
          treeClassifyMode === "FUNCTION"
            ? []
            : node.children.filter((c) => c.type !== "PROGRAM");
        const isExpanded = expandedTreeIds.has(node.id);
        const isSelected = selectedTreeNodeId === node.id;

        return (
          <div key={node.id}>
            <div
              onClick={() => setSelectedTreeNodeId(node.id)}
              style={{ paddingLeft: `${depth * 12 + 8}px` }}
              className={`flex items-center justify-between py-1 pr-2 rounded cursor-pointer text-xs transition-colors ${
                isSelected
                  ? "bg-indigo-100 text-indigo-900 font-bold"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              <div className="flex items-center gap-1 min-w-0">
                {childFolders.length > 0 ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpandedTreeIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(node.id)) next.delete(node.id);
                        else next.add(node.id);
                        return next;
                      });
                    }}
                    className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronDown className="size-3" />
                    ) : (
                      <ChevronRight className="size-3" />
                    )}
                  </button>
                ) : (
                  <span className="w-4 shrink-0" />
                )}
                {isExpanded && childFolders.length > 0 ? (
                  <FolderOpen className="size-3.5 text-amber-500 shrink-0" />
                ) : (
                  <Folder className="size-3.5 text-amber-500 shrink-0" />
                )}
                <span className="truncate">{node.name}</span>
              </div>
              <span className="text-[10px] font-mono text-slate-400 shrink-0 ml-1">
                {node.leafMenuIds.length}
              </span>
            </div>
            {isExpanded && childFolders.length > 0 && (
              <div>{renderFolderTree(childFolders, depth + 1)}</div>
            )}
          </div>
        );
      });
  };

  return (
    <div className="h-full min-h-0 min-w-0 flex flex-col gap-1.5 select-none text-xs">
      {/* 플로팅 토스트 */}
      {toast && (
        <div
          className={`fixed bottom-7 right-6 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg shadow-xl border text-xs font-semibold animate-in fade-in slide-in-from-bottom-3 ${
            toast.type === "success"
              ? "bg-slate-900 text-white border-slate-700"
              : "bg-rose-600 text-white border-rose-500"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="size-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="size-4 text-white shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* ====================================================================== */}
      {/* 1. K-System 상단 ERP 툴바 및 화면 전환 탭                               */}
      {/* ====================================================================== */}
      <div className="shrink-0 bg-white border border-slate-300 rounded-md px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
        {/* 좌측: K-System 2대 권한관리 시트 탭 */}
        <div className="flex items-center gap-1.5">
          <div className="inline-flex items-center bg-slate-100 p-0.5 rounded border border-slate-200">
            <button
              type="button"
              onClick={() => setActiveView("USER_GROUP")}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold transition cursor-pointer ${
                activeView === "USER_GROUP"
                  ? "bg-[#2b3a55] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Users className="size-3.5" />
              <span>사용자그룹등록</span>
              <span
                className={`px-1 rounded text-[10px] font-mono ${
                  activeView === "USER_GROUP"
                    ? "bg-white/20 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {draftGroups.length}그룹
              </span>
              {userGroupDirtySummary.totalDirtyCount > 0 && (
                <span className="size-2 rounded-full bg-amber-400" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveView("GROUP_MATRIX")}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold transition cursor-pointer ${
                activeView === "GROUP_MATRIX"
                  ? "bg-[#2b3a55] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Grid3X3 className="size-3.5" />
              <span>그룹별권한등록 (매트릭스)</span>
              <span
                className={`px-1 rounded text-[10px] font-mono ${
                  activeView === "GROUP_MATRIX"
                    ? "bg-white/20 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {orderedPrograms.length}화면×{persistedGroups.length}그룹
              </span>
              {matrixDirtySummary.changedCells > 0 && (
                <span className="size-2 rounded-full bg-amber-400" />
              )}
            </button>
          </div>
        </div>

        {/* 우측: K-System 표준 기능 버튼바 (조회 / 저장 / 시트삭제 / 화면전환) */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (onRefresh) onRefresh();
              else router.refresh();
            }}
            disabled={isPending || isRefreshing}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`size-3.5 text-teal-600 ${
                isPending || isRefreshing ? "animate-spin" : ""
              }`}
            />
            <span>조회</span>
          </button>

          {activeView === "USER_GROUP" ? (
            <>
              <button
                type="button"
                onClick={handleSaveUserGroupSheet}
                disabled={isPending}
                className={`inline-flex items-center gap-1 h-7 px-3 rounded border font-bold cursor-pointer transition disabled:opacity-50 ${
                  userGroupDirtySummary.totalDirtyCount > 0
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-xs"
                    : "bg-slate-800 hover:bg-slate-900 text-white border-slate-900"
                }`}
              >
                {isPending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Save className="size-3.5" />
                )}
                <span>
                  저장
                  {userGroupDirtySummary.totalDirtyCount > 0
                    ? ` (${userGroupDirtySummary.totalDirtyCount})`
                    : ""}
                </span>
              </button>

              {userGroupDirtySummary.totalDirtyCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftGroups(buildDraftGroups(initialGroups));
                    showToast("편집 중이던 그룹/인원 변경사항을 되돌렸습니다.");
                  }}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 font-semibold cursor-pointer"
                >
                  <RotateCcw className="size-3.5" />
                  <span>변경취소</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleDeleteSelectedGroup}
                disabled={
                  isPending ||
                  !selectedGroup ||
                  selectedGroup.code === "GRP_SYSTEM"
                }
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer disabled:opacity-40"
                title="선택된 권한 그룹 삭제"
              >
                <Trash2 className="size-3.5" />
                <span>시트삭제</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (selectedGroup && !selectedGroup.isNew) {
                    setMatrixGroupNameQuery(selectedGroup.name);
                  } else {
                    setMatrixGroupNameQuery("");
                  }
                  setActiveView("GROUP_MATRIX");
                }}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold cursor-pointer"
                title="선택 그룹의 프로그램 권한 매트릭스로 이동"
              >
                <Grid3X3 className="size-3.5 text-indigo-600" />
                <span>프로그램 권한</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleSaveMatrix}
                disabled={isPending}
                className={`inline-flex items-center gap-1 h-7 px-3 rounded border font-bold cursor-pointer transition disabled:opacity-50 ${
                  matrixDirtySummary.changedCells > 0
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-xs"
                    : "bg-slate-800 hover:bg-slate-900 text-white border-slate-900"
                }`}
              >
                {isPending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Save className="size-3.5" />
                )}
                <span>
                  저장
                  {matrixDirtySummary.changedCells > 0
                    ? ` (${matrixDirtySummary.changedCells}건)`
                    : ""}
                </span>
              </button>

              {matrixDirtySummary.changedCells > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMatrixPerms(buildMatrixMap(initialGroups));
                    showToast("매트릭스 체크 변경내역을 취소했습니다.");
                  }}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 font-semibold cursor-pointer"
                >
                  <RotateCcw className="size-3.5" />
                  <span>변경취소</span>
                </button>
              )}

              {matrixGroupNameQuery && (
                <button
                  type="button"
                  onClick={() => setMatrixGroupNameQuery("")}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-amber-300 bg-amber-50 text-amber-900 font-bold cursor-pointer"
                >
                  <span>전체 그룹 열 보기</span>
                  <X className="size-3" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* ====================================================================== */}
      {/* VIEW 1: K-System [사용자그룹등록] (좌: 그룹 시트 / 우: 소속 사용자 시트)    */}
      {/* ====================================================================== */}
      {activeView === "USER_GROUP" && (
        <>
          {/* 조회조건 바 */}
          <div className="shrink-0 bg-[#f8f9fb] border border-slate-300 rounded-md px-3 py-1.5 flex flex-wrap items-center gap-4">
            <span className="font-bold text-slate-700 flex items-center gap-1">
              <span className="size-2 rounded-full border-2 border-indigo-600 inline-block" />
              조회조건
            </span>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-600 font-semibold">그룹명/코드</span>
              <input
                type="text"
                value={groupKeyword}
                onChange={(e) => setGroupKeyword(e.target.value)}
                placeholder="그룹명 또는 코드..."
                className="h-6 w-40 px-2 rounded border border-slate-300 bg-white text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-600 font-semibold">그룹유형</span>
              <select
                value={groupTypeFilter}
                onChange={(e) =>
                  setGroupTypeFilter(e.target.value as "ALL" | "GENERAL" | "ADMIN")
                }
                className="h-6 px-2 rounded border border-slate-300 bg-white text-xs font-medium"
              >
                <option value="ALL">전체</option>
                <option value="GENERAL">일반그룹</option>
                <option value="ADMIN">관리자그룹</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-600 font-semibold">소속자 검색</span>
              <input
                type="text"
                value={memberKeywordFilter}
                onChange={(e) => setMemberKeywordFilter(e.target.value)}
                placeholder="사번·성명·부서로 소속그룹 찾기..."
                className="h-6 w-48 px-2 rounded border border-slate-300 bg-[#eaf4fc] text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>

            {(groupKeyword || groupTypeFilter !== "ALL" || memberKeywordFilter) && (
              <button
                type="button"
                onClick={() => {
                  setGroupKeyword("");
                  setGroupTypeFilter("ALL");
                  setMemberKeywordFilter("");
                  resetGlobalSheetFilters();
                }}
                className="text-indigo-600 hover:underline font-semibold cursor-pointer"
              >
                필터 초기화
              </button>
            )}
          </div>

          {/* 좌·우 시트 분할 영역 */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2 overflow-hidden">
            {/* 좌측: 권한 그룹 시트 (5 cols) */}
            <div className="lg:col-span-5 bg-white border border-slate-300 rounded-md flex flex-col min-h-0 overflow-hidden shadow-2xs">
              <div className="shrink-0 px-2.5 py-1.5 bg-slate-100 border-b border-slate-300 flex items-center justify-between">
                <span className="font-bold text-slate-800">
                  사용자 그룹 목록 ({filteredDraftGroups.length}개)
                </span>
                <span className="text-[11px] text-slate-500">
                  셀 직접 수정 및 하단 [A] 행에서 즉시 그룹 추가 가능
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-[#e9eef5] text-slate-800 border-b border-slate-300 font-bold">
                    <tr className="divide-x divide-slate-300">
                      <th className="py-1.5 px-1.5 w-8 text-center bg-[#d9dfe8]">No</th>
                      <th className="py-1.5 px-2 w-28 text-left text-rose-700">그룹코드*</th>
                      <th className="py-1.5 px-2 w-36 text-left text-rose-700">그룹명*</th>
                      <th className="py-1.5 px-1.5 w-24 text-center">그룹유형</th>
                      <th className="py-1.5 px-1.5 w-12 text-right">인원</th>
                      <th className="py-1.5 px-1.5 w-12 text-right">화면</th>
                      <th className="py-1.5 px-2 text-left">비고</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredDraftGroups.map((g, idx) => {
                      const isSelected = selectedGroup?.id === g.id;
                      const isSystemLocked = g.code === "GRP_SYSTEM";
                      const orig = originalGroupMap.get(g.id);
                      const menuCount = g.isNew
                        ? 0
                        : (matrixPerms[g.id]?.size ?? orig?.menuCount ?? 0);

                      return (
                        <tr
                          key={g.id}
                          onClick={() => setSelectedGroupId(g.id)}
                          className={`divide-x divide-slate-200 cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-[#fff8cc] font-semibold"
                              : "hover:bg-slate-50"
                          }`}
                        >
                          <td className="py-1 px-1.5 text-center bg-slate-100/80 font-mono text-[11px] text-slate-600">
                            {g.isNew ? (
                              <span className="text-emerald-700 font-extrabold">N</span>
                            ) : (
                              idx + 1
                            )}
                          </td>
                          <td className="py-0.5 px-1.5 font-mono text-[11px] text-slate-800">
                            <div className="flex items-center gap-1">
                              {isSystemLocked && (
                                <Lock className="size-3 text-amber-600 shrink-0" />
                              )}
                              <span className="truncate" title={g.code}>
                                {g.code}
                              </span>
                            </div>
                          </td>
                          <td className="py-0.5 px-1">
                            <input
                              type="text"
                              value={g.name}
                              onChange={(e) =>
                                handleUpdateGroupField(g.id, { name: e.target.value })
                              }
                              className="w-full h-6 px-1.5 bg-transparent rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 font-semibold text-slate-900"
                            />
                          </td>
                          <td className="py-0.5 px-1 text-center">
                            <select
                              value={g.isAdminGroup ? "ADMIN" : "GENERAL"}
                              disabled={isSystemLocked}
                              onChange={(e) =>
                                handleUpdateGroupField(g.id, {
                                  isAdminGroup: e.target.value === "ADMIN",
                                })
                              }
                              className={`w-full h-6 px-1 rounded text-[11px] font-semibold focus:outline-none ${
                                g.isAdminGroup
                                  ? "text-amber-800 bg-amber-100/70"
                                  : "text-slate-700 bg-transparent"
                              }`}
                            >
                              <option value="GENERAL">일반그룹</option>
                              <option value="ADMIN">관리자그룹</option>
                            </select>
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono font-bold text-indigo-700">
                            {g.userIds.length}
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono text-slate-600">
                            {menuCount}
                          </td>
                          <td className="py-0.5 px-1">
                            <input
                              type="text"
                              value={g.description}
                              onChange={(e) =>
                                handleUpdateGroupField(g.id, {
                                  description: e.target.value,
                                })
                              }
                              placeholder="비고 입력..."
                              className="w-full h-6 px-1.5 bg-transparent rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-700"
                            />
                          </td>
                        </tr>
                      );
                    })}

                    {/* K-System 스타일 하단 'A' 신규 추가 행 */}
                    <tr className="divide-x divide-slate-200 bg-emerald-50/40">
                      <td className="py-1 px-1.5 text-center bg-emerald-100/70 font-mono font-extrabold text-emerald-800">
                        A
                      </td>
                      <td className="py-0.5 px-1">
                        <input
                          type="text"
                          value={newRowCode}
                          onChange={(e) => setNewRowCode(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAppendNewGroupRow();
                            }
                          }}
                          placeholder="예: GRP_PURC"
                          className="w-full h-6 px-1.5 rounded border border-dashed border-emerald-300 bg-white font-mono text-[11px] focus:outline-none focus:border-emerald-600"
                        />
                      </td>
                      <td className="py-0.5 px-1">
                        <input
                          type="text"
                          value={newRowName}
                          onChange={(e) => setNewRowName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAppendNewGroupRow();
                            }
                          }}
                          placeholder="새 그룹명 입력..."
                          className="w-full h-6 px-1.5 rounded border border-dashed border-emerald-300 bg-white text-xs focus:outline-none focus:border-emerald-600"
                        />
                      </td>
                      <td className="py-0.5 px-1">
                        <select
                          value={newRowType}
                          onChange={(e) =>
                            setNewRowType(e.target.value as "GENERAL" | "ADMIN")
                          }
                          className="w-full h-6 px-1 rounded border border-dashed border-emerald-300 bg-white text-[11px]"
                        >
                          <option value="GENERAL">일반그룹</option>
                          <option value="ADMIN">관리자그룹</option>
                        </select>
                      </td>
                      <td colSpan={2} className="py-0.5 px-1 text-center">
                        <button
                          type="button"
                          onClick={handleAppendNewGroupRow}
                          className="w-full h-6 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center justify-center gap-0.5 cursor-pointer"
                        >
                          <Plus className="size-3" />
                          <span>추가</span>
                        </button>
                      </td>
                      <td className="py-0.5 px-1">
                        <input
                          type="text"
                          value={newRowDesc}
                          onChange={(e) => setNewRowDesc(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAppendNewGroupRow();
                            }
                          }}
                          placeholder="비고 입력 후 Enter..."
                          className="w-full h-6 px-1.5 rounded border border-dashed border-emerald-300 bg-white text-xs focus:outline-none focus:border-emerald-600"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* 우측: 선택된 그룹의 소속 사용자 시트 (7 cols, K-System 사용자그룹등록 우측 동일) */}
            <div className="lg:col-span-7 bg-white border border-slate-300 rounded-md flex flex-col min-h-0 overflow-hidden shadow-2xs">
              {/* 우측 상단 선택 그룹명 표시 및 인원 추가/제외 툴바 */}
              <div className="shrink-0 px-3 py-1.5 bg-slate-100 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-700">그룹명</span>
                  <div className="px-2.5 py-0.5 rounded border border-slate-300 bg-[#efefef] text-slate-900 font-bold min-w-[160px] inline-flex items-center gap-1.5">
                    {selectedGroup?.isAdminGroup && (
                      <Crown className="size-3.5 text-amber-600 shrink-0" />
                    )}
                    <span>
                      {selectedGroup
                        ? `${selectedGroup.name} (${selectedGroup.code})`
                        : "좌측에서 그룹 선택"}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 font-semibold">
                    총 <strong>{selectedGroup?.userIds.length ?? 0}</strong>명
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    value={rightUserFilter}
                    onChange={(e) => setRightUserFilter(e.target.value)}
                    placeholder="소속자 내 검색..."
                    className="h-6 w-32 px-2 rounded border border-slate-300 bg-white text-xs focus:outline-none focus:border-indigo-500"
                  />

                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hideRetiredInRight}
                      onChange={(e) => setHideRetiredInRight(e.target.checked)}
                      className="size-3.5 accent-indigo-600"
                    />
                    <span>퇴사자 숨김</span>
                  </label>

                  <button
                    type="button"
                    disabled={!selectedGroup}
                    onClick={() => {
                      setPickerCheckedIds(new Set());
                      setPickerKeyword("");
                      setIsUserPickerOpen(true);
                    }}
                    className="inline-flex items-center gap-1 h-6 px-2.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-40"
                  >
                    <UserPlus className="size-3" />
                    <span>사원 검색 추가</span>
                  </button>

                  {checkedRightUserIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        handleRemoveUsersFromSelectedGroup(
                          Array.from(checkedRightUserIds)
                        )
                      }
                      className="inline-flex items-center gap-1 h-6 px-2 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                    >
                      <UserMinus className="size-3" />
                      <span>선택제외 ({checkedRightUserIds.size})</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 우측 소속 사용자 테이블 */}
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-[#e9eef5] text-slate-800 border-b border-slate-300 font-bold">
                    <tr className="divide-x divide-slate-300">
                      <th className="py-1.5 px-1.5 w-8 text-center bg-[#d9dfe8]">
                        <input
                          type="checkbox"
                          checked={
                            selectedGroupUsers.length > 0 &&
                            selectedGroupUsers.every((u) =>
                              checkedRightUserIds.has(u.userId)
                            )
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setCheckedRightUserIds(
                                new Set(selectedGroupUsers.map((u) => u.userId))
                              );
                            } else {
                              setCheckedRightUserIds(new Set());
                            }
                          }}
                          className="size-3.5 accent-indigo-600 cursor-pointer"
                        />
                      </th>
                      <th className="py-1.5 px-1.5 w-9 text-center bg-[#d9dfe8]">No</th>
                      <th className="py-1.5 px-2.5 w-28 text-left">부서</th>
                      <th className="py-1.5 px-2.5 w-28 text-left">사용자ID</th>
                      <th className="py-1.5 px-2.5 w-28 text-left text-rose-700">
                        사용자
                      </th>
                      <th className="py-1.5 px-2.5 text-left">비고</th>
                      <th className="py-1.5 px-2 w-28 text-center">퇴사일자</th>
                      <th className="py-1.5 px-1.5 w-12 text-center">제외</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {selectedGroupUsers.map((u, idx) => {
                      const isChecked = checkedRightUserIds.has(u.userId);
                      return (
                        <tr
                          key={u.userId}
                          className={`divide-x divide-slate-200 transition-colors ${
                            isChecked
                              ? "bg-indigo-50/70"
                              : u.isRetired
                                ? "bg-slate-50 text-slate-400"
                                : "hover:bg-slate-50"
                          }`}
                        >
                          <td className="py-1 px-1.5 text-center bg-slate-50">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {
                                setCheckedRightUserIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(u.userId)) next.delete(u.userId);
                                  else next.add(u.userId);
                                  return next;
                                });
                              }}
                              className="size-3.5 accent-indigo-600 cursor-pointer"
                            />
                          </td>
                          <td className="py-1 px-1.5 text-center bg-slate-100/80 font-mono text-[11px] text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-1 px-2.5 font-medium text-slate-700">
                            {u.deptName || "-"}
                          </td>
                          <td className="py-1 px-2.5 font-mono font-semibold text-slate-800">
                            {u.userId}
                          </td>
                          <td className="py-1 px-2.5 font-bold bg-[#eaf4fc]/65 text-slate-900">
                            {u.userName}
                          </td>
                          <td className="py-1 px-2.5 text-slate-600">
                            {u.remark || ""}
                          </td>
                          <td className="py-1 px-2 text-center font-mono text-[11px]">
                            {u.retireDate ? (
                              <span
                                className={
                                  u.isRetired
                                    ? "text-rose-600 font-bold"
                                    : "text-slate-600"
                                }
                              >
                                {u.retireDate}
                              </span>
                            ) : (
                              ""
                            )}
                          </td>
                          <td className="py-1 px-1.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveUsersFromSelectedGroup([u.userId])
                              }
                              className="p-0.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title={`'${u.userName}' 그룹에서 제외`}
                            >
                              <X className="size-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}

                    {/* K-System 스타일 'A' 빠른 코드헬프 사원 추가 행 */}
                    {selectedGroup && (
                      <tr className="divide-x divide-slate-200 bg-[#eaf4fc]/40">
                        <td className="py-1 px-1.5 text-center bg-slate-100 font-mono font-bold text-indigo-700">
                          +
                        </td>
                        <td className="py-1 px-1.5 text-center bg-slate-100 font-mono font-extrabold text-indigo-700">
                          A
                        </td>
                        <td className="py-1 px-2.5 text-[11px] text-slate-400">
                          코드헬프 빠른추가
                        </td>
                        <td colSpan={4} className="py-0.5 px-1.5 relative">
                          <input
                            type="text"
                            value={quickAddQuery}
                            onFocus={() => setIsQuickAddFocused(true)}
                            onBlur={() =>
                              setTimeout(() => setIsQuickAddFocused(false), 180)
                            }
                            onChange={(e) => setQuickAddQuery(e.target.value)}
                            onKeyDown={(e) => {
                              if (
                                e.key === "Enter" &&
                                quickAddCandidates.length > 0
                              ) {
                                e.preventDefault();
                                handleAddUsersToSelectedGroup([
                                  quickAddCandidates[0].userId,
                                ]);
                                setQuickAddQuery("");
                              }
                            }}
                            placeholder="사번(UserId), 성명 또는 부서명을 입력하고 Enter (또는 사원 검색 추가 버튼 클릭)..."
                            className="w-full h-6 px-2 rounded border border-sky-300 bg-[#eaf4fc] text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500"
                          />

                          {isQuickAddFocused && quickAddCandidates.length > 0 && (
                            <div className="absolute left-1.5 right-1.5 bottom-7 bg-white border border-slate-300 rounded-md shadow-xl z-30 max-h-52 overflow-y-auto divide-y divide-slate-100">
                              {quickAddCandidates.map((cand) => (
                                <button
                                  key={cand.userId}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    handleAddUsersToSelectedGroup([cand.userId]);
                                    setQuickAddQuery("");
                                  }}
                                  className="w-full px-3 py-1.5 text-left hover:bg-indigo-50 flex items-center justify-between text-xs cursor-pointer"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-semibold">
                                      {cand.deptName || "부서미지정"}
                                    </span>
                                    <span className="font-bold text-slate-900">
                                      {cand.userName}
                                    </span>
                                    <span className="font-mono text-indigo-700">
                                      ({cand.userId})
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-slate-400">
                                    {cand.retireDate || "재직"}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-1 px-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setPickerCheckedIds(new Set());
                              setPickerKeyword(quickAddQuery);
                              setIsUserPickerOpen(true);
                            }}
                            className="p-0.5 rounded text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                            title="사원 검색 모달 열기"
                          >
                            <Search className="size-3.5" />
                          </button>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ====================================================================== */}
      {/* VIEW 2: K-System [그룹별권한등록] (좌: 분류 트리 / 우: 화면×그룹 매트릭스) */}
      {/* ====================================================================== */}
      {activeView === "GROUP_MATRIX" && (
        <div className="flex-1 min-h-0 flex gap-2 overflow-hidden">
          {/* 좌측: 화면분류구분 & 3-Tier 메뉴 트리 (240px) */}
          <div className="w-[240px] shrink-0 bg-white border border-slate-300 rounded-md flex flex-col min-h-0 overflow-hidden shadow-2xs">
            <div className="shrink-0 p-2 bg-[#f8f9fb] border-b border-slate-300 space-y-1.5">
              <div className="font-bold text-slate-700 flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full border-2 border-indigo-600 inline-block" />
                  화면분류구분
                </span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      const all = new Set<string>();
                      const walk = (ns: ThreeTierTreeNode[]) => {
                        for (const n of ns) {
                          if (n.type !== "PROGRAM") {
                            all.add(n.id);
                            walk(n.children);
                          }
                        }
                      };
                      walk(threeTierTree);
                      setExpandedTreeIds(all);
                    }}
                    className="p-0.5 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
                    title="전체 펼치기"
                  >
                    <ChevronsUpDown className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedTreeIds(new Set())}
                    className="p-0.5 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
                    title="전체 접기"
                  >
                    <ChevronsDownUp className="size-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3 px-1 py-1 bg-white rounded border border-slate-200 text-[11px] font-semibold">
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    checked={treeClassifyMode === "FUNCTION"}
                    onChange={() => setTreeClassifyMode("FUNCTION")}
                    className="accent-indigo-600"
                  />
                  <span>업무기능</span>
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    checked={treeClassifyMode === "MENU"}
                    onChange={() => setTreeClassifyMode("MENU")}
                    className="accent-indigo-600"
                  />
                  <span>메뉴기능</span>
                </label>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5">
              <div
                onClick={() => setSelectedTreeNodeId("ALL")}
                className={`flex items-center justify-between px-2 py-1.5 rounded cursor-pointer text-xs ${
                  selectedTreeNodeId === "ALL"
                    ? "bg-indigo-600 text-white font-bold"
                    : "text-slate-800 font-semibold hover:bg-slate-100"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <FolderOpen className="size-3.5 shrink-0" />
                  전체 화면 보기
                </span>
                <span className="text-[10px] font-mono">
                  {orderedPrograms.length}
                </span>
              </div>

              {renderFolderTree(threeTierTree, 0)}
            </div>
          </div>

          {/* 우측: 조회조건 + 화면×그룹 체크박스 매트릭스 */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-1.5 overflow-hidden">
            {/* 상단 조회조건 (K-System 그룹별권한등록 2줄 필터) */}
            <div className="shrink-0 bg-[#f8f9fb] border border-slate-300 rounded-md px-3 py-2 space-y-1.5">
              <div className="flex flex-wrap items-center gap-4">
                <span className="font-bold text-slate-700 flex items-center gap-1">
                  <span className="size-2 rounded-full border-2 border-indigo-600 inline-block" />
                  조회조건
                </span>

                <div className="flex items-center gap-1.5">
                  <span className="w-16 text-right text-slate-600 font-semibold">
                    업무기능
                  </span>
                  <select
                    value={matrixFnFilter}
                    onChange={(e) => setMatrixFnFilter(e.target.value)}
                    className="h-6 w-36 px-2 rounded border border-slate-300 bg-white text-xs"
                  >
                    <option value="ALL">전체 기능</option>
                    {functionOptions.map((fn) => (
                      <option key={fn} value={fn}>
                        {fn}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="w-20 text-right text-slate-600 font-semibold">
                    업무프로세스
                  </span>
                  <input
                    type="text"
                    value={matrixProcKeyword}
                    onChange={(e) => setMatrixProcKeyword(e.target.value)}
                    placeholder="폴더/프로세스명..."
                    className="h-6 w-36 px-2 rounded border border-slate-300 bg-[#eaf4fc] text-xs focus:bg-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="w-16 text-right text-slate-600 font-semibold">
                    그룹구분
                  </span>
                  <select
                    value={matrixGroupTypeFilter}
                    onChange={(e) =>
                      setMatrixGroupTypeFilter(
                        e.target.value as "ALL" | "GENERAL" | "ADMIN"
                      )
                    }
                    className="h-6 w-32 px-2 rounded border border-slate-300 bg-white text-xs"
                  >
                    <option value="ALL">전체 그룹</option>
                    <option value="GENERAL">일반그룹</option>
                    <option value="ADMIN">관리자그룹</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pl-[68px]">
                <div className="flex items-center gap-1.5">
                  <span className="w-16 text-right text-slate-600 font-semibold">
                    화면ID
                  </span>
                  <input
                    type="text"
                    value={matrixScreenCodeQuery}
                    onChange={(e) => setMatrixScreenCodeQuery(e.target.value)}
                    placeholder="예: STDCOST_0001"
                    className="h-6 w-36 px-2 rounded border border-slate-300 bg-white font-mono text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="w-20 text-right text-slate-600 font-semibold">
                    화면명
                  </span>
                  <input
                    type="text"
                    value={matrixScreenNameQuery}
                    onChange={(e) => setMatrixScreenNameQuery(e.target.value)}
                    placeholder="화면명 검색..."
                    className="h-6 w-36 px-2 rounded border border-slate-300 bg-white text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="w-16 text-right text-slate-600 font-semibold">
                    그룹필터
                  </span>
                  <input
                    type="text"
                    value={matrixGroupNameQuery}
                    onChange={(e) => setMatrixGroupNameQuery(e.target.value)}
                    placeholder="특정 그룹 열 검색..."
                    className="h-6 w-40 px-2 rounded border border-slate-300 bg-[#eaf4fc] text-xs focus:bg-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {(matrixFnFilter !== "ALL" ||
                  matrixProcKeyword ||
                  matrixGroupTypeFilter !== "ALL" ||
                  matrixScreenCodeQuery ||
                  matrixScreenNameQuery ||
                  matrixGroupNameQuery ||
                  selectedTreeNodeId !== "ALL") && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTreeNodeId("ALL");
                      setMatrixFnFilter("ALL");
                      setMatrixProcKeyword("");
                      setMatrixGroupTypeFilter("ALL");
                      setMatrixScreenCodeQuery("");
                      setMatrixScreenNameQuery("");
                      setMatrixGroupNameQuery("");
                      resetGlobalSheetFilters();
                    }}
                    className="text-indigo-600 hover:underline font-semibold cursor-pointer"
                  >
                    조건 전체 초기화
                  </button>
                )}
              </div>
            </div>

            {/* 2D 프로그램 × 권한그룹 체크박스 매트릭스 시트 */}
            <div className="flex-1 min-h-0 bg-white border border-slate-300 rounded-md overflow-auto shadow-2xs">
              <table className="w-max min-w-full border-collapse text-xs">
                <thead className="sticky top-0 z-20 bg-[#e9eef5] text-slate-800 border-b border-slate-300 font-bold">
                  <tr className="divide-x divide-slate-300">
                    <th className="sticky left-0 z-30 bg-[#d9dfe8] py-1.5 px-1.5 w-10 text-center">
                      No
                    </th>
                    <th className="sticky left-10 z-30 bg-[#e9eef5] py-1.5 px-2 w-36 text-left">
                      분류 (프로세스)
                    </th>
                    <th className="sticky left-[184px] z-30 bg-[#e9eef5] py-1.5 px-2 w-36 text-left">
                      화면ID
                    </th>
                    <th className="sticky left-[328px] z-30 bg-[#e9eef5] py-1.5 px-2.5 w-60 text-left shadow-[2px_0_4px_-2px_rgba(0,0,0,0.12)]">
                      화면명
                    </th>

                    {visibleMatrixGroups.map((g) => {
                      const currSet = matrixPerms[g.id] || new Set<string>();
                      const allVisibleChecked =
                        filteredMatrixPrograms.length > 0 &&
                        filteredMatrixPrograms.every((p) => currSet.has(p.id));
                      return (
                        <th
                          key={g.id}
                          className="py-1 px-2 min-w-[96px] max-w-[120px] text-center align-middle bg-[#e9eef5]"
                          title={`${g.name} (${g.code})`}
                        >
                          <div className="flex flex-col items-center gap-0.5">
                            <span className="truncate max-w-[108px] text-[11px] font-bold text-slate-900">
                              {g.name}
                            </span>
                            <label className="inline-flex items-center gap-1 text-[10px] font-normal text-slate-500 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={allVisibleChecked}
                                onChange={() => toggleMatrixColumnAll(g.id)}
                                className="size-3 accent-indigo-600 cursor-pointer"
                                title={`'${g.name}' 열 전체선택/해제`}
                              />
                              <span className="font-mono">{currSet.size}</span>
                            </label>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-200">
                  {filteredMatrixPrograms.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4 + visibleMatrixGroups.length}
                        className="py-16 text-center text-slate-400"
                      >
                        조회 조건에 해당하는 프로그램 화면이 없습니다.
                      </td>
                    </tr>
                  ) : (
                    filteredMatrixPrograms.map((prog, idx) => {
                      return (
                        <tr
                          key={prog.id}
                          className="group divide-x divide-slate-200 hover:bg-slate-50/90"
                        >
                          <td className="sticky left-0 z-10 bg-slate-100 group-hover:bg-slate-200/70 py-1 px-1.5 w-10 text-center font-mono text-[11px] text-slate-600">
                            {idx + 1}
                          </td>
                          <td
                            className="sticky left-10 z-10 bg-white group-hover:bg-slate-50 py-1 px-2 w-36 truncate text-[11px] text-slate-500"
                            title={`${prog.functionName} > ${prog.processBreadcrumb}`}
                          >
                            {prog.processBreadcrumb}
                          </td>
                          <td
                            className="sticky left-[184px] z-10 bg-[#eaf4fc]/55 group-hover:bg-[#dcecf9] py-1 px-2 w-36 truncate font-mono text-[11px] font-semibold text-slate-800"
                            title={prog.code}
                          >
                            {prog.code}
                          </td>
                          <td className="sticky left-[328px] z-10 bg-white group-hover:bg-slate-50 py-1 px-2.5 w-60 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className="truncate font-semibold text-slate-900"
                                title={prog.name}
                              >
                                {prog.name}
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleMatrixRowAll(prog.id)}
                                className="opacity-0 group-hover:opacity-100 px-1 py-0.5 rounded bg-slate-100 hover:bg-indigo-100 text-[10px] text-indigo-700 font-bold shrink-0 cursor-pointer transition-opacity"
                                title="이 화면을 표시된 모든 그룹에 전체선택/해제"
                              >
                                전체
                              </button>
                            </div>
                          </td>

                          {visibleMatrixGroups.map((g) => {
                            const origHas = originalGroupMap
                              .get(g.id)
                              ?.menus.some((m) => m.id === prog.id);
                            const currHas = Boolean(
                              matrixPerms[g.id]?.has(prog.id)
                            );
                            const isDirtyCell = Boolean(origHas) !== currHas;

                            return (
                              <td
                                key={g.id}
                                onClick={() => toggleMatrixCell(g.id, prog.id)}
                                className={`py-1 px-2 text-center cursor-pointer transition-colors ${
                                  isDirtyCell
                                    ? "bg-amber-100/80"
                                    : currHas
                                      ? "bg-blue-50/35 hover:bg-blue-50"
                                      : "hover:bg-slate-100/70"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={currHas}
                                  onChange={() => {}}
                                  className="size-3.5 accent-[#1d4ed8] pointer-events-none"
                                />
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* 사원 일괄 검색·배정 모달 (부서 / 재직구분 / 다중 체크)                  */}
      {/* ====================================================================== */}
      {isUserPickerOpen && selectedGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-lg shadow-2xl border border-slate-300 w-full max-w-2xl max-h-[84dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 bg-[#2b3a55] text-white flex items-center justify-between">
              <div className="font-bold text-sm flex items-center gap-2">
                <UserPlus className="size-4 text-sky-300" />
                <span>
                  [{selectedGroup.name}] 그룹 소속 사원 일괄 추가
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsUserPickerOpen(false)}
                className="text-white/70 hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2 text-xs">
              <select
                value={pickerDept}
                onChange={(e) => setPickerDept(e.target.value)}
                className="h-7 px-2 rounded border border-slate-300 bg-white font-medium"
              >
                <option value="ALL">부서: 전체</option>
                {deptOptions.map((d) => (
                  <option key={d} value={d}>
                    부서: {d}
                  </option>
                ))}
              </select>

              <select
                value={pickerStatus}
                onChange={(e) =>
                  setPickerStatus(e.target.value as "ACTIVE" | "ALL" | "RETIRED")
                }
                className="h-7 px-2 rounded border border-slate-300 bg-white font-medium"
              >
                <option value="ACTIVE">재직자만</option>
                <option value="ALL">재직 + 퇴사 전체</option>
                <option value="RETIRED">퇴사자만</option>
              </select>

              <div className="relative flex-1 min-w-[200px]">
                <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerKeyword}
                  onChange={(e) => setPickerKeyword(e.target.value)}
                  placeholder="사번(UserId), 성명, 부서, 비고 검색..."
                  autoFocus
                  className="w-full h-7 pl-8 pr-2 rounded border border-slate-300 bg-white focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 bg-[#e9eef5] border-b border-slate-300 font-bold text-slate-800">
                  <tr className="divide-x divide-slate-300">
                    <th className="py-1.5 px-2 w-9 text-center">
                      <input
                        type="checkbox"
                        checked={
                          pickerFilteredUsers.length > 0 &&
                          pickerFilteredUsers.every((u) =>
                            pickerCheckedIds.has(u.userId)
                          )
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setPickerCheckedIds(
                              new Set(pickerFilteredUsers.map((u) => u.userId))
                            );
                          } else {
                            setPickerCheckedIds(new Set());
                          }
                        }}
                        className="size-3.5 accent-indigo-600 cursor-pointer"
                      />
                    </th>
                    <th className="py-1.5 px-2.5 text-left w-28">부서</th>
                    <th className="py-1.5 px-2.5 text-left w-28">사용자ID</th>
                    <th className="py-1.5 px-2.5 text-left w-28">성명</th>
                    <th className="py-1.5 px-2.5 text-left">비고</th>
                    <th className="py-1.5 px-2 text-center w-24">퇴사일자</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {pickerFilteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        추가 가능한 ERP 사용자가 없습니다.
                      </td>
                    </tr>
                  ) : (
                    pickerFilteredUsers.map((u) => {
                      const checked = pickerCheckedIds.has(u.userId);
                      return (
                        <tr
                          key={u.userId}
                          onClick={() => {
                            setPickerCheckedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(u.userId)) next.delete(u.userId);
                              else next.add(u.userId);
                              return next;
                            });
                          }}
                          className={`divide-x divide-slate-100 cursor-pointer ${
                            checked ? "bg-indigo-50 font-semibold" : "hover:bg-slate-50"
                          }`}
                        >
                          <td className="py-1.5 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {}}
                              className="size-3.5 accent-indigo-600 pointer-events-none"
                            />
                          </td>
                          <td className="py-1.5 px-2.5 text-slate-700">
                            {u.deptName || "-"}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono text-indigo-700 font-semibold">
                            {u.userId}
                          </td>
                          <td className="py-1.5 px-2.5 font-bold text-slate-900">
                            {u.userName}
                          </td>
                          <td className="py-1.5 px-2.5 text-slate-500">
                            {u.remark || ""}
                          </td>
                          <td className="py-1.5 px-2 text-center font-mono text-[11px] text-slate-500">
                            {u.retireDate || ""}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-600">
                검색 결과 <strong>{pickerFilteredUsers.length}</strong>명 중{" "}
                <strong className="text-indigo-700">{pickerCheckedIds.size}</strong>명 선택됨
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsUserPickerOpen(false)}
                  className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={pickerCheckedIds.size === 0}
                  onClick={() => {
                    const count = pickerCheckedIds.size;
                    handleAddUsersToSelectedGroup(Array.from(pickerCheckedIds));
                    setIsUserPickerOpen(false);
                    showToast(
                      `${count}명의 사원이 시트에 추가되었습니다. 상단 [저장] 버튼을 눌러 확정하세요.`
                    );
                  }}
                  className="px-4 py-1.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-40"
                >
                  선택 인원 ({pickerCheckedIds.size}명) 시트에 반영
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
