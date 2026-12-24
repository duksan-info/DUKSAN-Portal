"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { UserMinus } from "lucide-react";
import {
  addHrAssigns,
  removeHrAssign,
  removeHrJobDept,
  setHrHeadcount,
  setHrReviewers,
  type HrAssignRow,
  type HrBoardDto,
} from "@/app/actions/hr/hr-job-actions";
import type { HrResult } from "@/lib/hr-context";
import { summarizeFacts, summarizeUnits, type SurveyFact } from "@/lib/hr-eval";
import type { JobTask } from "@/lib/job-survey";
import { normalizeKey } from "@/lib/worklog-parse";
import { showConfirm } from "@/components/ui/confirm-modal";
import { cn } from "@/lib/utils";
import { SummaryLine, UnitTable } from "./hr-results";
import { Card, dangerButton, field, plainButton, primaryButton, showNumber, SurveyBadge, th } from "./hr-shared";

type Employee = HrBoardDto["employees"][number];
const describe = (e: Employee) => `${e.name}${e.positionName ? ` ${e.positionName}` : ""} · ${e.deptName} · ${e.userId}`;

/** 사원 고르기. 이름을 치면 목록에서 고릅니다. */
function EmployeeInput({
  employees,
  label,
  onPick,
  disabled,
}: {
  employees: readonly Employee[];
  label: string;
  onPick: (e: Employee | null) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const byText = useMemo(() => new Map(employees.map((e) => [describe(e), e])), [employees]);
  const [text, setText] = useState("");
  const change = (value: string) => {
    setText(value);
    const same = employees.filter((e) => normalizeKey(e.name) === normalizeKey(value));
    onPick(byText.get(value) ?? (same.length === 1 ? same[0] : null));
  };
  return (
    <>
      <input aria-label={label} list={id} disabled={disabled} value={text} placeholder={label} onChange={(e) => change(e.target.value)} className={cn(field, "w-52")} />
      <datalist id={id}>
        {employees.map((e) => (
          <option key={e.userId} value={describe(e)} />
        ))}
      </datalist>
    </>
  );
}

/** 2단계: 부서. 이 직무를 맡은 부서의 정원, 담당자, 확인자와 결과를 봅니다. */
export function HrDeptPanel({
  board,
  facts,
  tasks,
  jobDeptId,
  onChanged,
  onOpenPerson,
  onRemoved,
  notify,
}: {
  board: HrBoardDto;
  facts: readonly SurveyFact[];
  tasks: readonly JobTask[];
  jobDeptId: number;
  onChanged: () => void;
  onOpenPerson: (assignId: number) => void;
  onRemoved: (jobId: number) => void;
  notify: (message: string) => void;
}) {
  const dept = board.depts.find((d) => d.jobDeptId === jobDeptId);
  const people = board.assigns.filter((a) => a.jobDeptId === jobDeptId);
  const deptFacts = facts.filter((f) => f.jobDeptId === jobDeptId);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [newPerson, setNewPerson] = useState<Employee | null>(null);
  const [reviewers, setReviewers] = useState<[Employee | null, Employee | null]>([null, null]);
  const [seq, setSeq] = useState(0);
  if (!dept) return <p className="p-6 text-xs text-slate-500">부서를 다시 골라 주세요.</p>;
  const { isManager } = board;

  const run = <T extends object>(action: () => Promise<HrResult<T>>, done: (res: T) => void) => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await action();
        if (!res.success) return setError(res.error);
        done(res);
        onChanged();
      } catch {
        setError("서버에 연결하지 못했습니다. 잠시 후 다시 해 주세요.");
      }
    });
  };
  const inDept = board.employees.filter((e) => e.deptSeq === dept.deptSeq && !people.some((p) => p.userId === e.userId));
  const targets = selected.size > 0 ? people.filter((p) => selected.has(p.assignId)) : people;
  const removePerson = async (p: HrAssignRow) => {
    const ok = await showConfirm({
      title: "담당 빼기",
      message: `${p.userName}님을 이 직무 담당에서 뺄까요?${p.status ? " 작성한 조사표는 기록으로 남습니다." : ""}`,
      confirmText: "빼기",
    });
    if (ok) run(() => removeHrAssign({ assignId: p.assignId }), () => notify(`${p.userName}님을 담당에서 뺐습니다.`));
  };
  const load = (hours: number) => (board.stdHours > 0 ? Math.round((hours / board.stdHours) * 100) : 0);

  return (
    <div className="space-y-3 p-3">
      <Card
        title={
          <>
            {board.jobs.find((j) => j.jobId === dept.jobId)?.jobName} · {dept.deptName}
          </>
        }
        aside={
          isManager && (
            <>
              <label className="inline-flex items-center gap-1.5">
                정원
                <input
                  key={dept.headcount}
                  type="number"
                  min={0}
                  step={0.5}
                  defaultValue={dept.headcount ?? ""}
                  disabled={isPending}
                  onBlur={(e) => {
                    const next = e.target.value === "" ? null : Number(e.target.value);
                    if (next !== dept.headcount) run(() => setHrHeadcount({ jobDeptId, headcount: next }), () => notify("정원을 저장했습니다."));
                  }}
                  className={cn(field, "w-16 text-right")}
                />
                명
              </label>
              {people.length === 0 && (
                <button type="button" disabled={isPending} onClick={() => run(() => removeHrJobDept({ jobDeptId }), () => onRemoved(dept.jobId))} className={dangerButton}>
                  부서 빼기
                </button>
              )}
            </>
          )
        }
      >
        <SummaryLine summary={summarizeFacts(deptFacts, board.stdHours)} headcount={dept.headcount} />
        {error && (
          <p role="alert" className="mt-3 font-semibold text-rose-700">
            {error}
          </p>
        )}
      </Card>

      <Card
        title={`담당자 ${people.length}명`}
        aside={
          isManager && (
            <>
              <EmployeeInput key={`p${seq}`} employees={[...inDept, ...board.employees.filter((e) => e.deptSeq !== dept.deptSeq)]} label="담당자 추가" disabled={isPending} onPick={setNewPerson} />
              <button
                type="button"
                disabled={isPending || !newPerson}
                onClick={() =>
                  newPerson &&
                  run(
                    () => addHrAssigns({ jobDeptId, userIds: [newPerson.userId] }),
                    () => {
                      setNewPerson(null);
                      setSeq((n) => n + 1);
                    }
                  )
                }
                className={plainButton}
              >
                추가
              </button>
              {people.length === 0 && inDept.length > 0 && (
                <button type="button" disabled={isPending} onClick={() => run(() => addHrAssigns({ jobDeptId, userIds: inDept.map((e) => e.userId) }), () => notify(`${inDept.length}명을 배정했습니다.`))} className={plainButton}>
                  부서원 {inDept.length}명 모두
                </button>
              )}
            </>
          )
        }
      >
        {people.length === 0 ? (
          <p className="text-slate-500">이 직무를 맡은 사람을 추가해 주세요.</p>
        ) : (
          <div className="space-y-3">
            {isManager && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2">
                <span className="font-semibold text-slate-700">{selected.size > 0 ? `선택한 ${targets.length}명` : "담당자 전원"}의 확인자</span>
                <EmployeeInput key={`a${seq}`} employees={board.employees} label="1차 확인자(팀장)" disabled={isPending} onPick={(e) => setReviewers(([, b]) => [e, b])} />
                <EmployeeInput key={`b${seq}`} employees={board.employees} label="2차 확인자(부문장)" disabled={isPending} onPick={(e) => setReviewers(([a]) => [a, e])} />
                <button
                  type="button"
                  disabled={isPending || (!reviewers[0] && !reviewers[1])}
                  onClick={() =>
                    run(
                      () =>
                        setHrReviewers({
                          assignIds: targets.map((p) => p.assignId),
                          reviewer1UserId: reviewers[0]?.userId,
                          reviewer2UserId: reviewers[1]?.userId,
                        }),
                      (res) => {
                        setReviewers([null, null]);
                        setSelected(new Set());
                        setSeq((n) => n + 1);
                        notify(res.skipped.length > 0 ? `저장했습니다. 본인인 ${res.skipped.join(", ")}님은 건너뛰었으니 따로 정해 주세요.` : "확인자를 저장했습니다.");
                      }
                    )
                  }
                  className={primaryButton}
                >
                  적용
                </button>
                {targets.some((p) => p.reviewer1Name || p.reviewer2Name) && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      run(
                        () => setHrReviewers({ assignIds: targets.map((p) => p.assignId), reviewer1UserId: null, reviewer2UserId: null }),
                        () => notify("확인자를 비웠습니다.")
                      )
                    }
                    className={plainButton}
                  >
                    비우기
                  </button>
                )}
              </div>
            )}
            <div className="overflow-x-auto">
              <table data-sheet-managed="native" className="w-full min-w-[760px] border-collapse">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    {isManager && (
                      <th scope="col" className="w-8 border-b border-slate-200">
                        <span className="sr-only">선택</span>
                      </th>
                    )}
                    {["이름", "직위", "1차 확인자", "2차 확인자", "조사표", "연간 시간", "업무량", "난이도", "숙련도"].map((h, i) => (
                      <th key={h} scope="col" className={`${th} ${i >= 5 ? "text-right" : ""}`}>
                        {h}
                      </th>
                    ))}
                    <th scope="col" className="w-8 border-b border-slate-200">
                      <span className="sr-only">빼기</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((p) => {
                    const s = summarizeFacts(
                      deptFacts.filter((f) => f.assignId === p.assignId),
                      board.stdHours
                    );
                    return (
                      <tr key={p.assignId} className="border-b border-slate-100">
                        {isManager && (
                          <td className="px-2 text-center">
                            <input
                              type="checkbox"
                              aria-label={`${p.userName} 선택`}
                              checked={selected.has(p.assignId)}
                              onChange={() =>
                                setSelected((prev) => {
                                  const next = new Set(prev);
                                  if (!next.delete(p.assignId)) next.add(p.assignId);
                                  return next;
                                })
                              }
                              className="rounded border-slate-300"
                            />
                          </td>
                        )}
                        <th scope="row" className="px-2 py-1.5 text-left">
                          <button type="button" onClick={() => onOpenPerson(p.assignId)} className="font-semibold text-indigo-700 hover:underline cursor-pointer">
                            {p.userName}
                          </button>
                        </th>
                        <td className="px-2 py-1.5">{p.positionName}</td>
                        <td className={`px-2 py-1.5 ${p.reviewer1Name ? "" : "text-amber-800"}`}>{p.reviewer1Name || "없음"}</td>
                        <td className={`px-2 py-1.5 ${p.reviewer2Name ? "" : "text-amber-800"}`}>{p.reviewer2Name || "없음"}</td>
                        <td className="px-2 py-1.5">
                          <SurveyBadge status={p.status} />
                        </td>
                        <td className="px-2 py-1.5 text-right">{s.hours > 0 ? showNumber(s.hours) : "-"}</td>
                        <td className={`px-2 py-1.5 text-right ${load(s.hours) > 110 ? "font-semibold text-rose-700" : ""}`}>{s.hours > 0 ? `${load(s.hours)}%` : "-"}</td>
                        <td className="px-2 py-1.5 text-right">{showNumber(s.difficulty)}</td>
                        <td className="px-2 py-1.5 text-right">{showNumber(s.proficiency)}</td>
                        <td>
                          {isManager && (
                            <button
                              type="button"
                              aria-label={`${p.userName} 담당에서 빼기`}
                              disabled={isPending}
                              onClick={() => removePerson(p)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            >
                              <UserMinus className="size-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-slate-500">업무량은 이 직무의 연간 시간을 1인 소정근로시간 {board.stdHours.toLocaleString("ko-KR")}시간으로 나눈 값입니다.</p>
          </div>
        )}
      </Card>

      {deptFacts.some((f) => f.status !== null) && (
        <Card title="단위업무별 결과">
          <UnitTable units={summarizeUnits(deptFacts, tasks)} />
        </Card>
      )}
    </div>
  );
}
