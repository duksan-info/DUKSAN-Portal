import { describe, expect, it } from "vitest";
import {
  alignPastedRows,
  buildWorkLogCsv,
  extractTrailingDuration,
  findSecretKinds,
  findSimilarTasks,
  formatMinutes,
  getActiveToken,
  normalizeGridEntry,
  parseDurationInput,
  parseQuickInput,
  parseWorkDate,
  rankCategoryCandidates,
  removeToken,
  resolveBulkRow,
  resolveRequesterText,
  searchCategories,
  splitTitleAndContent,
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
