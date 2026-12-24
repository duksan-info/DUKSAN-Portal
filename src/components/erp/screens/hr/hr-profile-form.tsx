"use client";

import { Plus, X } from "lucide-react";
import {
  FOREIGN_LANG_GRADES,
  IT_SKILL_GRADES,
  IT_SKILL_OPTIONS,
  WORK_PLACES,
  WORK_POSTURES,
  type JobCareer,
  type JobProfile,
  type JobSpec,
  type Score1To5,
} from "@/lib/job-survey";
import { cn } from "@/lib/utils";
import { Card, field, Labeled, plainButton } from "./hr-shared";

const linesOf = (text: string, min: number) => Math.min(18, Math.max(min, text.split("\n").length + 1));

/** Ⅱ. 직무개요, Ⅲ. 직무목적 */
export function PurposeSections({
  value,
  onChange,
  readOnly,
  unitWorks,
  note,
}: {
  value: JobProfile;
  onChange: (next: JobProfile) => void;
  readOnly: boolean;
  unitWorks: readonly string[];
  note?: string;
}) {
  const setPurpose = (i: number, patch: Partial<JobProfile["purposes"][number]>) =>
    onChange({ ...value, purposes: value.purposes.map((p, n) => (n === i ? { ...p, ...patch } : p)) });
  return (
    <>
      <Card title="Ⅱ. 직무개요" aside={note}>
        <textarea
          aria-label="직무개요"
          rows={linesOf(value.overview, readOnly ? 1 : 3)}
          readOnly={readOnly}
          value={value.overview}
          placeholder="…을 위하여 …을 수행함"
          onChange={(e) => onChange({ ...value, overview: e.target.value })}
          className={cn(field, "leading-relaxed", readOnly && "[field-sizing:content]")}
        />
      </Card>
      <Card
        title="Ⅲ. 직무목적"
        aside={
          !readOnly && (
            <button
              type="button"
              onClick={() => onChange({ ...value, purposes: [...value.purposes, { unitWork: "", purpose: "" }] })}
              className={plainButton}
            >
              <Plus className="size-3.5" aria-hidden /> 목적 추가
            </button>
          )
        }
      >
        {value.purposes.length === 0 && <p className="text-slate-500">아직 적은 목적이 없습니다.</p>}
        <ul className="space-y-1.5">
          {value.purposes.map((p, i) => (
            <li key={i} className="flex items-start gap-2">
              <input
                aria-label={`${i + 1}번째 목적의 단위업무`}
                list="hr-unit-works"
                readOnly={readOnly}
                value={p.unitWork}
                placeholder="단위업무"
                onChange={(e) => setPurpose(i, { unitWork: e.target.value })}
                className={cn(field, "w-36 shrink-0 font-semibold")}
              />
              <textarea
                aria-label={`${i + 1}번째 목적`}
                rows={Math.max(1, p.purpose.split("\n").length)}
                readOnly={readOnly}
                value={p.purpose}
                placeholder={readOnly ? "" : "이 업무로 달성하려는 목표"}
                onChange={(e) => setPurpose(i, { purpose: e.target.value })}
                className={cn(field, "[field-sizing:content]")}
              />
              {!readOnly && (
                <button
                  type="button"
                  aria-label={`${i + 1}번째 목적 빼기`}
                  onClick={() => onChange({ ...value, purposes: value.purposes.filter((_, n) => n !== i) })}
                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <datalist id="hr-unit-works">
          {unitWorks.map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
      </Card>
    </>
  );
}

/** Ⅴ. 직무수행요건. careers를 넘기면 담당자의 경험직무도 함께 보입니다. */
export function SpecSection({
  value,
  onChange,
  readOnly,
  careers,
  onCareers,
  careersReadOnly = true,
  note,
}: {
  value: JobSpec;
  onChange: (next: JobSpec) => void;
  readOnly: boolean;
  careers?: JobCareer[];
  onCareers?: (next: JobCareer[]) => void;
  careersReadOnly?: boolean;
  note?: string;
}) {
  const set = (patch: Partial<JobSpec>) => onChange({ ...value, ...patch });
  const pctRow = <K extends string>(
    label: string,
    keys: ReadonlyArray<readonly [K, string]>,
    map: Record<K, number | null>,
    save: (next: Record<K, number | null>) => void
  ) => {
    const sum = keys.reduce((s, [k]) => s + (map[k] ?? 0), 0);
    const filled = keys.some(([k]) => map[k] !== null);
    return (
      <fieldset>
        <legend className="mb-1 font-semibold text-slate-600">{label}</legend>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {keys.map(([k, name]) => (
            <label key={k} className="inline-flex items-center gap-1">
              {name}
              <input
                type="number"
                min={0}
                max={100}
                disabled={readOnly}
                value={map[k] ?? ""}
                onChange={(e) => save({ ...map, [k]: e.target.value === "" ? null : Number(e.target.value) })}
                className={cn(field, "w-14 text-right")}
              />
              %
            </label>
          ))}
          {filled && <span className={sum === 100 ? "text-slate-500" : "font-semibold text-amber-800"}>합계 {Math.round(sum * 10) / 10}%</span>}
        </div>
      </fieldset>
    );
  };
  const area = (label: string, key: "knowledge" | "training" | "skills") => (
    <Labeled label={label}>
      {(id) => (
        <textarea
          id={id}
          rows={linesOf(value[key], 3)}
          readOnly={readOnly}
          value={value[key]}
          onChange={(e) => set({ [key]: e.target.value })}
          className={cn(field, "leading-relaxed")}
        />
      )}
    </Labeled>
  );

  return (
    <Card title="Ⅴ. 직무수행요건" aside={note}>
      <div className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          {value.majors.map((m, i) => (
            <Labeled key={i} label={`전공 ${i + 1}순위`}>
              {(id) => (
                <input
                  id={id}
                  readOnly={readOnly}
                  value={m}
                  onChange={(e) => set({ majors: value.majors.map((x, n) => (n === i ? e.target.value : x)) })}
                  className={field}
                />
              )}
            </Labeled>
          ))}
          <Labeled label="자격증 / 면허" className="md:col-span-2">
            {(id) => <input id={id} readOnly={readOnly} value={value.license} onChange={(e) => set({ license: e.target.value })} className={field} />}
          </Labeled>
          <Labeled label="적정연령">
            {(id) => <input id={id} readOnly={readOnly} value={value.ageRange} onChange={(e) => set({ ageRange: e.target.value })} className={field} />}
          </Labeled>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <fieldset>
            <legend className="mb-1 font-semibold text-slate-600">외국어 능력</legend>
            <div className="space-y-1">
              {value.languages.map((l, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    aria-label={`제${i + 1}외국어`}
                    readOnly={readOnly}
                    value={l.name}
                    placeholder={readOnly ? "" : `제${i + 1}외국어`}
                    onChange={(e) => set({ languages: value.languages.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)) })}
                    className={field}
                  />
                  <input
                    aria-label={`제${i + 1}외국어 정도`}
                    readOnly={readOnly}
                    value={l.level}
                    placeholder={readOnly ? "" : "정도"}
                    onChange={(e) => set({ languages: value.languages.map((x, n) => (n === i ? { ...x, level: e.target.value } : x)) })}
                    className={field}
                  />
                </div>
              ))}
              <select
                aria-label="외국어 정도"
                disabled={readOnly}
                value={value.languageGrade ?? ""}
                onChange={(e) => set({ languageGrade: e.target.value ? (Number(e.target.value) as Score1To5) : null })}
                className={field}
              >
                <option value="">필요 없음</option>
                {FOREIGN_LANG_GRADES.map((g) => (
                  <option key={g.grade} value={g.grade}>
                    {g.grade}. {g.label}
                  </option>
                ))}
              </select>
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-1 font-semibold text-slate-600">정보화 능력</legend>
            <div className="flex flex-wrap gap-x-3 gap-y-1 py-1">
              {[...new Set([...IT_SKILL_OPTIONS, ...value.itSkills])].map((s) => (
                <label key={s} className="inline-flex items-center gap-1">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={value.itSkills.includes(s)}
                    onChange={(e) => set({ itSkills: e.target.checked ? [...value.itSkills, s] : value.itSkills.filter((x) => x !== s) })}
                    className="rounded border-slate-300"
                  />
                  {s}
                </label>
              ))}
            </div>
            <select
              aria-label="정보화 정도"
              disabled={readOnly}
              value={value.itSkillGrade ?? ""}
              onChange={(e) => set({ itSkillGrade: e.target.value ? (Number(e.target.value) as 1 | 2 | 3) : null })}
              className={field}
            >
              <option value="">필요 없음</option>
              {IT_SKILL_GRADES.map((g) => (
                <option key={g.grade} value={g.grade}>
                  {g.grade}. {g.label}
                </option>
              ))}
            </select>
          </fieldset>
        </div>

        {area("필요지식", "knowledge")}
        {area("필요교육훈련", "training")}
        {area("필요 Skill 및 역량", "skills")}

        <div className="grid gap-3 md:grid-cols-2">
          {careers && (
            <fieldset>
              <legend className="mb-1 font-semibold text-slate-600">과거~현재까지의 경험직무</legend>
              <div className="space-y-1">
                {careers.length === 0 && careersReadOnly && <p className="text-slate-500">적지 않음</p>}
                {careers.map((c, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      aria-label={`${i + 1}번째 경험직무`}
                      readOnly={careersReadOnly}
                      value={c.jobName}
                      placeholder="직무명"
                      onChange={(e) => onCareers?.(careers.map((x, n) => (n === i ? { ...x, jobName: e.target.value } : x)))}
                      className={field}
                    />
                    <input
                      aria-label={`${i + 1}번째 수행기간`}
                      readOnly={careersReadOnly}
                      value={c.duration}
                      placeholder="수행기간"
                      onChange={(e) => onCareers?.(careers.map((x, n) => (n === i ? { ...x, duration: e.target.value } : x)))}
                      className={cn(field, "w-28 shrink-0")}
                    />
                    {!careersReadOnly && (
                      <button
                        type="button"
                        aria-label={`${i + 1}번째 경험직무 빼기`}
                        onClick={() => onCareers?.(careers.filter((_, n) => n !== i))}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                {!careersReadOnly && (
                  <button type="button" onClick={() => onCareers?.([...careers, { jobName: "", duration: "" }])} className={plainButton}>
                    <Plus className="size-3.5" aria-hidden /> 경험직무 추가
                  </button>
                )}
              </div>
            </fieldset>
          )}
          <div className="space-y-3">
            <Labeled label="향후 이동가능 직무">
              {(id) => <input id={id} readOnly={readOnly} value={value.nextJobs} onChange={(e) => set({ nextJobs: e.target.value })} className={field} />}
            </Labeled>
            <Labeled label="현직무 숙련 도달기간(개월)">
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  disabled={readOnly}
                  value={value.masteryMonths ?? ""}
                  onChange={(e) => set({ masteryMonths: e.target.value === "" ? null : Number(e.target.value) })}
                  className={cn(field, "w-28")}
                />
              )}
            </Labeled>
          </div>
        </div>

        {pctRow("작업장소", WORK_PLACES, value.places, (places) => set({ places }))}
        {pctRow("작업자세", WORK_POSTURES, value.postures, (postures) => set({ postures }))}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="inline-flex items-center gap-1">
            <span className="font-semibold text-slate-600">위험요소</span>
            <select
              disabled={readOnly}
              value={value.hasHazard === null ? "" : value.hasHazard ? "Y" : "N"}
              onChange={(e) => set({ hasHazard: e.target.value === "" ? null : e.target.value === "Y" })}
              className={cn(field, "w-24")}
            >
              <option value="">-</option>
              <option value="Y">있음</option>
              <option value="N">없음</option>
            </select>
          </label>
          {value.hasHazard && (
            <input
              aria-label="위험요소 내용"
              readOnly={readOnly}
              value={value.hazardNote}
              placeholder={readOnly ? "" : "어떤 위험인지"}
              onChange={(e) => set({ hazardNote: e.target.value })}
              className={cn(field, "w-56")}
            />
          )}
          <span className="font-semibold text-slate-600">취급장비</span>
          <label className="inline-flex items-center gap-1">
            <input type="checkbox" disabled={readOnly} checked={value.usesPc} onChange={(e) => set({ usesPc: e.target.checked })} className="rounded border-slate-300" />
            개인PC
          </label>
          <label className="inline-flex items-center gap-1">
            <input
              type="checkbox"
              disabled={readOnly}
              checked={value.usesMachine}
              onChange={(e) => set({ usesMachine: e.target.checked })}
              className="rounded border-slate-300"
            />
            기계설비
          </label>
          <input
            aria-label="기타 장비"
            readOnly={readOnly}
            value={value.otherEquipment}
            placeholder={readOnly ? "" : "기타 장비"}
            onChange={(e) => set({ otherEquipment: e.target.value })}
            className={cn(field, "w-44")}
          />
        </div>
      </div>
    </Card>
  );
}
