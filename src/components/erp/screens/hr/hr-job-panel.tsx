"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import {
  addHrJobDept,
  deleteHrJob,
  getHrJob,
  getHrSurvey,
  saveHrJob,
  type HrBoardDto,
  type SaveHrJobInput,
} from "@/app/actions/hr/hr-job-actions";
import { getHrTaxonomyBoard } from "@/app/actions/hr/hr-taxonomy-actions";
import type { HrJobNodeDto } from "@/lib/hr-taxonomy";
import { emptyJobSpec, type JobStatus, type JobTask, type Score1To5 } from "@/lib/job-survey";
import { summarizeFacts, summarizeUnits, type SurveyFact } from "@/lib/hr-eval";
import { normalizeKey } from "@/lib/worklog-parse";
import { showConfirm } from "@/components/ui/confirm-modal";
import { cn } from "@/lib/utils";
import { PurposeSections, SpecSection } from "./hr-profile-form";
import { SummaryLine, UnitTable } from "./hr-results";
import { Card, dangerButton, field, Labeled, plainButton, primaryButton, ScoreSelect, th } from "./hr-shared";

const EMPTY: SaveHrJobInput = {
  jobId: null,
  jobGroup: "",
  jobName: "",
  status: "초안",
  overview: "",
  purposes: [],
  spec: emptyJobSpec(),
  tasks: [],
  revNo: 0,
};
const taskKey = (t: Pick<JobTask, "unitWork" | "processDesc">) => normalizeKey(`${t.unitWork}|${t.processDesc}`);

/** 1단계: 직무. 직무분류체계의 단위직무마다 기준서를 하나씩 둡니다. */
export function HrJobPanel({
  board,
  facts,
  jobId,
  onDirty,
  onChanged,
  onOpenJob,
  onOpenDept,
  notify,
}: {
  board: HrBoardDto;
  facts: readonly SurveyFact[];
  /** null이면 새 직무 */
  jobId: number | null;
  onDirty: (dirty: boolean) => void;
  onChanged: () => void;
  onOpenJob: (jobId: number | null) => void;
  onOpenDept: (jobDeptId: number) => void;
  notify: (message: string) => void;
}) {
  const [form, setForm] = useState<SaveHrJobInput | null>(jobId === null ? EMPTY : null);
  const [taxonomyNodes, setTaxonomyNodes] = useState<HrJobNodeDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [reload, setReload] = useState(0);
  const readOnly = !board.isManager;

  useEffect(() => {
    if (readOnly) return;
    let cancelled = false;
    getHrTaxonomyBoard()
      .then((res) => {
        if (!cancelled && res.success) {
          setTaxonomyNodes(res.board.nodes.filter((n) => n.isActive));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [readOnly]);

  useEffect(() => {
    if (jobId === null) return;
    let cancelled = false;
    getHrJob({ jobId })
      .then((res) => {
        if (cancelled) return;
        if (res.success) setForm(res.job);
        else setError(res.error);
      })
      .catch(() => !cancelled && setError("기준서를 불러오지 못했습니다. 네트워크를 확인해 주세요."));
    return () => {
      cancelled = true;
    };
  }, [jobId, reload]);

  const jobFacts = useMemo(() => facts.filter((f) => f.jobId === jobId), [facts, jobId]);
  const depts = board.depts.filter((d) => d.jobId === jobId);
  const deptOptions = useMemo(() => {
    const used = new Set(board.depts.filter((d) => d.jobId === jobId).map((d) => d.deptSeq));
    return [...new Map(board.employees.map((e) => [e.deptSeq, e.deptName])).entries()].filter(([seq]) => !used.has(seq));
  }, [board.employees, board.depts, jobId]);
  const sources = board.assigns.filter((a) => a.jobId === jobId && a.status !== null);

  if (!form) {
    return <p className={`p-6 text-xs ${error ? "font-semibold text-rose-700" : "text-slate-500"}`}>{error ?? "불러오는 중입니다."}</p>;
  }

  const edit = (patch: Partial<SaveHrJobInput>) => {
    setForm({ ...form, ...patch });
    onDirty(true);
  };
  const setTask = (i: number, patch: Partial<JobTask>) => edit({ tasks: form.tasks.map((t, n) => (n === i ? { ...t, ...patch } : t)) });
  const units = [...new Set(form.tasks.map((t) => t.unitWork).filter(Boolean))];

  const save = () => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await saveHrJob(form);
        if (!res.success) return setError(res.error);
        onDirty(false);
        notify("기준서를 저장했습니다.");
        onChanged();
        if (jobId === null) onOpenJob(res.jobId);
        else setReload((n) => n + 1);
      } catch {
        setError("서버에 연결하지 못했습니다. 적은 내용은 화면에 남아 있습니다.");
      }
    });
  };
  const remove = async () => {
    if (jobId === null || !(await showConfirm({ title: "직무 삭제", message: `'${form.jobName}' 직무를 지울까요?`, confirmText: "삭제", variant: "danger" }))) return;
    startTransition(async () => {
      const res = await deleteHrJob({ jobId }).catch(() => null);
      if (!res?.success) return setError(res?.error ?? "서버에 연결하지 못했습니다.");
      onDirty(false);
      notify("직무를 지웠습니다.");
      onOpenJob(null);
      onChanged();
    });
  };
  /** 담당자가 쓴 조사표로 기준서를 채웁니다. 저장하기 전까지는 화면에만 있습니다. */
  const adopt = (assignId: number) => {
    setError(null);
    startTransition(async () => {
      const res = await getHrSurvey({ assignId, year: board.year }).catch(() => null);
      if (!res?.success) return setError(res?.error ?? "서버에 연결하지 못했습니다.");
      const s = res.survey;
      const known = new Set(form.tasks.map(taskKey));
      const added: JobTask[] = s.duties
        .filter((d) => !known.has(taskKey(d)))
        .map((d) => ({ taskId: null, unitWork: d.unitWork, processDesc: d.processDesc, difficulty: d.difficulty ?? 3, proficiency: 3 }));
      edit({
        overview: form.overview || s.overview,
        purposes: form.purposes.length > 0 ? form.purposes : s.purposes,
        spec: JSON.stringify(form.spec) === JSON.stringify(emptyJobSpec()) ? s.spec : form.spec,
        tasks: [...form.tasks, ...added],
      });
      notify(`${s.userName}님 조사표에서 기준에 없던 업무 ${added.length}건을 가져왔습니다. 확인하고 저장하세요.`);
    });
  };
  const addDept = (deptSeq: number) =>
    startTransition(async () => {
      if (jobId === null) return;
      const res = await addHrJobDept({ jobId, deptSeq }).catch(() => null);
      if (!res?.success) return setError(res?.error ?? "서버에 연결하지 못했습니다.");
      onChanged();
      onOpenDept(res.jobDeptId);
    });

  /** [직무 입력 설정(HR_0000)]에 등록된 L1/L2 직무와 하위 구분(L3~Ln)을 기준서로 바로 불러옵니다. */
  const adoptFromTaxonomy = (rootNodeId: number) => {
    const picked = taxonomyNodes.find((n) => n.nodeId === rootNodeId);
    if (!picked) return;
    const nodeById = new Map(taxonomyNodes.map((n) => [n.nodeId, n]));
    const topL1 = (() => {
      let cur: HrJobNodeDto | undefined = picked;
      while (cur?.parentId !== null && cur?.parentId !== undefined) {
        cur = nodeById.get(cur.parentId);
      }
      return cur;
    })();

    const descendants = taxonomyNodes.filter(
      (n) => n.nodeId !== picked.nodeId && n.pathIds.startsWith(picked.pathIds)
    );
    const hasChildSet = new Set(
      descendants.map((n) => n.parentId).filter((id): id is number => id !== null)
    );
    const leafNodes = descendants.filter((n) => !hasChildSet.has(n.nodeId));

    const known = new Set(form.tasks.map(taskKey));
    const added: JobTask[] = [];
    for (const leaf of leafNodes) {
      const parentOfLeaf = leaf.parentId !== null ? nodeById.get(leaf.parentId) : undefined;
      const unitWork =
        picked.levelNo === 1
          ? (parentOfLeaf && parentOfLeaf.nodeId !== picked.nodeId ? parentOfLeaf.nodeName : leaf.nodeName)
          : picked.nodeName;
      const processDesc = leaf.description
        ? `${leaf.nodeName} — ${leaf.description}`.slice(0, 500)
        : leaf.nodeName;
      const diff = (
        leaf.defaultDifficulty && leaf.defaultDifficulty >= 1 && leaf.defaultDifficulty <= 5
          ? leaf.defaultDifficulty
          : 3
      ) as Score1To5;
      const candidate: JobTask = {
        taskId: null,
        unitWork,
        processDesc,
        difficulty: diff,
        proficiency: 3,
      };
      if (!known.has(taskKey(candidate))) {
        known.add(taskKey(candidate));
        added.push(candidate);
      }
    }

    edit({
      jobName: form.jobName || picked.nodeName,
      jobGroup: form.jobGroup || (topL1 ? topL1.nodeName : picked.nodeName),
      overview: form.overview || picked.description,
      tasks: [...form.tasks, ...added],
    });
    notify(
      `[직무 입력 설정] '${picked.pathNames}'에서 하위 업무 ${added.length}건을 불러왔습니다. 검토 후 저장하세요.`
    );
  };

  return (
    <div className="space-y-3 p-3">
      <div className="top-0 z-10 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3 md:sticky">
        <Labeled label="직무명" className="min-w-52 flex-1">
          {(id) => (
            <input id={id} readOnly={readOnly} value={form.jobName} placeholder="예: 전산기획, 내수영업" onChange={(e) => edit({ jobName: e.target.value })} className={cn(field, "text-sm font-bold")} />
          )}
        </Labeled>
        <Labeled label="직군" className="w-40">
          {(id) => (
            <>
              <input id={id} list="hr-job-groups" readOnly={readOnly} value={form.jobGroup} placeholder="예: 관리" onChange={(e) => edit({ jobGroup: e.target.value })} className={field} />
              <datalist id="hr-job-groups">
                {[...new Set(board.jobs.map((j) => j.jobGroup).filter(Boolean))].map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </>
          )}
        </Labeled>
        <Labeled label="기준서" className="w-28">
          {(id) => (
            <select id={id} disabled={readOnly} value={form.status} onChange={(e) => edit({ status: e.target.value as JobStatus })} className={field}>
              <option value="초안">초안</option>
              <option value="확정">확정</option>
            </select>
          )}
        </Labeled>
        {!readOnly && (
          <div className="flex gap-2">
            {jobId !== null && depts.length === 0 && (
              <button type="button" disabled={isPending} onClick={remove} className={dangerButton}>
                삭제
              </button>
            )}
            <button type="button" disabled={isPending} onClick={save} className={primaryButton}>
              {isPending ? "처리 중" : "저장"}
            </button>
          </div>
        )}
        <p className="w-full text-xs text-slate-500">
          {form.status === "확정"
            ? "확정한 기준서입니다. 담당자 조사표의 Ⅱ·Ⅲ·Ⅴ장은 이 내용으로 보이고, 담당자는 Ⅳ장의 직무량과 숙련도를 적습니다."
            : "초안입니다. 담당자가 조사표에 직접 적을 수 있습니다. 내용을 모아 확정하면 모든 담당자에게 같은 기준이 적용됩니다."}
        </p>
        {error && (
          <p role="alert" className="w-full text-xs font-semibold text-rose-700">
            {error}
          </p>
        )}
      </div>

      {jobId !== null && (
        <Card
          title="이 직무를 맡은 부서"
          aside={
            !readOnly && (
              <select aria-label="부서 추가" value="" disabled={isPending} onChange={(e) => e.target.value && addDept(Number(e.target.value))} className={cn(field, "w-40")}>
                <option value="">부서 추가</option>
                {deptOptions.map(([seq, name]) => (
                  <option key={seq} value={seq}>
                    {name}
                  </option>
                ))}
              </select>
            )
          }
        >
          {depts.length === 0 ? (
            <p className="text-slate-500">아직 배치한 부서가 없습니다.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {depts.map((d) => (
                <li key={d.jobDeptId}>
                  <button type="button" onClick={() => onOpenDept(d.jobDeptId)} className={plainButton}>
                    {d.deptName}
                    <span className="font-normal text-slate-500">{board.assigns.filter((a) => a.jobDeptId === d.jobDeptId).length}명</span>
                    <ChevronRight className="size-3.5 text-slate-400" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {jobFacts.some((f) => f.status !== null) && (
        <Card title={`${board.year}년 조사 결과`}>
          <div className="space-y-4">
            <SummaryLine summary={summarizeFacts(jobFacts, board.stdHours)} />
            <UnitTable units={summarizeUnits(jobFacts, form.tasks)} />
          </div>
        </Card>
      )}

      <PurposeSections value={form} onChange={(p) => edit(p)} readOnly={readOnly} unitWorks={units} />

      <Card
        title="Ⅳ. 기준 업무"
        aside={
          !readOnly && (
            <>
              {taxonomyNodes.some((n) => n.levelNo <= 2) && (
                <select
                  aria-label="직무 입력 설정에서 불러오기"
                  value=""
                  disabled={isPending}
                  onChange={(e) => e.target.value && adoptFromTaxonomy(Number(e.target.value))}
                  className={cn(field, "w-56")}
                >
                  <option value="">직무 입력 설정(L1·L2)에서 가져오기</option>
                  {taxonomyNodes
                    .filter((n) => n.levelNo <= 2)
                    .map((n) => (
                      <option key={n.nodeId} value={n.nodeId}>
                        [L{n.levelNo}] {n.pathNames}
                      </option>
                    ))}
                </select>
              )}
              {sources.length > 0 && (
                <select aria-label="담당자 조사표에서 가져오기" value="" disabled={isPending} onChange={(e) => e.target.value && adopt(Number(e.target.value))} className={cn(field, "w-52")}>
                  <option value="">담당자 조사표에서 가져오기</option>
                  {sources.map((a) => (
                    <option key={a.assignId} value={a.assignId}>
                      {a.userName}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() =>
                  edit({ tasks: [...form.tasks, { taskId: null, unitWork: form.tasks[form.tasks.length - 1]?.unitWork ?? "", processDesc: "", difficulty: 3, proficiency: 3 }] })
                }
                className={plainButton}
              >
                <Plus className="size-3.5" aria-hidden /> 업무 추가
              </button>
            </>
          )
        }
      >
        {form.tasks.length === 0 ? (
          <p className="text-slate-500">이 직무에서 하는 일을 적어 주세요. 담당자 조사표가 이 목록으로 시작합니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table data-sheet-managed="native" className="w-full min-w-[720px] border-collapse">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className={`${th} w-40`}>
                    단위업무
                  </th>
                  <th scope="col" className={th}>
                    세부업무 수행절차
                  </th>
                  <th scope="col" className={`${th} w-36`}>
                    기준 난이도
                  </th>
                  <th scope="col" className={`${th} w-36`}>
                    필요 숙련도
                  </th>
                  <th scope="col" className="w-8">
                    <span className="sr-only">빼기</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {form.tasks.map((t, i) => (
                  <tr key={t.taskId ?? `new-${i}`} className="border-b border-slate-100 align-top">
                    <td className="p-1">
                      <input
                        aria-label={`${i + 1}번째 단위업무`}
                        list="hr-unit-works"
                        readOnly={readOnly}
                        value={t.unitWork}
                        onChange={(e) => setTask(i, { unitWork: e.target.value })}
                        className={cn(field, "font-semibold", i > 0 && form.tasks[i - 1].unitWork === t.unitWork ? "text-slate-400" : "")}
                      />
                    </td>
                    <td className="p-1">
                      <input aria-label={`${i + 1}번째 세부업무`} readOnly={readOnly} value={t.processDesc} onChange={(e) => setTask(i, { processDesc: e.target.value })} className={field} />
                    </td>
                    <td className="p-1">
                      <ScoreSelect kind="difficulty" label={`${i + 1}번째 기준 난이도`} disabled={readOnly} value={t.difficulty} onChange={(difficulty) => setTask(i, { difficulty })} />
                    </td>
                    <td className="p-1">
                      <ScoreSelect kind="proficiency" label={`${i + 1}번째 필요 숙련도`} disabled={readOnly} value={t.proficiency} onChange={(proficiency) => setTask(i, { proficiency })} />
                    </td>
                    <td className="p-1">
                      {!readOnly && (
                        <button
                          type="button"
                          aria-label={`${i + 1}번째 업무 빼기`}
                          onClick={() => edit({ tasks: form.tasks.filter((_, n) => n !== i) })}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <SpecSection value={form.spec} onChange={(spec) => edit({ spec })} readOnly={readOnly} />
    </div>
  );
}
