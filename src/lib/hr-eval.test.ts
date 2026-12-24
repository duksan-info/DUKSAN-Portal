import { describe, expect, it } from "vitest";
import {
  buildEvalItems,
  combineScores,
  DEFAULT_EVAL_CONFIG,
  findConfigErrors,
  gradeOf,
  normalizeEvalConfig,
  normalizeScores,
  scoreOf,
  summarizeFacts,
  summarizeUnits,
  type SurveyFact,
} from "./hr-eval";
import { computeDuties, type JobTask, type SurveyDuty } from "./job-survey";

const duty = (unitWork: string, hours: number, patch: Partial<SurveyDuty> = {}): SurveyDuty => ({
  taskId: null,
  unitWork,
  processDesc: `${unitWork} 처리`,
  approverRank: "팀장",
  difficulty: 3,
  proficiency: 3,
  freqPeriod: "YEAR",
  freqCount: 1,
  durationValue: hours,
  durationUnit: "H",
  ...patch,
});
const fact = (patch: Partial<SurveyFact> & { list?: SurveyDuty[] }): SurveyFact => {
  const { list = [], ...rest } = patch;
  return { assignId: 1, jobId: 1, jobDeptId: 1, userId: "a", status: "완료", duties: computeDuties(list), ...rest };
};
const task = (taskId: number, unitWork: string, difficulty: 1 | 2 | 3 | 4 | 5, proficiency: 1 | 2 | 3 | 4 | 5): JobTask => ({
  taskId,
  unitWork,
  processDesc: `${unitWork} 처리`,
  difficulty,
  proficiency,
});

describe("직무 → 부서 → 사람 분석", () => {
  it("시간으로 가중해 난이도와 숙련도를 내고 필요 인원을 구한다", () => {
    const s = summarizeFacts(
      [
        fact({ list: [duty("수주", 1500, { difficulty: 2, proficiency: 4 }), duty("방문", 500, { difficulty: 4, proficiency: 2 })] }),
        fact({ assignId: 2, userId: "b", status: null }),
      ],
      2000
    );
    expect(s).toEqual({ people: 2, surveyed: 1, completed: 1, hours: 2000, requiredPeople: 1, difficulty: 2.5, proficiency: 3.5 });
    expect(summarizeFacts([], 2000)).toMatchObject({ people: 0, hours: 0, difficulty: null });
  });

  it("단위업무마다 혼자 할 수 있는 사람을 세고 기준과 같은 시간으로 견준다", () => {
    const tasks = [task(1, "수주", 2, 5), task(2, "방문", 3, 3)];
    const units = summarizeUnits(
      [
        fact({ list: [duty("수주", 300, { taskId: 1, proficiency: 4 }), duty("방문", 100, { taskId: 2, proficiency: 2 })] }),
        fact({ assignId: 2, userId: "B", list: [duty("수주", 100, { taskId: 1, proficiency: 2 })] }),
      ],
      [...tasks, task(3, "실적보고", 4, 4)]
    );
    expect(units[0]).toMatchObject({ unitWork: "수주", hours: 400, sharePct: 80, proficiency: 3.5, standardProficiency: 5, people: 2, independentPeople: 1 });
    expect(units[1]).toMatchObject({ unitWork: "방문", sharePct: 20, independentPeople: 0 });
    // 아무도 적지 않은 기준 업무도 빠진 것이 보이게 남깁니다.
    expect(units[2]).toMatchObject({ unitWork: "실적보고", hours: 0, people: 0, standardDifficulty: 4 });
  });
});

describe("평가 기준", () => {
  it("배점, 반영 비율, 등급을 점검한다", () => {
    expect(findConfigErrors(DEFAULT_EVAL_CONFIG)).toEqual([]);
    expect(findConfigErrors({ ...DEFAULT_EVAL_CONFIG, specWeight: 20 })[0]).toContain("90점");
    expect(findConfigErrors({ ...DEFAULT_EVAL_CONFIG, rater2Weight: 30 })).toHaveLength(1);
    expect(findConfigErrors({ ...DEFAULT_EVAL_CONFIG, grades: [{ grade: "A", min: 50 }, { grade: "A", min: 60 }] })).toHaveLength(3);
    expect(normalizeEvalConfig({ dutyWeight: -5, grades: [] })).toMatchObject({ dutyWeight: 70, grades: DEFAULT_EVAL_CONFIG.grades });
  });
});

describe("평가표", () => {
  const survey = (jobName: string, list: SurveyDuty[]) => ({ jobName, duties: computeDuties(list), knowledge: "제품 지식", training: "", skills: "협상" });

  it("업무비중대로 배점을 나누고 합계는 100점이다", () => {
    const items = buildEvalItems([survey("내수영업", [duty("수주", 300), duty("방문", 100), duty("빈 업무", 0)])], {
      ...DEFAULT_EVAL_CONFIG,
      specWeight: 20,
      commonItems: [{ name: "협업", note: "", weight: 10 }],
    });
    expect(items.map((i) => [i.name, i.weight])).toEqual([["수주", 52.5], ["방문", 17.5], ["필요지식", 6.7], ["필요교육훈련", 6.7], ["필요 Skill 및 역량", 6.6], ["협업", 10]]);
    expect(Math.round(items.reduce((s, i) => s + i.weight, 0) * 10) / 10).toBe(100);
  });

  it("난이도 반영을 켜면 어려운 업무의 배점이 커진다", () => {
    const list = [survey("영업", [duty("쉬움", 100, { difficulty: 1 }), duty("어려움", 100, { difficulty: 4 })])];
    expect(buildEvalItems(list, DEFAULT_EVAL_CONFIG).slice(0, 2).map((i) => i.weight)).toEqual([35, 35]);
    expect(buildEvalItems(list, { ...DEFAULT_EVAL_CONFIG, useDifficulty: true }).slice(0, 2).map((i) => i.weight)).toEqual([14, 56]);
  });

  it("두 직무를 맡으면 직무 이름을 붙여 한 장으로 합친다", () => {
    const items = buildEvalItems([survey("영업", [duty("보고", 100)]), survey("기획", [duty("보고", 300)])], DEFAULT_EVAL_CONFIG);
    expect(items.slice(0, 2).map((i) => [i.name, i.weight])).toEqual([["영업 · 보고", 17.5], ["기획 · 보고", 52.5]]);
    expect(items[2].detail).toBe("제품 지식");
  });

  it("점수, 합산, 등급", () => {
    const items = buildEvalItems([survey("영업", [duty("수주", 100)])], { ...DEFAULT_EVAL_CONFIG, dutyWeight: 100, specWeight: 0 });
    expect(scoreOf(items, {})).toBeNull();
    expect(scoreOf(items, normalizeScores({ D1: 4, D9: 5, D2: 9 }, items))).toBe(80);
    expect(combineScores(80, 90, DEFAULT_EVAL_CONFIG)).toBe(84);
    expect(combineScores(null, 90, DEFAULT_EVAL_CONFIG)).toBe(90);
    expect([90, 89.9, 60, 0, null].map((n) => gradeOf(n, DEFAULT_EVAL_CONFIG))).toEqual(["S", "A", "B", "D", ""]);
  });
});
