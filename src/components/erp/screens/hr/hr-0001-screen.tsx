"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, FileUp, PanelLeft, Plus, RefreshCw, Search } from "lucide-react";
import { getHrBoard, getHrFacts, type HrBoardDto } from "@/app/actions/hr/hr-job-actions";
import type { SurveyFact } from "@/lib/hr-eval";
import type { JobTask } from "@/lib/job-survey";
import { normalizeKey } from "@/lib/worklog-parse";
import { cn } from "@/lib/utils";
import { showConfirm } from "@/components/ui/confirm-modal";
import { useAdaptiveViewport } from "@/components/erp/adaptive";
import { HrAnalysisPanel, type HrTarget } from "./hr-analysis-panel";
import { HrDeptPanel } from "./hr-dept-panel";
import { HrEvalPanel } from "./hr-eval-panel";
import { HrImportPanel } from "./hr-import-panel";
import { HrJobPanel } from "./hr-job-panel";
import { HrPlanPanel } from "./hr-plan-panel";
import { HrSurveyPanel } from "./hr-survey-panel";
import { plainButton, SurveyBadge } from "./hr-shared";

type Tab = "survey" | "analysis" | "eval" | "plan";
type Selection = { kind: "job"; id: number | null } | { kind: "dept"; id: number } | { kind: "person"; id: number } | { kind: "import" };

/** 왼쪽 목록: 직무 → 부서 → 사람 */
function JobTree({ board, selection, onSelect }: { board: HrBoardDto; selection: Selection | null; onSelect: (s: Selection) => void }) {
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState<ReadonlySet<number>>(new Set());
  const q = normalizeKey(query);
  const hit = (text: string) => normalizeKey(text).includes(q);
  const isOn = (kind: Selection["kind"], id: number) => selection?.kind === kind && "id" in selection && selection.id === id;
  const row = (on: boolean) =>
    cn("flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs cursor-pointer", on ? "bg-indigo-50 text-indigo-800" : "text-slate-700 hover:bg-slate-100");
  const myTurns = board.assigns.filter((a) => a.myTurn && !a.isMe);
  const mine = board.assigns.filter((a) => a.isMe);

  const jobs = board.jobs
    .map((job) => {
      const wholeJob = !q || hit(`${job.jobName} ${job.jobGroup}`);
      const depts = board.depts
        .filter((d) => d.jobId === job.jobId)
        .map((d) => {
          const wholeDept = wholeJob || hit(d.deptName);
          const people = board.assigns.filter((a) => a.jobDeptId === d.jobDeptId);
          return { d, wholeDept, people: wholeDept ? people : people.filter((p) => hit(p.userName)), total: people };
        })
        .filter((x) => x.wholeDept || x.people.length > 0);
      return { job, depts, show: wholeJob || depts.length > 0 };
    })
    .filter((x) => x.show);

  const quick = (title: string, list: typeof mine) =>
    list.length > 0 && (
      <div className="border-b border-slate-200 p-2">
        <p className="px-2 pb-1 text-[11px] font-semibold text-slate-500">{title}</p>
        {list.map((a) => (
          <button key={a.assignId} type="button" onClick={() => onSelect({ kind: "person", id: a.assignId })} className={row(isOn("person", a.assignId))}>
            <span className="min-w-0 truncate font-semibold">{title === "내 조사표" ? board.jobs.find((j) => j.jobId === a.jobId)?.jobName : a.userName}</span>
            <SurveyBadge status={a.status} />
          </button>
        ))}
      </div>
    );

  return (
    <nav aria-label="직무, 부서, 사람" className="text-xs">
      {quick("내가 확인할 조사표", myTurns)}
      {quick("내 조사표", mine)}
      <div className="space-y-2 p-2">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search"
            aria-label="직무, 부서, 사람 찾기"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="직무, 부서, 이름"
            className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-7 pr-2 text-xs focus:border-indigo-500 focus:outline-none"
          />
        </div>
        {board.isManager && (
          <div className="flex gap-1.5">
            <button type="button" onClick={() => onSelect({ kind: "job", id: null })} className={plainButton}>
              <Plus className="size-3.5" aria-hidden /> 새 직무
            </button>
            <button type="button" onClick={() => onSelect({ kind: "import" })} className={plainButton}>
              <FileUp className="size-3.5" aria-hidden /> 엑셀 가져오기
            </button>
          </div>
        )}
      </div>
      <ul className="px-2 pb-4">
        {jobs.map(({ job, depts }) => {
          const open = Boolean(q) || !closed.has(job.jobId);
          return (
            <li key={job.jobId}>
              <div className="flex items-center">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`${job.jobName} ${open ? "접기" : "펼치기"}`}
                  disabled={depts.length === 0}
                  onClick={() =>
                    setClosed((prev) => {
                      const next = new Set(prev);
                      if (!next.delete(job.jobId)) next.add(job.jobId);
                      return next;
                    })
                  }
                  className="rounded p-0.5 text-slate-500 hover:bg-slate-200 disabled:opacity-0 cursor-pointer"
                >
                  {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                </button>
                <button type="button" onClick={() => onSelect({ kind: "job", id: job.jobId })} className={row(isOn("job", job.jobId))}>
                  <span className="min-w-0 truncate font-bold">{job.jobName}</span>
                  {job.status === "초안" && <span className="shrink-0 text-[11px] text-slate-500">초안</span>}
                </button>
              </div>
              {open &&
                depts.map(({ d, people, total }) => (
                  <div key={d.jobDeptId} className="ml-[18px] border-l border-slate-200 pl-2">
                    <button type="button" onClick={() => onSelect({ kind: "dept", id: d.jobDeptId })} className={row(isOn("dept", d.jobDeptId))}>
                      <span className="min-w-0 truncate font-semibold">{d.deptName}</span>
                      <span className="shrink-0 text-[11px] text-slate-500">
                        완료 {total.filter((p) => p.status === "완료").length}/{total.length}
                      </span>
                    </button>
                    {people.map((p) => (
                      <button key={p.assignId} type="button" onClick={() => onSelect({ kind: "person", id: p.assignId })} className={cn(row(isOn("person", p.assignId)), "pl-5")}>
                        <span className="min-w-0 truncate">
                          {p.userName} <span className="text-slate-500">{p.positionName}</span>
                        </span>
                        <SurveyBadge status={p.status} />
                      </button>
                    ))}
                  </div>
                ))}
            </li>
          );
        })}
        {jobs.length === 0 && <li className="px-2 py-4 text-slate-500">{q ? "찾는 직무나 사람이 없습니다." : "등록된 직무가 없습니다."}</li>}
      </ul>
    </nav>
  );
}

function StartGuide({ isManager }: { isManager: boolean }) {
  if (!isManager) {
    return <p className="p-6 text-xs leading-relaxed text-slate-600">아직 맡은 직무가 배정되지 않았습니다. 인사 담당자에게 직무 배정을 요청해 주세요.</p>;
  }
  return (
    <div className="p-6 text-xs leading-relaxed text-slate-700">
      <h2 className="text-sm font-bold text-slate-900">직무부터 등록하세요</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        <li>직무: 직무분류체계의 단위직무를 등록하고 기준서(개요, 목적, 기준 업무, 수행요건)를 만듭니다.</li>
        <li>부서: 그 직무를 맡은 부서를 넣고 정원과 확인자를 정합니다.</li>
        <li>사람: 담당자를 배정하면 담당자가 직무조사표를 쓰고 1차, 2차 확인을 받습니다.</li>
      </ol>
      <p className="mt-3">이미 작성한 엑셀 직무조사표가 있으면 [엑셀 가져오기]로 붙여넣으세요. 세 가지가 한꺼번에 만들어집니다.</p>
    </div>
  );
}

/** 처음 열면 관리자는 첫 직무를, 다른 사람은 본인 조사표나 확인할 조사표를 봅니다. */
function firstSelection(board: HrBoardDto): Selection | null {
  if (board.isManager) return board.jobs[0] ? { kind: "job", id: board.jobs[0].jobId } : null;
  const a = board.assigns.find((x) => x.isMe) ?? board.assigns.find((x) => x.myTurn) ?? board.assigns[0];
  return a ? { kind: "person", id: a.assignId } : null;
}
function stillExists(board: HrBoardDto, s: Selection | null): boolean {
  if (s?.kind === "job") return s.id === null || board.jobs.some((j) => j.jobId === s.id);
  if (s?.kind === "dept") return board.depts.some((d) => d.jobDeptId === s.id);
  if (s?.kind === "person") return board.assigns.some((a) => a.assignId === s.id);
  return s !== null;
}

/** 직무조사 · 인사평가. 직무 → 부서 → 사람 순서로 만들고, 같은 순서로 결과를 봅니다. */
export function Hr0001Screen() {
  const { isMobile } = useAdaptiveViewport();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [tab, setTab] = useState<Tab>("survey");
  const [data, setData] = useState<{ board: HrBoardDto; facts: SurveyFact[]; tasks: Record<number, JobTask[]> } | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  /** 아무것도 고르지 않았을 때 보여 줄 것. 처리한 뒤 다른 사람 화면으로 튀지 않게 한 번만 정합니다. */
  const [first, setFirst] = useState<Selection | null>(null);
  const [showTree, setShowTree] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getHrBoard({ year }), getHrFacts({ year })])
      .then(([b, f]) => {
        if (cancelled) return;
        if (!b.success) return setError(b.error);
        if (!f.success) return setError(f.error);
        setError(null);
        setData({ board: b.board, facts: f.facts, tasks: f.tasks });
        setFirst((prev) => (stillExists(b.board, prev) ? prev : firstSelection(b.board)));
        setSelection((prev) => (stillExists(b.board, prev) ? prev : null));
      })
      .catch(() => !cancelled && setError("직무조사표를 불러오지 못했습니다. 메뉴 권한과 네트워크를 확인해 주세요."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [year, version]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const notify = useCallback((message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), 3600);
  }, []);
  const onDirty = useCallback((v: boolean) => {
    dirty.current = v;
  }, []);
  const reload = useCallback(() => {
    setLoading(true);
    setVersion((v) => v + 1);
  }, []);
  /** 저장하지 않은 내용이 있으면 옮기기 전에 묻습니다. */
  const confirmLeave = useCallback(async () => {
    if (!dirty.current) return true;
    const ok = await showConfirm({ title: "저장하지 않은 내용", message: "저장하지 않고 옮기면 고친 내용이 사라집니다. 옮길까요?", confirmText: "옮기기", variant: "warning" });
    if (ok) dirty.current = false;
    return ok;
  }, []);
  const go = async (move: () => void) => {
    if (await confirmLeave()) move();
  };

  const board = data?.board.year === year ? data.board : null;
  const current = selection ?? (isMobile ? null : first);
  const openTarget = (t: HrTarget) => {
    setTab("survey");
    setSelection("jobId" in t ? { kind: "job", id: t.jobId } : "jobDeptId" in t ? { kind: "dept", id: t.jobDeptId } : { kind: "person", id: t.assignId });
  };

  const tabs: Array<[Tab, string]> = [["survey", "직무조사표"], ["analysis", "분석"], ["eval", "인사평가"], ...(board?.isHr ? ([["plan", "평가 기준"]] as Array<[Tab, string]>) : [])];
  const iconButton = "rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer";
  const changeYear = (next: number) =>
    go(() => {
      setLoading(true);
      setYear(next);
    });

  const detail = board && data && (
    <>
      {current === null && <StartGuide isManager={board.isManager} />}
      {current?.kind === "import" && (
        <HrImportPanel key={year} board={board} onChanged={reload} onOpenPerson={(id) => setSelection({ kind: "person", id })} notify={notify} />
      )}
      {current?.kind === "job" && (
        <HrJobPanel
          key={`job-${current.id}`}
          board={board}
          facts={data.facts}
          jobId={current.id}
          onDirty={onDirty}
          onChanged={reload}
          onOpenJob={(id) => setSelection(id === null ? null : { kind: "job", id })}
          onOpenDept={(id) => go(() => setSelection({ kind: "dept", id }))}
          notify={notify}
        />
      )}
      {current?.kind === "dept" && (
        <HrDeptPanel
          key={`dept-${current.id}`}
          board={board}
          facts={data.facts}
          tasks={data.tasks[board.depts.find((d) => d.jobDeptId === current.id)?.jobId ?? 0] ?? []}
          jobDeptId={current.id}
          onChanged={reload}
          onOpenPerson={(id) => setSelection({ kind: "person", id })}
          onRemoved={(jobId) => setSelection({ kind: "job", id: jobId })}
          notify={notify}
        />
      )}
      {current?.kind === "person" && (
        <HrSurveyPanel key={`person-${current.id}-${year}`} assignId={current.id} year={year} stdHours={board.stdHours} onDirty={onDirty} onChanged={reload} notify={notify} />
      )}
    </>
  );
  const tree = board && <JobTree board={board} selection={current} onSelect={(s) => go(() => setSelection(s))} />;

  return (
    <div className={cn("relative flex flex-col bg-slate-50", isMobile ? "min-h-full" : "h-full overflow-hidden")}>
      <header className="shrink-0 border-b border-slate-200 bg-white px-3 pt-3 md:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {tab === "survey" && !isMobile && (
              <button
                type="button"
                aria-label={showTree ? "직무 목록 접기" : "직무 목록 펼치기"}
                title={showTree ? "직무 목록 접기" : "직무 목록 펼치기"}
                aria-expanded={showTree}
                onClick={() => setShowTree((v) => !v)}
                className={iconButton}
              >
                <PanelLeft className="size-3.5" />
              </button>
            )}
            <h1 className="text-sm font-bold text-slate-900 md:text-base">직무조사 · 인사평가</h1>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" aria-label="이전 연도" onClick={() => changeYear(year - 1)} className={iconButton}>
              <ChevronLeft className="size-3.5" />
            </button>
            <span className="min-w-14 text-center text-xs font-bold text-slate-800">{year}년</span>
            <button type="button" aria-label="다음 연도" onClick={() => changeYear(year + 1)} className={iconButton}>
              <ChevronRight className="size-3.5" />
            </button>
            <button type="button" aria-label="새로고침" onClick={reload} className={iconButton}>
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
            </button>
          </div>
        </div>
        <div role="tablist" className="mt-1 flex items-center gap-1 overflow-x-auto">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => tab !== key && go(() => setTab(key))}
              className={cn(
                "border-b-2 px-3 py-2 text-xs font-bold whitespace-nowrap cursor-pointer",
                tab === key ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {error && (
        <p role="alert" className="mx-3 mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {error}
        </p>
      )}
      {!board && !error && <p className="py-12 text-center text-xs text-slate-500">불러오는 중입니다.</p>}

      {board && data && tab === "survey" && !isMobile && (
        <div className={cn("grid min-h-0 flex-1", showTree ? "grid-cols-[256px_minmax(0,1fr)]" : "grid-cols-1")}>
          {showTree && <div className="overflow-y-auto border-r border-slate-200 bg-white">{tree}</div>}
          <div className="overflow-y-auto">{detail}</div>
        </div>
      )}
      {board && data && tab === "survey" && isMobile && (
        <div>
          {current === null ? (
            <div className="bg-white">
              {tree}
              {board.jobs.length === 0 && <StartGuide isManager={board.isManager} />}
            </div>
          ) : (
            <>
              <div className="px-3 pt-3">
                <button type="button" onClick={() => go(() => setSelection(null))} className={plainButton}>
                  <ArrowLeft className="size-3.5" aria-hidden /> 목록
                </button>
              </div>
              {detail}
            </>
          )}
        </div>
      )}
      {board && data && tab !== "survey" && (
        <div className={isMobile ? "" : "min-h-0 flex-1 overflow-y-auto"}>
          {tab === "analysis" && <HrAnalysisPanel board={board} facts={data.facts} tasks={data.tasks} onOpen={openTarget} />}
          {tab === "eval" && <HrEvalPanel key={year} year={year} onDirty={onDirty} notify={notify} confirmLeave={confirmLeave} />}
          {tab === "plan" && board.isHr && <HrPlanPanel key={year} year={year} onDirty={onDirty} onChanged={reload} notify={notify} />}
        </div>
      )}

      {toast && (
        <div role="status" className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-lg md:bottom-8">
          {toast}
        </div>
      )}
    </div>
  );
}
