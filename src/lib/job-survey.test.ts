import { describe, expect, it } from "vitest";
import {
  annualHoursOf,
  buildSurveyExcelHtml,
  computeDuties,
  distribute,
  emptyJobSpec,
  findSurveyGaps,
  findSurveyHints,
  normalizeDuties,
  normalizeJobSpec,
  normalizeTasks,
  parseSurveyForm,
  type SurveyContent,
  type SurveyDuty,
} from "./job-survey";

const duty = (patch: Partial<SurveyDuty> = {}): SurveyDuty => ({
  taskId: null,
  unitWork: "전산기획",
  processDesc: "신기술 검토",
  approverRank: "부장",
  difficulty: 3,
  proficiency: 3,
  freqPeriod: "MONTH",
  freqCount: 1,
  durationValue: 1,
  durationUnit: "H",
  ...patch,
});
const content = (patch: Partial<SurveyContent> = {}): SurveyContent => ({
  overview: "시스템을 안정적으로 운영하기 위하여 전산 업무를 수행함",
  purposes: [{ unitWork: "전산기획", purpose: "업무 흐름을 개선한다" }],
  spec: emptyJobSpec(),
  careers: [],
  duties: [duty()],
  ...patch,
});

describe("직무량과 업무비중", () => {
  it.each([
    ["WEEK", 1, 1, "H", 52],
    ["MONTH", 2, 8, "H", 192],
    ["MONTH", 2, 2, "D", 384],
    ["MONTH", 2, 30, "M", 12],
    ["QUARTER", 1, 1, "D", 32],
    ["HALF", 2, 1, "D", 32],
    ["YEAR", 1, 10, "H", 10],
    ["DAY", 1, 1, "H", 260],
  ] as const)("%s %d회 × %d%s = 연 %d시간", (freqPeriod, freqCount, durationValue, durationUnit, hours) => {
    expect(annualHoursOf({ freqPeriod, freqCount, durationValue, durationUnit })).toBe(hours);
  });

  it("비중 합계는 언제나 100%다", () => {
    expect(distribute([100, 100, 100])).toEqual([33.4, 33.3, 33.3]);
    expect(distribute([0, 0])).toEqual([0, 0]);
    const list = computeDuties(Array.from({ length: 7 }, (_, i) => duty({ durationValue: i + 1 })));
    expect(Math.round(list.reduce((s, d) => s + d.weightPct, 0) * 10) / 10).toBe(100);
  });
});

describe("제출 전 점검", () => {
  it("비어 있는 칸을 줄 번호로 알려 준다", () => {
    expect(findSurveyGaps(content())).toEqual([]);
    expect(findSurveyGaps(content({ overview: "", duties: [] }))).toHaveLength(2);
    const duties = [duty(), duty({ approverRank: "" }), duty({ approverRank: "" }), duty(), duty({ approverRank: "", freqCount: 0 })];
    expect(findSurveyGaps(content({ duties }))).toEqual([
      "Ⅳ. 직무내용 2~3, 5번째 줄의 전결권자를 골라 주세요.",
      "Ⅳ. 직무내용 5번째 줄의 발생빈도와 소요시간을 적어 주세요.",
    ]);
    expect(findSurveyGaps(content({ duties: [duty({ proficiency: null }), duty({ difficulty: null })] }))[0]).toContain("모든 줄의 난이도와 숙련도");
  });

  it("작성지침에 어긋나는 내용은 막지 않고 알려 준다", () => {
    expect(findSurveyHints(content())).toEqual([]);
    const hints = findSurveyHints(
      content({
        purposes: [{ unitWork: "System운용", purpose: "" }],
        spec: { ...emptyJobSpec(), places: { office: 90, outside: 4, plant: null, etc: null } },
      })
    ).join("\n");
    expect(hints).toContain("System운용");
    expect(hints).toContain("작성요령 Ⅲ");
    expect(hints).toContain("94%");
  });
});

describe("저장 전 정리", () => {
  it("잘못된 값은 버리고 범위를 맞춘다", () => {
    const [d] = normalizeDuties([{ unitWork: " 기획 ", processDesc: "검토", difficulty: 9, proficiency: "4", freqPeriod: "없음", freqCount: -1, durationValue: "2", durationUnit: "Z" }]);
    expect(d).toMatchObject({ unitWork: "기획", difficulty: null, proficiency: 4, freqPeriod: "MONTH", freqCount: 0, durationValue: 2, durationUnit: "H" });
    expect(normalizeTasks([{ unitWork: "기획", processDesc: "검토", difficulty: 4, proficiency: 2 }, { unitWork: "", processDesc: "" }])).toHaveLength(1);
    expect(normalizeJobSpec(null)).toEqual(emptyJobSpec());
  });
});

/** 인사팀 엑셀 [양식] 시트를 줄인 것. 이름은 지어낸 것입니다. */
const FORM: string[][] = [
  ["", "직 무 조 사 표(직무기술서+직무명세서)"],
  ["Ⅰ.기본사항"],
  ["", "소  속", "전산팀", "", "", "직무명", "", "전산기획", "", "", "작성자", "", "윤가람", "", "", "직위", "", "수석"],
  ["", "보고체계", "직속상사", "강도현 팀장"],
  ["", "", "부하직원", "오세린 대리"],
  ["", "1차 확인자", "", "   (印)", "", "", "", "", "", "2차 확인자"],
  ["Ⅱ.직무개요"],
  ["", "시스템 운영을 위하여\n전산 업무를 수행함"],
  ["Ⅲ.직무목적"],
  ["", "목적", "IT지원"],
  ["", "목적", "원가를 제때 제공하기 위하여 결산을 지원한다."],
  ["Ⅳ.직무내용"],
  ["", "단위업무", "세부업무 수행절차\n(Process)", "", "", "", "전결권자\n(사장,부장)", "", "업무\n비중", "업무난이도\n(저)1~5(고)", "", "", "업무숙련도\n(저)1~5(고)", "직무량(발생빈도,회)", "", "", "", "", "", "소요시간"],
  ["", "", "", "", "", "", "", "", "100%", "", "", "", "", "일", "주", "월", "분기", "반기", "년", "시간", "단위"],
  ["", "IT지원", "개인 PC 교체", "", "", "", "부장", "", "35.1%", "1", "", "", "5", "", "1", "", "", "", "", "1", "H"],
  ["", "", "시스템 백업 점검", "", "", "", "부장", "", "0.6%", "5", "", "", "4", "", "", "1", "", "", "", "1", "D"],
  ["", "합계", "", "", "", "", "", "", "100%"],
  ["Ⅴ.직무수행요건"],
  ["", "전  공", "", "1순위 ( 전산정보 )   2순위 ( 컴퓨터 공학 )   3순위 (  )"],
  ["", "자격증/면허", "", "정보처리산업기사", "", "", "", "", "", "", "적정연령", "", "", "25세  ~  60세"],
  ["", "외국어\n능  력", "외국어명", "제1외국어 :  영어  (정도: 초급   )  제2외국어 :   (정도:   )"],
  ["", "", "정 도 (V 체크)", "●독해정도 가능  ②독해·작문정도 가능  ③회화정도 가능"],
  ["", "정보화\n능  력", "항 목 (V 체크)", "EXCEL ( V )   MS-WORD (  )   HWP ( V )"],
  ["", "", "정 도 (V 체크)", "①초급단계   ●중급단계   ③고급단계"],
  ["", "필요지식", "", "1) 데이터베이스\n2) 네트워크"],
  ["", "과거~현재까지의 경험직무", "", "", "", "", "", "", "", "향후 이동가능 직무"],
  ["", "직 무 명", "", "", "", "수행기간", "", "", "", "직무명"],
  ["", "전산관리", "", "", "", "10년", "", "", "원가관리"],
  ["", "   3. 현직무 숙련 도달기간(개월)", "", "", "36 개월"],
  ["", "1) 작업장소", "", "사무실 (   95 %), 사무실밖 (   5 %), 공장 (  %), 기타 (  %)"],
  ["", "2) 작업자세", "", "앉아있는 자세 ( 90 %), 서있는 자세 ( 10 %), 걷는 자세 (  %), 기타 (  %)"],
  ["", "3) 작업환경에서의 위험요소", "", "YES (  ), NO (  V  )"],
  ["", "4) 작업시 소요 및 취급장비", "", "개인PC(  V   ),  기계설비(     ), 기타 ( 측정기 )"],
];

/** 내보낸 표를 엑셀에서 열어 전체 복사한 모양(병합 칸은 첫 칸에만 값)으로 바꿉니다. */
function toGrid(html: string): string[][] {
  const grid: string[][] = [];
  const taken = new Set<string>();
  const unescape = (s: string) =>
    s
      .replace(/<br\s*\/?>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&");
  [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].forEach((tr, y) => {
    grid[y] ??= [];
    let x = 0;
    for (const td of tr[1].matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)) {
      while (taken.has(`${y},${x}`)) x++;
      const cs = Number(td[1].match(/colspan="(\d+)"/)?.[1] ?? 1);
      const rs = Number(td[1].match(/rowspan="(\d+)"/)?.[1] ?? 1);
      for (let r = 0; r < rs; r++) for (let c = 0; c < cs; c++) taken.add(`${y + r},${x + c}`);
      grid[y][x] = unescape(td[2]);
      x += cs;
    }
  });
  return grid.map((r) => Array.from(r, (c) => c ?? ""));
}

describe("인사팀 엑셀 양식 읽기와 쓰기", () => {
  it("양식의 다섯 장을 모두 읽는다", () => {
    const p = parseSurveyForm(FORM)!;
    expect(p).toMatchObject({
      deptName: "전산팀",
      jobName: "전산기획",
      userName: "윤가람",
      positionName: "수석",
      supervisorName: "강도현 팀장",
      subordinateNames: "오세린 대리",
      reviewer1Name: "",
      reviewer2Name: "",
      overview: "시스템 운영을 위하여\n전산 업무를 수행함",
      purposes: [
        { unitWork: "IT지원", purpose: "" },
        { unitWork: "", purpose: "원가를 제때 제공하기 위하여 결산을 지원한다." },
      ],
      careers: [{ jobName: "전산관리", duration: "10년" }],
    });
    expect(p.duties).toEqual([
      duty({ unitWork: "IT지원", processDesc: "개인 PC 교체", difficulty: 1, proficiency: 5, freqPeriod: "WEEK" }),
      duty({ unitWork: "IT지원", processDesc: "시스템 백업 점검", difficulty: 5, proficiency: 4, durationUnit: "D" }),
    ]);
    expect(p.spec).toMatchObject({
      majors: ["전산정보", "컴퓨터 공학", ""],
      license: "정보처리산업기사",
      ageRange: "25세 ~ 60세",
      languageGrade: 1,
      itSkills: ["EXCEL", "HWP"],
      itSkillGrade: 2,
      knowledge: "1) 데이터베이스\n2) 네트워크",
      nextJobs: "원가관리",
      masteryMonths: 36,
      places: { office: 95, outside: 5 },
      hasHazard: false,
      usesPc: true,
      usesMachine: false,
      otherEquipment: "측정기",
    });
  });

  it("양식에 적힌 비중이 빈도와 시간으로 계산한 값과 다르면 알려 준다", () => {
    expect(parseSurveyForm(FORM)!.warnings).toEqual([expect.stringContaining("시스템 백업 점검")]);
    expect(parseSurveyForm(FORM)!.warnings[0]).toContain("64.9%");
  });

  it("양식이 아닌 표는 읽지 않는다", () => {
    expect(parseSurveyForm([["날짜", "내용"], ["2026-01-01", "점검"]])).toBeNull();
  });

  it("내려받은 양식을 다시 붙여넣어도 내용이 같다", () => {
    const p = { ...parseSurveyForm(FORM)!, purposes: [{ unitWork: "IT지원", purpose: "업무용 기기를 끊김 없이 쓰게 한다" }] };
    const again = parseSurveyForm(toGrid(buildSurveyExcelHtml({ ...p, surveyYear: 2026 })))!;
    expect(again.duties).toEqual(p.duties);
    expect(again.spec).toEqual(p.spec);
    expect(again.careers).toEqual(p.careers);
    expect(again.overview).toBe(p.overview);
    expect(again.purposes).toEqual(p.purposes);
    expect(again.warnings).toEqual([]);
    expect(again).toMatchObject({ jobName: p.jobName, userName: p.userName, deptName: p.deptName, supervisorName: p.supervisorName });
  });

  it("엑셀 수식으로 읽힐 값은 글자로 내보낸다", () => {
    const html = buildSurveyExcelHtml({ ...parseSurveyForm(FORM)!, overview: "=HYPERLINK(1)<b>", surveyYear: 2026 });
    expect(html).toContain("&#39;=HYPERLINK(1)&lt;b&gt;".replace("&#39;", "'"));
  });
});
