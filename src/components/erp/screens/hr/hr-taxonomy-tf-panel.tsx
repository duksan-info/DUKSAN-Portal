"use client";

import { useMemo, useState, useTransition } from "react";
import { Plus, Users, X } from "lucide-react";
import { saveHrTfOrg, type HrTaxonomyBoardDto } from "@/app/actions/hr/hr-taxonomy-actions";
import type { HrTfOrgDto } from "@/lib/hr-taxonomy";
import { normalizeKey } from "@/lib/worklog-parse";
import { cn } from "@/lib/utils";
import { Card, field, Labeled, plainButton, primaryButton } from "./hr-shared";

export function HrTaxonomyTfPanel({
  board,
  onChanged,
  notify,
}: {
  board: HrTaxonomyBoardDto;
  onChanged: () => void;
  notify: (msg: string) => void;
}) {
  const [selectedTfId, setSelectedTfId] = useState<number | "NEW">(
    board.tfOrgs[0]?.tfId ?? "NEW"
  );
  const currentTf: HrTfOrgDto | null =
    selectedTfId === "NEW"
      ? null
      : (board.tfOrgs.find((t) => t.tfId === selectedTfId) ?? null);

  const [formKey, setFormKey] = useState("");
  const computedKey = currentTf
    ? `tf:${currentTf.tfId}:${currentTf.tfName}:${currentTf.isActive}:${currentTf.members.length}`
    : "tf:new";

  const [tfName, setTfName] = useState("");
  const [description, setDescription] = useState("");
  const [leaderUserId, setLeaderUserId] = useState("");
  const [validFrom, setValidFrom] = useState("");
  const [validTo, setValidTo] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [empSearch, setEmpSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (formKey !== computedKey) {
    setFormKey(computedKey);
    setError(null);
    if (currentTf) {
      setTfName(currentTf.tfName);
      setDescription(currentTf.description);
      setLeaderUserId(currentTf.leaderUserId ?? "");
      setValidFrom(currentTf.validFrom ?? "");
      setValidTo(currentTf.validTo ?? "");
      setIsActive(currentTf.isActive);
      setMemberIds(currentTf.members.map((m) => m.userId));
    } else {
      setTfName("");
      setDescription("");
      setLeaderUserId("");
      setValidFrom("");
      setValidTo("");
      setIsActive(true);
      setMemberIds([]);
    }
  }

  const empById = useMemo(
    () => new Map(board.employees.map((e) => [e.userId.toLowerCase(), e])),
    [board.employees]
  );

  const candidateEmps = useMemo(() => {
    const q = normalizeKey(empSearch);
    if (!q) return [];
    const chosen = new Set(memberIds.map((id) => id.toLowerCase()));
    return board.employees
      .filter(
        (e) =>
          !chosen.has(e.userId.toLowerCase()) &&
          normalizeKey(`${e.name} ${e.deptName} ${e.userId} ${e.positionName}`).includes(q)
      )
      .slice(0, 10);
  }, [board.employees, empSearch, memberIds]);

  const tfGrants = currentTf
    ? board.grants.filter(
        (g) => g.isActive && g.targetType === "TF" && g.targetKey === String(currentTf.tfId)
      )
    : [];

  const handleSave = () => {
    setError(null);
    startTransition(async () => {
      const res = await saveHrTfOrg({
        tfId: currentTf ? currentTf.tfId : null,
        tfName,
        description,
        leaderUserId: leaderUserId || null,
        validFrom: validFrom || null,
        validTo: validTo || null,
        isActive,
        memberUserIds: memberIds,
      });
      if (!res.success) {
        setError(res.error);
        return;
      }
      notify(currentTf ? "TF 조직 정보를 수정했습니다." : "신규 TF 조직을 생성했습니다.");
      setSelectedTfId(res.tfId);
      onChanged();
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-3 p-3 items-start">
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 p-3">
          <h2 className="text-xs font-bold text-slate-900">
            사내 TF · 프로젝트 ({board.tfOrgs.length})
          </h2>
          {board.me.isFullManager && (
            <button
              type="button"
              onClick={() => setSelectedTfId("NEW")}
              className={plainButton}
            >
              <Plus className="size-3.5 text-indigo-600" /> TF 신설
            </button>
          )}
        </div>
        <ul className="p-2 space-y-1 max-h-[60vh] overflow-y-auto text-xs">
          {board.tfOrgs.map((tf) => {
            const on = selectedTfId === tf.tfId;
            return (
              <li key={tf.tfId}>
                <button
                  type="button"
                  onClick={() => setSelectedTfId(tf.tfId)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left cursor-pointer",
                    on ? "bg-indigo-50 text-indigo-900 font-semibold" : "hover:bg-slate-100 text-slate-700",
                    !tf.isActive && "opacity-55"
                  )}
                >
                  <span className="truncate">
                    <Users className="inline size-3.5 mr-1.5 text-indigo-600 -mt-0.5" />
                    {tf.tfName}
                  </span>
                  <span className="shrink-0 text-[11px] text-slate-500">
                    {tf.members.length}명
                  </span>
                </button>
              </li>
            );
          })}
          {board.tfOrgs.length === 0 && (
            <li className="py-6 text-center text-xs text-slate-500">
              등록된 사내 TF가 없습니다. 신설 TF를 만들면 부서처럼 직무 권한을 부여하거나 이관받을 수 있습니다.
            </li>
          )}
        </ul>
      </section>

      <Card
        title={currentTf ? `[TF] ${currentTf.tfName} 설정 및 구성원 배정` : "신규 사내 TF · 프로젝트 조직 생성"}
      >
        <div className="space-y-3 text-xs">
          <p className="text-slate-600">
            영림원 ERP 조직도에 정식 부서가 만들어지기 전이라도 사내 TF·프로젝트팀을 생성해 인원을 배정하고, <strong>[부서 · TF 권한 부여 및 이관]</strong> 탭에서 직무 권한을 부여하거나 기존 부서로부터 이관받을 수 있습니다.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <Labeled label="TF / 프로젝트 조직명 *" className="md:col-span-2">
              {(id) => (
                <input
                  id={id}
                  readOnly={!board.me.isFullManager}
                  value={tfName}
                  onChange={(e) => setTfName(e.target.value)}
                  placeholder="예: 실제원가 고도화 TF, 차세대 ERP 추진 TF"
                  className={cn(field, "font-semibold")}
                />
              )}
            </Labeled>

            <Labeled label="TF장 (책임자)">
              {(id) => (
                <select
                  id={id}
                  disabled={!board.me.isFullManager}
                  value={leaderUserId}
                  onChange={(e) => {
                    const uid = e.target.value;
                    setLeaderUserId(uid);
                    if (uid && !memberIds.some((m) => m.toLowerCase() === uid.toLowerCase())) {
                      setMemberIds((prev) => [uid, ...prev]);
                    }
                  }}
                  className={field}
                >
                  <option value="">미지정</option>
                  {board.employees.map((e) => (
                    <option key={e.userId} value={e.userId}>
                      {e.name} ({e.deptName})
                    </option>
                  ))}
                </select>
              )}
            </Labeled>

            <div className="grid grid-cols-2 gap-2">
              <Labeled label="시작일">
                {(id) => (
                  <input
                    id={id}
                    type="date"
                    readOnly={!board.me.isFullManager}
                    value={validFrom}
                    onChange={(e) => setValidFrom(e.target.value)}
                    className={field}
                  />
                )}
              </Labeled>
              <Labeled label="종료일">
                {(id) => (
                  <input
                    id={id}
                    type="date"
                    readOnly={!board.me.isFullManager}
                    value={validTo}
                    onChange={(e) => setValidTo(e.target.value)}
                    className={field}
                  />
                )}
              </Labeled>
            </div>
          </div>

          <Labeled label="TF 설립 목적 및 업무 범위 설명">
            {(id) => (
              <input
                id={id}
                readOnly={!board.me.isFullManager}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="TF 활동 목적, 주관 과제 및 참여 부서 설명"
                className={field}
              />
            )}
          </Labeled>

          {/* TF 구성원 검색·배정 */}
          <div className="space-y-2">
            <span className="block font-semibold text-slate-700">
              TF 소속 구성원 ({memberIds.length}명)
            </span>
            {board.me.isFullManager && (
              <div className="relative max-w-md">
                <input
                  type="search"
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  placeholder="이름, 부서, 사번으로 검색해 TF 구성원 추가"
                  className={field}
                />
                {candidateEmps.length > 0 && (
                  <ul className="mt-1 rounded-lg border border-slate-200 bg-white shadow-md max-h-44 overflow-y-auto divide-y divide-slate-100">
                    {candidateEmps.map((e) => (
                      <li key={e.userId}>
                        <button
                          type="button"
                          onClick={() => {
                            setMemberIds((prev) => [...prev, e.userId]);
                            setEmpSearch("");
                          }}
                          className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-indigo-50 cursor-pointer"
                        >
                          <span className="font-semibold text-slate-900">
                            {e.name} {e.positionName}
                          </span>
                          <span className="text-slate-500">
                            {e.deptName} ({e.userId})
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 min-h-12">
              {memberIds.map((uid) => {
                const emp = empById.get(uid.toLowerCase());
                const isLeader = leaderUserId && leaderUserId.toLowerCase() === uid.toLowerCase();
                return (
                  <span
                    key={uid}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
                      isLeader
                        ? "border-amber-300 bg-amber-50 text-amber-900"
                        : "border-slate-300 bg-white text-slate-800"
                    )}
                  >
                    {isLeader && <span className="text-[10px] font-bold text-amber-700">[TF장]</span>}
                    {emp ? `${emp.name} (${emp.deptName})` : uid}
                    {board.me.isFullManager && (
                      <button
                        type="button"
                        onClick={() => setMemberIds((prev) => prev.filter((x) => x !== uid))}
                        aria-label="제외"
                        className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="size-3" />
                      </button>
                    )}
                  </span>
                );
              })}
              {memberIds.length === 0 && (
                <span className="text-slate-400">배정된 구성원이 없습니다.</span>
              )}
            </div>
          </div>

          {currentTf && tfGrants.length > 0 && (
            <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-2.5">
              <p className="font-semibold text-indigo-900 mb-1">
                이 TF에 부여된 직무 권한 ({tfGrants.length}건)
              </p>
              <ul className="list-disc pl-5 text-indigo-800 space-y-0.5">
                {tfGrants.map((g) => (
                  <li key={g.grantId}>{g.nodePathNames}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                disabled={!board.me.isFullManager}
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-slate-300"
              />
              TF 운영 활성 (해산된 TF는 체크 해제 시 이력만 남고 권한이 중지됩니다)
            </label>

            {board.me.isFullManager && (
              <button
                type="button"
                disabled={isPending || !tfName.trim()}
                onClick={handleSave}
                className={primaryButton}
              >
                {isPending ? "저장 중..." : currentTf ? "TF 정보 저장" : "TF 신설 완료"}
              </button>
            )}
          </div>

          {error && (
            <p role="alert" className="font-semibold text-rose-700">
              {error}
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}
