"use client";

import { useMemo, useState, useTransition } from "react";
import {
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  FolderPlus,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  deleteHrJobNode,
  importHrJobNodesPaste,
  saveHrJobLevelConfigs,
  saveHrJobNode,
  type HrTaxonomyBoardDto,
} from "@/app/actions/hr/hr-taxonomy-actions";
import {
  getLevelLabel,
  MAX_JOB_LEVEL,
  parseTaxonomyPasteRows,
  type HrJobNodeDto,
  type JobLevelConfigDto,
} from "@/lib/hr-taxonomy";
import { DIFFICULTY_RUBRIC } from "@/lib/job-survey";
import { normalizeKey } from "@/lib/worklog-parse";
import { showConfirm } from "@/components/ui/confirm-modal";
import { cn } from "@/lib/utils";
import { Card, dangerButton, field, Labeled, plainButton, primaryButton, th } from "./hr-shared";

type EditTarget =
  | { mode: "edit"; nodeId: number }
  | { mode: "create"; parentId: number | null };

const LEVEL_BADGE_COLORS: Record<number, string> = {
  1: "bg-indigo-100 text-indigo-800 border-indigo-200",
  2: "bg-sky-100 text-sky-800 border-sky-200",
  3: "bg-emerald-100 text-emerald-800 border-emerald-200",
};

function levelBadgeClass(levelNo: number): string {
  return LEVEL_BADGE_COLORS[levelNo] ?? "bg-violet-100 text-violet-800 border-violet-200";
}

export function HrTaxonomyTreePanel({
  board,
  selectedNodeId,
  onSelectNode,
  onJumpToGrant,
  onChanged,
  notify,
}: {
  board: HrTaxonomyBoardDto;
  selectedNodeId: number | null;
  onSelectNode: (nodeId: number | null) => void;
  onJumpToGrant: (nodeId: number) => void;
  onChanged: () => void;
  notify: (msg: string) => void;
}) {
  const editableSet = useMemo(() => new Set(board.me.editableNodeIds), [board.me.editableNodeIds]);
  const [query, setQuery] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set());
  const [target, setTarget] = useState<EditTarget | null>(() =>
    selectedNodeId !== null
      ? { mode: "edit", nodeId: selectedNodeId }
      : board.nodes[0]
        ? { mode: "edit", nodeId: board.nodes[0].nodeId }
        : null
  );
  const [showPaste, setShowPaste] = useState(false);
  const [showLevelModal, setShowLevelModal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const nodeById = useMemo(() => new Map(board.nodes.map((n) => [n.nodeId, n])), [board.nodes]);
  const childrenMap = useMemo(() => {
    const map = new Map<number | null, HrJobNodeDto[]>();
    for (const n of board.nodes) {
      if (!showInactive && !n.isActive) continue;
      const list = map.get(n.parentId) ?? [];
      list.push(n);
      map.set(n.parentId, list);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          a.sortOrder - b.sortOrder ||
          a.nodeName.localeCompare(b.nodeName, "ko") ||
          a.nodeId - b.nodeId
      );
    }
    return map;
  }, [board.nodes, showInactive]);

  const q = normalizeKey(query);
  const matchedTreeIds = useMemo(() => {
    if (!q) return null;
    const keep = new Set<number>();
    for (const n of board.nodes) {
      if (!showInactive && !n.isActive) continue;
      if (normalizeKey(`${n.nodeName} ${n.nodeCode} ${n.description} ${n.pathNames}`).includes(q)) {
        let cur: HrJobNodeDto | undefined = n;
        while (cur) {
          keep.add(cur.nodeId);
          cur = cur.parentId !== null ? nodeById.get(cur.parentId) : undefined;
        }
      }
    }
    return keep;
  }, [board.nodes, nodeById, q, showInactive]);

  const effectiveTarget: EditTarget | null = useMemo(() => {
    if (target?.mode === "create") return target;
    if (target?.mode === "edit" && nodeById.has(target.nodeId)) return target;
    if (selectedNodeId !== null && nodeById.has(selectedNodeId)) return { mode: "edit", nodeId: selectedNodeId };
    return board.nodes[0] ? { mode: "edit", nodeId: board.nodes[0].nodeId } : null;
  }, [target, selectedNodeId, nodeById, board.nodes]);

  const currentEditNode =
    effectiveTarget?.mode === "edit" ? (nodeById.get(effectiveTarget.nodeId) ?? null) : null;
  const currentParentNode =
    effectiveTarget?.mode === "create"
      ? effectiveTarget.parentId !== null
        ? (nodeById.get(effectiveTarget.parentId) ?? null)
        : null
      : currentEditNode?.parentId !== null && currentEditNode?.parentId !== undefined
        ? (nodeById.get(currentEditNode.parentId) ?? null)
        : null;

  const activeLevelNo =
    effectiveTarget?.mode === "create"
      ? (currentParentNode ? currentParentNode.levelNo + 1 : 1)
      : (currentEditNode?.levelNo ?? 1);

  const canEditCurrent =
    effectiveTarget?.mode === "create"
      ? effectiveTarget.parentId === null
        ? board.me.isFullManager
        : board.me.isFullManager || editableSet.has(effectiveTarget.parentId)
      : currentEditNode
        ? board.me.isFullManager || editableSet.has(currentEditNode.nodeId)
        : false;

  const [formKey, setFormKey] = useState("");
  const computedKey =
    effectiveTarget?.mode === "create"
      ? `create:${effectiveTarget.parentId ?? "root"}`
      : `edit:${currentEditNode?.nodeId ?? "none"}:${currentEditNode?.nodeName ?? ""}:${currentEditNode?.description ?? ""}:${currentEditNode?.sortOrder ?? 1}:${currentEditNode?.isActive ?? true}:${currentEditNode?.defaultDifficulty ?? ""}`;

  const [nodeName, setNodeName] = useState("");
  const [nodeCode, setNodeCode] = useState("");
  const [description, setDescription] = useState("");
  const [sortOrder, setSortOrder] = useState("1");
  const [defaultDifficulty, setDefaultDifficulty] = useState<string>("");
  const [isActive, setIsActive] = useState(true);

  if (formKey !== computedKey) {
    setFormKey(computedKey);
    setError(null);
    if (effectiveTarget?.mode === "create") {
      const siblings = childrenMap.get(effectiveTarget.parentId) ?? [];
      setNodeName("");
      setNodeCode("");
      setDescription("");
      setSortOrder(String(siblings.length + 1));
      setDefaultDifficulty("");
      setIsActive(true);
    } else if (currentEditNode) {
      setNodeName(currentEditNode.nodeName);
      setNodeCode(currentEditNode.nodeCode);
      setDescription(currentEditNode.description);
      setSortOrder(String(currentEditNode.sortOrder));
      setDefaultDifficulty(
        currentEditNode.defaultDifficulty !== null ? String(currentEditNode.defaultDifficulty) : ""
      );
      setIsActive(currentEditNode.isActive);
    }
  }

  const pickNode = (nodeId: number) => {
    setTarget({ mode: "edit", nodeId });
    onSelectNode(nodeId);
  };

  const startCreate = (parentId: number | null) => {
    if (parentId !== null) {
      const p = nodeById.get(parentId);
      if (p && p.levelNo >= MAX_JOB_LEVEL) {
        setError(`최대 L${MAX_JOB_LEVEL}(10단계)까지만 하위 직무를 만들 수 있습니다.`);
        return;
      }
      setCollapsed((prev) => {
        const next = new Set(prev);
        next.delete(parentId);
        return next;
      });
    }
    setTarget({ mode: "create", parentId });
  };

  const handleSave = () => {
    if (!effectiveTarget) return;
    setError(null);
    startTransition(async () => {
      const res = await saveHrJobNode({
        nodeId: effectiveTarget.mode === "edit" ? effectiveTarget.nodeId : null,
        parentId:
          effectiveTarget.mode === "create"
            ? effectiveTarget.parentId
            : (currentEditNode?.parentId ?? null),
        nodeCode: effectiveTarget.mode === "create" ? nodeCode : undefined,
        nodeName,
        description,
        defaultDifficulty: defaultDifficulty ? Number(defaultDifficulty) : null,
        sortOrder: Number(sortOrder) || 1,
        isActive,
      });
      if (!res.success) {
        setError(res.error);
        return;
      }
      notify(effectiveTarget.mode === "create" ? "신규 직무를 등록했습니다." : "직무 정보를 저장했습니다.");
      setTarget({ mode: "edit", nodeId: res.nodeId });
      onSelectNode(res.nodeId);
      onChanged();
    });
  };

  const handleDelete = async () => {
    if (!currentEditNode) return;
    const ok = await showConfirm({
      title: "직무 삭제",
      message: `'${currentEditNode.pathNames}' 직무를 삭제하시겠습니까?`,
      confirmText: "삭제",
      variant: "danger",
    });
    if (!ok) return;
    setError(null);
    startTransition(async () => {
      const res = await deleteHrJobNode({ nodeId: currentEditNode.nodeId });
      if (!res.success) {
        setError(res.error);
        return;
      }
      notify("직무를 삭제했습니다.");
      const fallbackId = currentEditNode.parentId ?? board.nodes[0]?.nodeId ?? null;
      setTarget(fallbackId !== null ? { mode: "edit", nodeId: fallbackId } : null);
      onSelectNode(fallbackId);
      onChanged();
    });
  };

  const renderTreeNodes = (parentId: number | null, depth: number) => {
    const items = (childrenMap.get(parentId) ?? []).filter(
      (n) => !matchedTreeIds || matchedTreeIds.has(n.nodeId)
    );
    if (items.length === 0) return null;

    return (
      <ul className={cn("space-y-0.5", depth > 0 && "ml-3.5 border-l border-slate-200 pl-2")}>
        {items.map((n) => {
          const kids = (childrenMap.get(n.nodeId) ?? []).filter(
            (c) => !matchedTreeIds || matchedTreeIds.has(c.nodeId)
          );
          const hasKids = kids.length > 0;
          const isOpen = Boolean(q) || !collapsed.has(n.nodeId);
          const isSelected =
            effectiveTarget?.mode === "edit" && effectiveTarget.nodeId === n.nodeId;
          const isOwnerEditable = board.me.isFullManager || editableSet.has(n.nodeId);
          const usedCount = board.taskUsageByCode[n.nodeCode] ?? 0;

          return (
            <li key={n.nodeId}>
              <div
                className={cn(
                  "group flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs transition-colors",
                  isSelected
                    ? "bg-indigo-50 text-indigo-900 font-semibold"
                    : "text-slate-700 hover:bg-slate-100",
                  !n.isActive && "opacity-55"
                )}
              >
                <button
                  type="button"
                  disabled={!hasKids}
                  aria-label={isOpen ? "접기" : "펼치기"}
                  onClick={() =>
                    setCollapsed((prev) => {
                      const next = new Set(prev);
                      if (!next.delete(n.nodeId)) next.add(n.nodeId);
                      return next;
                    })
                  }
                  className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200 disabled:opacity-0 cursor-pointer"
                >
                  {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => pickNode(n.nodeId)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer"
                >
                  <span
                    className={cn(
                      "shrink-0 rounded border px-1 py-0.2 text-[10px] font-bold",
                      levelBadgeClass(n.levelNo)
                    )}
                  >
                    L{n.levelNo}
                  </span>
                  <span className="truncate">{n.nodeName}</span>
                  {!n.isActive && (
                    <span className="shrink-0 rounded bg-slate-200 px-1 text-[10px] text-slate-600">
                      중지
                    </span>
                  )}
                </button>
                {usedCount > 0 && (
                  <span
                    title={`연결된 업무 ${usedCount}건`}
                    className="shrink-0 text-[10px] text-slate-400"
                  >
                    {usedCount}
                  </span>
                )}
                {isOwnerEditable && n.levelNo < MAX_JOB_LEVEL && (
                  <button
                    type="button"
                    title={`하위 L${n.levelNo + 1}(${getLevelLabel(n.levelNo + 1, board.levelConfigs)}) 추가`}
                    onClick={() => startCreate(n.nodeId)}
                    className="shrink-0 opacity-0 group-hover:opacity-100 focus:opacity-100 rounded p-0.5 text-indigo-600 hover:bg-indigo-100 cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                  </button>
                )}
              </div>
              {hasKids && isOpen && renderTreeNodes(n.nodeId, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  };

  const directChildren = currentEditNode ? (childrenMap.get(currentEditNode.nodeId) ?? []) : [];
  const activeNodeGrants = currentEditNode
    ? board.grants.filter((g) => g.isActive && g.nodeId === currentEditNode.nodeId)
    : [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-3 p-3 items-start">
      {/* 좌측: L1 ~ L10 직무 트리 탐색기 */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-100 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-slate-900">
              직무 분류 트리{" "}
              <span className="font-normal text-slate-500">
                (L1~L{Math.max(3, ...board.nodes.map((n) => n.levelNo))} / 최대 L{MAX_JOB_LEVEL})
              </span>
            </h2>
            {board.me.isFullManager && (
              <button
                type="button"
                onClick={() => setShowLevelModal((v) => !v)}
                title="L1~L10 레벨 명칭 설정"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <Settings2 className="size-3" /> 레벨명
              </button>
            )}
          </div>

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="업무, 단위, 구분, 설명 검색"
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
            <div className="flex flex-wrap gap-1.5">
              {board.me.isFullManager && (
                <button
                  type="button"
                  onClick={() => startCreate(null)}
                  className={plainButton}
                >
                  <FolderPlus className="size-3.5 text-indigo-600" />+ L1({getLevelLabel(1, board.levelConfigs)})
                </button>
              )}
              {(board.me.isFullManager || board.me.isDelegatedOwner) && (
                <button
                  type="button"
                  onClick={() => setShowPaste((v) => !v)}
                  className={plainButton}
                >
                  <ClipboardPaste className="size-3.5 text-emerald-600" /> 엑셀 일괄등록
                </button>
              )}
            </div>
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="rounded border-slate-300"
              />
              중지 포함
            </label>
          </div>
        </div>

        <div className="max-h-[68vh] overflow-y-auto p-2">
          {renderTreeNodes(null, 0) ?? (
            <p className="px-3 py-8 text-center text-xs text-slate-500">
              조건에 맞는 직무가 없습니다.
            </p>
          )}
        </div>
      </section>

      {/* 우측: 레벨명 설정 / 엑셀 일괄 붙여넣기 / 선택 직무 상세 및 하위 직무 관리 */}
      <div className="space-y-3 min-w-0">
        {showLevelModal && board.me.isFullManager && (
          <LevelConfigEditor
            configs={board.levelConfigs}
            onClose={() => setShowLevelModal(false)}
            onSaved={() => {
              setShowLevelModal(false);
              notify("레벨 명칭(L1~L10)을 저장했습니다.");
              onChanged();
            }}
          />
        )}

        {showPaste && (
          <BulkPastePanel
            levelConfigs={board.levelConfigs}
            onClose={() => setShowPaste(false)}
            onImported={(msg) => {
              setShowPaste(false);
              notify(msg);
              onChanged();
            }}
          />
        )}

        {effectiveTarget ? (
          <Card
            title={
              effectiveTarget.mode === "create"
                ? `신규 L${activeLevelNo} (${getLevelLabel(activeLevelNo, board.levelConfigs)}) 직무 등록`
                : `L${activeLevelNo} (${getLevelLabel(activeLevelNo, board.levelConfigs)}) 직무 상세 설정`
            }
            right={
              currentEditNode && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onJumpToGrant(currentEditNode.nodeId)}
                    className={plainButton}
                  >
                    <ShieldCheck className="size-3.5 text-indigo-600" /> 부서·TF 권한 부여 ({activeNodeGrants.length})
                  </button>
                  {canEditCurrent && currentEditNode.levelNo < MAX_JOB_LEVEL && (
                    <button
                      type="button"
                      onClick={() => startCreate(currentEditNode.nodeId)}
                      className={plainButton}
                    >
                      <Plus className="size-3.5 text-indigo-600" /> 하위 L{currentEditNode.levelNo + 1}(
                      {getLevelLabel(currentEditNode.levelNo + 1, board.levelConfigs)}) 추가
                    </button>
                  )}
                </div>
              )
            }
          >
            <div className="space-y-3">
              {/* 상위 직무 경로 표시 */}
              <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700">
                <span className="font-semibold text-slate-500 mr-2">직무 위치:</span>
                {currentParentNode ? (
                  <span className="font-semibold text-slate-900">
                    {currentParentNode.pathNames}
                    <span className="mx-1.5 text-slate-400">›</span>
                    <span className="text-indigo-700">
                      {nodeName || `(새 L${activeLevelNo} ${getLevelLabel(activeLevelNo, board.levelConfigs)})`}
                    </span>
                  </span>
                ) : (
                  <span className="font-semibold text-indigo-700">
                    최상위 L1 ({getLevelLabel(1, board.levelConfigs)}) — {nodeName || "새 업무"}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <Labeled
                  label={`L${activeLevelNo} ${getLevelLabel(activeLevelNo, board.levelConfigs)} 명칭 *`}
                  className="md:col-span-2"
                >
                  {(id) => (
                    <input
                      id={id}
                      readOnly={!canEditCurrent}
                      value={nodeName}
                      onChange={(e) => setNodeName(e.target.value)}
                      placeholder={
                        activeLevelNo === 1
                          ? "예: IT, 영업, 구매, 생산, 실제원가"
                          : activeLevelNo === 2
                            ? "예: 하드웨어운용, 소프트웨어개발"
                            : "예: KSYSTEM, 그룹웨어, WMS"
                      }
                      className={cn(field, "font-semibold")}
                    />
                  )}
                </Labeled>

                <Labeled label="직무 코드 (비우면 자동생성)">
                  {(id) => (
                    <input
                      id={id}
                      readOnly={effectiveTarget.mode === "edit" || !canEditCurrent}
                      value={nodeCode}
                      onChange={(e) => setNodeCode(e.target.value)}
                      placeholder="자동 발급"
                      className={cn(field, effectiveTarget.mode === "edit" && "bg-slate-100 text-slate-500")}
                    />
                  )}
                </Labeled>

                <div className="grid grid-cols-2 gap-2">
                  <Labeled label="정렬 순서">
                    {(id) => (
                      <input
                        id={id}
                        type="number"
                        readOnly={!canEditCurrent}
                        value={sortOrder}
                        onChange={(e) => setSortOrder(e.target.value)}
                        className={field}
                      />
                    )}
                  </Labeled>
                  <Labeled label="기준 난이도">
                    {(id) => (
                      <select
                        id={id}
                        disabled={!canEditCurrent}
                        value={defaultDifficulty}
                        onChange={(e) => setDefaultDifficulty(e.target.value)}
                        className={field}
                      >
                        <option value="">미지정</option>
                        {DIFFICULTY_RUBRIC.map((d) => (
                          <option key={d.level} value={d.level}>
                            {d.level}점 ({d.shortLabel})
                          </option>
                        ))}
                      </select>
                    )}
                  </Labeled>
                </div>
              </div>

              <Labeled label="직무에 대한 설명 (업무 범위 · 산출물 · 입력 기준 안내)">
                {(id) => (
                  <textarea
                    id={id}
                    rows={3}
                    readOnly={!canEditCurrent}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="이 직무(업무/단위/구분)에서 수행하는 구체적인 역할과 업무일지·직무조사 작성 기준을 적어 주세요."
                    className={cn(field, "resize-y leading-relaxed")}
                  />
                )}
              </Labeled>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEditCurrent}
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  사용 중 (끄면 과거 업무일지·평가 기록은 유지되고 신규 입력 목록에서만 숨겨집니다)
                </label>

                {canEditCurrent ? (
                  <div className="flex items-center gap-2">
                    {effectiveTarget.mode === "edit" && currentEditNode && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={handleDelete}
                        className={dangerButton}
                      >
                        <Trash2 className="size-3.5" /> 삭제
                      </button>
                    )}
                    {effectiveTarget.mode === "create" && (
                      <button
                        type="button"
                        onClick={() =>
                          setTarget(
                            currentParentNode
                              ? { mode: "edit", nodeId: currentParentNode.nodeId }
                              : board.nodes[0]
                                ? { mode: "edit", nodeId: board.nodes[0].nodeId }
                                : null
                          )
                        }
                        className={plainButton}
                      >
                        취소
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isPending || !nodeName.trim()}
                      onClick={handleSave}
                      className={primaryButton}
                    >
                      {isPending
                        ? "저장 중..."
                        : effectiveTarget.mode === "create"
                          ? "직무 등록"
                          : "변경사항 저장"}
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">
                    열람 전용 (인사 담당자 또는 해당 직무의 위임 오너만 편집할 수 있습니다)
                  </span>
                )}
              </div>

              {error && (
                <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {error}
                </p>
              )}
            </div>
          </Card>
        ) : (
          <Card title="직무를 선택하거나 새로 등록하세요">
            <p className="text-xs text-slate-600">
              왼쪽 트리에서 직무를 선택하거나 <strong>+ L1({getLevelLabel(1, board.levelConfigs)})</strong> 버튼으로 최상위 업무부터 등록해 주세요.
            </p>
          </Card>
        )}

        {/* 선택한 직무의 하위 레벨(L{n+1}) 직무 목록 표 */}
        {currentEditNode && (
          <Card
            title={`'${currentEditNode.nodeName}' 하위 L${currentEditNode.levelNo + 1} (${getLevelLabel(
              currentEditNode.levelNo + 1,
              board.levelConfigs
            )}) 목록 (${directChildren.length}건)`}
            right={
              canEditCurrent &&
              currentEditNode.levelNo < MAX_JOB_LEVEL && (
                <button
                  type="button"
                  onClick={() => startCreate(currentEditNode.nodeId)}
                  className={plainButton}
                >
                  <Plus className="size-3.5 text-indigo-600" />+ 하위 L{currentEditNode.levelNo + 1} 추가
                </button>
              )
            }
          >
            {directChildren.length === 0 ? (
              <p className="text-xs text-slate-500">
                등록된 하위 직무가 없습니다. 현재 단계(L{currentEditNode.levelNo})를 최종 입력 단위로 쓰거나, 필요하면 최대 L{MAX_JOB_LEVEL}까지 하위 직무를 추가할 수 있습니다.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200">
                      <th className={th}>레벨</th>
                      <th className={th}>명칭</th>
                      <th className={th}>직무에 대한 설명</th>
                      <th className={th}>하위 수</th>
                      <th className={th}>일지 건수</th>
                      <th className={th}>상태</th>
                    </tr>
                  </thead>
                  <tbody>
                    {directChildren.map((child) => {
                      const subCount = board.nodes.filter((x) => x.parentId === child.nodeId).length;
                      const usage = board.taskUsageByCode[child.nodeCode] ?? 0;
                      return (
                        <tr
                          key={child.nodeId}
                          onClick={() => pickNode(child.nodeId)}
                          className="border-b border-slate-100 hover:bg-indigo-50/50 cursor-pointer"
                        >
                          <td className="px-2 py-1.5 whitespace-nowrap">
                            <span className={cn("rounded border px-1.5 py-0.5 text-[10px] font-bold", levelBadgeClass(child.levelNo))}>
                              L{child.levelNo}
                            </span>
                          </td>
                          <td className="px-2 py-1.5 font-semibold text-slate-900 whitespace-nowrap">
                            {child.nodeName}
                          </td>
                          <td className="px-2 py-1.5 text-slate-600 max-w-md truncate">
                            {child.description || <span className="text-slate-400">-</span>}
                          </td>
                          <td className="px-2 py-1.5 text-slate-600 whitespace-nowrap">{subCount}개</td>
                          <td className="px-2 py-1.5 text-slate-600 whitespace-nowrap">{usage}건</td>
                          <td className="px-2 py-1.5 whitespace-nowrap">
                            {child.isActive ? (
                              <span className="text-emerald-700 font-semibold">사용</span>
                            ) : (
                              <span className="text-slate-400">중지</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

function LevelConfigEditor({
  configs,
  onClose,
  onSaved,
}: {
  configs: readonly JobLevelConfigDto[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<JobLevelConfigDto[]>(() => configs.map((c) => ({ ...c })));
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <Card
      title="직무 계층 레벨 명칭 설정 (L1 ~ L10 확장 대응)"
      right={
        <button type="button" onClick={onClose} className="text-xs font-semibold text-slate-500 hover:underline cursor-pointer">
          닫기
        </button>
      }
    >
      <p className="mb-2.5 text-xs text-slate-600">
        기본값은 <strong>L1 업무 · L2 단위 · L3 구분</strong>이며, 향후 L4~L10까지 확장할 때 각 단계의 호칭을 자유롭게 지정할 수 있습니다.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {draft.map((c, idx) => (
          <Labeled key={c.levelNo} label={`L${c.levelNo} 명칭`}>
            {(id) => (
              <input
                id={id}
                value={c.levelName}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, levelName: e.target.value } : item))
                  )
                }
                className={field}
              />
            )}
          </Labeled>
        ))}
      </div>
      {error && <p className="mt-2 text-xs font-semibold text-rose-700">{error}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={plainButton}>
          취소
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              const res = await saveHrJobLevelConfigs({ configs: draft });
              if (!res.success) setError(res.error);
              else onSaved();
            })
          }
          className={primaryButton}
        >
          {isPending ? "저장 중..." : "레벨 명칭 저장"}
        </button>
      </div>
    </Card>
  );
}

function BulkPastePanel({
  levelConfigs,
  onClose,
  onImported,
}: {
  levelConfigs: readonly JobLevelConfigDto[];
  onClose: () => void;
  onImported: (msg: string) => void;
}) {
  const [depth, setDepth] = useState(3);
  const [rawText, setRawText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const preview = useMemo(() => parseTaxonomyPasteRows(rawText, depth), [rawText, depth]);
  const colHeaders = Array.from({ length: depth }, (_, i) => `L${i + 1}(${getLevelLabel(i + 1, levelConfigs)})`);

  return (
    <Card
      title="엑셀 직무 표 일괄 붙여넣기 (L1 ~ L10 가변 깊이 지원)"
      right={
        <button type="button" onClick={onClose} className="text-xs font-semibold text-slate-500 hover:underline cursor-pointer">
          닫기
        </button>
      }
    >
      <div className="space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            직무 계층 열 개수:
            <select
              value={depth}
              onChange={(e) => setDepth(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
            >
              {Array.from({ length: MAX_JOB_LEVEL }, (_, i) => i + 1).map((lv) => (
                <option key={lv} value={lv}>
                  L1 ~ L{lv} ({lv}단계 + 마지막 열 설명)
                </option>
              ))}
            </select>
          </label>
          <span className="text-slate-500">
            열 순서: <strong>{colHeaders.join(" ⇥ ")} ⇥ 직무 설명</strong>
          </span>
        </div>

        <textarea
          rows={5}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={`엑셀에서 복사해 붙여넣으세요. 예시:\nIT\t소프트웨어개발\tKSYSTEM\tERP 화면·SP 개발 및 유지보수\nIT\t소프트웨어개발\tWMS\t창고관리시스템 운영 및 연동\n실제원가\t원가결산·검증\t월별실제원가결산\t월별 제조원가 마감 및 단가 검증`}
          className={cn(field, "font-mono text-xs")}
        />

        {preview.length > 0 && (
          <p className="text-indigo-700 font-semibold">
            인식된 직무 행: {preview.length}건 (이미 있는 직무는 유지·설명만 갱신하고 없는 하위 직무만 자동 생성합니다)
          </p>
        )}
        {error && <p className="font-semibold text-rose-700">{error}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={plainButton}>
            취소
          </button>
          <button
            type="button"
            disabled={isPending || preview.length === 0}
            onClick={() => {
              setError(null);
              startTransition(async () => {
                const res = await importHrJobNodesPaste({ rawText, levelColumnCount: depth });
                if (!res.success) setError(res.error);
                else onImported(`직무 일괄 반영 완료 (신규 ${res.createdCount}건, 설명 갱신 ${res.updatedCount}건)`);
              });
            }}
            className={primaryButton}
          >
            {isPending ? "등록 중..." : `${preview.length}행 일괄 등록`}
          </button>
        </div>
      </div>
    </Card>
  );
}
