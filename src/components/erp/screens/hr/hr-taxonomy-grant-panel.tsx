"use client";

import { useMemo, useState, useTransition } from "react";
import { ArrowRightLeft, Copy, ShieldCheck, Trash2, UserCheck } from "lucide-react";
import {
  revokeHrJobGrant,
  saveHrJobGrant,
  transferOrCopyHrJobGrants,
  type HrTaxonomyBoardDto,
} from "@/app/actions/hr/hr-taxonomy-actions";
import {
  getLevelLabel,
  type HrJobGrantRole,
  type HrJobGrantTargetType,
} from "@/lib/hr-taxonomy";
import { normalizeKey } from "@/lib/worklog-parse";
import { showConfirm } from "@/components/ui/confirm-modal";
import { cn } from "@/lib/utils";
import { Card, field, Labeled, plainButton, primaryButton, th } from "./hr-shared";

function todayIsoLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const TARGET_TYPE_LABELS: Record<HrJobGrantTargetType, string> = {
  DEPT: "ERP 부서",
  TF: "사내 TF·프로젝트",
  USER: "개인 담당자",
};

export function HrTaxonomyGrantPanel({
  board,
  preselectedNodeId,
  onOpenTfTab,
  onChanged,
  notify,
}: {
  board: HrTaxonomyBoardDto;
  preselectedNodeId: number | null;
  onOpenTfTab: () => void;
  onChanged: () => void;
  notify: (msg: string) => void;
}) {
  const editableSet = useMemo(() => new Set(board.me.editableNodeIds), [board.me.editableNodeIds]);
  const canGrantAny = board.me.isFullManager || board.me.isDelegatedOwner;

  // 권한 부여 폼 상태
  const [pickedNodeIds, setPickedNodeIds] = useState<number[]>(() =>
    preselectedNodeId !== null ? [preselectedNodeId] : []
  );
  const [prevPreselected, setPrevPreselected] = useState<number | null>(preselectedNodeId);
  if (preselectedNodeId !== prevPreselected) {
    setPrevPreselected(preselectedNodeId);
    if (preselectedNodeId !== null && !pickedNodeIds.includes(preselectedNodeId)) {
      setPickedNodeIds([preselectedNodeId]);
    }
  }

  const [nodeFilter, setNodeFilter] = useState("");
  const [levelFilter, setLevelFilter] = useState<number | "ALL">(1);
  const [targetType, setTargetType] = useState<HrJobGrantTargetType>("DEPT");
  const [targetKey, setTargetKey] = useState("");
  const [grantRole, setGrantRole] = useState<HrJobGrantRole>("USE");
  const [includeChildren, setIncludeChildren] = useState(true);
  const [effectiveFrom, setEffectiveFrom] = useState(todayIsoLocal);
  const [effectiveTo, setEffectiveTo] = useState("");
  const [note, setNote] = useState("");
  const [grantError, setGrantError] = useState<string | null>(null);

  // 부서·TF 신설 시 권한 이관/복사 상태
  const [transferMode, setTransferMode] = useState<"TRANSFER" | "COPY">("TRANSFER");
  const [sourceFilterKey, setSourceFilterKey] = useState<string>("");
  const [selectedGrantIds, setSelectedGrantIds] = useState<ReadonlySet<number>>(new Set());
  const [toTargetType, setToTargetType] = useState<HrJobGrantTargetType>("DEPT");
  const [toTargetKey, setToTargetKey] = useState("");
  const [transferDate, setTransferDate] = useState(todayIsoLocal);
  const [transferReason, setTransferReason] = useState("");
  const [transferError, setTransferError] = useState<string | null>(null);

  // 권한 목록 조회 필터
  const [listSearch, setListSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | "USE" | "OWNER">("ALL");
  const [showHistory, setShowHistory] = useState(false);

  const [isPending, startTransition] = useTransition();

  const manageableNodes = useMemo(
    () =>
      board.nodes.filter(
        (n) => n.isActive && (board.me.isFullManager || editableSet.has(n.nodeId))
      ),
    [board.nodes, board.me.isFullManager, editableSet]
  );

  const filteredSelectableNodes = useMemo(() => {
    const q = normalizeKey(nodeFilter);
    return manageableNodes.filter((n) => {
      if (levelFilter !== "ALL" && n.levelNo !== levelFilter) return false;
      if (!q) return true;
      return normalizeKey(`${n.pathNames} ${n.nodeCode} ${n.description}`).includes(q);
    });
  }, [manageableNodes, nodeFilter, levelFilter]);

  const targetOptions = useMemo(() => {
    if (targetType === "DEPT") {
      return board.departments.map((d) => ({
        key: String(d.deptSeq),
        label: `${d.deptName} (${d.memberCount}명)`,
      }));
    }
    if (targetType === "TF") {
      return board.tfOrgs
        .filter((t) => t.isActive)
        .map((t) => ({
          key: String(t.tfId),
          label: `[TF] ${t.tfName} (${t.members.length}명)`,
        }));
    }
    return board.employees.map((e) => ({
      key: e.userId,
      label: `${e.name} ${e.positionName ? `${e.positionName} ` : ""}· ${e.deptName} (${e.userId})`,
    }));
  }, [targetType, board.departments, board.tfOrgs, board.employees]);

  const destTargetOptions = useMemo(() => {
    if (toTargetType === "DEPT") {
      return board.departments.map((d) => ({
        key: String(d.deptSeq),
        label: `${d.deptName} (${d.memberCount}명)`,
      }));
    }
    if (toTargetType === "TF") {
      return board.tfOrgs
        .filter((t) => t.isActive)
        .map((t) => ({
          key: String(t.tfId),
          label: `[TF] ${t.tfName} (${t.members.length}명)`,
        }));
    }
    return board.employees.map((e) => ({
      key: e.userId,
      label: `${e.name} ${e.positionName ? `${e.positionName} ` : ""}· ${e.deptName} (${e.userId})`,
    }));
  }, [toTargetType, board.departments, board.tfOrgs, board.employees]);

  // 현재 활성 권한을 보유한 원본 조직(부서/TF/개인) 묶음 목록
  const activeManageableGrants = useMemo(
    () =>
      board.grants.filter(
        (g) => g.isActive && (board.me.isFullManager || editableSet.has(g.nodeId))
      ),
    [board.grants, board.me.isFullManager, editableSet]
  );

  const sourceHolders = useMemo(() => {
    const map = new Map<string, { key: string; label: string; type: HrJobGrantTargetType; count: number }>();
    for (const g of activeManageableGrants) {
      const composite = `${g.targetType}:${g.targetKey}`;
      const prev = map.get(composite);
      if (prev) prev.count += 1;
      else map.set(composite, { key: composite, label: `[${TARGET_TYPE_LABELS[g.targetType]}] ${g.targetLabel}`, type: g.targetType, count: 1 });
    }
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, "ko"));
  }, [activeManageableGrants]);

  const grantsOfSelectedSource = useMemo(() => {
    if (!sourceFilterKey) return [];
    return activeManageableGrants.filter((g) => `${g.targetType}:${g.targetKey}` === sourceFilterKey);
  }, [activeManageableGrants, sourceFilterKey]);

  const displayedGrants = useMemo(() => {
    const q = normalizeKey(listSearch);
    return board.grants.filter((g) => {
      if (!showHistory && !g.isActive) return false;
      if (roleFilter !== "ALL" && g.grantRole !== roleFilter) return false;
      if (!q) return true;
      return normalizeKey(`${g.targetLabel} ${g.nodePathNames} ${g.note}`).includes(q);
    });
  }, [board.grants, showHistory, roleFilter, listSearch]);

  const togglePickedNode = (nodeId: number) => {
    setPickedNodeIds((prev) =>
      prev.includes(nodeId) ? prev.filter((x) => x !== nodeId) : [...prev, nodeId]
    );
  };

  const handleGrantSubmit = () => {
    setGrantError(null);
    startTransition(async () => {
      const res = await saveHrJobGrant({
        nodeIds: pickedNodeIds,
        targetType,
        targetKey,
        grantRole: board.me.isFullManager ? grantRole : "USE",
        includeChildren,
        effectiveFrom,
        effectiveTo: effectiveTo || null,
        note,
      });
      if (!res.success) {
        setGrantError(res.error);
        return;
      }
      notify(
        grantRole === "OWNER"
          ? `직무 오너(위임 관리자) 권한 ${res.appliedCount}건을 부여했습니다.`
          : `직무 사용 권한 ${res.appliedCount}건을 부여했습니다.`
      );
      setNote("");
      onChanged();
    });
  };

  const handleRevoke = async (grantId: number, summary: string) => {
    const ok = await showConfirm({
      title: "직무 권한 회수",
      message: `${summary}\n이 권한을 회수(종료)하시겠습니까? (과거 작성된 업무일지·평가 기록은 그대로 보존됩니다)`,
      confirmText: "권한 회수",
      variant: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await revokeHrJobGrant({ grantId });
      if (!res.success) setGrantError(res.error);
      else {
        notify("직무 권한을 회수했습니다.");
        onChanged();
      }
    });
  };

  const handleTransferSubmit = () => {
    setTransferError(null);
    startTransition(async () => {
      const res = await transferOrCopyHrJobGrants({
        mode: transferMode,
        grantIds: [...selectedGrantIds],
        toTargetType,
        toTargetKey,
        effectiveDate: transferDate,
        reason: transferReason,
      });
      if (!res.success) {
        setTransferError(res.error);
        return;
      }
      notify(
        transferMode === "TRANSFER"
          ? `직무 권한 ${res.processedCount}건을 새 조직/담당자로 이관했습니다.`
          : `직무 권한 ${res.processedCount}건을 대상 조직/담당자에게 복사 부여했습니다.`
      );
      setSelectedGrantIds(new Set());
      setTransferReason("");
      onChanged();
    });
  };

  return (
    <div className="space-y-3 p-3">
      {canGrantAny && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">
          {/* 1. 부서 · TF · 직무오너 권한 부여 */}
          <Card
            title="1. 직무 권한 부여 및 직무 오너(현업 책임자) 위임"
            right={
              board.me.isFullManager && (
                <button type="button" onClick={onOpenTfTab} className={plainButton}>
                  + 신설 TF 조직 만들기
                </button>
              )
            }
          >
            <div className="space-y-3 text-xs">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <span className="font-semibold text-slate-700">
                    부여할 직무 선택 ({pickedNodeIds.length}개 선택됨)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={levelFilter}
                      onChange={(e) =>
                        setLevelFilter(e.target.value === "ALL" ? "ALL" : Number(e.target.value))
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    >
                      <option value="ALL">전체 레벨</option>
                      {[1, 2, 3, 4, 5].map((lv) => (
                        <option key={lv} value={lv}>
                          L{lv} ({getLevelLabel(lv, board.levelConfigs)})만
                        </option>
                      ))}
                    </select>
                    <input
                      type="search"
                      value={nodeFilter}
                      onChange={(e) => setNodeFilter(e.target.value)}
                      placeholder="직무 검색"
                      className="w-36 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                  </div>
                </div>
                <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1">
                  {filteredSelectableNodes.map((n) => {
                    const checked = pickedNodeIds.includes(n.nodeId);
                    return (
                      <label
                        key={n.nodeId}
                        className={cn(
                          "flex items-center gap-2 rounded px-2 py-1 cursor-pointer",
                          checked ? "bg-indigo-50 text-indigo-900 font-semibold" : "hover:bg-white"
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePickedNode(n.nodeId)}
                          className="rounded border-slate-300"
                        />
                        <span className="rounded bg-white border border-slate-200 px-1 text-[10px] font-bold text-slate-600">
                          L{n.levelNo}
                        </span>
                        <span className="truncate">{n.pathNames}</span>
                      </label>
                    );
                  })}
                  {filteredSelectableNodes.length === 0 && (
                    <p className="py-3 text-center text-slate-500">일치하는 직무가 없습니다.</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <Labeled label="대상 구분">
                  {(id) => (
                    <select
                      id={id}
                      value={targetType}
                      onChange={(e) => {
                        const nextType = e.target.value as HrJobGrantTargetType;
                        setTargetType(nextType);
                        setTargetKey("");
                        if (nextType !== "USER" && grantRole === "OWNER") {
                          setGrantRole("USE");
                        }
                      }}
                      className={field}
                    >
                      <option value="DEPT">ERP 정식 부서</option>
                      <option value="TF">사내 TF · 프로젝트</option>
                      <option value="USER">개인 담당자 (직무오너/겸직)</option>
                    </select>
                  )}
                </Labeled>

                <Labeled label="권한 부여 대상 *" className="sm:col-span-2">
                  {(id) => (
                    <select
                      id={id}
                      value={targetKey}
                      onChange={(e) => setTargetKey(e.target.value)}
                      className={field}
                    >
                      <option value="">대상을 선택하세요</option>
                      {targetOptions.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  )}
                </Labeled>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <Labeled label="권한 종류">
                  {(id) => (
                    <select
                      id={id}
                      disabled={!board.me.isFullManager}
                      value={board.me.isFullManager ? grantRole : "USE"}
                      onChange={(e) => setGrantRole(e.target.value as HrJobGrantRole)}
                      className={field}
                    >
                      <option value="USE">실무 수행·입력 권한 (USE)</option>
                      {board.me.isFullManager && (
                        <option value="OWNER">직무 오너 위임 (하위관리·권한부여)</option>
                      )}
                    </select>
                  )}
                </Labeled>

                <Labeled label="효력 시작일">
                  {(id) => (
                    <input
                      id={id}
                      type="date"
                      value={effectiveFrom}
                      onChange={(e) => setEffectiveFrom(e.target.value)}
                      className={field}
                    />
                  )}
                </Labeled>

                <Labeled label="종료일 (상시면 비움)">
                  {(id) => (
                    <input
                      id={id}
                      type="date"
                      value={effectiveTo}
                      onChange={(e) => setEffectiveTo(e.target.value)}
                      className={field}
                    />
                  )}
                </Labeled>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeChildren}
                    onChange={(e) => setIncludeChildren(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  하위 세부 직무(L2~L10)까지 모두 포함하여 허용
                </label>
              </div>

              <Labeled label="부여 사유 / 비고">
                {(id) => (
                  <input
                    id={id}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="예: 실제원가 결산 담당 오너 위임 / 영업1팀 기본 직무 배정"
                    className={field}
                  />
                )}
              </Labeled>

              {grantError && (
                <p role="alert" className="font-semibold text-rose-700">
                  {grantError}
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isPending || pickedNodeIds.length === 0 || !targetKey}
                  onClick={handleGrantSubmit}
                  className={primaryButton}
                >
                  <ShieldCheck className="size-3.5" />
                  {isPending ? "반영 중..." : "직무 권한 부여"}
                </button>
              </div>
            </div>
          </Card>

          {/* 2. 부서 신설 · TF 발족 시 직무 권한 이관 / 복사 */}
          <Card title="2. 부서 신설 · TF 발족 시 직무 권한 이관 / 복사">
            <div className="space-y-3 text-xs">
              <p className="text-slate-600 leading-relaxed">
                조직개편으로 부서가 신설되거나 TF가 꾸려졌을 때, 기존 부서·담당자의 직무 권한을 <strong>새 부서/TF로 이관(기존 종료)</strong>하거나 <strong>공동 수행하도록 복사</strong>합니다. 과거에 작성된 업무일지·평가 기록은 그대로 보존됩니다.
              </p>

              <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden bg-white">
                <button
                  type="button"
                  onClick={() => setTransferMode("TRANSFER")}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold cursor-pointer",
                    transferMode === "TRANSFER"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-700 hover:bg-slate-50"
                  )}
                >
                  <ArrowRightLeft className="size-3.5" /> 권한 이관 (기존 권한 종료 + 신규 부여)
                </button>
                <button
                  type="button"
                  onClick={() => setTransferMode("COPY")}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold border-l border-slate-200 cursor-pointer",
                    transferMode === "COPY"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-700 hover:bg-slate-50"
                  )}
                >
                  <Copy className="size-3.5" /> 권한 복사 (기존 유지 + TF·겸직 추가)
                </button>
              </div>

              <Labeled label="현재 권한을 가진 원본 부서 · TF · 담당자 선택">
                {(id) => (
                  <select
                    id={id}
                    value={sourceFilterKey}
                    onChange={(e) => {
                      const nextKey = e.target.value;
                      setSourceFilterKey(nextKey);
                      const autoIds = activeManageableGrants
                        .filter((g) => `${g.targetType}:${g.targetKey}` === nextKey)
                        .map((g) => g.grantId);
                      setSelectedGrantIds(new Set(autoIds));
                    }}
                    className={field}
                  >
                    <option value="">원본 조직/담당자를 선택하세요</option>
                    {sourceHolders.map((h) => (
                      <option key={h.key} value={h.key}>
                        {h.label} — 보유 직무 {h.count}건
                      </option>
                    ))}
                  </select>
                )}
              </Labeled>

              {sourceFilterKey && (
                <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1">
                  {grantsOfSelectedSource.map((g) => {
                    const checked = selectedGrantIds.has(g.grantId);
                    return (
                      <label
                        key={g.grantId}
                        className="flex items-center justify-between gap-2 rounded px-2 py-1 hover:bg-white cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedGrantIds((prev) => {
                                const next = new Set(prev);
                                if (!next.delete(g.grantId)) next.add(g.grantId);
                                return next;
                              })
                            }
                            className="rounded border-slate-300"
                          />
                          <span className="truncate font-semibold text-slate-800">
                            {g.nodePathNames}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold",
                            g.grantRole === "OWNER"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                          )}
                        >
                          {g.grantRole === "OWNER" ? "직무오너" : "사용권한"}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <Labeled label="넘겨받을 대상 구분">
                  {(id) => (
                    <select
                      id={id}
                      value={toTargetType}
                      onChange={(e) => {
                        setToTargetType(e.target.value as HrJobGrantTargetType);
                        setToTargetKey("");
                      }}
                      className={field}
                    >
                      <option value="DEPT">신설/이관 ERP 부서</option>
                      <option value="TF">신설 사내 TF · 프로젝트</option>
                      <option value="USER">개인 담당자</option>
                    </select>
                  )}
                </Labeled>

                <Labeled label="넘겨받을 부서 · TF · 담당자 *" className="sm:col-span-2">
                  {(id) => (
                    <select
                      id={id}
                      value={toTargetKey}
                      onChange={(e) => setToTargetKey(e.target.value)}
                      className={field}
                    >
                      <option value="">이관/복사 받을 대상을 선택하세요</option>
                      {destTargetOptions.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  )}
                </Labeled>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <Labeled label="이관 기준일">
                  {(id) => (
                    <input
                      id={id}
                      type="date"
                      value={transferDate}
                      onChange={(e) => setTransferDate(e.target.value)}
                      className={field}
                    />
                  )}
                </Labeled>
                <Labeled label="조직개편 · TF 이관 사유" className="sm:col-span-2">
                  {(id) => (
                    <input
                      id={id}
                      value={transferReason}
                      onChange={(e) => setTransferReason(e.target.value)}
                      placeholder="예: 2027년 상반기 원가혁신TF 발족에 따른 실제원가 직무 이관"
                      className={field}
                    />
                  )}
                </Labeled>
              </div>

              {transferError && (
                <p role="alert" className="font-semibold text-rose-700">
                  {transferError}
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isPending || selectedGrantIds.size === 0 || !toTargetKey}
                  onClick={handleTransferSubmit}
                  className={primaryButton}
                >
                  {transferMode === "TRANSFER" ? (
                    <>
                      <ArrowRightLeft className="size-3.5" /> 선택한 {selectedGrantIds.size}건 권한 이관 실행
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" /> 선택한 {selectedGrantIds.size}건 권한 복사 실행
                    </>
                  )}
                </button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* 3. 전체 직무 권한 부여 및 이관 현황표 */}
      <Card
        title={`부서 · TF · 직무오너 권한 현황 (${displayedGrants.length}건)`}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as "ALL" | "USE" | "OWNER")}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
            >
              <option value="ALL">전체 권한</option>
              <option value="USE">실무 수행(USE)</option>
              <option value="OWNER">직무 오너(OWNER)</option>
            </select>
            <input
              type="search"
              value={listSearch}
              onChange={(e) => setListSearch(e.target.value)}
              placeholder="부서, TF, 이름, 직무 검색"
              className="w-48 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
            />
            <label className="inline-flex items-center gap-1 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={showHistory}
                onChange={(e) => setShowHistory(e.target.checked)}
                className="rounded border-slate-300"
              />
              이관·종료 이력 포함
            </label>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200">
                <th className={th}>구분</th>
                <th className={th}>부서 / TF / 담당자</th>
                <th className={th}>허용 직무 경로 (L1 ~ Ln)</th>
                <th className={th}>권한 역할</th>
                <th className={th}>유효 기간</th>
                <th className={th}>이관·비고</th>
                <th className={th}>상태</th>
                <th className={th}>관리</th>
              </tr>
            </thead>
            <tbody>
              {displayedGrants.map((g) => {
                const canRevoke =
                  g.isActive &&
                  (board.me.isFullManager ||
                    (g.grantRole === "USE" && editableSet.has(g.nodeId)));
                return (
                  <tr
                    key={g.grantId}
                    className={cn(
                      "border-b border-slate-100 hover:bg-slate-50",
                      !g.isActive && "opacity-55"
                    )}
                  >
                    <td className="px-2 py-1.5 whitespace-nowrap text-slate-600">
                      {TARGET_TYPE_LABELS[g.targetType]}
                    </td>
                    <td className="px-2 py-1.5 font-semibold text-slate-900 whitespace-nowrap">
                      {g.targetLabel}
                    </td>
                    <td className="px-2 py-1.5 text-slate-800">
                      <span className="mr-1.5 rounded border border-slate-200 bg-slate-50 px-1 text-[10px] font-bold text-slate-600">
                        L{g.nodeLevelNo}
                      </span>
                      {g.nodePathNames}
                      {g.includeChildren && (
                        <span className="ml-1.5 text-[11px] text-indigo-600">(하위 포함)</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      {g.grantRole === "OWNER" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                          <UserCheck className="size-3" /> 직무 오너 (위임)
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          실무 입력 (USE)
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-slate-600">
                      {g.effectiveFrom || "상시"}
                      {g.effectiveTo ? ` ~ ${g.effectiveTo}` : ""}
                    </td>
                    <td className="px-2 py-1.5 text-slate-600 max-w-xs truncate" title={g.note}>
                      {g.note || "-"}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      {g.isActive ? (
                        <span className="font-semibold text-emerald-700">유효</span>
                      ) : (
                        <span className="text-slate-400">종료/이관됨</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      {canRevoke && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            handleRevoke(g.grantId, `[${g.targetLabel}] - ${g.nodePathNames}`)
                          }
                          className="inline-flex items-center gap-1 rounded border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="size-3" /> 회수
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {displayedGrants.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    표시할 직무 권한 내역이 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
