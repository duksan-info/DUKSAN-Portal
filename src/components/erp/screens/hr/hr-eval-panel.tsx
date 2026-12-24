"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { ArrowLeft } from "lucide-react";
import {
  closeHrEvaluation,
  getHrEvaluation,
  getHrEvaluations,
  getHrEvidence,
  saveHrScores,
  startHrEvaluations,
  type HrEvalCandidate,
  type HrEvalDetail,
  type HrEvalRow,
  type HrEvidenceRow,
} from "@/app/actions/hr/hr-eval-actions";
import {
  combineScores,
  EVAL_SECTION_LABEL,
  EVAL_STATUS_LABEL,
  gradeOf,
  LEVEL_LABELS,
  scoreOf,
  type EvalItem,
  type EvalScores,
} from "@/lib/hr-eval";
import type { HrResult } from "@/lib/hr-context";
import { PROFICIENCY_RUBRIC, round1, type Score1To5 } from "@/lib/job-survey";
import { showConfirm } from "@/components/ui/confirm-modal";
import { cn } from "@/lib/utils";
import { Card, dangerButton, field, plainButton, primaryButton, showNumber, th } from "./hr-shared";

type ListData = { rows: HrEvalRow[]; candidates: HrEvalCandidate[]; planStatus: "초안" | "확정"; isHr: boolean };

const average = (list: Array<number | null>) => {
  const nums = list.filter((n) => n !== null);
  return nums.length > 0 ? round1(nums.reduce((s, n) => s + n, 0) / nums.length) : null;
};
const levelLabel = (item: EvalItem, level: number) =>
  item.section === "DUTY" ? (PROFICIENCY_RUBRIC.find((r) => r.level === level)?.shortLabel ?? String(level)) : `${level} ${LEVEL_LABELS[level - 1]}`;

/** 인사평가. 완료된 직무조사표가 평가 항목이 되고, 1차·2차 확인자가 평가하고, 인사 담당이 확정합니다. */
export function HrEvalPanel({ year, onDirty, notify, confirmLeave }: { year: number; onDirty: (dirty: boolean) => void; notify: (message: string) => void; confirmLeave: () => Promise<boolean> }) {
  const [data, setData] = useState<ListData | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getHrEvaluations({ year })
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setData(res);
          setError(null);
        } else setError(res.error);
      })
      .catch(() => !cancelled && setError("평가 목록을 불러오지 못했습니다. 네트워크를 확인해 주세요."));
    return () => {
      cancelled = true;
    };
  }, [year, version]);

  if (error) return <p role="alert" className="p-6 text-xs font-semibold text-rose-700">{error}</p>;
  if (!data) return <p className="p-6 text-xs text-slate-500">불러오는 중입니다.</p>;
  if (openId !== null) {
    return (
      <EvalSheet
        key={openId}
        evalId={openId}
        year={year}
        isHr={data.isHr}
        onDirty={onDirty}
        notify={notify}
        onChanged={() => setVersion((v) => v + 1)}
        onBack={async () => {
          if (await confirmLeave()) setOpenId(null);
        }}
      />
    );
  }
  return <EvalList data={data} year={year} onOpen={setOpenId} onChanged={() => setVersion((v) => v + 1)} notify={notify} />;
}

function EvalList({ data, year, onOpen, onChanged, notify }: { data: ListData; year: number; onOpen: (id: number) => void; onChanged: () => void; notify: (message: string) => void }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const ready = data.candidates.filter((c) => !c.problem);
  const targets = ready.filter((c) => selected.has(c.userId));

  // 직무 → 부서 → 사람 순서로 묶습니다. 두 직무를 맡은 사람은 "전산기획, 전산운용"처럼 한 묶음이 됩니다.
  const groups = useMemo(() => {
    const map = new Map<string, HrEvalRow[]>();
    for (const r of data.rows) {
      const k = r.jobNames.join(", ") || "직무 없음";
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b, "ko"));
  }, [data.rows]);
  const grades = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of data.rows) if (r.finalGrade) map.set(r.finalGrade, (map.get(r.finalGrade) ?? 0) + 1);
    return [...map.entries()];
  }, [data.rows]);

  const start = () => {
    setError(null);
    startTransition(async () => {
      const res = await startHrEvaluations({ year, userIds: targets.map((t) => t.userId) }).catch(() => null);
      if (!res?.success) return setError(res?.error ?? "서버에 연결하지 못했습니다.");
      setSelected(new Set());
      notify(`${res.started}명의 평가를 시작했습니다.`);
      onChanged();
    });
  };

  return (
    <div className="space-y-3 p-3">
      <Card
        title={`${year}년 평가 ${data.rows.length}명`}
        aside={
          data.isHr &&
          data.rows.length > 0 && (
            <span>
              확정 {data.rows.filter((r) => r.status === "확정").length}/{data.rows.length}
              {grades.length > 0 && ` · ${grades.map(([g, n]) => `${g} ${n}명`).join(", ")}`}
            </span>
          )
        }
      >
        {data.rows.length === 0 ? (
          <p className="text-slate-500">
            {data.isHr ? "아직 시작한 평가가 없습니다. 조사표가 완료된 사람을 아래에서 골라 시작하세요." : "평가할 사람이 없습니다. 인사 담당이 평가를 시작하면 여기에 보입니다."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table data-sheet-managed="native" className="w-full min-w-[680px] border-collapse">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  {["직무 / 부서", "이름", "진행", "1차", "2차", "최종", "등급"].map((h, i) => (
                    <th key={h} scope="col" className={`${th} ${i >= 3 ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              {groups.map(([job, rows]) => (
                <tbody key={job}>
                  <tr className="border-b border-slate-200 bg-slate-50/70 font-bold text-slate-900">
                    <th scope="row" colSpan={2} className="px-2 py-1.5 text-left">
                      {job} <span className="text-[11px] font-normal text-slate-500">{rows.length}명</span>
                    </th>
                    <td className="px-2 py-1.5 text-[11px] font-normal text-slate-500">{rows.length > 1 && average(rows.map((r) => r.score1 ?? r.score2)) !== null ? "평균" : ""}</td>
                    {[average(rows.map((r) => r.score1)), average(rows.map((r) => r.score2)), average(rows.map((r) => r.finalScore))].map((v, i) => (
                      <td key={i} className="px-2 py-1.5 text-right">
                        {rows.length > 1 && v !== null ? showNumber(v) : ""}
                      </td>
                    ))}
                    <td />
                  </tr>
                  {rows.map((r, i) => (
                    <tr key={r.evalId} className="border-b border-slate-100">
                      <td className="py-1.5 pl-7 pr-2 text-slate-700">{i > 0 && rows[i - 1].deptName === r.deptName ? "" : r.deptName}</td>
                      <td className="px-2 py-1.5">
                        <button type="button" onClick={() => onOpen(r.evalId)} className="text-indigo-700 hover:underline cursor-pointer">
                          <span className="font-semibold">{r.userName}</span>
                        </button>
                        <span className="ml-1 text-slate-500">{r.positionName}</span>
                        {r.isMe && <span className="ml-1 text-[11px] text-slate-500">본인</span>}
                      </td>
                      <td className="px-2 py-1.5">
                        {r.myStage ? <span className="font-semibold text-indigo-700">내가 평가할 차례</span> : EVAL_STATUS_LABEL[r.status]}
                      </td>
                      <td className="px-2 py-1.5 text-right">{showNumber(r.score1)}</td>
                      <td className="px-2 py-1.5 text-right">{showNumber(r.score2)}</td>
                      <td className="px-2 py-1.5 text-right font-semibold">{showNumber(r.finalScore)}</td>
                      <td className="px-2 py-1.5 text-right font-bold">{r.finalGrade || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </Card>

      {data.isHr && data.candidates.length > 0 && (
        <Card
          title={`평가 시작 전 ${data.candidates.length}명`}
          aside={
            <>
              {ready.length > 0 && (
                <button type="button" onClick={() => setSelected(targets.length === ready.length ? new Set() : new Set(ready.map((c) => c.userId)))} className={plainButton}>
                  {targets.length === ready.length ? "선택 해제" : `시작할 수 있는 ${ready.length}명 선택`}
                </button>
              )}
              <button type="button" disabled={isPending || targets.length === 0 || data.planStatus !== "확정"} onClick={start} className={primaryButton}>
                {targets.length > 0 ? `${targets.length}명 ` : ""}평가 시작
              </button>
            </>
          }
        >
          {data.planStatus !== "확정" && <p className="mb-2 font-semibold text-amber-800">평가 기준이 초안입니다. [평가 기준] 탭에서 확정하면 시작할 수 있습니다.</p>}
          {error && (
            <p role="alert" className="mb-2 font-semibold text-rose-700">
              {error}
            </p>
          )}
          <ul className="grid gap-x-6 gap-y-1 md:grid-cols-2">
            {data.candidates.map((c) => (
              <li key={c.userId}>
                <label className={`flex items-start gap-2 py-1 ${c.problem ? "text-slate-500" : "cursor-pointer"}`}>
                  <input
                    type="checkbox"
                    disabled={Boolean(c.problem)}
                    checked={selected.has(c.userId) && !c.problem}
                    onChange={() =>
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (!next.delete(c.userId)) next.add(c.userId);
                        return next;
                      })
                    }
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    <span className="font-semibold">{c.userName}</span> {c.jobNames.join(", ")} · {c.deptName}
                    {c.problem && <span className="block text-[11px] text-amber-800">{c.problem}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function EvalSheet({
  evalId,
  year,
  isHr,
  onDirty,
  notify,
  onChanged,
  onBack,
}: {
  evalId: number;
  year: number;
  isHr: boolean;
  onDirty: (dirty: boolean) => void;
  notify: (message: string) => void;
  onChanged: () => void;
  onBack: () => void;
}) {
  const [detail, setDetail] = useState<HrEvalDetail | null>(null);
  const [scores, setScores] = useState<EvalScores>({});
  const [comment, setComment] = useState("");
  const [grade, setGrade] = useState("");
  const [hrNote, setHrNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const accept = (d: HrEvalDetail) => {
    setDetail(d);
    setScores((d.myStage === 2 ? d.scores2 : d.scores1) ?? {});
    setComment((d.myStage === 2 ? d.comment2 : d.comment1) ?? "");
    setGrade(d.finalGrade);
    setHrNote(d.hrNote ?? "");
    setError(null);
    onDirty(false);
  };
  useEffect(() => {
    let cancelled = false;
    getHrEvaluation({ evalId })
      .then((res) => {
        if (cancelled) return;
        if (!res.success) return setError(res.error);
        setDetail(res.detail);
        setScores((res.detail.myStage === 2 ? res.detail.scores2 : res.detail.scores1) ?? {});
        setComment((res.detail.myStage === 2 ? res.detail.comment2 : res.detail.comment1) ?? "");
        setGrade(res.detail.finalGrade);
        setHrNote(res.detail.hrNote ?? "");
      })
      .catch(() => !cancelled && setError("평가표를 불러오지 못했습니다. 네트워크를 확인해 주세요."));
    return () => {
      cancelled = true;
    };
  }, [evalId]);

  const back = (
    <button type="button" onClick={onBack} className={plainButton}>
      <ArrowLeft className="size-3.5" aria-hidden /> 목록
    </button>
  );
  if (!detail) {
    return (
      <div className="space-y-3 p-3 text-xs">
        {back}
        <p className={error ? "font-semibold text-rose-700" : "text-slate-500"}>{error ?? "불러오는 중입니다."}</p>
      </div>
    );
  }

  const stage = detail.myStage;
  const run = (action: () => Promise<HrResult<{ detail: HrEvalDetail }>>, message: string) => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await action();
        if (!res.success) return setError(res.error);
        accept(res.detail);
        notify(message);
        onChanged();
      } catch {
        setError("서버에 연결하지 못했습니다. 적은 내용은 화면에 남아 있습니다.");
      }
    });
  };
  const submit = async () => {
    const ok = await showConfirm({ title: `${stage}차 평가 제출`, message: "제출한 뒤에는 고칠 수 없습니다. 제출할까요?", confirmText: "제출" });
    if (ok) run(() => saveHrScores({ evalId, revNo: detail.revNo, scores, comment, submit: true }), "평가를 제출했습니다.");
  };
  const mine = stage ? scoreOf(detail.items, scores) : null;
  const left = stage ? detail.items.filter((i) => scores[i.id] === undefined).length : 0;
  const canClose = isHr && !detail.isMe && detail.hrNote !== null;
  const calculated = combineScores(detail.score1, detail.score2, detail.config);
  const calculatedGrade = gradeOf(calculated, detail.config);
  const pickedGrade = grade || calculatedGrade;
  const show1 = detail.scores1 !== null && stage !== 1 && Object.keys(detail.scores1).length > 0;
  const show2 = detail.scores2 !== null && stage !== 2 && Object.keys(detail.scores2).length > 0;

  return (
    <div className="space-y-3 p-3">
      <div className="top-0 z-10 flex md:sticky flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          {back}
          <p className="text-sm font-bold text-slate-900">
            {detail.userName}
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              {detail.jobNames.join(", ")} · {detail.deptName} · {year}년
            </span>
          </p>
          <span className="rounded border border-slate-300 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{EVAL_STATUS_LABEL[detail.status]}</span>
        </div>
        {stage && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-600">{left > 0 ? `${left}개 항목이 남았습니다` : <b className="text-slate-900">{showNumber(mine, "점")}</b>}</span>
            <button type="button" disabled={isPending} onClick={() => run(() => saveHrScores({ evalId, revNo: detail.revNo, scores, comment, submit: false }), "저장했습니다.")} className={plainButton}>
              저장
            </button>
            <button type="button" disabled={isPending || left > 0} onClick={submit} className={primaryButton}>
              제출
            </button>
          </div>
        )}
        {detail.finalScore !== null && (
          <p className="text-sm font-bold text-slate-900">
            {detail.finalScore}점 {detail.finalGrade}
          </p>
        )}
        {error && (
          <p role="alert" className="w-full text-xs font-semibold text-rose-700">
            {error}
          </p>
        )}
      </div>

      {canClose && detail.status !== "1차평가" && (
        <Card title="인사 담당 처리">
          <div className="space-y-3">
            <p>
              1차 {showNumber(detail.score1, "점")} × {detail.config.rater1Weight}% · 2차 {showNumber(detail.score2, "점")} × {detail.config.rater2Weight}% →{" "}
              <b>
                {showNumber(calculated, "점")} {calculatedGrade}
              </b>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {detail.status === "HR확인" && (
                <select aria-label="최종 등급" value={pickedGrade} onChange={(e) => setGrade(e.target.value)} className={cn(field, "w-20 font-bold")}>
                  {detail.config.grades.map((g) => (
                    <option key={g.grade} value={g.grade}>
                      {g.grade}
                    </option>
                  ))}
                </select>
              )}
              <input
                aria-label="인사 담당 메모"
                value={hrNote}
                placeholder={pickedGrade !== calculatedGrade ? "계산한 등급과 다르게 정하는 까닭" : "메모"}
                onChange={(e) => setHrNote(e.target.value)}
                className={cn(field, "min-w-48 flex-1")}
              />
              {detail.status === "HR확인" && (
                <button
                  type="button"
                  disabled={isPending || (pickedGrade !== calculatedGrade && !hrNote.trim())}
                  onClick={() => run(() => closeHrEvaluation({ evalId, revNo: detail.revNo, action: "finalize", grade: pickedGrade, note: hrNote }), "평가를 확정했습니다.")}
                  className={primaryButton}
                >
                  확정
                </button>
              )}
              <button
                type="button"
                disabled={isPending}
                onClick={async () => {
                  const ok = await showConfirm({ title: "평가자에게 되돌리기", message: "1차 평가부터 다시 진행합니다. 이미 준 점수는 남아 있습니다.", confirmText: "되돌리기", variant: "warning" });
                  if (ok) run(() => closeHrEvaluation({ evalId, revNo: detail.revNo, action: "reopen", note: hrNote }), "평가자에게 되돌렸습니다.");
                }}
                className={dangerButton}
              >
                평가자에게 되돌리기
              </button>
            </div>
          </div>
        </Card>
      )}

      <Card title="평가 항목" aside={<span>배점은 조사표의 업무비중에서 나왔습니다</span>}>
        <div className="overflow-x-auto">
          <table data-sheet-managed="native" className="w-full min-w-[760px] border-collapse">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th scope="col" className={`${th} w-20`}>
                  구분
                </th>
                <th scope="col" className={th}>
                  항목
                </th>
                {["배점", "난이도", "본인 숙련도"].map((h) => (
                  <th key={h} scope="col" className={`${th} w-20 text-right`}>
                    {h}
                  </th>
                ))}
                {show1 && (
                  <th scope="col" className={`${th} w-28`}>
                    1차
                  </th>
                )}
                {show2 && (
                  <th scope="col" className={`${th} w-28`}>
                    2차
                  </th>
                )}
                {stage && (
                  <th scope="col" className={`${th} w-36`}>
                    내 점수
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {detail.items.map((it, i) => (
                <tr key={it.id} className="border-b border-slate-100 align-top">
                  <td className="px-2 py-2 text-slate-500">{i > 0 && detail.items[i - 1].section === it.section ? "" : EVAL_SECTION_LABEL[it.section]}</td>
                  <th scope="row" className="px-2 py-2 text-left">
                    <span className="font-semibold text-slate-900">{it.name}</span>
                    <ItemDetail text={it.detail} />
                  </th>
                  <td className="px-2 py-2 text-right font-semibold">{it.weight}</td>
                  <td className="px-2 py-2 text-right">{showNumber(it.difficulty)}</td>
                  <td className="px-2 py-2 text-right">{showNumber(it.selfScore)}</td>
                  {show1 && <td className="px-2 py-2">{detail.scores1?.[it.id] ? levelLabel(it, detail.scores1[it.id]) : "-"}</td>}
                  {show2 && <td className="px-2 py-2">{detail.scores2?.[it.id] ? levelLabel(it, detail.scores2[it.id]) : "-"}</td>}
                  {stage && (
                    <td className="p-1">
                      <select
                        aria-label={`${it.name} 점수`}
                        title={it.section === "DUTY" ? PROFICIENCY_RUBRIC.find((r) => r.level === scores[it.id])?.description : undefined}
                        value={scores[it.id] ?? ""}
                        onChange={(e) => {
                          setScores({ ...scores, [it.id]: Number(e.target.value) as Score1To5 });
                          onDirty(true);
                        }}
                        className={cn(field, scores[it.id] === undefined ? "text-slate-400" : "font-semibold")}
                      >
                        <option value="" disabled>
                          고르기
                        </option>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            {levelLabel(it, n)}
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {(stage || detail.comment1 || detail.comment2) && (
        <Card title="평가 의견">
          <div className="space-y-3">
            {stage !== 1 && detail.comment1 && (
              <p className="whitespace-pre-line leading-relaxed">
                <b className="block text-slate-600">1차 {detail.reviewer1Name}</b>
                {detail.comment1}
              </p>
            )}
            {stage !== 2 && detail.comment2 && (
              <p className="whitespace-pre-line leading-relaxed">
                <b className="block text-slate-600">2차 {detail.reviewer2Name}</b>
                {detail.comment2}
              </p>
            )}
            {stage && (
              <textarea
                aria-label="평가 의견"
                rows={4}
                value={comment}
                placeholder="잘한 점과 더 키워야 할 점"
                onChange={(e) => {
                  setComment(e.target.value);
                  onDirty(true);
                }}
                className={cn(field, "leading-relaxed")}
              />
            )}
          </div>
        </Card>
      )}

      <Evidence evalId={evalId} year={year} />
    </div>
  );
}

/** 항목 설명. 길면 세 줄만 보이고 눌러서 펼칩니다. */
function ItemDetail({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  const long = text.split("\n").length > 3 || text.length > 160;
  return (
    <span className="mt-0.5 block font-normal text-slate-500">
      <span className={cn("block whitespace-pre-line leading-relaxed", long && !open && "line-clamp-3")}>{text}</span>
      {long && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="mt-0.5 text-[11px] text-indigo-700 hover:underline cursor-pointer">
          {open ? "접기" : "모두 보기"}
        </button>
      )}
    </span>
  );
}

/** 업무일지 기록. 점수에는 들어가지 않고 평가자가 참고만 합니다. */
function Evidence({ evalId, year }: { evalId: number; year: number }) {
  const [range, setRange] = useState({ from: `${year}-01-01`, to: `${year}-12-31` });
  const [rows, setRows] = useState<HrEvidenceRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const load = () => {
    setError(null);
    startTransition(async () => {
      const res = await getHrEvidence({ evalId, ...range }).catch(() => null);
      if (res?.success) setRows(res.rows);
      else setError(res?.error ?? "서버에 연결하지 못했습니다.");
    });
  };
  return (
    <Card
      title="업무일지 기록 (참고)"
      aside={
        <>
          <input type="date" aria-label="시작일" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className={cn(field, "w-32")} />
          ~
          <input type="date" aria-label="종료일" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className={cn(field, "w-32")} />
          <button type="button" disabled={isPending} onClick={load} className={plainButton}>
            {isPending ? "불러오는 중" : "불러오기"}
          </button>
        </>
      }
    >
      {error && (
        <p role="alert" className="font-semibold text-rose-700">
          {error}
        </p>
      )}
      {rows === null ? (
        <p className="text-slate-500">업무일지에 남긴 기록을 분야별로 봅니다. 점수에는 들어가지 않습니다.</p>
      ) : rows.length === 0 ? (
        <p className="text-slate-500">이 기간에 남긴 업무일지가 없습니다.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.group}>
              <b>{r.group}</b> {r.logCount}건 · {showNumber(r.hours, "시간")}
              {r.untimed > 0 && <span className="text-slate-500"> (시간을 적지 않은 기록 {r.untimed}건)</span>}
              <span className="block text-slate-500">{r.titles.join(", ")}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
