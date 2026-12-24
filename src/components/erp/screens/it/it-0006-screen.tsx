"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { AlertTriangle, Building2, Check, ChevronLeft, ChevronRight, Download, FileUp, FolderPlus, RefreshCw, Search } from "lucide-react";
import {
  completeWorkTask,
  getWorkBoard,
  getWorkLogExport,
  getWorkPeople,
  type WorkBoardDto,
  type WorkTaskDto,
} from "@/app/actions/it/it-worklog-actions";
import {
  buildWorkLogCsv,
  describeLastWork,
  describeRelativeDate,
  formatKoreanDate,
  isIsoDate,
  normalizeKey,
  shiftIsoDate,
  type WorkPersonDto,
} from "@/lib/worklog-parse";
import { useAdaptiveViewport } from "@/components/erp/adaptive";
import { WorkCategoryForm } from "./it-work-category-form";
import { WorkLogDayList } from "./it-worklog-day-list";
import { readWorkLogDraft, WorkLogEntry } from "./it-worklog-entry";
import { WorkLogGrid, type WorkLogGridHandle } from "./it-worklog-grid";
import { categoryLabel, StatusBadge, todayIso } from "./it-worklog-shared";
import { WorkFileUpload } from "./it-worklog-upload";
import { WorkTodoGrid } from "./it-worktodo-grid";

type Tab = "grid" | "todo" | "long" | "entry";

/** 진행 중인 내 업무 목록 */
function ContinueList({
  board,
  today,
  selectedId,
  isMobile,
  onPick,
  onComplete,
}: {
  board: WorkBoardDto;
  today: string;
  selectedId: number | null;
  isMobile: boolean;
  onPick: (task: WorkTaskDto) => void;
  onComplete: (task: WorkTaskDto) => void;
}) {
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const filtered = useMemo(() => {
    const q = normalizeKey(query);
    if (!q) return board.tasks;
    return board.tasks.filter((t) =>
      normalizeKey(
        `${t.title} ${categoryLabel(board.categories, t.categoryCode)} ${t.requesters.map((r) => `${r.name} ${r.deptName}`).join(" ")}`
      ).includes(q)
    );
  }, [board, query]);
  const limit = isMobile && !showAll && !query ? 3 : filtered.length;
  const visible = filtered.slice(0, limit);

  return (
    <section aria-label="이어쓰기" className="rounded-xl border border-slate-200 bg-white">
      <div className="px-3 py-2.5 border-b border-slate-100">
        <h2 className="text-[13px] font-bold text-slate-900">
          이어쓰기 <span className="font-semibold text-slate-500">진행 중인 내 업무 {board.tasks.length}개</span>
        </h2>
        {board.tasks.length > 5 && (
          <div className="relative mt-2">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" aria-hidden />
            <input
              type="search"
              aria-label="업무 찾기"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="제목, 구분, 요청자"
              className="w-full pl-7 pr-2 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
            />
          </div>
        )}
      </div>
      {board.tasks.length === 0 ? (
        <p className="px-3 py-6 text-xs text-slate-500">
          상태를 진행이나 대기로 저장한 업무가 여기에 모입니다. 다음 날 눌러서 이어 쓰세요.
        </p>
      ) : visible.length === 0 ? (
        <p className="px-3 py-6 text-xs text-slate-500">찾는 업무가 없습니다.</p>
      ) : (
        <ul className="p-2 flex flex-col gap-1.5">
          {visible.map((t) => {
            const due = t.followUpDate !== null && t.followUpDate <= today;
            const selected = t.taskId === selectedId;
            return (
              <li
                key={t.taskId}
                className={`group rounded-lg border ${
                  selected ? "border-indigo-500 bg-indigo-50" : "border-slate-200 hover:border-indigo-300"
                }`}
              >
                <button type="button" aria-pressed={selected} onClick={() => onPick(t)} className="block w-full px-2.5 pt-2 pb-1 text-left cursor-pointer">
                  <span className="block text-[13px] font-semibold text-slate-900 break-words">{t.title}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {categoryLabel(board.categories, t.categoryCode)}
                    {t.difficulty !== null && <span className="ml-1.5 text-indigo-700 font-semibold">난이도 {t.difficulty}</span>}
                  </span>
                </button>
                <div className="flex items-center justify-between gap-2 px-2.5 pb-2">
                  <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                    <StatusBadge status={t.status} />
                    {t.isLong && <span className="font-semibold text-violet-700">장기미결과제</span>}
                    {t.followUpDate ? (
                      <span className={due ? "font-semibold text-rose-700" : ""}>{t.isLong ? "확인일" : "후속일"} {describeRelativeDate(t.followUpDate, today)}</span>
                    ) : (
                      <span>{describeLastWork(t.lastWorkDate, today)}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => onComplete(t)}
                    aria-label={`${t.title} 완료 처리`}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-600 hover:border-emerald-400 hover:text-emerald-700 cursor-pointer"
                  >
                    <Check className="size-3" aria-hidden /> 끝내기
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {isMobile && !query && filtered.length > 3 && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="w-full py-2.5 border-t border-slate-100 text-xs font-semibold text-indigo-700 cursor-pointer"
        >
          {showAll ? "접기" : `${filtered.length - 3}개 더 보기`}
        </button>
      )}
    </section>
  );
}

/** 하루 종일 띄워 두는 화면이라, 자정을 넘기면 오늘 날짜를 바꿉니다. */
function useToday(): string {
  const [today, setToday] = useState(todayIso);
  useEffect(() => {
    const check = () => setToday(todayIso());
    const timer = setInterval(check, 60_000);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, []);
  return today;
}

function ExportForm({
  today,
  teamName,
  onClose,
  onDone,
}: {
  today: string;
  teamName: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [scope, setScope] = useState<"me" | "team">("team");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const run = () => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await getWorkLogExport({ from, to, scope });
        if (!res.success) return setError(res.error);
        if (res.rows.length === 0) return setError("그 기간에는 기록이 없습니다.");
        const url = URL.createObjectURL(new Blob([buildWorkLogCsv(res.rows)], { type: "text/csv;charset=utf-8;" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = `${teamName}_업무일지_${from}_${to}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        onDone(`${res.rows.length}건을 내보냈습니다.`);
      } catch {
        setError("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      }
    });
  };

  const field = "px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white";
  return (
    <div className="mx-3 md:mx-4 mt-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 flex flex-wrap items-center gap-2">
      <span className="text-xs font-bold text-slate-800">업무일지 CSV 내보내기</span>
      <input type="date" aria-label="시작일" value={from} onChange={(e) => setFrom(e.target.value)} className={field} />
      <span className="text-xs text-slate-500">부터</span>
      <input type="date" aria-label="종료일" value={to} onChange={(e) => setTo(e.target.value)} className={field} />
      <select aria-label="내보낼 범위" value={scope} onChange={(e) => setScope(e.target.value === "me" ? "me" : "team")} className={field}>
        <option value="team">{teamName} 전체</option>
        <option value="me">내 기록만</option>
      </select>
      <button
        type="button"
        disabled={isPending}
        onClick={run}
        className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
      >
        {isPending ? "만드는 중" : "내려받기"}
      </button>
      <button type="button" onClick={onClose} className="px-2 py-1.5 text-xs font-semibold text-slate-600 hover:underline cursor-pointer">
        닫기
      </button>
      {error && (
        <p role="alert" className="w-full text-xs font-semibold text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function It0006Screen() {
  const { isMobile } = useAdaptiveViewport();
  const today = useToday();
  const [chosenTab, setTab] = useState<Tab | null>(null);
  /** 엑셀 파일 올리기는 탭 위에 잠깐 여는 화면입니다. 올리는 중에 탭을 눌러도 계속되도록 남겨 둡니다. */
  const [upload, setUpload] = useState<"never" | "open" | "hidden">("never");
  const currentTab = chosenTab ?? (isMobile ? "entry" : "grid");
  const tab = upload === "open" ? null : currentTab;
  /** 한 번 연 탭은 화면에 남겨 두어, 오가도 쓰던 내용이 그대로 있게 합니다. */
  const [visited, setVisited] = useState<ReadonlySet<Tab>>(new Set());
  const gridRef = useRef<WorkLogGridHandle>(null);
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const workDate = chosenDate ?? today;
  const [scope, setScope] = useState<"me" | "team">("me");
  const [board, setBoard] = useState<WorkBoardDto | null>(null);
  const [people, setPeople] = useState<WorkPersonDto[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadSeq, setReloadSeq] = useState(0);
  const [picked, setPicked] = useState<WorkTaskDto | null | undefined>(undefined);
  const [showExport, setShowExport] = useState(false);
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    getWorkBoard({ workDate, today, scope })
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setBoard(res.board);
          setLoadError(null);
        } else setLoadError(res.error);
      })
      .catch(() => {
        if (!cancelled) setLoadError("업무일지를 불러오지 못했습니다. 메뉴 권한과 네트워크를 확인해 주세요.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workDate, today, scope, reloadSeq]);

  useEffect(() => {
    let cancelled = false;
    getWorkPeople()
      .then((res) => {
        if (!cancelled && res.success) setPeople(res.people);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadSeq((n) => n + 1);
  }, []);
  const changeDate = (next: string) => {
    if (!isIsoDate(next) || next === workDate) return;
    setLoading(true);
    setChosenDate(next === today ? null : next);
  };
  const afterChange = useCallback(
    (message?: string) => {
      if (message) showToast(message);
      reload();
    },
    [reload, showToast]
  );
  const changeScope = (next: "me" | "team") => {
    if (next === scope) return;
    setLoading(true);
    setScope(next);
  };
  const complete = (t: WorkTaskDto) => {
    completeWorkTask({ taskId: t.taskId, closedDate: workDate })
      .then((res) => {
        if (res.success && picked?.taskId === t.taskId) setPicked(null);
        afterChange(res.success ? `'${t.title}' 업무를 완료했습니다.` : res.error);
      })
      .catch(() => showToast("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요."));
  };

  /** 처리예정이나 장기미결과제에서 고른 업무로 오늘 일지를 씁니다. 휴대폰에서는 빠른 입력으로 갑니다. */
  const startLog = (t: WorkTaskDto) => {
    if (isMobile) {
      setPicked(t);
      setTab("entry");
      return;
    }
    setTab("grid");
    gridRef.current?.continueTask(t);
  };

  const draftTask = useMemo(() => {
    if (!board || picked !== undefined) return null;
    const id = readWorkLogDraft(board.me.userId).taskId;
    return id === null ? null : board.tasks.find((t) => t.taskId === id) ?? null;
  }, [board, picked]);
  const task = picked === undefined ? draftTask : picked;

  const counts = board?.counts;
  const tabs: ReadonlyArray<{ key: Tab; label: string; count?: number; due?: number; dueLabel?: string }> = [
    { key: "grid", label: "업무일지 (그리드)" },
    { key: "todo", label: "처리예정(미처리)", count: counts?.todo, due: counts?.todoDue, dueLabel: "후속일이 된 업무" },
    { key: "long", label: "장기미결과제", count: counts?.long, due: counts?.longDue, dueLabel: "확인할 때가 된 과제" },
    { key: "entry", label: "빠른 입력" },
  ];

  const teamName = board?.team.teamName ?? "부서";
  const dateLabel = workDate === today ? "오늘" : formatKoreanDate(workDate);
  const iconButton = "p-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer";

  const entry = board && (
    <WorkLogEntry
      key={task ? `task-${task.taskId}` : "new"}
      board={board}
      people={people}
      workDate={workDate}
      today={today}
      isMobile={isMobile}
      task={task}
      focusOnMount={picked !== undefined}
      onPickTask={setPicked}
      onSaved={(message) => {
        setPicked(null);
        afterChange(message);
      }}
    />
  );
  const continueList = board && (
    <ContinueList board={board} today={today} selectedId={task?.taskId ?? null} isMobile={isMobile} onPick={setPicked} onComplete={complete} />
  );
  const dayList = board && (
    <WorkLogDayList
      logs={board.logs}
      categories={board.categories}
      teamName={teamName}
      dateLabel={dateLabel}
      scope={scope}
      isMobile={isMobile}
      onScopeChange={changeScope}
      onChanged={afterChange}
    />
  );

  return (
    <div className={`relative flex flex-col bg-slate-50 ${isMobile ? "min-h-full" : "h-full overflow-hidden"}`}>
      <header className="shrink-0 px-3 md:px-4 pt-3 bg-white border-b border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold">
              <Building2 className="size-3" /> {teamName}
            </span>
            <h1 className="text-sm md:text-base font-bold text-slate-900">업무일지</h1>
          </div>
          <div className="flex items-center gap-1.5">
            {tab === "entry" && (
              <>
                <button type="button" aria-label="하루 전" onClick={() => changeDate(shiftIsoDate(workDate, -1))} className={iconButton}>
                  <ChevronLeft className="size-3.5" />
                </button>
                <input
                  type="date"
                  aria-label="작업일"
                  value={workDate}
                  onChange={(e) => changeDate(e.target.value)}
                  className="px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <button type="button" aria-label="하루 뒤" onClick={() => changeDate(shiftIsoDate(workDate, 1))} className={iconButton}>
                  <ChevronRight className="size-3.5" />
                </button>
                {workDate !== today && (
                  <button
                    type="button"
                    onClick={() => changeDate(today)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    오늘로
                  </button>
                )}
              </>
            )}
            {!isMobile && (
              <button
                type="button"
                aria-pressed={upload === "open"}
                onClick={() => setUpload(upload === "open" ? "hidden" : "open")}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  upload === "open" ? "border-indigo-600 bg-indigo-50 text-indigo-700" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <FileUp className="size-3.5" aria-hidden /> 엑셀 파일 올리기
              </button>
            )}
            <button type="button" aria-label="새로고침" onClick={reload} className={iconButton}>
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              aria-label="업무 구분 추가"
              title="업무 구분 추가"
              aria-expanded={showCategoryForm}
              onClick={() => setShowCategoryForm((v) => !v)}
              className={iconButton}
            >
              <FolderPlus className="size-3.5" />
            </button>
            {(tab === "grid" || tab === "entry") && (
              <button
                type="button"
                aria-label="업무일지 CSV 내보내기"
                title="업무일지 CSV 내보내기"
                onClick={() => setShowExport((v) => !v)}
                className={iconButton}
              >
                <Download className="size-3.5" />
              </button>
            )}
          </div>
        </div>
        <div role="tablist" className="mt-1 flex items-center gap-1 overflow-x-auto">
          {tabs.map(({ key, label, count, due, dueLabel }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => {
                setTab(key);
                if (upload === "open") setUpload("hidden");
                setVisited((prev) => new Set(prev).add(key));
              }}
              className={`px-3 py-2 text-xs font-bold border-b-2 whitespace-nowrap cursor-pointer ${
                tab === key ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {label}
              {count !== undefined && (
                <span className={`ml-1.5 inline-block rounded-full px-1.5 text-[11px] ${tab === key ? "bg-indigo-100 text-indigo-800" : "bg-slate-100 text-slate-600"}`}>
                  <span className="sr-only"> </span>
                  {count}
                </span>
              )}
              {due !== undefined && due > 0 && (
                <span title={`${dueLabel} ${due}건`} className="ml-1 inline-block rounded-full bg-rose-600 px-1.5 text-[11px] text-white">
                  <span className="sr-only">{dueLabel} </span>
                  {due}
                </span>
              )}
            </button>
          ))}
        </div>
      </header>

      {showExport && (tab === "grid" || tab === "entry") && (
        <ExportForm
          today={today}
          teamName={teamName}
          onClose={() => setShowExport(false)}
          onDone={(message) => {
            setShowExport(false);
            showToast(message);
          }}
        />
      )}
      {showCategoryForm && board && (
        <WorkCategoryForm
          board={board}
          onClose={() => setShowCategoryForm(false)}
          onAdded={(message) => {
            setShowCategoryForm(false);
            afterChange(message);
          }}
        />
      )}
      {workDate !== today && tab === "entry" && (
        <p className="mx-3 md:mx-4 mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
          {formatKoreanDate(workDate)} 일지로 저장됩니다.
        </p>
      )}
      {loadError && (
        <p role="alert" className="mx-3 md:mx-4 mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          <AlertTriangle className="inline size-3.5 mr-1 -mt-0.5" aria-hidden />
          {loadError}
        </p>
      )}

      {!board && !loadError && <p className="py-12 text-center text-xs text-slate-500">업무일지를 불러오는 중입니다.</p>}

      {/* 탭을 오가도 작성 중이던 내용이 유지되도록 DOM에 보존합니다. */}
      {board && (
        <div className={tab === "grid" ? `min-h-0 ${isMobile ? "h-[70vh]" : "flex-1"}` : "hidden"}>
          <WorkLogGrid
            ref={gridRef}
            board={board}
            people={people}
            today={today}
            scope={scope}
            reloadSeq={reloadSeq}
            visible={tab === "grid"}
            onScopeChange={changeScope}
            onSaved={afterChange}
            onExport={() => setShowExport(true)}
          />
        </div>
      )}
      {board &&
        (["todo", "long"] as const).map(
          (mode) =>
            visited.has(mode) && (
              <div key={mode} className={tab === mode ? `min-h-0 ${isMobile ? "h-[70vh]" : "flex-1"}` : "hidden"}>
                <WorkTodoGrid
                  mode={mode}
                  board={board}
                  people={people}
                  today={today}
                  reloadSeq={reloadSeq}
                  visible={tab === mode}
                  onChanged={afterChange}
                  onStartLog={startLog}
                />
              </div>
            )
        )}
      {board && upload !== "never" && (
        <div className={upload === "open" ? `min-h-0 ${isMobile ? "" : "flex-1 overflow-y-auto"}` : "hidden"}>
          <WorkFileUpload board={board} people={people} today={today} onChanged={afterChange} onClose={() => setUpload("hidden")} />
        </div>
      )}
      {board && (
        <div className={tab === "entry" ? `p-3 md:p-4 ${isMobile ? "" : "flex-1 min-h-0 overflow-y-auto"}` : "hidden"}>
          {isMobile ? (
            <div className="flex flex-col gap-3">
              {continueList}
              {entry}
              {dayList}
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(240px,320px)_minmax(0,1fr)] gap-4 items-start max-w-[1280px]">
              {continueList}
              <div className="flex flex-col gap-4 min-w-0">
                {entry}
                {dayList}
              </div>
            </div>
          )}
        </div>
      )}

      {toast && (
        <div role="status" className="fixed z-50 left-1/2 -translate-x-1/2 bottom-20 md:bottom-8 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
