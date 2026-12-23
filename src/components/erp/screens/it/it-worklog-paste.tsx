"use client";

import { useImperativeHandle, useMemo, useState, useTransition, type Ref } from "react";
import { ClipboardPaste, Trash2, X } from "lucide-react";
import { bulkSaveWorkLogs, type WorkBoardDto } from "@/app/actions/it/it-worklog-actions";
import {
  alignPastedRows,
  resolveBulkRow,
  WORK_BULK_MAX,
  WORK_STATUSES,
  WORKLOG_SHEET_COLUMNS,
  type WorkPersonDto,
} from "@/lib/worklog-parse";
import { parseExcelClipboardText, stripMatchingHeaderRow } from "@/components/ui/sheet-layout";
import { CategorySelect } from "./it-worklog-shared";

type PastedRow = { id: string; cells: string[] };

const COL = Object.fromEntries(WORKLOG_SHEET_COLUMNS.map((c, i) => [c, i])) as Record<(typeof WORKLOG_SHEET_COLUMNS)[number], number>;

let rowSeq = 0;

export type WorkLogPasteHandle = { add: (raw: string) => void };

/** 엑셀에서 온 여러 행을 확인하고 한꺼번에 저장하는 영역. 그리드에 붙여넣어도 여기로 들어옵니다. */
export function WorkLogPaste({
  ref,
  board,
  people,
  defaultDate,
  onSaved,
  onClose,
}: {
  ref?: Ref<WorkLogPasteHandle>;
  board: WorkBoardDto;
  people: WorkPersonDto[];
  defaultDate: string;
  onSaved: (message: string) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<PastedRow[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const checks = useMemo(
    () =>
      rows.map((r) =>
        resolveBulkRow(r.cells, {
          me: board.me,
          members: board.members,
          people,
          categories: board.categories,
          defaultDate,
        })
      ),
    [rows, board, people, defaultDate]
  );
  const errorCount = checks.filter((c) => c.errors.length > 0).length;
  const readyCount = checks.length - errorCount;

  const addPasted = (raw: string) => {
    setError(null);
    const parsed = stripMatchingHeaderRow(parseExcelClipboardText(raw), [...WORKLOG_SHEET_COLUMNS]).rows.filter((r) =>
      r.some((c) => c.trim() !== "")
    );
    if (parsed.length === 0) return;
    const room = WORK_BULK_MAX - rows.length;
    const next = alignPastedRows(parsed, defaultDate)
      .slice(0, room)
      .map((cells) => ({ id: `paste-${++rowSeq}`, cells }));
    setRows([...rows, ...next]);
    setNotice(
      parsed.length > room
        ? `한 번에 ${WORK_BULK_MAX}행까지 저장할 수 있어 ${next.length}행만 가져왔습니다.`
        : `${next.length}행을 가져왔습니다. 확인하고 저장하세요.`
    );
  };

  useImperativeHandle(ref, () => ({ add: addPasted }));

  const setCell = (id: string, patch: Partial<Record<(typeof WORKLOG_SHEET_COLUMNS)[number], string>>) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const cells = [...r.cells];
        for (const [label, value] of Object.entries(patch)) cells[COL[label as keyof typeof COL]] = value ?? "";
        return { ...r, cells };
      })
    );
  };

  const save = () => {
    if (isPending || readyCount === 0) return;
    setError(null);
    startTransition(async () => {
      try {
        const readyIds = new Set(rows.filter((_, i) => checks[i].errors.length === 0).map((r) => r.id));
        const res = await bulkSaveWorkLogs({ rows: checks.filter((c) => c.errors.length === 0).map((c) => c.row) });
        if (!res.success) {
          setError(res.error);
          return;
        }
        const left = rows.filter((r) => !readyIds.has(r.id));
        setRows(left);
        const message = `${res.saved}건 저장했습니다.${res.skipped > 0 ? ` 이미 있는 ${res.skipped}건은 건너뛰었습니다.` : ""}`;
        setNotice(left.length > 0 ? `${message} 고칠 행이 ${left.length}개 남았습니다.` : null);
        onSaved(message);
        if (left.length === 0) onClose();
      } catch {
        setError("서버에 연결하지 못했습니다. 저장된 행은 없습니다. 잠시 후 다시 저장해 주세요.");
      }
    });
  };

  const input = "w-full px-1.5 py-1 text-xs border border-slate-200 rounded bg-white focus:outline-none focus:border-indigo-500";
  const textCell = (r: PastedRow, label: keyof typeof COL, extra = "") => (
    <input
      type="text"
      aria-label={label}
      value={r.cells[COL[label]]}
      onChange={(e) => setCell(r.id, { [label]: e.target.value })}
      className={`${input} ${extra}`}
    />
  );
  // 요청자·부서는 엑셀처럼 줄바꿈으로 여러 명을 적을 수 있어 여러 줄 칸을 씁니다.
  const areaCell = (r: PastedRow, label: keyof typeof COL, lines: number) => (
    <textarea
      aria-label={label}
      rows={lines}
      value={r.cells[COL[label]]}
      onChange={(e) => setCell(r.id, { [label]: e.target.value })}
      className={`${input} resize-y leading-snug`}
    />
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="worklog-paste" className="text-[13px] font-bold text-slate-900">
            <ClipboardPaste className="inline size-4 mr-1 -mt-0.5 text-indigo-600" aria-hidden />
            엑셀에서 복사한 행을 여기에 붙여넣으세요
          </label>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="size-3.5" aria-hidden /> 접기
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          주간업무일지의 분야부터 메모까지 그대로 복사하면 됩니다. 분야·구분·주제를 빼고 작업내용부터 복사해도 됩니다. 본인 일지만 저장됩니다.
        </p>
        <textarea
          id="worklog-paste"
          rows={2}
          value=""
          placeholder="Ctrl+V"
          onChange={() => {
            // 붙여넣기만 받습니다.
          }}
          onPaste={(e) => {
            e.preventDefault();
            addPasted(e.clipboardData.getData("text"));
          }}
          className="mt-2 w-full rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
        />
        {notice && (
          <p role="status" className="mt-1.5 text-xs font-semibold text-slate-700">
            {notice}
          </p>
        )}
      </div>

      {rows.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-100">
            <p className="text-[13px] font-bold text-slate-900">
              저장할 행 {readyCount}개
              {errorCount > 0 && <span className="ml-2 text-rose-700">고칠 행 {errorCount}개</span>}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setRows([]);
                  setNotice(null);
                  setError(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                모두 비우기
              </button>
              <button
                type="button"
                disabled={isPending || readyCount === 0}
                onClick={save}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {isPending ? "저장 중" : `${readyCount}개 저장`}
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="px-3 py-2 text-xs font-semibold text-rose-700 border-b border-rose-100 bg-rose-50">
              {error}
            </p>
          )}
          <div className="overflow-x-auto">
            <table data-sheet-managed="native" className="w-full min-w-[1080px] text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  {["작업일", "구분", "업무 제목", "작업내용", "요청자", "부서", "실행", "시간", "상태", ""].map((h, i) => (
                    <th key={h || i} scope="col" className="px-2 py-2 text-left font-semibold whitespace-nowrap border-b border-slate-200">
                      {h || <span className="sr-only">행 빼기</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const { row, errors, warnings } = checks[i];
                  return (
                    <tr key={r.id} className={`align-top border-b border-slate-100 ${errors.length > 0 ? "bg-rose-50/60" : ""}`}>
                      <td className="px-2 py-1.5 w-28">{textCell(r, "작업일")}</td>
                      <td className="px-2 py-1.5 w-44">
                        <CategorySelect
                          categories={board.categories}
                          value={row.categoryCode}
                          emptyLabel="미분류"
                          className="w-full"
                          onChange={(code) => {
                            const c = board.categories.find((x) => x.code === code);
                            setCell(r.id, { 분야: c?.group ?? "", 구분: c?.name ?? "" });
                          }}
                        />
                      </td>
                      <td className="px-2 py-1.5 w-52">
                        <input
                          type="text"
                          aria-label="업무 제목"
                          value={r.cells[COL["주제"]]}
                          placeholder={row.title}
                          onChange={(e) => setCell(r.id, { 주제: e.target.value })}
                          className={`${input} placeholder:text-slate-700`}
                        />
                      </td>
                      <td className="px-2 py-1.5 min-w-64">
                        {areaCell(r, "작업내용", 3)}
                        {(errors.length > 0 || warnings.length > 0) && (
                          <ul className="mt-1">
                            {errors.map((m) => (
                              <li key={m} className="font-semibold text-rose-700">
                                {m}
                              </li>
                            ))}
                            {warnings.map((m) => (
                              <li key={m} className="text-amber-800">
                                {m}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="px-2 py-1.5 w-24">{areaCell(r, "요청자", 2)}</td>
                      <td className="px-2 py-1.5 w-24">{areaCell(r, "부서", 2)}</td>
                      <td className="px-2 py-1.5 w-24">{areaCell(r, "실행", 2)}</td>
                      <td className="px-2 py-1.5 w-16">{textCell(r, "작업시간")}</td>
                      <td className="px-2 py-1.5 w-20">
                        <select
                          aria-label="상태"
                          value={row.status}
                          onChange={(e) => setCell(r.id, { 상태: e.target.value })}
                          className="w-full px-1 py-1 text-xs border border-slate-200 rounded bg-white"
                        >
                          {WORK_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-1 py-1.5 w-8">
                        <button
                          type="button"
                          aria-label="이 행 빼기"
                          onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
