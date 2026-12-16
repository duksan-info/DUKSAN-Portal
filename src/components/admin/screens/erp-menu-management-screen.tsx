"use client";

import { useEffect, useRef, useState, useTransition, useMemo, useCallback } from "react";
import {
  Search,
  Save,
  Plus,
  Folder,
  FolderOpen,
  FolderPlus,
  ChevronRight,
  ChevronDown,
  ArrowRight,
  ArrowLeft,
  FileText,
  Layers,
  FilePlus,
  Scissors,
  Trash2,
  Edit2,
  ArrowUp,
  ArrowDown,
  Check,
  X,
  FolderCheck,
  RefreshCw,
} from "lucide-react";
import {
  getBiMenuFunctions,
  saveBiMenuFunctions,
  deleteBiMenuFunction,
  getBiMenuProcesses,
  saveBiMenuProcesses,
  deleteBiMenuProcess,
  getBiMenuProgramTree,
  createBiMenuProcess,
  renameBiMenuProcess,
  reorderBiMenuProcess,
  reorderBiAssignedProgram,
  createQuickBiMenuFunction,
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
import { showConfirm, showAlert } from "@/components/ui/confirm-modal";
import {
  parseExcelClipboardText,
  isMultiCellExcelPaste,
  stripMatchingHeaderRow,
  parseExcelNumber,
  parseExcelBoolean,
  useSheetAddRowEvent,
} from "@/components/ui/sheet-layout";

const APP_TYPE_OPTIONS = [
  { value: "Web", label: "Web (웹 BI)" },
  { value: "Mobile", label: "Mobile (모바일)" },
  { value: "Common", label: "Common (공통)" },
];

export function ErpMenuManagementScreen({
  initialTab = "FUNCTION",
  refreshKey,
}: {
  initialTab?: "FUNCTION" | "PROCESS" | "PROGRAM";
  refreshKey?: number;
}) {
  const [activeTab, setActiveTab] = useState<"FUNCTION" | "PROCESS" | "PROGRAM">(initialTab);

  return (
    <div key={refreshKey} className="space-y-4">
      {/* DuksanBI ERP 스타일 상단 탭 바 */}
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

        <div className="text-[11px] text-[var(--muted)] font-medium pb-1.5 pr-2">
          ERP 메뉴 관리 시스템
        </div>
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

  const funcTableRef = useRef<HTMLTableElement>(null);
  useSheetAddRowEvent(funcTableRef, handleAddRow);

  const FUNC_PASTE_FIELDS: Array<{ field: keyof BiMenuFunctionItem; label: string }> = [
    { field: "functionName", label: "메뉴기능" },
    { field: "sortOrder", label: "순번" },
    { field: "wordName", label: "사전명" },
    { field: "isVisible", label: "Visible" },
    { field: "remark", label: "비고" },
    { field: "appType", label: "AppType" },
  ];

  const handleFuncPaste = (
    e: React.ClipboardEvent<HTMLInputElement | HTMLSelectElement>,
    rowIdx: number,
    startField: keyof BiMenuFunctionItem
  ) => {
    const rawText = e.clipboardData.getData("text");
    if (!isMultiCellExcelPaste(rawText)) return;
    const startColIdx = FUNC_PASTE_FIELDS.findIndex((f) => f.field === startField);
    if (startColIdx < 0) return;

    const parsed = parseExcelClipboardText(rawText);
    if (parsed.length === 0) return;

    e.preventDefault();
    const { rows: pastedRows } = stripMatchingHeaderRow(
      parsed,
      FUNC_PASTE_FIELDS.slice(startColIdx).map((f) => f.label)
    );
    if (pastedRows.length === 0) return;

    setItems((prev) => {
      const next = [...prev];
      let nextSort = next.length > 0 ? Math.max(...next.map((it) => it.sortOrder || 0)) + 1 : 1;
      while (next.length < rowIdx + pastedRows.length) {
        next.push({
          functionId: "",
          functionCode: `FN_${Date.now().toString(36).toUpperCase()}_${next.length}`,
          functionName: "",
          sortOrder: nextSort++,
          wordName: "",
          isVisible: true,
          remark: "",
          appType: "Web",
          isNew: true,
        });
      }
      for (let r = 0; r < pastedRows.length; r++) {
        const target = { ...next[rowIdx + r] };
        const cells = pastedRows[r];
        for (let c = 0; c < cells.length; c++) {
          const spec = FUNC_PASTE_FIELDS[startColIdx + c];
          if (!spec) break;
          const val = cells[c];
          if (spec.field === "sortOrder") {
            target.sortOrder = parseExcelNumber(val, target.sortOrder);
          } else if (spec.field === "isVisible") {
            target.isVisible = parseExcelBoolean(val, true);
          } else {
            (target as Record<string, unknown>)[spec.field] = val;
          }
        }
        next[rowIdx + r] = target;
      }
      return next;
    });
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

      {/* 데이터 그리드 (DuksanBI 스프레드시트 스타일) */}
      <div className="overflow-x-auto rounded-lg border border-[var(--line)] max-h-[620px]">
        <table
          ref={funcTableRef}
          data-sheet-can-add-row="true"
          className="w-full text-left text-xs border-collapse font-sans"
        >
          <thead>
            <tr className="bg-[var(--surface-soft)] text-[var(--muted)] border-b border-[var(--line)] sticky top-0 z-10 select-none text-[11px]">
              <th className="w-12 px-2 py-2 text-center border-r border-[var(--line)]">번호</th>
              <th className="px-3 py-2 border-r border-[var(--line)] font-bold text-red-600">메뉴기능</th>
              <th className="w-20 px-2 py-2 text-center border-r border-[var(--line)] font-bold">순번</th>
              <th className="px-3 py-2 border-r border-[var(--line)] bg-[#E8F4FD]/70 dark:bg-sky-950/40 font-semibold text-sky-950 dark:text-sky-200">
                사전명
              </th>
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
                      onPaste={(e) => handleFuncPaste(e, idx, "functionName")}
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
                      onPaste={(e) => handleFuncPaste(e, idx, "sortOrder")}
                      className="w-full h-7 px-1 text-center font-mono text-xs bg-transparent focus:bg-[var(--surface)] focus:outline-none"
                    />
                  </td>

                  {/* 사전명 (인라인 편집 지원) */}
                  <td className="px-2 py-1 border-r border-[var(--line)] bg-[#F2F9FD]/60 dark:bg-sky-950/20">
                    <input
                      type="text"
                      value={row.wordName ?? ""}
                      onChange={(e) => handleCellChange(idx, "wordName", e.target.value)}
                      onPaste={(e) => handleFuncPaste(e, idx, "wordName")}
                      placeholder={row.functionName || "사전명 입력..."}
                      className="w-full h-7 px-1.5 rounded text-xs font-medium text-[var(--foreground)] bg-transparent focus:bg-[var(--surface)] focus:ring-1 focus:ring-sky-500 focus:outline-none"
                    />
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
                      onPaste={(e) => handleFuncPaste(e, idx, "remark")}
                      className="w-full h-7 px-1.5 text-xs bg-transparent focus:bg-[var(--surface)] focus:outline-none"
                    />
                  </td>

                  {/* AppType 드롭다운 */}
                  <td className="px-2 py-1 border-r border-[var(--line)]">
                    <select
                      value={row.appType}
                      onChange={(e) => handleCellChange(idx, "appType", e.target.value)}
                      onPaste={(e) => handleFuncPaste(e, idx, "appType")}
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

      // DuksanBI 레퍼런스처럼 기본정보와 국내영업 노드 자동 확장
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

  const procTableRef = useRef<HTMLTableElement>(null);
  useSheetAddRowEvent(procTableRef, handleAddSubProcessRow);

  const SUB_PASTE_FIELDS: Array<{ field: keyof BiMenuProcessItem; label: string }> = [
    { field: "processSort", label: "프로세스순번" },
    { field: "processName", label: "프로세스명" },
    { field: "wordName", label: "사전" },
    { field: "remark", label: "비고" },
  ];

  const handleSubPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    rowIdx: number,
    startField: keyof BiMenuProcessItem
  ) => {
    if (!selectedFunc || !selectedProcessNode) return;
    const rawText = e.clipboardData.getData("text");
    if (!isMultiCellExcelPaste(rawText)) return;
    const startColIdx = SUB_PASTE_FIELDS.findIndex((f) => f.field === startField);
    if (startColIdx < 0) return;

    const parsed = parseExcelClipboardText(rawText);
    if (parsed.length === 0) return;

    e.preventDefault();
    const { rows: pastedRows } = stripMatchingHeaderRow(
      parsed,
      SUB_PASTE_FIELDS.slice(startColIdx).map((f) => f.label)
    );
    if (pastedRows.length === 0) return;

    setSubGridItems((prev) => {
      const next = [...prev];
      let nextSort = next.length > 0 ? Math.max(...next.map((s) => s.processSort || 0)) + 1 : 1;
      while (next.length < rowIdx + pastedRows.length) {
        next.push({
          processId: "",
          functionId: selectedFunc.functionId,
          parentProcessId: selectedProcessNode.processId,
          processName: "",
          processSort: nextSort++,
          wordName: "",
          remark: "",
          isNew: true,
        });
      }
      for (let r = 0; r < pastedRows.length; r++) {
        const target = { ...next[rowIdx + r] };
        const cells = pastedRows[r];
        for (let c = 0; c < cells.length; c++) {
          const spec = SUB_PASTE_FIELDS[startColIdx + c];
          if (!spec) break;
          const val = cells[c];
          if (spec.field === "processSort") {
            target.processSort = parseExcelNumber(val, target.processSort);
          } else {
            (target as Record<string, unknown>)[spec.field] = val;
          }
        }
        next[rowIdx + r] = target;
      }
      return next;
    });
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
      {/* DuksanBI 상단 액션 툴바 */}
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
                      {/* 메뉴기능명: DuksanBI 파란색 포커스 테두리 효과 */}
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
            <table
              ref={procTableRef}
              data-sheet-can-add-row="true"
              className="w-full text-left text-xs border-collapse font-sans table-fixed"
            >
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
                        onPaste={(e) => handleSubPaste(e, idx, "processSort")}
                        className="w-full text-center font-mono text-xs bg-transparent focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-0.5 border-r border-slate-200 dark:border-slate-800">
                      <input
                        type="text"
                        value={item.processName}
                        onChange={(e) => handleSubCellChange(idx, "processName", e.target.value)}
                        onPaste={(e) => handleSubPaste(e, idx, "processName")}
                        className="w-full text-xs font-semibold bg-transparent focus:bg-white dark:focus:bg-slate-800 focus:outline-none text-slate-900 dark:text-slate-100"
                      />
                    </td>
                    {/* 사전 열: 연하늘색(#F0F8FF) 배경 */}
                    <td className="px-2 py-0.5 border-r border-slate-200 dark:border-slate-800 bg-[#F2F9FD] dark:bg-sky-950/20 text-sky-950 dark:text-sky-300">
                      <input
                        type="text"
                        value={item.wordName ?? ""}
                        onChange={(e) => handleSubCellChange(idx, "wordName", e.target.value)}
                        onPaste={(e) => handleSubPaste(e, idx, "wordName")}
                        placeholder={item.processName || "사전명 입력..."}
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
                        onPaste={(e) => handleSubPaste(e, idx, "remark")}
                        className="w-full text-xs bg-transparent focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
                      />
                    </td>
                  </tr>
                ))}

                {/* 엑셀/DuksanBI 스타일 빈 행들 (최소 14줄 격자선 유지) */}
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
  // 기본값을 "ALL"로 하여 전체 대메뉴(기능)부터 중메뉴(프로세스), 화면까지 전체 계층 구조를 한눈에 볼 수 있도록 함
  const [selectedFuncId, setSelectedFuncId] = useState<string>("ALL");

  // 좌측 프로세스 및 할당된 프로그램 트리
  const [processes, setProcesses] = useState<BiMenuProcessItem[]>([]);
  const [assignedPrograms, setAssignedPrograms] = useState<BiAssignedProgramItem[]>([]);
  const [selectedTreeItem, setSelectedTreeItem] = useState<{
    type: "FUNCTION" | "PROCESS" | "PROGRAM";
    functionId: string;
    processId?: string;
    menuId?: string;
    programId?: string;
    name?: string;
  } | null>(null);

  // 트리 노드 펼침/접힘 상태
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});

  // 트리 내 검색 필터
  const [treeSearchTerm, setTreeSearchTerm] = useState("");

  // 인라인 폴더(프로세스)명 수정 상태
  const [editingProcessId, setEditingProcessId] = useState<string | null>(null);
  const [editingProcessName, setEditingProcessName] = useState<string>("");

  // 새 폴더(프로세스) 추가 모달
  const [addFolderModal, setAddFolderModal] = useState<{
    isOpen: boolean;
    functionId: string;
    parentProcessId: string | null;
    processName: string;
  }>({
    isOpen: false,
    functionId: "",
    parentProcessId: null,
    processName: "",
  });

  // 새 대메뉴(기능) 추가 모달
  const [addFuncModal, setAddFuncModal] = useState<{
    isOpen: boolean;
    functionName: string;
  }>({
    isOpen: false,
    functionName: "",
  });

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
    lab: true,
  });

  const [isPending, startTransition] = useTransition();

  // 트리 데이터 로드 (기능, 프로세스, 할당 프로그램)
  const loadMenuTree = useCallback((funcId?: string) => {
    startTransition(async () => {
      const res = await getBiMenuProgramTree(funcId || "ALL");
      if (res.functions && res.functions.length > 0) {
        setFunctions(res.functions);
      }
      setProcesses(res.processes);
      setAssignedPrograms(res.assignedPrograms);

      // 기본적으로 모든 기능과 최상위 프로세스는 펼쳐둠
      setExpandedNodes((prev) => {
        const next = { ...prev };
        res.functions.forEach((f) => {
          if (next[f.functionId] === undefined) next[f.functionId] = true;
        });
        res.processes.forEach((p) => {
          if (!p.parentProcessId && next[p.processId] === undefined) {
            next[p.processId] = true;
          }
        });
        return next;
      });
    });
  }, []);

  // 초기 로드
  useEffect(() => {
    startTransition(async () => {
      const funcs = await getBiMenuFunctions();
      setFunctions(funcs);
      loadMenuTree(selectedFuncId);
      const cats = await getBiProgramCatalogMasterTree();
      setMasterCategories(cats);
    });
  }, [loadMenuTree, selectedFuncId]);

  // 트리 노드 접힘/펼침 토글
  const toggleNode = (nodeId: string) => {
    setExpandedNodes((prev) => ({
      ...prev,
      [nodeId]: !prev[nodeId],
    }));
  };

  // 모든 노드 펼치기 / 접기
  const handleExpandAll = (expand: boolean) => {
    const next: Record<string, boolean> = {};
    functions.forEach((f) => (next[f.functionId] = expand));
    processes.forEach((p) => (next[p.processId] = expand));
    setExpandedNodes(next);
  };

  // 프로그램 검색 실행
  const handleSearchPrograms = () => {
    startTransition(async () => {
      const res = await searchBiPrograms({
        codeOrName: searchQuery,
        unassignedOnly,
        functionId: selectedFuncId === "ALL" ? undefined : selectedFuncId,
      });
      setSearchResults(res);
      if (res.length > 0) setSelectedSearchPgm(res[0]);
    });
  };

  // 셔틀 버튼 동작:
  // [ ← 할당 ] : 우측 또는 검색에서 선택된 프로그램을 좌측 선택된 프로세스 노드에 추가
  const handleAssignProgram = async (programToAssign?: BiProgramItem) => {
    const pgm = programToAssign || selectedSearchPgm;
    if (!pgm) {
      await showAlert("배치할 프로그램을 먼저 선택해 주세요.");
      return;
    }

    if (!selectedTreeItem || selectedTreeItem.type !== "PROCESS" || !selectedTreeItem.processId) {
      await showAlert("좌측 메뉴 계층 구조에서 프로그램을 배치할 프로세스 폴더를 먼저 선택해 주세요.");
      return;
    }

    const targetFuncId = selectedTreeItem.functionId;
    const targetProcessId = selectedTreeItem.processId;

    const res = await assignBiProgramToProcess({
      functionId: targetFuncId,
      processId: targetProcessId,
      programId: pgm.programId,
    });

    if (res.success) {
      loadMenuTree(selectedFuncId);
      const cats = await getBiProgramCatalogMasterTree();
      setMasterCategories(cats);
      handleSearchPrograms();
    } else {
      await showAlert(res.error || "배치 실패");
    }
  };

  // [ 해제 → ] : 좌측 트리에서 선택된 프로그램 할당 제외
  const handleDetachProgram = async (specificMenuId?: string) => {
    const menuId = specificMenuId || (selectedTreeItem?.type === "PROGRAM" ? selectedTreeItem.menuId : null);
    if (!menuId) {
      await showAlert("제외할 배치 프로그램을 좌측 트리에서 선택해 주세요.");
      return;
    }

    const confirmed = await showConfirm("선택한 프로그램을 이 프로세스 메뉴에서 제외하시겠습니까?");
    if (!confirmed) return;

    const res = await detachBiProgramFromProcess(menuId);
    if (res.success) {
      if (selectedTreeItem?.menuId === menuId) {
        setSelectedTreeItem(null);
      }
      loadMenuTree(selectedFuncId);
      const cats = await getBiProgramCatalogMasterTree();
      setMasterCategories(cats);
      handleSearchPrograms();
    } else {
      await showAlert(res.error || "제외 실패");
    }
  };

  // 새 폴더(프로세스) 모달 열기
  const handleOpenAddFolderModal = (funcId?: string, parentProcId?: string | null) => {
    const targetFunc =
      funcId ||
      (selectedTreeItem ? selectedTreeItem.functionId : selectedFuncId !== "ALL" ? selectedFuncId : functions[0]?.functionId || "FN_SALE");

    setAddFolderModal({
      isOpen: true,
      functionId: targetFunc,
      parentProcessId: parentProcId !== undefined ? parentProcId : selectedTreeItem?.type === "PROCESS" ? selectedTreeItem.processId || null : null,
      processName: "",
    });
  };

  // 새 폴더(프로세스) 생성 제출
  const handleSubmitAddFolder = async () => {
    if (!addFolderModal.processName.trim()) {
      await showAlert("폴더(프로세스)명을 입력해 주세요.");
      return;
    }
    if (!addFolderModal.functionId) {
      await showAlert("소속 메뉴기능을 선택해 주세요.");
      return;
    }

    const res = await createBiMenuProcess({
      functionId: addFolderModal.functionId,
      processName: addFolderModal.processName.trim(),
      parentProcessId: addFolderModal.parentProcessId,
    });

    if (res.success && res.process) {
      setAddFolderModal((prev) => ({ ...prev, isOpen: false, processName: "" }));
      // 상위 부모 및 본인 노드 펼침
      setExpandedNodes((prev) => ({
        ...prev,
        [addFolderModal.functionId]: true,
        ...(addFolderModal.parentProcessId ? { [addFolderModal.parentProcessId]: true } : {}),
        [res.process!.processId]: true,
      }));
      // 새로 만든 폴더 선택
      setSelectedTreeItem({
        type: "PROCESS",
        functionId: res.process.functionId,
        processId: res.process.processId,
        name: res.process.processName,
      });
      loadMenuTree(selectedFuncId);
    } else {
      await showAlert(res.error || "폴더 생성 실패");
    }
  };

  // 폴더 이름 변경 시작
  const handleStartRename = (proc: BiMenuProcessItem) => {
    setEditingProcessId(proc.processId);
    setEditingProcessName(proc.processName);
  };

  // 폴더 이름 변경 저장
  const handleSaveRename = async (processId: string) => {
    if (!editingProcessName.trim()) {
      await showAlert("변경할 폴더명을 입력해 주세요.");
      return;
    }

    const res = await renameBiMenuProcess({
      processId,
      processName: editingProcessName.trim(),
    });

    if (res.success) {
      setEditingProcessId(null);
      loadMenuTree(selectedFuncId);
    } else {
      await showAlert(res.error || "폴더명 변경 실패");
    }
  };

  // 폴더 삭제
  const handleDeleteProcess = async (proc: BiMenuProcessItem) => {
    const confirmed = await showConfirm({
      title: "프로세스 폴더 삭제",
      message: `"${proc.processName}" 폴더를 정말 삭제하시겠습니까?\n하위 하위폴더 및 배치된 프로그램 메뉴 연결이 모두 해제됩니다.`,
      variant: "danger",
    });
    if (!confirmed) return;

    const res = await deleteBiMenuProcess(proc.processId);
    if (res.success) {
      if (selectedTreeItem?.processId === proc.processId) {
        setSelectedTreeItem(null);
      }
      loadMenuTree(selectedFuncId);
    } else {
      await showAlert(res.error || "폴더 삭제 실패");
    }
  };

  // 폴더 순서 이동 (위/아래)
  const handleReorderProcess = async (processId: string, direction: "UP" | "DOWN") => {
    const res = await reorderBiMenuProcess({ processId, direction });
    if (res.success) {
      loadMenuTree(selectedFuncId);
    } else if (res.error) {
      await showAlert(res.error);
    }
  };

  // 배치 프로그램 순서 이동 (위/아래)
  const handleReorderProgram = async (menuId: string, direction: "UP" | "DOWN") => {
    const res = await reorderBiAssignedProgram({ menuId, direction });
    if (res.success) {
      loadMenuTree(selectedFuncId);
    } else if (res.error) {
      await showAlert(res.error);
    }
  };

  // 새 대메뉴(기능) 추가 제출
  const handleSubmitAddFunc = async () => {
    if (!addFuncModal.functionName.trim()) {
      await showAlert("메뉴기능명을 입력해 주세요.");
      return;
    }

    const res = await createQuickBiMenuFunction({ functionName: addFuncModal.functionName.trim() });
    if (res.success && res.function) {
      setAddFuncModal({ isOpen: false, functionName: "" });
      setExpandedNodes((prev) => ({ ...prev, [res.function!.functionId]: true }));
      setSelectedTreeItem({
        type: "FUNCTION",
        functionId: res.function.functionId,
        name: res.function.functionName,
      });
      loadMenuTree(selectedFuncId);
    } else {
      await showAlert(res.error || "기능 생성 실패");
    }
  };

  // 필터링된 기능 목록
  const displayedFunctions = useMemo(() => {
    if (selectedFuncId === "ALL") return functions;
    return functions.filter((f) => f.functionId === selectedFuncId);
  }, [functions, selectedFuncId]);

  return (
    <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm">
      {/* 상단 툴바 & 조회조건 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => loadMenuTree(selectedFuncId)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
          >
            <RefreshCw className={`size-3.5 text-blue-600 ${isPending ? "animate-spin" : ""}`} />
            <span>새로고침</span>
          </button>

          <button
            onClick={() => handleOpenAddFolderModal()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-amber-500 hover:bg-amber-600 text-white shadow-xs transition-colors cursor-pointer"
          >
            <FolderPlus className="size-3.5" />
            <span>+ 새 프로세스(폴더) 추가</span>
          </button>

          <button
            onClick={() => setAddFuncModal({ isOpen: true, functionName: "" })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] text-purple-600 transition-colors cursor-pointer"
          >
            <Plus className="size-3.5" />
            <span>+ 대메뉴(기능) 추가</span>
          </button>
        </div>

        {/* 메뉴기능 선택 조회조건 드롭다운 */}
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-[var(--muted)]">조회 필터:</span>
          <div className="flex items-center gap-1">
            <select
              value={selectedFuncId}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedFuncId(val);
                loadMenuTree(val);
              }}
              className="h-8 px-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] text-xs font-bold text-blue-600 focus:outline-none focus:border-[var(--brand)] cursor-pointer"
            >
              <option value="ALL">🌐 전체 기능 보기 (All Tree)</option>
              {functions.map((fn) => (
                <option key={fn.functionId} value={fn.functionId}>
                  📁 {fn.functionName}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 3단 셔틀 레이아웃: 좌측 메뉴계층구조(5/12) + 중앙 셔틀/검색(3/12) + 우측 화면 카탈로그(4/12) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[640px]">
        {/* 좌측 (5/12): 메뉴 계층 구조 (대분류-중분류-화면) & 직접 편집 UI */}
        <div className="lg:col-span-5 rounded-lg border border-[var(--line)] flex flex-col overflow-hidden bg-[var(--surface)]">
          {/* 좌측 패널 헤더 */}
          <div className="bg-[var(--surface-soft)] px-3 py-2 border-b border-[var(--line)] flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <FolderOpen className="size-4 text-amber-500" />
              <span className="font-bold text-xs text-[var(--foreground)]">메뉴 계층 구조</span>
              <span className="text-[10px] text-[var(--muted)] font-normal">
                (대메뉴 &gt; 프로세스 &gt; 화면)
              </span>
            </div>
            <div className="flex items-center gap-1 text-[11px]">
              <button
                onClick={() => handleExpandAll(true)}
                className="px-1.5 py-0.5 rounded text-[10px] text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface)] cursor-pointer"
                title="모두 펼치기"
              >
                모두 펼침
              </button>
              <span className="text-slate-300">|</span>
              <button
                onClick={() => handleExpandAll(false)}
                className="px-1.5 py-0.5 rounded text-[10px] text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface)] cursor-pointer"
                title="모두 접기"
              >
                모두 접음
              </button>
            </div>
          </div>

          {/* 트리 내부 빠른 검색바 */}
          <div className="p-2 border-b border-[var(--line)] bg-[var(--surface)]">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 size-3.5 text-[var(--muted)]" />
              <input
                type="text"
                value={treeSearchTerm}
                onChange={(e) => setTreeSearchTerm(e.target.value)}
                placeholder="계층 트리 내 폴더/화면 검색..."
                className="w-full h-7 pl-8 pr-2 text-xs rounded border border-[var(--line)] bg-[var(--surface-soft)] focus:outline-none focus:border-[var(--brand)]"
              />
              {treeSearchTerm && (
                <button
                  onClick={() => setTreeSearchTerm("")}
                  className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-600 text-xs"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* 계층 구조 트리 본체 */}
          <div className="p-2 overflow-y-auto flex-1 max-h-[580px] text-xs space-y-1">
            {displayedFunctions.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--muted)]">
                등록된 메뉴기능이 없습니다. 상단 [+ 대메뉴 추가] 버튼을 눌러보세요.
              </div>
            ) : (
              displayedFunctions.map((fn) => {
                const fnProcs = processes.filter((p) => p.functionId === fn.functionId);
                const rootProcs = fnProcs.filter((p) => !p.parentProcessId);
                const fnPrograms = assignedPrograms.filter((m) => m.functionId === fn.functionId);
                const isFnExpanded = Boolean(expandedNodes[fn.functionId]);
                const isFnSelected =
                  selectedTreeItem?.type === "FUNCTION" && selectedTreeItem.functionId === fn.functionId;

                // 검색어 매칭 필터링
                if (treeSearchTerm.trim()) {
                  const s = treeSearchTerm.toLowerCase();
                  const matchesFn = fn.functionName.toLowerCase().includes(s);
                  const matchesProc = fnProcs.some((p) => p.processName.toLowerCase().includes(s));
                  const matchesProg = fnPrograms.some((m) => m.programName.toLowerCase().includes(s));
                  if (!matchesFn && !matchesProc && !matchesProg) return null;
                }

                return (
                  <div key={fn.functionId} className="border border-[var(--line)]/60 rounded-md overflow-hidden bg-[var(--surface-soft)]/20 mb-1.5">
                    {/* 1단계: 메뉴기능(대분류) 노드 */}
                    <div
                      className={`group flex items-center justify-between py-1.5 px-2 cursor-pointer transition-colors border-b ${
                        isFnSelected
                          ? "bg-purple-100 dark:bg-purple-950/40 border-purple-300 text-purple-900 dark:text-purple-200 font-extrabold"
                          : "hover:bg-[var(--surface-soft)] border-transparent text-[var(--foreground)] font-bold"
                      }`}
                      onClick={() =>
                        setSelectedTreeItem({
                          type: "FUNCTION",
                          functionId: fn.functionId,
                          name: fn.functionName,
                        })
                      }
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleNode(fn.functionId);
                          }}
                          className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/5 text-[var(--muted)]"
                        >
                          {isFnExpanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                        </button>
                        <Folder className="size-4 text-purple-600 shrink-0" />
                        <span className="truncate">{fn.functionName}</span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[9px] font-bold border shrink-0 ${
                            fn.appType === "Mobile"
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : fn.appType === "Common"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {fn.appType === "Mobile" ? "Mobile" : fn.appType === "Common" ? "공통" : "Web"}
                        </span>
                        <span className="text-[10px] font-mono text-[var(--muted)] font-normal">
                          ({fnPrograms.length}개 화면)
                        </span>
                      </div>

                      {/* 대메뉴 호버 액션: [+ 폴더] 추가 바로가기 */}
                      <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenAddFolderModal(fn.functionId, null);
                          }}
                          className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500 hover:bg-amber-600 text-white flex items-center gap-0.5 shadow-xs cursor-pointer"
                          title="이 기능 아래에 최상위 프로세스(폴더) 추가"
                        >
                          <Plus className="size-2.5" />
                          <span>폴더추가</span>
                        </button>
                      </div>
                    </div>

                    {/* 2단계: 프로세스(중/소분류) 및 배치된 화면 목록 */}
                    {isFnExpanded && (
                      <div className="p-1 pl-3 space-y-1">
                        {rootProcs.length === 0 ? (
                          <div className="py-2 px-3 text-[11px] text-[var(--muted)] italic flex items-center justify-between">
                            <span>등록된 프로세스 폴더가 없습니다.</span>
                            <button
                              onClick={() => handleOpenAddFolderModal(fn.functionId, null)}
                              className="text-amber-600 hover:underline font-bold text-[10px]"
                            >
                              + 첫 폴더 만들기
                            </button>
                          </div>
                        ) : (
                          rootProcs.map((root) => {
                            const childProcs = fnProcs.filter((p) => p.parentProcessId === root.processId);
                            const rootPrograms = assignedPrograms.filter((m) => m.processId === root.processId);
                            const isRootExpanded = Boolean(expandedNodes[root.processId]);
                            const isRootSelected =
                              selectedTreeItem?.type === "PROCESS" && selectedTreeItem.processId === root.processId;
                            const isEditing = editingProcessId === root.processId;

                            return (
                              <div key={root.processId} className="space-y-0.5">
                                {/* 루트 프로세스 폴더 노드 */}
                                <div
                                  className={`group flex items-center justify-between py-1 px-2 rounded cursor-pointer transition-colors ${
                                    isRootSelected
                                      ? "bg-amber-100 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 font-bold border border-amber-300 dark:border-amber-700/60"
                                      : "hover:bg-[var(--surface-soft)] text-[var(--foreground)]"
                                  }`}
                                  onClick={() =>
                                    setSelectedTreeItem({
                                      type: "PROCESS",
                                      functionId: fn.functionId,
                                      processId: root.processId,
                                      name: root.processName,
                                    })
                                  }
                                >
                                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                    {(childProcs.length > 0 || rootPrograms.length > 0) ? (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          toggleNode(root.processId);
                                        }}
                                        className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/5 text-[var(--muted)]"
                                      >
                                        {isRootExpanded ? (
                                          <ChevronDown className="size-3" />
                                        ) : (
                                          <ChevronRight className="size-3" />
                                        )}
                                      </button>
                                    ) : (
                                      <span className="w-3" />
                                    )}

                                    <Folder className="size-3.5 text-amber-500 shrink-0" />

                                    {/* 인라인 이름 수정 모드 */}
                                    {isEditing ? (
                                      <div
                                        className="flex items-center gap-1 flex-1"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <input
                                          autoFocus
                                          type="text"
                                          value={editingProcessName}
                                          onChange={(e) => setEditingProcessName(e.target.value)}
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter") handleSaveRename(root.processId);
                                            if (e.key === "Escape") setEditingProcessId(null);
                                          }}
                                          className="h-5 px-1 text-xs rounded border border-amber-500 bg-[var(--surface)] text-[var(--foreground)] w-full"
                                        />
                                        <button
                                          onClick={() => handleSaveRename(root.processId)}
                                          className="p-0.5 text-emerald-600 hover:text-emerald-700"
                                          title="저장"
                                        >
                                          <Check className="size-3.5" />
                                        </button>
                                        <button
                                          onClick={() => setEditingProcessId(null)}
                                          className="p-0.5 text-slate-400 hover:text-slate-600"
                                          title="취소"
                                        >
                                          <X className="size-3.5" />
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="truncate">{root.processName}</span>
                                    )}

                                    {isRootSelected && (
                                      <span className="ml-1 px-1 py-0.2 rounded text-[9px] font-extrabold bg-amber-500 text-white">
                                        배치대상
                                      </span>
                                    )}
                                  </div>

                                  {/* 호버 액션 툴바 (하위추가, 수정, 순서이동, 삭제) */}
                                  {!isEditing && (
                                    <div className={`${isRootSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"} flex items-center gap-0.5 ml-2`}>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleOpenAddFolderModal(fn.functionId, root.processId);
                                        }}
                                        className="p-1 rounded hover:bg-amber-200/50 text-amber-700 dark:text-amber-400"
                                        title="하위 폴더 추가"
                                      >
                                        <Plus className="size-3" />
                                      </button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleStartRename(root);
                                        }}
                                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                                        title="폴더명 변경"
                                      >
                                        <Edit2 className="size-3" />
                                      </button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleReorderProcess(root.processId, "UP");
                                        }}
                                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                                        title="위로 이동"
                                      >
                                        <ArrowUp className="size-3" />
                                      </button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleReorderProcess(root.processId, "DOWN");
                                        }}
                                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                                        title="아래로 이동"
                                      >
                                        <ArrowDown className="size-3" />
                                      </button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleDeleteProcess(root);
                                        }}
                                        className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-950/50 text-red-600"
                                        title="폴더 삭제"
                                      >
                                        <Trash2 className="size-3" />
                                      </button>
                                    </div>
                                  )}
                                </div>

                                {/* 하위 노드 (프로그램 및 서브 프로세스) */}
                                {isRootExpanded && (
                                  <div className="pl-4 border-l border-amber-200 dark:border-amber-900/40 ml-2 space-y-0.5">
                                    {/* 루트에 직접 등록된 화면들 */}
                                    {rootPrograms.map((prog) => {
                                      const isProgSelected =
                                        selectedTreeItem?.type === "PROGRAM" && selectedTreeItem.menuId === prog.menuId;
                                      return (
                                        <div
                                          key={`prog-${prog.menuId}`}
                                          onClick={() =>
                                            setSelectedTreeItem({
                                              type: "PROGRAM",
                                              functionId: fn.functionId,
                                              processId: root.processId,
                                              menuId: prog.menuId,
                                              programId: prog.programId,
                                              name: prog.programName,
                                            })
                                          }
                                          className={`group flex items-center justify-between py-0.5 px-2 rounded cursor-pointer text-[11px] ${
                                            isProgSelected
                                              ? "bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-bold border border-blue-300"
                                              : "hover:bg-[var(--surface-soft)] text-emerald-700 dark:text-emerald-400"
                                          }`}
                                        >
                                          <div className="flex items-center gap-1.5 min-w-0">
                                            <FileText className="size-3 text-emerald-600 shrink-0" />
                                            <span className="truncate">{prog.programName}</span>
                                          </div>

                                          <div className={`${isProgSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"} flex items-center gap-0.5 shrink-0`}>
                                            <button
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                handleReorderProgram(prog.menuId, "UP");
                                              }}
                                              className="p-0.5 rounded hover:bg-blue-200/60 hover:text-blue-700"
                                              title="위로 이동"
                                            >
                                              <ArrowUp className="size-3" />
                                            </button>
                                            <button
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                handleReorderProgram(prog.menuId, "DOWN");
                                              }}
                                              className="p-0.5 rounded hover:bg-blue-200/60 hover:text-blue-700"
                                              title="아래로 이동"
                                            >
                                              <ArrowDown className="size-3" />
                                            </button>
                                            <button
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                handleDetachProgram(prog.menuId);
                                              }}
                                              className="p-0.5 rounded hover:bg-red-100 hover:text-red-600"
                                              title="메뉴에서 제외"
                                            >
                                              <X className="size-3 text-red-500" />
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    })}

                                    {/* 3단계: 하위 서브 프로세스들 */}
                                    {childProcs.map((sub) => {
                                      const subProgs = assignedPrograms.filter((m) => m.processId === sub.processId);
                                      const isSubExpanded = Boolean(expandedNodes[sub.processId]);
                                      const isSubSelected =
                                        selectedTreeItem?.type === "PROCESS" && selectedTreeItem.processId === sub.processId;
                                      const isSubEditing = editingProcessId === sub.processId;

                                      return (
                                        <div key={sub.processId} className="space-y-0.5">
                                          <div
                                            onClick={() =>
                                              setSelectedTreeItem({
                                                type: "PROCESS",
                                                functionId: fn.functionId,
                                                processId: sub.processId,
                                                name: sub.processName,
                                              })
                                            }
                                            className={`group flex items-center justify-between py-1 px-1.5 rounded cursor-pointer text-xs ${
                                              isSubSelected
                                                ? "bg-amber-100 dark:bg-amber-950/50 text-amber-900 font-bold border border-amber-300"
                                                : "hover:bg-[var(--surface-soft)] text-[var(--foreground)]"
                                            }`}
                                          >
                                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                              {subProgs.length > 0 ? (
                                                <button
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleNode(sub.processId);
                                                  }}
                                                  className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/5 text-[var(--muted)]"
                                                >
                                                  {isSubExpanded ? (
                                                    <ChevronDown className="size-3" />
                                                  ) : (
                                                    <ChevronRight className="size-3" />
                                                  )}
                                                </button>
                                              ) : (
                                                <span className="w-3" />
                                              )}

                                              <Folder className="size-3.5 text-amber-600 shrink-0" />

                                              {isSubEditing ? (
                                                <div
                                                  className="flex items-center gap-1 flex-1"
                                                  onClick={(e) => e.stopPropagation()}
                                                >
                                                  <input
                                                    autoFocus
                                                    type="text"
                                                    value={editingProcessName}
                                                    onChange={(e) => setEditingProcessName(e.target.value)}
                                                    onKeyDown={(e) => {
                                                      if (e.key === "Enter") handleSaveRename(sub.processId);
                                                      if (e.key === "Escape") setEditingProcessId(null);
                                                    }}
                                                    className="h-5 px-1 text-xs rounded border border-amber-500 bg-[var(--surface)] text-[var(--foreground)] w-full"
                                                  />
                                                  <button
                                                    onClick={() => handleSaveRename(sub.processId)}
                                                    className="p-0.5 text-emerald-600 hover:text-emerald-700"
                                                  >
                                                    <Check className="size-3.5" />
                                                  </button>
                                                  <button
                                                    onClick={() => setEditingProcessId(null)}
                                                    className="p-0.5 text-slate-400 hover:text-slate-600"
                                                  >
                                                    <X className="size-3.5" />
                                                  </button>
                                                </div>
                                              ) : (
                                                <span className="truncate">{sub.processName}</span>
                                              )}

                                              {isSubSelected && (
                                                <span className="ml-1 px-1 py-0.2 rounded text-[9px] font-extrabold bg-amber-500 text-white">
                                                  배치대상
                                                </span>
                                              )}
                                            </div>

                                            {!isSubEditing && (
                                              <div className={`${isSubSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"} flex items-center gap-0.5 ml-2`}>
                                                <button
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleStartRename(sub);
                                                  }}
                                                  className="p-1 rounded hover:bg-slate-200 text-slate-600"
                                                  title="폴더명 변경"
                                                >
                                                  <Edit2 className="size-3" />
                                                </button>
                                                <button
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleReorderProcess(sub.processId, "UP");
                                                  }}
                                                  className="p-1 rounded hover:bg-slate-200 text-slate-600"
                                                  title="위로 이동"
                                                >
                                                  <ArrowUp className="size-3" />
                                                </button>
                                                <button
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleReorderProcess(sub.processId, "DOWN");
                                                  }}
                                                  className="p-1 rounded hover:bg-slate-200 text-slate-600"
                                                  title="아래로 이동"
                                                >
                                                  <ArrowDown className="size-3" />
                                                </button>
                                                <button
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleDeleteProcess(sub);
                                                  }}
                                                  className="p-1 rounded hover:bg-red-100 text-red-600"
                                                  title="삭제"
                                                >
                                                  <Trash2 className="size-3" />
                                                </button>
                                              </div>
                                            )}
                                          </div>

                                          {/* 서브 프로세스 내 화면들 */}
                                          {isSubExpanded && (
                                            <div className="pl-4 border-l border-amber-200 ml-2 space-y-0.5">
                                              {subProgs.map((prog) => {
                                                const isProgSelected =
                                                  selectedTreeItem?.type === "PROGRAM" && selectedTreeItem.menuId === prog.menuId;
                                                return (
                                                  <div
                                                    key={`prog-${prog.menuId}`}
                                                    onClick={() =>
                                                      setSelectedTreeItem({
                                                        type: "PROGRAM",
                                                        functionId: fn.functionId,
                                                        processId: sub.processId,
                                                        menuId: prog.menuId,
                                                        programId: prog.programId,
                                                        name: prog.programName,
                                                      })
                                                    }
                                                    className={`group flex items-center justify-between py-0.5 px-2 rounded cursor-pointer text-[11px] ${
                                                      isProgSelected
                                                        ? "bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-bold border border-blue-300"
                                                        : "hover:bg-[var(--surface-soft)] text-emerald-700 dark:text-emerald-400"
                                                    }`}
                                                  >
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                      <FileText className="size-3 text-emerald-600 shrink-0" />
                                                      <span className="truncate">{prog.programName}</span>
                                                    </div>

                                                    <div className={`${isProgSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"} flex items-center gap-0.5 shrink-0`}>
                                                      <button
                                                        onClick={(e) => {
                                                          e.stopPropagation();
                                                          handleReorderProgram(prog.menuId, "UP");
                                                        }}
                                                        className="p-0.5 rounded hover:bg-blue-200/60 hover:text-blue-700"
                                                        title="위로 이동"
                                                      >
                                                        <ArrowUp className="size-3" />
                                                      </button>
                                                      <button
                                                        onClick={(e) => {
                                                          e.stopPropagation();
                                                          handleReorderProgram(prog.menuId, "DOWN");
                                                        }}
                                                        className="p-0.5 rounded hover:bg-blue-200/60 hover:text-blue-700"
                                                        title="아래로 이동"
                                                      >
                                                        <ArrowDown className="size-3" />
                                                      </button>
                                                      <button
                                                        onClick={(e) => {
                                                          e.stopPropagation();
                                                          handleDetachProgram(prog.menuId);
                                                        }}
                                                        className="p-0.5 rounded hover:bg-red-100 hover:text-red-600"
                                                        title="메뉴에서 제외"
                                                      >
                                                        <X className="size-3 text-red-500" />
                                                      </button>
                                                    </div>
                                                  </div>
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
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* 중앙 (3/12): 셔틀 컨트롤 및 프로그램 검색 */}
        <div className="lg:col-span-3 flex flex-col gap-2">
          {/* 배치 대상 위치 / 선택된 화면 안내 카드 */}
          {selectedTreeItem?.type === "PROCESS" ? (
            <div className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50/80 dark:bg-amber-950/30 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <FolderCheck className="size-4 text-amber-600" />
                  배치 대상 폴더
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-200 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200">
                  {selectedTreeItem.name}
                </span>
              </div>
              <div className="text-[11px] text-amber-700/90 dark:text-amber-400 mt-1">
                우측 카탈로그에서 화면을 더블클릭하거나 아래 <b>[← 할당]</b> 버튼을 누르면 즉시 배치됩니다.
              </div>
            </div>
          ) : selectedTreeItem?.type === "PROGRAM" ? (
            <div className="p-2.5 rounded-lg border border-blue-300 dark:border-blue-700/60 bg-blue-50/80 dark:bg-blue-950/30 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-blue-800 dark:text-blue-300 flex items-center gap-1.5 shrink-0">
                  <FileText className="size-4 text-blue-600" />
                  선택된 화면
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-200 dark:bg-blue-900/60 text-blue-900 dark:text-blue-200 truncate">
                  {selectedTreeItem.name}
                </span>
              </div>
              <div className="text-[11px] text-blue-700/90 dark:text-blue-400 mt-1">
                아래 <b>[▲ 위로]</b> / <b>[▼ 아래로]</b> 버튼으로 폴더 내 표시 순서를 조정할 수 있습니다.
              </div>
            </div>
          ) : (
            <div className="p-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)]/50 text-xs text-[var(--muted)]">
              좌측 메뉴 계층 구조에서 화면을 등록할 <b>프로세스 폴더</b> 또는 순서를 조정할 <b>화면</b>을 클릭하세요.
            </div>
          )}

          {/* 셔틀 및 순서 이동 버튼 바 */}
          <div className="flex flex-col gap-1.5 p-2 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)]/60">
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={() => handleAssignProgram()}
                disabled={!selectedSearchPgm || !selectedTreeItem || selectedTreeItem.type !== "PROCESS"}
                className="flex-1 py-1.5 px-2 rounded bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-30 disabled:hover:bg-blue-600 text-xs font-bold shadow-xs cursor-pointer flex items-center justify-center gap-1 transition-all"
                title="선택된 프로세스 폴더에 프로그램 등록"
              >
                <ArrowLeft className="size-3.5" />
                <span>← 할당 (배치)</span>
              </button>

              <button
                onClick={() => handleDetachProgram()}
                disabled={!selectedTreeItem || selectedTreeItem.type !== "PROGRAM"}
                className="py-1.5 px-3 rounded bg-[var(--surface)] border border-[var(--line)] hover:border-red-500 hover:text-red-500 disabled:opacity-30 text-xs font-bold shadow-xs cursor-pointer flex items-center justify-center gap-1 transition-all"
                title="선택된 프로그램을 메뉴에서 제외"
              >
                <span>해제 →</span>
                <ArrowRight className="size-3.5" />
              </button>
            </div>

            {/* 선택된 화면 또는 프로세스 폴더 순서 조정 버튼 */}
            <div className="flex items-center justify-center gap-2 pt-1 border-t border-[var(--line)]/60">
              <button
                onClick={() => {
                  if (selectedTreeItem?.type === "PROGRAM" && selectedTreeItem.menuId) {
                    handleReorderProgram(selectedTreeItem.menuId, "UP");
                  } else if (selectedTreeItem?.type === "PROCESS" && selectedTreeItem.processId) {
                    handleReorderProcess(selectedTreeItem.processId, "UP");
                  }
                }}
                disabled={!selectedTreeItem || (selectedTreeItem.type !== "PROGRAM" && selectedTreeItem.type !== "PROCESS")}
                className="flex-1 py-1.5 px-2 rounded bg-[var(--surface)] border border-[var(--line)] hover:border-blue-500 hover:text-blue-600 disabled:opacity-30 text-xs font-bold shadow-xs cursor-pointer flex items-center justify-center gap-1 transition-all"
                title="선택한 메뉴 또는 폴더를 위로 이동"
              >
                <ArrowUp className="size-3.5" />
                <span>▲ 위로 이동</span>
              </button>

              <button
                onClick={() => {
                  if (selectedTreeItem?.type === "PROGRAM" && selectedTreeItem.menuId) {
                    handleReorderProgram(selectedTreeItem.menuId, "DOWN");
                  } else if (selectedTreeItem?.type === "PROCESS" && selectedTreeItem.processId) {
                    handleReorderProcess(selectedTreeItem.processId, "DOWN");
                  }
                }}
                disabled={!selectedTreeItem || (selectedTreeItem.type !== "PROGRAM" && selectedTreeItem.type !== "PROCESS")}
                className="flex-1 py-1.5 px-2 rounded bg-[var(--surface)] border border-[var(--line)] hover:border-blue-500 hover:text-blue-600 disabled:opacity-30 text-xs font-bold shadow-xs cursor-pointer flex items-center justify-center gap-1 transition-all"
                title="선택한 메뉴 또는 폴더를 아래로 이동"
              >
                <ArrowDown className="size-3.5" />
                <span>▼ 아래로 이동</span>
              </button>
            </div>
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
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearchPrograms()}
                  placeholder="화면명, 코드 검색..."
                  className="flex-1 h-7 px-2 rounded border border-[var(--line)] bg-[var(--surface-soft)] text-xs focus:outline-none focus:border-[var(--brand)]"
                />
                <button
                  onClick={handleSearchPrograms}
                  disabled={isPending}
                  className="h-7 px-2.5 rounded bg-[var(--surface-soft)] border border-[var(--line)] hover:border-[var(--brand)] text-[var(--foreground)] font-bold text-xs cursor-pointer"
                >
                  검색
                </button>
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-[var(--muted)]">
                  <input
                    type="checkbox"
                    checked={unassignedOnly}
                    onChange={(e) => setUnassignedOnly(e.target.checked)}
                    className="size-3.5 accent-blue-600"
                  />
                  <span>미배치 화면만</span>
                </label>
              </div>
            </div>
          </div>

          {/* 프로그램 검색 결과 그리드 */}
          <div className="flex-1 rounded-lg border border-[var(--line)] flex flex-col overflow-hidden max-h-[350px] bg-[var(--surface)]">
            <div className="bg-[var(--surface-soft)] px-3 py-1.5 border-b border-[var(--line)] text-[11px] font-bold text-[var(--muted)] flex justify-between">
              <span>화면 코드</span>
              <span>화면명</span>
            </div>
            <div className="overflow-y-auto flex-1 divide-y divide-[var(--line)]">
              {searchResults.length === 0 ? (
                <div className="p-5 text-center text-xs text-[var(--muted)]">
                  검색조건을 입력 후 [검색]을 누르거나 우측 카탈로그를 확인하세요.
                </div>
              ) : (
                searchResults.map((item) => {
                  const isSelected = selectedSearchPgm?.programId === item.programId;
                  return (
                    <div
                      key={item.programId}
                      onClick={() => setSelectedSearchPgm(item)}
                      onDoubleClick={() => handleAssignProgram(item)}
                      className={`flex items-center justify-between px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-blue-100 dark:bg-blue-900/40 text-blue-700 font-bold"
                          : "hover:bg-[var(--surface-soft)]"
                      }`}
                    >
                      <span className="font-mono text-[11px] truncate max-w-[100px]">{item.programCode}</span>
                      <div className="flex flex-col text-right truncate max-w-[130px]">
                        <span className="truncate font-semibold">{item.programName}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* 우측 (4/12): 시스템 프로그램 마스터 탐색기 트리 */}
        <div className="lg:col-span-4 rounded-lg border border-[var(--line)] flex flex-col overflow-hidden bg-[var(--surface)]">
          <div className="bg-[var(--surface-soft)] px-3 py-2 border-b border-[var(--line)] text-xs font-bold text-[var(--foreground)] flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Layers className="size-4 text-purple-600" />
              <span>DUKSAN Portal 화면 자산 카탈로그</span>
            </div>
            <span className="text-[11px] font-normal text-[var(--muted)]">더블클릭 시 바로 배치</span>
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
                            onDoubleClick={() => handleAssignProgram(pgm)}
                            className={`group flex items-center justify-between py-1 px-1.5 rounded cursor-pointer text-xs transition-colors ${
                              isPgmSelected
                                ? "bg-purple-100 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200 font-bold border border-purple-300"
                                : "hover:bg-[var(--surface-soft)] text-[var(--foreground)]"
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              <FileText className="size-3 text-purple-600 shrink-0" />
                              <span className="truncate">{pgm.programName}</span>
                            </div>

                            <div className="flex items-center gap-1">
                              <span className="font-mono text-[9px] text-[var(--muted)] truncate max-w-[80px]">
                                {pgm.path}
                              </span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleAssignProgram(pgm);
                                }}
                                className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer"
                                title="현재 선택된 프로세스에 배치"
                              >
                                + 배치
                              </button>
                            </div>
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

      {/* 새 폴더(프로세스) 추가 모달 다이얼로그 */}
      {addFolderModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl bg-[var(--surface)] border border-[var(--line)] shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2">
                <FolderPlus className="size-5 text-amber-500" />
                <h3 className="font-bold text-sm text-[var(--foreground)]">새 메뉴 프로세스(폴더) 추가</h3>
              </div>
              <button
                onClick={() => setAddFolderModal((prev) => ({ ...prev, isOpen: false }))}
                className="text-[var(--muted)] hover:text-[var(--foreground)]"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-[var(--foreground)]">
                  소속 메뉴기능 (대분류)
                </label>
                <select
                  value={addFolderModal.functionId}
                  onChange={(e) =>
                    setAddFolderModal((prev) => ({
                      ...prev,
                      functionId: e.target.value,
                      parentProcessId: null,
                    }))
                  }
                  className="w-full h-8 px-2.5 rounded border border-[var(--line)] bg-[var(--surface-soft)] font-bold text-blue-600 focus:outline-none focus:border-[var(--brand)]"
                >
                  {functions.map((fn) => (
                    <option key={fn.functionId} value={fn.functionId}>
                      {fn.functionName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1 text-[var(--foreground)]">
                  상위 프로세스 (상위 폴더)
                </label>
                <select
                  value={addFolderModal.parentProcessId || ""}
                  onChange={(e) =>
                    setAddFolderModal((prev) => ({
                      ...prev,
                      parentProcessId: e.target.value || null,
                    }))
                  }
                  className="w-full h-8 px-2.5 rounded border border-[var(--line)] bg-[var(--surface-soft)] text-[var(--foreground)] focus:outline-none focus:border-[var(--brand)]"
                >
                  <option value="">(최상위 루트 프로세스로 생성)</option>
                  {processes
                    .filter((p) => p.functionId === addFolderModal.functionId)
                    .map((p) => (
                      <option key={p.processId} value={p.processId}>
                        └ {p.processName}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1 text-[var(--foreground)]">
                  새 프로세스(폴더)명 <span className="text-red-500">*</span>
                </label>
                <input
                  autoFocus
                  type="text"
                  value={addFolderModal.processName}
                  onChange={(e) => setAddFolderModal((prev) => ({ ...prev, processName: e.target.value }))}
                  onKeyDown={(e) => e.key === "Enter" && handleSubmitAddFolder()}
                  placeholder="예: OLAP 분석, 견적관리, 실적분석 등"
                  className="w-full h-8 px-2.5 rounded border border-[var(--line)] bg-[var(--surface)] text-[var(--foreground)] focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--line)]">
              <button
                onClick={() => setAddFolderModal((prev) => ({ ...prev, isOpen: false }))}
                className="px-3 py-1.5 text-xs font-semibold rounded border border-[var(--line)] hover:bg-[var(--surface-soft)] cursor-pointer"
              >
                취소
              </button>
              <button
                onClick={handleSubmitAddFolder}
                className="px-4 py-1.5 text-xs font-bold rounded bg-amber-500 hover:bg-amber-600 text-white shadow-xs cursor-pointer"
              >
                폴더 생성
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 새 대메뉴(기능) 추가 모달 다이얼로그 */}
      {addFuncModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-xl bg-[var(--surface)] border border-[var(--line)] shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2">
                <Plus className="size-5 text-purple-600" />
                <h3 className="font-bold text-sm text-[var(--foreground)]">새 메뉴기능 (대메뉴) 추가</h3>
              </div>
              <button
                onClick={() => setAddFuncModal({ isOpen: false, functionName: "" })}
                className="text-[var(--muted)] hover:text-[var(--foreground)]"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-[var(--foreground)]">
                  기능명 (대메뉴명) <span className="text-red-500">*</span>
                </label>
                <input
                  autoFocus
                  type="text"
                  value={addFuncModal.functionName}
                  onChange={(e) => setAddFuncModal((prev) => ({ ...prev, functionName: e.target.value }))}
                  onKeyDown={(e) => e.key === "Enter" && handleSubmitAddFunc()}
                  placeholder="예: 품질관리, 원가관리, 공통업무 등"
                  className="w-full h-8 px-2.5 rounded border border-[var(--line)] bg-[var(--surface)] text-[var(--foreground)] focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--line)]">
              <button
                onClick={() => setAddFuncModal({ isOpen: false, functionName: "" })}
                className="px-3 py-1.5 text-xs font-semibold rounded border border-[var(--line)] hover:bg-[var(--surface-soft)] cursor-pointer"
              >
                취소
              </button>
              <button
                onClick={handleSubmitAddFunc}
                className="px-4 py-1.5 text-xs font-bold rounded bg-purple-600 hover:bg-purple-700 text-white shadow-xs cursor-pointer"
              >
                기능 추가
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
