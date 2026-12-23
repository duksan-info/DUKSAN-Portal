"use client";

import { useState, useTransition } from "react";
import { AlertCircle, BookOpen, ChevronDown, ChevronRight, Plus, Trash2, X } from "lucide-react";
import { addTeamWorkCategory } from "@/app/actions/it/job-survey-actions";
import type { WorkCategoryDto } from "@/lib/worklog-parse";
import {
  DIFFICULTY_RUBRIC,
  FOREIGN_LANG_GRADES,
  FREQ_PERIOD_META,
  FREQ_PERIODS,
  HR_SURVEY_PRINCIPLES,
  IT_SKILL_GRADES,
  IT_SKILL_OPTIONS,
  PROFICIENCY_RUBRIC,
  type JobSurveySpec,
  type Score1To5,
} from "@/lib/job-survey";

// ============================================================================
// 1. 인사팀 작성지침 & 난이도·숙련도 5단계 기준표 모달
// ============================================================================

export function JobSurveyGuideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="인사팀 직무조사표 작성지침 및 평가 기준"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 md:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-2">
            <BookOpen className="size-4 text-indigo-600" aria-hidden />
            <h2 className="text-sm font-bold text-slate-900">인사팀 직무조사표 작성지침 및 5단계 척도 기준</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs text-slate-700">
          <section>
            <h3 className="text-[13px] font-bold text-slate-900 mb-2">1. 직무조사표 작성 핵심 원칙 (인사팀 지침)</h3>
            <div className="grid gap-2 md:grid-cols-2">
              {HR_SURVEY_PRINCIPLES.map((p) => (
                <div key={p.no} className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                  <p className="font-bold text-slate-800">
                    {p.no}. {p.title}
                  </p>
                  <p className="mt-1 leading-relaxed text-slate-600">{p.detail}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/30 p-3">
              <h3 className="text-[13px] font-bold text-indigo-950 mb-2">2. 업무난이도 기준 (1~5점)</h3>
              <ul className="space-y-2">
                {DIFFICULTY_RUBRIC.map((r) => (
                  <li key={r.level} className="rounded-lg bg-white p-2 border border-indigo-100">
                    <p className="font-bold text-indigo-900">{r.title}</p>
                    <p className="mt-0.5 leading-relaxed text-slate-600">{r.description}</p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-emerald-100 bg-emerald-50/30 p-3">
              <h3 className="text-[13px] font-bold text-emerald-950 mb-2">3. 업무숙련도 기준 (1~5점)</h3>
              <ul className="space-y-2">
                {PROFICIENCY_RUBRIC.map((r) => (
                  <li key={r.level} className="rounded-lg bg-white p-2 border border-emerald-100">
                    <p className="font-bold text-emerald-900">{r.title}</p>
                    <p className="mt-0.5 leading-relaxed text-slate-600">{r.description}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <h3 className="text-[13px] font-bold text-slate-900 mb-1.5">4. 직무량(주기/빈도 · 소요시간) → 업무비중(100%) 환산 기준</h3>
            <p className="text-slate-600 leading-relaxed">
              각 세부업무수행절차를 1인이 수행할 때의 <b>연간 발생빈도 × 1회 평균 소요시간(표준공수)</b>을 연간 시간(H)으로 환산한 뒤,
              전체 세부업무 합계 대비 비율로 <b>업무비중(합계 100.0%)</b>을 자동 산출합니다. (소요시간 단위: <b>M</b>=분, <b>H</b>=시간,{" "}
              <b>D</b>=일·8시간)
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {FREQ_PERIODS.map((p) => (
                <span key={p} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700">
                  {FREQ_PERIOD_META[p].label}: {FREQ_PERIOD_META[p].hint}
                </span>
              ))}
            </div>
          </section>
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. 부서 전용 [단위업무 · 세부업무 구분] 즉석 추가 모달 (전사 타 부서 확장용)
// ============================================================================

export function AddTeamCategoryModal({
  open,
  teamName,
  existingGroups,
  onClose,
  onAdded,
}: {
  open: boolean;
  teamName: string;
  existingGroups: string[];
  onClose: () => void;
  onAdded: (cat: WorkCategoryDto) => void;
}) {
  const [unitWork, setUnitWork] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [remark, setRemark] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!open) return null;

  const submit = () => {
    setError(null);
    if (!unitWork.trim() || !categoryName.trim()) {
      setError("단위업무(분야)와 세부업무 구분명을 모두 입력해 주세요.");
      return;
    }
    startTransition(async () => {
      try {
        const res = await addTeamWorkCategory({
          unitWork: unitWork.trim(),
          categoryName: categoryName.trim(),
          remark: remark.trim(),
        });
        if (!res.success) {
          setError(res.error);
          return;
        }
        onAdded(res.category);
        setCategoryName("");
        setRemark("");
        onClose();
      } catch {
        setError("서버와 통신하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      }
    });
  };

  const inputCls = "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="부서 업무 구분 추가"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-xl space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">{teamName} 업무일지 · 직무 구분 추가</h3>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="size-4" />
          </button>
        </div>
        <p className="text-xs text-slate-600">
          추가한 구분은 <b>업무일지</b>에서 바로 선택해 기록할 수 있고, <b>직무조사표 Ⅳ.직무내용</b>의 실적 집계와 자동 연동됩니다.
        </p>

        <div className="space-y-2.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              단위업무 (분야) <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              list="dept-unitwork-suggestions"
              value={unitWork}
              onChange={(e) => setUnitWork(e.target.value)}
              placeholder="예: 인사기획, 채용·교육, 내수영업, 품질보증, 전산기획"
              className={inputCls}
            />
            <datalist id="dept-unitwork-suggestions">
              {existingGroups.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              세부업무 구분명 <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
              placeholder="예: 직무조사 및 인사평가 운영"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">세부 설명 (선택)</label>
            <input
              type="text"
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="예: 반기별 직무기술서 현행화 및 평가 지표 산출"
              className={inputCls}
            />
          </div>
        </div>

        {error && <p className="text-xs font-semibold text-rose-700">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            취소
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={submit}
            className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {isPending ? "추가 중..." : "구분 추가"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. Ⅴ. 직무수행요건 (직무명세서: 자격요건 · 관련직무 · 숙련기간 · 작업조건)
// ============================================================================

export function JobSurveySpecSection({
  spec,
  canEdit,
  onChange,
}: {
  spec: JobSurveySpec;
  canEdit: boolean;
  onChange: (next: JobSurveySpec) => void;
}) {
  const [open, setOpen] = useState(false);

  const placeSum =
    Math.round(
      (spec.workPlacePct.office + spec.workPlacePct.outside + spec.workPlacePct.plant + spec.workPlacePct.etc) * 10
    ) / 10;
  const postureSum =
    Math.round(
      (spec.workPosturePct.sitting +
        spec.workPosturePct.standing +
        spec.workPosturePct.walking +
        spec.workPosturePct.bending) *
        10
    ) / 10;

  const inputCls =
    "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-600";
  const areaCls = `${inputCls} w-full resize-y leading-relaxed`;

  const toggleItSkill = (skill: string) => {
    if (!canEdit) return;
    const exists = spec.itSkills.includes(skill);
    onChange({
      ...spec,
      itSkills: exists ? spec.itSkills.filter((s) => s !== skill) : [...spec.itSkills, skill],
    });
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 bg-slate-50/80 px-4 py-3 text-left hover:bg-slate-100/70 cursor-pointer"
      >
        <div className="flex flex-wrap items-center gap-2">
          {open ? <ChevronDown className="size-4 text-slate-600" /> : <ChevronRight className="size-4 text-slate-600" />}
          <h3 className="text-[13px] font-bold text-slate-900">Ⅴ. 직무수행요건 (직무명세서)</h3>
          <span className="text-xs text-slate-500">
            필요자격요건 · 지식/교육/Skill · 관련직무 · 숙련도달기간({spec.masteryMonths ? `${spec.masteryMonths}개월` : "미입력"}) · 작업조건
          </span>
        </div>
        <span className="text-xs font-semibold text-indigo-700">{open ? "접기" : "펼쳐서 작성·확인"}</span>
      </button>

      {open && (
        <div className="border-t border-slate-200 p-4 space-y-5 text-xs">
          {/* 1. 필요자격요건 */}
          <div className="space-y-3">
            <h4 className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 font-bold text-amber-950">
              1. 직무수행상 필요자격요건
            </h4>

            <div className="grid gap-3 md:grid-cols-3">
              {([0, 1, 2] as const).map((idx) => (
                <div key={idx}>
                  <label className="block font-semibold text-slate-600 mb-1">적정 전공 {idx + 1}순위</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={spec.majors[idx]}
                    placeholder={idx === 0 ? "예: 전산정보 / 경영학 / 화학" : `${idx + 1}순위 전공`}
                    onChange={(e) => {
                      const majors: [string, string, string] = [...spec.majors] as [string, string, string];
                      majors[idx] = e.target.value;
                      onChange({ ...spec, majors });
                    }}
                    className={`${inputCls} w-full`}
                  />
                </div>
              ))}
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-600 mb-1">필수/우대 자격증 · 면허</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={spec.license}
                  placeholder="예: 정보처리기사, 위험물산업기사, 전산세무 1급 등 (없으면 비움)"
                  onChange={(e) => onChange({ ...spec, license: e.target.value })}
                  className={`${inputCls} w-full`}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">적정 연령</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={spec.ageRange}
                  placeholder="예: 25세 ~ 60세"
                  onChange={(e) => onChange({ ...spec, ageRange: e.target.value })}
                  className={`${inputCls} w-full`}
                />
              </div>
            </div>

            {/* 외국어 능력 */}
            <div className="rounded-lg border border-slate-200 p-3 space-y-2.5">
              <span className="font-bold text-slate-800">외국어 능력 (필요한 직무만 기재)</span>
              <div className="grid gap-2 md:grid-cols-3">
                {([0, 1, 2] as const).map((idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <span className="shrink-0 text-slate-500">제{idx + 1}외국어</span>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={spec.foreignLanguages[idx].name}
                      placeholder={idx === 0 ? "예: 영어" : "외국어명"}
                      onChange={(e) => {
                        const next = [...spec.foreignLanguages] as JobSurveySpec["foreignLanguages"];
                        next[idx] = { ...next[idx], name: e.target.value };
                        onChange({ ...spec, foreignLanguages: next });
                      }}
                      className={`${inputCls} w-24`}
                    />
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={spec.foreignLanguages[idx].levelText}
                      placeholder="정도(초/중/고)"
                      onChange={(e) => {
                        const next = [...spec.foreignLanguages] as JobSurveySpec["foreignLanguages"];
                        next[idx] = { ...next[idx], levelText: e.target.value };
                        onChange({ ...spec, foreignLanguages: next });
                      }}
                      className={`${inputCls} flex-1 min-w-0`}
                    />
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-slate-500 font-semibold">구사 정도:</span>
                {FOREIGN_LANG_GRADES.map((g) => {
                  const active = spec.foreignLangGrade === g.grade;
                  return (
                    <button
                      key={g.grade}
                      type="button"
                      disabled={!canEdit}
                      onClick={() =>
                        onChange({ ...spec, foreignLangGrade: active ? null : (g.grade as Score1To5) })
                      }
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:cursor-default ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-300 bg-white text-slate-600 hover:border-indigo-400"
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 정보화 능력 */}
            <div className="rounded-lg border border-slate-200 p-3 space-y-2.5">
              <span className="font-bold text-slate-800">정보화 능력</span>
              <div className="flex flex-wrap items-center gap-2">
                {IT_SKILL_OPTIONS.map((item) => {
                  const checked = spec.itSkills.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => toggleItSkill(item)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:cursor-default ${
                        checked
                          ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                          : "border-slate-300 bg-white text-slate-600 hover:border-slate-400"
                      }`}
                    >
                      {checked ? "✓ " : ""}
                      {item}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-500 font-semibold">활용 수준:</span>
                {IT_SKILL_GRADES.map((g) => {
                  const active = spec.itSkillGrade === g.grade;
                  return (
                    <button
                      key={g.grade}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => onChange({ ...spec, itSkillGrade: active ? null : g.grade })}
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:cursor-default ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-300 bg-white text-slate-600 hover:border-indigo-400"
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">필요지식</label>
                <textarea
                  rows={5}
                  disabled={!canEdit}
                  value={spec.requiredKnowledge}
                  placeholder="직무 수행을 위해 숙지해야 할 전문/실무 지식"
                  onChange={(e) => onChange({ ...spec, requiredKnowledge: e.target.value })}
                  className={areaCls}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">필요교육훈련</label>
                <textarea
                  rows={5}
                  disabled={!canEdit}
                  value={spec.requiredTraining}
                  placeholder="직무 수행 및 역량 유지를 위해 필요한 내·외부 교육훈련"
                  onChange={(e) => onChange({ ...spec, requiredTraining: e.target.value })}
                  className={areaCls}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">필요 Skill 및 역량</label>
                <textarea
                  rows={5}
                  disabled={!canEdit}
                  value={spec.requiredSkills}
                  placeholder="실무 기술, 분석·소통·문제해결 등 요구되는 핵심 스킬"
                  onChange={(e) => onChange({ ...spec, requiredSkills: e.target.value })}
                  className={areaCls}
                />
              </div>
            </div>
          </div>

          {/* 2. 관련 직무 & 3. 현직무 숙련 도달기간 */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5">
                <h4 className="font-bold text-amber-950">2. 관련 직무 (경험직무 및 향후 이동가능 직무)</h4>
                {canEdit && spec.careerHistory.length < 8 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ ...spec, careerHistory: [...spec.careerHistory, { jobName: "", duration: "" }] })
                    }
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
                  >
                    <Plus className="size-3.5" /> 경력 행 추가
                  </button>
                )}
              </div>
              {spec.careerHistory.map((c, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={c.jobName}
                    placeholder="과거~현재 경험직무명"
                    onChange={(e) => {
                      const next = spec.careerHistory.map((item, j) =>
                        j === idx ? { ...item, jobName: e.target.value } : item
                      );
                      onChange({ ...spec, careerHistory: next });
                    }}
                    className={`${inputCls} flex-1`}
                  />
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={c.duration}
                    placeholder="수행기간 (예: 36개월)"
                    onChange={(e) => {
                      const next = spec.careerHistory.map((item, j) =>
                        j === idx ? { ...item, duration: e.target.value } : item
                      );
                      onChange({ ...spec, careerHistory: next });
                    }}
                    className={`${inputCls} w-36`}
                  />
                  {canEdit && spec.careerHistory.length > 1 && (
                    <button
                      type="button"
                      aria-label="경력 행 삭제"
                      onClick={() =>
                        onChange({ ...spec, careerHistory: spec.careerHistory.filter((_, j) => j !== idx) })
                      }
                      className="rounded p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              ))}
              <div className="pt-1">
                <label className="block font-semibold text-slate-600 mb-1">향후 이동가능 직무</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={spec.transferableJobs}
                  placeholder="본 직무 수행 후 순환·이동 가능한 타 직무명"
                  onChange={(e) => onChange({ ...spec, transferableJobs: e.target.value })}
                  className={`${inputCls} w-full`}
                />
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 font-bold text-amber-950">
                3. 현직무 숙련 도달기간 (개월)
              </h4>
              <p className="text-slate-600">
                표준적인 인력이 현 직무를 능숙하게 수행하기 위해 필요한 최소한의 기간을 개월 수로 기재합니다.
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={600}
                  disabled={!canEdit}
                  value={spec.masteryMonths ?? ""}
                  placeholder="예: 36"
                  onChange={(e) =>
                    onChange({
                      ...spec,
                      masteryMonths: e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value))),
                    })
                  }
                  className={`${inputCls} w-32`}
                />
                <span className="font-semibold text-slate-700">개월</span>
              </div>
            </div>
          </div>

          {/* 4. 작업조건 및 방법 */}
          <div className="space-y-3">
            <h4 className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 font-bold text-amber-950">
              4. 작업조건 및 방법 (장소 · 자세 비중 합계 100%)
            </h4>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">1) 작업장소 비중</span>
                  <span className={`font-bold ${placeSum === 100 ? "text-emerald-700" : "text-rose-700"}`}>
                    합계 {placeSum}% {placeSum !== 100 && "(100% 권장)"}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ["office", "사무실"],
                      ["outside", "사무실 밖"],
                      ["plant", "현장 기계"],
                      ["etc", "기타"],
                    ] as const
                  ).map(([k, label]) => (
                    <label key={k} className="flex items-center justify-between gap-1.5">
                      <span className="text-slate-600">{label}</span>
                      <span className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          disabled={!canEdit}
                          value={spec.workPlacePct[k]}
                          onChange={(e) =>
                            onChange({
                              ...spec,
                              workPlacePct: { ...spec.workPlacePct, [k]: Number(e.target.value) || 0 },
                            })
                          }
                          className={`${inputCls} w-16 text-right`}
                        />
                        <span>%</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">2) 작업자세 비중</span>
                  <span className={`font-bold ${postureSum === 100 ? "text-emerald-700" : "text-rose-700"}`}>
                    합계 {postureSum}% {postureSum !== 100 && "(100% 권장)"}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ["sitting", "앉아있는 자세"],
                      ["standing", "서있는 자세"],
                      ["walking", "걷는 자세"],
                      ["bending", "허리굽힘/무릎"],
                    ] as const
                  ).map(([k, label]) => (
                    <label key={k} className="flex items-center justify-between gap-1.5">
                      <span className="text-slate-600">{label}</span>
                      <span className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          disabled={!canEdit}
                          value={spec.workPosturePct[k]}
                          onChange={(e) =>
                            onChange({
                              ...spec,
                              workPosturePct: { ...spec.workPosturePct, [k]: Number(e.target.value) || 0 },
                            })
                          }
                          className={`${inputCls} w-16 text-right`}
                        />
                        <span>%</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3 flex flex-wrap items-center gap-3">
                <span className="font-bold text-slate-800">3) 작업환경 위험요소</span>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    disabled={!canEdit}
                    checked={spec.hasHazard === true}
                    onChange={() => onChange({ ...spec, hasHazard: true })}
                  />
                  <span>YES</span>
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    disabled={!canEdit}
                    checked={spec.hasHazard !== true}
                    onChange={() => onChange({ ...spec, hasHazard: false })}
                  />
                  <span>NO</span>
                </label>
                {spec.hasHazard && (
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={spec.hazardNote}
                    placeholder="위험요소 요약 (예: 서버실 고압전원/현장 설비 점검)"
                    onChange={(e) => onChange({ ...spec, hazardNote: e.target.value })}
                    className={`${inputCls} flex-1 min-w-44`}
                  />
                )}
              </div>

              <div className="rounded-lg border border-slate-200 p-3 flex flex-wrap items-center gap-3">
                <span className="font-bold text-slate-800">4) 소요 및 취급장비</span>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={spec.equipments.pc}
                    onChange={(e) =>
                      onChange({ ...spec, equipments: { ...spec.equipments, pc: e.target.checked } })
                    }
                  />
                  <span>개인PC</span>
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={spec.equipments.machinery}
                    onChange={(e) =>
                      onChange({ ...spec, equipments: { ...spec.equipments, machinery: e.target.checked } })
                    }
                  />
                  <span>기계설비</span>
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={spec.equipments.etcText}
                  placeholder="기타 장비"
                  onChange={(e) =>
                    onChange({ ...spec, equipments: { ...spec.equipments, etcText: e.target.value } })
                  }
                  className={`${inputCls} flex-1 min-w-32`}
                />
              </div>
            </div>

            {(placeSum !== 100 || postureSum !== 100) && (
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                <AlertCircle className="size-3.5" /> 인사팀 작성지침: 작업장소 및 작업자세 비중은 각각 합계가 100%가 되도록 입력하는 것을 권장합니다.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
