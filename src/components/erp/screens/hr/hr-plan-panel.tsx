"use client";

import { useEffect, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { getHrPlan, saveHrPlan, type HrPlanDto } from "@/app/actions/hr/hr-eval-actions";
import { findConfigErrors, type EvalConfig } from "@/lib/hr-eval";
import { round1 } from "@/lib/job-survey";
import { showConfirm } from "@/components/ui/confirm-modal";
import { cn } from "@/lib/utils";
import { Card, field, Labeled, plainButton, primaryButton } from "./hr-shared";

/** 평가 기준. 인사 담당만 고칩니다. 확정해야 그해 평가를 시작할 수 있습니다. */
export function HrPlanPanel({
  year,
  onDirty,
  onChanged,
  notify,
}: {
  year: number;
  onDirty: (dirty: boolean) => void;
  onChanged: () => void;
  notify: (message: string) => void;
}) {
  const [plan, setPlan] = useState<HrPlanDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    getHrPlan({ year })
      .then((res) => {
        if (cancelled) return;
        if (res.success) setPlan(res.plan);
        else setError(res.error);
      })
      .catch(() => !cancelled && setError("평가 기준을 불러오지 못했습니다. 네트워크를 확인해 주세요."));
    return () => {
      cancelled = true;
    };
  }, [year]);

  if (!plan) return <p className={`p-6 text-xs ${error ? "font-semibold text-rose-700" : "text-slate-500"}`}>{error ?? "불러오는 중입니다."}</p>;

  const c = plan.config;
  const locked = plan.status === "확정";
  const edit = (patch: Partial<HrPlanDto>) => {
    setPlan({ ...plan, ...patch });
    onDirty(true);
  };
  const setConfig = (patch: Partial<EvalConfig>) => edit({ config: { ...c, ...patch } });
  const errors = findConfigErrors(c);
  const total = round1(c.dutyWeight + c.specWeight + c.commonItems.reduce((s, x) => s + x.weight, 0));

  const save = (next: HrPlanDto, message: string) => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await saveHrPlan(next);
        if (!res.success) return setError(res.error);
        setPlan(res.plan);
        onDirty(false);
        notify(message);
        onChanged();
      } catch {
        setError("서버에 연결하지 못했습니다. 고친 내용은 화면에 남아 있습니다.");
      }
    });
  };
  const unlock = async () => {
    const ok = await showConfirm({
      title: "평가 기준 다시 열기",
      message: "이미 시작한 평가는 시작할 때의 기준을 그대로 씁니다. 고친 기준은 새로 시작하는 평가에만 적용됩니다.",
      confirmText: "다시 열기",
    });
    if (ok) save({ ...plan, status: "초안" }, "평가 기준을 고칠 수 있게 열었습니다.");
  };
  const number = (label: string, value: number, onChange: (n: number) => void, unit: string) => (
    <Labeled label={label}>
      {(id) => (
        <span className="flex items-center gap-1.5">
          <input id={id} type="number" min={0} step="any" disabled={locked} value={String(value)} onChange={(e) => onChange(Number(e.target.value) || 0)} className={cn(field, "w-24 text-right")} />
          {unit}
        </span>
      )}
    </Labeled>
  );

  return (
    <div className="max-w-4xl space-y-3 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <div className="text-xs">
          <p className="text-sm font-bold text-slate-900">
            {year}년 평가 기준
            <span className={`ml-2 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${locked ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-300 text-slate-600"}`}>
              {plan.status}
            </span>
          </p>
          <p className="mt-1 text-slate-600">
            {locked ? "확정한 기준입니다. 이 기준으로 평가를 시작할 수 있습니다." : plan.revNo === 0 ? "아래 값은 처음 제안하는 초안입니다. 회사 기준에 맞게 고친 뒤 확정해 주세요." : "초안입니다. 확정해야 평가를 시작할 수 있습니다."}
          </p>
        </div>
        <div className="flex gap-2">
          {locked ? (
            <button type="button" disabled={isPending} onClick={unlock} className={plainButton}>
              다시 열기
            </button>
          ) : (
            <>
              <button type="button" disabled={isPending} onClick={() => save(plan, "초안을 저장했습니다.")} className={plainButton}>
                초안 저장
              </button>
              <button type="button" disabled={isPending || errors.length > 0} onClick={() => save({ ...plan, status: "확정" }, `${year}년 평가 기준을 확정했습니다.`)} className={primaryButton}>
                확정
              </button>
            </>
          )}
        </div>
        {(error || (!locked && errors.length > 0)) && (
          <p role="alert" className="w-full text-xs font-semibold text-rose-700">
            {error ?? errors.join(" ")}
          </p>
        )}
      </div>

      <Card title="배점" aside={<span className={total === 100 ? "" : "font-semibold text-rose-700"}>합계 {total}점</span>}>
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              {number("직무수행 (Ⅳ. 직무내용)", c.dutyWeight, (dutyWeight) => setConfig({ dutyWeight }), "점")}
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">완료된 조사표의 단위업무가 평가 항목이 되고, 업무비중만큼 배점을 나눕니다. HR 업무숙련도 5단계로 평가합니다.</p>
              <label className="mt-2 inline-flex items-center gap-1.5">
                <input type="checkbox" disabled={locked} checked={c.useDifficulty} onChange={(e) => setConfig({ useDifficulty: e.target.checked })} className="rounded border-slate-300" />
                난이도가 높은 업무에 배점을 더 주기
              </label>
            </div>
            <div>
              {number("직무역량 (Ⅴ. 직무수행요건)", c.specWeight, (specWeight) => setConfig({ specWeight }), "점")}
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">필요지식, 필요교육훈련, 필요 Skill을 얼마나 갖췄는지 평가합니다. 세 항목이 배점을 똑같이 나눕니다.</p>
            </div>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <p className="font-semibold text-slate-600">회사 공통 항목</p>
              {!locked && (
                <button type="button" onClick={() => setConfig({ commonItems: [...c.commonItems, { name: "", note: "", weight: 0 }] })} className={plainButton}>
                  <Plus className="size-3.5" aria-hidden /> 항목 추가
                </button>
              )}
            </div>
            {c.commonItems.length === 0 ? (
              <p className="text-slate-500">없습니다. 근무태도나 협업처럼 직무와 상관없이 모두에게 적용할 항목이 있으면 추가하세요.</p>
            ) : (
              <ul className="space-y-1.5">
                {c.commonItems.map((x, i) => {
                  const set = (patch: Partial<typeof x>) => setConfig({ commonItems: c.commonItems.map((y, n) => (n === i ? { ...y, ...patch } : y)) });
                  return (
                    <li key={i} className="grid grid-cols-[minmax(0,1fr)_72px_28px] items-center gap-2 md:grid-cols-[160px_minmax(0,1fr)_72px_28px]">
                      <input aria-label={`${i + 1}번째 공통 항목`} disabled={locked} value={x.name} placeholder="항목" onChange={(e) => set({ name: e.target.value })} className={field} />
                      <input aria-label={`${i + 1}번째 공통 항목 설명`} disabled={locked} value={x.note} placeholder="무엇을 보는지" onChange={(e) => set({ note: e.target.value })} className={cn(field, "order-last col-span-3 md:order-none md:col-span-1")} />
                      <input aria-label={`${i + 1}번째 공통 항목 배점`} type="number" min={0} disabled={locked} value={String(x.weight)} onChange={(e) => set({ weight: Number(e.target.value) || 0 })} className={cn(field, "text-right")} />
                      {!locked && (
                        <button type="button" aria-label={`${i + 1}번째 공통 항목 빼기`} onClick={() => setConfig({ commonItems: c.commonItems.filter((_, n) => n !== i) })} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer">
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        <Card title="평가자와 결과">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-4">
              {number("1차 평가자 반영", c.rater1Weight, (rater1Weight) => setConfig({ rater1Weight }), "%")}
              {number("2차 평가자 반영", c.rater2Weight, (rater2Weight) => setConfig({ rater2Weight }), "%")}
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">직무조사표의 1차·2차 확인자가 평가자입니다. 한 명만 정해져 있으면 그 사람 점수를 그대로 씁니다.</p>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" disabled={locked} checked={plan.openResult} onChange={(e) => edit({ openResult: e.target.checked })} className="rounded border-slate-300" />
              확정한 점수와 등급을 본인에게 공개
            </label>
            {number("1인 연간 소정근로시간", plan.stdHours, (stdHours) => edit({ stdHours }), "시간")}
            <p className="text-[11px] leading-relaxed text-slate-500">필요 인원과 업무량을 계산할 때 씁니다. 양식 기준(1일 8시간, 주 5일, 52주)이면 2,080시간입니다.</p>
          </div>
        </Card>
        <Card title="등급">
          <ul className="space-y-1.5">
            {c.grades.map((g, i) => {
              const set = (patch: Partial<typeof g>) => setConfig({ grades: c.grades.map((y, n) => (n === i ? { ...y, ...patch } : y)) });
              return (
                <li key={i} className="flex items-center gap-2">
                  <input aria-label={`${i + 1}번째 등급`} disabled={locked} value={g.grade} onChange={(e) => set({ grade: e.target.value })} className={cn(field, "w-20 font-bold")} />
                  <input aria-label={`${g.grade} 하한 점수`} type="number" min={0} max={100} disabled={locked} value={String(g.min)} onChange={(e) => set({ min: Number(e.target.value) || 0 })} className={cn(field, "w-20 text-right")} />
                  점 이상
                  {!locked && c.grades.length > 2 && (
                    <button type="button" aria-label={`${g.grade} 등급 빼기`} onClick={() => setConfig({ grades: c.grades.filter((_, n) => n !== i) })} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer">
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {!locked && (
            <button type="button" onClick={() => setConfig({ grades: [...c.grades, { grade: "", min: 0 }] })} className={`${plainButton} mt-2`}>
              <Plus className="size-3.5" aria-hidden /> 등급 추가
            </button>
          )}
        </Card>
      </div>
    </div>
  );
}
