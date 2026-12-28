"use client";

import { useId, type ReactNode } from "react";
import { X } from "lucide-react";
import {
  DIFFICULTY_RUBRIC,
  FREQ_PERIOD_META,
  FREQ_PERIODS,
  HR_SURVEY_PRINCIPLES,
  PROFICIENCY_RUBRIC,
  SURVEY_STATUS_LABEL,
  type Score1To5,
  type SurveyStatus,
} from "@/lib/job-survey";
import { cn } from "@/lib/utils";

export const field =
  "w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 disabled:border-transparent disabled:bg-transparent disabled:text-slate-800 disabled:opacity-100 disabled:appearance-none [&:read-only:not(select)]:border-transparent [&:read-only:not(select)]:bg-transparent [&:read-only:not(select)]:resize-none";
export const primaryButton =
  "inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer";
export const plainButton =
  "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer";
export const dangerButton =
  "inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer";
export const th = "border-b border-slate-200 px-2 py-1.5 text-left font-semibold whitespace-nowrap";

/** 숫자 칸. 비어 있거나 0이면 빈칸으로 보입니다. */
export const numberText = (n: number | null | undefined) => (n ? String(n) : "");
export const showNumber = (n: number | null | undefined, unit = "") => (n === null || n === undefined ? "-" : `${n.toLocaleString("ko-KR")}${unit}`);

export function Card({
  title,
  aside,
  right,
  children,
}: {
  title: ReactNode;
  aside?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
}) {
  const slot = aside ?? right;
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
        <h3 className="text-[13px] font-bold text-slate-900">{title}</h3>
        {slot && <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">{slot}</div>}
      </div>
      <div className="p-3 text-xs text-slate-800">{children}</div>
    </section>
  );
}

export function Labeled({ label, children, className }: { label: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-slate-600">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

const STATUS_STYLE: Record<SurveyStatus, string> = {
  작성중: "border-slate-300 bg-white text-slate-600",
  "1차확인": "border-amber-200 bg-amber-50 text-amber-800",
  "2차확인": "border-blue-200 bg-blue-50 text-blue-700",
  완료: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

export function SurveyBadge({ status }: { status: SurveyStatus | null }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold",
        status ? STATUS_STYLE[status] : "border-dashed border-slate-300 text-slate-500"
      )}
    >
      {status ? SURVEY_STATUS_LABEL[status] : "작성 전"}
    </span>
  );
}

export function ScoreSelect({
  kind,
  value,
  onChange,
  disabled,
  standard,
  label,
}: {
  kind: "difficulty" | "proficiency";
  value: Score1To5 | null;
  onChange: (v: Score1To5) => void;
  disabled?: boolean;
  /** 기준서의 값. 다르면 함께 보여 줍니다. */
  standard?: number;
  label: string;
}) {
  const rubric = kind === "difficulty" ? DIFFICULTY_RUBRIC : PROFICIENCY_RUBRIC;
  return (
    <>
      <select
        aria-label={label}
        title={rubric.find((r) => r.level === value)?.description}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) as Score1To5)}
        className={cn(field, "px-1", value === null && "text-slate-400")}
      >
        <option value="" disabled>
          고르기
        </option>
        {rubric.map((r) => (
          <option key={r.level} value={r.level}>
            {r.shortLabel}
          </option>
        ))}
      </select>
      {standard !== undefined && value !== null && standard !== value && (
        <span className="mt-0.5 block text-[11px] font-semibold text-amber-800">기준 {standard}</span>
      )}
    </>
  );
}

/** 인사팀 작성지침과 5단계 기준 */
export function GuideDialog({ onClose }: { onClose: () => void }) {
  const rubric = (title: string, list: typeof DIFFICULTY_RUBRIC) => (
    <section>
      <h3 className="mb-1.5 text-[13px] font-bold text-slate-900">{title}</h3>
      <dl className="space-y-1.5">
        {list.map((r) => (
          <div key={r.level}>
            <dt className="font-semibold text-slate-800">{r.title}</dt>
            <dd className="leading-relaxed text-slate-600">{r.description}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
  return (
    <div role="dialog" aria-modal="true" aria-label="작성지침" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-bold text-slate-900">직무조사표 작성지침</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="rounded p-1 text-slate-500 hover:bg-slate-100 cursor-pointer">
            <X className="size-4" />
          </button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs text-slate-700">
          <section>
            <h3 className="mb-1.5 text-[13px] font-bold text-slate-900">유의사항</h3>
            <ol className="list-decimal space-y-1 pl-5 leading-relaxed">
              {HR_SURVEY_PRINCIPLES.map((p) => (
                <li key={p.no}>{p.text}</li>
              ))}
            </ol>
          </section>
          <div className="grid gap-5 md:grid-cols-2">
            {rubric("업무난이도", DIFFICULTY_RUBRIC)}
            {rubric("업무숙련도", PROFICIENCY_RUBRIC)}
          </div>
          <section>
            <h3 className="mb-1.5 text-[13px] font-bold text-slate-900">업무비중 계산</h3>
            <p className="leading-relaxed">
              발생빈도와 소요시간으로 연간 시간을 구하고, 전체에서 차지하는 비율을 업무비중으로 씁니다. 1일은 8시간이고{" "}
              {FREQ_PERIODS.map((p) => `${FREQ_PERIOD_META[p].label} ${FREQ_PERIOD_META[p].annualMultiplier}회`).join(", ")}로 셉니다. 2주에 한 번이면 월 2회,
              4개월에 한 번이면 연 3회로 적습니다.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
