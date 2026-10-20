"use client";

import { useEffect, useState, useTransition, useMemo, useCallback } from "react";
import {
  Search,
  Save,
  Plus,
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  ArrowRight,
  ArrowLeft,
  FileText,
  Layers,
  FilePlus,
  Scissors
} from "lucide-react";
import {
  getBiMenuFunctions,
  saveBiMenuFunctions,
  deleteBiMenuFunction,
  getBiMenuProcesses,
  saveBiMenuProcesses,
  deleteBiMenuProcess,
  getBiMenuProgramTree,
  searchBiPrograms,
  getBiProgramCatalogMasterTree,
  assignBiProgramToProcess,
  detachBiProgramFromProcess,
  type BiMenuFunctionItem,
  type BiMenuProcessItem,
  type BiProgramItem,
  type BiAssignedProgramItem,
  type BiProgramCatalogCategory,
} from "@/app/actions/admin-bi-menus";
import { showConfirm } from "@/components/ui/confirm-modal";

const APP_TYPE_OPTIONS = [
  { value: "Web", label: "Web (웹 BI)" },
  { value: "Mobile", label: "Mobile (모바일)" },
  { value: "Common", label: "Common (공통)" },
];

export function ErpMenuManagementScreen({
  initialTab = "FUNCTION",
  onSwitchToWebMenu,
}: {
  initialTab?: "FUNCTION" | "PROCESS" | "PROGRAM";
  onSwitchToWebMenu?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"FUNCTION" | "PROCESS" | "PROGRAM">(initialTab);

  return (
    <div className="space-y-4">
      {/* K-System ERP 스타일 상단 탭 바 */}
      <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--surface-soft)]/60 px-2 pt-2 rounded-t-xl">
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            onClick={() => setActiveTab("FUNCTION")}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-t-lg transition-all border-t-2 ${
              activeTab === "FUNCTION"
                ? "bg-[var(--surface)] text-[var(--foreground)] border-t-[var(--brand)] shadow-sm font-extrabold"
                : "text-[var(--muted)] hover:text-[var(--foreground)] border-t-transparent hover:bg-[var(--surface)]/50 cursor-pointer"
            }`}
          >
            <span>메뉴기능등록</span>
          </button>

          <button
            onClick={() => setActiveTab("PROCESS")}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-t-lg transition-all border-t-2 ${
              activeTab === "PROCESS"
                ? "bg-[var(--surface)] text-[var(--foreground)] border-t-[var(--brand)] shadow-sm font-extrabold"
                : "text-[var(--muted)] hover:text-[var(--foreground)] border-t-transparent hover:bg-[var(--surface)]/50 cursor-pointer"
            }`}
          >
            <span>메뉴프로세스등록</span>
          </button>

          <button
            onClick={() => setActiveTab("PROGRAM")}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-t-lg transition-all border-t-2 ${
              activeTab === "PROGRAM"
                ? "bg-[var(--surface)] text-[var(--foreground)] border-t-[var(--brand)] shadow-sm font-extrabold"
                : "text-[var(--muted)] hover:text-[var(--foreground)] border-t-transparent hover:bg-[var(--surface)]/50 cursor-pointer"
            }`}
          >
            <span>메뉴등록</span>
          </button>
        </div>

        {onSwitchToWebMenu && (
          <button
            onClick={onSwitchToWebMenu}
            className="text-xs text-[var(--brand)] hover:underline font-semibold pb-1.5 px-3 cursor-pointer"
          >
            🌐 웹 BI 레거시 트리 보기
          </button>
        )}
      </div>

      {/* 탭 본문 영역 */}
      <div>
        {activeTab === "FUNCTION" && <MenuFunctionRegistryTab />}
        {activeTab === "PROCESS" && <MenuProcessRegistryTab />}
        {activeTab === "PROGRAM" && <MenuProgramAssignmentTab />}
      </div>
    </div>
  );
}

/* =========================================================================
   1. 메뉴기능등록 탭 (DuksanBI Menu Function Registry)
========================================================================= */
export function MenuFunctionRegistryTab() {
  const [items, setItems] = useState<BiMenuFunctionItem[]>([]);
  const [filterName, setFilterName] = useState("");
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();

  const loadData = useCallback(() => {
    startTransition(async () => {
      try {
        const data = await getBiMenuFunctions(filterName);
        setItems(data);
      } catch (e) {
        console.error("Failed to load BI menu functions:", e);
      }
    });
  }, [filterName]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCellChange = (
    index: number,
    field: keyof BiMenuFunctionItem,
    value: string | number | boolean
  ) => {
    setItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleAddRow = () => {
    const nextSort = items.length > 0 ? Math.max(...items.map((i) => i.sortOrder || 0)) + 1 : 1001;
    const newRow: BiMenuFunctionItem = {
      functionId: "",
      functionCode: `FN_${Date.now().toString(36).toUpperCase()}`,
      functionName: "",
      sortOrder: nextSort,
      wordName: "",
      isVisible: true,
      appType: "Web",
      remark: "",
      isNew: true,
    };
    setItems((prev) => [...prev, newRow]);
    setSelectedIdx(items.length);
  };

  const handleSave = async () => {
    const res = await saveBiMenuFunctions(items);
    if (res.success) {
      alert("성공적으로 저장되었습니다.");
      loadData();
    } else {
      alert(res.error || "저장 실패");
    }
  };

  const handleDelete = async () => {
    if (selectedIdx === null || !items[selectedIdx]) {
      alert("삭제할 행을 먼저 선택해 주세요.");
      return;
    }
    const target = items[selectedIdx];
    if (target.isNew) {
      setItems((prev) => prev.filter((_, idx) => idx !== selectedIdx));
      setSelectedIdx(null);
      return;
    }

    const ok = await showConfirm({
      title: "메뉴기능 삭제 확인",
      message: `'${target.functionName}' 메뉴기능을 삭제하시겠습니까?\n하위 프로세스 및 메뉴 배치가 함께 정리됩니다.`,
      confirmText: "삭제",
      variant: "danger",
    });
    if (!ok) return;

    const res = await deleteBiMenuFunction(target.functionId);
    if (res.success) {
      loadData();
      setSelectedIdx(null);
    } else {
      alert(res.error || "삭제 실패");
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm">
      {/* 상단 액션 툴바 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
          >
            <Search className="size-3.5 text-blue-600" />
            <span>조회</span>
          </button>

          <button
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] text-emerald-600 transition-colors cursor-pointer"
          >
            <Save className="size-3.5" />
            <span>저장</span>
          </button>

          <button
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] text-rose-600 transition-colors cursor-pointer"
          >
            <Scissors className="size-3.5" />
            <span>시트삭제</span>
          </button>

          <button
            onClick={handleAddRow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-dashed border-[var(--line)] bg-[var(--surface-soft)] hover:border-[var(--brand)] text-[var(--foreground)] transition-colors cursor-pointer"
          >
            <Plus className="size-3.5 text-[var(--brand)]" />
            <span>행추가</span>
          </button>
        </div>

        {/* 조회 조건 */}
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-[var(--muted)]">조회조건</span>
          <div className="flex items-center gap-1">
            <span className="text-[var(--foreground)]">메뉴기능:</span>
            <input
              type="text"
              value={filterName}
              onChange={(e) => setFilterName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadData()}
              placeholder="메뉴기능명 입력..."
              className="h-7 w-44 px-2 rounded border border-[var(--line)] bg-[var(--surface-soft)] text-xs focus:outline-none focus:border-[var(--brand)]"
            />
          </div>
        </div>
      </div>

      {/* 데이터 그리드 (K-System 스프레드시트 스타일) */}
      <div className="overflow-x-auto rounded-lg border border-[var(--line)] max-h-[620px]">
        <table className="w-full text-left text-xs border-collapse font-sans">
          <thead>
            <tr className="bg-[var(--surface-soft)] text-[var(--muted)] border-b border-[var(--line)] sticky top-0 z-10 select-none text-[11px]">
              <th className="w-12 px-2 py-2 text-center border-r border-[var(--line)]">번호</th>
              <th className="px-3 py-2 border-r border-[var(--line)] font-bold text-red-600">메뉴기능</th>
              <th className="w-20 px-2 py-2 text-center border-r border-[var(--line)] font-bold">순번</th>
              <th className="px-3 py-2 border-r border-[var(--line)]">사전명</th>
              <th className="w-16 px-2 py-2 text-center border-r border-[var(--line)] font-bold">Visible</th>
              <th className="px-3 py-2 border-r border-[var(--line)]">비고</th>
              <th className="w-28 px-2 py-2 border-r border-[var(--line)]">AppType</th>
              <th className="w-24 px-2 py-2 border-r border-[var(--line)]">작업자</th>
              <th className="w-36 px-2 py-2 text-center">작업일시</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)] bg-[var(--surface)]">
            {items.map((row, idx) => {
              const isSelected = selectedIdx === idx;
              return (
                <tr
                  key={row.functionId || `new-${idx}`}
                  onClick={() => setSelectedIdx(idx)}
                  className={`cursor-pointer transition-colors ${
                    isSelected ? "bg-blue-50/60 dark:bg-blue-950/20" : "hover:bg-[var(--surface-soft)]/50"
                  }`}
                >
                  {/* 행 번호 */}
                  <td className="px-2 py-1.5 text-center font-mono text-[11px] text-[var(--muted)] border-r border-[var(--line)] bg-[var(--surface-soft)]/30">
                    {idx + 1}
                  </td>

                  {/* 메뉴기능 (인라인 편집) */}
                  <td className="px-2 py-1 border-r border-[var(--line)]">
                    <input
                      type="text"
                      value={row.functionName}
                      onChange={(e) => handleCellChange(idx, "functionName", e.target.value)}
                      className={`w-full h-7 px-1.5 rounded text-xs font-semibold bg-transparent focus:bg-[var(--surface)] focus:outline-none ${
                        isSelected ? "ring-1 ring-blue-500 rounded" : ""
                      }`}
                    />
                  </td>

                  {/* 순번 */}
                  <td className="px-2 py-1 border-r border-[var(--line)] text-center">
                    <input
                      type="number"
                      value={row.sortOrder}
                      onChange={(e) => handleCellChange(idx, "sortOrder", Number(e.target.value))}
                      className="w-full h-7 px-1 text-center font-mono text-xs bg-transparent focus:bg-[var(--surface)] focus:outline-none"
                    />
                  </td>

                  {/* 사전명 */}
                  <td className="px-3 py-1.5 border-r border-[var(--line)] text-[var(--muted)] text-xs">
                    {row.wordName || row.functionName}
                  </td>

                  {/* Visible */}
                  <td className="px-2 py-1.5 text-center border-r border-[var(--line)]">
                    <input
                      type="checkbox"
                      checked={row.isVisible}
                      onChange={(e) => handleCellChange(idx, "isVisible", e.target.checked)}
                      className="size-4 accent-blue-600 cursor-pointer"
                    />
                  </td>

                  {/* 비고 */}
                  <td className="px-2 py-1 border-r border-[var(--line)]">
                    <input
                      type="text"
                      value={row.remark || ""}
                      onChange={(e) => handleCellChange(idx, "remark", e.target.value)}
                      className="w-full h-7 px-1.5 text-xs bg-transparent focus:bg-[var(--surface)] focus:outline-none"
                    />
                  </td>

                  {/* AppType 드롭다운 */}
                  <td className="px-2 py-1 border-r border-[var(--line)]">
                    <select
                      value={row.appType}
                      onChange={(e) => handleCellChange(idx, "appType", e.target.value)}
                      className="w-full h-7 px-1 text-xs rounded bg-transparent focus:bg-[var(--surface)] focus:outline-none border-0"
                    >
                      {APP_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </td>

                  {/* 작업자 */}
                  <td className="px-3 py-1.5 border-r border-[var(--line)] text-[var(--muted)] text-xs">
                    {row.lastUserId || "-"}
                  </td>

                  {/* 작업일시 */}
                  <td className="px-3 py-1.5 text-center text-[var(--muted)] font-mono text-[11px]">
                    {row.updatedAt || "-"}
                  </td>
                </tr>
              );
            })}

            {/* 신규 등록용 placeholder 행들 (스크린샷의 'A' 행 헤더) */}
            {[1, 2, 3].map((n) => (
              <tr
                key={`empty-${n}`}
                onClick={handleAddRow}
                className="hover:bg-blue-50/30 dark:hover:bg-blue-950/10 cursor-pointer text-[var(--muted)]"
              >
                <td className="px-2 py-1.5 text-center font-bold text-[11px] border-r border-[var(--line)] bg-[var(--surface-soft)]/20">
                  A
                </td>
                <td className="px-3 py-1.5 border-r border-[var(--line)] text-[11px] italic">클릭하여 새 메뉴기능 추가...</td>
                <td className="border-r border-[var(--line)]" />
                <td className="border-r border-[var(--line)]" />
                <td className="border-r border-[var(--line)] text-center">
                  <span className="inline-block size-3.5 rounded border border-[var(--line)]" />
                </td>
                <td className="border-r border-[var(--line)]" />
                <td className="border-r border-[var(--line)]" />
                <td className="border-r border-[var(--line)]" />
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* =========================================================================
   2. 메뉴프로세스등록 탭 (DuksanBI Menu Process Registry)
========================================================================= */

interface ProcessTreeNodeProps {
  node: BiMenuProcessItem;
  allProcesses: BiMenuProcessItem[];
  selectedNode: BiMenuProcessItem | null;
  expandedNodes: Record<string, boolean>;
  onToggleExpand: (processId: string) => void;
  onSelectNode: (node: BiMenuProcessItem) => void;
  depth?: number;
}

function ProcessTreeNode({
  node,
  allProcesses,
  selectedNode,
  expandedNodes,
  onToggleExpand,
  onSelectNode,
  depth = 0,
}: ProcessTreeNodeProps) {
  const children = allProcesses.filter((p) => p.parentProcessId === node.processId);
  const hasChildren = children.length > 0;
  const isExpanded = !!expandedNodes[node.processId];
  const isSelected = selectedNode?.processId === node.processId;

  return (
    <div className="select-none">
      <div
        onClick={() => onSelectNode(node)}
        style={{ paddingLeft: `${4 + depth * 12}px` }}
        className={`flex items-center gap-1.5 py-1 px-1.5 rounded-xs text-xs cursor-pointer transition-colors ${
          isSelected
            ? "bg-emerald-100/90 dark:bg-emerald-950/60 text-emerald-950 dark:text-emerald-200 font-bold border border-emerald-300 dark:border-emerald-700 shadow-2xs"
            : "hover:bg-[var(--surface-soft)] text-slate-700 dark:text-slate-200"
        }`}
      >
        {/* 펼침/접힘 토글 버튼 */}
        {hasChildren ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand(node.processId);
            }}
            className="size-3.5 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            {isExpanded ? (
              <ChevronDown className="size-3" />
            ) : (
              <ChevronRight className="size-3" />
            )}
          </button>
        ) : (
          <span className="w-3.5" />
        )}

        {/* 아이콘: 자식 있으면 폴더, 없으면 문서 */}
        {hasChildren ? (
          <Folder className="size-3.5 text-emerald-600 fill-emerald-500/20" />
        ) : (
          <FileText className="size-3.5 text-emerald-700 dark:text-emerald-400" />
        )}

        <span className="truncate">{node.processName}</span>
      </div>

      {/* 자식 노드 재귀 렌더링 */}
      {hasChildren && isExpanded && (
        <div className="ml-2 border-l border-slate-200 dark:border-slate-800">
          {children.map((child) => (
            <ProcessTreeNode
              key={child.processId}
              node={child}
              allProcesses={allProcesses}
              selectedNode={selectedNode}
              expandedNodes={expandedNodes}
              onToggleExpand={onToggleExpand}
              onSelectNode={onSelectNode}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function MenuProcessRegistryTab() {
  const [functions, setFunctions] = useState<BiMenuFunctionItem[]>([]);
  const [selectedFunc, setSelectedFunc] = useState<BiMenuFunctionItem | null>(null);

  // 프로세스 데이터
  const [allProcesses, setAllProcesses] = useState<BiMenuProcessItem[]>([]);
  const [selectedProcessNode, setSelectedProcessNode] = useState<BiMenuProcessItem | null>(null);
  const [subGridItems, setSubGridItems] = useState<BiMenuProcessItem[]>([]);
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({
    PROC_SALE_BASE: true,
    PROC_SALE_DOMESTIC: true,
  });
  const [, startTransition] = useTransition();

  // 1. 메뉴기능 목록 로드
  useEffect(() => {
    startTransition(async () => {
      const funcs = await getBiMenuFunctions();
      setFunctions(funcs);
      if (funcs.length > 0) {
        const initial = funcs.find((f) => f.functionId === "FN_SALE") || funcs[0];
        setSelectedFunc(initial);
      }
    });
  }, []);

  // 2. 선택된 메뉴기능의 프로세스 로드
  const loadProcesses = useCallback((funcId: string) => {
    startTransition(async () => {
      const res = await getBiMenuProcesses(funcId);
      setAllProcesses(res.allProcesses);

      // K-System 레퍼런스처럼 기본정보와 국내영업 노드 자동 확장
      setExpandedNodes((prev) => ({
        ...prev,
        PROC_SALE_BASE: true,
        PROC_SALE_DOMESTIC: true,
      }));

      // 레퍼런스 화면처럼 '품목' (PROC_SALE_ITEM) 기본 선택
      const initialNode =
        res.allProcesses.find((p) => p.processId === "PROC_SALE_ITEM") ||
        res.rootProcesses[0] ||
        null;

      if (initialNode) {
        setSelectedProcessNode(initialNode);
        const children = res.allProcesses.filter((p) => p.parentProcessId === initialNode.processId);
        setSubGridItems(children);
      } else {
        setSelectedProcessNode(null);
        setSubGridItems([]);
      }
    });
  }, []);

  useEffect(() => {
    if (selectedFunc) {
      loadProcesses(selectedFunc.functionId);
    }
  }, [selectedFunc, loadProcesses]);

  // 트리 노드 확장 토글
  const handleToggleExpand = (processId: string) => {
    setExpandedNodes((prev) => ({
      ...prev,
      [processId]: !prev[processId],
    }));
  };

  // 프로세스 노드 선택 시
  const handleSelectProcessNode = (node: BiMenuProcessItem) => {
    setSelectedProcessNode(node);
    const children = allProcesses.filter((p) => p.parentProcessId === node.processId);
    setSubGridItems(children);
  };

  // 하위 프로세스 행 추가
  const handleAddSubProcessRow = () => {
    if (!selectedFunc || !selectedProcessNode) {
      alert("상위 프로세스 노드를 먼저 선택해 주세요.");
      return;
    }
    const nextSort = subGridItems.length > 0 ? Math.max(...subGridItems.map((s) => s.processSort || 0)) + 1 : 1;
    const newRow: BiMenuProcessItem = {
      processId: "",
      functionId: selectedFunc.functionId,
      parentProcessId: selectedProcessNode.processId,
      processName: "",
      processSort: nextSort,
      wordName: "",
      remark: "",
      isNew: true,
    };
    setSubGridItems((prev) => [...prev, newRow]);
  };

  // 새 루트 프로세스 노드 추가
  const handleAddRootProcessNode = () => {
    if (!selectedFunc) return;
    const name = prompt("새 프로세스 노드명을 입력하세요:");
    if (!name || !name.trim()) return;

    const nextSort = allProcesses.length > 0 ? Math.max(...allProcesses.map((p) => p.processSort || 0)) + 1 : 1;
    const newProc: BiMenuProcessItem = {
      processId: "",
      functionId: selectedFunc.functionId,
      parentProcessId: null,
      processName: name.trim(),
      processSort: nextSort,
      wordName: name.trim(),
      remark: "",
      isNew: true,
    };

    startTransition(async () => {
      await saveBiMenuProcesses(selectedFunc.functionId, [newProc]);
      loadProcesses(selectedFunc.functionId);
    });
  };

  // 프로세스 노드 삭제
  const handleDeleteSelectedProcessNode = async () => {
    if (!selectedFunc || !selectedProcessNode) return;
    const ok = await showConfirm({
      title: "프로세스 삭제 확인",
      message: `'${selectedProcessNode.processName}' 프로세스 및 모든 하위 프로세스를 삭제하시겠습니까?`,
      confirmText: "삭제",
      variant: "danger",
    });
    if (!ok) return;

    const res = await deleteBiMenuProcess(selectedProcessNode.processId);
    if (res.success) {
      loadProcesses(selectedFunc.functionId);
    } else {
      alert(res.error || "삭제 실패");
    }
  };

  // 하위 그리드 저장
  const handleSaveSubGrid = async () => {
    if (!selectedFunc) return;
    const res = await saveBiMenuProcesses(selectedFunc.functionId, subGridItems);
    if (res.success) {
      alert("프로세스가 저장되었습니다.");
      loadProcesses(selectedFunc.functionId);
    } else {
      alert(res.error || "저장 실패");
    }
  };

  const handleSubCellChange = (
    index: number,
    field: keyof BiMenuProcessItem,
    value: string | number
  ) => {
    setSubGridItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const rootProcesses = useMemo(() => {
    return allProcesses.filter((p) => !p.parentProcessId);
  }, [allProcesses]);

  return (
    <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 shadow-xs">
      {/* K-System 상단 액션 툴바 */}
      <div className="flex items-center gap-1.5 border-b border-[var(--line)] pb-2 text-xs">
        <button
          onClick={handleAddSubProcessRow}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-[2px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition-colors cursor-pointer shadow-2xs"
        >
          <FilePlus className="size-3.5 text-slate-600 dark:text-slate-300" />
          <span>신규</span>
        </button>

        <button
          onClick={handleSaveSubGrid}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-[2px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-emerald-700 dark:text-emerald-400 transition-colors cursor-pointer shadow-2xs"
        >
          <Save className="size-3.5 text-emerald-600" />
          <span>저장</span>
        </button>

        <button
          onClick={handleDeleteSelectedProcessNode}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-[2px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-rose-600 transition-colors cursor-pointer shadow-2xs"
        >
          <Scissors className="size-3.5 text-rose-600" />
          <span>시트삭제</span>
        </button>
      </div>

      {/* 3분할 레이아웃 (좌: 메뉴기능 그리드 | 분할선 | 중: 프로세스 다단계 트리 | 우: 프로세스 상세 그리드) */}
      <div className="flex flex-col lg:flex-row gap-2 min-h-[620px] items-stretch">
        {/* 좌측 (1): 메뉴기능 스프레드시트 그리드 */}
        <div className="w-full lg:w-[250px] shrink-0 rounded-[1px] border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 flex flex-col overflow-hidden">
          <div className="overflow-y-auto flex-1 max-h-[620px]">
            <table className="w-full text-left text-xs border-collapse font-sans table-fixed">
              <thead>
                <tr className="bg-[#F5F6F8] dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-300 dark:border-slate-700 text-[11px] sticky top-0 z-10 h-6">
                  <th className="w-7 px-1 py-0.5 text-center border-r border-slate-300 dark:border-slate-700 bg-slate-200/70 dark:bg-slate-800 font-mono"></th>
                  <th className="px-2 py-0.5 border-r border-slate-300 dark:border-slate-700 font-normal">메뉴기능</th>
                  <th className="w-14 px-1 py-0.5 text-center border-r border-slate-300 dark:border-slate-700 font-normal">Visible</th>
                  <th className="w-16 px-1.5 py-0.5 text-center font-normal">비고</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {functions.map((fn, idx) => {
                  const isSelected = selectedFunc?.functionId === fn.functionId;
                  return (
                    <tr
                      key={fn.functionId}
                      onClick={() => setSelectedFunc(fn)}
                      className={`cursor-pointer transition-colors h-6 ${
                        isSelected
                          ? "bg-blue-50/70 dark:bg-blue-950/40 relative"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      }`}
                    >
                      <td className="px-1 py-0.5 text-center font-mono text-[11px] text-slate-500 border-r border-slate-200 dark:border-slate-800 bg-[#F9FAFB] dark:bg-slate-800/40">
                        {idx + 1}
                      </td>
                      {/* 메뉴기능명: K-System 파란색 포커스 테두리 효과 */}
                      <td
                        className={`px-2 py-0.5 border-r border-slate-200 dark:border-slate-800 truncate text-xs ${
                          isSelected
                            ? "outline-2 outline-blue-500 -outline-offset-2 bg-blue-100/50 dark:bg-blue-900/40 text-blue-950 dark:text-blue-100 font-medium"
                            : "text-slate-800 dark:text-slate-200"
                        }`}
                      >
                        {fn.functionName}
                      </td>
                      <td className="px-1 py-0.5 text-center border-r border-slate-200 dark:border-slate-800">
                        <input
                          type="checkbox"
                          readOnly
                          checked={fn.isVisible}
                          className="size-3.5 accent-blue-600 pointer-events-none align-middle"
                        />
                      </td>
                      <td className="px-1.5 py-0.5 text-slate-500 text-[11px] truncate">
                        {fn.remark || ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* 스플리터 바 */}
        <div className="hidden lg:flex w-1.5 shrink-0 items-center justify-center text-slate-300 dark:text-slate-600 select-none py-10">
          <span className="text-[10px] tracking-tighter">⋮</span>
        </div>

        {/* 중앙 (2): 프로세스 계층 트리 */}
        <div className="w-full lg:w-[280px] shrink-0 flex flex-col">
          {/* 상단: 메뉴기능 라벨 + 인풋 박스 (레퍼런스 Image 2 스타일) */}
          <div className="flex items-center gap-2 mb-1.5 text-xs">
            <span className="text-slate-700 dark:text-slate-300 shrink-0 font-normal">메뉴기능</span>
            <div className="px-2 py-0.5 border border-slate-300 dark:border-slate-600 bg-[#F0F0F0] dark:bg-slate-800 rounded-[1px] text-xs font-medium text-slate-800 dark:text-slate-100 w-[140px] truncate">
              {selectedFunc?.functionName || ""}
            </div>
          </div>

          {/* 트리 테두리 박스 */}
          <div className="rounded-[1px] border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 overflow-y-auto flex-1 max-h-[590px] space-y-1">
            {/* 최상위 루트 노드: 영업관리 [+] [-] */}
            <div className="flex items-center justify-between py-1 px-1.5 rounded-[1px] bg-emerald-50/80 dark:bg-emerald-950/30 text-xs font-bold text-emerald-800 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/40">
              <div className="flex items-center gap-1.5 truncate">
                <FolderOpen className="size-4 text-emerald-600 shrink-0" />
                <span className="truncate">{selectedFunc?.functionName || "영업관리"}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0 ml-1">
                <button
                  onClick={handleAddRootProcessNode}
                  className="size-4 rounded-[1px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 flex items-center justify-center text-[10px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer shadow-2xs"
                  title="새 프로세스 추가"
                >
                  +
                </button>
                <button
                  onClick={handleDeleteSelectedProcessNode}
                  className="size-4 rounded-[1px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 flex items-center justify-center text-[10px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer shadow-2xs"
                  title="선택된 프로세스 삭제"
                >
                  -
                </button>
              </div>
            </div>

            {/* 재귀 계층 트리 */}
            <div className="pl-1 pt-1 space-y-0.5">
              {rootProcesses.map((node) => (
                <ProcessTreeNode
                  key={node.processId}
                  node={node}
                  allProcesses={allProcesses}
                  selectedNode={selectedProcessNode}
                  expandedNodes={expandedNodes}
                  onToggleExpand={handleToggleExpand}
                  onSelectNode={handleSelectProcessNode}
                  depth={0}
                />
              ))}
            </div>
          </div>
        </div>

        {/* 우측 (3): 선택된 프로세스의 상세/하위 스프레드시트 그리드 */}
        <div className="flex-1 flex flex-col">
          {/* 상단: 프로세스명 라벨 + 인풋 박스 (레퍼런스 Image 2 스타일) */}
          <div className="flex items-center justify-between mb-1.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-slate-700 dark:text-slate-300 shrink-0 font-normal">프로세스명</span>
              <div className="px-2 py-0.5 border border-slate-300 dark:border-slate-600 bg-[#F0F0F0] dark:bg-slate-800 rounded-[1px] text-xs font-medium text-slate-800 dark:text-slate-100 w-[140px] truncate">
                {selectedProcessNode?.processName || ""}
              </div>
            </div>
            {subGridItems.length > 0 && (
              <span className="text-[11px] text-slate-500 font-mono">{subGridItems.length}개 항목</span>
            )}
          </div>

          {/* 테이블 그리드 테두리 박스 */}
          <div className="rounded-[1px] border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-x-auto overflow-y-auto flex-1 max-h-[590px]">
            <table className="w-full text-left text-xs border-collapse font-sans table-fixed">
              <thead>
                <tr className="bg-[#F5F6F8] dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-300 dark:border-slate-700 text-[11px] sticky top-0 z-10 h-6">
                  <th className="w-7 px-1 py-0.5 text-center border-r border-slate-300 dark:border-slate-700 bg-slate-200/70 dark:bg-slate-800 font-mono"></th>
                  <th className="w-24 px-2 py-0.5 text-center border-r border-slate-300 dark:border-slate-700 font-normal">프로세스순번</th>
                  <th className="w-36 px-2 py-0.5 border-r border-slate-300 dark:border-slate-700 font-bold text-red-600">프로세스명</th>
                  <th className="w-32 px-2 py-0.5 border-r border-slate-300 dark:border-slate-700 font-normal bg-[#E8F4FD] dark:bg-sky-950/50 text-sky-950 dark:text-sky-200">사전</th>
                  <th className="w-36 px-2 py-0.5 border-r border-slate-300 dark:border-slate-700 font-normal">기본프로그램</th>
                  <th className="px-2 py-0.5 font-normal">비고</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
                {/* 실데이터 행 */}
                {subGridItems.map((item, idx) => (
                  <tr key={item.processId || `new-sub-${idx}`} className="hover:bg-blue-50/30 dark:hover:bg-blue-950/20 h-6">
                    <td className="px-1 py-0.5 text-center font-mono text-[11px] text-slate-500 border-r border-slate-200 dark:border-slate-800 bg-[#F9FAFB] dark:bg-slate-800/40">
                      {item.isNew ? "A" : idx + 1}
                    </td>
                    <td className="px-1 py-0.5 border-r border-slate-200 dark:border-slate-800 text-center">
                      <input
                        type="number"
                        value={item.processSort}
                        onChange={(e) => handleSubCellChange(idx, "processSort", Number(e.target.value))}
                        className="w-full text-center font-mono text-xs bg-transparent focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-0.5 border-r border-slate-200 dark:border-slate-800">
                      <input
                        type="text"
                        value={item.processName}
                        onChange={(e) => handleSubCellChange(idx, "processName", e.target.value)}
                        className="w-full text-xs font-semibold bg-transparent focus:bg-white dark:focus:bg-slate-800 focus:outline-none text-slate-900 dark:text-slate-100"
                      />
                    </td>
                    {/* 사전 열: 연하늘색(#F0F8FF) 배경 */}
                    <td className="px-2 py-0.5 border-r border-slate-200 dark:border-slate-800 bg-[#F2F9FD] dark:bg-sky-950/20 text-sky-950 dark:text-sky-300">
                      <input
                        type="text"
                        value={item.wordName || item.processName}
                        onChange={(e) => handleSubCellChange(idx, "wordName", e.target.value)}
                        className="w-full text-xs bg-transparent focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-0.5 border-r border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 truncate">
                      {item.defaultProgramName || item.defaultProgramId || "-"}
                    </td>
                    <td className="px-2 py-0.5">
                      <input
                        type="text"
                        value={item.remark || ""}
                        onChange={(e) => handleSubCellChange(idx, "remark", e.target.value)}
                        className="w-full text-xs bg-transparent focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
                      />
                    </td>
                  </tr>
                ))}

                {/* 엑셀/K-System 스타일 빈 행들 (최소 14줄 격자선 유지) */}
                {Array.from({ length: Math.max(8, 14 - subGridItems.length) }).map((_, n) => (
                  <tr
                    key={`empty-grid-${n}`}
                    onClick={handleAddSubProcessRow}
                    className="hover:bg-blue-50/20 dark:hover:bg-blue-950/10 cursor-pointer h-6"
                  >
                    <td className="px-1 py-0.5 text-center font-bold text-[11px] border-r border-slate-200 dark:border-slate-800 bg-[#F9FAFB] dark:bg-slate-800/30 text-slate-400">
                      A
                    </td>
                    <td className="border-r border-slate-200 dark:border-slate-800" />
                    <td className="border-r border-slate-200 dark:border-slate-800 px-2 text-[11px] text-slate-400/70 italic">
                      {n === 0 && subGridItems.length === 0 ? "클릭하여 하위 프로세스 추가..." : ""}
                    </td>
                    {/* 사전 열 연하늘색 배경 유지 */}
                    <td className="border-r border-slate-200 dark:border-slate-800 bg-[#F4F9FD] dark:bg-sky-950/15" />
                    <td className="border-r border-slate-200 dark:border-slate-800" />
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
   3. 메뉴등록 탭 (DuksanBI Menu Program Mapping & Shuttle)
========================================================================= */
export function MenuProgramAssignmentTab() {
  const [functions, setFunctions] = useState<BiMenuFunctionItem[]>([]);
  const [selectedFuncId, setSelectedFuncId] = useState<string>("FN_SALE");

  // 좌측 프로세스 및 할당된 프로그램 트리
  const [processes, setProcesses] = useState<BiMenuProcessItem[]>([]);
  const [assignedPrograms, setAssignedPrograms] = useState<BiAssignedProgramItem[]>([]);
  const [selectedTreeItem, setSelectedTreeItem] = useState<{
    type: "PROCESS" | "PROGRAM";
    processId: string;
    menuId?: string;
    programId?: string;
    name?: string;
  } | null>(null);

  // 중앙 추가조회조건 및 검색 결과
  const [searchQuery, setSearchQuery] = useState("");
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [searchResults, setSearchResults] = useState<BiProgramItem[]>([]);
  const [selectedSearchPgm, setSelectedSearchPgm] = useState<BiProgramItem | null>(null);

  // 우측 시스템 마스터 탐색기 트리
  const [masterCategories, setMasterCategories] = useState<BiProgramCatalogCategory[]>([]);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    sale: true,
    finance: true,
    system: true,
  });

  const [isPending, startTransition] = useTransition();

  // 초기 메뉴기능 및 마스터 카탈로그 로드
  useEffect(() => {
    startTransition(async () => {
      const funcs = await getBiMenuFunctions();
      setFunctions(funcs);
      if (funcs.length > 0 && !funcs.some((f) => f.functionId === "FN_SALE")) {
        setSelectedFuncId(funcs[0].functionId);
      }
      const cats = await getBiProgramCatalogMasterTree();
      setMasterCategories(cats);
    });
  }, []);

  // 선택된 메뉴기능의 좌측 프로세스-프로그램 트리 로드
  const loadMenuTree = useCallback((funcId: string) => {
    startTransition(async () => {
      const res = await getBiMenuProgramTree(funcId);
      setProcesses(res.processes);
      setAssignedPrograms(res.assignedPrograms);
    });
  }, []);

  useEffect(() => {
    if (selectedFuncId) {
      loadMenuTree(selectedFuncId);
    }
  }, [selectedFuncId, loadMenuTree]);

  // 프로그램 검색 실행
  const handleSearchPrograms = () => {
    startTransition(async () => {
      const res = await searchBiPrograms({
        codeOrName: searchQuery,
        unassignedOnly,
        functionId: selectedFuncId,
      });
      setSearchResults(res);
      if (res.length > 0) setSelectedSearchPgm(res[0]);
    });
  };

  // 셔틀 버튼 동작:
  // [ ← ] : 우측 또는 검색에서 선택된 프로그램을 좌측 선택된 프로세스 노드에 추가
  const handleAssignProgram = async () => {
    if (!selectedSearchPgm) {
      alert("배치할 프로그램을 먼저 선택해 주세요.");
      return;
    }
    if (!selectedTreeItem) {
      alert("좌측 트리에서 프로그램을 배치할 프로세스 폴더를 선택해 주세요.");
      return;
    }

    const targetProcessId = selectedTreeItem.processId;
    const res = await assignBiProgramToProcess({
      functionId: selectedFuncId,
      processId: targetProcessId,
      programId: selectedSearchPgm.programId,
    });
    if (res.success) {
      loadMenuTree(selectedFuncId);
    } else {
      alert(res.error || "배치 실패");
    }
  };

  // [ → ] : 좌측 트리에서 선택된 프로그램 할당 제외
  const handleDetachProgram = async () => {
    if (!selectedTreeItem || selectedTreeItem.type !== "PROGRAM" || !selectedTreeItem.menuId) {
      alert("제외할 배치 프로그램을 좌측 트리에서 선택해 주세요.");
      return;
    }

    const res = await detachBiProgramFromProcess(selectedTreeItem.menuId);
    if (res.success) {
      setSelectedTreeItem(null);
      loadMenuTree(selectedFuncId);
    } else {
      alert(res.error || "제외 실패");
    }
  };

  const rootProcesses = useMemo(() => {
    return processes.filter((p) => !p.parentProcessId);
  }, [processes]);

  return (
    <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm">
      {/* 상단 툴바 & 조회조건 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => loadMenuTree(selectedFuncId)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
          >
            <Search className="size-3.5 text-blue-600" />
            <span>조회</span>
          </button>

          <button
            onClick={() => alert("메뉴 구성이 성공적으로 동기화되었습니다.")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] text-emerald-600 transition-colors cursor-pointer"
          >
            <Save className="size-3.5" />
            <span>저장</span>
          </button>
        </div>

        {/* 메뉴기능 드롭다운 조회조건 */}
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-[var(--muted)]">조회조건</span>
          <div className="flex items-center gap-1">
            <span className="text-[var(--foreground)] font-bold">메뉴기능:</span>
            <select
              value={selectedFuncId}
              onChange={(e) => setSelectedFuncId(e.target.value)}
              className="h-7 px-2.5 rounded border border-[var(--line)] bg-[var(--surface-soft)] text-xs font-bold text-blue-600 focus:outline-none focus:border-[var(--brand)] cursor-pointer"
            >
              {functions.map((fn) => (
                <option key={fn.functionId} value={fn.functionId}>
                  {fn.functionName}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 3단 셔틀 레이아웃: 좌측 트리(4/12) + 중앙 셔틀/검색(4/12) + 우측 시스템 마스터(4/12) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[600px]">
        {/* 좌측 (4/12): 메뉴 프로세스 & 등록된 프로그램 트리 */}
        <div className="lg:col-span-4 rounded-lg border border-[var(--line)] flex flex-col overflow-hidden">
          <div className="bg-[var(--surface-soft)] px-3 py-2 border-b border-[var(--line)] text-xs font-bold text-[var(--foreground)] flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <FolderOpen className="size-4 text-amber-500" />
              <span>메뉴 계층 구조</span>
            </div>
            <span className="text-[11px] font-normal text-[var(--muted)]">프로세스 & 화면</span>
          </div>

          <div className="p-2 overflow-y-auto flex-1 max-h-[600px] text-xs space-y-1">
            {rootProcesses.map((root) => {
              const childProcs = processes.filter((p) => p.parentProcessId === root.processId);
              const rootPrograms = assignedPrograms.filter((m) => m.processId === root.processId);

              return (
                <div key={root.processId} className="space-y-0.5">
                  <div
                    onClick={() =>
                      setSelectedTreeItem({
                        type: "PROCESS",
                        processId: root.processId,
                        name: root.processName,
                      })
                    }
                    className={`flex items-center gap-1.5 py-1 px-2 rounded cursor-pointer transition-colors ${
                      selectedTreeItem?.processId === root.processId && selectedTreeItem?.type === "PROCESS"
                        ? "bg-amber-100 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 font-bold"
                        : "hover:bg-[var(--surface-soft)] text-[var(--foreground)] font-semibold"
                    }`}
                  >
                    <Folder className="size-3.5 text-amber-500" />
                    <span>{root.processName}</span>
                  </div>

                  <div className="pl-4 border-l border-[var(--line)] ml-2 space-y-0.5">
                    {rootPrograms.map((prog) => {
                      const isProgSelected =
                        selectedTreeItem?.type === "PROGRAM" && selectedTreeItem.menuId === prog.menuId;
                      return (
                        <div
                          key={`prog-${prog.menuId}`}
                          onClick={() =>
                            setSelectedTreeItem({
                              type: "PROGRAM",
                              processId: root.processId,
                              menuId: prog.menuId,
                              programId: prog.programId,
                              name: prog.programName,
                            })
                          }
                          className={`flex items-center gap-1.5 py-0.5 px-2 rounded cursor-pointer text-[11px] ${
                            isProgSelected
                              ? "bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-bold"
                              : "hover:bg-[var(--surface-soft)] text-emerald-700 dark:text-emerald-400"
                          }`}
                        >
                          <FileText className="size-3 text-emerald-600 shrink-0" />
                          <span className="truncate">{prog.programName}</span>
                        </div>
                      );
                    })}

                    {childProcs.map((sub) => {
                      const isSubSelected =
                        selectedTreeItem?.type === "PROCESS" && selectedTreeItem.processId === sub.processId;
                      const subProgs = assignedPrograms.filter((m) => m.processId === sub.processId);

                      return (
                        <div key={sub.processId} className="space-y-0.5">
                          <div
                            onClick={() =>
                              setSelectedTreeItem({
                                type: "PROCESS",
                                processId: sub.processId,
                                name: sub.processName,
                              })
                            }
                            className={`flex items-center gap-1.5 py-1 px-1.5 rounded cursor-pointer text-xs ${
                              isSubSelected
                                ? "bg-amber-100/80 dark:bg-amber-950/40 text-amber-900 font-bold"
                                : "hover:bg-[var(--surface-soft)] text-[var(--foreground)]"
                            }`}
                          >
                            <Folder className="size-3.5 text-amber-600" />
                            <span>{sub.processName}</span>
                          </div>

                          <div className="pl-4 border-l border-[var(--line)] ml-2 space-y-0.5">
                            {subProgs.map((prog) => {
                              const isProgSelected =
                                selectedTreeItem?.type === "PROGRAM" && selectedTreeItem.menuId === prog.menuId;
                              return (
                                <div
                                  key={`prog-${prog.menuId}`}
                                  onClick={() =>
                                    setSelectedTreeItem({
                                      type: "PROGRAM",
                                      processId: sub.processId,
                                      menuId: prog.menuId,
                                      programId: prog.programId,
                                      name: prog.programName,
                                    })
                                  }
                                  className={`flex items-center gap-1.5 py-0.5 px-2 rounded cursor-pointer text-[11px] ${
                                    isProgSelected
                                      ? "bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-bold"
                                      : "hover:bg-[var(--surface-soft)] text-emerald-700 dark:text-emerald-400"
                                  }`}
                                >
                                  <FileText className="size-3 text-emerald-600 shrink-0" />
                                  <span className="truncate">{prog.programName}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 중앙 (4/12): 셔틀 컨트롤 및 프로그램 검색 */}
        <div className="lg:col-span-4 flex flex-col gap-2">
          {/* 셔틀 버튼 바 */}
          <div className="flex items-center justify-center gap-2 p-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)]/50">
            <button
              onClick={handleAssignProgram}
              disabled={!selectedSearchPgm || !selectedTreeItem}
              className="px-3 py-1 rounded bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--brand)] hover:text-[var(--brand)] disabled:opacity-30 text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1"
              title="선택된 프로세스에 프로그램 추가"
            >
              <ArrowLeft className="size-3.5" />
              <span>할당</span>
            </button>

            <button
              onClick={handleDetachProgram}
              disabled={!selectedTreeItem || selectedTreeItem.type !== "PROGRAM"}
              className="px-3 py-1 rounded bg-[var(--surface)] border border-[var(--line)] hover:border-red-500 hover:text-red-500 disabled:opacity-30 text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1"
              title="메뉴에서 제외"
            >
              <span>해제</span>
              <ArrowRight className="size-3.5" />
            </button>
          </div>

          {/* 추가조회조건 박스 */}
          <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs space-y-2">
            <div className="flex items-center justify-between font-bold text-[var(--foreground)]">
              <span className="flex items-center gap-1">
                <ChevronDown className="size-3.5 text-[var(--muted)]" />
                화면 검색 및 필터
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <div className="flex items-center gap-2">
                <span className="w-14 text-[var(--muted)] text-[11px]">검색어:</span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearchPrograms()}
                  placeholder="화면명, 코드 검색..."
                  className="flex-1 h-7 px-2 rounded border border-[var(--line)] bg-[var(--surface-soft)] text-xs focus:outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-[var(--muted)]">
                  <input
                    type="checkbox"
                    checked={unassignedOnly}
                    onChange={(e) => setUnassignedOnly(e.target.checked)}
                    className="size-3.5 accent-blue-600"
                  />
                  <span>메뉴에 미배치된 화면만</span>
                </label>

                <button
                  onClick={handleSearchPrograms}
                  disabled={isPending}
                  className="h-7 px-3 rounded bg-[var(--surface-soft)] border border-[var(--line)] hover:border-[var(--brand)] text-[var(--foreground)] font-bold text-xs cursor-pointer"
                >
                  검색조회
                </button>
              </div>
            </div>
          </div>

          {/* 프로그램 검색 결과 그리드 */}
          <div className="flex-1 rounded-lg border border-[var(--line)] flex flex-col overflow-hidden max-h-[400px]">
            <div className="bg-[var(--surface-soft)] px-3 py-1.5 border-b border-[var(--line)] text-[11px] font-bold text-[var(--muted)] flex justify-between">
              <span>화면 코드</span>
              <span>화면명 (경로)</span>
            </div>
            <div className="overflow-y-auto flex-1 divide-y divide-[var(--line)]">
              {searchResults.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--muted)]">
                  위 검색조건을 입력 후 [검색조회] 버튼을 누르거나, 우측 탐색기에서 화면을 선택하세요.
                </div>
              ) : (
                searchResults.map((item) => {
                  const isSelected = selectedSearchPgm?.programId === item.programId;
                  return (
                    <div
                      key={item.programId}
                      onClick={() => setSelectedSearchPgm(item)}
                      onDoubleClick={handleAssignProgram}
                      className={`flex items-center justify-between px-3 py-1.5 text-xs cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-blue-100 dark:bg-blue-900/40 text-blue-700 font-bold"
                          : "hover:bg-[var(--surface-soft)]"
                      }`}
                    >
                      <span className="font-mono text-[11px] truncate max-w-[130px]">{item.programCode}</span>
                      <div className="flex flex-col text-right truncate max-w-[170px]">
                        <span className="truncate font-semibold">{item.programName}</span>
                        <span className="font-mono text-[10px] text-[var(--muted)] truncate">{item.path}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* 우측 (4/12): 시스템 프로그램 마스터 탐색기 트리 */}
        <div className="lg:col-span-4 rounded-lg border border-[var(--line)] flex flex-col overflow-hidden">
          <div className="bg-[var(--surface-soft)] px-3 py-2 border-b border-[var(--line)] text-xs font-bold text-[var(--foreground)] flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Layers className="size-4 text-purple-600" />
              <span>DuksanBI 화면 자산 카탈로그</span>
            </div>
            <span className="text-[11px] font-normal text-[var(--muted)]">업무 도메인별</span>
          </div>

          <div className="p-2 overflow-y-auto flex-1 max-h-[600px] text-xs space-y-1">
            {masterCategories.map((cat) => {
              const isOpen = Boolean(expandedCategories[cat.category]);
              return (
                <div key={cat.category} className="space-y-0.5">
                  <div
                    onClick={() =>
                      setExpandedCategories((prev) => ({
                        ...prev,
                        [cat.category]: !prev[cat.category],
                      }))
                    }
                    className="flex items-center justify-between py-1 px-1.5 rounded cursor-pointer hover:bg-[var(--surface-soft)] text-purple-700 dark:text-purple-400 font-bold"
                  >
                    <div className="flex items-center gap-1.5">
                      {isOpen ? (
                        <ChevronDown className="size-3.5 text-[var(--muted)]" />
                      ) : (
                        <ChevronRight className="size-3.5 text-[var(--muted)]" />
                      )}
                      <Folder className="size-3.5 text-purple-600" />
                      <span>{cat.categoryName}</span>
                    </div>
                    <span className="text-[10px] font-mono rounded bg-purple-500/10 px-1.5 py-0.2">
                      {cat.programs.length}개
                    </span>
                  </div>

                  {isOpen && (
                    <div className="pl-4 border-l border-[var(--line)] ml-2 space-y-0.5">
                      {cat.programs.map((pgm) => {
                        const isPgmSelected = selectedSearchPgm?.programId === pgm.programId;
                        return (
                          <div
                            key={pgm.programId}
                            onClick={() => setSelectedSearchPgm(pgm)}
                            onDoubleClick={handleAssignProgram}
                            className={`flex items-center justify-between py-1 px-1.5 rounded cursor-pointer text-xs transition-colors ${
                              isPgmSelected
                                ? "bg-purple-100 dark:bg-purple-950/40 text-purple-900 font-bold"
                                : "hover:bg-[var(--surface-soft)] text-[var(--foreground)]"
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <FileText className="size-3 text-purple-600 shrink-0" />
                              <span className="truncate">{pgm.programName}</span>
                            </div>
                            <span className="font-mono text-[9px] text-[var(--muted)] truncate max-w-[90px]">
                              {pgm.path}
                            </span>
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
      </div>
    </div>
  );
}
