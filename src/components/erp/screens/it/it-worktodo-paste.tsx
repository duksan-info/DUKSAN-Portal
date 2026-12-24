"use client";

import { useImperativeHandle, useMemo, useState, useTransition, type Ref } from "react";
import { ClipboardPaste, Trash2, X } from "lucide-react";
import { createWorkTodos, type WorkBoardDto } from "@/app/actions/it/it-worklog-actions";
import {
  priorityLabel,
  readTodoSheet,
  resolveTodoRow,
  WORK_BULK_MAX,
  type TodoSourceRow,
  type WorkPersonDto,
} from "@/lib/worklog-parse";
import { parseExcelClipboardText } from "@/components/ui/sheet-layout";
import { categoryLabel } from "./it-worklog-shared";

type PastedTodo = { id: string; src: TodoSourceRow };

let rowSeq = 0;

export type WorkTodoPasteHandle = { add: (raw: string) => void };

/** 엑셀의 처리예정(미처리) 목록이나 미결 LIST를 확인하고 한꺼번에 등록하는 영역 */
export function WorkTodoPaste({
  ref,
  board,
  people,
  today,
  onSaved,
  onClose,
}: {
  ref?: Ref<WorkTodoPasteHandle>;
  board: WorkBoardDto;
  people: WorkPersonDto[];
  today: string;
  onSaved: (message: string) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<PastedTodo[]>([]);
  const [allLong, setAllLong] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const checks = useMemo(
    () =>
      rows.map((r) => resolveTodoRow(r.src, { members: board.members, people, categories: board.categories, today, allLong })),
    [rows, board, people, today, allLong]
  );
  const errorCount = checks.filter((c) => c.errors.length > 0).length;
  const readyCount = checks.length - errorCount;
  const hasOpenIssue = rows.some((r) => r.src.isOpenIssue);
  const memberName = new Map(board.members.map((m) => [m.userId, m.name]));

  const addPasted = (raw: string) => {
    setError(null);
    const { rows: found, closed, duplicated } = readTodoSheet(parseExcelClipboardText(raw), today);
    const room = WORK_BULK_MAX - rows.length;
    const next = found.slice(0, room).map((src) => ({ id: `todo-paste-${++rowSeq}`, src }));
    setRows([...rows, ...next]);
    const parts = [found.length === 0 ? "처리할 행을 찾지 못했습니다." : `${next.length}건을 가져왔습니다. 확인하고 등록하세요.`];
    if (closed > 0) parts.push(`이미 끝난 ${closed}건은 뺐습니다.`);
    if (duplicated > 0) parts.push(`똑같이 두 번 적힌 ${duplicated}건은 한 번만 넣습니다.`);
    if (found.length > room) parts.push(`한 번에 ${WORK_BULK_MAX}건까지라 ${found.length - next.length}건은 다시 붙여넣어 주세요.`);
    setNotice(parts.join(" "));
  };

  useImperativeHandle(ref, () => ({ add: addPasted }));

  const save = () => {
    if (isPending || readyCount === 0) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await createWorkTodos({ rows: checks.filter((c) => c.errors.length === 0).map((c) => c.row) });
        if (!res.success) {
          setError(res.error);
          return;
        }
        const left = rows.filter((_, i) => checks[i].errors.length > 0);
        setRows(left);
        const message = `${res.created}건 등록했습니다.${res.skipped > 0 ? ` 이미 있는 ${res.skipped}건은 건너뛰었습니다.` : ""}`;
        setNotice(left.length > 0 ? `${message} 고칠 행이 ${left.length}개 남았습니다.` : null);
        onSaved(message);
        if (left.length === 0) onClose();
      } catch {
        setError("서버에 연결하지 못했습니다. 등록된 행은 없습니다. 잠시 후 다시 눌러 주세요.");
      }
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="worktodo-paste" className="text-[13px] font-bold text-slate-900">
            <ClipboardPaste className="inline size-4 mr-1 -mt-0.5 text-indigo-600" aria-hidden />
            엑셀에서 복사한 목록을 여기에 붙여넣으세요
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
          업무일지 시트 아래쪽의 처리예정(미처리) 목록은 분야부터 메모까지, 장기미결과제 시트는 접수일부터 비고까지 복사하면 됩니다. 색칠한 빈 줄과 완료된 행은
          알아서 뺍니다.
        </p>
        <textarea
          id="worktodo-paste"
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
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-[13px] font-bold text-slate-900">
                등록할 업무 {readyCount}건
                {errorCount > 0 && <span className="ml-2 text-rose-700">고칠 행 {errorCount}개</span>}
              </p>
              {hasOpenIssue && (
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={allLong} onChange={(e) => setAllLong(e.target.checked)} className="rounded border-slate-300" />
                  미결 LIST는 모두 장기로 넣기 (엑셀의 우선순위는 내용에 적어 둡니다)
                </label>
              )}
            </div>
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
                {isPending ? "등록 중" : `${readyCount}건 등록`}
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="px-3 py-2 text-xs font-semibold text-rose-700 border-b border-rose-100 bg-rose-50">
              {error}
            </p>
          )}
          <div className="overflow-x-auto">
            <table data-sheet-managed="native" className="w-full min-w-[960px] text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  {["발생일", "제목", "처리예정 내용", "구분", "담당", "우선", "요청자", ""].map((h, i) => (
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
                    <tr key={r.id} className={`align-top border-b border-slate-100 text-slate-700 ${errors.length > 0 ? "bg-rose-50/60" : ""}`}>
                      <td className="px-2 py-1.5 whitespace-nowrap">{row.receivedDate ?? "없음"}</td>
                      <td className="px-2 py-1.5 w-56 font-semibold text-slate-900 break-words">{row.title}</td>
                      <td className="px-2 py-1.5 min-w-72">
                        <p className="max-h-24 overflow-auto whitespace-pre-wrap break-words">{row.plan}</p>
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
                      <td className="px-2 py-1.5 w-40">{categoryLabel(board.categories, row.categoryCode)}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{(row.ownerUserId && memberName.get(row.ownerUserId)) || "미정"}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{priorityLabel(row.priority)}</td>
                      <td className="px-2 py-1.5 w-28">{row.requesters.map((q) => q.name || q.deptName).join(", ")}</td>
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
