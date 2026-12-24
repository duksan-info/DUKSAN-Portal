"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { BookOpen, ClipboardPaste, Download, Plus, Trash2 } from "lucide-react";
import { getHrSurvey, moveHrSurvey, saveHrSurvey, type HrSurveyDto } from "@/app/actions/hr/hr-job-actions";
import {
  APPROVER_RANKS,
  buildSurveyExcelHtml,
  computeDuties,
  DURATION_UNITS,
  findSurveyGaps,
  findSurveyHints,
  FREQ_PERIOD_META,
  FREQ_PERIODS,
  parseSurveyForm,
  round1,
  type DurationUnit,
  type FreqPeriod,
  type SurveyDuty,
} from "@/lib/job-survey";
import { normalizeKey } from "@/lib/worklog-parse";
import { parseExcelClipboardText } from "@/components/ui/sheet-layout";
import { showConfirm } from "@/components/ui/confirm-modal";
import { cn } from "@/lib/utils";
import { PurposeSections, SpecSection } from "./hr-profile-form";
import { Card, dangerButton, field, GuideDialog, Labeled, numberText, plainButton, primaryButton, ScoreSelect, SurveyBadge, th } from "./hr-shared";

const DURATION_LABEL: Record<DurationUnit, string> = { M: "분", H: "시간", D: "일" };
const dutyKey = (d: Pick<SurveyDuty, "unitWork" | "processDesc">) => normalizeKey(`${d.unitWork}|${d.processDesc}`);

/** 3단계: 사람. 인사팀 직무조사표 양식(Ⅰ~Ⅴ장)과 같은 순서로 적습니다. */
export function HrSurveyPanel({
  assignId,
  year,
  stdHours,
  onDirty,
  onChanged,
  notify,
}: {
  assignId: number;
  year: number;
  stdHours: number;
  onDirty: (dirty: boolean) => void;
  onChanged: () => void;
  notify: (message: string) => void;
}) {
  const [form, setForm] = useState<HrSurveyDto | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [returnNote, setReturnNote] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    getHrSurvey({ assignId, year })
      .then((res) => {
        if (cancelled) return;
        if (res.success) setForm(res.survey);
        else setError(res.error);
      })
      .catch(() => !cancelled && setError("조사표를 불러오지 못했습니다. 네트워크를 확인해 주세요."));
    return () => {
      cancelled = true;
    };
  }, [assignId, year]);

  const duties = useMemo(() => computeDuties(form?.duties ?? []), [form?.duties]);
  const gaps = useMemo(() => {
    if (!form) return [];
    const list = findSurveyGaps(form);
    if (!form.reviewer1Name && !form.reviewer2Name) list.push("확인자가 정해지지 않아 제출할 수 없습니다. 인사 담당자가 부서 화면에서 확인자를 정해야 합니다.");
    return list;
  }, [form]);
  const hints = useMemo(() => (form ? findSurveyHints(form) : []), [form]);

  if (!form) {
    return <p className={`p-6 text-xs ${error ? "font-semibold text-rose-700" : "text-slate-500"}`}>{error ?? "불러오는 중입니다."}</p>;
  }
  const { can } = form;
  const locked = !can.edit;
  const markDirty = (v: boolean) => {
    setDirty(v);
    onDirty(v);
  };
  const edit = (patch: Partial<HrSurveyDto>) => {
    setForm({ ...form, ...patch });
    markDirty(true);
  };
  const setDuty = (i: number, patch: Partial<SurveyDuty>) => edit({ duties: form.duties.map((d, n) => (n === i ? { ...d, ...patch } : d)) });
  const accept = (survey: HrSurveyDto, message: string) => {
    setForm(survey);
    markDirty(false);
    setReturnNote(null);
    notify(message);
    onChanged();
  };

  /** 고친 내용이 있으면 먼저 저장하고 다음 단계로 보냅니다. */
  const act = (action: "save" | "submit" | "confirm" | "return" | "reopen", message: string) => {
    setError(null);
    startTransition(async () => {
      try {
        let current = form;
        if (action === "save" || (can.edit && (dirty || form.surveyId === null))) {
          const saved = await saveHrSurvey({ ...form, year });
          if (!saved.success) return setError(saved.error);
          current = saved.survey;
          setForm(current);
          markDirty(false);
        }
        if (action === "save") return accept(current, message);
        const moved = await moveHrSurvey({ assignId, year, revNo: current.revNo, action, note: returnNote ?? undefined });
        if (!moved.success) {
          setError(moved.error);
          onChanged();
          return;
        }
        accept(moved.survey, message);
      } catch {
        setError("서버에 연결하지 못했습니다. 적은 내용은 화면에 남아 있습니다.");
      }
    });
  };

  const pasteForm = async (raw: string) => {
    const parsed = parseSurveyForm(parseExcelClipboardText(raw));
    if (!parsed) return setError("직무조사표 양식을 찾지 못했습니다. 엑셀의 [양식] 시트 전체를 복사해 붙여넣어 주세요.");
    if (normalizeKey(parsed.userName) !== normalizeKey(form.userName) && parsed.userName) {
      const ok = await showConfirm({
        title: "작성자가 다릅니다",
        message: `양식의 작성자는 ${parsed.userName}님인데 이 조사표는 ${form.userName}님 것입니다. 그래도 넣을까요?`,
        confirmText: "넣기",
        variant: "warning",
      });
      if (!ok) return;
    }
    const idByKey = new Map(form.tasks.map((t) => [dutyKey(t), t.taskId]));
    edit({
      ...(form.usesStandard ? {} : { overview: parsed.overview, purposes: parsed.purposes, spec: parsed.spec }),
      careers: parsed.careers,
      duties: parsed.duties.map((d) => ({ ...d, taskId: idByKey.get(dutyKey(d)) ?? null })),
      positionName: form.positionName || parsed.positionName,
      supervisorName: parsed.supervisorName || form.supervisorName,
      subordinateNames: parsed.subordinateNames || form.subordinateNames,
    });
    setShowPaste(false);
    setError(parsed.warnings.length > 0 ? parsed.warnings.join(" ") : null);
    notify(`양식에서 세부업무 ${parsed.duties.length}건을 가져왔습니다. 확인하고 저장하세요.`);
  };

  const exportExcel = () => {
    const url = URL.createObjectURL(new Blob([buildSurveyExcelHtml(form)], { type: "application/vnd.ms-excel;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `직무조사표_${form.deptName}_${form.jobName}_${form.userName}_${year}.xls`.replace(/[\\/:*?"<>|\s]+/g, "_");
    a.click();
    URL.revokeObjectURL(url);
  };

  const taskById = new Map(form.tasks.map((t) => [t.taskId, t]));
  const used = new Set(form.duties.map((d) => d.taskId));
  const unusedTasks = form.tasks.filter((t) => !used.has(t.taskId));
  const totalHours = round1(duties.reduce((s, d) => s + d.annualHours, 0));
  const units = [...new Set([...form.tasks, ...form.duties].map((d) => d.unitWork).filter(Boolean))];
  const newDuty = (task?: HrSurveyDto["tasks"][number]): SurveyDuty => ({
    taskId: task?.taskId ?? null,
    unitWork: task?.unitWork ?? "",
    processDesc: task?.processDesc ?? "",
    approverRank: form.duties[form.duties.length - 1]?.approverRank ?? "",
    difficulty: task?.difficulty ?? null,
    proficiency: null,
    freqPeriod: "MONTH",
    freqCount: 0,
    durationValue: 0,
    durationUnit: "H",
  });
  const text = (label: string, key: "positionName" | "supervisorName" | "subordinateNames") => (
    <Labeled label={label}>
      {(id) => <input id={id} readOnly={locked} value={form[key]} onChange={(e) => edit({ [key]: e.target.value })} className={field} />}
    </Labeled>
  );
  const standardNote = form.usesStandard ? "확정된 직무 기준서의 내용입니다" : undefined;

  return (
    <div className="space-y-3 p-3">
      <div className="top-0 z-10 flex md:sticky flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex items-center gap-2">
          <p className="text-sm font-bold text-slate-900">
            {form.userName}
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              {form.jobName} · {form.deptName} · {year}년
            </span>
          </p>
          <SurveyBadge status={form.surveyId === null ? null : form.status} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowGuide(true)} className={plainButton}>
            <BookOpen className="size-3.5" aria-hidden /> 작성지침
          </button>
          <button type="button" onClick={exportExcel} className={plainButton}>
            <Download className="size-3.5" aria-hidden /> 양식으로 내려받기
          </button>
          {can.edit && (
            <button type="button" aria-expanded={showPaste} onClick={() => setShowPaste((v) => !v)} className={plainButton}>
              <ClipboardPaste className="size-3.5" aria-hidden /> 엑셀 양식 붙여넣기
            </button>
          )}
          {can.sendBack && returnNote === null && (
            <button type="button" disabled={isPending} onClick={() => setReturnNote("")} className={dangerButton}>
              돌려보내기
            </button>
          )}
          {can.reopen && (
            <button type="button" disabled={isPending} onClick={() => act("reopen", "다시 작성할 수 있게 열었습니다.")} className={plainButton}>
              다시 열기
            </button>
          )}
          {can.edit && (
            <button type="button" disabled={isPending || (!dirty && form.surveyId !== null)} onClick={() => act("save", "저장했습니다.")} className={can.submit || can.confirm ? plainButton : primaryButton}>
              {isPending ? "처리 중" : "저장"}
            </button>
          )}
          {can.submit && (
            <button type="button" disabled={isPending || gaps.length > 0} title={gaps[0]} onClick={() => act("submit", "확인을 요청했습니다.")} className={primaryButton}>
              제출
            </button>
          )}
          {can.confirm && (
            <button type="button" disabled={isPending} onClick={() => act("confirm", "확인했습니다.")} className={primaryButton}>
              {form.status === "1차확인" ? "1차 확인" : "2차 확인하고 완료"}
            </button>
          )}
        </div>
        {returnNote !== null && (
          <form
            className="flex w-full flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              act("return", "작성자에게 돌려보냈습니다.");
            }}
          >
            <input autoFocus aria-label="돌려보내는 까닭" value={returnNote} placeholder="고쳐야 할 점을 적어 주세요" onChange={(e) => setReturnNote(e.target.value)} className={cn(field, "flex-1")} />
            <button type="submit" disabled={isPending || !returnNote.trim()} className={dangerButton}>
              돌려보내기
            </button>
            <button type="button" onClick={() => setReturnNote(null)} className={plainButton}>
              취소
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="w-full text-xs font-semibold text-rose-700">
            {error}
          </p>
        )}
        {form.returnNote && form.status === "작성중" && <p className="w-full rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">돌려보낸 까닭: {form.returnNote}</p>}
      </div>

      {showPaste && (
        <Card title="인사팀 엑셀 양식 붙여넣기">
          <p className="mb-2 text-slate-600">엑셀의 [양식] 시트에서 Ctrl+A, Ctrl+C로 전체를 복사한 뒤 여기에 붙여넣으세요. 지금 화면의 직무내용은 양식의 내용으로 바뀝니다.</p>
          <textarea
            aria-label="엑셀 양식 붙여넣는 곳"
            rows={2}
            value=""
            placeholder="Ctrl+V"
            onChange={() => {
              // 붙여넣기만 받습니다.
            }}
            onPaste={(e) => {
              e.preventDefault();
              void pasteForm(e.clipboardData.getData("text"));
            }}
            className={cn(field, "border-2 border-dashed")}
          />
        </Card>
      )}

      {can.edit && (gaps.length > 0 || hints.length > 0) && (
        <Card title="확인할 점">
          <ul className="space-y-1">
            {gaps.map((g) => (
              <li key={g} className="font-semibold text-rose-700">
                {g}
              </li>
            ))}
            {hints.map((h) => (
              <li key={h} className="text-amber-800">
                {h}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Ⅰ. 기본사항">
        <div className="grid gap-3 md:grid-cols-4">
          {(
            [
              ["소속", form.deptName],
              ["직무명", form.jobName],
              ["작성자", form.userName],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <p className="mb-1 font-semibold text-slate-600">{k}</p>
              <p className="px-2 py-1 font-semibold text-slate-900">{v}</p>
            </div>
          ))}
          {text("직위", "positionName")}
          {text("직속상사", "supervisorName")}
          {text("부하직원", "subordinateNames")}
          {(
            [
              ["1차 확인자", form.reviewer1Name, form.reviewed1],
              ["2차 확인자", form.reviewer2Name, form.reviewed2],
            ] as const
          ).map(([k, name, at]) => (
            <div key={k}>
              <p className="mb-1 font-semibold text-slate-600">{k}</p>
              <p className={`px-2 py-1 ${name ? "text-slate-900" : "text-amber-800"}`}>
                {name || "정해지지 않음"}
                {at && <span className="block text-[11px] text-emerald-700">{name && at.startsWith(name) ? at.slice(-16) : at} 확인</span>}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <PurposeSections value={form} onChange={(p) => edit(p)} readOnly={locked || form.usesStandard} unitWorks={units} note={standardNote} />

      <Card
        title="Ⅳ. 직무내용"
        aside={
          <>
            <span>
              연간 {totalHours.toLocaleString("ko-KR")}시간 · 업무량 {stdHours > 0 ? Math.round((totalHours / stdHours) * 100) : 0}%
            </span>
            {can.edit && (
              <>
                {unusedTasks.length > 0 && (
                  <select
                    aria-label="기준 업무 추가"
                    value=""
                    onChange={(e) => {
                      const task = taskById.get(Number(e.target.value));
                      if (task) edit({ duties: [...form.duties, newDuty(task)] });
                    }}
                    className={cn(field, "w-44")}
                  >
                    <option value="">기준 업무 추가</option>
                    {unusedTasks.map((t) => (
                      <option key={t.taskId} value={t.taskId ?? ""}>
                        {t.unitWork}: {t.processDesc}
                      </option>
                    ))}
                  </select>
                )}
                <button type="button" onClick={() => edit({ duties: [...form.duties, newDuty()] })} className={plainButton}>
                  <Plus className="size-3.5" aria-hidden /> 업무 추가
                </button>
              </>
            )}
          </>
        }
      >
        {form.duties.length === 0 ? (
          <p className="text-slate-500">적은 업무가 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table data-sheet-managed="native" className="w-full min-w-[1040px] table-fixed border-collapse">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  {(
                    [
                      ["단위업무", "w-[132px]"],
                      ["세부업무 수행절차", ""],
                      ["전결권자", "w-[76px]"],
                      ["업무비중", "w-16 text-right"],
                      ["난이도", "w-[118px]"],
                      ["숙련도", "w-[118px]"],
                      ["발생빈도", "w-[118px]"],
                      ["1회 소요시간", "w-[126px]"],
                      ["연간", "w-[60px] text-right"],
                    ] as const
                  ).map(([h, w]) => (
                    <th key={h} scope="col" className={`${th} ${w}`}>
                      {h}
                    </th>
                  ))}
                  <th scope="col" className="w-8 border-b border-slate-200">
                    <span className="sr-only">빼기</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {duties.map((d, i) => {
                  const task = d.taskId === null ? undefined : taskById.get(d.taskId);
                  const fixed = locked || Boolean(task);
                  const n = i + 1;
                  return (
                    <tr key={i} className="border-b border-slate-100 align-top">
                      <td className="p-1">
                        <input
                          aria-label={`${n}번째 단위업무`}
                          list="hr-unit-works"
                          readOnly={fixed}
                          value={form.duties[i].unitWork}
                          onChange={(e) => setDuty(i, { unitWork: e.target.value })}
                          className={cn(field, "font-semibold", i > 0 && duties[i - 1].unitWork === d.unitWork ? "text-slate-400" : "")}
                        />
                      </td>
                      <td className="p-1">
                        <textarea
                          aria-label={`${n}번째 세부업무`}
                          rows={Math.max(1, Math.ceil(d.processDesc.length / 22))}
                          readOnly={fixed}
                          value={form.duties[i].processDesc}
                          onChange={(e) => setDuty(i, { processDesc: e.target.value.replace(/\n/g, " ") })}
                          className={cn(field, "resize-none [field-sizing:content]")}
                        />
                        {!task && form.tasks.length > 0 && <span className="px-2 text-[11px] font-semibold text-amber-800">기준서에 없는 업무</span>}
                      </td>
                      <td className="p-1">
                        <select aria-label={`${n}번째 전결권자`} disabled={locked} value={d.approverRank} onChange={(e) => setDuty(i, { approverRank: e.target.value })} className={cn(field, "px-1")}>
                          <option value="">고르기</option>
                          {[...new Set([...APPROVER_RANKS, d.approverRank].filter(Boolean))].map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2 text-right font-semibold">{d.weightPct.toFixed(1)}%</td>
                      <td className="p-1">
                        <ScoreSelect kind="difficulty" label={`${n}번째 난이도`} disabled={locked} value={d.difficulty} standard={task?.difficulty} onChange={(difficulty) => setDuty(i, { difficulty })} />
                      </td>
                      <td className="p-1">
                        <ScoreSelect kind="proficiency" label={`${n}번째 숙련도`} disabled={locked} value={d.proficiency} standard={task?.proficiency} onChange={(proficiency) => setDuty(i, { proficiency })} />
                      </td>
                      <td className="p-1">
                        <div className="flex gap-1">
                          <select aria-label={`${n}번째 발생 주기`} disabled={locked} value={d.freqPeriod} onChange={(e) => setDuty(i, { freqPeriod: e.target.value as FreqPeriod })} className={cn(field, "px-1")}>
                            {FREQ_PERIODS.map((p) => (
                              <option key={p} value={p}>
                                {FREQ_PERIOD_META[p].label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            aria-label={`${n}번째 발생 횟수`}
                            disabled={locked}
                            value={numberText(form.duties[i].freqCount)}
                            placeholder="회"
                            onChange={(e) => setDuty(i, { freqCount: Number(e.target.value) || 0 })}
                            className={cn(field, "w-11 shrink-0 px-1 text-right")}
                          />
                        </div>
                      </td>
                      <td className="p-1">
                        <div className="flex gap-1">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            aria-label={`${n}번째 소요시간`}
                            disabled={locked}
                            value={numberText(form.duties[i].durationValue)}
                            onChange={(e) => setDuty(i, { durationValue: Number(e.target.value) || 0 })}
                            className={cn(field, "w-11 shrink-0 px-1 text-right")}
                          />
                          <select aria-label={`${n}번째 소요시간 단위`} disabled={locked} value={d.durationUnit} onChange={(e) => setDuty(i, { durationUnit: e.target.value as DurationUnit })} className={cn(field, "px-1")}>
                            {DURATION_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {DURATION_LABEL[u]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right">{d.annualHours.toLocaleString("ko-KR")}H</td>
                      <td className="p-1">
                        {can.edit && (
                          <button
                            type="button"
                            aria-label={`${n}번째 업무 빼기`}
                            onClick={() => edit({ duties: form.duties.filter((_, x) => x !== i) })}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <SpecSection
        value={form.spec}
        onChange={(spec) => edit({ spec })}
        readOnly={locked || form.usesStandard}
        careers={form.careers}
        onCareers={(careers) => edit({ careers })}
        careersReadOnly={locked}
        note={standardNote}
      />
      {showGuide && <GuideDialog onClose={() => setShowGuide(false)} />}
    </div>
  );
}
