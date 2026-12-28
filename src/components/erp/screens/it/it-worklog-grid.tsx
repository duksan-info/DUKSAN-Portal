"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, ClipboardPaste, CornerDownRight, FolderInput, Search, Trash2, X } from "lucide-react";
import {
  deleteWorkLog,
  getWorkLogGrid,
  getWorkSuggestions,
  patchWorkLog,
  saveWorkLog,
  type WorkBoardDto,
  type WorkGridRowDto,
  type WorkLogPatch,
  type WorkTaskDto,
} from "@/app/actions/it/it-worklog-actions";
import {
  describeLastWork,
  findSecretKinds,
  findSimilarTasks,
  findSnippet,
  formatMinutes,
  GRID_PAGE_SIZE,
  isIsoDate,
  isWorkStatus,
  normalizeGridEntry,
  normalizeKey,
  parseDurationInput,
  parseWorkDate,
  resolveRequesterText,
  searchCategories,
  searchPeople,
  searchTerms,
  shiftIsoDate,
  statusToContinue,
  WORK_STATUSES,
  type WorkCategoryDto,
  type WorkPersonDto,
  type WorkRequesterDto,
  type WorkStatus,
} from "@/lib/worklog-parse";
import { DIFFICULTY_RUBRIC } from "@/lib/job-survey";
import { useSheetFilter } from "@/components/ui/sheet-layout";
import { ItCornerMenuTh, ItFilterBanner, ItGridLayoutControls, ItResizableTh, ItRowNumberTd } from "./it-grid-layout-controls";
import { useItGridLayout, type ItGridColumnDef } from "./use-it-grid-layout";
import { ComboCell, ContentCell, TextCell, type ComboOption } from "./it-worklog-grid-cells";
import { WorkLogPaste, type WorkLogPasteHandle } from "./it-worklog-paste";
import { CategorySelect, describeReview, PickButton, reviewDate, reviewOptions, WORK_STATUS_STYLE } from "./it-worklog-shared";

// ============================================================================
// 열과 기간
// ============================================================================

const GRID_COLUMNS: ItGridColumnDef[] = [
  { id: "date", label: "작업일", defaultWidth: 96, minWidth: 80 },
  { id: "l1", label: "업무(L1)", defaultWidth: 88, minWidth: 64 },
  { id: "group", label: "단위(L2)", defaultWidth: 112, minWidth: 64 },
  { id: "category", label: "구분(L3)", defaultWidth: 136, minWidth: 80 },
  { id: "title", label: "작업제목", defaultWidth: 220, minWidth: 120, required: true },
  { id: "content", label: "작업내용", defaultWidth: 440, minWidth: 180 },
  { id: "requester", label: "요청자", defaultWidth: 116, minWidth: 72 },
  { id: "dept", label: "부서", defaultWidth: 88, minWidth: 60 },
  { id: "minutes", label: "시간", defaultWidth: 72, minWidth: 56 },
  { id: "difficulty", label: "난이도", defaultWidth: 76, minWidth: 58 },
  { id: "status", label: "상태", defaultWidth: 68, minWidth: 56 },
  { id: "worker", label: "작업자", defaultWidth: 72, minWidth: 56 },
  { id: "followUp", label: "후속일", defaultWidth: 92, minWidth: 80, defaultVisible: false },
  { id: "reviewer", label: "검토", defaultWidth: 76, minWidth: 56, defaultVisible: false },
];
const COLUMN_IDS = GRID_COLUMNS.map((c) => c.id);
const ACTION_WIDTH = 88;
const FIXED_WIDTH = 40 + 34 + ACTION_WIDTH;

type Period = "today" | "week" | "month" | "all" | "custom";
const PERIOD_LABELS: Record<Period, string> = { today: "오늘", week: "최근 7일", month: "이번 달", all: "전체 기간", custom: "기간 지정" };
/** 기간이 길면 일지가 한 화면에 다 오지 않으므로 서버에서 찾고 쪽을 나눕니다. */
const isWide = (period: Period) => period === "all" || period === "custom";

function periodRange(period: Period, today: string, custom: { from: string; to: string }): { from: string; to: string } {
  if (period === "today") return { from: today, to: today };
  if (period === "week") return { from: shiftIsoDate(today, -6), to: today };
  if (period === "month") return { from: `${today.slice(0, 7)}-01`, to: shiftIsoDate(`${shiftIsoDate(`${today.slice(0, 7)}-28`, 4).slice(0, 7)}-01`, -1) };
  if (period === "all") return { from: "1900-01-01", to: "2999-12-31" };
  return custom;
}

/** 기간 전체에서 찾는 칸. 글자를 칠 때마다 표를 다시 그리지 않도록 잠깐 멈췄을 때만 찾습니다. */
function WideSearch({ initial, className, onSearch }: { initial: string; className: string; onSearch: (query: string) => void }) {
  const [text, setText] = useState(initial);
  const latest = useRef({ onSearch, sent: initial.trim() });
  useEffect(() => {
    latest.current.onSearch = onSearch;
  });
  const send = (value: string) => {
    if (value.trim() === latest.current.sent) return;
    latest.current.sent = value.trim();
    latest.current.onSearch(value.trim());
  };
  useEffect(() => {
    const timer = setTimeout(() => {
      if (text.trim() === latest.current.sent) return;
      latest.current.sent = text.trim();
      latest.current.onSearch(text.trim());
    }, 400);
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <input
      ref={(el) => {
        if (el && initial && !el.dataset.ready) {
          el.dataset.ready = "1";
          el.focus();
        }
      }}
      type="search"
      aria-label="지난 일지 찾기"
      placeholder="제목, 내용, 요청자, 작업자"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) send(text);
      }}
      className={className}
    />
  );
}

const requesterNames = (list: readonly WorkRequesterDto[]) => list.map((r) => r.name).filter(Boolean).join(", ");
const requesterDepts = (list: readonly WorkRequesterDto[], fallbackDept = "부서") =>
  [...new Set(list.map((r) => r.deptName).filter(Boolean))].join(", ") || fallbackDept;
const shortDate = (iso: string, today: string) => (iso.slice(0, 4) === today.slice(0, 4) ? iso.slice(5).replace("-", "/") : iso);

// ============================================================================
// 새 행 (저장 전)
// ============================================================================

type Draft = {
  id: string;
  /** 이어쓰는 업무. 제목을 다시 고치면 풀립니다. */
  taskId: number | null;
  workDate: string;
  title: string;
  content: string;
  /** 단계별 선택 중인 직무 L1(업무) / L2(단위) 필터 */
  pickedL1?: string;
  pickedL2?: string;
  categoryCode: string | null;
  requesters: WorkRequesterDto[];
  minutesText: string;
  status: WorkStatus;
  difficulty: number | null;
  followUpDate: string | null;
  reviewerUserId: string | null;
  saving: boolean;
  error: string | null;
  secret: boolean;
  similar: WorkTaskDto | null;
  candidates: string[];
  /** 아직 일지가 없는 처리예정 업무를 이어 쓸 때, 등록해 둔 내용 */
  plan: string;
};

const newId = () => `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function blankDraft(): Draft {
  return {
    id: newId(),
    taskId: null,
    workDate: "",
    title: "",
    content: "",
    categoryCode: null,
    requesters: [],
    minutesText: "",
    status: "진행",
    difficulty: null,
    followUpDate: null,
    reviewerUserId: null,
    saving: false,
    error: null,
    secret: false,
    similar: null,
    candidates: [],
    plan: "",
  };
}

const isBlankDraft = (d: Draft) =>
  !d.title.trim() &&
  !d.content.trim() &&
  !d.categoryCode &&
  d.requesters.length === 0 &&
  !d.minutesText.trim() &&
  d.difficulty === null &&
  !d.taskId;

const draftStorageKey = (userId: string) => `duksan_portal_worklog_grid:${userId}`;

function readDrafts(userId: string): Draft[] {
  try {
    const list = JSON.parse(window.localStorage.getItem(draftStorageKey(userId)) || "[]") as Array<Partial<Draft>>;
    const drafts = (Array.isArray(list) ? list : []).map((d) => ({
      ...blankDraft(),
      taskId: typeof d.taskId === "number" ? d.taskId : null,
      workDate: isIsoDate(d.workDate) ? d.workDate : "",
      title: String(d.title ?? ""),
      content: String(d.content ?? ""),
      categoryCode: typeof d.categoryCode === "string" ? d.categoryCode : null,
      requesters: Array.isArray(d.requesters) ? d.requesters : [],
      minutesText: String(d.minutesText ?? ""),
      status: isWorkStatus(d.status) ? d.status : ("진행" as const),
      difficulty: typeof d.difficulty === "number" && d.difficulty >= 1 && d.difficulty <= 5 ? d.difficulty : null,
      followUpDate: isIsoDate(d.followUpDate) ? d.followUpDate : null,
      reviewerUserId: typeof d.reviewerUserId === "string" ? d.reviewerUserId : null,
      plan: String(d.plan ?? ""),
    }));
    return [...drafts.filter((d) => !isBlankDraft(d)), blankDraft()];
  } catch {
    return [blankDraft()];
  }
}

function storeDrafts(userId: string, drafts: Draft[]) {
  try {
    // 비밀번호로 보이는 값은 브라우저에도 남기지 않습니다.
    const keep = drafts.filter((d) => !isBlankDraft(d) && !d.saving && findSecretKinds(d.title, d.content).length === 0);
    if (keep.length > 0) window.localStorage.setItem(draftStorageKey(userId), JSON.stringify(keep));
    else window.localStorage.removeItem(draftStorageKey(userId));
  } catch {
    // 저장 공간을 쓸 수 없는 브라우저에서는 임시 보관 없이 동작합니다.
  }
}

// ============================================================================
// 저장된 행의 상태
// ============================================================================

type RowNote = { error: string; patch: WorkLogPatch | null; secret: boolean };

const TASK_FIELDS = ["title", "categoryCode", "status", "difficulty", "followUpDate", "isLong", "requesters"] as const;

function applyPatch(rows: WorkGridRowDto[], target: WorkGridRowDto, patch: WorkLogPatch): WorkGridRowDto[] {
  const taskPart: Partial<WorkGridRowDto> = {};
  for (const f of TASK_FIELDS) if (patch[f] !== undefined) Object.assign(taskPart, { [f]: patch[f] });
  if (patch.status === "완료") taskPart.followUpDate = null;
  return rows.map((r) => {
    if (r.logId === target.logId) return { ...r, ...patch, ...taskPart } as WorkGridRowDto;
    return r.taskId === target.taskId && Object.keys(taskPart).length > 0 ? { ...r, ...taskPart } : r;
  });
}

/** 다른 사람 일지의 내용 칸에 스크롤 없이 보이는 줄 수 */
const OTHERS_LINES = 8;

/** 찾은 말이 접힌 줄에 있으면 그 부분을 따로 보여 줍니다. */
function FoundIn({ content, terms, hiddenFrom }: { content: string; terms: readonly string[]; hiddenFrom: number }) {
  const hit = findSnippet(content, terms);
  if (!hit || hit.line < hiddenFrom - 1) return null;
  return (
    <span className="block px-1.5 pb-1 text-[11px] leading-relaxed text-slate-600 break-words">
      {hit.line + 1}번째 줄: {hit.before}
      <mark className="rounded-sm bg-amber-200 px-0.5 font-semibold text-slate-900">{hit.hit}</mark>
      {hit.after}
    </span>
  );
}

export type WorkLogGridHandle = {
  /** 업무를 새 행에 넣고 작업내용 칸으로 갑니다. */
  continueTask: (task: WorkTaskDto) => void;
};

export function WorkLogGrid({
  ref,
  board,
  people,
  today,
  scope,
  reloadSeq,
  visible,
  onScopeChange,
  onSaved,
  onExport,
}: {
  ref?: Ref<WorkLogGridHandle>;
  board: WorkBoardDto;
  people: WorkPersonDto[];
  today: string;
  scope: "me" | "team";
  /** 다른 탭에서 저장했을 때 올라가는 번호 */
  reloadSeq: number;
  visible: boolean;
  onScopeChange: (scope: "me" | "team") => void;
  /** 그리드에서 저장했음을 알립니다. message가 있으면 화면 아래에 잠깐 보여 줍니다. */
  onSaved: (message?: string) => void;
  onExport: () => void;
}) {
  const { me, members, categories, tasks } = board;
  const [period, setPeriod] = useState<Period>("week");
  const [custom, setCustom] = useState({ from: shiftIsoDate(today, -30), to: today });
  const { from, to } = periodRange(period, today, custom);
  const wide = isWide(period);
  /** 서버에서 찾는 말. 기간이 길 때만 씁니다. */
  const [wideQuery, setWideQuery] = useState("");
  const query = wide ? wideQuery : "";
  const terms = useMemo(() => searchTerms(query), [query]);
  const [page, setPage] = useState(0);

  const [rows, setRows] = useState<WorkGridRowDto[]>([]);
  const [found, setFound] = useState({ total: 0, minutes: 0 });
  /** 지금 보이는 표가 어떤 조건으로 읽은 것인지. 조건과 다르면 아직 찾는 중입니다. */
  const [shownKey, setShownKey] = useState("");
  const viewKey = [from, to, scope, query, page].join("|");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [notes, setNotes] = useState<Record<number, RowNote>>({});
  const [savingIds, setSavingIds] = useState<ReadonlySet<number>>(new Set());
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const pasteRef = useRef<WorkLogPasteHandle>(null);

  // --- 새 행: 이벤트가 겹쳐도 최신 값을 읽도록 ref와 state를 함께 갱신합니다.
  const [drafts, setDraftState] = useState<Draft[]>(() => readDrafts(me.userId));
  const draftsRef = useRef(drafts);
  const setDrafts = useCallback(
    (fn: (prev: Draft[]) => Draft[]) => {
      const next = fn(draftsRef.current);
      const last = next[next.length - 1];
      draftsRef.current = last && isBlankDraft(last) && !last.saving ? next : [...next, blankDraft()];
      setDraftState(draftsRef.current);
      storeDrafts(me.userId, draftsRef.current);
    },
    [me.userId]
  );
  const updateDraft = useCallback(
    (id: string, patch: Partial<Draft>) =>
      setDrafts((prev) =>
        prev.map((d) => (d.id === id ? { ...d, workDate: d.workDate || today, error: null, secret: false, ...patch } : d))
      ),
    [setDrafts, today]
  );

  // --- 저장된 행: 같은 행의 저장은 차례대로 보내고, 저장 중에 온 조회 결과로 덮어쓰지 않습니다.
  const revs = useRef(new Map<number, number>());
  const chains = useRef(new Map<number, Promise<void>>());
  const pending = useRef(0);
  const mutationSeq = useRef(0);
  const notesRef = useRef(notes);
  const [refreshSeq, setRefreshSeq] = useState(0);
  const refresh = useCallback(() => setRefreshSeq((n) => n + 1), []);

  const setNote = useCallback((logId: number, note: RowNote | null) => {
    const next = { ...notesRef.current };
    if (note) next[logId] = note;
    else delete next[logId];
    notesRef.current = next;
    setNotes(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const startedAt = mutationSeq.current;
    getWorkLogGrid({ from, to, scope, query, page })
      .then((res) => {
        if (cancelled) return;
        if (!res.success) {
          setLoadError(res.error);
          return;
        }
        // 조회하는 동안 칸을 고쳤으면 이 결과는 이미 옛것입니다.
        if (pending.current > 0 || mutationSeq.current !== startedAt) {
          if (pending.current === 0) refresh();
          return;
        }
        // 지우거나 고쳐서 마지막 쪽이 비었으면 첫 쪽으로 갑니다.
        if (res.rows.length === 0 && page > 0) {
          setPage(0);
          return;
        }
        setLoadError(null);
        setFound({ total: res.total, minutes: res.totalMinutes });
        setShownKey([from, to, scope, query, page].join("|"));
        for (const r of res.rows) revs.current.set(r.logId, r.revNo);
        setRows((prev) => res.rows.map((r) => (notesRef.current[r.logId] ? (prev.find((p) => p.logId === r.logId) ?? r) : r)));
        const alive = new Set(res.rows.map((r) => r.logId));
        setSelected((prev) => new Set([...prev].filter((id) => alive.has(id))));
      })
      .catch(() => {
        if (!cancelled) setLoadError("업무일지를 불러오지 못했습니다. 네트워크를 확인해 주세요.");
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [from, to, scope, query, page, reloadSeq, refreshSeq, refresh]);

  // 하루 종일 띄워 두므로 화면으로 돌아올 때와 2분마다 새로 읽습니다. 칸을 쓰는 중이면 건너뜁니다.
  useEffect(() => {
    if (!visible) return;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      if (rootRef.current?.querySelector("[data-grid-col]:focus")) return;
      refresh();
    };
    const timer = setInterval(tick, 120_000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, [visible, refresh]);

  const commit = useCallback(
    (row: WorkGridRowDto, patch: WorkLogPatch, allowSecret = false, doneMessage?: string) => {
      mutationSeq.current += 1;
      pending.current += 1;
      setRows((prev) => applyPatch(prev, row, patch));
      setSavingIds((prev) => new Set(prev).add(row.logId));
      const before = chains.current.get(row.logId) ?? Promise.resolve();
      const run = before.then(async () => {
        const kept = notesRef.current[row.logId]?.patch ?? {};
        const merged = { ...kept, ...patch };
        try {
          const res = await patchWorkLog({
            logId: row.logId,
            revNo: revs.current.get(row.logId) ?? row.revNo,
            patch: merged,
            allowSecret,
          });
          if (res.success) {
            revs.current.set(row.logId, res.revNo);
            setNote(row.logId, null);
          } else setNote(row.logId, { error: res.error, patch: merged, secret: res.code === "SECRET" });
        } catch {
          setNote(row.logId, { error: "서버에 연결하지 못해 저장되지 않았습니다.", patch: merged, secret: false });
        }
      });
      const tracked = run.finally(() => {
        pending.current -= 1;
        if (chains.current.get(row.logId) === tracked) {
          chains.current.delete(row.logId);
          setSavingIds((prev) => {
            const next = new Set(prev);
            next.delete(row.logId);
            return next;
          });
        }
        if (pending.current === 0) onSaved(notesRef.current[row.logId] ? undefined : doneMessage);
      });
      chains.current.set(row.logId, tracked);
    },
    [onSaved, setNote]
  );

  const remove = (row: WorkGridRowDto) => {
    setDeleteId(null);
    mutationSeq.current += 1;
    deleteWorkLog({ logId: row.logId, revNo: revs.current.get(row.logId) ?? row.revNo })
      .then((res) => {
        if (res.success) {
          setRows((prev) => prev.filter((r) => r.logId !== row.logId));
          onSaved("지웠습니다.");
        } else setNote(row.logId, { error: res.error, patch: null, secret: false });
      })
      .catch(() => setNote(row.logId, { error: "서버에 연결하지 못해 지우지 못했습니다.", patch: null, secret: false }));
  };

  // ==========================================================================
  // 새 행 저장, 이어쓰기
  // ==========================================================================

  const focusCell = useCallback((rowKey: string, colId: string) => {
    setTimeout(() => {
      rootRef.current?.querySelector<HTMLElement>(`tr[data-grid-row="${rowKey}"] [data-grid-col="${colId}"]`)?.focus();
    }, 0);
  }, []);

  const linkFields = useCallback(
    (t: WorkTaskDto, d: Draft): Partial<Draft> => ({
      taskId: t.taskId,
      title: t.title,
      categoryCode: d.categoryCode ?? t.categoryCode,
      requesters: d.requesters.length > 0 ? d.requesters : t.requesters,
      status: statusToContinue(t),
      difficulty: d.difficulty ?? t.difficulty,
      // 이미 된 후속일은 비워서 다음 날짜를 새로 정하게 합니다.
      followUpDate: d.followUpDate ?? (t.followUpDate && t.followUpDate > today ? t.followUpDate : null),
      similar: null,
      plan: t.lastWorkDate ? "" : t.plan,
    }),
    [today]
  );
  const findOpenTask = useCallback(
    (title: string) => {
      const key = normalizeKey(title);
      return key ? tasks.find((t) => normalizeKey(t.title) === key) : undefined;
    },
    [tasks]
  );

  const saveDraft = useCallback(
    (id: string, allowSecret = false) => {
      let d = draftsRef.current.find((x) => x.id === id);
      if (!d || d.saving || isBlankDraft(d)) return;
      const entry = normalizeGridEntry(d);
      if (!entry.ok) return updateDraft(id, { error: entry.error });
      if (d.taskId === null) {
        const open = findOpenTask(entry.title);
        if (open) d = { ...d, ...linkFields(open, d) };
      }
      if (d.taskId !== null && !entry.content.trim()) {
        return updateDraft(id, { ...d, error: "이어 쓸 작업내용을 적으면 저장됩니다." });
      }
      const target = d;
      updateDraft(id, { saving: true });
      mutationSeq.current += 1;
      saveWorkLog({
        workDate: target.workDate || today,
        taskId: target.taskId,
        title: entry.title,
        content: entry.content,
        categoryCode: target.categoryCode,
        status: target.status,
        difficulty: target.difficulty,
        followUpDate: target.followUpDate,
        requesters: target.requesters,
        workMinutes: entry.minutes,
        reviewerUserId: target.reviewerUserId,
        allowSecret,
        allowUncategorized: true,
      })
        .then((res) => {
          if (res.success) {
            setDrafts((prev) => prev.filter((x) => x.id !== id));
            onSaved(query ? "저장했습니다. 지금은 찾은 일지만 보입니다." : undefined);
          } else updateDraft(id, { saving: false, error: res.error, secret: res.code === "SECRET" });
        })
        .catch(() => updateDraft(id, { saving: false, error: "서버에 연결하지 못해 저장되지 않았습니다. 내용은 남아 있습니다." }));
    },
    [findOpenTask, linkFields, onSaved, query, setDrafts, today, updateDraft]
  );

  /** Enter: 이 행을 저장하고 다음 빈 행에서 계속 씁니다. */
  const saveAndNext = (id: string) => {
    saveDraft(id);
    const saved = draftsRef.current.find((d) => d.id === id);
    if (saved && !saved.saving) return focusCell(id, saved.taskId !== null ? "content" : "title");
    const blank = draftsRef.current.find((d) => isBlankDraft(d) && !d.saving);
    if (blank) focusCell(blank.id, "title");
  };

  /** 저장된 행이나 비슷한 업무에서 오늘 날짜로 이어 씁니다. */
  const continueTask = (t: WorkTaskDto) => {
    const waiting = draftsRef.current.find((d) => d.taskId === t.taskId && !d.saving);
    if (waiting) return focusCell(waiting.id, "content");
    const blank = draftsRef.current.find((d) => isBlankDraft(d) && !d.saving);
    if (!blank) return;
    updateDraft(blank.id, { ...linkFields(t, blank), workDate: today });
    focusCell(blank.id, "content");
  };
  useImperativeHandle(ref, () => ({ continueTask }));

  const suggest = (id: string, title: string, content: string) => {
    if (title.trim().length < 2) return;
    getWorkSuggestions({ title, content })
      .then((res) => {
        const d = draftsRef.current.find((x) => x.id === id);
        if (!res.success || !d || d.saving || d.title !== title || d.taskId !== null) return;
        setDrafts((prev) =>
          prev.map((x) => (x.id === id ? { ...x, similar: res.similarTasks[0] ?? null, candidates: res.categoryCodes } : x))
        );
      })
      .catch(() => {
        // 추천은 없어도 저장할 수 있으므로 조용히 넘어갑니다.
      });
  };

  // ==========================================================================
  // 칸별 후보
  // ==========================================================================

  const categoryByCode = useMemo(() => new Map(categories.map((c) => [c.code, c])), [categories]);
  const memberName = useMemo(() => new Map(members.map((m) => [m.userId, m.name])), [members]);

  const categoryOptions =
    (candidates: readonly string[], filterL1?: string, filterL2?: string) => (q: string) => {
      const pool = categories.filter(
        (c) =>
          (!filterL1 || (c.l1Name || "IT") === filterL1) &&
          (!filterL2 || c.group === filterL2)
      );
      const head: WorkCategoryDto[] = q
        ? []
        : candidates
            .map((code) => categoryByCode.get(code))
            .filter((c): c is WorkCategoryDto => c !== undefined && pool.includes(c));
      const rest = searchCategories(pool, q, q ? 16 : pool.length).filter((c) => !head.includes(c));
      return [...head, ...rest].map((c) => ({
        id: c.code,
        label: c.name,
        sub: c.l1Name ? `${c.l1Name} › ${c.group}` : c.group,
      }));
    };
  const l1Options = (q: string): ComboOption[] => {
    const l1s = [...new Set(categories.filter((c) => c.isActive !== false).map((c) => c.l1Name || "IT"))];
    return l1s
      .filter((name) => !q || normalizeKey(name).includes(normalizeKey(q)))
      .map((name) => ({ id: name, label: name }));
  };
  const l2Options = (filterL1?: string) => (q: string): ComboOption[] => {
    const active = categories.filter(
      (c) => c.isActive !== false && (!filterL1 || (c.l1Name || "IT") === filterL1)
    );
    const seen = new Set<string>();
    const list: ComboOption[] = [];
    for (const c of active) {
      const key = `${c.l1Name || "IT"}|${c.group}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!q || normalizeKey(`${c.group} ${c.l1Name ?? ""}`).includes(normalizeKey(q))) {
        list.push({ id: key, label: c.group, sub: c.l1Name || "IT" });
      }
    }
    return list;
  };
  const personOptions = (q: string): ComboOption[] => {
    if (!q) return [];
    const hits = searchPeople(people, q, 7).map((p) => ({ id: p.userId, label: p.name, sub: p.deptName || "부서 없음" }));
    return hits.some((h) => normalizeKey(h.label) === normalizeKey(q)) ? hits : [...hits, { id: "external", label: q, sub: "외부 요청자" }];
  };
  const taskOptions = (q: string): ComboOption[] => {
    const key = normalizeKey(q);
    const hits = key
      ? [...new Set([...tasks.filter((t) => normalizeKey(t.title).includes(key)), ...findSimilarTasks(q, tasks)])]
      : tasks;
    return hits.slice(0, 8).map((t) => ({
      id: String(t.taskId),
      label: t.title,
      sub: t.followUpDate && t.followUpDate <= today ? "후속일 지남" : `${t.status} · ${describeLastWork(t.lastWorkDate, today)}`,
    }));
  };
  const statusOptions = (q: string) => WORK_STATUSES.filter((s) => s.includes(q)).map((s) => ({ id: s, label: s }));
  const difficultyOptions = (q: string): ComboOption[] =>
    DIFFICULTY_RUBRIC.filter((d) => !q || d.shortLabel.includes(q) || d.title.includes(q)).map((d) => ({
      id: String(d.level),
      label: d.shortLabel,
      sub: d.title.slice(2),
    }));
  const difficultyLabel = (level: number | null) =>
    level ? (DIFFICULTY_RUBRIC.find((d) => d.level === level)?.shortLabel ?? String(level)) : "";
  const reviewerOptions = (q: string) =>
    members.filter((m) => m.name.includes(q)).map((m) => ({ id: m.userId, label: m.name }));

  const mergeRequester = (text: string, option: ComboOption | null, known: WorkRequesterDto[]) => {
    const person = option && option.id !== "external" ? people.find((p) => p.userId === option.id) : undefined;
    const picked = person ? [{ userId: person.userId, name: person.name, deptName: person.deptName }] : [];
    return resolveRequesterText(text, [...picked, ...known], people);
  };

  // ==========================================================================
  // 열 설정, 필터, 선택
  // ==========================================================================

  const layout = useItGridLayout("worklog:grid", GRID_COLUMNS, 36);
  const filter = useSheetFilter<WorkGridRowDto>({
    items: rows,
    columnIds: COLUMN_IDS,
    getCellValue: (r, colId) => {
      const c = r.categoryCode ? categoryByCode.get(r.categoryCode) : undefined;
      switch (colId) {
        case "date":
          return r.workDate;
        case "l1":
          return c?.l1Name ?? "";
        case "group":
          return c?.group ?? "";
        case "category":
          return c?.name ?? r.categoryCode ?? "미분류";
        case "title":
          return r.title;
        case "content":
          return r.content;
        case "requester":
          return requesterNames(r.requesters);
        case "dept":
          return requesterDepts(r.requesters, board.team.teamName);
        case "minutes":
          return r.workMinutes ? String(r.workMinutes / 60) : "";
        case "difficulty":
          return difficultyLabel(r.difficulty);
        case "status":
          return r.status;
        case "worker":
          return r.workerName;
        case "followUp":
          return r.followUpDate ?? "";
        case "reviewer":
          return r.reviewerUserId ? (memberName.get(r.reviewerUserId) ?? r.reviewerUserId) : "";
        default:
          return "";
      }
    },
  });
  const shown = filter.filteredItems;
  const selectable = shown.filter((r) => r.isMine);
  const selectedRows = rows.filter((r) => selected.has(r.logId) && r.isMine);
  const allSelected = selectable.length > 0 && selectable.every((r) => selected.has(r.logId));
  /** 열 필터를 걸지 않았으면 다음 쪽까지 합친 건수와 시간을 보입니다. */
  const whole = shown.length === rows.length;
  const totalMinutes = whole ? found.minutes : shown.reduce((sum, r) => sum + (r.workMinutes ?? 0), 0);
  const searching = loaded && !loadError && shownKey !== viewKey;
  const pages = Math.ceil(found.total / GRID_PAGE_SIZE);
  const nearQuery = filter.filterState.quickSearch;

  const changePeriod = (next: Period) => {
    if (next === period) return;
    setPage(0);
    if (isWide(next) && !wide) {
      setWideQuery(nearQuery.trim());
      filter.setQuickSearch("");
    } else if (!isWide(next) && wide) filter.setQuickSearch(wideQuery);
    setPeriod(next);
  };
  const uncategorized = rows.filter((r) => r.isMine && !r.categoryCode).length;

  /** 고른 행의 업무. 같은 업무의 행이 여럿이면 업무 값은 한 번만 보내면 됩니다. */
  const selectedTasks = [...new Map(selectedRows.map((r) => [r.taskId, r])).values()];
  const bulkApply = (patch: WorkLogPatch) => {
    for (const r of selectedTasks) commit(r, patch);
    setSelected(new Set());
  };
  /** 업무를 처리예정(todo)이나 장기미결과제(몇 달 뒤 확인할지)로 보냅니다. 써 둔 일지는 그대로 남습니다. */
  const sendTo = (list: readonly WorkGridRowDto[], value: string) => {
    const followUpDate = reviewDate(today, value === "todo" ? "none" : value);
    for (const r of list) {
      if (value === "todo") {
        const status = r.status === "진행" || r.status === "완료" ? { status: "대기" as const } : {};
        commit(r, { isLong: false, ...status }, false, `처리예정으로 ${list.length}건 보냈습니다.`);
      } else {
        const status = r.status === "완료" ? { status: "대기" as const } : {};
        commit(r, { isLong: true, followUpDate, ...status }, false, `장기미결과제로 ${list.length}건 옮겼습니다. ${describeReview(followUpDate, today)}`);
      }
    }
    setSelected(new Set());
  };
  const sendGroups = [
    { label: "처리예정", options: [{ value: "todo", label: "처리예정으로 (상태 대기)" }] },
    { label: "장기미결과제로 옮기고 다시 볼 날", options: reviewOptions(today) },
  ];

  // ==========================================================================
  // 화면
  // ==========================================================================

  const restLines = Math.max(1, Math.round((layout.rowHeight - 8) / 20) + 2);
  const cellTd = "align-top border-r border-slate-100 p-0.5";
  const widthOf = (colId: string, fallback: number) => {
    const w = layout.widths[colId] ?? fallback;
    return { width: `${w}px`, maxWidth: `${w}px` };
  };
  const readonlyText = "block px-1.5 py-1 text-xs leading-relaxed text-slate-600 break-words";

  const renderDraftCell = (d: Draft, colId: string) => {
    const category = d.categoryCode ? categoryByCode.get(d.categoryCode) : undefined;
    const enter = () => saveAndNext(d.id);
    switch (colId) {
      case "date":
        return (
          <TextCell
            colId={colId}
            label="작업일"
            value={shortDate(d.workDate || today, today)}
            editValue={d.workDate || today}
            onEnter={enter}
            onCommit={(text) => {
              const iso = parseWorkDate(text, today);
              updateDraft(d.id, iso ? { workDate: iso } : { error: "작업일은 12/23 또는 2026-12-23처럼 적어 주세요." });
            }}
          />
        );
      case "l1": {
        const defaultL1 =
          category?.l1Name ??
          d.pickedL1 ??
          (() => {
            const uniq = [...new Set(categories.filter((c) => c.isActive !== false).map((c) => c.l1Name || "IT"))];
            return uniq.length === 1 ? uniq[0] : "";
          })();
        return (
          <ComboCell
            colId={colId}
            label="업무(L1)"
            value={defaultL1}
            placeholder="업무"
            strict
            openWhenEmpty
            getOptions={l1Options}
            onEnter={enter}
            onCommit={(_, option) => {
              const nextL1 = option?.id ?? "";
              if (!nextL1) return;
              if (category && (category.l1Name || "IT") !== nextL1) {
                updateDraft(d.id, { pickedL1: nextL1, pickedL2: "", categoryCode: null });
              } else {
                updateDraft(d.id, { pickedL1: nextL1 });
              }
            }}
          />
        );
      }
      case "group": {
        const effL1 = category?.l1Name ?? d.pickedL1;
        return (
          <ComboCell
            colId={colId}
            label="단위(L2)"
            value={category?.group ?? d.pickedL2 ?? ""}
            placeholder="단위"
            strict
            openWhenEmpty
            getOptions={l2Options(effL1)}
            onEnter={enter}
            onCommit={(_, option) => {
              if (!option) return;
              const [optL1, optL2] = option.id.split("|");
              if (category && (category.group !== optL2 || (category.l1Name || "IT") !== optL1)) {
                updateDraft(d.id, { pickedL1: optL1, pickedL2: optL2, categoryCode: null });
              } else {
                updateDraft(d.id, { pickedL1: optL1, pickedL2: optL2 });
              }
            }}
          />
        );
      }
      case "category":
        return (
          <ComboCell
            colId={colId}
            label="구분(L3)"
            value={category?.name ?? ""}
            placeholder="구분"
            strict
            openWhenEmpty
            getOptions={categoryOptions(d.candidates, d.pickedL1, d.pickedL2)}
            onEnter={enter}
            onCommit={(_, option) => {
              const picked = option?.id ? categoryByCode.get(option.id) : undefined;
              updateDraft(d.id, {
                categoryCode: option?.id ?? null,
                pickedL1: picked?.l1Name ?? d.pickedL1,
                pickedL2: picked?.group ?? d.pickedL2,
              });
            }}
          />
        );
      case "title":
        return (
          <>
            <ComboCell
              colId={colId}
              label="업무 제목"
              value={d.title}
              placeholder="새 제목 (↓ 이어쓸 업무)"
              openWhenEmpty
              className="font-semibold"
              getOptions={taskOptions}
              onEnter={enter}
              onCommit={(text, option) => {
                const task = option ? tasks.find((t) => String(t.taskId) === option.id) : findOpenTask(text);
                if (task) {
                  updateDraft(d.id, linkFields(task, d));
                  if (option) focusCell(d.id, "content");
                } else {
                  updateDraft(d.id, { title: text, taskId: null, similar: null, plan: "" });
                  suggest(d.id, text, d.content);
                }
              }}
            />
            {d.taskId !== null && (
              <span className="flex items-center gap-1 px-1.5 pb-1 text-[11px] font-semibold text-indigo-700">
                <CornerDownRight className="size-3" aria-hidden /> 이어쓰기
              </span>
            )}
            {d.taskId === null && d.similar && (
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (!d.similar) return;
                  updateDraft(d.id, linkFields(d.similar, d));
                  focusCell(d.id, "content");
                }}
                className="block w-full px-1.5 pb-1 text-left text-[11px] text-amber-800 hover:underline cursor-pointer"
              >
                비슷한 업무에 이어쓰기: {d.similar.title}
              </button>
            )}
          </>
        );
      case "content":
        return (
          <>
            <ContentCell
              colId={colId}
              label="작업내용"
              value={d.content}
              placeholder="> 작업내용"
              restLines={8}
              onEnter={enter}
              onCommit={(text) => updateDraft(d.id, { content: text })}
            />
            {d.plan && !d.content.trim() && (
              <button
                type="button"
                tabIndex={-1}
                title={d.plan}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  updateDraft(d.id, { content: d.plan, plan: "" });
                  // 같은 행 안에서 한 번 나갔다 돌아와야 넣은 글이 칸에 나타납니다. 행 밖으로 나가면 저장되어 버립니다.
                  focusCell(d.id, "title");
                  focusCell(d.id, "content");
                }}
                className="block w-full truncate px-1.5 pb-1 text-left text-[11px] text-indigo-700 hover:underline cursor-pointer"
              >
                처리예정 내용 넣기: {d.plan.replace(/\s*\n\s*/g, " ")}
              </button>
            )}
          </>
        );
      case "requester":
        return (
          <ComboCell
            colId={colId}
            label="요청자"
            value={requesterNames(d.requesters)}
            placeholder="요청자"
            multiple
            autoPick
            getOptions={personOptions}
            onEnter={enter}
            onCommit={(text, option) => updateDraft(d.id, { requesters: mergeRequester(text, option, d.requesters) })}
          />
        );
      case "dept":
        return <span className={readonlyText}>{isBlankDraft(d) ? "" : requesterDepts(d.requesters, board.team.teamName)}</span>;
      case "minutes":
        return (
          <TextCell
            colId={colId}
            label="작업시간"
            value={d.minutesText}
            placeholder="1.5"
            onEnter={enter}
            onCommit={(text) => updateDraft(d.id, { minutesText: text })}
          />
        );
      case "difficulty":
        return (
          <ComboCell
            colId={colId}
            label="업무난이도"
            value={difficultyLabel(d.difficulty)}
            placeholder="1~5"
            strict
            openWhenEmpty
            getOptions={difficultyOptions}
            onEnter={enter}
            onCommit={(_, option) => updateDraft(d.id, { difficulty: option ? Number(option.id) : null })}
          />
        );
      case "status":
        return (
          <ComboCell
            colId={colId}
            label="상태"
            value={isBlankDraft(d) ? "" : d.status}
            placeholder="진행"
            strict
            getOptions={statusOptions}
            onEnter={enter}
            onCommit={(_, option) => option && isWorkStatus(option.id) && updateDraft(d.id, { status: option.id })}
          />
        );
      case "worker":
        return <span className={readonlyText}>{isBlankDraft(d) ? "" : me.name}</span>;
      case "followUp":
        return (
          <TextCell
            colId={colId}
            label="후속일"
            value={d.followUpDate ? shortDate(d.followUpDate, today) : ""}
            editValue={d.followUpDate ?? ""}
            onEnter={enter}
            onCommit={(text) => {
              const iso = parseWorkDate(text, today, "future");
              updateDraft(d.id, iso || !text.trim() ? { followUpDate: iso } : { error: "후속일은 12/30처럼 적어 주세요." });
            }}
          />
        );
      case "reviewer":
        return (
          <ComboCell
            colId={colId}
            label="검토자"
            value={d.reviewerUserId ? (memberName.get(d.reviewerUserId) ?? "") : ""}
            strict
            getOptions={reviewerOptions}
            onEnter={enter}
            onCommit={(_, option) => updateDraft(d.id, { reviewerUserId: option?.id ?? null })}
          />
        );
      default:
        return null;
    }
  };

  const renderRowCell = (r: WorkGridRowDto, colId: string) => {
    const category = r.categoryCode ? categoryByCode.get(r.categoryCode) : undefined;
    const reviewer = r.reviewerUserId ? (memberName.get(r.reviewerUserId) ?? r.reviewerUserId) : "";
    if (colId === "l1") return <span className={readonlyText}>{category?.l1Name ?? ""}</span>;
    if (colId === "group") return <span className={readonlyText}>{category?.group ?? ""}</span>;
    if (colId === "dept") return <span className={readonlyText}>{requesterDepts(r.requesters, board.team.teamName)}</span>;
    if (colId === "worker") return <span className={readonlyText}>{r.workerName}</span>;
    if (!r.isMine) {
      const text: Record<string, string> = {
        date: shortDate(r.workDate, today),
        category: category?.name ?? r.categoryCode ?? "미분류",
        title: r.title,
        content: r.content,
        requester: requesterNames(r.requesters),
        minutes: formatMinutes(r.workMinutes),
        difficulty: difficultyLabel(r.difficulty),
        status: r.status,
        followUp: r.followUpDate ? shortDate(r.followUpDate, today) : "",
        reviewer,
      };
      return (
        <span className={`${readonlyText} ${colId === "content" ? "whitespace-pre-wrap max-h-40 overflow-auto" : ""}`}>{text[colId] ?? ""}</span>
      );
    }
    const fail = (error: string) => setNote(r.logId, { error, patch: null, secret: false });
    switch (colId) {
      case "date":
        return (
          <TextCell
            colId={colId}
            label="작업일"
            value={shortDate(r.workDate, today)}
            editValue={r.workDate}
            onCommit={(text) => {
              const iso = parseWorkDate(text, today);
              if (iso) commit(r, { workDate: iso });
              else fail("작업일을 읽을 수 없어 고치지 않았습니다. 12/23 또는 2026-12-23처럼 적어 주세요.");
            }}
          />
        );
      case "category":
        return (
          <ComboCell
            colId={colId}
            label="구분"
            value={category?.name ?? r.categoryCode ?? ""}
            placeholder="미분류"
            className={r.categoryCode ? "" : "placeholder:text-amber-700"}
            strict
            openWhenEmpty
            getOptions={categoryOptions([])}
            onCommit={(_, option) => commit(r, { categoryCode: option?.id ?? null })}
          />
        );
      case "title":
        return (
          <TextCell
            colId={colId}
            label="업무 제목"
            className="font-semibold"
            wrap
            value={r.title}
            onCommit={(text) => (text.trim() ? commit(r, { title: text.trim() }) : fail("업무 제목은 비울 수 없습니다."))}
          />
        );
      case "content":
        return (
          <ContentCell
            colId={colId}
            label="작업내용"
            value={r.content}
            restLines={restLines}
            onCommit={(text) => commit(r, { content: text.trimEnd() })}
          />
        );
      case "requester":
        return (
          <ComboCell
            colId={colId}
            label="요청자"
            value={requesterNames(r.requesters)}
            multiple
            autoPick
            getOptions={personOptions}
            onCommit={(text, option) => commit(r, { requesters: mergeRequester(text, option, r.requesters) })}
          />
        );
      case "minutes":
        return (
          <TextCell
            colId={colId}
            label="작업시간"
            value={formatMinutes(r.workMinutes)}
            onCommit={(text) => {
              const minutes = parseDurationInput(text);
              if (minutes !== null || !text.trim()) commit(r, { workMinutes: minutes });
              else fail("시간을 읽을 수 없어 고치지 않았습니다. 1.5 또는 30분처럼 적어 주세요.");
            }}
          />
        );
      case "difficulty":
        return (
          <ComboCell
            colId={colId}
            label="업무난이도"
            value={difficultyLabel(r.difficulty)}
            placeholder="-"
            strict
            openWhenEmpty
            getOptions={difficultyOptions}
            onCommit={(_, option) => commit(r, { difficulty: option ? Number(option.id) : null })}
          />
        );
      case "status":
        return (
          <ComboCell
            colId={colId}
            label="상태"
            value={r.status}
            className={`text-center font-semibold ${WORK_STATUS_STYLE[r.status] ?? ""}`}
            strict
            getOptions={statusOptions}
            onCommit={(_, option) => option && isWorkStatus(option.id) && commit(r, { status: option.id })}
          />
        );
      case "followUp":
        return (
          <TextCell
            colId={colId}
            label="후속일"
            value={r.followUpDate ? shortDate(r.followUpDate, today) : ""}
            editValue={r.followUpDate ?? ""}
            onCommit={(text) => {
              const iso = parseWorkDate(text, today, "future");
              if (iso || !text.trim()) commit(r, { followUpDate: iso });
              else fail("후속일을 읽을 수 없어 고치지 않았습니다. 12/30처럼 적어 주세요.");
            }}
          />
        );
      case "reviewer":
        return (
          <ComboCell
            colId={colId}
            label="검토자"
            value={reviewer}
            strict
            getOptions={reviewerOptions}
            onCommit={(_, option) => commit(r, { reviewerUserId: option?.id ?? null })}
          />
        );
      default:
        return null;
    }
  };

  const noteRow = (key: string, text: string, actions: React.ReactNode) => (
    <tr key={key} className="bg-rose-50">
      <td colSpan={layout.visibleColumns.length + 3} className="px-3 py-1.5 border-b border-rose-100">
        <span role="alert" className="flex flex-wrap items-center gap-2 text-xs font-semibold text-rose-700">
          <AlertTriangle className="size-3.5" aria-hidden />
          {text}
          {actions}
        </span>
      </td>
    </tr>
  );
  const noteButton = "px-2 py-0.5 rounded-md border border-rose-300 bg-white text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer";
  const field = "px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-indigo-500";
  const toolButton =
    "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer";

  return (
    <div
      ref={rootRef}
      className="flex h-full min-h-0 flex-col bg-white"
      onPasteCapture={(e) => {
        // 칸 하나에 넣는 글은 그대로 두고, 엑셀에서 여러 칸을 복사했을 때만 붙여넣기 확인 영역으로 보냅니다.
        const raw = e.clipboardData.getData("text");
        if (!raw.includes("\t") || (e.target as HTMLElement).id === "worklog-paste") return;
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        setPasteOpen(true);
        pasteRef.current?.add(raw);
      }}
    >
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-1.5">
          <select aria-label="기간" value={period} onChange={(e) => changePeriod(e.target.value as Period)} className={field}>
            {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
              <option key={p} value={p}>
                {PERIOD_LABELS[p]}
              </option>
            ))}
          </select>
          {period === "custom" && (
            <>
              <input
                type="date"
                aria-label="시작일"
                value={custom.from}
                max={custom.to}
                onChange={(e) => {
                  if (!isIsoDate(e.target.value)) return;
                  setPage(0);
                  setCustom({ ...custom, from: e.target.value });
                }}
                className={field}
              />
              <input
                type="date"
                aria-label="종료일"
                value={custom.to}
                min={custom.from}
                onChange={(e) => {
                  if (!isIsoDate(e.target.value)) return;
                  setPage(0);
                  setCustom({ ...custom, to: e.target.value });
                }}
                className={field}
              />
            </>
          )}
          <div role="group" aria-label="보기 범위" className="inline-flex rounded-lg border border-slate-300 overflow-hidden">
            {(["me", "team"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={scope === s}
                onClick={() => {
                  setPage(0);
                  onScopeChange(s);
                }}
                className={`px-2.5 py-1 text-xs font-semibold cursor-pointer ${scope === s ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
              >
                {s === "me" ? "내 기록" : board.team.teamName}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" aria-hidden />
            {wide ? (
              <WideSearch
                initial={wideQuery}
                className={`${field} pl-7 w-60`}
                onSearch={(q) => {
                  setPage(0);
                  setWideQuery(q);
                }}
              />
            ) : (
              <input
                type="search"
                aria-label="그리드에서 찾기"
                placeholder="찾기 (Enter: 전체 기간)"
                value={nearQuery}
                onChange={(e) => filter.setQuickSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing && nearQuery.trim()) changePeriod("all");
                }}
                className={`${field} pl-7 w-52`}
              />
            )}
          </div>
          {!wide && nearQuery.trim() && (
            <button
              type="button"
              onClick={() => changePeriod("all")}
              className="rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
            >
              전체 기간에서 찾기
            </button>
          )}
          <span className="text-xs text-slate-500" role={terms.length > 0 ? "status" : undefined}>
            {searching ? (terms.length > 0 ? "찾는 중" : "불러오는 중") : `${terms.length > 0 ? "찾은 일지 " : ""}${(whole ? found.total : shown.length).toLocaleString("ko-KR")}건`}
            {!searching && totalMinutes > 0 && ` · ${formatMinutes(totalMinutes)}`}
            {uncategorized > 0 && pages <= 1 && <span className="ml-1.5 font-semibold text-amber-800">미분류 {uncategorized}건</span>}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" aria-expanded={pasteOpen} onClick={() => setPasteOpen((v) => !v)} className={toolButton}>
            <ClipboardPaste className="size-3.5" aria-hidden /> 엑셀에서 붙여넣기
          </button>
          <ItGridLayoutControls layout={layout} filter={filter} />
        </div>
      </div>

      <div className={pasteOpen ? "shrink-0 max-h-[60%] overflow-auto border-b border-slate-200 bg-slate-50 p-3" : "hidden"}>
        <WorkLogPaste
          ref={pasteRef}
          board={board}
          people={people}
          defaultDate={today}
          onSaved={(message) => {
            mutationSeq.current += 1;
            onSaved(message);
          }}
          onClose={() => setPasteOpen(false)}
        />
      </div>

      {selectedRows.length > 0 && (
        <div className="shrink-0 flex flex-wrap items-center gap-2 px-3 py-1.5 border-b border-indigo-200 bg-indigo-50 text-xs">
          <span className="font-bold text-indigo-900">{selectedRows.length}건 선택</span>
          <CategorySelect categories={categories} value={null} emptyLabel="구분 바꾸기" onChange={(code) => code && bulkApply({ categoryCode: code })} />
          <select
            aria-label="상태 바꾸기"
            value=""
            onChange={(e) => isWorkStatus(e.target.value) && bulkApply({ status: e.target.value })}
            className={field}
          >
            <option value="">상태 바꾸기</option>
            {WORK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            aria-label="난이도 바꾸기"
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (v === "clear") bulkApply({ difficulty: null });
              else if (Number(v) >= 1 && Number(v) <= 5) bulkApply({ difficulty: Number(v) });
            }}
            className={field}
          >
            <option value="">난이도 바꾸기</option>
            {DIFFICULTY_RUBRIC.map((d) => (
              <option key={d.level} value={d.level}>
                {d.title}
              </option>
            ))}
            <option value="clear">난이도 비우기</option>
          </select>
          <select
            aria-label="처리예정이나 장기미결과제로 보내기"
            value=""
            onChange={(e) => e.target.value && sendTo(selectedTasks, e.target.value)}
            className={field}
          >
            <option value="">보내기</option>
            {sendGroups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <button type="button" onClick={() => setSelected(new Set())} className="font-semibold text-indigo-800 hover:underline cursor-pointer">
            선택 해제
          </button>
        </div>
      )}

      <ItFilterBanner layout={layout} filter={filter} />
      {loadError && (
        <p role="alert" className="shrink-0 px-3 py-2 border-b border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700">
          {loadError}
        </p>
      )}
      {pages > 1 && (
        <nav aria-label="쪽 넘기기" className="shrink-0 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
          <button type="button" disabled={page === 0 || searching} onClick={() => setPage(page - 1)} className={`${toolButton} disabled:opacity-40`}>
            <ChevronLeft className="size-3.5" aria-hidden /> 최근 기록
          </button>
          <span className="font-semibold tabular-nums text-slate-800">
            {(page * GRID_PAGE_SIZE + 1).toLocaleString("ko-KR")}~{Math.min((page + 1) * GRID_PAGE_SIZE, found.total).toLocaleString("ko-KR")} /{" "}
            {found.total.toLocaleString("ko-KR")}건
          </span>
          <button type="button" disabled={page >= pages - 1 || searching} onClick={() => setPage(page + 1)} className={`${toolButton} disabled:opacity-40`}>
            이전 기록 <ChevronRight className="size-3.5" aria-hidden />
          </button>
          <span className="text-slate-500">열 필터와 정렬은 지금 보이는 쪽에만 적용됩니다.</span>
        </nav>
      )}

      <div className="flex-1 min-h-0 overflow-auto">
        <table
          data-sheet-managed="native"
          className="table-fixed border-collapse text-xs"
          style={{ width: `${layout.totalVisibleWidth + FIXED_WIDTH}px` }}
        >
          <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-slate-200">
            <tr>
              <ItCornerMenuTh
                layout={layout}
                filter={filter}
                onExportCsv={onExport}
                onAddRow={() => {
                  const blank = draftsRef.current.find((d) => isBlankDraft(d) && !d.saving);
                  if (blank) focusCell(blank.id, "title");
                }}
              />
              <th className="w-[34px] px-1 py-2 text-center border-r border-slate-200/80">
                <input
                  type="checkbox"
                  aria-label="보이는 내 기록 모두 선택"
                  checked={allSelected}
                  disabled={selectable.length === 0}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((r) => r.logId)))}
                  className="rounded border-slate-300 cursor-pointer"
                />
              </th>
              {layout.visibleColumns.map((col) => (
                <ItResizableTh key={col.id} col={col} layout={layout} filter={filter} />
              ))}
              <th style={{ width: ACTION_WIDTH }} className="px-1 py-2">
                <span className="sr-only">행 작업</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {drafts.flatMap((d) => [
              <tr
                key={d.id}
                data-grid-row={d.id}
                aria-label="새 행"
                aria-busy={d.saving}
                onBlur={(e) => {
                  // 다른 창으로 잠깐 옮긴 것이면 저장하지 않습니다. 이때는 커서가 행 안에 그대로 남아 있습니다.
                  const tr = e.currentTarget;
                  setTimeout(() => {
                    if (!tr.contains(document.activeElement)) saveDraft(d.id);
                  }, 0);
                }}
                className={`border-b border-emerald-200 ${d.saving ? "bg-slate-50 opacity-60" : "bg-emerald-50/60"}`}
              >
                <td className="w-10 text-center align-top pt-1.5 font-mono text-[11px] font-bold text-[#009966] bg-emerald-100/75 border-r border-emerald-200 select-none">
                  A
                </td>
                <td className="border-r border-emerald-100" />
                {layout.visibleColumns.map((col) => (
                  <td key={col.id} style={widthOf(col.id, col.defaultWidth)} className={cellTd}>
                    {renderDraftCell(d, col.id)}
                  </td>
                ))}
                <td className="align-top pt-1 text-center">
                  {!isBlankDraft(d) && !d.saving && (
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="새 행 비우기"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setDrafts((prev) => prev.filter((x) => x.id !== d.id))}
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </td>
              </tr>,
              d.error
                ? noteRow(
                    `${d.id}-note`,
                    d.error,
                    d.secret ? (
                      <button type="button" onClick={() => saveDraft(d.id, true)} className={noteButton}>
                        비밀번호가 아니므로 저장
                      </button>
                    ) : null
                  )
                : null,
            ])}

            {shown.flatMap((r, i) => {
              const note = notes[r.logId];
              const newDay = i > 0 && shown[i - 1].workDate !== r.workDate;
              return [
                <tr
                  key={r.logId}
                  data-grid-row={r.logId}
                  aria-busy={savingIds.has(r.logId)}
                  className={`${newDay ? "border-t-2 border-t-slate-300" : ""} border-b border-slate-100 ${
                    selected.has(r.logId) ? "bg-indigo-50/60" : r.isMine ? "bg-white" : "bg-slate-50/70"
                  }`}
                >
                  <ItRowNumberTd num={page * GRID_PAGE_SIZE + i + 1} layout={layout} />
                  <td className="px-1 pt-1.5 text-center align-top border-r border-slate-100">
                    {r.isMine && (
                      <input
                        type="checkbox"
                        aria-label={`${r.title} 선택`}
                        checked={selected.has(r.logId)}
                        onChange={() =>
                          setSelected((prev) => {
                            const next = new Set(prev);
                            if (!next.delete(r.logId)) next.add(r.logId);
                            return next;
                          })
                        }
                        className="rounded border-slate-300 cursor-pointer"
                      />
                    )}
                  </td>
                  {layout.visibleColumns.map((col) => (
                    <td key={col.id} style={widthOf(col.id, col.defaultWidth)} className={cellTd}>
                      {renderRowCell(r, col.id)}
                      {col.id === "content" && terms.length > 0 && <FoundIn content={r.content} terms={terms} hiddenFrom={r.isMine ? restLines : OTHERS_LINES} />}
                      {col.id === "title" && r.isLong && (
                        <span className="block px-1.5 pb-1 text-[11px] font-semibold text-violet-700">장기미결과제</span>
                      )}
                    </td>
                  ))}
                  <td className="align-top pt-1">
                    <div className="flex items-center justify-center">
                      <button
                        type="button"
                        tabIndex={-1}
                        title="오늘 이어쓰기"
                        aria-label={`${r.title} 오늘 이어쓰기`}
                        onClick={() => continueTask({ ...r, lastWorkDate: r.workDate, lastContent: r.content, plan: "" })}
                        className="p-1 rounded text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                      >
                        <CornerDownRight className="size-3.5" />
                      </button>
                      {r.isMine && (
                        <PickButton
                          label={`${r.title} 보내기`}
                          title="처리예정이나 장기미결과제로 보내기"
                          groups={sendGroups}
                          onPick={(value) => sendTo([r], value)}
                          className="rounded p-1 text-slate-400 hover:bg-violet-50 hover:text-violet-700"
                        >
                          <FolderInput className="size-3.5" aria-hidden />
                        </PickButton>
                      )}
                      {r.isMine && (
                        <button
                          type="button"
                          tabIndex={-1}
                          title="삭제"
                          aria-label={`${r.title} 삭제`}
                          onClick={() => setDeleteId(r.logId)}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>,
                deleteId === r.logId
                  ? noteRow(
                      `${r.logId}-delete`,
                      "이 일지를 지울까요?",
                      <>
                        <button type="button" onClick={() => remove(r)} className={noteButton}>
                          지우기
                        </button>
                        <button type="button" onClick={() => setDeleteId(null)} className="text-xs font-semibold text-slate-600 hover:underline cursor-pointer">
                          그대로 두기
                        </button>
                      </>
                    )
                  : null,
                note
                  ? noteRow(
                      `${r.logId}-note`,
                      note.error,
                      <>
                        {note.patch && (
                          <button type="button" onClick={() => commit(r, note.patch ?? {}, note.secret)} className={noteButton}>
                            {note.secret ? "비밀번호가 아니므로 저장" : "다시 저장"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setNote(r.logId, null);
                            refresh();
                          }}
                          className="text-xs font-semibold text-slate-600 hover:underline cursor-pointer"
                        >
                          {note.patch ? "고치기 전으로" : "닫기"}
                        </button>
                      </>
                    )
                  : null,
              ];
            })}
          </tbody>
        </table>
        {loaded && !loadError && shown.length === 0 && (
          <p className="px-3 py-10 text-xs text-slate-500">
            {searching
              ? "불러오는 중입니다."
              : terms.length > 0
                ? `'${query}'이(가) 모두 들어 있는 일지가 없습니다. 낱말을 줄이거나 바꿔 보세요.`
                : rows.length === 0
                  ? "이 기간에는 기록이 없습니다. 맨 위 초록색 행에 바로 적으세요."
                  : "조건에 맞는 기록이 없습니다."}
            {!searching && terms.length > 0 && scope === "me" && (
              <button
                type="button"
                onClick={() => {
                  setPage(0);
                  onScopeChange("team");
                }}
                className="ml-2 font-semibold text-indigo-700 hover:underline cursor-pointer"
              >
                {board.team.teamName} 기록에서 찾기
              </button>
            )}
          </p>
        )}
      </div>

      <p className="shrink-0 px-3 py-1.5 border-t border-slate-200 bg-slate-50 text-xs text-slate-500">
        <b className="font-semibold text-slate-600">Enter</b> 저장하고 다음 행 · <b className="font-semibold text-slate-600">Tab</b> 다음 칸 ·{" "}
        <b className="font-semibold text-slate-600">Alt+Enter</b> 줄바꿈 · <b className="font-semibold text-slate-600">Esc</b> 되돌리기 · 행을 벗어나면 자동으로 저장됩니다 · 행 끝의{" "}
        <FolderInput className="inline size-3.5 -mt-0.5" aria-hidden /> <b className="font-semibold text-slate-600">보내기</b>로 처리예정이나 장기미결과제로 옮깁니다
      </p>
    </div>
  );
}
