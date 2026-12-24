import { describe, expect, it } from "vitest";
import {
  alignPastedRows,
  buildOpenIssueCsv,
  buildWorkLogCsv,
  daysBetween,
  describeAge,
  describeLastWork,
  extractTrailingDuration,
  findSecretKinds,
  findSimilarTasks,
  findSnippet,
  formatMinutes,
  getActiveToken,
  normalizeGridEntry,
  parseDurationInput,
  parseQuickInput,
  parseWorkDate,
  rankCategoryCandidates,
  readTodoSheet,
  removeToken,
  resolveBulkRow,
  resolveRequesterText,
  resolveTodoRow,
  searchCategories,
  searchTerms,
  shiftIsoMonths,
  splitTitleAndContent,
  statusToContinue,
  type BulkContext,
  type WorkCategoryDto,
  type WorkPersonDto,
} from "./worklog-parse";
import { parseExcelClipboardText } from "../components/ui/sheet-layout/sheet-paste";

const people: WorkPersonDto[] = [
  { userId: "1001", name: "홍길동", deptName: "영업부" },
  { userId: "1002", name: "김영희", deptName: "회계팀" },
  { userId: "1003", name: "이철수", deptName: "생산팀" },
  { userId: "1004", name: "이철수", deptName: "물류팀" },
];
const members: WorkPersonDto[] = [
  { userId: "9001", name: "나담당", deptName: "IT" },
  { userId: "9002", name: "박동료", deptName: "IT" },
];
const categories: WorkCategoryDto[] = [
  { code: "WL001", group: "SoftWare개발", name: "KSYSTEM", remark: "KSYSTEM 프로그램 개발 및 수정" },
  { code: "WL002", group: "HardWare운용", name: "KSYSTEM", remark: "" },
  { code: "WL003", group: "HardWare운용", name: "방화벽, 보안", remark: "방화벽설정" },
  { code: "WL004", group: "IT지원", name: "프린터", remark: "프린터/FAX 드라이버 설치, 토너 관리" },
];
const ctx: BulkContext = { me: { userId: "9001", name: "나담당" }, members, people, categories, defaultDate: "2026-12-23" };

describe("작업시간", () => {
  it("직접 적은 값을 분으로 바꾼다", () => {
    expect(parseDurationInput("1.5")).toBe(90);
    expect(parseDurationInput("1.5h")).toBe(90);
    expect(parseDurationInput("1h30m")).toBe(90);
    expect(parseDurationInput("1시간 30분")).toBe(90);
    expect(parseDurationInput("1:30")).toBe(90);
    expect(parseDurationInput("45분")).toBe(45);
    expect(parseDurationInput("0")).toBeNull();
    expect(parseDurationInput("25")).toBeNull();
    expect(parseDurationInput("두 시간")).toBeNull();
  });

  it("표시한 값을 다시 읽으면 같은 값이 된다", () => {
    for (const m of [10, 30, 45, 60, 90, 100, 240, 1440]) expect(parseDurationInput(formatMinutes(m))).toBe(m);
  });

  it("글 맨 끝의 시간만 떼어내고 본문의 숫자는 건드리지 않는다", () => {
    expect(extractTrailingDuration("점검\n> 완료 1.5h")).toEqual({ text: "점검\n> 완료", minutes: 90 });
    expect(extractTrailingDuration("UTP 케이블 10m").minutes).toBeNull();
    expect(extractTrailingDuration("2h 걸린 작업\n> 내용").minutes).toBeNull();
    expect(extractTrailingDuration("모델 X1h").minutes).toBeNull();
    expect(extractTrailingDuration("업타임 48h").minutes).toBeNull();
  });
});

describe("빠른 입력", () => {
  it("첫 줄은 제목, 다음 줄부터 내용이 된다", () => {
    expect(splitTitleAndContent("\n> 환율등록 오류\n\n> 원인 확인\n- 사이트 변경\n")).toEqual({
      title: "환율등록 오류",
      content: "> 원인 확인\n- 사이트 변경",
    });
  });

  it("요청자, 구분, 시간을 빼내고 글을 정리한다", () => {
    expect(
      parseQuickInput({ text: "프린터 교체 @홍길동 #프린터\n> 토너 확인 1h", hasTask: false, people, categories })
    ).toEqual({
      title: "프린터 교체",
      content: "> 토너 확인",
      minutes: 60,
      requesters: [people[0]],
      categoryCode: "WL004",
    });
  });

  it("동명이인, 메일 주소, 여러 곳에 있는 구분은 글에 그대로 둔다", () => {
    const r = parseQuickInput({ text: "@이철수 문의\n> a@b.co.kr 확인 #KSYSTEM", hasTask: false, people, categories });
    expect(r.requesters).toEqual([]);
    expect(r.categoryCode).toBeNull();
    expect(r.title).toBe("@이철수 문의");
    expect(r.content).toBe("> a@b.co.kr 확인 #KSYSTEM");
  });

  it("시간을 버튼으로 고르면 본문의 1.5h는 남긴다", () => {
    const r = parseQuickInput({ text: "점검 1.5h", hasTask: false, readDuration: false, people, categories });
    expect(r).toMatchObject({ title: "점검 1.5h", minutes: null });
  });

  it("이어쓰기에서는 첫 줄도 내용이다", () => {
    expect(parseQuickInput({ text: "> 이어서 작업\n> 끝", hasTask: true, people, categories })).toMatchObject({
      title: "",
      content: "> 이어서 작업\n> 끝",
    });
  });

  it("커서 앞의 토큰을 찾고 지운다", () => {
    const text = "프린터 교체 @홍길 요청";
    const token = getActiveToken(text, 10);
    expect(token).toEqual({ kind: "@", query: "홍길", start: 7, end: 10 });
    expect(removeToken(text, token!)).toEqual({ text: "프린터 교체 요청", caret: 6 });
    expect(getActiveToken("a@b", 3)).toBeNull();
  });
});

describe("그리드 새 행", () => {
  const run = (title: string, content: string, minutesText = "") => normalizeGridEntry({ title, content, minutesText });
  it("내용만 적으면 첫 줄이 제목이 된다", () => {
    expect(run("", "환율등록 오류\n> 사이트 확인 1h")).toEqual({ ok: true, title: "환율등록 오류", content: "> 사이트 확인", minutes: 60 });
  });
  it("내용 첫 줄에 되풀이한 제목은 뺀다", () => {
    expect(run("환율등록 오류", "환율등록  오류\n> 사이트 확인")).toMatchObject({ title: "환율등록 오류", content: "> 사이트 확인" });
    expect(run("환율등록 오류", "> 사이트 확인")).toMatchObject({ content: "> 사이트 확인" });
  });
  it("시간 칸이 먼저이고, 읽을 수 없으면 알린다", () => {
    expect(run("점검", "완료 1h", "2")).toMatchObject({ content: "완료 1h", minutes: 120 });
    expect(run("점검", "", "두시간").ok).toBe(false);
    expect(run(" ", " \n").ok).toBe(false);
  });
  it("요청자 칸은 이미 고른 동명이인을 지키고, 없는 이름은 외부로 둔다", () => {
    expect(resolveRequesterText("이철수, 홍길동, 외부업체", [people[3]], people)).toEqual([
      people[3],
      people[0],
      { userId: null, name: "외부업체", deptName: "외부" },
    ]);
    expect(resolveRequesterText("", [people[0]], people)).toEqual([]);
  });
});

describe("민감한 값 감지", () => {
  it("비밀번호와 인증키로 보이는 값을 찾는다", () => {
    expect(findSecretKinds("계정 생성\n비밀번호 : Abcd1234!")).toEqual(["비밀번호"]);
    expect(findSecretKinds("PW - test1234")).toEqual(["비밀번호"]);
    expect(findSecretKinds("API_KEY=abcdefgh1234")).toEqual(["인증키"]);
  });
  it("비밀번호를 언급하기만 한 글은 막지 않는다", () => {
    expect(findSecretKinds("비밀번호 초기화 요청", "비밀번호: 변경 완료", "비밀번호 재설정 - https://example.com/reset")).toEqual([]);
  });
});

describe("비슷한 업무와 구분 후보", () => {
  it("띄어쓰기가 달라도 비슷한 제목을 찾는다", () => {
    const tasks = [{ title: "DuksanBI 아키텍처 설계" }, { title: "프린터 교체" }];
    expect(findSimilarTasks("Duksan BI 아키텍처설계", tasks)).toEqual([tasks[0]]);
    expect(findSimilarTasks("환율등록 오류", tasks)).toEqual([]);
  });
  it("비슷한 글의 구분을 먼저, 최근에 쓴 구분을 다음에 놓는다", () => {
    const codes = rankCategoryCandidates({
      text: "방화벽 정책 추가",
      history: [
        { text: "방화벽 정책 변경 요청", code: "WL003" },
        { text: "없어진 구분", code: "WL999" },
      ],
      recentCodes: ["WL001", "WL003", "WL999"],
      categories,
    });
    expect(codes[0]).toBe("WL003");
    expect(codes).toContain("WL001");
    expect(codes).not.toContain("WL999");
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe("사용여부를 끈 구분", () => {
  const retired = categories.map((c) => (c.code === "WL004" ? { ...c, isActive: false } : c));
  it("새로 고르는 곳에는 나오지 않는다", () => {
    expect(searchCategories(retired, "프린터")).toEqual([]);
    expect(searchCategories(retired, "", 99).map((c) => c.code)).toEqual(["WL001", "WL002", "WL003"]);
    expect(parseQuickInput({ text: "교체 #프린터", hasTask: false, people, categories: retired }).categoryCode).toBeNull();
    expect(rankCategoryCandidates({ text: "프린터 교체", history: [{ text: "프린터 교체", code: "WL004" }], recentCodes: ["WL004"], categories: retired })).not.toContain("WL004");
    expect(resolveBulkRow(["IT지원", "프린터", "토너", "", "", "", "2026-12-22", "", "", "", "", ""], { ...ctx, categories: retired }).row.categoryCode).toBeNull();
  });
});

describe("엑셀 붙여넣기", () => {
  it("여러 가지 날짜 표기를 읽는다", () => {
    for (const s of ["2026-12-05", "2026-12-05 00:00:00", "2026.12.5", "2026년 12월 5일", "20261205", "12/5", "12월 5일"]) {
      expect(parseWorkDate(s, "2026-12-23")).toBe("2026-12-05");
    }
    expect(parseWorkDate("2026-02-30", "2026-12-23")).toBeNull();
    expect(parseWorkDate("2026-03-18\n2026-03-20", "2026-12-23")).toBeNull();
  });

  it("작업내용 열부터 복사해도 열을 맞춘다", () => {
    const raw = '"환율등록\n> 사이트 확인"\t영업\t홍길동\t2026-12-22\t나담당';
    const [cells] = alignPastedRows(parseExcelClipboardText(raw), ctx.defaultDate);
    const { row, errors } = resolveBulkRow(cells, ctx);
    expect(errors).toEqual([]);
    expect(row).toMatchObject({
      title: "환율등록",
      content: "> 사이트 확인",
      workDate: "2026-12-22",
      requesters: [{ userId: "1001", name: "홍길동", deptName: "영업부" }],
      status: "완료",
    });
  });

  it("전체 열을 읽고 공동 작업자와 외부 요청자를 처리한다", () => {
    const raw = 'software개발\tksystem\t마감 화면\t"마감 화면\n> 수정"\t회계\t"김영희\n외부업체"\t2026-12-21\t"나담당\n박동료"\t박동료\t참고';
    const [cells] = alignPastedRows(parseExcelClipboardText(raw), ctx.defaultDate);
    const { row, errors, warnings } = resolveBulkRow(cells, ctx);
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(row).toMatchObject({
      categoryCode: "WL001",
      title: "마감 화면",
      content: "> 수정\n> 메모: 참고",
      coWorkerIds: ["9002"],
      reviewerUserId: "9002",
      requesters: [
        { userId: "1002", name: "김영희", deptName: "회계팀" },
        { userId: null, name: "외부업체", deptName: "회계" },
      ],
    });
  });

  it("다른 사람 일지, 읽을 수 없는 날짜, 비밀번호가 든 행은 막는다", () => {
    const make = (content: string, date: string, worker: string) =>
      resolveBulkRow(["", "", "", content, "", "", date, worker, "", "", "", ""], ctx).errors;
    expect(make("점검", "2026-12-22", "박동료")).toHaveLength(1);
    expect(make("점검", "어제", "나담당")).toHaveLength(1);
    expect(make("서버 계정\n비밀번호: Abcd1234", "2026-12-22", "")).toHaveLength(1);
    expect(make("", "2026-12-22", "")).toHaveLength(1);
  });
});

describe("처리예정", () => {
  const today = "2026-12-23";
  const todoCtx = { members, people, categories, today, asLong: false };
  const listHeader = ["분야", "", "주제", "처리예정(미처리) 목록", "부서", "요청자", "발생일", "실행", "검토", "메모"];
  const issueHeader = ["접수일", "데드라인", "처리일", "완료\n여부", "난이도", "우선\n순위", "대분류", "구분", "부서", "업무명\n(프로그램명)", "현상 및 요구사항", "처리방안", "처리\n담당자", "요청자", "비고"];
  const issue = (over: Record<number, string> = {}) => {
    const row = ["2025-03-02", "", "", "", "4", "1", "소프트웨어유지보수", "KSYSTEM", "회계", "원장 조회", "이월 잔액이 다름", "조건 수정", "나담당", "김영희", ""];
    for (const [i, v] of Object.entries(over)) row[Number(i)] = v;
    return row;
  };

  it("업무일지 아래쪽 처리예정 목록을 읽고 빈 줄은 뺀다", () => {
    const { rows, closed } = readTodoSheet(
      [
        listHeader,
        ["IT지원", "프린터", "토너 재고", "토너 재고\n> 수량 확인", "영업부", "홍길동", "2026-12-01", "박동료", "", "급함"],
        ["", "", "", "", "", "", "", "", "", ""],
        ["", "", "", "공용 PC 교체\n> 견적", "", "", "", "??", "", ""],
      ],
      today
    );
    expect(closed).toBe(0);
    expect(rows).toHaveLength(2);
    const first = resolveTodoRow(rows[0], todoCtx);
    expect(first.errors).toEqual([]);
    expect(first.row).toMatchObject({
      title: "토너 재고",
      plan: "> 수량 확인\n> 메모: 급함",
      categoryCode: "WL004",
      status: "대기",
      priority: null,
      ownerUserId: "9002",
      receivedDate: "2026-12-01",
      requesters: [{ userId: "1001", name: "홍길동", deptName: "영업부" }],
    });
    const second = resolveTodoRow(rows[1], todoCtx);
    expect(second.row).toMatchObject({ title: "공용 PC 교체", plan: "> 견적", ownerUserId: null, receivedDate: null, categoryCode: null });
    expect(second.warnings).toEqual(["구분이 없어 미분류로 넣습니다"]);
  });

  it("미결 LIST는 머리글이 있거나 없거나, 앞에 빈 열이 있어도 읽는다", () => {
    for (const table of [[["전산 업무 미결 LIST"], issueHeader, issue()], [issue()], [["", ...issue()]]]) {
      const { rows } = readTodoSheet(table, today);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ isOpenIssue: true, topic: "원장 조회", received: "2025-03-02", owner: "나담당" });
    }
  });

  it("끝난 행, 다시 나온 머리글, 똑같은 행을 뺀다", () => {
    const { rows, closed, duplicated } = readTodoSheet(
      [issueHeader, issue(), issue({ 3: "완료", 9: "끝난 일" }), issue({ 3: "불가", 9: "못 하는 일" }), issueHeader, issue(), issue({ 3: "보류", 9: "미룬 일" })],
      today
    );
    expect(rows.map((r) => r.topic)).toEqual(["원장 조회", "미룬 일"]);
    expect([closed, duplicated]).toEqual([2, 1]);
    expect(resolveTodoRow(rows[1], todoCtx).row.status).toBe("보류");
  });

  it("장기미결과제는 처리방안과 우선순위를 제 칸에 넣고, 옮기지 못한 값만 내용에 남긴다", () => {
    const [src] = readTodoSheet([issueHeader, issue({ 7: "없는 구분", 12: "외부업체", 14: "참고" })], today).rows;
    const { row } = resolveTodoRow(src, { ...todoCtx, asLong: true });
    expect(row).toMatchObject({ isLong: true, priority: 1, difficulty: 4, categoryCode: null, ownerUserId: null, solution: "조건 수정" });
    expect(row.plan).toBe("이월 잔액이 다름\n> 엑셀 분류: 소프트웨어유지보수 · 없는 구분\n> 엑셀 담당: 외부업체\n> 메모: 참고");
    expect(resolveTodoRow(src, todoCtx).row.isLong).toBe(false);
    const [odd] = readTodoSheet([issueHeader, issue({ 5: "5" })], today).rows;
    expect(resolveTodoRow(odd, todoCtx).row).toMatchObject({ priority: null, plan: "이월 잔액이 다름\n> 엑셀 우선순위: 5" });
  });

  it("처리방안에 든 비밀번호도 막는다", () => {
    const [src] = readTodoSheet([issueHeader, issue({ 11: "비밀번호: abcd1234" })], today).rows;
    expect(resolveTodoRow(src, todoCtx).errors).toHaveLength(1);
  });

  it("장기미결과제를 내보낸 파일을 다시 붙여넣으면 같은 값이 된다", () => {
    const csv = buildOpenIssueCsv([
      {
        received: "2025-03-02", followUp: "2027-03-24", closed: "", status: "보류", difficulty: 4, priority: 2, group: "SoftWare개발",
        category: "KSYSTEM", dept: "회계팀", title: "원장 조회", plan: "이월 잔액이 다름\n> 둘째 줄", solution: "조건 수정", owner: "나담당", requester: "김영희", memo: "",
      },
    ]);
    const table = parseExcelClipboardText(csv.slice(1).replace(/","/g, '"\t"'));
    const { row, errors } = resolveTodoRow(readTodoSheet(table, today).rows[0], { ...todoCtx, asLong: true });
    expect(errors).toEqual([]);
    expect(row).toEqual({
      title: "원장 조회", plan: "이월 잔액이 다름\n> 둘째 줄", solution: "조건 수정", isLong: true, categoryCode: "WL001", status: "보류", priority: 2, difficulty: 4,
      ownerUserId: "9001", receivedDate: "2025-03-02", followUpDate: "2027-03-24", requesters: [{ userId: "1002", name: "김영희", deptName: "회계팀" }],
    });
  });

  it("몇 달 뒤 날짜와 경과를 계산한다", () => {
    expect(shiftIsoMonths("2026-12-24", 1)).toBe("2027-01-24");
    expect(shiftIsoMonths("2026-11-30", 3)).toBe("2027-02-28");
    expect(shiftIsoMonths("2026-12-24", 12)).toBe("2027-12-24");
    expect(describeAge("2026-12-01", today)).toBe("22일");
    expect(describeAge("2026-07-24", today)).toBe("4개월");
    expect(describeAge("2017-05-10", today)).toBe("9년 7개월");
    expect(describeAge("2025-12-23", today)).toBe("1년");
    expect(describeAge("2027-01-01", today)).toBe("");
    expect(describeAge(null, today)).toBe("");
  });

  it("옛 대분류 이름을 지금 분야로 바꾼다", () => {
    const [src] = readTodoSheet([issueHeader, issue()], today).rows;
    expect(resolveTodoRow(src, todoCtx).row.categoryCode).toBe("WL001");
  });

  it("담당이 여럿이면 첫 사람을 담당으로 넣고 나머지는 내용에 적는다", () => {
    const [src] = readTodoSheet([listHeader, ["", "", "합동 점검", "", "", "", "2026-12-20", "박동료\n나담당", "", ""]], today).rows;
    const { row, warnings } = resolveTodoRow(src, todoCtx);
    expect(row).toMatchObject({ ownerUserId: "9002", plan: "> 함께: 나담당" });
    expect(warnings).toContain("담당은 박동료님으로 넣고 나담당님은 내용에 적습니다");
  });

  it("비밀번호로 보이는 값은 막는다", () => {
    const [src] = readTodoSheet([listHeader, ["", "", "계정 정리", "비밀번호: abcd1234", "", "", "", "", "", ""]], today).rows;
    expect(resolveTodoRow(src, todoCtx).errors).toHaveLength(1);
  });

  it("시작하지 않은 대기 업무만 진행으로 바꿔 이어 쓴다", () => {
    expect(statusToContinue({ status: "대기", lastWorkDate: null })).toBe("진행");
    expect(statusToContinue({ status: "대기", lastWorkDate: "2026-12-01" })).toBe("대기");
    expect(statusToContinue({ status: "보류", lastWorkDate: null })).toBe("보류");
    expect(statusToContinue({ status: "완료", lastWorkDate: "2026-12-01" })).toBe("진행");
  });

  it("연도 없이 적은 날짜는 해가 바뀌어도 맞는 해로 읽는다", () => {
    expect(parseWorkDate("1/5", "2026-12-23", "future")).toBe("2027-01-05");
    expect(parseWorkDate("12/30", "2026-12-23", "future")).toBe("2026-12-30");
    expect(parseWorkDate("12/30", "2027-01-04")).toBe("2026-12-30");
    expect(parseWorkDate("3/2", "2026-12-23")).toBe("2026-03-02");
    expect(parseWorkDate("2026-01-05", "2026-12-23", "future")).toBe("2026-01-05");
  });

  it("경과일과 마지막 일지를 계산한다", () => {
    expect(daysBetween("2026-12-01", today)).toBe(22);
    expect(daysBetween("2025-12-23", today)).toBe(365);
    expect(daysBetween(null, today)).toBeNull();
    expect(describeLastWork(null, today)).toBe("시작 전");
    expect(describeLastWork("2026-12-22", today)).toBe("어제 기록");
  });
});

describe("지난 일지 찾기", () => {
  it("찾을 말을 나누고 겹치는 말과 너무 많은 말은 줄인다", () => {
    expect(searchTerms("  토너  교체 토너 ")).toEqual(["토너", "교체"]);
    expect(searchTerms("KSYSTEM 권한")).toEqual(["ksystem", "권한"]);
    expect(searchTerms(null)).toEqual([]);
    expect(searchTerms("1 2 3 4 5 6 7 8")).toHaveLength(6);
  });

  it("띄어쓰기를 무시하고 처음 나온 줄에서 원래 글자 그대로 보여 준다", () => {
    const text = "> 확인\n> 표준 원가 계산 자료 정리\n> 원가계산";
    expect(findSnippet(text, ["원가계산"])).toEqual({ line: 1, before: "> 표준 ", hit: "원가 계산", after: " 자료 정리" });
    expect(findSnippet(text, ["없음"])).toBeNull();
    expect(findSnippet("KSystem 권한", ["권한", "ksystem"])).toMatchObject({ line: 0, hit: "KSystem" });
    const long = findSnippet(`${"가".repeat(60)}찾을말${"나".repeat(60)}`, ["찾을말"], 10);
    expect(long).toEqual({ line: 0, before: `…${"가".repeat(10)}`, hit: "찾을말", after: `${"나".repeat(10)}…` });
  });
});

describe("내보내기", () => {
  const base = {
    group: "IT지원",
    category: "프린터",
    title: "토너 교체",
    content: '> "검정" 교체',
    deptNames: "영업부",
    requesterNames: "홍길동",
    workDate: "2026-12-22",
    workerName: "나담당",
    reviewerName: "",
    workMinutes: 90,
    status: "완료",
  };
  it("내보낸 파일을 다시 붙여넣으면 같은 값이 된다", () => {
    const csv = buildWorkLogCsv([base]).slice(1);
    const tsv = csv.replace(/","/g, '"\t"');
    const rows = parseExcelClipboardText(tsv);
    const { row, errors } = resolveBulkRow(alignPastedRows(rows.slice(1), ctx.defaultDate)[0], ctx);
    expect(errors).toEqual([]);
    expect(row).toMatchObject({ title: base.title, content: base.content, workMinutes: 90, categoryCode: "WL004", workDate: base.workDate });
  });
  it("수식으로 실행될 수 있는 글을 막는다", () => {
    expect(buildWorkLogCsv([{ ...base, title: "=1+1" }])).toContain(`"'=1+1"`);
  });
});
