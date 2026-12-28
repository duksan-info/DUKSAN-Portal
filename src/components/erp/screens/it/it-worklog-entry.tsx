"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { AlertTriangle, CornerDownRight, X } from "lucide-react";
import {
  getWorkSuggestions,
  saveWorkLog,
  type WorkBoardDto,
  type WorkTaskDto,
} from "@/app/actions/it/it-worklog-actions";
import {
  describeLastWork,
  describeRelativeDate,
  findSecretKinds,
  formatMinutes,
  getActiveToken,
  isWorkStatus,
  parseDurationInput,
  parseQuickInput,
  rankCategoryCandidates,
  removeToken,
  searchCategories,
  searchPeople,
  statusToContinue,
  type ActiveToken,
  type WorkPersonDto,
  type WorkRequesterDto,
  type WorkStatus,
} from "@/lib/worklog-parse";
import { DIFFICULTY_RUBRIC } from "@/lib/job-survey";
import { CascadingJobSelect, CategorySelect, categoryLabel, RequesterPicker, StatusPicker } from "./it-worklog-shared";

const DURATION_PRESETS = [30, 60, 120, 240] as const;

type EntryDraft = {
  text: string;
  taskId: number | null;
  categoryCode: string | null;
  requesters: WorkRequesterDto[] | null;
  minutes: number | null;
  status: WorkStatus;
  followUpDate: string;
};

const EMPTY_DRAFT: EntryDraft = {
  text: "",
  taskId: null,
  categoryCode: null,
  requesters: null,
  minutes: null,
  status: "진행",
  followUpDate: "",
};

const draftKey = (userId: string) => `duksan_portal_worklog_draft:${userId}`;

export function readWorkLogDraft(userId: string): EntryDraft {
  try {
    const raw = window.localStorage.getItem(draftKey(userId));
    if (!raw) return EMPTY_DRAFT;
    const d = JSON.parse(raw) as Partial<EntryDraft>;
    return {
      text: typeof d.text === "string" ? d.text : "",
      taskId: typeof d.taskId === "number" ? d.taskId : null,
      categoryCode: typeof d.categoryCode === "string" ? d.categoryCode : null,
      requesters: Array.isArray(d.requesters) ? d.requesters : null,
      minutes: typeof d.minutes === "number" ? d.minutes : null,
      status: isWorkStatus(d.status) ? d.status : "진행",
      followUpDate: typeof d.followUpDate === "string" ? d.followUpDate : "",
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

function writeWorkLogDraft(userId: string, draft: EntryDraft) {
  try {
    // 비밀번호로 보이는 값은 브라우저에도 남기지 않습니다.
    if (draft.text.trim() && findSecretKinds(draft.text).length === 0) window.localStorage.setItem(draftKey(userId), JSON.stringify(draft));
    else window.localStorage.removeItem(draftKey(userId));
  } catch {
    // 저장 공간을 쓸 수 없는 브라우저에서는 임시 보관 없이 동작합니다.
  }
}

/** 이어쓸 업무의 정보를 입력 칸의 시작값으로 바꿉니다. 이미 된 후속일은 비워서 다음 날짜를 새로 정하게 합니다. */
function fieldsOfTask(task: WorkTaskDto | null, workDate: string) {
  const due = task?.followUpDate ? task.followUpDate <= workDate : false;
  return {
    categoryCode: task?.categoryCode ?? null,
    requesters: task ? task.requesters : null,
    status: task ? statusToContinue(task) : ("진행" as WorkStatus),
    followUpDate: due ? "" : (task?.followUpDate ?? ""),
  };
}

type Suggestion = { key: string; similarTasks: WorkTaskDto[]; categoryCodes: string[] };

export function WorkLogEntry({
  board,
  people,
  workDate,
  today,
  isMobile,
  task,
  focusOnMount,
  onPickTask,
  onSaved,
}: {
  board: WorkBoardDto;
  people: WorkPersonDto[];
  workDate: string;
  today: string;
  isMobile: boolean;
  /** 이어쓰는 업무. 바뀌면 부모가 key로 이 컴포넌트를 새로 만듭니다. */
  task: WorkTaskDto | null;
  focusOnMount: boolean;
  onPickTask: (task: WorkTaskDto | null) => void;
  onSaved: (message: string) => void;
}) {
  const userId = board.me.userId;
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [isPending, startTransition] = useTransition();

  // 임시 보관된 글이 지금 고른 업무의 것이면 칸까지 되살리고, 업무를 바꾼 경우에는 글만 가져옵니다.
  const [initial] = useState(() => {
    const d = readWorkLogDraft(userId);
    return d.text && d.taskId === (task?.taskId ?? null) ? d : { ...EMPTY_DRAFT, ...fieldsOfTask(task, workDate), text: d.text, minutes: d.minutes };
  });
  const [text, setText] = useState(initial.text);
  const [categoryCode, setCategoryCode] = useState(initial.categoryCode);
  const [requesters, setRequesters] = useState(initial.requesters);
  const [minutes, setMinutes] = useState(initial.minutes);
  const [customMinutes, setCustomMinutes] = useState("");
  const [status, setStatus] = useState<WorkStatus>(initial.status);
  const [difficulty, setDifficulty] = useState<number | null>(task?.difficulty ?? null);
  const [followUpDate, setFollowUpDate] = useState(initial.followUpDate);
  const [reviewerId, setReviewerId] = useState("");
  const [coWorkerIds, setCoWorkerIds] = useState<string[]>([]);
  const [showExtra, setShowExtra] = useState({
    difficulty: Boolean(task?.difficulty),
    followUp: Boolean(initial.followUpDate || task?.followUpDate),
    coWorker: false,
    reviewer: false,
  });
  const [token, setToken] = useState<ActiveToken | null>(null);
  const [tokenIndex, setTokenIndex] = useState(0);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [dismissedKey, setDismissedKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [secretWarning, setSecretWarning] = useState<string | null>(null);

  const { categories, members } = board;
  const hasTask = task !== null;

  const parsed = useMemo(
    () => parseQuickInput({ text, hasTask, readDuration: minutes === null, people, categories }),
    [text, hasTask, minutes, people, categories]
  );
  const effectiveRequesters = useMemo(() => {
    const base = requesters ?? [];
    return [...base, ...parsed.requesters.filter((p) => !base.some((b) => b.userId === p.userId))];
  }, [requesters, parsed.requesters]);
  const effectiveMinutes = minutes ?? parsed.minutes;
  const effectiveCategory = parsed.categoryCode ?? categoryCode;
  const deptLabel = [...new Set(effectiveRequesters.map((r) => r.deptName).filter(Boolean))].join(", ") || board.team.teamName;

  useEffect(() => {
    if (focusOnMount) textRef.current?.focus();
  }, [focusOnMount]);

  useEffect(() => {
    writeWorkLogDraft(userId, {
      text,
      taskId: task?.taskId ?? null,
      categoryCode,
      requesters,
      minutes,
      status,
      followUpDate,
    });
  }, [userId, task, text, categoryCode, requesters, minutes, status, followUpDate]);

  // 새 업무를 적는 동안 비슷한 기존 업무와 구분 후보를 찾아 둡니다.
  const suggestTitle = hasTask ? "" : parsed.title;
  const suggestContent = hasTask ? "" : parsed.content.slice(0, 500);
  useEffect(() => {
    if (suggestTitle.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      getWorkSuggestions({ title: suggestTitle, content: suggestContent })
        .then((res) => {
          if (!cancelled && res.success) {
            setSuggestion({ key: suggestTitle, similarTasks: res.similarTasks, categoryCodes: res.categoryCodes });
          }
        })
        .catch(() => {
          // 추천은 없어도 저장할 수 있으므로 조용히 넘어갑니다.
        });
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [suggestTitle, suggestContent]);

  const candidates = useMemo(() => {
    const codes =
      suggestion && suggestTitle.length >= 2
        ? suggestion.categoryCodes
        : rankCategoryCandidates({
            text: "",
            history: [],
            recentCodes: [...new Set(board.tasks.map((t) => t.categoryCode).filter((c): c is string => Boolean(c)))],
            categories,
          });
    return codes.map((code) => categories.find((c) => c.code === code)).filter((c) => c !== undefined);
  }, [suggestion, suggestTitle, board.tasks, categories]);

  const similarTasks =
    !hasTask && suggestion && suggestTitle.length >= 3 && suggestion.key !== dismissedKey ? suggestion.similarTasks : [];

  const tokenOptions = useMemo(() => {
    if (!token) return [];
    return token.kind === "@"
      ? searchPeople(people, token.query, 7).map((p) => ({ id: p.userId, main: p.name, sub: p.deptName || "부서 없음", person: p }))
      : searchCategories(categories, token.query, 7).map((c) => ({ id: c.code, main: c.name, sub: c.group, person: null }));
  }, [token, people, categories]);

  const syncToken = (value: string, caret: number) => {
    setToken(getActiveToken(value, caret));
    setTokenIndex(0);
  };

  const pickToken = (index: number) => {
    const option = tokenOptions[index];
    if (!token || !option) return;
    const next = removeToken(text, token);
    // 이어서 바로 타자를 쳐도 커서가 어긋나지 않게 화면 반영과 커서 이동을 한 번에 끝냅니다.
    flushSync(() => {
      if (option.person) {
        const p = option.person;
        const base = requesters ?? [];
        if (!base.some((r) => r.userId === p.userId)) {
          setRequesters([...base, { userId: p.userId, name: p.name, deptName: p.deptName }]);
        }
      } else {
        setCategoryCode(option.id);
      }
      setText(next.text);
      setToken(null);
    });
    textRef.current?.focus();
    textRef.current?.setSelectionRange(next.caret, next.caret);
  };

  const save = (allowSecret = false) => {
    if (isPending) return;
    setError(null);
    setSecretWarning(null);
    if (!hasTask && !parsed.title) return setError("첫 줄에 업무 제목을 적어 주세요.");
    if (hasTask && !parsed.content.trim()) return setError("작업내용을 적어 주세요.");
    if (!hasTask && !effectiveCategory) return setError("구분을 골라 주세요.");

    startTransition(async () => {
      try {
        const res = await saveWorkLog({
          workDate,
          taskId: task?.taskId ?? null,
          title: hasTask ? undefined : parsed.title,
          content: parsed.content,
          categoryCode: effectiveCategory,
          status,
          difficulty: showExtra.difficulty ? difficulty : undefined,
          followUpDate: followUpDate || null,
          requesters: effectiveRequesters,
          workMinutes: effectiveMinutes,
          reviewerUserId: reviewerId || null,
          coWorkerIds,
          allowSecret,
        });
        if (!res.success) {
          if (res.code === "SECRET") setSecretWarning(res.error);
          else setError(res.error);
          return;
        }
        writeWorkLogDraft(userId, EMPTY_DRAFT);
        setText("");
        setCategoryCode(null);
        setRequesters(null);
        setMinutes(null);
        setCustomMinutes("");
        setStatus("진행");
        setDifficulty(null);
        setFollowUpDate("");
        setReviewerId("");
        setCoWorkerIds([]);
        setShowExtra({ difficulty: false, followUp: false, coWorker: false, reviewer: false });
        setSuggestion(null);
        setDismissedKey("");
        onSaved(res.count > 1 ? `공동 작업자까지 ${res.count}건 저장했습니다.` : "저장했습니다.");
        textRef.current?.focus();
      } catch {
        setError("서버에 연결하지 못했습니다. 쓰던 글은 남아 있으니 잠시 후 다시 저장해 주세요.");
      }
    });
  };

  const extraButton = (label: string, key: keyof typeof showExtra) =>
    showExtra[key] ? null : (
      <button
        type="button"
        onClick={() => setShowExtra((s) => ({ ...s, [key]: true }))}
        className="px-2.5 py-1 rounded-full border border-dashed border-slate-300 text-xs text-slate-600 hover:border-indigo-400 hover:text-indigo-700 cursor-pointer"
      >
        + {label}
      </button>
    );

  const fieldRow = "flex flex-wrap items-center gap-x-2 gap-y-1.5";
  const fieldLabel = "w-14 shrink-0 text-xs font-semibold text-slate-500";

  return (
    <section
      aria-label="빠른 입력"
      className="rounded-xl border border-slate-200 bg-white"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
          e.preventDefault();
          save();
        }
      }}
    >
      <div className="p-3 border-b border-slate-100">
        {task && (
          <div className="mb-2 rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-2">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[13px] font-bold text-indigo-900 break-words min-w-0">
                <CornerDownRight className="inline size-3.5 mr-1 -mt-0.5" aria-hidden />
                {task.title}
              </p>
              <button
                type="button"
                onClick={() => onPickTask(null)}
                className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
              >
                <X className="size-3" /> 새 업무로
              </button>
            </div>
            {!task.lastWorkDate && task.plan && (
              <div className="mt-1 flex items-start justify-between gap-2">
                <p className="max-h-40 min-w-0 overflow-auto whitespace-pre-wrap break-words text-xs text-slate-700">{task.plan}</p>
                {!text.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setText(task.plan);
                      textRef.current?.focus();
                    }}
                    className="shrink-0 text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                  >
                    내용에 넣기
                  </button>
                )}
              </div>
            )}
            {task.lastContent && (
              <details className="mt-1">
                <summary className="text-xs text-indigo-800 cursor-pointer">
                  지난 기록 보기 ({describeRelativeDate(task.lastWorkDate, today)})
                </summary>
                <p className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words text-xs text-slate-700">{task.lastContent}</p>
              </details>
            )}
          </div>
        )}

        {!hasTask && (
          <div className="mb-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
              <span className="text-xs font-bold text-slate-800">직무 선택 (업무 L1 ➔ 단위 L2 ➔ 구분 L3~)</span>
              {candidates.length > 0 && !effectiveCategory && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[11px] text-slate-400">최근/추천:</span>
                  {candidates.slice(0, 3).map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      title={c.remark || undefined}
                      onClick={() => setCategoryCode(c.code)}
                      className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-700 hover:border-indigo-400 hover:text-indigo-700 cursor-pointer"
                    >
                      {c.l1Name ? `${c.l1Name}·` : ""}
                      {c.group}·{c.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <CascadingJobSelect
              categories={categories}
              value={effectiveCategory}
              onChange={setCategoryCode}
            />
          </div>
        )}

        <div className="relative">
          <textarea
            ref={textRef}
            value={text}
            rows={isMobile ? 5 : hasTask ? 4 : 5}
            aria-label={hasTask ? "작업내용" : "작업제목과 작업내용"}
            placeholder={
              hasTask
                ? "> 오늘 수행한 작업내용을 적으세요 (예: 견적입력시 출력값이...)"
                : "첫 줄에 작업제목 (예: 견적입력_DUKSAN 출력값 오류)\n> 다음 줄부터 작업내용 (예: 견적입력시 출력값이...)"
            }
            onChange={(e) => {
              setText(e.target.value);
              syncToken(e.target.value, e.target.selectionStart);
            }}
            onClick={(e) => syncToken(text, e.currentTarget.selectionStart)}
            onBlur={() => setToken(null)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || !token || tokenOptions.length === 0) return;
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const n = tokenOptions.length;
                setTokenIndex((i) => (i + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
              } else if ((e.key === "Enter" && !e.ctrlKey && !e.metaKey) || e.key === "Tab") {
                e.preventDefault();
                pickToken(tokenIndex);
              } else if (e.key === "Escape") {
                setToken(null);
              }
            }}
            className={`w-full resize-y rounded-lg border border-slate-300 px-3 py-2 leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 ${
              isMobile ? "text-base" : "text-[13px]"
            }`}
          />
          {token && tokenOptions.length > 0 && (
            <ul
              role="listbox"
              aria-label={token.kind === "@" ? "요청자 후보" : "구분 후보"}
              className="absolute z-30 left-2 top-full -mt-1 w-72 max-w-[calc(100%-1rem)] rounded-lg border border-slate-200 bg-white shadow-lg py-1"
            >
              {tokenOptions.map((o, i) => (
                <li key={o.id} role="option" aria-selected={i === tokenIndex}>
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pickToken(i);
                    }}
                    className={`w-full px-2.5 py-1.5 text-left text-xs cursor-pointer ${i === tokenIndex ? "bg-indigo-50" : "hover:bg-slate-50"}`}
                  >
                    <span className="font-semibold text-slate-800">{o.main}</span>
                    <span className="ml-1.5 text-slate-500">{o.sub}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          <b className="font-semibold">@이름</b> 요청자, <b className="font-semibold">#구분</b>, 글 끝에{" "}
          <b className="font-semibold">1.5h</b> 작업시간
        </p>

        {similarTasks.length > 0 && (
          <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-amber-900">비슷한 업무가 있습니다. 이어서 쓸까요?</p>
              <button
                type="button"
                onClick={() => setDismissedKey(suggestion?.key ?? "")}
                className="text-xs text-amber-800 hover:underline cursor-pointer"
              >
                새 업무로 저장
              </button>
            </div>
            <ul className="mt-1.5 flex flex-col gap-1">
              {similarTasks.map((t) => (
                <li key={t.taskId}>
                  <button
                    type="button"
                    onClick={() => {
                      // 첫 줄은 기존 업무 제목으로 대신하고 내용만 넘깁니다.
                      writeWorkLogDraft(userId, { ...EMPTY_DRAFT, text: parsed.content, minutes: effectiveMinutes });
                      onPickTask(t);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-white border border-amber-200 text-left hover:border-amber-400 cursor-pointer"
                  >
                    <span className="min-w-0 truncate text-xs font-semibold text-slate-800">{t.title}</span>
                    <span className="shrink-0 text-xs text-slate-500">
                      {t.status} · {describeLastWork(t.lastWorkDate, today)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="p-3 flex flex-col gap-2.5">
        {hasTask && (
          <div className="flex items-start gap-2">
            <span className={`${fieldLabel} pt-1`}>직무</span>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              {effectiveCategory ? (
                <span className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800">
                  {categoryLabel(categories, effectiveCategory)}
                  {!parsed.categoryCode && (
                    <button
                      type="button"
                      aria-label="직무 다시 고르기"
                      onClick={() => setCategoryCode(null)}
                      className="p-0.5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-white cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </span>
              ) : (
                <CategorySelect categories={categories} value={null} onChange={setCategoryCode} />
              )}
            </div>
          </div>
        )}

        <div className={fieldRow}>
          <span className={fieldLabel}>요청자</span>
          <RequesterPicker value={effectiveRequesters} people={people} onChange={setRequesters} />
          <span className="text-xs text-slate-500">부서 {deptLabel}</span>
        </div>

        <div className={fieldRow}>
          <span className={fieldLabel}>시간</span>
          {DURATION_PRESETS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={effectiveMinutes === m}
              onClick={() => {
                setCustomMinutes("");
                setMinutes(minutes === m ? null : m);
              }}
              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                effectiveMinutes === m
                  ? "bg-indigo-600 border-indigo-600 text-white"
                  : "bg-white border-slate-300 text-slate-600 hover:border-indigo-400"
              }`}
            >
              {formatMinutes(m)}
            </button>
          ))}
          <input
            type="text"
            aria-label="작업시간 직접 입력"
            value={customMinutes}
            placeholder="예: 1.5"
            onChange={(e) => {
              setCustomMinutes(e.target.value);
              setMinutes(parseDurationInput(e.target.value));
            }}
            className={`w-20 px-2 py-1 text-xs border rounded-lg bg-white focus:outline-none focus:border-indigo-500 ${
              customMinutes.trim() && parseDurationInput(customMinutes) === null ? "border-rose-400" : "border-slate-300"
            }`}
          />
          {effectiveMinutes !== null && !(DURATION_PRESETS as readonly number[]).includes(effectiveMinutes) && (
            <span className="text-xs font-semibold text-indigo-700">{formatMinutes(effectiveMinutes)}</span>
          )}
        </div>

        <div className={fieldRow}>
          <span className={fieldLabel}>상태</span>
          <StatusPicker value={status} onChange={setStatus} />
          {extraButton("난이도(1~5)", "difficulty")}
          {status !== "완료" && extraButton("후속일", "followUp")}
          {members.length > 1 && extraButton("공동 작업자", "coWorker")}
          {members.length > 1 && extraButton("검토자", "reviewer")}
        </div>

        {showExtra.difficulty && (
          <div className={fieldRow}>
            <span className={fieldLabel}>난이도</span>
            {DIFFICULTY_RUBRIC.map((r) => {
              const on = difficulty === r.level;
              return (
                <button
                  key={r.level}
                  type="button"
                  title={r.description}
                  aria-pressed={on}
                  onClick={() => setDifficulty(on ? null : r.level)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                    on
                      ? "bg-indigo-600 border-indigo-600 text-white"
                      : "bg-white border-slate-300 text-slate-600 hover:border-indigo-400"
                  }`}
                >
                  {r.shortLabel}
                </button>
              );
            })}
          </div>
        )}

        {showExtra.followUp && status !== "완료" && (
          <div className={fieldRow}>
            <label htmlFor="worklog-followup" className={fieldLabel}>
              후속일
            </label>
            <input
              id="worklog-followup"
              type="date"
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
              className="px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-500"
            />
            <span className="text-xs text-slate-500">그날부터 이어쓰기 목록 맨 위에 나옵니다.</span>
          </div>
        )}
        {showExtra.coWorker && (
          <div className={fieldRow}>
            <span className={fieldLabel}>공동 작업</span>
            {members
              .filter((m) => m.userId.toLowerCase() !== userId.toLowerCase())
              .map((m) => {
                const on = coWorkerIds.includes(m.userId);
                return (
                  <button
                    key={m.userId}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setCoWorkerIds(on ? coWorkerIds.filter((x) => x !== m.userId) : [...coWorkerIds, m.userId])}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                      on ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-slate-300 text-slate-600 hover:border-indigo-400"
                    }`}
                  >
                    {m.name}
                  </button>
                );
              })}
            <span className="text-xs text-slate-500">같은 내용이 사람마다 한 건씩 저장됩니다.</span>
          </div>
        )}
        {showExtra.reviewer && (
          <div className={fieldRow}>
            <label htmlFor="worklog-reviewer" className={fieldLabel}>
              검토자
            </label>
            <select
              id="worklog-reviewer"
              value={reviewerId}
              onChange={(e) => setReviewerId(e.target.value)}
              className="px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="">없음</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {secretWarning && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
            <p className="text-xs font-semibold text-rose-800">
              <AlertTriangle className="inline size-3.5 mr-1 -mt-0.5" aria-hidden />
              {secretWarning} 일지에는 남기지 않는 편이 안전합니다.
            </p>
            <div className="mt-1.5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setSecretWarning(null);
                  textRef.current?.focus();
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
              >
                글 고치기
              </button>
              <button
                type="button"
                onClick={() => save(true)}
                className="px-2.5 py-1 rounded-lg border border-rose-300 bg-white text-rose-700 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
              >
                비밀번호가 아니므로 저장
              </button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="text-xs font-semibold text-rose-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-0.5">
          {!isMobile && <span className="text-xs text-slate-400">Ctrl+Enter</span>}
          <button
            type="button"
            disabled={isPending}
            onClick={() => save()}
            className={`rounded-lg bg-indigo-600 text-white font-bold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer ${
              isMobile ? "w-full py-3 text-sm" : "px-5 py-2 text-xs"
            }`}
          >
            {isPending ? "저장 중" : "저장"}
          </button>
        </div>
      </div>
    </section>
  );
}
