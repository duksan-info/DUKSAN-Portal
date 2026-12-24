import { describe, expect, it } from "vitest";
import {
  applyCategoryMapping,
  chunkImportTasks,
  IMPORT_BATCH_PATTERN,
  IMPORT_KEY_PATTERN,
  mayHoldSecret,
  newImportBatch,
  planLogs,
  planTodos,
  readWorkbook,
  textKey,
  type ImportedLogState,
  type ImportedTaskState,
} from "./worklog-import";
import { maskSecrets, normalizeKey, type WorkCategoryDto, type WorkPersonDto } from "./worklog-parse";
import type { XlsxSheet } from "./xlsx-read";

const members: WorkPersonDto[] = [
  { userId: "9001", name: "박가람", deptName: "IT" },
  { userId: "9002", name: "김나래", deptName: "IT" },
  { userId: "9003", name: "김다온", deptName: "IT" },
];
const people: WorkPersonDto[] = [...members, { userId: "1001", name: "홍길동", deptName: "영업부" }];
const categories: WorkCategoryDto[] = [
  { code: "WL001", group: "IT지원", name: "PC관리, 테블릿", remark: "" },
  { code: "WL002", group: "IT지원", name: "프린터", remark: "" },
  { code: "WL003", group: "SoftWare개발", name: "KSYSTEM", remark: "" },
];
const ctx = { members, people, categories, today: "2026-12-24" };
const HEADER = ["분야", "구분", "주제", "작업내용", "부서", "요청자", "작업일", "실행", "검토", "메모"];
const TODO_HEADER = ["분야", "", "주제", "처리예정(미처리) 목록", "부서", "요청자", "발생일", "실행", "검토", "메모"];
const LONG_HEADER = ["", "접수일", "데드라인", "처리일", "완료\n여부", "난이도", "우선\n순위", "대분류", "구분", "부서", "업무명\n(프로그램명)", "현상 및 요구사항", "처리방안", "처리\n담당자", "요청자", "비고"];

type Line = [content: string, date: string, worker: string, more?: { group?: string; category?: string; topic?: string; requester?: string; outside?: string }];
const line = ([content, date, worker, m = {}]: Line) => [m.group ?? "", m.category ?? "", m.topic ?? "", content, "", m.requester ?? "", date, worker, "", "", ...(m.outside ? ["", m.outside] : [])];
const sheet = (name: string, rows: string[][], o: Partial<XlsxSheet> = {}): XlsxSheet => ({ name, hidden: false, noteCells: [], rows: rows.map((cells, i) => ({ no: i + 1, cells })), ...o });
const logSheet = (lines: Line[], todos: string[][] = []) =>
  sheet("업무일지", [["", "", "", "2026년 업무일지"], HEADER, ...lines.map(line), ...(todos.length > 0 ? [TODO_HEADER, ...todos] : [])]);
const read = (...sheets: XlsxSheet[]) => readWorkbook(sheets, ctx);
const none = { logs: [] as ImportedLogState[], tasks: [] as ImportedTaskState[] };
const keysOf = (book: ReturnType<typeof read>) => new Set(book.logs.map((r) => r.key));
const planOf = (book: ReturnType<typeof read>, saved = none) => planLogs(book.logs.filter((r) => r.review.length === 0), keysOf(book), saved);

/** 한 번 올린 결과를 저장된 자료로 바꿉니다. */
function saveAll(book: ReturnType<typeof read>, patch: Partial<ImportedLogState> = {}): ImportedLogState[] {
  let id = 0;
  return planOf(book).tasks.flatMap((t, i) =>
    t.logs.flatMap((l) =>
      l.workerIds.map((worker) => ({
        logId: ++id, taskId: i + 1, worker, date: l.workDate, titleKey: normalizeKey(t.title), fullKey: textKey(`${t.title}${l.content}`), key: l.key, edited: false, deleted: false, ...patch,
      }))
    )
  );
}

describe("엑셀 파일 해석", () => {
  it("머리글로 일지, 처리예정, 장기미결과제를 나누고 숨긴 시트와 끝난 목록은 뺀다", () => {
    const long = (title: string, done = "") => ["", "2025-03-02", "", "", done, "4", "1", "소프트웨어유지보수", "KSYSTEM", "", title, "느림", "> 색인", "", "홍길동", ""];
    const book = read(
      logSheet([["토너 교체\n> 검정", "2026-12-01", "박가람"]], [line(["서랍장 정리\n> 창고", "2026-12-20", ""]), ["", "", "", "\u3000"]]),
      sheet("장기미결과제", [["전산 업무 미결 LIST"], LONG_HEADER, long("원장 조회"), long("끝난 일", "완료")]),
      sheet("중단기미결", [LONG_HEADER, long("숨은 일")], { hidden: true }),
      sheet("처리한 건", [LONG_HEADER, long("지난 일")])
    );
    expect(book.logs).toHaveLength(1);
    expect(book.logs[0]).toMatchObject({ at: "업무일지!3", title: "토너 교체", content: "> 검정", workDate: "2026-12-01", workerIds: ["9001"], status: "완료", review: [] });
    expect(book.todos.map((t) => [t.at, t.source.body])).toEqual([["업무일지!5", "서랍장 정리\n> 창고"]]);
    expect(book.longs.map((t) => [t.at, t.source.topic])).toEqual([["장기미결과제!3", "원장 조회"]]);
    expect(book.closedLongs).toBe(1);
    expect(book.notices.map((n) => n.text)).toEqual(["숨긴 시트 '중단기미결'은 읽지 않습니다.", "'처리한 건' 시트는 이미 끝난 목록이라 읽지 않습니다."]);
  });

  it("이름 오타와 연도 오타는 고치고, 모르는 날짜와 작업자는 앞 행으로 제안하되 확인을 받는다", () => {
    const book = read(
      logSheet([
        ["첫 일", "2026-01-07", "박가람"],
        ["오타", "2025-01-08", "빅가람"],
        ["둘이", "2026-01-08", "김나래\n김다온"],
        ["빈칸", "", ""],
        ["모름", "2026-01-09", "전산"],
        ["헷갈림", "2026-01-09", "김가나"],
        ["앞날", "2027-03-01", "박가람"],
      ])
    );
    expect(book.logs.map((r) => [r.workDate, r.workerIds, r.review])).toEqual([
      ["2026-01-07", ["9001"], []],
      ["2026-01-08", ["9001"], []],
      ["2026-01-08", ["9002", "9003"], []],
      ["2026-01-08", ["9001"], ["작업일이 비어 있음", "작업자가 비어 있음"]],
      ["2026-01-09", ["9001"], ["작업자를 알 수 없음 (전산)"]],
      ["2026-01-09", ["9001"], ["작업자를 알 수 없음 (김가나)"]],
      ["2027-03-01", ["9001"], ["작업일이 오늘보다 뒤임"]],
    ]);
    expect(book.notices).toEqual([
      { text: "연도만 잘못 적힌 작업일을 앞뒤 행에 맞춰 고쳤습니다.", at: ["업무일지!4"] },
      { text: "이름 오타를 고쳤습니다: 빅가람 → 박가람", at: ["업무일지!4"] },
    ]);
  });

  it("비밀번호는 지우고, 남아 있을 수 있는 행은 확인을 받는다", () => {
    const book = read(logSheet([["서버 점검\n비밀번호: Abcd1234!", "2026-12-01", "박가람"], ["계정 추가\n- log_user / Qwer1234$ 비밀번호 추가", "2026-12-01", "박가람"], ["그룹웨어 비밀번호 초기화", "2026-12-01", "박가람"]]));
    expect(book.logs.map((r) => r.review)).toEqual([[], ["비밀번호가 남아 있을 수 있음"], []]);
    expect(book.logs[0].content).toBe("비밀번호: (지움)");
    expect(maskSecrets("api_key=abcdefgh1234 끝")).toBe("api_key=(지움) 끝");
    expect(mayHoldSecret("비밀번호 변경: 192.168.10.20 서버")).toBe(false);
    expect(mayHoldSecret("압축 없이 암호화만 32bit")).toBe(false);
  });

  it("기준표에 없는 구분은 비슷한 것을 제안하고, 고르지 않으면 내용에 남긴다", () => {
    const book = read(logSheet([["a", "2026-12-01", "박가람", { group: "IT지원", category: "PC관리" }], ["b", "2026-12-01", "박가람", { group: "전산기획", category: "새 이름" }], ["c", "2026-12-01", "박가람", { group: "it지원", category: "프린터" }]]));
    expect(book.unmatched.map((u) => [u.name, u.suggested])).toEqual([["PC관리", "WL001"], ["새 이름", null]]);
    const rows = applyCategoryMapping(book.logs, book.unmatched, new Map(book.unmatched.map((u) => [u.key, u.suggested])));
    expect(rows.map((r) => [r.categoryCode, r.content])).toEqual([["WL001", ""], [null, "> 엑셀 분류: 전산기획 · 새 이름"], ["WL002", ""]]);
  });

  it("똑같은 행은 한 번만 넣고, 표 밖의 글과 메모는 알린다", () => {
    const s = logSheet([["같음", "2026-12-01", "박가람"], ["같음", "2026-12-01", "박가람", { outside: "매월 첫 주에 확인" }]]);
    const book = read({ ...s, noteCells: ["D1", "D4"] });
    expect(book.logs).toHaveLength(1);
    expect(book.notices.map((n) => n.at)).toEqual([["업무일지!4"], ["업무일지!4"], ["업무일지!4"]]);
  });
});

describe("올릴 것 고르기", () => {
  it("제목과 요청자가 같고 한 달 안에 이어진 일지를 한 업무로 묶는다", () => {
    const plan = planOf(
      read(
        logSheet([
          ["원가계산\n> 1", "2026-03-02", "박가람"],
          ["원가계산\n> 2", "2026-03-30", "김나래", { group: "SoftWare개발", category: "KSYSTEM" }],
          ["원가계산\n> 3", "2026-05-15", "박가람"],
          ["원가계산\n> 4", "2026-05-15", "박가람", { requester: "홍길동" }],
          ["함께", "2026-05-16", "박가람\n김나래"],
        ])
      )
    );
    expect(plan.tasks.map((t) => [t.title, t.categoryCode, t.logs.map((l) => l.content), t.ownerUserId])).toEqual([
      ["원가계산", "WL003", ["> 1", "> 2"], "9002"],
      ["원가계산", null, ["> 3"], "9001"],
      ["원가계산", null, ["> 4"], "9001"],
      ["함께", null, [""], "9001"],
    ]);
    expect(plan.created).toBe(6);
  });

  it("다시 올리면 새로 적은 행만, 고친 행은 바꿔 넣고 같은 업무에 이어 붙인다", () => {
    const lines: Line[] = [["점검\n> 1", "2026-12-01", "박가람"], ["토너\n> 1", "2026-12-02", "박가람"], ["이동", "2026-12-03", "김나래"]];
    const saved = saveAll(read(logSheet(lines)));
    expect(planOf(read(logSheet(lines)), { ...none, logs: saved })).toMatchObject({ tasks: [], created: 0, replaced: 0, known: 3 });

    const next = read(logSheet([["점검\n> 1\n> 더함", "2026-12-01", "박가람"], lines[1], ["이동", "2026-12-04", "김나래"], ["점검\n> 2", "2026-12-05", "박가람"]]));
    const plan = planOf(next, { ...none, logs: saved });
    expect(plan).toMatchObject({ created: 1, replaced: 2, known: 1, keptEdited: 0 });
    expect(plan.tasks.find((t) => t.title === "점검")).toMatchObject({ taskId: saved[0].taskId, replaces: [{ logIds: [saved[0].logId], content: "> 1\n> 더함" }], logs: [{ content: "> 2" }] });
    expect(plan.tasks.find((t) => t.title === "이동")?.replaces).toMatchObject([{ logIds: [saved[2].logId], workDate: "2026-12-04" }]);

    const edited = planOf(next, { ...none, logs: saved.map((l) => ({ ...l, edited: true })) });
    expect(edited).toMatchObject({ created: 1, replaced: 0, keptEdited: 2 });
    // 웹에서 지운 일지는 다시 살리지 않습니다.
    expect(planOf(read(logSheet(lines)), { ...none, logs: saved.map((l) => ({ ...l, deleted: true })) }).created).toBe(0);
  });

  it("웹에서 먼저 쓴 같은 일지와 나중에 주제를 채운 행은 겹치지 않는다", () => {
    const typed: ImportedLogState = { logId: 7, taskId: 70, worker: "9001", date: "2026-12-01", titleKey: "점검", fullKey: textKey("점검> 1"), key: null, edited: true, deleted: false };
    const plan = planOf(read(logSheet([["점검\n> 1", "2026-12-01", "박가람"], ["점검\n> 2", "2026-12-02", "박가람"]])), { ...none, logs: [typed] });
    expect(plan.tasks).toMatchObject([{ taskId: 70, logs: [{ content: "> 2" }] }]);
    const saved = saveAll(read(logSheet([["토너\n> 1", "2026-12-01", "박가람"]])));
    expect(planOf(read(logSheet([["토너\n> 1", "2026-12-01", "박가람", { topic: "소모품" }]])), { ...none, logs: saved })).toMatchObject({ created: 0, known: 1 });
  });

  it("제목이 같은 처리예정이 있으면 가장 최근 묶음만 거기에 붙인다", () => {
    const todo: ImportedTaskState = { taskId: 5, title: "원가 계산", plan: "", key: null, isLong: false, isTodo: true, isOpen: true, edited: false };
    const plan = planOf(read(logSheet([["원가계산\n> 1", "2026-03-02", "박가람"], ["원가계산\n> 2", "2026-12-02", "박가람"]])), { logs: [], tasks: [todo] });
    expect(plan.tasks.map((t) => t.taskId)).toEqual([null, 5]);
  });

  it("처리예정은 이미 있으면 건너뛰고, 엑셀에서 고쳤으면 바꾼다", () => {
    const book = read(logSheet([["a", "2026-12-01", "박가람"]], [line(["서랍장 정리\n> 창고", "2026-12-20", ""])]));
    const task: ImportedTaskState = { taskId: 9, title: "서랍장 정리", plan: "> 창고", key: null, isLong: false, isTodo: true, isOpen: true, edited: false };
    const plan = (t: ImportedTaskState[]) => planTodos(book.todos, new Map(), t, ctx);
    expect(plan([])).toMatchObject({ created: 1, todos: [{ taskId: null, at: "업무일지!5", row: { title: "서랍장 정리", plan: "> 창고" } }] });
    expect(plan([task])).toMatchObject({ created: 0, known: 1 });
    expect(plan([{ ...task, plan: "> 옛 내용", key: "0".repeat(14) }])).toMatchObject({ replaced: 1, todos: [{ taskId: 9 }] });
    expect(plan([{ ...task, plan: "> 옛 내용", key: "0".repeat(14), edited: true }])).toMatchObject({ keptEdited: 1, todos: [] });
    expect(plan([{ ...task, isOpen: false, key: book.todos[0].key }])).toMatchObject({ known: 1, todos: [] });
  });

  it("업무를 나누지 않고 묶어 보낸다", () => {
    const lines = Array.from({ length: 230 }, (_, i): Line => [`일 ${i % 115}\n> ${i}`, "2026-12-01", "박가람"]);
    const chunks = chunkImportTasks(planOf(read(logSheet(lines))).tasks);
    expect(chunks.map((c) => c.reduce((n, t) => n + t.logs.length, 0))).toEqual([100, 100, 30]);
    expect(chunks.flat().every((t) => t.logs.length === 2)).toBe(true);
  });

  it("행 열쇠와 묶음 번호의 모양이 정해져 있다", () => {
    expect(textKey("업무 일지", "A")).toBe(textKey("업무일지", "a"));
    expect(textKey("가", "나")).not.toBe(textKey("나", "가"));
    expect(textKey("")).toMatch(IMPORT_KEY_PATTERN);
    for (let i = 0; i < 50; i++) expect(newImportBatch()).toMatch(IMPORT_BATCH_PATTERN);
  });
});
