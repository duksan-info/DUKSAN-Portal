/**
 * 직무조사표(직무기술서 + 직무명세서) 도메인 로직
 * - 인사팀 직무조사표 엑셀 양식(Ⅰ~Ⅴ장)과 작성지침을 그대로 따릅니다.
 * - 순서는 직무 → 부서 → 사람입니다. 직무마다 기준서가 하나 있고, 담당자는 그 기준 위에 자기 직무량과 숙련도를 적습니다.
 * - 서버·브라우저 공용 순수 함수 모듈 (DB·React 비의존)
 */

import { normalizeKey } from "./worklog-parse";

// ============================================================================
// 1. 작성지침과 5단계 기준표
// ============================================================================

/** 인사팀 [작성지침] 시트의 유의사항 10개 항. 번호는 원문과 같습니다. */
export const HR_SURVEY_PRINCIPLES: ReadonlyArray<{ no: number; text: string }> = [
  { no: 1, text: "조직단위별로 확정된 직무분류체계표의 단위직무를 기준으로 작성합니다." },
  { no: 2, text: "조사 대상은 직무분류체계표의 단위직무를 맡은 직무담당자입니다." },
  { no: 3, text: "직무를 직접 수행하고 책임지는 담당자가 적습니다. 담당자가 여럿이면 서로 협의해 적습니다." },
  { no: 4, text: "담당한 기간이 짧으면 전임자나 차상위자의 조언을 참고합니다." },
  { no: 5, text: "모두 사실이어야 하며, 업무분장과 문서·장표 같은 근거를 확인한 뒤 적습니다." },
  { no: 6, text: "추측이나 희망사항은 적지 않습니다." },
  { no: 7, text: "실제로 하는 업무만 간결하고 빠짐없이, 객관적으로 적습니다." },
  { no: 8, text: "포괄적·추상적인 말, 막연한 문구, 약어를 피하고 구체적으로 적습니다." },
  { no: 9, text: "1차 확인자가 검토하고, 2차 확인자가 수정·보완해 확인하면 완료됩니다." },
  { no: 10, text: "항목별 작성요령을 반드시 참고합니다." },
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

/** 양식의 전결권자 목록 */
export const APPROVER_RANKS = ["사장", "부장", "차장", "과장", "대리", "계장", "주임", "담당자"] as const;

/** 작성지침 9항: 담당자 작성 → 1차 확인자 검토 → 2차 확인자 수정·보완 → 완료 */
export const SURVEY_STATUSES = ["작성중", "1차확인", "2차확인", "완료"] as const;
export type SurveyStatus = (typeof SURVEY_STATUSES)[number];
/** '1차확인'은 1차 확인자의 확인을 기다리는 상태입니다. */
export const SURVEY_STATUS_LABEL: Record<SurveyStatus, string> = {
  작성중: "작성 중",
  "1차확인": "1차 확인 대기",
  "2차확인": "2차 확인 대기",
  완료: "완료",
};
export function isSurveyStatus(v: unknown): v is SurveyStatus {
  return typeof v === "string" && (SURVEY_STATUSES as readonly string[]).includes(v);
}

export const JOB_STATUSES = ["초안", "확정"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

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
  { grade: 1, label: "독해정도 가능" },
  { grade: 2, label: "독해·작문정도 가능" },
  { grade: 3, label: "회화·독해·작문정도 가능" },
  { grade: 4, label: "회화·독해·작문정도 능숙" },
  { grade: 5, label: "현지인 수준" },
];

export const IT_SKILL_OPTIONS = ["EXCEL", "MS-WORD", "HWP", "POWER POINT", "ACCESS"] as const;

export const IT_SKILL_GRADES: ReadonlyArray<{ grade: 1 | 2 | 3; label: string }> = [
  { grade: 1, label: "초급단계" },
  { grade: 2, label: "중급단계" },
  { grade: 3, label: "고급단계" },
];

// ============================================================================
// 2. 자료 구조
// ============================================================================

/** Ⅲ. 직무목적 한 줄 */
export type JobPurpose = { unitWork: string; purpose: string };
export type JobCareer = { jobName: string; duration: string };
export type ForeignLang = { name: string; level: string };

export const WORK_PLACES = [
  ["office", "사무실"],
  ["outside", "사무실 밖"],
  ["plant", "현장 기계"],
  ["etc", "기타"],
] as const;
export const WORK_POSTURES = [
  ["sitting", "앉은 자세"],
  ["standing", "서 있는 자세"],
  ["walking", "걷는 자세"],
  ["bending", "굽히거나 무릎 꿇는 자세"],
] as const;
type PctMap<K extends string> = Record<K, number | null>;

/** Ⅴ. 직무수행요건 (직무명세서). 직무에 딸린 값이며 사람의 경력은 따로 둡니다. */
export type JobSpec = {
  majors: string[];
  license: string;
  ageRange: string;
  languages: ForeignLang[];
  languageGrade: Score1To5 | null;
  itSkills: string[];
  itSkillGrade: 1 | 2 | 3 | null;
  knowledge: string;
  training: string;
  skills: string;
  nextJobs: string;
  masteryMonths: number | null;
  places: PctMap<(typeof WORK_PLACES)[number][0]>;
  postures: PctMap<(typeof WORK_POSTURES)[number][0]>;
  hasHazard: boolean | null;
  hazardNote: string;
  usesPc: boolean;
  usesMachine: boolean;
  otherEquipment: string;
};

/** Ⅱ·Ⅲ·Ⅴ장. 직무 기준서와 조사표가 같은 모양을 씁니다. */
export type JobProfile = { overview: string; purposes: JobPurpose[]; spec: JobSpec };

/** 직무 기준서의 업무 한 줄. 난이도와 필요 숙련도는 HR이 정한 기준입니다. */
export type JobTask = {
  taskId: number | null;
  unitWork: string;
  processDesc: string;
  difficulty: Score1To5;
  proficiency: Score1To5;
};

/** Ⅳ. 직무내용 한 줄. taskId가 null이면 기준서에 없는 업무입니다. */
export type SurveyDuty = {
  taskId: number | null;
  unitWork: string;
  processDesc: string;
  approverRank: string;
  difficulty: Score1To5 | null;
  proficiency: Score1To5 | null;
  freqPeriod: FreqPeriod;
  freqCount: number;
  durationValue: number;
  durationUnit: DurationUnit;
};
export type SurveyDutyComputed = SurveyDuty & { annualHours: number; weightPct: number };

export type SurveyBasics = {
  deptName: string;
  jobName: string;
  userName: string;
  positionName: string;
  supervisorName: string;
  subordinateNames: string;
  reviewer1Name: string;
  reviewer2Name: string;
};

export type SurveyContent = JobProfile & { careers: JobCareer[]; duties: SurveyDuty[] };

// ============================================================================
// 3. 값 정리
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

export function emptyJobSpec(): JobSpec {
  return {
    majors: ["", "", ""],
    license: "",
    ageRange: "",
    languages: [
      { name: "", level: "" },
      { name: "", level: "" },
      { name: "", level: "" },
    ],
    languageGrade: null,
    itSkills: [],
    itSkillGrade: null,
    knowledge: "",
    training: "",
    skills: "",
    nextJobs: "",
    masteryMonths: null,
    places: { office: null, outside: null, plant: null, etc: null },
    postures: { sitting: null, standing: null, walking: null, bending: null },
    hasHazard: null,
    hazardNote: "",
    usesPc: false,
    usesMachine: false,
    otherEquipment: "",
  };
}

const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const line = (v: unknown, max: number) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
const block = (v: unknown, max = 6000) =>
  String(v ?? "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, max);

function pctOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10) / 10 : null;
}

export function normalizeJobSpec(raw: unknown): JobSpec {
  const r = asRecord(raw);
  const places = asRecord(r.places);
  const postures = asRecord(r.postures);
  const three = (list: unknown[]) => [0, 1, 2].map((i) => list[i]);
  const lang = Number(r.languageGrade);
  const it = Number(r.itSkillGrade);
  const months = r.masteryMonths === null || r.masteryMonths === "" || r.masteryMonths === undefined ? null : Math.round(Number(r.masteryMonths));
  return {
    majors: three(asList(r.majors)).map((m) => line(m, 80)),
    license: line(r.license, 200),
    ageRange: line(r.ageRange, 60),
    languages: three(asList(r.languages)).map((l) => ({ name: line(asRecord(l).name, 40), level: line(asRecord(l).level, 40) })),
    languageGrade: isScore1To5(lang) ? lang : null,
    itSkills: [...new Set(asList(r.itSkills).map((s) => line(s, 40)).filter(Boolean))].slice(0, 15),
    itSkillGrade: it === 1 || it === 2 || it === 3 ? it : null,
    knowledge: block(r.knowledge),
    training: block(r.training),
    skills: block(r.skills),
    nextJobs: line(r.nextJobs, 300),
    masteryMonths: months !== null && Number.isFinite(months) && months >= 0 && months <= 600 ? months : null,
    places: { office: pctOrNull(places.office), outside: pctOrNull(places.outside), plant: pctOrNull(places.plant), etc: pctOrNull(places.etc) },
    postures: {
      sitting: pctOrNull(postures.sitting),
      standing: pctOrNull(postures.standing),
      walking: pctOrNull(postures.walking),
      bending: pctOrNull(postures.bending),
    },
    hasHazard: typeof r.hasHazard === "boolean" ? r.hasHazard : null,
    hazardNote: line(r.hazardNote, 300),
    usesPc: r.usesPc === true,
    usesMachine: r.usesMachine === true,
    otherEquipment: line(r.otherEquipment, 150),
  };
}

export function normalizePurposes(raw: unknown): JobPurpose[] {
  return asList(raw)
    .slice(0, 30)
    .map((p) => ({ unitWork: line(asRecord(p).unitWork, 120), purpose: block(asRecord(p).purpose, 500) }))
    .filter((p) => p.unitWork || p.purpose);
}

export function normalizeCareers(raw: unknown): JobCareer[] {
  return asList(raw)
    .slice(0, 20)
    .map((c) => ({ jobName: line(asRecord(c).jobName, 120), duration: line(asRecord(c).duration, 50) }))
    .filter((c) => c.jobName || c.duration);
}

export function normalizeProfile(raw: unknown): JobProfile {
  const r = asRecord(raw);
  return { overview: block(r.overview, 10_000), purposes: normalizePurposes(r.purposes), spec: normalizeJobSpec(r.spec) };
}

export function normalizeTasks(raw: unknown): JobTask[] {
  return asList(raw)
    .slice(0, 200)
    .map((t) => {
      const r = asRecord(t);
      const id = Number(r.taskId);
      return {
        taskId: r.taskId !== null && Number.isSafeInteger(id) && id > 0 ? id : null,
        unitWork: line(r.unitWork, 120),
        processDesc: line(r.processDesc, 500),
        difficulty: clampScore1To5(r.difficulty),
        proficiency: clampScore1To5(r.proficiency),
      };
    })
    .filter((t) => t.unitWork || t.processDesc);
}

export function normalizeDuties(raw: unknown): SurveyDuty[] {
  const amount = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.min(round2(n), 99_999) : 0;
  };
  const score = (v: unknown) => (isScore1To5(Number(v)) ? (Number(v) as Score1To5) : null);
  return asList(raw)
    .slice(0, 200)
    .map((d) => {
      const r = asRecord(d);
      const id = Number(r.taskId);
      return {
        taskId: r.taskId !== null && Number.isSafeInteger(id) && id > 0 ? id : null,
        unitWork: line(r.unitWork, 120),
        processDesc: line(r.processDesc, 500),
        approverRank: line(r.approverRank, 30),
        difficulty: score(r.difficulty),
        proficiency: score(r.proficiency),
        freqPeriod: isFreqPeriod(r.freqPeriod) ? r.freqPeriod : "MONTH",
        freqCount: amount(r.freqCount),
        durationValue: amount(r.durationValue),
        durationUnit: isDurationUnit(r.durationUnit) ? r.durationUnit : "H",
      };
    })
    .filter((d) => d.unitWork || d.processDesc);
}

// ============================================================================
// 4. 직무량(발생빈도 × 소요시간)과 업무비중
// ============================================================================

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** 값의 크기대로 total을 0.1 단위로 나눕니다. 반올림해도 합계가 정확히 total이 됩니다. */
export function distribute(values: readonly number[], total = 100): number[] {
  const clean = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const sum = clean.reduce((a, v) => a + v, 0);
  if (sum <= 0) return clean.map(() => 0);
  const tenths = Math.round(total * 10);
  const exact = clean.map((v) => (v / sum) * tenths);
  const out = exact.map((t) => Math.floor(t + 1e-9));
  const order = exact.map((t, i) => ({ i, frac: t - out[i] })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  let rest = tenths - out.reduce((a, v) => a + v, 0);
  for (const { i } of order) {
    if (rest <= 0) break;
    out[i] += 1;
    rest -= 1;
  }
  return out.map((t) => t / 10);
}

/** 세부업무 한 줄의 연간 시간. 양식과 같이 1년을 260일·52주·12개월, 1일을 8시간으로 셉니다. */
export function annualHoursOf(d: Pick<SurveyDuty, "freqPeriod" | "freqCount" | "durationValue" | "durationUnit">): number {
  return round2(
    d.freqCount * FREQ_PERIOD_META[d.freqPeriod].annualMultiplier * d.durationValue * DURATION_UNIT_META[d.durationUnit].hoursPerUnit
  );
}

/** 연간 시간과 업무비중(합계 100%)을 붙입니다. */
export function computeDuties<T extends SurveyDuty>(duties: readonly T[]): Array<T & { annualHours: number; weightPct: number }> {
  const hours = duties.map(annualHoursOf);
  const weights = distribute(hours);
  return duties.map((d, i) => ({ ...d, annualHours: hours[i], weightPct: weights[i] }));
}

/** 줄 번호를 짧게 적습니다. 예: 1~5, 8번째 줄 */
function describeRows(nos: readonly number[], total: number): string {
  if (nos.length === total && total > 1) return "모든 줄";
  const parts: string[] = [];
  for (let i = 0; i < nos.length; i++) {
    const from = nos[i];
    while (nos[i + 1] === nos[i] + 1) i++;
    parts.push(from === nos[i] ? `${from}` : `${from}~${nos[i]}`);
  }
  return `${parts.join(", ")}번째 줄`;
}

/** 제출하기 전에 채워야 할 것 */
export function findSurveyGaps(content: SurveyContent): string[] {
  const gaps: string[] = [];
  if (!content.overview) gaps.push("Ⅱ. 직무개요가 비어 있습니다.");
  if (content.duties.length === 0) gaps.push("Ⅳ. 직무내용에 업무가 없습니다.");
  const rows = (test: (d: SurveyDuty) => boolean) => content.duties.map((d, i) => (test(d) ? i + 1 : 0)).filter(Boolean);
  const push = (nos: number[], what: string) => {
    if (nos.length > 0) gaps.push(`Ⅳ. 직무내용 ${describeRows(nos, content.duties.length)}의 ${what}`);
  };
  push(rows((d) => !d.unitWork || !d.processDesc), "단위업무와 세부업무를 적어 주세요.");
  push(rows((d) => !d.approverRank), "전결권자를 골라 주세요.");
  push(rows((d) => d.difficulty === null || d.proficiency === null), "난이도와 숙련도를 골라 주세요.");
  push(rows((d) => annualHoursOf(d) <= 0), "발생빈도와 소요시간을 적어 주세요.");
  return gaps;
}

// ============================================================================
// 5. 작성지침에 어긋나는 표현 점검
// ============================================================================

const WISHFUL_PATTERNS: ReadonlyArray<{ re: RegExp; hint: string }> = [
  {
    re: /(?:하고\s*싶|할\s*수도\s*있|할\s*예정|할\s*계획이|희망함|바란다|였으면)/,
    hint: "작성지침 6항: '~하고 싶다', '~할 수도 있다', '~예정' 같은 희망·추측 대신 실제로 하는 업무를 적어 주세요.",
  },
  {
    re: /(?:것\s*같다|것으로\s*보임|아마도|대략적)/,
    hint: "작성지침 7항: '~것 같다' 같은 추측 대신 객관적으로 적어 주세요.",
  },
  {
    re: /(?:등등|기타\s*일체|제반\s*모든\s*일|열심히|최선을\s*다해)/,
    hint: "작성지침 8항: '등등', '열심히' 같은 막연한 말 대신 구체적으로 적어 주세요.",
  },
];

/** 제출을 막지는 않지만 작성지침에 비추어 다시 볼 점 */
export function findSurveyHints(content: SurveyContent): string[] {
  const hints = new Set<string>();
  const texts = [content.overview, ...content.purposes.map((p) => p.purpose), ...content.duties.map((d) => d.processDesc)];
  for (const t of texts) for (const p of WISHFUL_PATTERNS) if (p.re.test(t)) hints.add(p.hint);

  const units = new Set(content.duties.map((d) => normalizeKey(d.unitWork)));
  const missing = content.purposes.map((p) => p.unitWork).filter((u) => u && !units.has(normalizeKey(u)));
  if (missing.length > 0) hints.add(`직무목적에 적은 ${missing.join(", ")} 업무가 Ⅳ. 직무내용에는 없습니다.`);
  if (content.purposes.length === 0 || content.purposes.some((p) => !p.purpose)) {
    hints.add("작성요령 Ⅲ: 직무목적에는 업무 이름이 아니라 달성하려는 목표를 적습니다.");
  }
  if (content.overview.split("\n").length > 5) hints.add("작성요령 Ⅱ: 직무개요는 '…을 위하여 …을 수행함'처럼 2~3줄로 적습니다.");
  for (const [label, map] of [
    ["작업장소", content.spec.places],
    ["작업자세", content.spec.postures],
  ] as const) {
    const values = Object.values(map).filter((v) => v !== null);
    const sum = round1(values.reduce((a, v) => a + v, 0));
    if (values.length > 0 && sum !== 100) hints.add(`${label} 비중의 합계가 ${sum}%입니다. 100%가 되게 적어 주세요.`);
  }
  return [...hints];
}

// ============================================================================
// 6. 인사팀 엑셀 양식 읽기 (시트 전체를 복사해 붙여넣은 표)
// ============================================================================

export type ParsedSurveyForm = SurveyBasics & SurveyContent & { warnings: string[] };

/** 인사팀 [양식] 시트에서 복사한 표를 읽습니다. 칸 위치가 아니라 제목 글자를 기준으로 찾습니다. */
export function parseSurveyForm(table: readonly (readonly string[])[]): ParsedSurveyForm | null {
  const text = (v: string | undefined) => String(v ?? "").replace(/\r\n?/g, "\n").replace(/\u3000|\u00a0/g, " ").trim();
  const key = (v: string | undefined) => text(v).replace(/\s/g, "");
  const rows = table.map((r) => r.map(text));
  const findRow = (test: (k: string) => boolean, from = 0) => {
    for (let i = from; i < rows.length; i++) if (rows[i].some((c) => test(key(c)))) return i;
    return -1;
  };
  const chapter = (mark: string, name: string) => findRow((k) => k.startsWith(mark) && k.includes(name));
  const dutyHead = findRow((k) => k === "단위업무");
  if (dutyHead < 0 || findRow((k) => k === "직무명") < 0) return null;

  const warnings: string[] = [];
  /** 같은 줄에서 제목 칸 다음에 처음 나오는 값. 다른 제목이 먼저 나오면 빈 값입니다. */
  const LABELS = new Set(["소속", "직무명", "작성자", "직위", "직속상사", "부하직원", "1차확인자", "2차확인자", "적정연령", "전공"]);
  const valueOf = (label: string, from = 0) => {
    const r = findRow((k) => k === label, from);
    if (r < 0) return "";
    const start = rows[r].findIndex((c) => key(c) === label);
    const hit = rows[r].slice(start + 1).find((c) => c !== "");
    return hit && !LABELS.has(key(hit)) ? hit : "";
  };
  const person = (label: string) => valueOf(label).replace(/\(\s*印\s*\)/g, "").trim();

  // Ⅱ, Ⅲ
  const between = (a: number, b: number) => (a >= 0 && b > a ? rows.slice(a + 1, b) : []);
  const ch3 = chapter("Ⅲ", "직무목적");
  const ch4 = chapter("Ⅳ", "직무내용");
  const overview = between(chapter("Ⅱ", "직무개요"), ch3)
    .flatMap((r) => r.filter(Boolean))
    .join("\n");

  // Ⅳ: 제목 줄에서 열 자리를 찾고 합계 전까지 읽습니다.
  const head = rows[dutyHead];
  const colOf = (test: (k: string) => boolean) => head.findIndex((c) => test(key(c)));
  const cUnit = colOf((k) => k === "단위업무");
  const cProc = colOf((k) => k.startsWith("세부업무"));
  const cRank = colOf((k) => k.startsWith("전결권자"));
  const cWeight = colOf((k) => k.startsWith("업무비중"));
  const cDiff = colOf((k) => k.startsWith("업무난이도"));
  const cProf = colOf((k) => k.startsWith("업무숙련도"));
  const freqRow = findRow((k) => k === "분기", dutyHead);
  const freqCells = freqRow >= 0 ? rows[freqRow].map(key) : [];
  const PERIOD_BY_LABEL: Record<string, FreqPeriod> = { 일: "DAY", 주: "WEEK", 월: "MONTH", 분기: "QUARTER", 반기: "HALF", 년: "YEAR" };
  const freqCols = freqCells.flatMap((k, i) => (PERIOD_BY_LABEL[k] ? [{ period: PERIOD_BY_LABEL[k], i }] : []));
  const cTime = freqCells.indexOf("시간");
  const cDur = freqCells.indexOf("단위");
  const num = (v: string) => {
    const n = Number(String(v).replace(/,/g, ""));
    return v !== "" && Number.isFinite(n) ? n : 0;
  };

  const duties: SurveyDuty[] = [];
  const formWeights: Array<number | null> = [];
  let unitWork = "";
  for (let r = freqRow + 1; freqRow >= 0 && r < rows.length; r++) {
    const row = rows[r];
    if (key(row[cUnit]) === "합계" || row.some((c) => key(c).startsWith("Ⅴ"))) break;
    if (row[cUnit]) unitWork = line(row[cUnit], 120);
    const processDesc = line(row[cProc], 500);
    if (!processDesc) continue;
    const filled = freqCols.filter((f) => num(row[f.i] ?? "") > 0);
    if (filled.length > 1) warnings.push(`'${processDesc}'의 발생빈도가 두 칸 이상 적혀 있어 첫 칸만 읽었습니다.`);
    const score = (v: string | undefined) => (isScore1To5(num(v ?? "")) ? (num(v ?? "") as Score1To5) : null);
    const unit = key(row[cDur]).toUpperCase();
    duties.push({
      taskId: null,
      unitWork,
      processDesc,
      approverRank: line(row[cRank], 30),
      difficulty: score(row[cDiff]),
      proficiency: score(row[cProf]),
      freqPeriod: filled[0]?.period ?? "MONTH",
      freqCount: filled[0] ? num(row[filled[0].i] ?? "") : 0,
      durationValue: num(row[cTime] ?? ""),
      durationUnit: isDurationUnit(unit) ? unit : "H",
    });
    const w = cWeight >= 0 ? text(row[cWeight]) : "";
    formWeights.push(w ? (w.endsWith("%") ? num(w.slice(0, -1)) : num(w) * 100) : null);
  }
  computeDuties(duties).forEach((d, i) => {
    const form = formWeights[i];
    if (form !== null && Math.abs(form - d.weightPct) >= 1) {
      warnings.push(
        `'${d.processDesc}'의 업무비중이 양식에는 ${round1(form)}%인데 빈도와 소요시간으로 계산하면 ${d.weightPct}%입니다. 계산한 값을 씁니다.`
      );
    }
  });

  const unitKeys = new Map(duties.map((d) => [normalizeKey(d.unitWork), d.unitWork]));
  const purposes = between(ch3, ch4)
    .filter((r) => r.some((c) => key(c) === "목적"))
    .map((r) => r.filter((c) => c && key(c) !== "목적").join(" "))
    .filter(Boolean)
    .map((v) => {
      const unit = unitKeys.get(normalizeKey(v));
      // 내려받은 양식은 '단위업무: 목적'으로 적혀 있습니다.
      const pair = v.match(/^([^:\n]{1,20}): ([\s\S]+)$/);
      if (pair) return { unitWork: unitKeys.get(normalizeKey(pair[1])) ?? pair[1].trim(), purpose: pair[2] };
      // 목적 칸에 업무 이름만 적힌 양식이 많아, 짧은 낱말은 업무 이름으로 봅니다.
      if (unit || (v.length <= 20 && !/[.\n]|위하|위해/.test(v))) return { unitWork: unit ?? v, purpose: "" };
      return { unitWork: "", purpose: v };
    });

  // Ⅴ
  const ch5 = Math.max(0, chapter("Ⅴ", "직무수행요건"));
  const after = (label: string) => valueOf(label, ch5);
  const spec = emptyJobSpec();
  const paren = (src: string, re: RegExp) => line(src.match(re)?.[1], 80);
  const major = after("전공");
  spec.majors = [1, 2, 3].map((n) => paren(major, new RegExp(`${n}순위\\s*\\(([^)]*)\\)`)));
  spec.license = line(after("자격증/면허"), 200);
  spec.ageRange = line(after("적정연령"), 60);
  const langRow = after("외국어명");
  spec.languages = [1, 2, 3].map((n) => {
    const m = langRow.match(new RegExp(`제${n}외국어\\s*:\\s*([^(제]*)(?:\\(정도\\s*:\\s*([^)]*)\\))?`));
    return { name: line(m?.[1], 40), level: line(m?.[2], 40) };
  });
  /** 고른 번호는 ①②③ 자리에 ●(또는 V)로 표시되어 있습니다. */
  const marked = (from: number, count: number) => {
    const r = findRow((k) => k.startsWith("정도(V체크)"), from);
    if (r < 0) return null;
    const src = rows[r].filter((c) => c && !key(c).startsWith("정도(V체크)")).join(" ");
    const at = [...src].filter((ch) => "①②③④⑤●".includes(ch)).slice(0, count).indexOf("●");
    return at >= 0 ? at + 1 : null;
  };
  const langAt = findRow((k) => k === "외국어명", ch5);
  const itAt = findRow((k) => k.startsWith("항목(V체크)"), ch5);
  const langGrade = langAt >= 0 ? marked(langAt, 5) : null;
  spec.languageGrade = isScore1To5(langGrade) ? langGrade : null;
  if (itAt >= 0) {
    const itRow = rows[itAt].join(" ");
    spec.itSkills = IT_SKILL_OPTIONS.filter((s) => new RegExp(`${s}\\s*\\(\\s*[VvＶ√✓○●]\\s*\\)`).test(itRow));
    const g = marked(itAt, 3);
    spec.itSkillGrade = g === 1 || g === 2 || g === 3 ? g : null;
  }
  spec.knowledge = block(after("필요지식"));
  spec.training = block(after("필요교육훈련"));
  spec.skills = block(after("필요Skill및역량"));

  const careerHead = findRow((k) => k === "수행기간", ch5);
  const masteryAt = findRow((k) => k.includes("숙련도달기간"), ch5);
  const careers: JobCareer[] = [];
  if (careerHead >= 0) {
    const cName = rows[careerHead].findIndex((c) => key(c) === "직무명");
    const cTerm = rows[careerHead].findIndex((c) => key(c) === "수행기간");
    const next: string[] = [];
    for (const r of rows.slice(careerHead + 1, masteryAt > careerHead ? masteryAt : careerHead + 6)) {
      const jobName = r.slice(cName, cTerm).filter(Boolean).join(" ");
      const duration = r[cTerm] ?? "";
      if (jobName || duration) careers.push({ jobName: line(jobName, 120), duration: line(duration, 50) });
      next.push(...r.slice(cTerm + 1).filter(Boolean));
    }
    spec.nextJobs = line(next.join(", "), 300);
  }
  if (masteryAt >= 0) {
    const m = rows[masteryAt].join(" ").match(/(\d+)\s*개월/);
    spec.masteryMonths = m ? Number(m[1]) : null;
  }
  const rowAfter = (part: string) => {
    const r = findRow((k) => k.includes(part), ch5);
    return r < 0 ? "" : rows[r].filter((c) => c && !key(c).includes(part)).join(" ");
  };
  const pcts = (src: string) => [...src.matchAll(/\(\s*([\d.]*)\s*%\s*\)/g)].map((m) => pctOrNull(m[1]));
  const place = pcts(rowAfter("작업장소"));
  WORK_PLACES.forEach(([k], i) => (spec.places[k] = place[i] ?? null));
  const posture = pcts(rowAfter("작업자세"));
  WORK_POSTURES.forEach(([k], i) => (spec.postures[k] = posture[i] ?? null));
  const checked = (src: string, name: string) => new RegExp(`${name}\\s*\\(\\s*[VvＶ√✓○●]\\s*\\)`).test(src);
  const hazard = rowAfter("위험요소");
  spec.hasHazard = checked(hazard, "YES") ? true : checked(hazard, "NO") ? false : null;
  const equip = rowAfter("취급장비");
  spec.usesPc = checked(equip, "개인PC");
  spec.usesMachine = checked(equip, "기계설비");
  spec.otherEquipment = line(equip.match(/기타\s*\(([^)]*)\)/)?.[1], 150);

  return {
    deptName: line(valueOf("소속"), 100),
    jobName: line(valueOf("직무명"), 100),
    userName: line(valueOf("작성자"), 60),
    positionName: line(valueOf("직위"), 60),
    supervisorName: line(valueOf("직속상사"), 150),
    subordinateNames: line(valueOf("부하직원"), 300),
    reviewer1Name: line(person("1차확인자"), 60),
    reviewer2Name: line(person("2차확인자"), 60),
    overview: block(overview, 10_000),
    purposes: normalizePurposes(purposes),
    spec: normalizeJobSpec(spec),
    careers,
    duties,
    warnings,
  };
}

// ============================================================================
// 7. 인사팀 양식 그대로 엑셀로 내보내기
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

/** 인사팀 직무조사표 양식(Ⅰ~Ⅴ장)과 같은 배치의 엑셀 파일 내용을 만듭니다. */
export function buildSurveyExcelHtml(doc: SurveyBasics & SurveyContent & { surveyYear: number }): string {
  const { spec } = doc;
  const box = "border:1px solid #475569;padding:4px 6px;vertical-align:middle;";
  const th = (label: string, span = 1, rows = 1) =>
    `<td colspan="${span}" rowspan="${rows}" style="${box}background:#99CCFF;font-weight:bold;text-align:center;">${escHtml(label)}</td>`;
  const td = (value: string | number, span = 1, rows = 1, align = "left") =>
    `<td colspan="${span}" rowspan="${rows}" style="${box}text-align:${align};">${escHtml(value)}</td>`;
  const tr = (...cells: string[]) => `<tr>${cells.join("")}</tr>`;
  const title = (label: string) => `<tr><td colspan="15" style="padding:10px 2px 4px;font-weight:bold;font-size:13px;">${label}</td></tr>`;
  const sub = (label: string) => `<tr><td colspan="15" style="${box}background:#FFCC99;font-weight:bold;">${label}</td></tr>`;
  const check = (on: boolean) => (on ? "V" : " ");
  const pct = (v: number | null) => (v === null ? " " : String(v));

  const duties = computeDuties(doc.duties);
  const unitSpan = duties.map((d, i) => {
    if (i > 0 && duties[i - 1].unitWork === d.unitWork) return 0;
    let n = 1;
    while (duties[i + n]?.unitWork === d.unitWork) n += 1;
    return n;
  });
  const dutyRows = duties.map((d, i) =>
    tr(
      unitSpan[i] > 0 ? td(d.unitWork, 1, unitSpan[i], "center") : "",
      td(d.processDesc, 2),
      td(d.approverRank, 1, 1, "center"),
      td(`${d.weightPct.toFixed(1)}%`, 1, 1, "right"),
      td(d.difficulty ?? "", 1, 1, "center"),
      td(d.proficiency ?? "", 1, 1, "center"),
      ...FREQ_PERIODS.map((p) => td(d.freqPeriod === p && d.freqCount > 0 ? d.freqCount : "", 1, 1, "center")),
      td(d.durationValue || "", 1, 1, "center"),
      td(d.durationValue ? d.durationUnit : "", 1, 1, "center")
    )
  );
  const careers = doc.careers.length > 0 ? doc.careers : [{ jobName: "", duration: "" }];
  const grade = <T extends { grade: number; label: string }>(list: readonly T[], value: number | null) =>
    list.map((g) => `${value === g.grade ? "●" : "①②③④⑤"[g.grade - 1]}${g.label}`).join("   ");

  return `\uFEFF<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" lang="ko">
<head><meta charset="UTF-8" /><title>직무조사표</title></head>
<body style="font-family:'맑은 고딕',sans-serif;font-size:12px;">
<table style="border-collapse:collapse;width:100%;">
<tr><td colspan="15" style="font-size:18px;font-weight:bold;text-align:center;padding:12px;">직 무 조 사 표(직무기술서+직무명세서)</td></tr>
${title(`Ⅰ. 기본사항 (${doc.surveyYear}년)`)}
${tr(th("소  속"), td(doc.deptName, 2, 1, "center"), th("직무명"), td(doc.jobName, 3, 1, "center"), th("작성자"), td(doc.userName, 2, 1, "center"), th("직위"), td(doc.positionName, 4, 1, "center"))}
${tr(th("보고체계", 1, 2), th("직속상사"), td(doc.supervisorName, 13))}
${tr(th("부하직원"), td(doc.subordinateNames, 13))}
${tr(th("1차 확인자", 2), td(doc.reviewer1Name, 5, 1, "center"), th("2차 확인자", 2), td(doc.reviewer2Name, 6, 1, "center"))}
${title("Ⅱ. 직무개요")}
${tr(td(doc.overview, 15))}
${title("Ⅲ. 직무목적")}
${(doc.purposes.length > 0 ? doc.purposes : [{ unitWork: "", purpose: "" }]).map((p) => tr(th("목적"), td([p.unitWork, p.purpose].filter(Boolean).join(": "), 14))).join("\n")}
${title("Ⅳ. 직무내용")}
${tr(th("단위업무", 1, 2), th("세부업무 수행절차\n(Process)", 2, 2), th("전결권자", 1, 2), th("업무비중"), th("업무난이도\n(저)1~5(고)", 1, 2), th("업무숙련도\n(저)1~5(고)", 1, 2), th("직무량(발생빈도, 회)", 6), th("소요시간", 2))}
${tr(th("100%"), ...FREQ_PERIODS.map((p) => th(FREQ_PERIOD_META[p].label)), th("시간"), th("단위"))}
${dutyRows.join("\n")}
${tr(th("합계", 4), td(duties.length > 0 ? "100%" : "", 1, 1, "right"), td("", 10))}
${title("Ⅴ. 직무수행요건")}
${sub("1. 직무수행상 필요자격요건")}
${tr(th("전  공", 2), td(spec.majors.map((m, i) => `${i + 1}순위 ( ${m} )`).join("     "), 13))}
${tr(th("자격증/면허", 2), td(spec.license, 5), th("적정연령", 2), td(spec.ageRange, 6))}
${tr(th("외국어 능력", 1, 2), th("외국어명"), td(spec.languages.map((l, i) => `제${i + 1}외국어 : ${l.name} (정도: ${l.level})`).join("   "), 13))}
${tr(th("정 도\n(V 체크)"), td(grade(FOREIGN_LANG_GRADES, spec.languageGrade), 13))}
${tr(th("정보화 능력", 1, 2), th("항 목\n(V 체크)"), td(IT_SKILL_OPTIONS.map((s) => `${s} ( ${check(spec.itSkills.includes(s))} )`).join("     "), 13))}
${tr(th("정 도\n(V 체크)"), td(grade(IT_SKILL_GRADES, spec.itSkillGrade), 13))}
${tr(th("필요지식", 2), td(spec.knowledge, 13))}
${tr(th("필요교육훈련", 2), td(spec.training, 13))}
${tr(th("필요Skill 및 역량", 2), td(spec.skills, 13))}
${sub("2. 관련 직무")}
${tr(th("과거~현재까지의 경험직무", 7), th("향후 이동가능 직무", 8))}
${tr(th("직 무 명", 4), th("수행기간", 3), th("직무명", 8))}
${careers.map((c, i) => tr(td(c.jobName, 4), td(c.duration, 3, 1, "center"), i === 0 ? td(spec.nextJobs, 8, careers.length) : "")).join("\n")}
${tr(th("3. 현직무 숙련 도달기간(개월)", 4), td(spec.masteryMonths === null ? "" : `${spec.masteryMonths} 개월`, 11))}
${sub("4. 작업조건 및 방법")}
${tr(th("1) 작업장소", 2), td(WORK_PLACES.map(([k, label]) => `${label} ( ${pct(spec.places[k])} %)`).join("   "), 13))}
${tr(th("2) 작업자세", 2), td(WORK_POSTURES.map(([k, label]) => `${label} ( ${pct(spec.postures[k])} %)`).join("   "), 13))}
${tr(th("3) 작업환경에서의 위험요소", 2), td(`YES ( ${check(spec.hasHazard === true)} ), NO ( ${check(spec.hasHazard === false)} ) ${spec.hazardNote}`, 13))}
${tr(th("4) 작업시 소요 및 취급장비", 2), td(`개인PC ( ${check(spec.usesPc)} ), 기계설비 ( ${check(spec.usesMachine)} ), 기타 ( ${spec.otherEquipment} )`, 13))}
</table>
</body>
</html>`;
}
