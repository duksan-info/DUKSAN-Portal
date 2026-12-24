"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ClipboardPaste, CornerDownRight, Search, Trash2, X } from "lucide-react";
import {
  createWorkTodos,
  deleteWorkTodo,
  getWorkSuggestions,
  getWorkTodos,
  patchWorkTodo,
  type WorkBoardDto,
  type WorkTaskDto,
  type WorkTodoDto,
  type WorkTodoPatch,
} from "@/app/actions/it/it-worklog-actions";
import {
  buildCsv,
  daysBetween,
  describeRelativeDate,
  isWorkStatus,
  normalizeKey,
  parseWorkDate,
  priorityLabel,
  resolveRequesterText,
  searchCategories,
  searchPeople,
  splitTopicAndBody,
  WORK_PRIORITIES,
  WORK_PRIORITY_LONG,
  WORK_STATUSES,
  type NewWorkTodo,
  type WorkPersonDto,
  type WorkRequesterDto,
} from "@/lib/worklog-parse";
import { DIFFICULTY_RUBRIC } from "@/lib/job-survey";
import { useSheetFilter } from "@/components/ui/sheet-layout";
import { cn } from "@/lib/utils";
import { ItCornerMenuTh, ItFilterBanner, ItGridLayoutControls, ItResizableTh, ItRowNumberTd } from "./it-grid-layout-controls";
import { useItGridLayout, type ItGridColumnDef } from "./use-it-grid-layout";
import { ComboCell, ContentCell, TextCell, type ComboOption } from "./it-worklog-grid-cells";
import { WORK_STATUS_STYLE } from "./it-worklog-shared";
import { WorkTodoPaste, type WorkTodoPasteHandle } from "./it-worktodo-paste";

// ============================================================================
// 열, 보기
// ============================================================================

const TODO_COLUMNS: ItGridColumnDef[] = [
  { id: "priority", label: "우선", defaultWidth: 56, minWidth: 48 },
  { id: "title", label: "제목", defaultWidth: 220, minWidth: 120, required: true },
  { id: "plan", label: "처리예정 내용", defaultWidth: 340, minWidth: 160 },
  { id: "owner", label: "담당", defaultWidth: 76, minWidth: 60 },
  { id: "followUp", label: "후속일", defaultWidth: 78, minWidth: 70 },
  { id: "status", label: "상태", defaultWidth: 64, minWidth: 56 },
  { id: "received", label: "발생일", defaultWidth: 78, minWidth: 70 },
  { id: "age", label: "경과", defaultWidth: 60, minWidth: 50 },
  { id: "requester", label: "요청자", defaultWidth: 96, minWidth: 64 },
  { id: "dept", label: "부서", defaultWidth: 76, minWidth: 60 },
  { id: "group", label: "분야", defaultWidth: 112, minWidth: 64 },
  { id: "category", label: "구분", defaultWidth: 124, minWidth: 80 },
  { id: "last", label: "최근 일지", defaultWidth: 84, minWidth: 64 },
  { id: "difficulty", label: "난이도", defaultWidth: 76, minWidth: 58, defaultVisible: false },
];
const COLUMN_IDS = TODO_COLUMNS.map((c) => c.id);
const FIXED_WIDTH = 40 + 34 + 112 + 36;
const OLD_DAYS = 30;

type View = "todo" | "long" | "all" | "done";
type Who = "all" | "me" | "none";

const isDue = (r: { followUpDate: string | null }, today: string) => r.followUpDate !== null && r.followUpDate <= today;

/** 장기 업무는 따로 모아 두되, 후속일이 되면 처리예정에도 나옵니다. */
function inView(r: WorkTodoDto, view: View, today: string): boolean {
  if (view === "done") return r.status === "완료";
  if (r.status === "완료") return false;
  if (view === "long") return r.priority === WORK_PRIORITY_LONG;
  if (view === "todo") return r.priority !== WORK_PRIORITY_LONG || isDue(r, today);
  return true;
}

/** 긴급, 보통(빈 값), 중기, 장기 순서 */
const priorityRank = (p: number | null) => (p === 1 ? 0 : p === null ? 1 : p);

const requesterNames = (list: readonly WorkRequesterDto[]) => list.map((r) => r.name).filter(Boolean).join(", ");
const requesterDepts = (list: readonly WorkRequesterDto[], fallback: string) =>
  [...new Set(list.map((r) => r.deptName).filter(Boolean))].join(", ") || fallback;
const shortDate = (iso: string | null, today: string) =>
  !iso ? "" : iso.slice(0, 4) === today.slice(0, 4) ? iso.slice(5).replace("-", "/") : iso.slice(2).replaceAll("-", "/");
const readonlyText = "block px-1.5 py-1 text-xs leading-relaxed text-slate-600 break-words";
const difficultyLabel = (level: number | null) => DIFFICULTY_RUBRIC.find((d) => d.level === level)?.shortLabel ?? "";

// ============================================================================
// 입력 칸
// ============================================================================

type CellValue = Pick<
  WorkTodoDto,
  "title" | "plan" | "categoryCode" | "status" | "priority" | "difficulty" | "ownerUserId" | "receivedDate" | "followUpDate" | "requesters"
>;
type Lookup = {
  today: string;
  teamName: string;
  members: readonly WorkPersonDto[];
  people: readonly WorkPersonDto[];
  categories: WorkBoardDto["categories"];
  categoryByCode: ReadonlyMap<string, WorkBoardDto["categories"][number]>;
};

const NO_CANDIDATES: readonly string[] = [];

/** 새 행과 저장된 행이 함께 쓰는 입력 칸. onSave는 바뀐 칸만 넘기고, onFail은 읽지 못한 값을 알립니다. */
function TodoCell({
  colId,
  value: v,
  lookup,
  restLines,
  isNew = false,
  candidates = NO_CANDIDATES,
  onSave: save,
  onFail: fail,
  onEnter,
}: {
  colId: string;
  value: CellValue;
  lookup: Lookup;
  restLines: number;
  isNew?: boolean;
  candidates?: readonly string[];
  onSave: (patch: WorkTodoPatch) => void;
  onFail: (message: string) => void;
  onEnter?: () => void;
}) {
  const { today, teamName, members, people, categories, categoryByCode } = lookup;

  const categoryOptions = (q: string) => {
    const head = q ? [] : candidates.map((code) => categoryByCode.get(code)).filter((c) => c !== undefined);
    const rest = searchCategories(categories, q, q ? 12 : categories.length).filter((c) => !head.includes(c));
    return [...head, ...rest].map((c) => ({ id: c.code, label: c.name, sub: c.group }));
  };
  const personOptions = (q: string): ComboOption[] => {
    if (!q) return [];
    const hits = searchPeople(people, q, 7).map((p) => ({ id: p.userId, label: p.name, sub: p.deptName || "부서 없음" }));
    return hits.some((h) => normalizeKey(h.label) === normalizeKey(q)) ? hits : [...hits, { id: "external", label: q, sub: "외부 요청자" }];
  };
  const mergeRequester = (text: string, option: ComboOption | null, known: WorkRequesterDto[]) => {
    const person = option && option.id !== "external" ? people.find((p) => p.userId === option.id) : undefined;
    const picked = person ? [{ userId: person.userId, name: person.name, deptName: person.deptName }] : [];
    return resolveRequesterText(text, [...picked, ...known], people);
  };
  const ownerOptions = (q: string) => members.filter((m) => m.name.includes(q)).map((m) => ({ id: m.userId, label: m.name }));
  const priorityOptions = (q: string) =>
    WORK_PRIORITIES.filter((p) => p.label.includes(q)).map((p) => ({ id: String(p.level), label: p.label }));
  const statusOptions = (q: string) => WORK_STATUSES.filter((s) => s.includes(q)).map((s) => ({ id: s, label: s }));
  const difficultyOptions = (q: string): ComboOption[] =>
    DIFFICULTY_RUBRIC.filter((d) => !q || d.shortLabel.includes(q) || d.title.includes(q)).map((d) => ({
      id: String(d.level),
      label: d.shortLabel,
      sub: d.title.slice(2),
    }));

  const category = v.categoryCode ? categoryByCode.get(v.categoryCode) : undefined;
  const dateCell = (label: string, value: string | null, key: "receivedDate" | "followUpDate", className = "") => (
    <TextCell
      colId={colId}
      label={label}
      className={className}
      value={shortDate(value, today)}
      editValue={value ?? ""}
      onEnter={onEnter}
      onCommit={(text) => {
        const iso = parseWorkDate(text, today, key === "followUpDate" ? "future" : "past");
        if (iso || !text.trim()) save({ [key]: iso });
        else fail(`${label}을 읽을 수 없어 고치지 않았습니다. 12/30 또는 2026-12-30처럼 적어 주세요.`);
      }}
    />
  );
  switch (colId) {
    case "priority":
      return (
        <ComboCell
          colId={colId}
          label="우선순위"
          value={priorityLabel(v.priority)}
          className={v.priority === 1 ? "text-center font-bold text-rose-700" : "text-center"}
          strict
          openWhenEmpty
          getOptions={priorityOptions}
          onEnter={onEnter}
          onCommit={(_, option) => save({ priority: option ? Number(option.id) : null })}
        />
      );
    case "received":
      return dateCell("발생일", v.receivedDate, "receivedDate");
    case "title":
      return (
        <TextCell
          colId={colId}
          label="제목"
          className="font-semibold"
          wrap
          value={v.title}
          placeholder={isNew ? "할 일을 적으세요" : undefined}
          onEnter={onEnter}
          onCommit={(text) => (text.trim() || isNew ? save({ title: text.trim() }) : fail("제목은 비울 수 없습니다."))}
        />
      );
    case "plan":
      return (
        <ContentCell
          colId={colId}
          label="처리예정 내용"
          value={v.plan}
          placeholder={isNew ? "> 내용" : undefined}
          restLines={restLines}
          onEnter={onEnter}
          onCommit={(text) => save({ plan: text.trimEnd() })}
        />
      );
    case "owner":
      return (
        <ComboCell
          colId={colId}
          label="담당"
          value={members.find((m) => m.userId.toLowerCase() === v.ownerUserId?.toLowerCase())?.name ?? v.ownerUserId ?? ""}
          placeholder={isNew ? "담당" : "미정"}
          className={v.ownerUserId || isNew ? "" : "placeholder:text-amber-700"}
          strict
          openWhenEmpty
          getOptions={ownerOptions}
          onEnter={onEnter}
          onCommit={(_, option) => save({ ownerUserId: option?.id ?? null })}
        />
      );
    case "followUp":
      return dateCell("후속일", v.followUpDate, "followUpDate", isDue(v, today) ? "font-semibold text-rose-700" : "");
    case "status":
      return (
        <ComboCell
          colId={colId}
          label="상태"
          value={v.status}
          className={`text-center font-semibold ${WORK_STATUS_STYLE[v.status] ?? ""}`}
          strict
          getOptions={statusOptions}
          onEnter={onEnter}
          onCommit={(_, option) => option && isWorkStatus(option.id) && save({ status: option.id })}
        />
      );
    case "requester":
      return (
        <ComboCell
          colId={colId}
          label="요청자"
          value={requesterNames(v.requesters)}
          multiple
          autoPick
          getOptions={personOptions}
          onEnter={onEnter}
          onCommit={(text, option) => save({ requesters: mergeRequester(text, option, v.requesters) })}
        />
      );
    case "dept":
      return <span className={readonlyText}>{requesterDepts(v.requesters, teamName)}</span>;
    case "group":
      return <span className={readonlyText}>{category?.group ?? ""}</span>;
    case "category":
      return (
        <ComboCell
          colId={colId}
          label="구분"
          value={category?.name ?? v.categoryCode ?? ""}
          placeholder={isNew ? "구분" : "미분류"}
          className={v.categoryCode || isNew ? "" : "placeholder:text-amber-700"}
          strict
          openWhenEmpty
          getOptions={categoryOptions}
          onEnter={onEnter}
          onCommit={(_, option) => save({ categoryCode: option?.id ?? null })}
        />
      );
    case "difficulty":
      return (
        <ComboCell
          colId={colId}
          label="업무난이도"
          value={difficultyLabel(v.difficulty)}
          placeholder="-"
          strict
          openWhenEmpty
          getOptions={difficultyOptions}
          onEnter={onEnter}
          onCommit={(_, option) => save({ difficulty: option ? Number(option.id) : null })}
        />
      );
    default:
      return null;
  }
}

// ============================================================================
// 새 행
// ============================================================================

type Draft = NewWorkTodo & {
  id: string;
  saving: boolean;
  error: string | null;
  secret: boolean;
  similar: string;
  candidates: string[];
};

let draftSeq = 0;
function blankDraft(): Draft {
  return {
    id: `todo-new-${++draftSeq}`,
    title: "",
    plan: "",
    categoryCode: null,
    status: "대기",
    priority: null,
    difficulty: null,
    ownerUserId: null,
    receivedDate: null,
    followUpDate: null,
    requesters: [],
    saving: false,
    error: null,
    secret: false,
    similar: "",
    candidates: [],
  };
}
const isBlankDraft = (d: Draft) => !d.title.trim() && !d.plan.trim();

type RowNote = { error: string; patch: WorkTodoPatch | null; secret: boolean };

const OFFLINE = "서버에 연결하지 못해 저장되지 않았습니다.";

export function WorkTodoGrid({
  board,
  people,
  today,
  reloadSeq,
  visible,
  onChanged,
  onStartLog,
}: {
  board: WorkBoardDto;
  people: WorkPersonDto[];
  today: string;
  /** 다른 탭에서 저장했을 때 올라가는 번호 */
  reloadSeq: number;
  visible: boolean;
  /** 저장했음을 알립니다. message가 있으면 화면 아래에 잠깐 보여 줍니다. */
  onChanged: (message?: string) => void;
  onStartLog: (task: WorkTaskDto) => void;
}) {
  const { me, members, categories, team } = board;
  const [view, setView] = useState<View>("todo");
  const [who, setWho] = useState<Who>("all");
  const serverView = view === "all" || view === "done" ? view : "open";

  const [rows, setRows] = useState<WorkTodoDto[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedView, setLoadedView] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<number, RowNote>>({});
  const [savingIds, setSavingIds] = useState<ReadonlySet<number>>(new Set());
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const pasteRef = useRef<WorkTodoPasteHandle>(null);

  // --- 새 행: 이벤트가 겹쳐도 최신 값을 읽도록 ref와 state를 함께 갱신합니다.
  const [drafts, setDraftState] = useState<Draft[]>(() => [blankDraft()]);
  const draftsRef = useRef(drafts);
  const setDrafts = useCallback((fn: (prev: Draft[]) => Draft[]) => {
    const next = fn(draftsRef.current);
    const last = next[next.length - 1];
    draftsRef.current = last && isBlankDraft(last) && !last.saving ? next : [...next, blankDraft()];
    setDraftState(draftsRef.current);
  }, []);
  const updateDraft = useCallback(
    (id: string, patch: Partial<Draft>) =>
      setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, error: null, secret: false, ...patch } : d))),
    [setDrafts]
  );

  // --- 저장된 행: 같은 행의 저장은 차례대로 보내고, 저장 중에 온 조회 결과로 덮어쓰지 않습니다.
  const basePlans = useRef(new Map<number, string>());
  const chains = useRef(new Map<number, Promise<void>>());
  const pending = useRef(0);
  const mutationSeq = useRef(0);
  const notesRef = useRef(notes);
  const [refreshSeq, setRefreshSeq] = useState(0);
  const refresh = useCallback(() => setRefreshSeq((n) => n + 1), []);

  const setNote = useCallback((taskId: number, note: RowNote | null) => {
    const next = { ...notesRef.current };
    if (note) next[taskId] = note;
    else delete next[taskId];
    notesRef.current = next;
    setNotes(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const startedAt = mutationSeq.current;
    getWorkTodos({ view: serverView, today })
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
        setLoadError(null);
        setTruncated(res.truncated);
        // 내용을 쓰고 있는 행은 옛 내용을 기준으로 남겨 두어, 그 사이 다른 사람이 고쳤으면 저장할 때 알립니다.
        const editing = rootRef.current?.querySelector('[data-grid-col="plan"]:focus')?.closest("tr")?.dataset.gridRow;
        const keep = (r: WorkTodoDto) => notesRef.current[r.taskId] !== undefined || String(r.taskId) === editing;
        for (const r of res.rows) if (!keep(r)) basePlans.current.set(r.taskId, r.plan);
        setRows((prev) => res.rows.map((r) => (keep(r) ? (prev.find((p) => p.taskId === r.taskId) ?? r) : r)));
        const alive = new Set(res.rows.map((r) => r.taskId));
        setSelected((prev) => new Set([...prev].filter((id) => alive.has(id))));
        setLoadedView(serverView);
      })
      .catch(() => {
        if (!cancelled) setLoadError("처리예정을 불러오지 못했습니다. 네트워크를 확인해 주세요.");
      });
    return () => {
      cancelled = true;
    };
  }, [serverView, today, reloadSeq, refreshSeq, refresh]);

  // 화면으로 돌아올 때와 2분마다 새로 읽습니다. 칸을 쓰는 중이면 건너뜁니다.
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

  const memberName = useMemo(() => new Map(members.map((m) => [m.userId.toLowerCase(), m.name])), [members]);
  const nameOf = (userId: string | null) => (userId ? (memberName.get(userId.toLowerCase()) ?? userId) : "");

  const commit = (row: WorkTodoDto, patch: WorkTodoPatch, allowSecret = false) => {
    mutationSeq.current += 1;
    pending.current += 1;
    const local: Partial<WorkTodoDto> = { ...patch };
    if (patch.ownerUserId !== undefined) local.ownerName = nameOf(patch.ownerUserId);
    if (patch.status === "완료") Object.assign(local, { followUpDate: null, closedDate: today });
    setRows((prev) => prev.map((r) => (r.taskId === row.taskId ? { ...r, ...local } : r)));
    setSavingIds((prev) => new Set(prev).add(row.taskId));
    const before = chains.current.get(row.taskId) ?? Promise.resolve();
    const run = before.then(async () => {
      const merged = { ...notesRef.current[row.taskId]?.patch, ...patch };
      try {
        const res = await patchWorkTodo({
          taskId: row.taskId,
          patch: merged,
          basePlan: basePlans.current.get(row.taskId) ?? row.plan,
          today,
          allowSecret,
        });
        if (res.success) {
          if (merged.plan !== undefined) basePlans.current.set(row.taskId, merged.plan);
          setNote(row.taskId, null);
        } else setNote(row.taskId, { error: res.error, patch: merged, secret: res.code === "SECRET" });
      } catch {
        setNote(row.taskId, { error: OFFLINE, patch: merged, secret: false });
      }
    });
    const tracked = run.finally(() => {
      pending.current -= 1;
      if (chains.current.get(row.taskId) === tracked) {
        chains.current.delete(row.taskId);
        setSavingIds((prev) => {
          const next = new Set(prev);
          next.delete(row.taskId);
          return next;
        });
      }
      if (pending.current > 0) return;
      const finished = patch.status === "완료" && !notesRef.current[row.taskId];
      onChanged(finished ? `완료했습니다.${row.isTodo ? " '최근 완료'에서 되돌릴 수 있습니다." : ""}` : undefined);
    });
    chains.current.set(row.taskId, tracked);
  };

  const remove = (row: WorkTodoDto) => {
    setDeleteId(null);
    mutationSeq.current += 1;
    deleteWorkTodo({ taskId: row.taskId })
      .then((res) => {
        if (res.success) {
          setRows((prev) => prev.filter((r) => r.taskId !== row.taskId));
          onChanged("지웠습니다.");
        } else setNote(row.taskId, { error: res.error, patch: null, secret: false });
      })
      .catch(() => setNote(row.taskId, { error: "서버에 연결하지 못해 지우지 못했습니다.", patch: null, secret: false }));
  };

  // ==========================================================================
  // 새 행 저장
  // ==========================================================================

  const focusCell = (rowKey: string, colId: string) => {
    setTimeout(() => {
      rootRef.current?.querySelector<HTMLElement>(`tr[data-grid-row="${rowKey}"] [data-grid-col="${colId}"]`)?.focus();
    }, 0);
  };
  /** 내 담당만 보는 중에 적으면 내 일로, 장기를 보는 중에 적으면 장기로 넣습니다. */
  const draftOwner = (d: Draft) => d.ownerUserId ?? (who === "me" ? me.userId : null);
  const draftPriority = (d: Draft) => d.priority ?? (view === "long" ? WORK_PRIORITY_LONG : null);

  const saveDraft = (id: string, allowSecret = false) => {
    const d = draftsRef.current.find((x) => x.id === id);
    if (!d || d.saving || isBlankDraft(d)) return;
    const { title, content } = splitTopicAndBody(d.title.trim(), d.plan);
    updateDraft(id, { saving: true });
    mutationSeq.current += 1;
    createWorkTodos({
      rows: [
        {
          title,
          plan: content,
          categoryCode: d.categoryCode,
          status: d.status,
          priority: draftPriority(d),
          difficulty: d.difficulty,
          ownerUserId: draftOwner(d),
          receivedDate: d.receivedDate ?? today,
          followUpDate: d.followUpDate,
          requesters: d.requesters,
        },
      ],
      allowSecret,
    })
      .then((res) => {
        if (!res.success) return updateDraft(id, { saving: false, error: res.error, secret: res.code === "SECRET" });
        if (res.created === 0) return updateDraft(id, { saving: false, error: "제목과 내용이 같은 처리예정이 이미 있습니다." });
        setDrafts((prev) => prev.filter((x) => x.id !== id));
        onChanged();
      })
      .catch(() => updateDraft(id, { saving: false, error: `${OFFLINE} 내용은 남아 있습니다.` }));
  };

  /** Enter: 이 행을 저장하고 다음 빈 행에서 계속 씁니다. */
  const saveAndNext = (id: string) => {
    saveDraft(id);
    const blank = draftsRef.current.find((d) => isBlankDraft(d) && !d.saving);
    if (blank) focusCell(blank.id, "title");
  };

  const suggest = (id: string, title: string, plan: string) => {
    if (title.trim().length < 2) return;
    getWorkSuggestions({ title, content: plan })
      .then((res) => {
        const d = draftsRef.current.find((x) => x.id === id);
        if (!res.success || !d || d.saving || d.title !== title) return;
        const hit = res.similarTasks.find((t) => t.status !== "완료");
        setDrafts((prev) =>
          prev.map((x) => (x.id === id ? { ...x, similar: hit ? `${hit.title} (${hit.status})` : "", candidates: res.categoryCodes } : x))
        );
      })
      .catch(() => {
        // 추천은 없어도 저장할 수 있으므로 조용히 넘어갑니다.
      });
  };

  const categoryByCode = useMemo(() => new Map(categories.map((c) => [c.code, c])), [categories]);
  const lookup = useMemo<Lookup>(
    () => ({ today, teamName: team.teamName, members, people, categories, categoryByCode }),
    [today, team.teamName, members, people, categories, categoryByCode]
  );

  // ==========================================================================
  // 순서, 필터, 선택
  // ==========================================================================

  const current = useMemo(() => {
    const ownerKey = (r: WorkTodoDto) =>
      r.ownerUserId === null ? "0" : r.ownerUserId.toLowerCase() === me.userId.toLowerCase() ? "1" : `2${r.ownerName}`;
    const list = rows.filter((r) => inView(r, view, today) || notes[r.taskId] !== undefined);
    if (view === "done") return list.sort((a, b) => (b.closedDate ?? "").localeCompare(a.closedDate ?? "") || b.taskId - a.taskId);
    return list.sort(
      (a, b) =>
        ownerKey(a).localeCompare(ownerKey(b), "ko") ||
        Number(isDue(b, today)) - Number(isDue(a, today)) ||
        priorityRank(a.priority) - priorityRank(b.priority) ||
        (a.receivedDate ?? "9999").localeCompare(b.receivedDate ?? "9999") ||
        a.taskId - b.taskId
    );
  }, [rows, notes, view, today, me.userId]);
  const byWho = useMemo(
    () =>
      who === "all"
        ? current
        : current.filter((r) => (who === "none" ? r.ownerUserId === null : r.ownerUserId?.toLowerCase() === me.userId.toLowerCase())),
    [current, who, me.userId]
  );

  const layout = useItGridLayout("worklog:todo", TODO_COLUMNS, 36);
  const cellText = (r: WorkTodoDto, colId: string): string => {
    const c = r.categoryCode ? categoryByCode.get(r.categoryCode) : undefined;
    switch (colId) {
      case "priority":
        return priorityLabel(r.priority);
      case "received":
        return r.receivedDate ?? "";
      case "age":
        return String(daysBetween(r.receivedDate, today) ?? "");
      case "title":
        return r.title;
      case "plan":
        return r.plan;
      case "owner":
        return r.ownerName || "미정";
      case "followUp":
        return r.followUpDate ?? "";
      case "status":
        return r.status;
      case "requester":
        return requesterNames(r.requesters);
      case "dept":
        return requesterDepts(r.requesters, team.teamName);
      case "group":
        return c?.group ?? "";
      case "category":
        return c?.name ?? r.categoryCode ?? "미분류";
      case "last":
        return r.lastWorkDate ?? "시작 전";
      case "difficulty":
        return difficultyLabel(r.difficulty);
      default:
        return "";
    }
  };
  const filter = useSheetFilter<WorkTodoDto>({ items: byWho, columnIds: COLUMN_IDS, getCellValue: cellText });
  const shown = filter.filteredItems;
  const grouped = view !== "done" && !filter.sortState;

  const selectable = shown.filter((r) => r.canEdit);
  const selectedRows = selectable.filter((r) => selected.has(r.taskId));
  const allSelected = selectable.length > 0 && selectedRows.length === selectable.length;
  const bulkApply = (patch: WorkTodoPatch) => {
    for (const r of selectedRows) commit(r, patch);
    setSelected(new Set());
  };

  const counts = { todo: 0, long: 0 };
  for (const r of rows) {
    if (inView(r, "todo", today)) counts.todo += 1;
    if (inView(r, "long", today)) counts.long += 1;
  }
  const dueCount = shown.filter((r) => isDue(r, today)).length;

  const exportCsv = () => {
    const header = ["분야", "구분", "주제", "처리예정 내용", "부서", "요청자", "발생일", "담당", "우선순위", "후속일", "상태", "최근 일지", "완료일"];
    const ids = ["group", "category", "title", "plan", "dept", "requester", "received", "owner", "priority", "followUp", "status", "last"];
    const csv = buildCsv(
      header,
      shown.map((r) => [...ids.map((id) => cellText(r, id)), r.closedDate ?? ""])
    );
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${team.teamName}_처리예정_${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ==========================================================================
  // 화면
  // ==========================================================================

  const restLines = Math.max(1, Math.round((layout.rowHeight - 8) / 20) + 2);
  const cellTd = "align-top border-r border-slate-100 p-0.5";
  const widthOf = (colId: string, fallback: number) => {
    const w = layout.widths[colId] ?? fallback;
    return { width: `${w}px`, maxWidth: `${w}px` };
  };
  const field = "px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-indigo-500";
  const noteButton = "px-2 py-0.5 rounded-md border border-rose-300 bg-white text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer";

  const renderDraftCell = (d: Draft, colId: string) => {
    const blank = isBlankDraft(d);
    if (blank && (colId === "dept" || colId === "group" || colId === "status")) return null;
    const cell = (
      <TodoCell
        colId={colId}
        value={{
          ...d,
          ownerUserId: draftOwner(d),
          priority: draftPriority(d),
          receivedDate: d.receivedDate ?? (blank ? null : today),
        }}
        lookup={lookup}
        restLines={8}
        isNew
        candidates={d.candidates}
        onEnter={() => saveAndNext(d.id)}
        onFail={(message) => updateDraft(d.id, { error: message })}
        onSave={(patch) => {
          updateDraft(d.id, patch);
          if (patch.title !== undefined) suggest(d.id, patch.title, d.plan);
        }}
      />
    );
    if (colId !== "title" || !d.similar) return cell;
    return (
      <>
        {cell}
        <span className="block px-1.5 pb-1 text-[11px] text-amber-800">비슷한 업무가 있습니다: {d.similar}</span>
      </>
    );
  };

  const renderRowCell = (r: WorkTodoDto, colId: string) => {
    if (colId === "age") {
      if (view === "done") return <span className={readonlyText}>{shortDate(r.closedDate, today)} 완료</span>;
      const days = daysBetween(r.receivedDate, today);
      if (days === null || days < 0) return null;
      return <span className={cn(readonlyText, "text-right", days >= OLD_DAYS && "font-semibold text-amber-800")}>{days}일</span>;
    }
    if (colId === "last") {
      return (
        <span className={readonlyText} title={r.lastContent.slice(0, 500) || undefined}>
          {r.lastWorkDate ? `${describeRelativeDate(r.lastWorkDate, today)}${r.logCount > 1 ? ` (${r.logCount}건)` : ""}` : "시작 전"}
        </span>
      );
    }
    if (!r.canEdit) {
      const text =
        colId === "received"
          ? shortDate(r.receivedDate, today)
          : colId === "followUp"
            ? shortDate(r.followUpDate, today)
            : cellText(r, colId);
      return <span className={`${readonlyText} ${colId === "plan" ? "whitespace-pre-wrap max-h-40 overflow-auto" : ""}`}>{text}</span>;
    }
    return (
      <TodoCell
        colId={colId}
        value={r}
        lookup={lookup}
        restLines={restLines}
        onSave={(patch) => commit(r, patch)}
        onFail={(error) => setNote(r.taskId, { error, patch: null, secret: false })}
      />
    );
  };

  const colSpan = layout.visibleColumns.length + 4;
  const noteRow = (key: string, text: string, actions: React.ReactNode) => (
    <tr key={key} className="bg-rose-50">
      <td colSpan={colSpan} className="px-3 py-1.5 border-b border-rose-100">
        <span role="alert" className="flex flex-wrap items-center gap-2 text-xs font-semibold text-rose-700">
          <AlertTriangle className="size-3.5" aria-hidden />
          {text}
          {actions}
        </span>
      </td>
    </tr>
  );
  const groupRow = (r: WorkTodoDto) => {
    const mine = shown.filter((x) => x.ownerUserId === r.ownerUserId);
    const due = mine.filter((x) => isDue(x, today)).length;
    return (
      <tr key={`owner-${r.ownerUserId ?? "none"}`} className="bg-slate-100 border-y border-slate-200">
        <td colSpan={colSpan} className={`px-3 py-1 text-xs font-bold ${r.ownerUserId ? "text-slate-700" : "text-amber-800"}`}>
          {r.ownerName || "담당 미정"} <span className="font-semibold text-slate-500">{mine.length}건</span>
          {due > 0 && <span className="ml-2 font-semibold text-rose-700">후속일 도래 {due}건</span>}
        </td>
      </tr>
    );
  };
  const segment = (on: boolean) =>
    `px-2.5 py-1 text-xs font-semibold cursor-pointer border-r last:border-r-0 border-slate-200 ${
      on ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"
    }`;
  const viewLabels: Record<View, string> = {
    todo: `처리예정${view === "done" ? "" : ` ${counts.todo}`}`,
    long: `장기${view === "done" ? "" : ` ${counts.long}`}`,
    all: "진행 중 업무까지",
    done: "최근 완료",
  };
  const whoLabels: Record<Who, string> = { all: "모두", me: "내 담당", none: "담당 미정" };

  return (
    <div
      ref={rootRef}
      className="flex h-full min-h-0 flex-col bg-white"
      onPasteCapture={(e) => {
        // 칸 하나에 넣는 글은 그대로 두고, 엑셀에서 여러 칸을 복사했을 때만 붙여넣기 확인 영역으로 보냅니다.
        const raw = e.clipboardData.getData("text");
        if (!raw.includes("\t") || (e.target as HTMLElement).id === "worktodo-paste") return;
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        setPasteOpen(true);
        pasteRef.current?.add(raw);
      }}
    >
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-1.5">
          <div role="group" aria-label="보기" className="inline-flex rounded-lg border border-slate-300 overflow-hidden">
            {(Object.keys(viewLabels) as View[]).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={segment(view === v)}>
                {viewLabels[v]}
              </button>
            ))}
          </div>
          <div role="group" aria-label="담당" className="inline-flex rounded-lg border border-slate-300 overflow-hidden">
            {(Object.keys(whoLabels) as Who[]).map((w) => (
              <button key={w} type="button" aria-pressed={who === w} onClick={() => setWho(w)} className={segment(who === w)}>
                {whoLabels[w]}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" aria-hidden />
            <input
              type="search"
              aria-label="처리예정에서 찾기"
              placeholder="찾기"
              value={filter.filterState.quickSearch}
              onChange={(e) => filter.setQuickSearch(e.target.value)}
              className={`${field} pl-7 w-44`}
            />
          </div>
          <span className="text-xs text-slate-500">
            {shown.length}건{dueCount > 0 && <span className="ml-1.5 font-semibold text-rose-700">후속일 도래 {dueCount}건</span>}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-expanded={pasteOpen}
            onClick={() => setPasteOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ClipboardPaste className="size-3.5" aria-hidden /> 엑셀에서 붙여넣기
          </button>
          <ItGridLayoutControls layout={layout} filter={filter} />
        </div>
      </div>

      <div className={pasteOpen ? "shrink-0 max-h-[60%] overflow-auto border-b border-slate-200 bg-slate-50 p-3" : "hidden"}>
        <WorkTodoPaste
          ref={pasteRef}
          board={board}
          people={people}
          today={today}
          onSaved={(message) => {
            mutationSeq.current += 1;
            onChanged(message);
          }}
          onClose={() => setPasteOpen(false)}
        />
      </div>

      {selectedRows.length > 0 && (
        <div className="shrink-0 flex flex-wrap items-center gap-2 px-3 py-1.5 border-b border-indigo-200 bg-indigo-50 text-xs">
          <span className="font-bold text-indigo-900">{selectedRows.length}건 선택</span>
          <select
            aria-label="담당 바꾸기"
            value=""
            onChange={(e) => e.target.value && bulkApply({ ownerUserId: e.target.value === "none" ? null : e.target.value })}
            className={field}
          >
            <option value="">담당 바꾸기</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
            <option value="none">미정으로</option>
          </select>
          <select
            aria-label="우선순위 바꾸기"
            value=""
            onChange={(e) => e.target.value && bulkApply({ priority: e.target.value === "none" ? null : Number(e.target.value) })}
            className={field}
          >
            <option value="">우선순위 바꾸기</option>
            {WORK_PRIORITIES.map((p) => (
              <option key={p.level} value={p.level}>
                {p.label}
              </option>
            ))}
            <option value="none">비우기</option>
          </select>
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
      {truncated && (
        <p className="shrink-0 px-3 py-1.5 border-b border-amber-200 bg-amber-50 text-xs font-semibold text-amber-900">
          500건까지만 보입니다. 끝난 업무를 완료로 바꾸면 나머지가 나옵니다.
        </p>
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
                onExportCsv={exportCsv}
                onAddRow={() => {
                  const blank = draftsRef.current.find((d) => isBlankDraft(d) && !d.saving);
                  if (blank) focusCell(blank.id, "title");
                }}
              />
              <th className="w-[34px] px-1 py-2 text-center border-r border-slate-200/80">
                <input
                  type="checkbox"
                  aria-label="보이는 업무 모두 선택"
                  checked={allSelected}
                  disabled={selectable.length === 0}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((r) => r.taskId)))}
                  className="rounded border-slate-300 cursor-pointer"
                />
              </th>
              <th className="w-[112px] px-1 py-2 border-r border-slate-200/80">
                <span className="sr-only">일지 쓰기와 완료</span>
              </th>
              {layout.visibleColumns.map((col) => (
                <ItResizableTh key={col.id} col={col} layout={layout} filter={filter} />
              ))}
              <th className="w-9 px-1 py-2">
                <span className="sr-only">행 작업</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {view !== "done" &&
              drafts.flatMap((d) => [
                <tr
                  key={d.id}
                  data-grid-row={d.id}
                  aria-label="새 처리예정"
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
                  <td className="border-r border-emerald-100 px-1 pt-1.5 text-center align-top text-[11px] font-semibold text-emerald-800">새 할 일</td>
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
              const note = notes[r.taskId];
              return [
                grouped && (i === 0 || shown[i - 1].ownerUserId !== r.ownerUserId) ? groupRow(r) : null,
                <tr
                  key={r.taskId}
                  data-grid-row={r.taskId}
                  aria-busy={savingIds.has(r.taskId)}
                  className={`border-b border-slate-100 ${
                    selected.has(r.taskId) ? "bg-indigo-50/60" : r.canEdit ? "bg-white" : "bg-slate-50/70"
                  }`}
                >
                  <ItRowNumberTd num={i + 1} layout={layout} />
                  <td className="px-1 pt-1.5 text-center align-top border-r border-slate-100">
                    {r.canEdit && (
                      <input
                        type="checkbox"
                        aria-label={`${r.title} 선택`}
                        checked={selected.has(r.taskId)}
                        onChange={() =>
                          setSelected((prev) => {
                            const next = new Set(prev);
                            if (!next.delete(r.taskId)) next.add(r.taskId);
                            return next;
                          })
                        }
                        className="rounded border-slate-300 cursor-pointer"
                      />
                    )}
                  </td>
                  <td className="px-1 pt-1 text-left align-top border-r border-slate-100 whitespace-nowrap">
                    {view === "done" ? (
                      r.canEdit && (
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label={`${r.title} 되돌리기`}
                          onClick={() => commit(r, { status: r.logCount > 0 ? "진행" : "대기" })}
                          className="px-1.5 py-0.5 rounded-md border border-slate-300 bg-white text-[11px] font-semibold text-slate-600 hover:border-indigo-400 hover:text-indigo-700 cursor-pointer"
                        >
                          되돌리기
                        </button>
                      )
                    ) : (
                      <button
                        type="button"
                        tabIndex={-1}
                        title="이 업무로 오늘 일지를 씁니다"
                        aria-label={`${r.title} 일지 쓰기`}
                        onClick={() => onStartLog(r)}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-indigo-200 bg-indigo-50 text-[11px] font-semibold text-indigo-700 hover:border-indigo-400 cursor-pointer whitespace-nowrap"
                      >
                        <CornerDownRight className="size-3" aria-hidden /> 일지 쓰기
                      </button>
                    )}
                    {r.canEdit && view !== "done" && (
                      <button
                        type="button"
                        tabIndex={-1}
                        title="완료"
                        aria-label={`${r.title} 완료`}
                        onClick={() => commit(r, { status: "완료" })}
                        className="ml-0.5 p-1 rounded align-middle text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                      >
                        <Check className="size-3.5" />
                      </button>
                    )}
                  </td>
                  {layout.visibleColumns.map((col) => (
                    <td key={col.id} style={widthOf(col.id, col.defaultWidth)} className={cellTd}>
                      {renderRowCell(r, col.id)}
                    </td>
                  ))}
                  <td className="align-top pt-1 text-center whitespace-nowrap">
                    {r.canDelete && (
                      <button
                        type="button"
                        tabIndex={-1}
                        title="삭제"
                        aria-label={`${r.title} 삭제`}
                        onClick={() => setDeleteId(r.taskId)}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </td>
                </tr>,
                deleteId === r.taskId
                  ? noteRow(
                      `${r.taskId}-delete`,
                      "이 처리예정을 지울까요? 지우면 되돌릴 수 없습니다.",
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
                      `${r.taskId}-note`,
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
                            setNote(r.taskId, null);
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
        {loadedView === serverView && !loadError && shown.length === 0 && (
          <p className="px-3 py-10 text-xs text-slate-500">
            {view === "done"
              ? "최근 30일 동안 끝낸 처리예정이 없습니다."
              : byWho.length > 0
                ? "조건에 맞는 업무가 없습니다."
                : view === "long"
                  ? "장기 업무가 없습니다. 우선 칸에서 장기를 고르면 여기에 모입니다."
                  : "처리할 업무가 없습니다. 맨 위 초록색 행에 바로 적거나 엑셀에서 붙여넣으세요."}
          </p>
        )}
      </div>

      <p className="shrink-0 px-3 py-1.5 border-t border-slate-200 bg-slate-50 text-xs text-slate-500">
        <b className="font-semibold text-slate-600">일지 쓰기</b>를 누르면 오늘 일지에 이어 씁니다 ·{" "}
        <b className="font-semibold text-slate-600">완료</b>로 바꾸면 목록에서 빠집니다 · 처리예정은 {team.teamName} 모두가 보고 고칠 수 있습니다
      </p>
    </div>
  );
}
