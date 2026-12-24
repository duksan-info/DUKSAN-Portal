"use client";

import { useState, useTransition } from "react";
import { getLegacySurveys, importHrSurvey, type HrBoardDto, type HrImportItem } from "@/app/actions/hr/hr-job-actions";
import { parseSurveyForm } from "@/lib/job-survey";
import { normalizeKey } from "@/lib/worklog-parse";
import { parseExcelClipboardText } from "@/components/ui/sheet-layout";
import { cn } from "@/lib/utils";
import { Card, field, Labeled, plainButton, primaryButton } from "./hr-shared";

type Item = HrImportItem & { key: string; userName: string; deptName: string; warnings: string[]; error: string | null };
let seq = 0;

/** 인사팀 엑셀 양식이나 예전 조사표를 직무 → 부서 → 사람 구조로 옮깁니다. */
export function HrImportPanel({
  board,
  onChanged,
  onOpenPerson,
  notify,
}: {
  board: HrBoardDto;
  onChanged: () => void;
  onOpenPerson: (assignId: number) => void;
  notify: (message: string) => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const depts = [...new Map(board.employees.map((e) => [e.deptSeq, e.deptName])).entries()];
  const update = (key: string, patch: Partial<Item>) => setItems((prev) => prev.map((x) => (x.key === key ? { ...x, error: null, ...patch } : x)));

  const addForm = (raw: string) => {
    const parsed = parseSurveyForm(parseExcelClipboardText(raw));
    if (!parsed) return setError("직무조사표 양식을 찾지 못했습니다. 엑셀의 [양식] 시트 전체를 복사해 붙여넣어 주세요.");
    setError(null);
    const same = board.employees.filter((e) => normalizeKey(e.name) === normalizeKey(parsed.userName));
    const person = same.length === 1 ? same[0] : same.find((e) => normalizeKey(e.deptName) === normalizeKey(parsed.deptName));
    const dept = person?.deptSeq ?? depts.find(([, name]) => normalizeKey(name) === normalizeKey(parsed.deptName))?.[0] ?? 0;
    const warnings = [...parsed.warnings];
    if (!person) warnings.unshift(same.length > 1 ? `${parsed.userName}님이 여러 명입니다. 사람을 골라 주세요.` : `${parsed.userName || "작성자"}님을 사원 목록에서 찾지 못했습니다. 사람을 골라 주세요.`);
    setItems((prev) => [
      ...prev,
      { ...parsed, key: `form-${++seq}`, warnings, error: null, jobGroup: "", deptSeq: dept, userId: person?.userId ?? "", year: board.year, sourceRef: "엑셀 양식" },
    ]);
  };
  const addLegacy = () =>
    startTransition(async () => {
      const res = await getLegacySurveys().catch(() => null);
      if (!res?.success) return setError(res?.error ?? "서버에 연결하지 못했습니다.");
      setItems((prev) => [
        ...prev,
        ...res.items
          .filter((x) => !prev.some((p) => p.sourceRef === x.sourceRef))
          .map((x) => ({ ...x, key: `old-${x.sourceRef}`, warnings: [], error: null })),
      ]);
    });
  const save = (item: Item) =>
    startTransition(async () => {
      const res = await importHrSurvey(item).catch(() => null);
      if (!res?.success) return update(item.key, { error: res?.error ?? "서버에 연결하지 못했습니다." });
      setItems((prev) => prev.filter((x) => x.key !== item.key));
      notify(`${item.userName}님 조사표를 넣었습니다.${res.newJob ? ` '${item.jobName}' 직무를 새로 만들었습니다.` : ""}`);
      onChanged();
      if (items.length === 1) onOpenPerson(res.assignId);
    });

  return (
    <div className="space-y-3 p-3">
      <Card
        title="직무조사표 엑셀 가져오기"
        aside={
          board.legacyCount > 0 && (
            <button type="button" disabled={isPending} onClick={addLegacy} className={plainButton}>
              예전 화면에서 작성한 조사표 {board.legacyCount}건 불러오기
            </button>
          )
        }
      >
        <p className="mb-2 leading-relaxed text-slate-600">
          엑셀의 [양식] 시트에서 Ctrl+A, Ctrl+C로 전체를 복사한 뒤 여기에 붙여넣으세요. 여러 사람 것을 이어서 붙여넣을 수 있습니다. 처음 보는 직무명이면 직무가 새로 생기고, 조사표의
          내용이 기준서 초안이 됩니다.
        </p>
        <textarea
          aria-label="직무조사표 양식 붙여넣는 곳"
          rows={2}
          value=""
          placeholder="Ctrl+V"
          onChange={() => {
            // 붙여넣기만 받습니다.
          }}
          onPaste={(e) => {
            e.preventDefault();
            addForm(e.clipboardData.getData("text"));
          }}
          className={cn(field, "border-2 border-dashed")}
        />
        {error && (
          <p role="alert" className="mt-2 font-semibold text-rose-700">
            {error}
          </p>
        )}
      </Card>

      {items.map((x) => (
        <Card
          key={x.key}
          title={
            <>
              {x.jobName || "직무명 없음"} · {x.deptName} · {x.userName || "작성자 없음"}
            </>
          }
          aside={
            <>
              <button type="button" onClick={() => setItems((prev) => prev.filter((p) => p.key !== x.key))} className={plainButton}>
                빼기
              </button>
              <button type="button" disabled={isPending || !x.jobName || !x.deptSeq || !x.userId} onClick={() => save(x)} className={primaryButton}>
                넣기
              </button>
            </>
          }
        >
          <div className="grid gap-3 md:grid-cols-5">
            <Labeled label="직무">
              {(id) => (
                <>
                  <input id={id} list="hr-import-jobs" value={x.jobName} onChange={(e) => update(x.key, { jobName: e.target.value })} className={field} />
                  <datalist id="hr-import-jobs">
                    {board.jobs.map((j) => (
                      <option key={j.jobId} value={j.jobName} />
                    ))}
                  </datalist>
                </>
              )}
            </Labeled>
            <Labeled label="직군">
              {(id) => <input id={id} value={x.jobGroup} placeholder="새 직무일 때" onChange={(e) => update(x.key, { jobGroup: e.target.value })} className={field} />}
            </Labeled>
            <Labeled label="부서">
              {(id) => (
                <select id={id} value={x.deptSeq || ""} onChange={(e) => update(x.key, { deptSeq: Number(e.target.value) })} className={field}>
                  <option value="">고르기</option>
                  {depts.map(([s, name]) => (
                    <option key={s} value={s}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </Labeled>
            <Labeled label="사람">
              {(id) => (
                <select id={id} value={x.userId} onChange={(e) => update(x.key, { userId: e.target.value })} className={field}>
                  <option value="">고르기</option>
                  {[...board.employees]
                    .sort((a, b) => Number(b.deptSeq === x.deptSeq) - Number(a.deptSeq === x.deptSeq))
                    .map((e) => (
                      <option key={e.userId} value={e.userId}>
                        {e.name} {e.positionName} · {e.deptName}
                      </option>
                    ))}
                </select>
              )}
            </Labeled>
            <Labeled label="연도">
              {(id) => <input id={id} type="number" value={x.year} onChange={(e) => update(x.key, { year: Number(e.target.value) })} className={field} />}
            </Labeled>
          </div>
          <p className="mt-2 text-slate-600">
            세부업무 {x.duties.length}건 · {board.jobs.some((j) => j.jobName === x.jobName.trim()) ? "이미 있는 직무에 넣습니다" : "새 직무를 만듭니다"}
          </p>
          {x.warnings.map((w) => (
            <p key={w} className="mt-1 text-amber-800">
              {w}
            </p>
          ))}
          {x.error && (
            <p role="alert" className="mt-1 font-semibold text-rose-700">
              {x.error}
            </p>
          )}
        </Card>
      ))}
    </div>
  );
}
