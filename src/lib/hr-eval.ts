/**
 * 직무 분석(직무 → 부서 → 사람)과 인사평가 점수 계산
 * - 평가 항목은 확정된 직무조사표에서 나옵니다. 업무일지는 점수에 들어가지 않습니다.
 * - 서버·브라우저 공용 순수 함수 모듈
 */
import {
  distribute,
  isScore1To5,
  round1,
  type JobTask,
  type Score1To5,
  type SurveyDutyComputed,
  type SurveyStatus,
} from "./job-survey";
import { normalizeKey } from "./worklog-parse";

// ============================================================================
// 1. 직무 → 부서 → 사람 분석
// ============================================================================

/** 연간 소정근로시간. 양식의 환산 기준(주 5일 × 8시간 × 52주)과 같습니다. */
export const DEFAULT_STD_HOURS = 2080;
/** 숙련도 3(지원이나 지시 없이 혼자 처리) 이상이면 그 업무를 혼자 할 수 있는 사람으로 셉니다. */
export const INDEPENDENT_LEVEL = 3;

export type SurveyFact = {
  assignId: number;
  jobId: number;
  jobDeptId: number;
  userId: string;
  status: SurveyStatus | null;
  duties: SurveyDutyComputed[];
};

export type WorkSummary = {
  people: number;
  surveyed: number;
  completed: number;
  hours: number;
  /** 연간 시간을 1인 소정근로시간으로 나눈 필요 인원 */
  requiredPeople: number;
  /** 시간으로 가중한 평균 */
  difficulty: number | null;
  proficiency: number | null;
};

function weightedAverage(list: ReadonlyArray<{ hours: number; value: number | null }>): number | null {
  const valid = list.filter((x) => x.value !== null && x.hours > 0) as Array<{ hours: number; value: number }>;
  const hours = valid.reduce((s, x) => s + x.hours, 0);
  return hours > 0 ? round1(valid.reduce((s, x) => s + x.hours * x.value, 0) / hours) : null;
}

export function summarizeFacts(facts: readonly SurveyFact[], stdHours: number): WorkSummary {
  const duties = facts.flatMap((f) => f.duties);
  const hours = duties.reduce((s, d) => s + d.annualHours, 0);
  return {
    people: new Set(facts.map((f) => f.userId.toLowerCase())).size,
    surveyed: facts.filter((f) => f.status !== null).length,
    completed: facts.filter((f) => f.status === "완료").length,
    hours: round1(hours),
    requiredPeople: stdHours > 0 ? round1(hours / stdHours) : 0,
    difficulty: weightedAverage(duties.map((d) => ({ hours: d.annualHours, value: d.difficulty }))),
    proficiency: weightedAverage(duties.map((d) => ({ hours: d.annualHours, value: d.proficiency }))),
  };
}

export type UnitSummary = {
  unitWork: string;
  hours: number;
  sharePct: number;
  difficulty: number | null;
  proficiency: number | null;
  /** 기준서가 정한 값의 평균. 기준서에 없는 업무면 null */
  standardDifficulty: number | null;
  standardProficiency: number | null;
  people: number;
  independentPeople: number;
};

/** 단위업무별로 시간, 난이도, 숙련도, 혼자 할 수 있는 사람 수를 셉니다. */
export function summarizeUnits(facts: readonly SurveyFact[], tasks: readonly JobTask[]): UnitSummary[] {
  const groups = new Map<string, { unitWork: string; rows: Array<{ userId: string; duty: SurveyDutyComputed }> }>();
  for (const t of tasks) {
    const k = normalizeKey(t.unitWork);
    if (!groups.has(k)) groups.set(k, { unitWork: t.unitWork, rows: [] });
  }
  for (const f of facts) {
    for (const duty of f.duties) {
      const k = normalizeKey(duty.unitWork);
      const g = groups.get(k) ?? { unitWork: duty.unitWork, rows: [] };
      g.rows.push({ userId: f.userId.toLowerCase(), duty });
      groups.set(k, g);
    }
  }
  const list = [...groups.entries()];
  const shares = distribute(list.map(([, g]) => g.rows.reduce((s, r) => s + r.duty.annualHours, 0)));
  const average = (nums: number[]) => (nums.length > 0 ? round1(nums.reduce((a, n) => a + n, 0) / nums.length) : null);
  const taskById = new Map(tasks.map((t) => [t.taskId, t]));
  return list.map(([k, g], i) => {
    const standard = tasks.filter((t) => normalizeKey(t.unitWork) === k);
    // 실제 값과 견줄 수 있게 기준도 같은 시간으로 가중합니다. 견줄 업무가 없으면 단순 평균입니다.
    const standardOf = (pick: "difficulty" | "proficiency") =>
      weightedAverage(
        g.rows.map((r) => ({
          hours: r.duty.annualHours,
          value: r.duty.taskId === null || r.duty[pick] === null ? null : (taskById.get(r.duty.taskId)?.[pick] ?? null),
        }))
      ) ?? average(standard.map((t) => t[pick]));
    const users = new Set(g.rows.map((r) => r.userId));
    const independent = [...users].filter((u) => {
      const own = g.rows.filter((r) => r.userId === u);
      return (weightedAverage(own.map((r) => ({ hours: r.duty.annualHours, value: r.duty.proficiency }))) ?? 0) >= INDEPENDENT_LEVEL;
    });
    return {
      unitWork: g.unitWork,
      hours: round1(g.rows.reduce((s, r) => s + r.duty.annualHours, 0)),
      sharePct: shares[i],
      difficulty: weightedAverage(g.rows.map((r) => ({ hours: r.duty.annualHours, value: r.duty.difficulty }))),
      proficiency: weightedAverage(g.rows.map((r) => ({ hours: r.duty.annualHours, value: r.duty.proficiency }))),
      standardDifficulty: standardOf("difficulty"),
      standardProficiency: standardOf("proficiency"),
      people: users.size,
      independentPeople: independent.length,
    };
  });
}

// ============================================================================
// 2. 평가 기준
// ============================================================================

export type EvalConfig = {
  /** 직무수행(Ⅳ. 직무내용) 배점 */
  dutyWeight: number;
  /** 직무역량(Ⅴ. 필요지식·교육훈련·Skill) 배점 */
  specWeight: number;
  /** 회사 공통 항목 */
  commonItems: Array<{ name: string; note: string; weight: number }>;
  /** 직무수행 배점을 나눌 때 업무비중에 난이도를 곱합니다. */
  useDifficulty: boolean;
  rater1Weight: number;
  rater2Weight: number;
  /** 높은 등급부터. min은 100점 만점 기준 하한 */
  grades: Array<{ grade: string; min: number }>;
};

/** 처음 만드는 초안. HR이 고쳐 확정하기 전에는 평가를 시작할 수 없습니다. */
export const DEFAULT_EVAL_CONFIG: EvalConfig = {
  dutyWeight: 70,
  specWeight: 30,
  commonItems: [],
  useDifficulty: false,
  rater1Weight: 60,
  rater2Weight: 40,
  grades: [
    { grade: "S", min: 90 },
    { grade: "A", min: 75 },
    { grade: "B", min: 60 },
    { grade: "C", min: 45 },
    { grade: "D", min: 0 },
  ],
};

export function normalizeEvalConfig(raw: unknown): EvalConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pct = (v: unknown, fallback: number) => {
    const n = Number(v);
    return v !== undefined && v !== null && Number.isFinite(n) && n >= 0 && n <= 100 ? round1(n) : fallback;
  };
  const list = (v: unknown) => (Array.isArray(v) ? (v as Array<Record<string, unknown>>) : []);
  const grades = list(r.grades)
    .slice(0, 10)
    .map((g) => ({ grade: String(g?.grade ?? "").trim().slice(0, 10), min: pct(g?.min, 0) }))
    .filter((g) => g.grade);
  return {
    dutyWeight: pct(r.dutyWeight, DEFAULT_EVAL_CONFIG.dutyWeight),
    specWeight: pct(r.specWeight, DEFAULT_EVAL_CONFIG.specWeight),
    commonItems: list(r.commonItems)
      .slice(0, 20)
      .map((c) => ({ name: String(c?.name ?? "").trim().slice(0, 60), note: String(c?.note ?? "").trim().slice(0, 300), weight: pct(c?.weight, 0) }))
      .filter((c) => c.name || c.weight > 0),
    useDifficulty: r.useDifficulty === true,
    rater1Weight: pct(r.rater1Weight, DEFAULT_EVAL_CONFIG.rater1Weight),
    rater2Weight: pct(r.rater2Weight, DEFAULT_EVAL_CONFIG.rater2Weight),
    grades: grades.length > 0 ? grades : DEFAULT_EVAL_CONFIG.grades,
  };
}

/** 확정하기 전에 고쳐야 할 점 */
export function findConfigErrors(c: EvalConfig): string[] {
  const errors: string[] = [];
  const total = round1(c.dutyWeight + c.specWeight + c.commonItems.reduce((s, x) => s + x.weight, 0));
  if (total !== 100) errors.push(`배점 합계가 ${total}점입니다. 100점이 되게 맞춰 주세요.`);
  if (c.commonItems.some((x) => !x.name)) errors.push("공통 항목의 이름을 적어 주세요.");
  if (round1(c.rater1Weight + c.rater2Weight) !== 100) errors.push("1차와 2차 평가자의 반영 비율 합계가 100%가 되게 맞춰 주세요.");
  if (c.grades.some((g) => !g.grade)) errors.push("등급 이름을 적어 주세요.");
  if (c.grades.some((g, i) => i > 0 && g.min >= c.grades[i - 1].min)) errors.push("등급 하한 점수는 위에서 아래로 낮아져야 합니다.");
  if (c.grades[c.grades.length - 1]?.min !== 0) errors.push("맨 아래 등급의 하한 점수는 0점이어야 합니다.");
  if (new Set(c.grades.map((g) => g.grade)).size !== c.grades.length) errors.push("등급 이름이 겹칩니다.");
  return errors;
}

// ============================================================================
// 3. 평가표와 점수
// ============================================================================

export const EVAL_STATUSES = ["1차평가", "2차평가", "HR확인", "확정"] as const;
export type EvalStatus = (typeof EVAL_STATUSES)[number];
export const EVAL_STATUS_LABEL: Record<EvalStatus, string> = {
  "1차평가": "1차 평가 중",
  "2차평가": "2차 평가 중",
  HR확인: "HR 확인 중",
  확정: "확정",
};

export type EvalItem = {
  id: string;
  section: "DUTY" | "SPEC" | "COMMON";
  name: string;
  detail: string;
  weight: number;
  difficulty: number | null;
  /** 본인이 조사표에 적은 숙련도 */
  selfScore: number | null;
};
export const EVAL_SECTION_LABEL: Record<EvalItem["section"], string> = {
  DUTY: "직무수행",
  SPEC: "직무역량",
  COMMON: "공통",
};

/** 직무역량과 공통 항목에 쓰는 5단계. 직무수행은 HR의 업무숙련도 5단계를 씁니다. */
export const LEVEL_LABELS = ["매우 부족", "부족", "충족", "우수", "탁월"] as const;

export type EvalScores = Record<string, Score1To5>;

/** 완료된 조사표로 평가 항목과 배점을 만듭니다. 배점 합계는 100점입니다. */
export function buildEvalItems(
  surveys: ReadonlyArray<{ jobName: string; duties: readonly SurveyDutyComputed[]; knowledge: string; training: string; skills: string }>,
  config: EvalConfig
): EvalItem[] {
  const multi = surveys.length > 1;
  const units = new Map<string, { name: string; duties: SurveyDutyComputed[] }>();
  for (const s of surveys) {
    for (const d of s.duties) {
      const name = multi ? `${s.jobName} · ${d.unitWork}` : d.unitWork;
      const key = normalizeKey(name);
      const u = units.get(key) ?? { name, duties: [] };
      u.duties.push(d);
      units.set(key, u);
    }
  }
  const list = [...units.values()].filter((u) => u.duties.some((d) => d.annualHours > 0));
  const weights = distribute(
    list.map((u) => u.duties.reduce((s, d) => s + d.annualHours * (config.useDifficulty ? (d.difficulty ?? INDEPENDENT_LEVEL) : 1), 0)),
    config.dutyWeight
  );
  const items: EvalItem[] = list.map((u, i) => ({
    id: `D${i + 1}`,
    section: "DUTY",
    name: u.name,
    detail: u.duties.map((d) => d.processDesc).join(", ").slice(0, 600),
    weight: weights[i],
    difficulty: weightedAverage(u.duties.map((d) => ({ hours: d.annualHours, value: d.difficulty }))),
    selfScore: weightedAverage(u.duties.map((d) => ({ hours: d.annualHours, value: d.proficiency }))),
  }));

  if (config.specWeight > 0) {
    const merge = (pick: (s: (typeof surveys)[number]) => string) => [...new Set(surveys.map(pick).filter(Boolean))].join("\n").slice(0, 1200);
    const specs = [
      ["필요지식", merge((s) => s.knowledge)],
      ["필요교육훈련", merge((s) => s.training)],
      ["필요 Skill 및 역량", merge((s) => s.skills)],
    ] as const;
    const w = distribute([1, 1, 1], config.specWeight);
    specs.forEach(([name, detail], i) =>
      items.push({ id: `S${i + 1}`, section: "SPEC", name, detail, weight: w[i], difficulty: null, selfScore: null })
    );
  }
  config.commonItems.forEach((c, i) => {
    if (c.weight > 0) items.push({ id: `C${i + 1}`, section: "COMMON", name: c.name, detail: c.note, weight: c.weight, difficulty: null, selfScore: null });
  });
  return items;
}

export function normalizeScores(raw: unknown, items: readonly EvalItem[]): EvalScores {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: EvalScores = {};
  for (const it of items) {
    const n = Number(r[it.id]);
    if (isScore1To5(n)) out[it.id] = n;
  }
  return out;
}

/** 한 평가자의 점수(100점 만점). 빠진 항목이 있으면 null입니다. */
export function scoreOf(items: readonly EvalItem[], scores: EvalScores): number | null {
  if (items.length === 0 || items.some((it) => scores[it.id] === undefined)) return null;
  return round1(items.reduce((s, it) => s + (it.weight * scores[it.id]) / 5, 0));
}

/** 1차·2차 점수를 반영 비율로 합칩니다. 평가자가 한 명뿐이면 그 점수를 그대로 씁니다. */
export function combineScores(score1: number | null, score2: number | null, config: EvalConfig): number | null {
  if (score1 === null) return score2;
  if (score2 === null) return score1;
  return round1((score1 * config.rater1Weight + score2 * config.rater2Weight) / (config.rater1Weight + config.rater2Weight));
}

export function gradeOf(score: number | null, config: EvalConfig): string {
  return score === null ? "" : (config.grades.find((g) => score >= g.min)?.grade ?? "");
}
