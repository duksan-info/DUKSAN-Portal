"use client";

import { AlertTriangle } from "lucide-react";
import { INDEPENDENT_LEVEL, type UnitSummary, type WorkSummary } from "@/lib/hr-eval";
import { showNumber, th } from "./hr-shared";

/** 필요 인원, 난이도, 숙련도 요약 */
export function SummaryLine({ summary, headcount }: { summary: WorkSummary; headcount?: number | null }) {
  const items: Array<[string, string]> = [
    ["담당자", `${summary.people}명`],
    ["조사 완료", `${summary.completed}/${summary.people}`],
    ["연간 시간", showNumber(summary.hours, "시간")],
    ["필요 인원", showNumber(summary.requiredPeople, "명")],
    ...(headcount !== undefined ? ([["정원", showNumber(headcount, "명")]] as Array<[string, string]>) : []),
    ["평균 난이도", showNumber(summary.difficulty)],
    ["평균 숙련도", showNumber(summary.proficiency)],
  ];
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-2">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-[11px] text-slate-500">{k}</dt>
          <dd className="text-sm font-bold text-slate-900">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const below = (value: number | null, standard: number | null) => value !== null && standard !== null && value < standard;

/** 단위업무별 결과. 혼자 할 수 있는 사람이 한 명뿐이거나 없으면 표시합니다. */
export function UnitTable({ units }: { units: readonly UnitSummary[] }) {
  if (units.length === 0) return <p className="text-slate-500">아직 조사 결과가 없습니다.</p>;
  return (
    <div className="overflow-x-auto">
      <table data-sheet-managed="native" className="w-full min-w-[640px] border-collapse text-xs">
        <thead className="bg-slate-50 text-slate-600">
          <tr>
            {["단위업무", "업무비중", "연간 시간", "난이도 (기준)", "숙련도 (필요)", "담당자", "혼자 가능"].map((h, i) => (
              <th key={h} scope="col" className={`${th} ${i > 0 ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {units.map((u) => (
            <tr key={u.unitWork} className="border-b border-slate-100">
              <th scope="row" className="px-2 py-1.5 text-left font-semibold text-slate-900">
                {u.unitWork}
              </th>
              <td className="px-2 py-1.5 text-right">
                <span className="mr-2 inline-block h-1.5 w-16 rounded bg-slate-100 align-middle" aria-hidden>
                  <span className="block h-1.5 rounded bg-indigo-500" style={{ width: `${u.sharePct}%` }} />
                </span>
                <span className="inline-block w-11">{u.sharePct}%</span>
              </td>
              <td className="px-2 py-1.5 text-right">{showNumber(u.hours)}</td>
              <td className="px-2 py-1.5 text-right">
                {showNumber(u.difficulty)} <span className="text-slate-500">({showNumber(u.standardDifficulty)})</span>
              </td>
              <td className={`px-2 py-1.5 text-right ${below(u.proficiency, u.standardProficiency) ? "font-semibold text-rose-700" : ""}`}>
                {showNumber(u.proficiency)} <span className="font-normal text-slate-500">({showNumber(u.standardProficiency)})</span>
              </td>
              <td className="px-2 py-1.5 text-right">{u.people}명</td>
              <td className={`px-2 py-1.5 text-right ${u.people > 0 && u.independentPeople <= 1 ? "font-semibold text-amber-800" : ""}`}>
                {u.people > 0 && u.independentPeople <= 1 && <AlertTriangle className="mr-1 inline size-3 -mt-0.5" aria-label="대신할 사람 없음" />}
                {u.independentPeople}명
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-slate-500">
        혼자 가능은 숙련도 {INDEPENDENT_LEVEL} 이상인 사람 수입니다. 한 명 이하면 그 사람이 비었을 때 대신할 사람이 없습니다.
      </p>
    </div>
  );
}
