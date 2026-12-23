"use client";

import { useState, useTransition } from "react";
import { deleteWorkLog, patchWorkLog, type WorkLogDto } from "@/app/actions/it/it-worklog-actions";
import {
  formatMinutes,
  isWorkStatus,
  parseDurationInput,
  type WorkCategoryDto,
  type WorkStatus,
} from "@/lib/worklog-parse";
import { categoryLabel, StatusBadge, StatusPicker } from "./it-worklog-shared";

function LogEditor({
  log,
  isMobile,
  onClose,
  onChanged,
}: {
  log: WorkLogDto;
  isMobile: boolean;
  onClose: () => void;
  onChanged: (message: string) => void;
}) {
  const [content, setContent] = useState(log.content);
  const [workDate, setWorkDate] = useState(log.workDate);
  const [duration, setDuration] = useState(log.workMinutes ? formatMinutes(log.workMinutes) : "");
  const [status, setStatus] = useState<WorkStatus>(isWorkStatus(log.taskStatus) ? log.taskStatus : "진행");
  const [error, setError] = useState<string | null>(null);
  const [askSecret, setAskSecret] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [isPending, startTransition] = useTransition();

  const minutes = parseDurationInput(duration);

  const save = (allowSecret = false) => {
    if (isPending) return;
    setError(null);
    if (duration.trim() && minutes === null) return setError("작업시간은 1.5 또는 30분처럼 적어 주세요.");
    startTransition(async () => {
      try {
        const res = await patchWorkLog({
          logId: log.logId,
          revNo: log.revNo,
          patch: { content, workDate, workMinutes: minutes, status },
          allowSecret,
        });
        if (res.success) onChanged("고쳤습니다.");
        else {
          setAskSecret(res.code === "SECRET");
          setError(res.error);
        }
      } catch {
        setError("서버에 연결하지 못했습니다. 잠시 후 다시 저장해 주세요.");
      }
    });
  };

  const remove = () => {
    if (isPending) return;
    startTransition(async () => {
      try {
        const res = await deleteWorkLog({ logId: log.logId, revNo: log.revNo });
        if (res.success) onChanged("지웠습니다.");
        else setError(res.error);
      } catch {
        setError("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      }
    });
  };

  return (
    <div
      className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50/40 p-2.5 flex flex-col gap-2"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
          e.preventDefault();
          save();
        }
      }}
    >
      <textarea
        aria-label="작업내용 고치기"
        value={content}
        rows={5}
        onChange={(e) => {
          setContent(e.target.value);
          setAskSecret(false);
        }}
        className={`w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 leading-relaxed focus:outline-none focus:border-indigo-500 ${
          isMobile ? "text-base" : "text-[13px]"
        }`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          aria-label="작업일"
          value={workDate}
          onChange={(e) => setWorkDate(e.target.value)}
          className="px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
        />
        <input
          type="text"
          aria-label="작업시간"
          value={duration}
          placeholder="시간 (예: 1.5)"
          onChange={(e) => setDuration(e.target.value)}
          className="w-28 px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
        />
        <StatusPicker value={status} onChange={setStatus} />
      </div>
      {error && (
        <p role="alert" className="text-xs font-semibold text-rose-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {askDelete ? (
          <span className="flex items-center gap-2 text-xs text-slate-700">
            이 일지를 지울까요?
            <button type="button" disabled={isPending} onClick={remove} className="font-bold text-rose-700 hover:underline cursor-pointer">
              지우기
            </button>
            <button type="button" onClick={() => setAskDelete(false)} className="font-semibold text-slate-600 hover:underline cursor-pointer">
              그대로 두기
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setAskDelete(true)} className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer">
            삭제
          </button>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            닫기
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => save(askSecret)}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {askSecret ? "비밀번호가 아니므로 저장" : isPending ? "저장 중" : "저장"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function WorkLogDayList({
  logs,
  categories,
  teamName = "부서",
  dateLabel,
  scope,
  isMobile,
  onScopeChange,
  onChanged,
}: {
  logs: WorkLogDto[];
  categories: WorkCategoryDto[];
  teamName?: string;
  dateLabel: string;
  scope: "me" | "team";
  isMobile: boolean;
  onScopeChange: (scope: "me" | "team") => void;
  onChanged: (message: string) => void;
}) {
  const [openId, setOpenId] = useState<number | null>(null);
  const totalMinutes = logs.reduce((sum, l) => sum + (l.workMinutes ?? 0), 0);

  return (
    <section aria-label={`${dateLabel} 기록`} className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-100">
        <h2 className="text-[13px] font-bold text-slate-900">
          {dateLabel} 기록 {logs.length}건
          {totalMinutes > 0 && <span className="ml-1.5 font-semibold text-slate-500">{formatMinutes(totalMinutes)}</span>}
        </h2>
        <div role="group" aria-label="보기 범위" className="inline-flex rounded-lg border border-slate-300 overflow-hidden">
          {(["me", "team"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={scope === s}
              onClick={() => onScopeChange(s)}
              className={`px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                scope === s ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {s === "me" ? "내 기록" : teamName}
            </button>
          ))}
        </div>
      </div>
      {logs.length === 0 ? (
        <p className="px-3 py-8 text-center text-xs text-slate-500">아직 기록이 없습니다. 위에서 첫 일지를 적어 보세요.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {logs.map((l) => {
            const isOpen = openId === l.logId;
            const summary = (
              <>
                <span className="flex items-start gap-2">
                  <span className="w-14 shrink-0 pt-px text-xs tabular-nums text-slate-500">{formatMinutes(l.workMinutes) || "시간 없음"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-slate-900 break-words">{l.title}</span>
                    {!isOpen && l.content && (
                      <span className="mt-0.5 block whitespace-pre-wrap break-words text-xs text-slate-600 line-clamp-3">{l.content}</span>
                    )}
                    <span className="mt-1 block text-xs text-slate-400">
                      {categoryLabel(categories, l.categoryCode)}
                      {l.difficulty !== null && (
                        <span className="ml-1.5 font-semibold text-indigo-700">난이도 {l.difficulty}</span>
                      )}
                      {scope === "team" && <span className="ml-1.5 font-semibold text-slate-600">{l.workerName}</span>}
                    </span>
                  </span>
                  <StatusBadge status={l.taskStatus} />
                </span>
              </>
            );
            return (
              <li key={`${l.logId}-${l.revNo}`} className="px-3 py-2.5">
                {l.isMine ? (
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    title="눌러서 고치기"
                    onClick={() => setOpenId(isOpen ? null : l.logId)}
                    className="block w-full text-left rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    {summary}
                  </button>
                ) : (
                  summary
                )}
                {isOpen && l.isMine && (
                  <LogEditor
                    log={l}
                    isMobile={isMobile}
                    onClose={() => setOpenId(null)}
                    onChanged={(m) => {
                      setOpenId(null);
                      onChanged(m);
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
