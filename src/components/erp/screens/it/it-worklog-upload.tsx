"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, FileSpreadsheet, RotateCcw, Upload, X } from "lucide-react";
import {
  getWorkImportState,
  importWorkbookLogs,
  importWorkbookTodos,
  undoWorkImport,
  type WorkBoardDto,
  type WorkImportBatchDto,
} from "@/app/actions/it/it-worklog-actions";
import {
  applyCategoryMapping,
  chunkImportTasks,
  newImportBatch,
  planLogs,
  planTodos,
  readWorkbook,
  type ImportedLogState,
  type ImportedTaskState,
  type ImportLogRow,
  type ImportNotice,
} from "@/lib/worklog-import";
import { isIsoDate, maskSecrets, type WorkPersonDto } from "@/lib/worklog-parse";
import { readXlsx, XlsxReadError, type XlsxSheet } from "@/lib/xlsx-read";
import { CategorySelect } from "./it-worklog-shared";

const OFFLINE = "서버에 연결하지 못했습니다. 네트워크를 확인한 뒤 다시 눌러 주세요. 이미 들어간 것은 겹치지 않습니다.";
const SECRET_REVIEW = "비밀번호";
const TODO_CHUNK = 60;

type Saved = { logs: ImportedLogState[]; tasks: ImportedTaskState[] };
type Edit = { ok?: boolean; workDate?: string; worker?: string; title?: string; content?: string };
type Include = { logs: boolean; todos: boolean; longs: boolean };

const count = (n: number) => n.toLocaleString("ko-KR");

/** 엑셀 위치를 '업무일지 407, 1183행'처럼 적습니다. */
function describeRows(at: readonly string[]): string {
  const bySheet = new Map<string, string[]>();
  for (const x of at) {
    const i = x.lastIndexOf("!");
    bySheet.set(x.slice(0, i), [...(bySheet.get(x.slice(0, i)) ?? []), x.slice(i + 1)]);
  }
  return [...bySheet].map(([sheet, rows]) => `${sheet} ${rows.slice(0, 12).join(", ")}행${rows.length > 12 ? ` 외 ${rows.length - 12}행` : ""}`).join(" / ");
}

function NoticeList({ notices }: { notices: readonly ImportNotice[] }) {
  return (
    <ul className="space-y-1 text-xs leading-relaxed text-slate-700">
      {notices.map((n) => (
        <li key={`${n.text}${n.at[0] ?? ""}`}>
          {n.text}
          {n.at.length > 0 && (
            <span className="ml-1 text-slate-500">
              {count(n.at.length)}건 ({describeRows(n.at)})
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** 지난 올리기 목록과 되돌리기 */
function ImportHistory({
  batches,
  disabled,
  onUndone,
}: {
  batches: readonly WorkImportBatchDto[];
  disabled: boolean;
  onUndone: (message: string) => void;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (batches.length === 0) return null;

  const undo = (batch: string) => {
    setBusy(true);
    setError(null);
    undoWorkImport({ batch })
      .then((res) => {
        if (!res.success) return setError(res.error);
        setAsking(null);
        onUndone(`일지 ${count(res.logs)}건과 업무 ${count(res.tasks)}건을 되돌렸습니다.${res.kept > 0 ? ` 올린 뒤 고친 ${count(res.kept)}건은 남겼습니다.` : ""}`);
      })
      .catch(() => setError(OFFLINE))
      .finally(() => setBusy(false));
  };

  return (
    <section aria-label="올린 내역" className="rounded-xl border border-slate-200 bg-white p-3">
      <h3 className="text-[13px] font-bold text-slate-900">올린 내역</h3>
      <ul className="mt-2 divide-y divide-slate-100 text-xs">
        {batches.map((b) => (
          <li key={b.batch} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
            <span className="font-semibold text-slate-800">{b.createdAt}</span>
            <span className="text-slate-600">{b.createdBy}</span>
            <span className="text-slate-600">
              일지 {count(b.logs)}건, 처리예정·장기미결 {count(b.todos)}건
            </span>
            {asking === b.batch ? (
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-rose-700">이때 올린 자료를 지웁니다. 올린 뒤 고친 것은 남습니다.</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => undo(b.batch)}
                  className="rounded-md border border-rose-300 bg-white px-2 py-0.5 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                >
                  {busy ? "되돌리는 중" : "되돌리기"}
                </button>
                <button type="button" disabled={busy} onClick={() => setAsking(null)} className="font-semibold text-slate-600 hover:underline cursor-pointer">
                  그대로 두기
                </button>
              </span>
            ) : (
              b.canUndo && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setAsking(b.batch)}
                  className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-rose-700 disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="size-3" aria-hidden /> 되돌리기
                </button>
              )
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-1 text-xs font-semibold text-rose-700">
          {error}
        </p>
      )}
    </section>
  );
}

/** 주간업무일지 엑셀 파일을 통째로 올리는 화면. 파일은 브라우저에서 읽고, 확인한 행만 서버로 보냅니다. */
export function WorkFileUpload({
  board,
  people,
  today,
  onChanged,
  onClose,
}: {
  board: WorkBoardDto;
  people: readonly WorkPersonDto[];
  today: string;
  /** 올리거나 되돌린 뒤 다른 탭을 새로 읽게 합니다. */
  onChanged: (message?: string) => void;
  onClose: () => void;
}) {
  const { members, categories, team } = board;
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; sheets: XlsxSheet[] } | null>(null);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [batches, setBatches] = useState<WorkImportBatchDto[]>([]);
  const [include, setInclude] = useState<Include>({ logs: true, todos: true, longs: true });
  const [chosen, setChosen] = useState<ReadonlyMap<string, string | null>>(new Map());
  const [edits, setEdits] = useState<ReadonlyMap<string, Edit>>(new Map());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<string | null>(null);

  const ctx = useMemo(() => ({ members, people, categories, today }), [members, people, categories, today]);
  const book = useMemo(() => (file ? readWorkbook(file.sheets, ctx) : null), [file, ctx]);

  // ==========================================================================
  // 파일 읽기
  // ==========================================================================

  const loadSaved = useCallback(
    async (from: string, to: string, only?: "batches") => {
      const res = await getWorkImportState({ from, to, only });
      if (!res.success) throw new Error(res.error);
      setBatches(res.batches);
      if (!only) setSaved({ logs: res.logs, tasks: res.tasks });
    },
    []
  );
  useEffect(() => {
    getWorkImportState({ from: today, to: today, only: "batches" })
      .then((res) => res.success && setBatches(res.batches))
      .catch(() => {
        // 올린 내역은 없어도 파일을 올릴 수 있으므로 조용히 넘어갑니다.
      });
  }, [today]);

  const dates = (book?.logs ?? []).map((r) => r.workDate).filter((d) => d !== null);
  const range = dates.length > 0 ? { from: dates.reduce((a, b) => (a < b ? a : b)), to: dates.reduce((a, b) => (a > b ? a : b)) } : { from: today, to: today };

  const open = async (picked: File) => {
    setReading(true);
    setError(null);
    setResult(null);
    setSaved(null);
    try {
      const sheets = await readXlsx(await picked.arrayBuffer());
      const read = readWorkbook(sheets, ctx);
      if (read.logs.length + read.todos.length + read.longs.length === 0) {
        throw new XlsxReadError("업무일지, 처리예정, 장기미결과제 표를 찾지 못했습니다. 작업내용과 작업일이 있는 머리글 행을 확인해 주세요.");
      }
      const days = read.logs.map((r) => r.workDate).filter((d) => d !== null);
      await loadSaved(days.reduce((a, b) => (a < b ? a : b), today), days.reduce((a, b) => (a > b ? a : b), today));
      setFile({ name: picked.name, sheets });
      setChosen(new Map());
      setEdits(new Map());
    } catch (err) {
      setFile(null);
      if (err instanceof XlsxReadError) setError(err.message);
      else if (err instanceof Error && /[가-힣]/.test(err.message)) setError(err.message);
      else setError("파일을 읽지 못했습니다. 엑셀에서 열리는 파일인지 확인하고 다시 올려 주세요.");
    } finally {
      setReading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  // ==========================================================================
  // 넣을 것 고르기
  // ==========================================================================

  const mapping = useMemo(() => new Map((book?.unmatched ?? []).map((u) => [u.key, chosen.has(u.key) ? (chosen.get(u.key) ?? null) : u.suggested])), [book, chosen]);
  const savedKeys = useMemo(() => new Set((saved?.logs ?? []).map((l) => l.key)), [saved]);
  /** 확인할 행. 전에 이미 올린 행은 다시 묻지 않습니다. */
  const reviewRows = useMemo(() => (book?.logs ?? []).filter((r) => r.review.length > 0 && !savedKeys.has(r.key)), [book, savedKeys]);
  const valueOf = (r: ImportLogRow) => {
    const e = edits.get(r.key) ?? {};
    return {
      ok: e.ok === true,
      workDate: e.workDate ?? r.workDate ?? "",
      worker: e.worker ?? r.workerIds[0] ?? "",
      workerIds: e.worker !== undefined ? [e.worker].filter(Boolean) : r.workerIds,
      title: e.title ?? r.title,
      content: e.content ?? r.content,
    };
  };
  const canConfirm = (r: ImportLogRow) => {
    const v = valueOf(r);
    return isIsoDate(v.workDate) && v.workerIds.length > 0 && v.title.trim() !== "";
  };
  const setEdit = (key: string, patch: Edit) => setEdits((prev) => new Map(prev).set(key, { ...prev.get(key), ...patch }));

  const logPlan = useMemo(() => {
    if (!book || !saved) return null;
    const rows = book.logs.flatMap((r) => {
      if (r.review.length === 0 || savedKeys.has(r.key)) return [r];
      const e = edits.get(r.key);
      if (e?.ok !== true) return [];
      return [
        {
          ...r,
          workDate: e.workDate ?? r.workDate,
          workerIds: e.worker !== undefined ? [e.worker] : r.workerIds,
          title: maskSecrets(e.title ?? r.title).replace(/\s*\n\s*/g, " ").trim(),
          content: maskSecrets(e.content ?? r.content),
        },
      ];
    });
    return planLogs(applyCategoryMapping(rows, book.unmatched, mapping), new Set(book.logs.map((r) => r.key)), saved);
  }, [book, saved, savedKeys, edits, mapping]);
  const todoPlan = useMemo(() => (book && saved ? planTodos(book.todos, mapping, saved.tasks, ctx) : null), [book, saved, mapping, ctx]);
  const longPlan = useMemo(() => (book && saved ? planTodos(book.longs, mapping, saved.tasks, ctx) : null), [book, saved, mapping, ctx]);

  const waiting = reviewRows.filter((r) => edits.get(r.key)?.ok !== true).length;
  const easyRows = reviewRows.filter((r) => !valueOf(r).ok && canConfirm(r) && !r.review.some((x) => x.startsWith(SECRET_REVIEW)));
  const logTotal = include.logs && logPlan ? logPlan.created + logPlan.replaced : 0;
  const todoRows = [...(include.todos ? (todoPlan?.todos ?? []) : []), ...(include.longs ? (longPlan?.todos ?? []) : [])];
  const total = logTotal + todoRows.length;

  // ==========================================================================
  // 올리기
  // ==========================================================================

  const upload = async () => {
    if (!logPlan || progress || total === 0) return;
    setError(null);
    setResult(null);
    const batch = newImportBatch();
    let done = 0;
    let logs = 0;
    let todos = 0;
    let skipped = 0;
    let failure: string | null = null;
    setProgress({ done, total });
    try {
      for (const tasks of include.logs ? chunkImportTasks(logPlan.tasks) : []) {
        const res = await importWorkbookLogs({ batch, tasks });
        if (!res.success) throw new Error(res.error);
        logs += res.created + res.replaced;
        skipped += res.skipped;
        done += res.created + res.replaced + res.skipped;
        setProgress({ done: Math.min(done, total), total });
      }
      for (let i = 0; i < todoRows.length; i += TODO_CHUNK) {
        const res = await importWorkbookTodos({ batch, todos: todoRows.slice(i, i + TODO_CHUNK), today });
        if (!res.success) throw new Error(res.error);
        todos += res.created + res.linked + res.replaced;
        skipped += res.skipped;
        done += res.created + res.linked + res.replaced + res.skipped;
        setProgress({ done: Math.min(done, total), total });
      }
    } catch (err) {
      failure = err instanceof Error && /[가-힣]/.test(err.message) ? `${err.message} 여기까지 들어간 것은 그대로 있고, 다시 올리면 나머지만 들어갑니다.` : OFFLINE;
    }
    const message = `일지 ${count(logs)}건, 처리예정·장기미결 ${count(todos)}건을 올렸습니다.${skipped > 0 ? ` 이미 있는 ${count(skipped)}건은 건너뛰었습니다.` : ""}${logs > 0 ? " 업무일지 탭에서 기간을 '전체 기간'으로 바꾸면 모두 볼 수 있습니다." : ""}`;
    try {
      await loadSaved(range.from, range.to);
    } catch {
      setSaved(null);
      setFile(null);
    }
    setProgress(null);
    setError(failure);
    if (logs + todos > 0 || !failure) setResult(message);
    onChanged();
  };

  // ==========================================================================
  // 화면
  // ==========================================================================

  const input = "w-full px-1.5 py-1 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:border-indigo-500";
  const busy = reading || progress !== null;
  const lines = book &&
    logPlan &&
    todoPlan &&
    longPlan && [
      { id: "logs" as const, label: "업무일지", inFile: book.logs.length, plan: logPlan, review: waiting },
      { id: "todos" as const, label: "처리예정(미처리)", inFile: book.todos.length, plan: todoPlan, review: 0 },
      { id: "longs" as const, label: "장기미결과제", inFile: book.longs.length, plan: longPlan, review: 0 },
    ];
  const blocked = [...(todoPlan?.blocked ?? []), ...(longPlan?.blocked ?? [])];
  const logSheets = book?.logSheets ?? [];

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-3 p-3 md:p-4">
      <section
        aria-label="파일 고르기"
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const picked = e.dataTransfer.files[0];
          if (picked && !busy) void open(picked);
        }}
        className={`rounded-xl border-2 border-dashed bg-white p-4 ${dragging ? "border-indigo-500 bg-indigo-50" : "border-slate-300"}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              <FileSpreadsheet className="mr-1 -mt-0.5 inline size-4 text-emerald-700" aria-hidden />
              주간업무일지 엑셀 파일 올리기
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              지금 쓰는 파일을 여기에 끌어다 놓거나 파일을 고르세요. 업무일지, 처리예정(미처리) 목록, 장기미결과제 시트를 한 번에 읽습니다. 고른 뒤 내용을 확인하고
              올리며, 같은 파일을 다시 올리면 새로 적거나 고친 것만 들어갑니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="size-3.5" aria-hidden /> 닫기
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            ref={inputRef}
            type="file"
            aria-label="엑셀 파일"
            accept=".xlsx,.xlsm"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              if (picked) void open(picked);
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            <Upload className="size-3.5" aria-hidden /> {reading ? "읽는 중" : file ? "다른 파일 고르기" : "파일 고르기"}
          </button>
          {file && <span className="text-xs font-semibold text-slate-800">{file.name}</span>}
          <span className="text-xs text-slate-500">엑셀 파일 자체는 서버에 저장하지 않습니다.</span>
        </div>
        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
            <AlertTriangle className="mr-1 -mt-0.5 inline size-3.5" aria-hidden />
            {error}
          </p>
        )}
        {result && (
          <p role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
            {result}
            {waiting > 0 && ` 아직 확인하지 않은 일지가 ${count(waiting)}행 있습니다.`}
          </p>
        )}
      </section>

      {book && lines && (
        <section aria-label="올릴 내용" className="rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table data-sheet-managed="native" className="w-full min-w-[680px] border-collapse text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left font-semibold">
                    올릴 자료
                  </th>
                  {["파일에 있음", "이미 올라와 있음", "확인할 행", "엑셀에서 고침", "새로 넣음"].map((h) => (
                    <th key={h} scope="col" className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id} className={`border-t border-slate-100 ${include[l.id] ? "" : "opacity-50"}`}>
                    <td className="px-3 py-2">
                      <label className="inline-flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={include[l.id]}
                          disabled={busy || l.inFile === 0}
                          onChange={(e) => setInclude((prev) => ({ ...prev, [l.id]: e.target.checked }))}
                          className="rounded border-slate-300"
                        />
                        {l.label}
                      </label>
                      {l.id === "logs" && l.inFile > 0 && (
                        <span className="ml-2 text-slate-500">
                          {range.from} ~ {range.to}
                          {logSheets.length > 1 && ` · ${logSheets.map((s) => `${s.name} ${count(s.count)}행`).join(", ")}`}
                        </span>
                      )}
                      {l.id === "longs" && book.closedLongs > 0 && <span className="ml-2 text-slate-500">이미 끝난 {count(book.closedLongs)}건은 뺐습니다</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{count(l.inFile)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{count(l.plan.known + l.plan.keptEdited)}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${l.review > 0 ? "font-bold text-amber-800" : ""}`}>{count(l.review)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{count(l.plan.replaced)}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums text-indigo-700">{count(l.plan.created)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-3 py-3">
            <p className="max-w-3xl text-xs leading-relaxed text-slate-600">
              {total === 0
                ? "확인한 행이 모두 올라와 있습니다. 엑셀에 새로 적거나 고친 뒤 같은 파일을 다시 올리면 그 행만 들어갑니다."
                : `제목과 요청자가 같고 한 달 안에 이어진 일지는 한 업무로 묶습니다 (업무 ${count(logPlan?.tasks.length ?? 0)}개). ${team.teamName} 모두의 일지가 완료 상태로 들어가고, 이어 쓰면 다시 진행으로 바뀝니다. 여러 명이 함께 한 행은 사람마다 한 건씩 들어갑니다.`}
            </p>
            {progress ? (
              <div className="w-64">
                <div role="progressbar" aria-label="올리는 중" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} className="h-2 overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full bg-indigo-600 transition-[width]" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
                </div>
                <p className="mt-1 text-right text-xs font-semibold text-slate-700">
                  올리는 중 {count(progress.done)} / {count(progress.total)}
                </p>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy || total === 0}
                onClick={() => void upload()}
                className="rounded-lg bg-indigo-600 px-5 py-2 text-[13px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {total === 0 ? "올릴 것이 없습니다" : `${count(total)}건 올리기`}
              </button>
            )}
          </div>
        </section>
      )}

      {book && include.logs && reviewRows.length > 0 && (
        <section aria-label="확인할 행" className="rounded-xl border border-amber-300 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2">
            <div>
              <h3 className="text-[13px] font-bold text-amber-900">
                확인할 행 {count(reviewRows.length)}개{waiting < reviewRows.length && `, ${count(reviewRows.length - waiting)}개 확인함`}
              </h3>
              <p className="text-xs text-amber-900">날짜와 작업자는 바로 앞 행을 보고 미리 채웠습니다. 맞으면 확인을 누르세요. 확인하지 않은 행은 올리지 않습니다.</p>
            </div>
            {easyRows.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  setEdits((prev) => {
                    const next = new Map(prev);
                    for (const r of easyRows) next.set(r.key, { ...next.get(r.key), ok: true });
                    return next;
                  })
                }
                className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
              >
                날짜·작업자 {count(easyRows.length)}행 모두 확인
              </button>
            )}
          </div>
          <div className="max-h-[420px] overflow-auto">
            <table data-sheet-managed="native" className="w-full min-w-[920px] border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 text-left text-slate-600">
                <tr>
                  {["확인", "엑셀 행", "확인할 점", "작업일", "작업자", "제목과 내용"].map((h) => (
                    <th key={h} scope="col" className="px-2 py-1.5 font-semibold whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {reviewRows.map((r) => {
                  const v = valueOf(r);
                  const secret = r.review.some((x) => x.startsWith(SECRET_REVIEW));
                  return (
                    <tr key={r.key} className={`border-t border-slate-100 align-top ${v.ok ? "bg-emerald-50/60" : ""}`}>
                      <td className="px-2 py-1.5">
                        <label className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            aria-label={`${r.rowNo}행 확인`}
                            checked={v.ok}
                            disabled={busy || !canConfirm(r)}
                            onChange={(e) => setEdit(r.key, { ok: e.target.checked })}
                            className="rounded border-slate-300"
                          />
                          확인
                        </label>
                      </td>
                      <td className="px-2 py-1.5 tabular-nums text-slate-600">{r.rowNo}</td>
                      <td className="w-44 px-2 py-1.5 font-semibold text-amber-800">
                        {r.review.map((x) => (
                          <span key={x} className="block">
                            {x}
                          </span>
                        ))}
                      </td>
                      <td className="w-36 px-2 py-1.5">
                        <input
                          type="date"
                          aria-label={`${r.rowNo}행 작업일`}
                          value={v.workDate}
                          disabled={busy}
                          onChange={(e) => setEdit(r.key, { workDate: e.target.value })}
                          className={input}
                        />
                      </td>
                      <td className="w-28 px-2 py-1.5">
                        <select
                          aria-label={`${r.rowNo}행 작업자`}
                          value={v.worker}
                          disabled={busy}
                          onChange={(e) => setEdit(r.key, { worker: e.target.value })}
                          className={input}
                        >
                          <option value="">고르세요</option>
                          {members.map((m) => (
                            <option key={m.userId} value={m.userId}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1.5">
                        {secret ? (
                          <>
                            <input
                              type="text"
                              aria-label={`${r.rowNo}행 제목`}
                              value={v.title}
                              disabled={busy}
                              onChange={(e) => setEdit(r.key, { title: e.target.value })}
                              className={`${input} font-semibold`}
                            />
                            <textarea
                              aria-label={`${r.rowNo}행 내용`}
                              rows={4}
                              value={v.content}
                              disabled={busy}
                              onChange={(e) => setEdit(r.key, { content: e.target.value })}
                              className={`${input} mt-1 resize-y leading-snug`}
                            />
                            <span className="text-amber-800">비밀번호가 있으면 여기에서 지우고 확인하세요.</span>
                          </>
                        ) : (
                          <>
                            <b className="block font-semibold text-slate-900 break-words">{v.title}</b>
                            <span className="line-clamp-2 whitespace-pre-line break-words text-slate-600">{v.content}</span>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {book && book.unmatched.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white">
          <summary className="cursor-pointer px-3 py-2 text-[13px] font-bold text-slate-900">
            기준표에 없는 분야·구분 {count(book.unmatched.length)}종{" "}
            <span className="font-semibold text-slate-500">
              비슷한 구분으로 미리 골랐습니다. 비워 두면 미분류로 넣고 원래 이름을 내용에 적어 둡니다.
            </span>
          </summary>
          <div className="grid max-h-[360px] grid-cols-1 gap-x-6 overflow-auto border-t border-slate-100 px-3 py-2 md:grid-cols-2">
            {book.unmatched.map((u) => (
              <div key={u.key} className="flex items-center justify-between gap-2 border-b border-slate-50 py-1 text-xs">
                <span className="min-w-0 truncate text-slate-800" title={`${u.group} · ${u.name}`}>
                  {[u.group, u.name || "(구분 없음)"].filter(Boolean).join(" · ")} <span className="text-slate-500">{count(u.count)}건</span>
                </span>
                <CategorySelect
                  categories={categories}
                  value={mapping.get(u.key) ?? null}
                  emptyLabel="미분류"
                  className="w-48 shrink-0"
                  onChange={(code) => setChosen((prev) => new Map(prev).set(u.key, code))}
                />
              </div>
            ))}
          </div>
        </details>
      )}

      {book && (book.notices.length > 0 || blocked.length > 0) && (
        <section aria-label="알려 드릴 점" className="rounded-xl border border-slate-200 bg-white p-3">
          <h3 className="mb-2 text-[13px] font-bold text-slate-900">읽으면서 고치거나 뺀 것</h3>
          <NoticeList notices={[...blocked, ...book.notices]} />
        </section>
      )}

      <ImportHistory
        batches={batches}
        disabled={busy}
        onUndone={(message) => {
          setResult(message);
          onChanged();
          void loadSaved(range.from, range.to, file ? undefined : "batches").catch(() => {
            setSaved(null);
            setFile(null);
          });
        }}
      />
    </div>
  );
}
