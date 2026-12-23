import { describe, expect, it } from "vitest";
import {
  buildDutiesFromActualStats,
  buildJobSurveyExcelHtml,
  checkFactBasedWriting,
  comparePlanVsActual,
  computeDutyHours,
  distributeExact100Pct,
  emptyJobSurveySpec,
  inclusiveDaysBetween,
  inferWorkloadFromActual,
  recalculateDuties,
  type ActualCategoryStat,
  type JobSurveyDocument,
  type JobSurveyDutyInput,
} from "./job-survey";

describe("직무량(발생빈도 × 소요시간) 및 업무비중 100% 환산", () => {
  it("인사팀 직무조사표 엑셀의 주기·시간 단위 환산식과 일치한다", () => {
    // 주 1회 × 1H = 연 52H
    expect(computeDutyHours({ freqPeriod: "WEEK", freqCount: 1, durationValue: 1, durationUnit: "H" }).annualHours).toBe(52);
    // 월 2회 × 8H = 연 192H
    expect(computeDutyHours({ freqPeriod: "MONTH", freqCount: 2, durationValue: 8, durationUnit: "H" }).annualHours).toBe(192);
    // 월 2회 × 2D(16H) = 연 384H
    expect(computeDutyHours({ freqPeriod: "MONTH", freqCount: 2, durationValue: 2, durationUnit: "D" }).annualHours).toBe(384);
    // 월 2회 × 30M(0.5H) = 연 12H
    expect(computeDutyHours({ freqPeriod: "MONTH", freqCount: 2, durationValue: 30, durationUnit: "M" }).annualHours).toBe(12);
    // 분기 1회 × 1D(8H) = 연 32H
    expect(computeDutyHours({ freqPeriod: "QUARTER", freqCount: 1, durationValue: 1, durationUnit: "D" }).annualHours).toBe(32);
    // 반기 2회 × 1D(8H) = 연 32H
    expect(computeDutyHours({ freqPeriod: "HALF", freqCount: 2, durationValue: 1, durationUnit: "D" }).annualHours).toBe(32);
  });

  it("여러 세부업무의 비중 합계가 반올림 오차 없이 정확히 100.0%가 된다", () => {
    const weights = distributeExact100Pct([100, 100, 100]);
    expect(roundSum(weights)).toBe(100);
    expect(weights).toEqual([33.4, 33.3, 33.3]);

    const duties: JobSurveyDutyInput[] = [
      {
        unitWork: "IT지원",
        processDesc: "PC 주변기기 교체",
        categoryCodes: ["WL001"],
        approverRank: "부장",
        difficulty: 1,
        proficiency: 5,
        freqPeriod: "WEEK",
        freqCount: 1,
        durationValue: 1,
        durationUnit: "H",
      },
      {
        unitWork: "SoftWare개발",
        processDesc: "K-System 프로세스 재설계",
        categoryCodes: ["WL011"],
        approverRank: "부장",
        difficulty: 5,
        proficiency: 5,
        freqPeriod: "MONTH",
        freqCount: 2,
        durationValue: 2,
        durationUnit: "D",
      },
      {
        unitWork: "원가계산",
        processDesc: "원가 회계 관리",
        categoryCodes: ["WL050"],
        approverRank: "부장",
        difficulty: 5,
        proficiency: 5,
        freqPeriod: "MONTH",
        freqCount: 1,
        durationValue: 2,
        durationUnit: "D",
      },
    ];
    const computed = recalculateDuties(duties);
    expect(computed.map((c) => c.annualHours)).toEqual([52, 384, 192]);
    expect(roundSum(computed.map((c) => c.weightPct))).toBe(100);
  });
});

describe("인사팀 작성지침(객관성·사실주의) 표현 점검", () => {
  it("희망·추측·모호한 표현을 감지하고 객관적 서술은 통과시킨다", () => {
    expect(checkFactBasedWriting("신규 ERP 도입을 하고 싶다")).toHaveLength(1);
    expect(checkFactBasedWriting("향후 자동화를 할 수도 있다")).toHaveLength(1);
    expect(checkFactBasedWriting("제반 업무 등등을 열심히 수행함")).toHaveLength(1);
    expect(
      checkFactBasedWriting("전사 정보시스템 안정 운용 및 원가 정합성 확보를 위하여 ERP 프로세스 개선과 인프라 관리를 수행함")
    ).toEqual([]);
  });
});

describe("실제 업무일지 실적 ➔ 직무조사표 환산 및 계획 대비 실적 비교", () => {
  const stats: ActualCategoryStat[] = [
    {
      categoryCode: "WL011",
      group: "SoftWare개발",
      categoryName: "KSYSTEM",
      remark: "KSYSTEM 프로그램 개발 및 수정",
      logCount: 12,
      taskCount: 5,
      workDays: 10,
      totalMinutes: 12 * 120, // 24H
      avgDifficulty: 4.6,
      sampleTitles: ["표준원가 화면 개선", "월마감 프로시저 튜닝"],
      lastWorkDate: "2026-12-22",
    },
    {
      categoryCode: "WL005",
      group: "IT지원",
      categoryName: "프린터",
      remark: "프린터 정비",
      logCount: 4,
      taskCount: 4,
      workDays: 4,
      totalMinutes: 4 * 30, // 2H
      avgDifficulty: 1.5,
      sampleTitles: ["2층 복합기 드라이버 설치"],
      lastWorkDate: "2026-12-20",
    },
    {
      categoryCode: "WL099",
      group: "전산기획",
      categoryName: "AI 메일 자동화",
      remark: "",
      logCount: 2,
      taskCount: 1,
      workDays: 2,
      totalMinutes: 240, // 4H (직무조사표 미반영 신규 업무)
      avgDifficulty: 5,
      sampleTitles: ["다우오피스 AI 메일 승인 모듈 구축"],
      lastWorkDate: "2026-12-23",
    },
  ];

  it("기간 일수를 정확히 계산하고 실제 일지로부터 직무내용 초안을 생성한다", () => {
    expect(inclusiveDaysBetween("2026-12-01", "2026-12-30")).toBe(30);
    const inferred = inferWorkloadFromActual({ logCount: 4, totalMinutes: 120, periodDays: 30 });
    expect(inferred.durationUnit).toBe("M");
    expect(inferred.durationValue).toBe(30);

    const autoDuties = buildDutiesFromActualStats(stats, 30, "부장");
    expect(autoDuties).toHaveLength(3);
    expect(roundSum(autoDuties.map((d) => d.weightPct))).toBe(100);
  });

  it("계획 업무비중 대비 실제 일지 시간 비중 편차와 미반영 업무, 가중 난이도를 산출한다", () => {
    const duties = recalculateDuties([
      {
        unitWork: "SoftWare개발",
        processDesc: "K-System 개발 및 유지보수",
        categoryCodes: ["WL011"],
        approverRank: "부장",
        difficulty: 5,
        proficiency: 4,
        freqPeriod: "MONTH",
        freqCount: 4,
        durationValue: 4,
        durationUnit: "H", // 연 192H (80%)
      },
      {
        unitWork: "IT지원",
        processDesc: "프린터 및 OA 지원",
        categoryCodes: ["WL005"],
        approverRank: "부장",
        difficulty: 2,
        proficiency: 5,
        freqPeriod: "MONTH",
        freqCount: 4,
        durationValue: 1,
        durationUnit: "H", // 연 48H (20%)
      },
    ]);

    const summary = comparePlanVsActual({ duties, actualStats: stats, periodDays: 30 });
    // 실제 총 30H: WL011 = 24H(80.0%), WL005 = 2H(6.7%), 미반영 WL099 = 4H(13.3%)
    expect(summary.totalActualHours).toBe(30);
    expect(summary.dutyRows[0].planWeightPct).toBe(80);
    expect(summary.dutyRows[0].actualWeightPct).toBe(80);
    expect(summary.dutyRows[1].planWeightPct).toBe(20);
    expect(summary.dutyRows[1].actualWeightPct).toBe(6.7);
    expect(summary.unmappedActuals).toHaveLength(1);
    expect(summary.unmappedActuals[0].actualWeightPct).toBe(13.3);
    expect(summary.plannedWeightedDifficulty).toBe(4.4);
    expect(summary.highDifficultyActualSharePct).toBe(93.3);
    expect(summary.alignmentScorePct).toBe(86.7);
  });

  it("인사팀 직무조사표 엑셀(.xls) 내보내기 시 수식 인젝션을 막고 Ⅰ~Ⅴ장을 모두 포함한다", () => {
    const duties = buildDutiesFromActualStats(stats, 30);
    const doc: JobSurveyDocument = {
      surveyId: 1,
      userId: "000303",
      userName: "박용현",
      surveyYear: 2026,
      teamCode: "IT",
      deptName: "IT팀",
      jobTitle: "=전산기획",
      positionName: "부장",
      supervisorName: "홍성택 전무",
      subordinateNames: "김연수 전임",
      reviewer1Name: "팀장",
      reviewer2Name: "부문장",
      status: "작성중",
      jobOverview: "전사 정보시스템 기획 및 운영을 수행함",
      purposes: [{ unitWork: "전산기획", purpose: "업무 생산성 향상" }],
      duties,
      spec: emptyJobSurveySpec(),
      revNo: 1,
      updatedAt: "2026-12-23",
    };
    const comp = comparePlanVsActual({ duties, actualStats: stats, periodDays: 30 });
    const html = buildJobSurveyExcelHtml(doc, comp, "2026-12-01 ~ 2026-12-30");
    expect(html).toContain("Ⅰ. 기본사항");
    expect(html).toContain("Ⅳ. 직무내용");
    expect(html).toContain("Ⅴ. 직무수행요건");
    expect(html).toContain("'=전산기획");
  });
});

function roundSum(nums: readonly number[]): number {
  return Math.round(nums.reduce((s, n) => s + n, 0) * 10) / 10;
}
