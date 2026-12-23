/**
 * 전사 직무조사표(직무기술서 + 직무명세서) 및 인사평가 실적 연계 순수 도메인 로직
 * - 인사팀 직무조사표 엑셀 양식(Ⅰ~Ⅴ장) 및 작성지침(10대 유의사항, 난이도·숙련도 5단계 기준표, 빈도·소요시간 환산식) 반영
 * - 서버·브라우저 공용 순수 함수 모듈 (DB·React 비의존)
 */

import { isIsoDate, normalizeKey } from "./worklog-parse";

// ============================================================================
// 1. 인사팀 직무조사표 작성지침 상수 및 5단계 루브릭
// ============================================================================

export const HR_SURVEY_PRINCIPLES: ReadonlyArray<{ no: number; title: string; detail: string }> = [
  {
    no: 1,
    title: "조직별 직무분류체계 기준",
    detail: "각 조직단위(부서)별로 확정된 직무분류체계의 단위직무를 기준으로 작성합니다. (예: 전산기획, 내수영업, 원가관리)",
  },
  {
    no: 2,
    title: "실제 직무담당자 직접 기술",
    detail: "직무를 직접 수행하고 책임을 맡은 담당자가 작성하며, 복수 담당자인 경우 상호 협의하여 기술합니다.",
  },
  {
    no: 3,
    title: "단기 보직자 조언 참고",
    detail: "직무를 담당한 기간이 짧은 경우 전임자나 차상위자의 조언 및 이전 업무 기록을 참고하여 기술합니다.",
  },
  {
    no: 4,
    title: "사실·근거 기반 작성 (일지 연동)",
    detail: "모든 기록은 사실이어야 하며 조직 업무분장, 문서·장표, 실제 수행한 업무일지 근거를 확인한 후 작성합니다.",
  },
  {
    no: 5,
    title: "추측·희망사항 기재 금지",
    detail: "“~하고 싶다”, “~할 수도 있다”, “~할 예정이다” 등 추측적 내용이나 희망사항은 기재하지 않고 실제 수행 업무만 기술합니다.",
  },
  {
    no: 6,
    title: "구체적·객관적 표현 사용",
    detail: "포괄적·추상적 용어나 막연한 문구, 불명확한 약어, 문학적 표현을 배제하고 제3자가 이해할 수 있게 구체적으로 기재합니다.",
  },
  {
    no: 7,
    title: "1차(팀장) · 2차(부문장) 확인",
    detail: "객관성 제고를 위해 작성 완료 후 1차 확인자(팀장) 검토 및 2차 확인자(부문장/임원) 보완·확인을 거쳐 확정합니다.",
  },
];

export type Score1To5 = 1 | 2 | 3 | 4 | 5;

export const DIFFICULTY_RUBRIC: ReadonlyArray<{
  level: Score1To5;
  shortLabel: string;
  title: string;
  description: string;
}> = [
  {
    level: 1,
    shortLabel: "1 (단순)",
    title: "① 단순업무",
    description:
      "정형화되고 일상적이며 단순반복적인 작업수준 (일반 문서수발, 서류정리, DATA입력, 서무업무 등 매일 발생되는 단순·반복 업무)",
  },
  {
    level: 2,
    shortLabel: "2 (정형)",
    title: "② 정형업무",
    description:
      "상사로부터의 일반적인 지시에 따라 반복 수행 가능하며, 특정 작업단위와 표준적인 처리순서·방법이 결정되어 있는 업무",
  },
  {
    level: 3,
    shortLabel: "3 (판단·지도)",
    title: "③ 판단·지도업무",
    description:
      "일반적인 업무지식이 요구되며 상사의 요점지시를 받아 수행, 표준 처리순서가 있으나 조건적 변화에 능동적 대응이 필요한 정상·비정형 업무",
  },
  {
    level: 4,
    shortLabel: "4 (감독·기획)",
    title: "④ 감독·기획입안업무",
    description:
      "상사의 요점지시를 받아 조건변화가 많은 비정형 업무를 수행하거나, 현행 업무를 개선·입안하는 수준의 기획업무",
  },
  {
    level: 5,
    shortLabel: "5 (정책·총괄)",
    title: "⑤ 관리·통솔·회사 정책 조정업무",
    description:
      "상사의 포괄적 지시 하 정책조정 및 비정형 업무 총괄·예외사항 처리, 창의적이고 복잡하며 단위작업 수행 시 전문지식이 필요한 수준",
  },
];

export const PROFICIENCY_RUBRIC: ReadonlyArray<{
  level: Score1To5;
  shortLabel: string;
  title: string;
  description: string;
}> = [
  {
    level: 1,
    shortLabel: "1 (지원하 수행)",
    title: "① 원조를 받아 할 수 있다",
    description: "지원이나 지시를 받으면서 일정한 범위의 업무를 처리할 수 있는 단계",
  },
  {
    level: 2,
    shortLabel: "2 (부분자립)",
    title: "② 원조를 받으며 혼자 힘으로 할 수 있다",
    description: "어느 정도의 지원이나 지시를 받으면서 업무를 처리할 수 있으며 가끔 오류를 범할 수 있는 단계",
  },
  {
    level: 3,
    shortLabel: "3 (독립수행)",
    title: "③ 혼자 힘으로 할 수 있다",
    description: "지원이나 지시 없이 범위를 다소 넓혀가면서 혼자 업무를 처리할 수 있으며 오류를 범하지 않는 단계",
  },
  {
    level: 4,
    shortLabel: "4 (후배지도)",
    title: "④ 완전하게 할 수 있다 (지도 가능)",
    description: "혼자서 업무를 수행할 수 있으며, 폭넓은 분야에서 후배나 부하직원을 지도할 수 있는 단계",
  },
  {
    level: 5,
    shortLabel: "5 (책임·응용)",
    title: "⑤ 완전하게 할 수 있다 (책임·변화대응)",
    description: "해당 업무에 대해서 책임을 지고 응용 및 환경 변화에 주도적으로 대응할 수 있는 단계",
  },
];

export const APPROVER_RANKS = ["담당자", "주임", "계장", "대리", "과장", "차장", "부장", "수석", "임원", "사장"] as const;

export const SURVEY_STATUSES = ["작성중", "1차검토", "확인완료"] as const;
export type SurveyStatus = (typeof SURVEY_STATUSES)[number];

export const FREQ_PERIODS = ["DAY", "WEEK", "MONTH", "QUARTER", "HALF", "YEAR"] as const;
export type FreqPeriod = (typeof FREQ_PERIODS)[number];

/** 인사팀 직무조사표 엑셀 수식과 동일한 연간 발생빈도 환산 계수 (주 5일·52주 기준, 1일 = 8시간) */
export const FREQ_PERIOD_META: Record<FreqPeriod, { label: string; annualMultiplier: number; hint: string }> = {
  DAY: { label: "일", annualMultiplier: 260, hint: "일 단위 발생 (연 260일 환산)" },
  WEEK: { label: "주", annualMultiplier: 52, hint: "주 단위 발생 (연 52주 환산)" },
  MONTH: { label: "월", annualMultiplier: 12, hint: "월 단위 발생 (연 12개월 환산)" },
  QUARTER: { label: "분기", annualMultiplier: 4, hint: "분기 단위 발생 (연 4분기 환산)" },
  HALF: { label: "반기", annualMultiplier: 2, hint: "반기 단위 발생 (연 2회 환산)" },
  YEAR: { label: "년", annualMultiplier: 1, hint: "연 단위 발생 (연 1회 환산)" },
};

export const DURATION_UNITS = ["M", "H", "D"] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number];

export const DURATION_UNIT_META: Record<DurationUnit, { label: string; short: string; hoursPerUnit: number }> = {
  M: { label: "분 (M)", short: "M", hoursPerUnit: 1 / 60 },
  H: { label: "시간 (H)", short: "H", hoursPerUnit: 1 },
  D: { label: "일 (D·8시간)", short: "D", hoursPerUnit: 8 },
};

export const FOREIGN_LANG_GRADES: ReadonlyArray<{ grade: Score1To5; label: string }> = [
  { grade: 1, label: "① 독해정도 가능" },
  { grade: 2, label: "② 독해·작문정도 가능" },
  { grade: 3, label: "③ 회화·독해·작문정도 가능" },
  { grade: 4, label: "④ 회화·독해·작문정도 능숙" },
  { grade: 5, label: "⑤ 현지인 수준" },
];

export const IT_SKILL_OPTIONS = ["EXCEL", "MS-WORD", "HWP", "POWER POINT", "ACCESS", "ERP(K-System)", "BI/데이터분석"] as const;

export const IT_SKILL_GRADES: ReadonlyArray<{ grade: 1 | 2 | 3; label: string }> = [
  { grade: 1, label: "① 초급단계" },
  { grade: 2, label: "② 중급단계" },
  { grade: 3, label: "③ 고급단계" },
];

// ============================================================================
// 2. 데이터 타입 정의 (Ⅰ~Ⅴ장 전체)
// ============================================================================

export type JobPurposeItem = {
  unitWork: string;
  purpose: string;
};

export type JobCareerItem = {
  jobName: string;
  duration: string;
};

export type ForeignLangItem = {
  name: string;
  levelText: string;
};

/** Ⅴ. 직무수행요건 (직무명세서) */
export type JobSurveySpec = {
  majors: [string, string, string];
  license: string;
  ageRange: string;
  foreignLanguages: [ForeignLangItem, ForeignLangItem, ForeignLangItem];
  foreignLangGrade: Score1To5 | null;
  itSkills: string[];
  itSkillGrade: 1 | 2 | 3 | null;
  requiredKnowledge: string;
  requiredTraining: string;
  requiredSkills: string;
  careerHistory: JobCareerItem[];
  transferableJobs: string;
  masteryMonths: number | null;
  workPlacePct: {
    office: number;
    outside: number;
    plant: number;
    etc: number;
  };
  workPosturePct: {
    sitting: number;
    standing: number;
    walking: number;
    bending: number;
  };
  hasHazard: boolean | null;
  hazardNote: string;
  equipments: {
    pc: boolean;
    machinery: boolean;
    etcText: string;
  };
};

/** Ⅳ. 직무내용 한 행 */
export type JobSurveyDutyInput = {
  id?: string;
  unitWork: string;
  processDesc: string;
  categoryCodes: string[];
  approverRank: string;
  difficulty: Score1To5;
  proficiency: Score1To5;
  freqPeriod: FreqPeriod;
  freqCount: number;
  durationValue: number;
  durationUnit: DurationUnit;
};

export type JobSurveyDutyComputed = JobSurveyDutyInput & {
  annualOccurrences: number;
  hoursPerOccurrence: number;
  annualHours: number;
  weightPct: number;
};

export type JobSurveyDocument = {
  surveyId: number | null;
  userId: string;
  userName: string;
  surveyYear: number;
  teamCode: string;
  deptName: string;
  jobTitle: string;
  positionName: string;
  supervisorName: string;
  subordinateNames: string;
  reviewer1Name: string;
  reviewer2Name: string;
  status: SurveyStatus;
  jobOverview: string;
  purposes: JobPurposeItem[];
  duties: JobSurveyDutyComputed[];
  spec: JobSurveySpec;
  revNo: number;
  updatedAt: string | null;
};

// ============================================================================
// 3. 기본값 정규화 및 검증 유틸리티
// ============================================================================

export function isScore1To5(v: unknown): v is Score1To5 {
  return v === 1 || v === 2 || v === 3 || v === 4 || v === 5;
}

export function clampScore1To5(v: unknown, fallback: Score1To5 = 3): Score1To5 {
  const n = Math.round(Number(v));
  return isScore1To5(n) ? n : fallback;
}

export function isFreqPeriod(v: unknown): v is FreqPeriod {
  return typeof v === "string" && (FREQ_PERIODS as readonly string[]).includes(v);
}

export function isDurationUnit(v: unknown): v is DurationUnit {
  return typeof v === "string" && (DURATION_UNITS as readonly string[]).includes(v);
}

export function isSurveyStatus(v: unknown): v is SurveyStatus {
  return typeof v === "string" && (SURVEY_STATUSES as readonly string[]).includes(v);
}

function cleanPct(v: unknown, fallback = 0): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(100, Math.round(n * 10) / 10);
}

export function emptyJobSurveySpec(): JobSurveySpec {
  return {
    majors: ["", "", ""],
    license: "",
    ageRange: "",
    foreignLanguages: [
      { name: "", levelText: "" },
      { name: "", levelText: "" },
      { name: "", levelText: "" },
    ],
    foreignLangGrade: null,
    itSkills: ["EXCEL", "MS-WORD", "POWER POINT"],
    itSkillGrade: 2,
    requiredKnowledge: "",
    requiredTraining: "",
    requiredSkills: "",
    careerHistory: [{ jobName: "", duration: "" }],
    transferableJobs: "",
    masteryMonths: null,
    workPlacePct: { office: 100, outside: 0, plant: 0, etc: 0 },
    workPosturePct: { sitting: 90, standing: 5, walking: 5, bending: 0 },
    hasHazard: false,
    hazardNote: "",
    equipments: { pc: true, machinery: false, etcText: "" },
  };
}

export function normalizeJobSurveySpec(raw: unknown): JobSurveySpec {
  const base = emptyJobSurveySpec();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;

  const majorsRaw = Array.isArray(r.majors) ? r.majors : [];
  const majors: [string, string, string] = [
    String(majorsRaw[0] ?? "").trim().slice(0, 80),
    String(majorsRaw[1] ?? "").trim().slice(0, 80),
    String(majorsRaw[2] ?? "").trim().slice(0, 80),
  ];

  const langsRaw = Array.isArray(r.foreignLanguages) ? r.foreignLanguages : [];
  const normLang = (item: unknown): ForeignLangItem => {
    const obj = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    return {
      name: String(obj.name ?? "").trim().slice(0, 40),
      levelText: String(obj.levelText ?? "").trim().slice(0, 40),
    };
  };
  const foreignLanguages: [ForeignLangItem, ForeignLangItem, ForeignLangItem] = [
    normLang(langsRaw[0]),
    normLang(langsRaw[1]),
    normLang(langsRaw[2]),
  ];

  const careerRaw = Array.isArray(r.careerHistory) ? r.careerHistory : [];
  const careerHistory = careerRaw
    .slice(0, 10)
    .map((item) => {
      const obj = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      return {
        jobName: String(obj.jobName ?? "").trim().slice(0, 120),
        duration: String(obj.duration ?? "").trim().slice(0, 50),
      };
    })
    .filter((c, idx) => idx === 0 || c.jobName || c.duration);

  const wp = r.workPlacePct && typeof r.workPlacePct === "object" ? (r.workPlacePct as Record<string, unknown>) : {};
  const wpos = r.workPosturePct && typeof r.workPosturePct === "object" ? (r.workPosturePct as Record<string, unknown>) : {};
  const eq = r.equipments && typeof r.equipments === "object" ? (r.equipments as Record<string, unknown>) : {};

  const fg = Number(r.foreignLangGrade);
  const ig = Number(r.itSkillGrade);
  const mm = r.masteryMonths === null || r.masteryMonths === "" || r.masteryMonths === undefined ? null : Math.round(Number(r.masteryMonths));

  return {
    majors,
    license: String(r.license ?? "").trim().slice(0, 200),
    ageRange: String(r.ageRange ?? "").trim().slice(0, 60),
    foreignLanguages,
    foreignLangGrade: isScore1To5(fg) ? fg : null,
    itSkills: Array.isArray(r.itSkills)
      ? [...new Set(r.itSkills.map((s) => String(s ?? "").trim().slice(0, 40)).filter(Boolean))].slice(0, 15)
      : base.itSkills,
    itSkillGrade: ig === 1 || ig === 2 || ig === 3 ? ig : null,
    requiredKnowledge: String(r.requiredKnowledge ?? "").replace(/\r\n?/g, "\n").slice(0, 6000),
    requiredTraining: String(r.requiredTraining ?? "").replace(/\r\n?/g, "\n").slice(0, 6000),
    requiredSkills: String(r.requiredSkills ?? "").replace(/\r\n?/g, "\n").slice(0, 6000),
    careerHistory: careerHistory.length > 0 ? careerHistory : [{ jobName: "", duration: "" }],
    transferableJobs: String(r.transferableJobs ?? "").trim().slice(0, 300),
    masteryMonths: mm !== null && Number.isFinite(mm) && mm >= 0 && mm <= 600 ? mm : null,
    workPlacePct: {
      office: cleanPct(wp.office, base.workPlacePct.office),
      outside: cleanPct(wp.outside, base.workPlacePct.outside),
      plant: cleanPct(wp.plant, base.workPlacePct.plant),
      etc: cleanPct(wp.etc, base.workPlacePct.etc),
    },
    workPosturePct: {
      sitting: cleanPct(wpos.sitting, base.workPosturePct.sitting),
      standing: cleanPct(wpos.standing, base.workPosturePct.standing),
      walking: cleanPct(wpos.walking, base.workPosturePct.walking),
      bending: cleanPct(wpos.bending, base.workPosturePct.bending),
    },
    hasHazard: typeof r.hasHazard === "boolean" ? r.hasHazard : false,
    hazardNote: String(r.hazardNote ?? "").trim().slice(0, 300),
    equipments: {
      pc: typeof eq.pc === "boolean" ? eq.pc : true,
      machinery: typeof eq.machinery === "boolean" ? eq.machinery : false,
      etcText: String(eq.etcText ?? "").trim().slice(0, 150),
    },
  };
}

export function normalizeJobPurposes(raw: unknown): JobPurposeItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 30)
    .map((item) => {
      const obj = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      return {
        unitWork: String(obj.unitWork ?? "").trim().slice(0, 120),
        purpose: String(obj.purpose ?? "").trim().slice(0, 500),
      };
    })
    .filter((p) => p.unitWork || p.purpose);
}

// ============================================================================
// 4. 직무량(발생빈도 × 소요시간) ➔ 연간 표준공수 및 업무비중(100%) 환산
// ============================================================================

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * 최대 잔차법(Largest Remainder Method)으로 소수 첫째 자리 비중(%)의 합계가 정확히 100.0%가 되게 배분합니다.
 */
export function distributeExact100Pct(values: readonly number[]): number[] {
  const clean = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = clean.reduce((sum, v) => sum + v, 0);
  if (total <= 0 || clean.length === 0) return clean.map(() => 0);

  const exactTenths = clean.map((v) => (v / total) * 1000);
  const floors = exactTenths.map((t) => Math.floor(t + 1e-9));
  let remainder = 1000 - floors.reduce((sum, f) => sum + f, 0);

  const order = exactTenths
    .map((t, idx) => ({ idx, frac: t - floors[idx], val: clean[idx] }))
    .sort((a, b) => b.frac - a.frac || b.val - a.val || a.idx - b.idx);

  for (let i = 0; i < order.length && remainder > 0; i++) {
    floors[order[i].idx] += 1;
    remainder -= 1;
  }

  return floors.map((f) => f / 10);
}

/** 세부업무 1행의 연간 발생횟수, 1회 소요시간(H), 연간 표준시간(H) 계산 */
export function computeDutyHours(duty: Pick<JobSurveyDutyInput, "freqPeriod" | "freqCount" | "durationValue" | "durationUnit">): {
  annualOccurrences: number;
  hoursPerOccurrence: number;
  annualHours: number;
} {
  const period = isFreqPeriod(duty.freqPeriod) ? duty.freqPeriod : "MONTH";
  const unit = isDurationUnit(duty.durationUnit) ? duty.durationUnit : "H";
  const count = Number.isFinite(duty.freqCount) && duty.freqCount > 0 ? duty.freqCount : 0;
  const durVal = Number.isFinite(duty.durationValue) && duty.durationValue > 0 ? duty.durationValue : 0;

  const annualOccurrences = round2(count * FREQ_PERIOD_META[period].annualMultiplier);
  const hoursPerOccurrence = round2(durVal * DURATION_UNIT_META[unit].hoursPerUnit);
  const annualHours = round2(count * FREQ_PERIOD_META[period].annualMultiplier * durVal * DURATION_UNIT_META[unit].hoursPerUnit);
  return { annualOccurrences, hoursPerOccurrence, annualHours };
}

/** 전체 세부업무 행의 연간 표준시간(H)과 업무비중(합계 100.0%)을 일괄 계산합니다. */
export function recalculateDuties(duties: readonly JobSurveyDutyInput[]): JobSurveyDutyComputed[] {
  const pre = duties.map((d) => {
    const freqPeriod = isFreqPeriod(d.freqPeriod) ? d.freqPeriod : "MONTH";
    const durationUnit = isDurationUnit(d.durationUnit) ? d.durationUnit : "H";
    const freqCount = Number.isFinite(Number(d.freqCount)) && Number(d.freqCount) >= 0 ? round2(Number(d.freqCount)) : 0;
    const durationValue =
      Number.isFinite(Number(d.durationValue)) && Number(d.durationValue) >= 0 ? round2(Number(d.durationValue)) : 0;
    const norm: JobSurveyDutyInput = {
      ...d,
      unitWork: String(d.unitWork ?? "").trim().slice(0, 120),
      processDesc: String(d.processDesc ?? "").trim().slice(0, 500),
      categoryCodes: [...new Set((d.categoryCodes ?? []).map((c) => String(c).trim()).filter(Boolean))],
      approverRank: String(d.approverRank ?? "").trim().slice(0, 50) || "팀장",
      difficulty: clampScore1To5(d.difficulty, 3),
      proficiency: clampScore1To5(d.proficiency, 3),
      freqPeriod,
      freqCount,
      durationValue,
      durationUnit,
    };
    return { norm, hours: computeDutyHours(norm) };
  });

  const weights = distributeExact100Pct(pre.map((p) => p.hours.annualHours));
  return pre.map((p, i) => ({
    ...p.norm,
    ...p.hours,
    weightPct: weights[i] ?? 0,
  }));
}

// ============================================================================
// 5. 작성지침(객관성·사실주의) 표현 점검기
// ============================================================================

const WISHFUL_PATTERNS: ReadonlyArray<{ re: RegExp; hint: string }> = [
  {
    re: /(?:하고\s*싶|할\s*수도\s*있|할\s*예정|할\s*계획이|희망함|바란다|였으면)/,
    hint: "작성지침 6항: '~하고 싶다', '~할 수도 있다', '~예정' 등 희망·추측 표현 대신 현재 실제 수행하는 업무를 기재해 주세요.",
  },
  {
    re: /(?:것\s*같다|것으로\s*보임|아마도|대략적)/,
    hint: "작성지침 7항: 추측성 문구 대신 사실과 근거에 기반한 객관적 표현으로 기술해 주세요.",
  },
  {
    re: /(?:등등|기타\s*일체|제반\s*모든\s*일|열심히|최선을\s*다해)/,
    hint: "작성지침 8항: 포괄적·추상적 표현이나 막연한 문구('등등', '열심히') 대신 구체적인 수행 절차를 기재해 주세요.",
  },
];

/** 인사팀 작성지침(6·7·8항)에 어긋나는 추측·희망·모호 표현이 있는지 점검합니다 (저장을 막지는 않음). */
export function checkFactBasedWriting(...texts: Array<string | null | undefined>): string[] {
  const warnings = new Set<string>();
  for (const t of texts) {
    if (!t || !t.trim()) continue;
    for (const p of WISHFUL_PATTERNS) {
      if (p.re.test(t)) warnings.add(p.hint);
    }
  }
  return [...warnings];
}

// ============================================================================
// 6. 실제 업무일지(WorkLog) 실적 집계 ➔ 직무조사표 자동 환산 및 계획 대비 실적 비교
// ============================================================================

export type ActualCategoryStat = {
  categoryCode: string | null;
  group: string;
  categoryName: string;
  remark: string;
  logCount: number;
  taskCount: number;
  workDays: number;
  totalMinutes: number;
  avgDifficulty: number | null;
  sampleTitles: string[];
  lastWorkDate: string | null;
};

export function inclusiveDaysBetween(fromIso: string, toIso: string): number {
  if (!isIsoDate(fromIso) || !isIsoDate(toIso) || fromIso > toIso) return 1;
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIso.split("-").map(Number);
  const diffMs = Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd);
  return Math.max(1, Math.round(diffMs / 86_400_000) + 1);
}

/**
 * 실제 일지의 발생 건수와 총 기록시간(분), 분석 기간(일수)으로부터
 * 인사팀 직무조사표 형식의 (주기, 빈도 횟수, 1회 소요시간, 시간 단위)를 자연스럽게 역산합니다.
 */
export function inferWorkloadFromActual(input: {
  logCount: number;
  totalMinutes: number;
  periodDays: number;
}): {
  freqPeriod: FreqPeriod;
  freqCount: number;
  durationValue: number;
  durationUnit: DurationUnit;
} {
  const count = Math.max(1, input.logCount);
  const days = Math.max(1, input.periodDays);
  const annualizedCount = (count / days) * 365;

  let freqPeriod: FreqPeriod = "MONTH";
  if (annualizedCount >= 180) freqPeriod = "DAY";
  else if (annualizedCount >= 36) freqPeriod = "WEEK";
  else if (annualizedCount >= 8) freqPeriod = "MONTH";
  else if (annualizedCount >= 3) freqPeriod = "QUARTER";
  else if (annualizedCount >= 1.5) freqPeriod = "HALF";
  else freqPeriod = "YEAR";

  const rawFreqCount = annualizedCount / FREQ_PERIOD_META[freqPeriod].annualMultiplier;
  const freqCount = Math.max(0.5, Math.round(rawFreqCount * 2) / 2);

  // 작업시간이 기록되어 있으면 평균 작업시간을 쓰고, 아직 시간 기록이 없으면 건당 기본 1시간으로 초안을 잡습니다.
  const avgMinutes = input.totalMinutes > 0 ? input.totalMinutes / count : 60;

  if (avgMinutes < 60) {
    const mins = Math.max(5, Math.round(avgMinutes / 5) * 5);
    return { freqPeriod, freqCount, durationValue: mins, durationUnit: "M" };
  }
  if (avgMinutes >= 480 && Math.abs(avgMinutes / 480 - Math.round((avgMinutes / 480) * 2) / 2) < 0.15) {
    const daysVal = Math.max(0.5, Math.round((avgMinutes / 480) * 2) / 2);
    return { freqPeriod, freqCount, durationValue: daysVal, durationUnit: "D" };
  }
  const hoursVal = Math.max(0.5, Math.round((avgMinutes / 60) * 2) / 2);
  return { freqPeriod, freqCount, durationValue: hoursVal, durationUnit: "H" };
}

/** 실제 업무일지 통계 목록으로부터 Ⅳ. 직무내용 초안 행들을 자동 생성합니다. */
export function buildDutiesFromActualStats(
  stats: readonly ActualCategoryStat[],
  periodDays: number,
  defaultApproverRank = "부장"
): JobSurveyDutyComputed[] {
  const active = stats
    .filter((s) => s.logCount > 0)
    .slice()
    .sort((a, b) => {
      const g = a.group.localeCompare(b.group, "ko");
      if (g !== 0) return g;
      return b.totalMinutes - a.totalMinutes || b.logCount - a.logCount;
    });

  const drafts: JobSurveyDutyInput[] = active.map((s, idx) => {
    const inferred = inferWorkloadFromActual({
      logCount: s.logCount,
      totalMinutes: s.totalMinutes,
      periodDays,
    });
    const processBase = s.remark ? `${s.categoryName} (${s.remark.slice(0, 120)})` : s.categoryName;
    return {
      id: `auto-${s.categoryCode ?? "uncat"}-${idx}`,
      unitWork: s.group || "기타업무",
      processDesc: processBase || "실제 수행 업무",
      categoryCodes: s.categoryCode ? [s.categoryCode] : [],
      approverRank: defaultApproverRank,
      difficulty: clampScore1To5(s.avgDifficulty, 3),
      proficiency: 3,
      ...inferred,
    };
  });

  return recalculateDuties(drafts);
}

export type DutyComparisonRow = {
  dutyIndex: number;
  unitWork: string;
  processDesc: string;
  approverRank: string;
  difficulty: Score1To5;
  proficiency: Score1To5;
  planAnnualHours: number;
  planPeriodHours: number;
  planWeightPct: number;
  actualLogCount: number;
  actualTaskCount: number;
  actualHours: number;
  actualWeightPct: number;
  weightDeltaPct: number;
  matchedCategoryCodes: string[];
  sampleTitles: string[];
};

export type UnitWorkComparisonRow = {
  unitWork: string;
  dutyCount: number;
  planAnnualHours: number;
  planWeightPct: number;
  actualHours: number;
  actualLogCount: number;
  actualWeightPct: number;
  weightDeltaPct: number;
};

export type PlanVsActualSummary = {
  periodDays: number;
  usedCountFallbackForWeight: boolean;
  totalPlanAnnualHours: number;
  totalPlanPeriodHours: number;
  totalActualHours: number;
  totalActualLogs: number;
  totalActualTasks: number;
  plannedWeightedDifficulty: number;
  actualWeightedDifficulty: number;
  plannedWeightedProficiency: number;
  highDifficultyPlanSharePct: number;
  highDifficultyActualSharePct: number;
  alignmentScorePct: number;
  dutyRows: DutyComparisonRow[];
  unitRows: UnitWorkComparisonRow[];
  unmappedActuals: Array<ActualCategoryStat & { actualHours: number; actualWeightPct: number }>;
};

/**
 * 계획(직무조사표 Ⅳ.직무내용)과 실제(업무일지 집계)를 매칭하여
 * 업무비중(100%) 편차, 기간 표준공수 대비 실제 투입공수, 난이도 가중 지표, 미반영 실제 업무를 산출합니다.
 */
export function comparePlanVsActual(input: {
  duties: readonly JobSurveyDutyComputed[];
  actualStats: readonly ActualCategoryStat[];
  periodDays: number;
}): PlanVsActualSummary {
  const periodDays = Math.max(1, input.periodDays);
  const periodFactor = periodDays / 365;
  const duties = recalculateDuties(input.duties);
  const activeStats = input.actualStats.filter((s) => s.logCount > 0);

  // 각 실적 구분(ActualCategoryStat)이 어느 직무내용 행(dutyIndex)들에 귀속되는지 결정 (중복 집계 방지!)
  const dutyBuckets = duties.map(() => ({
    logCount: 0,
    taskCount: 0,
    minutes: 0,
    matchedCodes: [] as string[],
    sampleTitles: [] as string[],
  }));

  const unmappedRaw: ActualCategoryStat[] = [];

  for (const stat of activeStats) {
    let matchedIndices: number[] = [];

    // 1순위: 직무내용 행에 명시적으로 연결된 일지 구분 코드(categoryCodes)
    if (stat.categoryCode) {
      matchedIndices = duties
        .map((d, idx) => (d.categoryCodes.includes(stat.categoryCode!) ? idx : -1))
        .filter((idx) => idx >= 0);
    }

    // 2순위: 명시적 연결이 없을 때 단위업무(분야) + 세부업무명 포함 일치 매칭
    if (matchedIndices.length === 0 && stat.categoryName) {
      const catGroupKey = normalizeKey(stat.group);
      const catNameKey = normalizeKey(stat.categoryName);
      if (catNameKey.length >= 2) {
        matchedIndices = duties
          .map((d, idx) => {
            const uKey = normalizeKey(d.unitWork);
            const pKey = normalizeKey(d.processDesc);
            const sameUnit = !catGroupKey || !uKey || uKey === catGroupKey || uKey.includes(catGroupKey) || catGroupKey.includes(uKey);
            const nameMatch = pKey.includes(catNameKey) || catNameKey.includes(pKey);
            return sameUnit && nameMatch ? idx : -1;
          })
          .filter((idx) => idx >= 0);
      }
    }

    if (matchedIndices.length === 0) {
      unmappedRaw.push(stat);
      continue;
    }

    // 하나의 일지 구분이 여러 세부업무 행에 연결된 경우 계획 연간공수 비율(동일하면 균등)로 안분하여 이중 합산 방지
    const subTotalPlan = matchedIndices.reduce((s, idx) => s + duties[idx].annualHours, 0);
    for (const idx of matchedIndices) {
      const share = subTotalPlan > 0 ? duties[idx].annualHours / subTotalPlan : 1 / matchedIndices.length;
      const b = dutyBuckets[idx];
      b.logCount += round2(stat.logCount * share);
      b.taskCount += round2(stat.taskCount * share);
      b.minutes += stat.totalMinutes * share;
      if (stat.categoryCode && !b.matchedCodes.includes(stat.categoryCode)) {
        b.matchedCodes.push(stat.categoryCode);
      }
      for (const title of stat.sampleTitles) {
        if (b.sampleTitles.length < 5 && !b.sampleTitles.includes(title)) b.sampleTitles.push(title);
      }
    }
  }

  // 실제 비중(100%) 산출 기준: 시간 기록이 1건이라도 있으면 시간(minutes) 기준, 전부 시간 미입력이면 건수 기준 폴백
  const totalLoggedMinutes = activeStats.reduce((s, a) => s + a.totalMinutes, 0);
  const usedCountFallbackForWeight = totalLoggedMinutes <= 0 && activeStats.some((a) => a.logCount > 0);

  const allActualDrivers = [
    ...dutyBuckets.map((b) => (usedCountFallbackForWeight ? b.logCount : b.minutes)),
    ...unmappedRaw.map((u) => (usedCountFallbackForWeight ? u.logCount : u.totalMinutes)),
  ];
  const allActualWeights = distributeExact100Pct(allActualDrivers);

  const dutyRows: DutyComparisonRow[] = duties.map((d, idx) => {
    const b = dutyBuckets[idx];
    const planPeriodHours = round1(d.annualHours * periodFactor);
    const actualHours = round1(b.minutes / 60);
    const actualWeightPct = allActualWeights[idx] ?? 0;
    return {
      dutyIndex: idx,
      unitWork: d.unitWork,
      processDesc: d.processDesc,
      approverRank: d.approverRank,
      difficulty: d.difficulty,
      proficiency: d.proficiency,
      planAnnualHours: round1(d.annualHours),
      planPeriodHours,
      planWeightPct: d.weightPct,
      actualLogCount: round1(b.logCount),
      actualTaskCount: round1(b.taskCount),
      actualHours,
      actualWeightPct,
      weightDeltaPct: round1(actualWeightPct - d.weightPct),
      matchedCategoryCodes: b.matchedCodes,
      sampleTitles: b.sampleTitles,
    };
  });

  const unmappedActuals = unmappedRaw.map((u, i) => ({
    ...u,
    actualHours: round1(u.totalMinutes / 60),
    actualWeightPct: allActualWeights[duties.length + i] ?? 0,
  }));

  // 단위업무(분야)별 요약 집계
  const unitMap = new Map<string, UnitWorkComparisonRow>();
  for (const r of dutyRows) {
    const key = r.unitWork || "미지정";
    const cur = unitMap.get(key) ?? {
      unitWork: key,
      dutyCount: 0,
      planAnnualHours: 0,
      planWeightPct: 0,
      actualHours: 0,
      actualLogCount: 0,
      actualWeightPct: 0,
      weightDeltaPct: 0,
    };
    cur.dutyCount += 1;
    cur.planAnnualHours = round1(cur.planAnnualHours + r.planAnnualHours);
    cur.planWeightPct = round1(cur.planWeightPct + r.planWeightPct);
    cur.actualHours = round1(cur.actualHours + r.actualHours);
    cur.actualLogCount = round1(cur.actualLogCount + r.actualLogCount);
    cur.actualWeightPct = round1(cur.actualWeightPct + r.actualWeightPct);
    cur.weightDeltaPct = round1(cur.actualWeightPct - cur.planWeightPct);
    unitMap.set(key, cur);
  }
  for (const u of unmappedActuals) {
    const key = `[미반영] ${u.group || "미분류"}`;
    const cur = unitMap.get(key) ?? {
      unitWork: key,
      dutyCount: 0,
      planAnnualHours: 0,
      planWeightPct: 0,
      actualHours: 0,
      actualLogCount: 0,
      actualWeightPct: 0,
      weightDeltaPct: 0,
    };
    cur.actualHours = round1(cur.actualHours + u.actualHours);
    cur.actualLogCount = round1(cur.actualLogCount + u.logCount);
    cur.actualWeightPct = round1(cur.actualWeightPct + u.actualWeightPct);
    cur.weightDeltaPct = round1(cur.actualWeightPct - cur.planWeightPct);
    unitMap.set(key, cur);
  }

  const totalPlanAnnualHours = round1(duties.reduce((s, d) => s + d.annualHours, 0));
  const totalPlanPeriodHours = round1(totalPlanAnnualHours * periodFactor);
  const totalActualHours = round1(totalLoggedMinutes / 60);
  const totalActualLogs = activeStats.reduce((s, a) => s + a.logCount, 0);
  const totalActualTasks = activeStats.reduce((s, a) => s + a.taskCount, 0);

  const plannedWeightedDifficulty =
    duties.length > 0 ? round2(duties.reduce((s, d) => s + d.difficulty * (d.weightPct / 100), 0)) : 0;
  const plannedWeightedProficiency =
    duties.length > 0 ? round2(duties.reduce((s, d) => s + d.proficiency * (d.weightPct / 100), 0)) : 0;

  // 실제 가중 난이도: 매칭된 직무의 난이도 + 미매칭 일지의 평균 난이도(없으면 3)를 실제 비중으로 가중 평균
  const actualWeightedDifficulty =
    totalActualLogs > 0
      ? round2(
          dutyRows.reduce((s, r) => s + r.difficulty * (r.actualWeightPct / 100), 0) +
            unmappedActuals.reduce((s, u) => s + (u.avgDifficulty ?? 3) * (u.actualWeightPct / 100), 0)
        )
      : 0;

  const highDifficultyPlanSharePct = round1(
    dutyRows.filter((r) => r.difficulty >= 4).reduce((s, r) => s + r.planWeightPct, 0)
  );
  const highDifficultyActualSharePct = round1(
    dutyRows.filter((r) => r.difficulty >= 4).reduce((s, r) => s + r.actualWeightPct, 0) +
      unmappedActuals.filter((u) => (u.avgDifficulty ?? 0) >= 4).reduce((s, u) => s + u.actualWeightPct, 0)
  );

  // 계획 vs 실적 비중 일치도 (0 ~ 100%): 100 - 0.5 * Σ|계획비중 - 실제비중|
  const totalL1Diff =
    dutyRows.reduce((s, r) => s + Math.abs(r.actualWeightPct - r.planWeightPct), 0) +
    unmappedActuals.reduce((s, u) => s + u.actualWeightPct, 0);
  const alignmentScorePct =
    duties.length > 0 && totalActualLogs > 0 ? Math.max(0, round1(100 - totalL1Diff / 2)) : 0;

  return {
    periodDays,
    usedCountFallbackForWeight,
    totalPlanAnnualHours,
    totalPlanPeriodHours,
    totalActualHours,
    totalActualLogs,
    totalActualTasks,
    plannedWeightedDifficulty,
    actualWeightedDifficulty,
    plannedWeightedProficiency,
    highDifficultyPlanSharePct,
    highDifficultyActualSharePct,
    alignmentScorePct,
    dutyRows,
    unitRows: [...unitMap.values()],
    unmappedActuals,
  };
}

// ============================================================================
// 7. 인사팀 양식 그대로 엑셀(.xls HTML Workbook) 내보내기
// ============================================================================

function escHtml(value: string | number | null | undefined): string {
  const s = String(value ?? "");
  // 엑셀 수식 인젝션(=, +, -, @) 방지
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return safe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\n/g, "<br/>");
}

/**
 * 인사팀 [직무조사표(직무기술서+직무명세서)] 원본 레이아웃(Ⅰ~Ⅴ장)과
 * [인사평가 참고: 계획 대비 실제 업무일지 실적 비교표]를 하나의 엑셀 호환(.xls) 파일로 생성합니다.
 */
export function buildJobSurveyExcelHtml(
  doc: JobSurveyDocument,
  comparison: PlanVsActualSummary,
  periodLabel: string
): string {
  const spec = doc.spec;
  const freqCell = (d: JobSurveyDutyComputed, p: FreqPeriod) => (d.freqPeriod === p && d.freqCount > 0 ? String(d.freqCount) : "");

  const foreignSummary = spec.foreignLanguages
    .map((l, idx) => (l.name ? `제${idx + 1}외국어: ${l.name}${l.levelText ? ` (정도: ${l.levelText})` : ""}` : ""))
    .filter(Boolean)
    .join("   ");

  const foreignGradeLine = FOREIGN_LANG_GRADES.map((g) =>
    spec.foreignLangGrade === g.grade ? `● ${g.label.slice(2)}` : g.label
  ).join("    ");

  const itSkillLine = IT_SKILL_OPTIONS.map((k) => `${k} ( ${spec.itSkills.includes(k) ? "V" : " "} )`).join("    ");
  const itGradeLine = IT_SKILL_GRADES.map((g) =>
    spec.itSkillGrade === g.grade ? `● ${g.label.slice(2)}` : g.label
  ).join("      ");

  const thBlue = 'style="background:#99CCFF;border:1px solid #475569;padding:5px 8px;font-weight:bold;text-align:center;"';
  const thOrange = 'style="background:#FFCC99;border:1px solid #475569;padding:5px 8px;font-weight:bold;text-align:left;"';
  const tdBase = 'style="border:1px solid #64748b;padding:5px 8px;vertical-align:middle;"';
  const tdCenter = 'style="border:1px solid #64748b;padding:5px 8px;text-align:center;vertical-align:middle;"';
  const tdRight = 'style="border:1px solid #64748b;padding:5px 8px;text-align:right;vertical-align:middle;"';

  const dutyRowsHtml =
    doc.duties.length === 0
      ? `<tr><td colspan="14" ${tdCenter}>등록된 세부업무가 없습니다.</td></tr>`
      : doc.duties
          .map(
            (d) => `
      <tr>
        <td ${tdCenter}>${escHtml(d.unitWork)}</td>
        <td colspan="2" ${tdBase}>${escHtml(d.processDesc)}</td>
        <td ${tdCenter}>${escHtml(d.approverRank)}</td>
        <td ${tdRight}>${d.weightPct.toFixed(1)}%</td>
        <td ${tdCenter}>${d.difficulty}</td>
        <td ${tdCenter}>${d.proficiency}</td>
        <td ${tdCenter}>${escHtml(freqCell(d, "DAY"))}</td>
        <td ${tdCenter}>${escHtml(freqCell(d, "WEEK"))}</td>
        <td ${tdCenter}>${escHtml(freqCell(d, "MONTH"))}</td>
        <td ${tdCenter}>${escHtml(freqCell(d, "QUARTER"))}</td>
        <td ${tdCenter}>${escHtml(freqCell(d, "HALF"))}</td>
        <td ${tdCenter}>${escHtml(freqCell(d, "YEAR"))}</td>
        <td ${tdCenter}>${d.durationValue} ${d.durationUnit}</td>
      </tr>`
          )
          .join("");

  const purposeRowsHtml =
    doc.purposes.length === 0
      ? `<tr><td ${thBlue}>목적</td><td colspan="13" ${tdBase}>-</td></tr>`
      : doc.purposes
          .map(
            (p) =>
              `<tr><td ${thBlue}>목적 (${escHtml(p.unitWork)})</td><td colspan="13" ${tdBase}>${escHtml(p.purpose)}</td></tr>`
          )
          .join("");

  const careerRowsHtml = spec.careerHistory
    .map(
      (c, i) => `
      <tr>
        <td colspan="4" ${tdBase}>${escHtml(c.jobName)}</td>
        <td colspan="3" ${tdCenter}>${escHtml(c.duration)}</td>
        ${i === 0 ? `<td colspan="7" rowspan="${Math.max(1, spec.careerHistory.length)}" ${tdBase}>${escHtml(spec.transferableJobs)}</td>` : ""}
      </tr>`
    )
    .join("");

  const compRowsHtml = comparison.dutyRows
    .map(
      (r) => `
      <tr>
        <td ${tdCenter}>${escHtml(r.unitWork)}</td>
        <td colspan="3" ${tdBase}>${escHtml(r.processDesc)}</td>
        <td ${tdCenter}>${r.difficulty} / ${r.proficiency}</td>
        <td ${tdRight}>${r.planAnnualHours.toFixed(1)} H</td>
        <td ${tdRight}>${r.planPeriodHours.toFixed(1)} H</td>
        <td ${tdRight}>${r.planWeightPct.toFixed(1)}%</td>
        <td ${tdRight}>${r.actualLogCount}건</td>
        <td ${tdRight}>${r.actualHours.toFixed(1)} H</td>
        <td ${tdRight}>${r.actualWeightPct.toFixed(1)}%</td>
        <td ${tdRight}>${r.weightDeltaPct > 0 ? `+${r.weightDeltaPct.toFixed(1)}` : r.weightDeltaPct.toFixed(1)}%p</td>
        <td colspan="2" ${tdBase}>${escHtml(r.sampleTitles.slice(0, 3).join(", "))}</td>
      </tr>`
    )
    .join("");

  return `\uFEFF<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" lang="ko">
<head>
<meta charset="UTF-8" />
<title>직무조사표_${escHtml(doc.deptName)}_${escHtml(doc.userName)}_${doc.surveyYear}</title>
</head>
<body style="font-family:'Malgun Gothic','맑은 고딕',sans-serif;font-size:12px;">
<table style="border-collapse:collapse;width:100%;">
  <tr>
    <td colspan="14" style="font-size:18px;font-weight:bold;text-align:center;padding:12px;border:2px solid #1e293b;">
      직 무 조 사 표 (직무기술서 + 직무명세서) [${doc.surveyYear}년]
    </td>
  </tr>
  <tr><td colspan="14" style="padding:6px 2px;font-weight:bold;font-size:13px;">Ⅰ. 기본사항</td></tr>
  <tr>
    <td ${thBlue}>소 속</td>
    <td colspan="2" ${tdCenter}>${escHtml(doc.deptName)}</td>
    <td ${thBlue}>직무명</td>
    <td colspan="3" ${tdCenter}>${escHtml(doc.jobTitle)}</td>
    <td ${thBlue}>작성자</td>
    <td colspan="2" ${tdCenter}>${escHtml(doc.userName)}</td>
    <td ${thBlue}>직 위</td>
    <td colspan="3" ${tdCenter}>${escHtml(doc.positionName)}</td>
  </tr>
  <tr>
    <td rowspan="2" ${thBlue}>보고체계</td>
    <td ${thBlue}>직속상사</td>
    <td colspan="12" ${tdBase}>${escHtml(doc.supervisorName)}</td>
  </tr>
  <tr>
    <td ${thBlue}>부하직원</td>
    <td colspan="12" ${tdBase}>${escHtml(doc.subordinateNames)}</td>
  </tr>
  <tr>
    <td colspan="2" ${thBlue}>1차 확인자 (팀장)</td>
    <td colspan="5" ${tdCenter}>${escHtml(doc.reviewer1Name)}   (印)</td>
    <td colspan="2" ${thBlue}>2차 확인자 (부문장)</td>
    <td colspan="5" ${tdCenter}>${escHtml(doc.reviewer2Name)}   (印)</td>
  </tr>

  <tr><td colspan="14" style="padding:8px 2px 4px;font-weight:bold;font-size:13px;">Ⅱ. 직무개요</td></tr>
  <tr>
    <td colspan="14" ${tdBase}>${escHtml(doc.jobOverview)}</td>
  </tr>

  <tr><td colspan="14" style="padding:8px 2px 4px;font-weight:bold;font-size:13px;">Ⅲ. 직무목적</td></tr>
  ${purposeRowsHtml}

  <tr><td colspan="14" style="padding:8px 2px 4px;font-weight:bold;font-size:13px;">Ⅳ. 직무내용</td></tr>
  <tr>
    <td rowspan="2" ${thBlue}>단위업무</td>
    <td colspan="2" rowspan="2" ${thBlue}>세부업무 수행절차 (Process)</td>
    <td rowspan="2" ${thBlue}>전결권자</td>
    <td ${thBlue}>업무비중</td>
    <td rowspan="2" ${thBlue}>업무난이도<br/>(저)1~5(고)</td>
    <td rowspan="2" ${thBlue}>업무숙련도<br/>(저)1~5(고)</td>
    <td colspan="6" ${thBlue}>직무량 (발생빈도, 회)</td>
    <td rowspan="2" ${thBlue}>1회 소요시간<br/>(시간·단위)</td>
  </tr>
  <tr>
    <td ${thBlue}>100%</td>
    <td ${thBlue}>일</td>
    <td ${thBlue}>주</td>
    <td ${thBlue}>월</td>
    <td ${thBlue}>분기</td>
    <td ${thBlue}>반기</td>
    <td ${thBlue}>년</td>
  </tr>
  ${dutyRowsHtml}
  <tr>
    <td colspan="4" ${thBlue}>합 계 (연간 표준공수: ${comparison.totalPlanAnnualHours.toFixed(1)} H)</td>
    <td ${thBlue}>${doc.duties.reduce((s, d) => s + d.weightPct, 0).toFixed(1)}%</td>
    <td ${thBlue}>가중 ${comparison.plannedWeightedDifficulty.toFixed(2)}</td>
    <td ${thBlue}>가중 ${comparison.plannedWeightedProficiency.toFixed(2)}</td>
    <td colspan="7" ${tdBase}>고난도(4~5점) 계획 비중: ${comparison.highDifficultyPlanSharePct.toFixed(1)}%</td>
  </tr>

  <tr><td colspan="14" style="padding:8px 2px 4px;font-weight:bold;font-size:13px;">Ⅴ. 직무수행요건 (직무명세서)</td></tr>
  <tr><td colspan="14" ${thOrange}>1. 직무수행상 필요자격요건</td></tr>
  <tr>
    <td colspan="2" ${thBlue}>전 공</td>
    <td colspan="12" ${tdBase}>1순위 (${escHtml(spec.majors[0])})     2순위 (${escHtml(spec.majors[1])})     3순위 (${escHtml(spec.majors[2])})</td>
  </tr>
  <tr>
    <td colspan="2" ${thBlue}>자격증 / 면허</td>
    <td colspan="5" ${tdBase}>${escHtml(spec.license)}</td>
    <td colspan="2" ${thBlue}>적정연령</td>
    <td colspan="5" ${tdBase}>${escHtml(spec.ageRange)}</td>
  </tr>
  <tr>
    <td rowspan="2" ${thBlue}>외국어 능력</td>
    <td ${thBlue}>외국어명</td>
    <td colspan="12" ${tdBase}>${escHtml(foreignSummary)}</td>
  </tr>
  <tr>
    <td ${thBlue}>정 도</td>
    <td colspan="12" ${tdBase}>${escHtml(foreignGradeLine)}</td>
  </tr>
  <tr>
    <td rowspan="2" ${thBlue}>정보화 능력</td>
    <td ${thBlue}>항 목</td>
    <td colspan="12" ${tdBase}>${escHtml(itSkillLine)}</td>
  </tr>
  <tr>
    <td ${thBlue}>정 도</td>
    <td colspan="12" ${tdBase}>${escHtml(itGradeLine)}</td>
  </tr>
  <tr>
    <td colspan="2" ${thBlue}>필요지식</td>
    <td colspan="12" ${tdBase}>${escHtml(spec.requiredKnowledge)}</td>
  </tr>
  <tr>
    <td colspan="2" ${thBlue}>필요교육훈련</td>
    <td colspan="12" ${tdBase}>${escHtml(spec.requiredTraining)}</td>
  </tr>
  <tr>
    <td colspan="2" ${thBlue}>필요 Skill 및 역량</td>
    <td colspan="12" ${tdBase}>${escHtml(spec.requiredSkills)}</td>
  </tr>

  <tr><td colspan="14" ${thOrange}>2. 관련 직무</td></tr>
  <tr>
    <td colspan="7" ${thBlue}>과거~현재까지의 경험직무 (직무명 / 수행기간)</td>
    <td colspan="7" ${thBlue}>향후 이동가능 직무</td>
  </tr>
  ${careerRowsHtml}

  <tr>
    <td colspan="3" ${thOrange}>3. 현직무 숙련 도달기간(개월)</td>
    <td colspan="11" ${tdBase}>${spec.masteryMonths !== null ? `${spec.masteryMonths} 개월` : "-"}</td>
  </tr>

  <tr><td colspan="14" ${thOrange}>4. 작업조건 및 방법</td></tr>
  <tr>
    <td colspan="2" ${thBlue}>1) 작업장소</td>
    <td colspan="12" ${tdBase}>사무실 (${spec.workPlacePct.office}%), 사무실밖 (${spec.workPlacePct.outside}%), 현장 기계 (${spec.workPlacePct.plant}%), 기타 (${spec.workPlacePct.etc}%)</td>
  </tr>
  <tr>
    <td colspan="2" ${thBlue}>2) 작업자세</td>
    <td colspan="12" ${tdBase}>앉아있는 자세 (${spec.workPosturePct.sitting}%), 서있는 자세 (${spec.workPosturePct.standing}%), 걷는 자세 (${spec.workPosturePct.walking}%), 허리를 굽히거나 무릎 꿇는 자세 (${spec.workPosturePct.bending}%)</td>
  </tr>
  <tr>
    <td colspan="2" ${thBlue}>3) 위험요소</td>
    <td colspan="12" ${tdBase}>YES (${spec.hasHazard ? "V" : " "}), NO (${!spec.hasHazard ? "V" : " "}) ${spec.hazardNote ? `- ${escHtml(spec.hazardNote)}` : ""}</td>
  </tr>
  <tr>
    <td colspan="2" ${thBlue}>4) 취급장비</td>
    <td colspan="12" ${tdBase}>개인PC (${spec.equipments.pc ? "V" : " "}), 기계설비 (${spec.equipments.machinery ? "V" : " "}), 기타 (${escHtml(spec.equipments.etcText)})</td>
  </tr>

  <tr><td colspan="14" style="padding:12px 2px 4px;font-weight:bold;font-size:13px;">[인사평가 참고자료] 계획(직무조사표) 대비 실제 업무일지 실적 비교 (${escHtml(periodLabel)})</td></tr>
  <tr>
    <td ${thBlue}>단위업무</td>
    <td colspan="3" ${thBlue}>세부업무 수행절차</td>
    <td ${thBlue}>난이도/숙련도</td>
    <td ${thBlue}>연간 계획공수</td>
    <td ${thBlue}>기간 표준공수</td>
    <td ${thBlue}>계획 비중</td>
    <td ${thBlue}>실제 일지건수</td>
    <td ${thBlue}>실제 기록시간</td>
    <td ${thBlue}>실제 비중</td>
    <td ${thBlue}>비중 편차</td>
    <td colspan="2" ${thBlue}>실제 수행 주요 업무 근거</td>
  </tr>
  ${compRowsHtml}
  <tr>
    <td colspan="5" ${thBlue}>실적 비교 합계 (계획·실적 일치도: ${comparison.alignmentScorePct.toFixed(1)}%)</td>
    <td ${thBlue}>${comparison.totalPlanAnnualHours.toFixed(1)} H</td>
    <td ${thBlue}>${comparison.totalPlanPeriodHours.toFixed(1)} H</td>
    <td ${thBlue}>100.0%</td>
    <td ${thBlue}>${comparison.totalActualLogs}건</td>
    <td ${thBlue}>${comparison.totalActualHours.toFixed(1)} H</td>
    <td ${thBlue}>${comparison.totalActualLogs > 0 ? "100.0%" : "0.0%"}</td>
    <td ${thBlue}>실적가중 난이도 ${comparison.actualWeightedDifficulty.toFixed(2)}</td>
    <td colspan="2" ${tdBase}>고난도(4~5점) 실제 비중: ${comparison.highDifficultyActualSharePct.toFixed(1)}%</td>
  </tr>
</table>
</body>
</html>`;
}
