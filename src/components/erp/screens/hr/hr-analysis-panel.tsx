"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { HrBoardDto } from "@/app/actions/hr/hr-job-actions";
import { summarizeFacts, summarizeUnits, type SurveyFact, type WorkSummary } from "@/lib/hr-eval";
import type { JobTask, SurveyStatus } from "@/lib/job-survey";
import { UnitTable } from "./hr-results";
import { Card, plainButton, showNumber, SurveyBadge, th } from "./hr-shared";

export type HrTarget = { jobId: number } | { jobDeptId: number } | { assignId: number };

const COLUMNS = ["조사 완료", "연간 시간", "필요 인원", "정원", "평균 난이도", "평균 숙련도"] as const;

/** 직무 → 부서 → 사람으로 펼쳐 보는 결과. 사람의 값이 부서로, 부서의 값이 직무로 모입니다. */
export function HrAnalysisPanel({
  board,
  facts,
  tasks,
  onOpen,
}: {
  board: HrBoardDto;
  facts: readonly SurveyFact[];
  tasks: Record<number, JobTask[]>;
  onOpen: (target: HrTarget) => void;
}) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [doneOnly, setDoneOnly] = useState(true);
  const [picked, setPicked] = useState<number | null>(null);

  // 완료되지 않은 조사표는 시간과 점수만 빼고, 담당자 수와 완료율에는 그대로 셉니다.
  const counted = useMemo(() => facts.map((f) => (doneOnly && f.status !== "완료" ? { ...f, duties: [] } : f)), [facts, doneOnly]);
  const jobId = picked ?? board.jobs[0]?.jobId ?? null;
  const job = board.jobs.find((j) => j.jobId === jobId);
  const units = useMemo(
    () => (jobId === null ? [] : summarizeUnits(counted.filter((f) => f.jobId === jobId), tasks[jobId] ?? [])),
    [counted, jobId, tasks]
  );
  const total = summarizeFacts(counted, board.stdHours);
  const left = facts.filter((f) => (doneOnly ? f.status !== "완료" : f.status === null)).length;

  const toggle = (key: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const allKeys = [...board.jobs.map((j) => `J${j.jobId}`), ...board.depts.map((d) => `D${d.jobDeptId}`)];

  const cells = (s: WorkSummary, headcount: number | null | undefined, status?: SurveyStatus | null) => {
    const has = s.hours > 0;
    return (
      <>
        <td className="px-2 py-1.5 text-right">{status !== undefined ? <SurveyBadge status={status} /> : `${s.completed}/${s.people}`}</td>
        <td className="px-2 py-1.5 text-right">{has ? showNumber(s.hours) : "-"}</td>
        <td className="px-2 py-1.5 text-right">{has ? showNumber(s.requiredPeople) : "-"}</td>
        <td className="px-2 py-1.5 text-right">{headcount === undefined ? "" : showNumber(headcount)}</td>
        <td className="px-2 py-1.5 text-right">{showNumber(s.difficulty)}</td>
        <td className="px-2 py-1.5 text-right">{showNumber(s.proficiency)}</td>
      </>
    );
  };
  const nameCell = (level: 0 | 1 | 2, key: string | null, name: string, note: string, open: () => void) => (
    <th scope="row" className="px-2 py-1.5 text-left font-normal" style={{ paddingLeft: 8 + level * 22 }}>
      <span className="flex items-center gap-1">
        {key ? (
          <button
            type="button"
            aria-expanded={!closed.has(key)}
            aria-label={`${name} ${closed.has(key) ? "펼치기" : "접기"}`}
            onClick={() => toggle(key)}
            className="rounded p-0.5 text-slate-500 hover:bg-slate-200 cursor-pointer"
          >
            {closed.has(key) ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        ) : (
          <span className="w-[18px]" />
        )}
        <button
          type="button"
          onClick={open}
          className="text-left hover:text-indigo-700 hover:underline cursor-pointer"
        >
          <span className={level === 0 ? "font-bold text-slate-900" : level === 1 ? "font-semibold text-slate-800" : "text-slate-700"}>{name}</span>
        </button>
        {note && <span className="text-[11px] text-slate-500">{note}</span>}
      </span>
    </th>
  );

  if (board.jobs.length === 0) return <p className="p-6 text-xs text-slate-500">등록된 직무가 없습니다. 직무조사표 탭에서 직무를 먼저 만들어 주세요.</p>;

  return (
    <div className="space-y-3 p-3">
      <Card
        title={`${board.year}년 직무 · 부서 · 사람`}
        aside={
          <>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={doneOnly} onChange={(e) => setDoneOnly(e.target.checked)} className="rounded border-slate-300" />
              완료된 조사표만 계산
            </label>
            <button type="button" onClick={() => setClosed(closed.size > 0 ? new Set() : new Set(allKeys))} className={plainButton}>
              {closed.size > 0 ? "모두 펼치기" : "모두 접기"}
            </button>
          </>
        }
      >
        <div className="overflow-x-auto">
          <table data-sheet-managed="native" className="w-full min-w-[720px] border-collapse">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th scope="col" className={th}>
                  직무 / 부서 / 사람
                </th>
                {COLUMNS.map((c) => (
                  <th key={c} scope="col" className={`${th} text-right`}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            {board.jobs.map((j) => {
              const depts = board.depts.filter((d) => d.jobId === j.jobId);
              const heads = depts.map((d) => d.headcount);
              return (
                <tbody key={j.jobId}>
                  <tr className="border-b border-slate-200 bg-slate-50/70">
                    {nameCell(0, depts.length > 0 ? `J${j.jobId}` : null, j.jobName, [j.jobGroup, j.status === "확정" ? "" : "기준서 초안"].filter(Boolean).join(" · "), () => onOpen({ jobId: j.jobId }))}
                    {cells(
                      summarizeFacts(counted.filter((f) => f.jobId === j.jobId), board.stdHours),
                      heads.some((h) => h !== null) ? heads.reduce<number>((s, h) => s + (h ?? 0), 0) : null
                    )}
                  </tr>
                  {!closed.has(`J${j.jobId}`) &&
                    depts.map((d) => {
                      const people = board.assigns.filter((a) => a.jobDeptId === d.jobDeptId);
                      return [
                        <tr key={d.jobDeptId} className="border-b border-slate-100">
                          {nameCell(1, people.length > 0 ? `D${d.jobDeptId}` : null, d.deptName, "", () => onOpen({ jobDeptId: d.jobDeptId }))}
                          {cells(summarizeFacts(counted.filter((f) => f.jobDeptId === d.jobDeptId), board.stdHours), d.headcount)}
                        </tr>,
                        ...(closed.has(`D${d.jobDeptId}`)
                          ? []
                          : people.map((p) => (
                              <tr key={`P${p.assignId}`} className="border-b border-slate-100">
                                {nameCell(2, null, p.userName, p.positionName, () => onOpen({ assignId: p.assignId }))}
                                {cells(summarizeFacts(counted.filter((f) => f.assignId === p.assignId), board.stdHours), undefined, p.status)}
                              </tr>
                            ))),
                      ];
                    })}
                </tbody>
              );
            })}
            <tfoot>
              <tr className="bg-slate-50 font-bold text-slate-900">
                <th scope="row" className="px-2 py-2 text-left">
                  합계
                </th>
                {cells(total, undefined)}
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          필요 인원은 연간 시간을 1인 소정근로시간 {board.stdHours.toLocaleString("ko-KR")}시간으로 나눈 값입니다. 평균 난이도와 숙련도는 시간이 많이 드는 업무일수록 크게 반영합니다.
          {left > 0 && ` ${doneOnly ? "완료되지 않은" : "아직 쓰지 않은"} 조사표 ${left}장의 시간은 빠져 있습니다.`}
        </p>
      </Card>

      {job && (
        <Card
          title="단위업무별 결과"
          aside={
            <select aria-label="직무 고르기" value={job.jobId} onChange={(e) => setPicked(Number(e.target.value))} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs">
              {board.jobs.map((j) => (
                <option key={j.jobId} value={j.jobId}>
                  {j.jobName}
                </option>
              ))}
            </select>
          }
        >
          <UnitTable units={units} />
        </Card>
      )}
    </div>
  );
}
