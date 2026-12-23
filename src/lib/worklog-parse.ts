/**
 * IT_0006 업무일지: 입력 해석용 순수 함수 (서버·브라우저 공용, DB와 React에 의존하지 않음)
 */

export const WORK_STATUSES = ["진행", "대기", "보류", "완료"] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];

export const WORK_TITLE_MAX = 300;
export const WORK_CONTENT_MAX = 20_000;
export const WORK_MINUTES_MAX = 24 * 60;
export const WORK_BULK_MAX = 200;

export type WorkCategoryDto = {
  code: string;
  group: string;
  name: string;
  remark: string;
  /** false면 과거 일지에는 이름이 보이지만 새로 고를 수는 없습니다. */
  isActive?: boolean;
};

/** 새로 고를 수 있는 구분만 남깁니다. */
export function selectableCategories(categories: readonly WorkCategoryDto[]): WorkCategoryDto[] {
  return categories.filter((c) => c.isActive !== false);
}
export type WorkPersonDto = { userId: string; name: string; deptName: string };
export type WorkRequesterDto = { userId: string | null; name: string; deptName: string };

/** 공백과 대소문자 차이를 무시하고 비교하기 위한 값 */
export function normalizeKey(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/[\s\u3000]+/g, "")
    .toLowerCase();
}

export function isWorkStatus(value: unknown): value is WorkStatus {
  return typeof value === "string" && (WORK_STATUSES as readonly string[]).includes(value);
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function shiftIsoDate(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function formatKoreanDate(iso: string): string {
  if (!isIsoDate(iso)) return iso;
  const [y, m, d] = iso.split("-").map(Number);
  return `${m}월 ${d}일 (${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}

export function describeRelativeDate(iso: string | null | undefined, today: string): string {
  if (!iso || !isIsoDate(iso)) return "";
  if (iso === today) return "오늘";
  if (iso === shiftIsoDate(today, -1)) return "어제";
  if (iso === shiftIsoDate(today, 1)) return "내일";
  const [y, m, d] = iso.split("-").map(Number);
  return today.startsWith(`${y}-`) ? `${m}월 ${d}일` : `${y}년 ${m}월 ${d}일`;
}

// ============================================================================
// 작업시간
// ============================================================================

export function formatMinutes(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return "";
  if (minutes < 60) return `${minutes}분`;
  if (minutes % 30 === 0) return `${minutes / 60}시간`;
  return `${Math.floor(minutes / 60)}시간 ${minutes % 60}분`;
}

function toValidMinutes(value: number): number | null {
  const rounded = Math.round(value);
  return Number.isFinite(rounded) && rounded > 0 && rounded <= WORK_MINUTES_MAX ? rounded : null;
}

/** 시간 칸에 직접 적은 값 해석: "1.5", "1.5h", "1h30m", "30분", "1시간 30분", "1:30". 단위가 없으면 시간입니다. */
export function parseDurationInput(raw: string | null | undefined): number | null {
  const s = normalizeKey(raw);
  if (!s) return null;
  let m = s.match(/^(\d+(?:\.\d+)?)(?:h|시간)?$/);
  if (m) return toValidMinutes(Number(m[1]) * 60);
  m = s.match(/^(\d+)(?:m|min|분)$/);
  if (m) return toValidMinutes(Number(m[1]));
  m = s.match(/^(\d+)(?:h|시간|:)(\d{1,2})(?:m|min|분)?$/);
  if (m && Number(m[2]) < 60) return toValidMinutes(Number(m[1]) * 60 + Number(m[2]));
  return null;
}

/**
 * 글 맨 끝에 적은 작업시간("1.5h", "1h30m")을 떼어냅니다.
 * "케이블 10m", "회의 30분 지연"처럼 본문일 수 있는 표현은 건드리지 않습니다.
 */
export function extractTrailingDuration(text: string): { text: string; minutes: number | null } {
  const m = text.match(/(^|\s)(\d{1,2}(?:\.\d{1,2})?)h(?:(\d{1,2})m)?\s*$/i);
  if (!m || m.index === undefined) return { text, minutes: null };
  const minutes = toValidMinutes(Number(m[2]) * 60 + Number(m[3] ?? 0));
  if (minutes === null) return { text, minutes: null };
  return { text: text.slice(0, m.index).trimEnd(), minutes };
}

// ============================================================================
// 빠른 입력
// ============================================================================

/** 첫 줄은 업무 제목, 나머지는 내용 */
export function splitTitleAndContent(text: string): { title: string; content: string } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const first = lines.findIndex((l) => l.trim() !== "");
  if (first < 0) return { title: "", content: "" };
  return {
    title: lines[first].replace(/^[\s>\-]+/, "").trim(),
    content: lines
      .slice(first + 1)
      .join("\n")
      .replace(/^(?:[ \t]*\n)+/, "")
      .trimEnd(),
  };
}

export type ActiveToken = { kind: "@" | "#"; query: string; start: number; end: number };

/** 커서 앞에서 쓰고 있는 @이름 또는 #구분. 메일 주소의 @는 앞에 공백이 없으므로 제외됩니다. */
export function getActiveToken(text: string, caret: number): ActiveToken | null {
  const before = text.slice(0, caret);
  const m = before.match(/(?:^|\s)([@#])([^\s@#]*)$/);
  if (!m) return null;
  const query = m[2];
  return { kind: m[1] as "@" | "#", query, start: caret - query.length - 1, end: caret };
}

/** 토큰을 지우고 남은 글과 커서 위치를 돌려줍니다. 앞뒤 공백이 겹치면 하나만 남깁니다. */
export function removeToken(text: string, token: { start: number; end: number }): { text: string; caret: number } {
  let start = token.start;
  const nextChar = text[token.end];
  if (text[start - 1] === " " && (nextChar === undefined || nextChar === " " || nextChar === "\n")) start -= 1;
  return { text: text.slice(0, start) + text.slice(token.end), caret: start };
}

export function searchPeople(people: readonly WorkPersonDto[], query: string, limit = 8): WorkPersonDto[] {
  const q = normalizeKey(query);
  if (!q) return people.slice(0, limit);
  const scored: Array<{ p: WorkPersonDto; score: number }> = [];
  for (const p of people) {
    const name = normalizeKey(p.name);
    const score = name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : normalizeKey(p.deptName).includes(q) ? 3 : -1;
    if (score >= 0) scored.push({ p, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.p.name.localeCompare(b.p.name, "ko"))
    .slice(0, limit)
    .map((s) => s.p);
}

export function searchCategories(all: readonly WorkCategoryDto[], query: string, limit = 8): WorkCategoryDto[] {
  const categories = selectableCategories(all);
  const q = normalizeKey(query);
  if (!q) return categories.slice(0, limit);
  const scored: Array<{ c: WorkCategoryDto; score: number }> = [];
  for (const c of categories) {
    const name = normalizeKey(c.name);
    const score = name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : normalizeKey(c.group + c.remark).includes(q) ? 3 : -1;
    if (score >= 0) scored.push({ c, score });
  }
  return scored
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((s) => s.c);
}

function findUniquePerson(people: readonly WorkPersonDto[], name: string): WorkPersonDto | null {
  const key = normalizeKey(name);
  if (!key) return null;
  const hits = people.filter((p) => normalizeKey(p.name) === key);
  return hits.length === 1 ? hits[0] : null;
}

export type QuickInputResult = {
  title: string;
  content: string;
  minutes: number | null;
  requesters: WorkRequesterDto[];
  categoryCode: string | null;
};

/**
 * 빠른 입력 글을 해석합니다.
 * - hasTask: 이어쓰기 중이면 첫 줄도 내용으로 봅니다.
 * - readDuration: 시간을 버튼으로 직접 골랐다면 false를 넘겨 본문의 "1.5h"를 그대로 둡니다.
 * - @이름, #구분은 정확히 한 건과 일치할 때만 빼내고, 아니면 글에 남깁니다.
 */
export function parseQuickInput(input: {
  text: string;
  hasTask: boolean;
  readDuration?: boolean;
  people: readonly WorkPersonDto[];
  categories: readonly WorkCategoryDto[];
}): QuickInputResult {
  let text = input.text.replace(/\r\n?/g, "\n");

  const requesters: WorkRequesterDto[] = [];
  text = text.replace(/(^|\s)@([^\s@#]+)/g, (whole, lead: string, name: string) => {
    const person = findUniquePerson(input.people, name);
    if (!person) return whole;
    if (!requesters.some((r) => r.userId === person.userId)) {
      requesters.push({ userId: person.userId, name: person.name, deptName: person.deptName });
    }
    return lead === "\n" ? "\n" : "";
  });

  let categoryCode: string | null = null;
  text = text.replace(/(^|\s)#([^\s@#]+)/g, (whole, lead: string, name: string) => {
    const key = normalizeKey(name);
    const hits = selectableCategories(input.categories).filter((c) => normalizeKey(c.name) === key);
    if (categoryCode || hits.length !== 1) return whole;
    categoryCode = hits[0].code;
    return lead === "\n" ? "\n" : "";
  });

  let minutes: number | null = null;
  if (input.readDuration !== false) {
    const d = extractTrailingDuration(text);
    text = d.text;
    minutes = d.minutes;
  }

  if (input.hasTask) {
    return { title: "", content: text.replace(/^(?:[ \t]*\n)+/, "").trimEnd(), minutes, requesters, categoryCode };
  }
  return { ...splitTitleAndContent(text), minutes, requesters, categoryCode };
}

export type GridEntryResult =
  | { ok: true; title: string; content: string; minutes: number | null }
  | { ok: false; error: string };

/**
 * 그리드 새 행의 제목·내용·시간 칸을 저장할 값으로 정리합니다.
 * - 제목 없이 내용만 적으면 내용의 첫 줄이 제목이 됩니다.
 * - 엑셀 습관대로 내용 첫 줄에 제목을 한 번 더 적었으면 그 줄을 뺍니다.
 * - 시간 칸이 비어 있으면 내용 끝의 "1.5h"를 시간으로 읽습니다.
 */
export function normalizeGridEntry(input: { title: string; content: string; minutesText: string }): GridEntryResult {
  let content = input.content.replace(/\r\n?/g, "\n").trimEnd();
  let minutes = parseDurationInput(input.minutesText);
  if (input.minutesText.trim() && minutes === null) {
    return { ok: false, error: "시간은 1.5 또는 30분처럼 적어 주세요." };
  }
  if (minutes === null) {
    const d = extractTrailingDuration(content);
    content = d.text;
    minutes = d.minutes;
  }
  let title = input.title.replace(/\s*\n\s*/g, " ").trim();
  const split = splitTitleAndContent(content);
  if (!title) {
    title = split.title;
    content = split.content;
  } else if (split.title && normalizeKey(split.title) === normalizeKey(title)) {
    content = split.content;
  }
  if (!title) return { ok: false, error: "업무 제목이나 작업내용을 적어 주세요." };
  if (title.length > WORK_TITLE_MAX) return { ok: false, error: `업무 제목은 ${WORK_TITLE_MAX}자까지 쓸 수 있습니다.` };
  return { ok: true, title, content, minutes };
}

/** 요청자 칸에 적은 이름들을 풀이합니다. 이미 고른 사람이 먼저이고, 목록에 없으면 외부 요청자로 봅니다. */
export function resolveRequesterText(
  text: string,
  known: readonly WorkRequesterDto[],
  people: readonly WorkPersonDto[]
): WorkRequesterDto[] {
  const out: WorkRequesterDto[] = [];
  for (const name of splitNames(text)) {
    const key = normalizeKey(name);
    const hit = known.find((k) => normalizeKey(k.name) === key && !out.includes(k));
    if (hit) {
      out.push(hit);
      continue;
    }
    if (out.some((o) => normalizeKey(o.name) === key)) continue;
    const p = findUniquePerson(people, name);
    out.push(p ? { userId: p.userId, name: p.name, deptName: p.deptName } : { userId: null, name: name.slice(0, 100), deptName: "외부" });
  }
  // 이름 없이 부서만 있던 요청(엑셀에서 온 자료)은 이름을 적기 전까지 유지합니다.
  if (out.length === 0) return known.filter((k) => !k.name && k.deptName);
  return out;
}

// ============================================================================
// 비밀번호·인증키 감지
// ============================================================================

const SECRET_PATTERNS: ReadonlyArray<{ label: string; re: RegExp }> = [
  {
    label: "비밀번호",
    re: /(?:비밀번호|비번|패스워드|암호|password|passwd|\bpwd|\bpw)\s*(?:는|은|[:=\-/])\s*(?!https?:)[!-~]{4,}/i,
  },
  { label: "인증키", re: /(?:api[ _-]?key|access[ _-]?token|secret(?:[ _-]?key)?|client[ _-]?secret)\s*[:=]\s*[!-~]{8,}/i },
  { label: "인증키", re: /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/ },
  { label: "인증키", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: "주민등록번호", re: /(?<!\d)\d{6}-[1-4]\d{6}(?!\d)/ },
];

/** 저장하면 안 되는 값으로 보이는 종류를 돌려줍니다. 값 자체는 돌려주지 않습니다. */
export function findSecretKinds(...texts: Array<string | null | undefined>): string[] {
  const kinds = new Set<string>();
  for (const t of texts) {
    if (!t) continue;
    for (const p of SECRET_PATTERNS) if (p.re.test(t)) kinds.add(p.label);
  }
  return [...kinds];
}

// ============================================================================
// 비슷한 업무, 구분 후보
// ============================================================================

function bigrams(value: string): Map<string, number> {
  const s = normalizeKey(value).replace(/[>\-_()[\]{}.,:;/\\|'"“”‘’·=*]/g, "");
  const map = new Map<string, number>();
  if (s.length === 1) map.set(s, 1);
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    map.set(g, (map.get(g) ?? 0) + 1);
  }
  return map;
}

function sizeOf(map: Map<string, number>): number {
  let n = 0;
  for (const v of map.values()) n += v;
  return n;
}

function overlap(a: Map<string, number>, b: Map<string, number>): number {
  let n = 0;
  for (const [g, c] of a) n += Math.min(c, b.get(g) ?? 0);
  return n;
}

/** 두 제목의 비슷한 정도 (0~1) */
export function titleSimilarity(a: string, b: string): number {
  const x = bigrams(a);
  const y = bigrams(b);
  const total = sizeOf(x) + sizeOf(y);
  return total === 0 ? 0 : (2 * overlap(x, y)) / total;
}

export function findSimilarTasks<T extends { title: string }>(title: string, tasks: readonly T[], limit = 3, min = 0.6): T[] {
  if (normalizeKey(title).length < 3) return [];
  return tasks
    .map((t) => ({ t, score: titleSimilarity(title, t.title) }))
    .filter((s) => s.score >= min)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.t);
}

/** 비슷한 글의 구분 3개와 본인이 최근 쓴 구분 5개를 순서대로 합칩니다. 자동으로 확정하지는 않습니다. */
export function rankCategoryCandidates(input: {
  text: string;
  history: ReadonlyArray<{ text: string; code: string }>;
  recentCodes: readonly string[];
  categories: readonly WorkCategoryDto[];
  textLimit?: number;
  recentLimit?: number;
}): string[] {
  const categories = selectableCategories(input.categories);
  const valid = new Set(categories.map((c) => c.code));
  const query = bigrams(input.text);
  const scores = new Map<string, number>();

  if (query.size > 0) {
    const nearest = input.history
      .filter((h) => valid.has(h.code))
      .map((h) => {
        const g = bigrams(h.text);
        const denom = Math.sqrt(sizeOf(query) * sizeOf(g));
        return { code: h.code, score: denom ? overlap(query, g) / denom : 0 };
      })
      .filter((h) => h.score > 0.08)
      .sort((a, b) => b.score - a.score)
      .slice(0, 15);
    for (const h of nearest) scores.set(h.code, (scores.get(h.code) ?? 0) + h.score);

    // 쌓인 기록이 적을 때를 위해 구분 이름과 설명도 단서로 씁니다.
    for (const c of categories) {
      const g = bigrams(`${c.name} ${c.remark}`);
      const denom = Math.sqrt(sizeOf(query) * sizeOf(g));
      const s = denom ? overlap(query, g) / denom : 0;
      const nameHit = normalizeKey(input.text).includes(normalizeKey(c.name)) ? 0.5 : 0;
      if (s > 0.08 || nameHit) scores.set(c.code, (scores.get(c.code) ?? 0) + s * 0.7 + nameHit);
    }
  }

  const byText = [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, input.textLimit ?? 3)
    .map(([code]) => code);
  const recent = input.recentCodes.filter((c) => valid.has(c) && !byText.includes(c)).slice(0, input.recentLimit ?? 5);
  return [...byText, ...recent];
}

// ============================================================================
// 엑셀 붙여넣기
// ============================================================================

/** 주간업무일지 엑셀의 열 순서. 마지막 두 열은 웹에서 더한 항목입니다. */
export const WORKLOG_SHEET_COLUMNS = [
  "분야",
  "구분",
  "주제",
  "작업내용",
  "부서",
  "요청자",
  "작업일",
  "실행",
  "검토",
  "메모",
  "작업시간",
  "상태",
] as const;

const DATE_COLUMN = WORKLOG_SHEET_COLUMNS.indexOf("작업일");

/** 엑셀에서 온 날짜 표기를 YYYY-MM-DD로 바꿉니다. 연도가 없으면 기준일의 연도를 씁니다. */
export function parseWorkDate(raw: string | null | undefined, baseDate: string): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const build = (y: string | number, m: string, d: string) => {
    const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    return isIsoDate(iso) ? iso : null;
  };
  let m = s.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[.일]?(?:\s+(?:오전|오후|AM|PM)?\s*\d{1,2}:\d{2}(?::\d{2})?)?$/i);
  if (m) return build(m[1], m[2], m[3]);
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return build(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?$/);
  if (m) return build(baseDate.slice(0, 4), m[1], m[2]);
  return null;
}

/** D열(작업내용)부터 복사한 경우처럼 앞 열이 빠졌으면 날짜 열의 위치로 맞춥니다. */
export function alignPastedRows(rows: readonly string[][], baseDate: string): string[][] {
  const votes = new Map<number, number>();
  for (const row of rows) {
    row.forEach((cell, i) => {
      if (/\d{4}/.test(cell) && parseWorkDate(cell, baseDate)) votes.set(i, (votes.get(i) ?? 0) + 1);
    });
  }
  // 작업내용이 날짜처럼 보이는 행도 있으므로, 표가 같으면 원래 작업일 자리를 믿습니다.
  let dateIdx = DATE_COLUMN;
  let best = votes.get(DATE_COLUMN) ?? 0;
  for (const [i, n] of votes) if (n > best) [dateIdx, best] = [i, n];
  const shift = Math.max(0, DATE_COLUMN - dateIdx);
  return rows.map((row) => {
    const cells = [...Array<string>(shift).fill(""), ...row].slice(0, WORKLOG_SHEET_COLUMNS.length);
    while (cells.length < WORKLOG_SHEET_COLUMNS.length) cells.push("");
    return cells;
  });
}

export type BulkContext = {
  me: { userId: string; name: string };
  members: readonly WorkPersonDto[];
  people: readonly WorkPersonDto[];
  categories: readonly WorkCategoryDto[];
  defaultDate: string;
};

export type BulkResolvedRow = {
  workDate: string;
  title: string;
  content: string;
  categoryCode: string | null;
  requesters: WorkRequesterDto[];
  coWorkerIds: string[];
  reviewerUserId: string | null;
  workMinutes: number | null;
  status: WorkStatus;
};

export type BulkRowCheck = { row: BulkResolvedRow; errors: string[]; warnings: string[] };

function splitNames(value: string): string[] {
  return value
    .split(/[\n,/·]+/)
    .map((v) => v.trim())
    .filter(Boolean);
}

function resolveCategory(group: string, name: string, categories: readonly WorkCategoryDto[]): string | null {
  const n = normalizeKey(name);
  if (!n) return null;
  const sameName = selectableCategories(categories).filter((c) => normalizeKey(c.name) === n);
  const exact = sameName.find((c) => normalizeKey(c.group) === normalizeKey(group));
  if (exact) return exact.code;
  return !group.trim() && sameName.length === 1 ? sameName[0].code : null;
}

/** 붙여넣은 한 행을 저장할 값으로 바꾸고, 막아야 할 문제와 확인할 점을 나눕니다. */
export function resolveBulkRow(cells: readonly string[], ctx: BulkContext): BulkRowCheck {
  const cell = (label: (typeof WORKLOG_SHEET_COLUMNS)[number]) =>
    String(cells[WORKLOG_SHEET_COLUMNS.indexOf(label)] ?? "").replace(/\u3000/g, " ").trim();
  const errors: string[] = [];
  const warnings: string[] = [];

  const topic = cell("주제");
  const split = splitTitleAndContent(cell("작업내용"));
  let title = topic.replace(/\s*\n\s*/g, " ") || split.title;
  let content =
    topic && split.title && normalizeKey(topic) !== normalizeKey(split.title) ? cell("작업내용") : split.content;
  if (!title) errors.push("주제나 작업내용이 없습니다");
  if (title.length > WORK_TITLE_MAX) {
    content = cell("작업내용");
    title = title.slice(0, WORK_TITLE_MAX);
    warnings.push(`제목을 ${WORK_TITLE_MAX}자로 줄였습니다`);
  }
  const memo = cell("메모");
  if (memo) content = [content, `> 메모: ${memo}`].filter(Boolean).join("\n");
  if (content.length > WORK_CONTENT_MAX) errors.push("작업내용이 너무 깁니다");

  const rawDate = cell("작업일");
  const parsedDate = parseWorkDate(rawDate, ctx.defaultDate);
  if (rawDate && !parsedDate) errors.push("작업일을 읽을 수 없습니다");
  if (!rawDate) warnings.push(`작업일이 없어 ${ctx.defaultDate}로 넣습니다`);

  const group = cell("분야");
  const categoryName = cell("구분");
  const categoryCode = resolveCategory(group, categoryName, ctx.categories);
  if (!categoryCode) {
    warnings.push(group || categoryName ? "구분이 기준표에 없어 미분류로 넣습니다" : "구분이 없어 미분류로 넣습니다");
  }

  const coWorkerIds: string[] = [];
  const workerNames = splitNames(cell("실행"));
  if (workerNames.length > 0) {
    const meKey = normalizeKey(ctx.me.name);
    const unknown: string[] = [];
    for (const n of workerNames) {
      if (normalizeKey(n) === meKey) continue;
      const member = findUniquePerson(ctx.members, n);
      if (member) coWorkerIds.push(member.userId);
      else unknown.push(n);
    }
    if (unknown.length > 0) errors.push(`실행에 적힌 이름을 소속 부서에서 찾을 수 없습니다: ${unknown.join(", ")}`);
    else if (!workerNames.some((n) => normalizeKey(n) === meKey)) errors.push("다른 사람의 일지는 저장할 수 없습니다");
  }

  const deptText = splitNames(cell("부서")).join(", ").slice(0, 100);
  const requesters: WorkRequesterDto[] = splitNames(cell("요청자")).map((n) => {
    const p = findUniquePerson(ctx.people, n);
    return p
      ? { userId: p.userId, name: p.name, deptName: p.deptName || deptText }
      : { userId: null, name: n.slice(0, 100), deptName: deptText };
  });
  // 요청자 없이 부서만 적힌 행은 부서를 남깁니다. IT 자체 업무는 비워 둡니다.
  if (requesters.length === 0 && deptText && !["it", "전산"].includes(normalizeKey(deptText))) {
    requesters.push({ userId: null, name: "", deptName: deptText });
  }

  const reviewerName = cell("검토");
  const reviewer = findUniquePerson(ctx.members, reviewerName);
  if (reviewerName && !reviewer) warnings.push("검토자를 소속 부서에서 찾지 못해 비워 둡니다");

  const rawMinutes = cell("작업시간");
  const workMinutes = parseDurationInput(rawMinutes);
  if (rawMinutes && workMinutes === null) warnings.push("작업시간을 읽을 수 없어 비워 둡니다");

  const rawStatus = cell("상태");
  if (rawStatus && !isWorkStatus(rawStatus)) warnings.push("상태를 읽을 수 없어 완료로 넣습니다");

  const secretKinds = findSecretKinds(title, content);
  if (secretKinds.length > 0) errors.push(`${secretKinds.join(", ")}로 보이는 값이 있습니다. 지워 주세요`);

  return {
    row: {
      workDate: parsedDate ?? ctx.defaultDate,
      title,
      content,
      categoryCode,
      requesters,
      coWorkerIds: [...new Set(coWorkerIds)],
      reviewerUserId: reviewer?.userId ?? null,
      workMinutes,
      status: isWorkStatus(rawStatus) ? rawStatus : "완료",
    },
    errors,
    warnings,
  };
}

// ============================================================================
// 엑셀(CSV) 내보내기
// ============================================================================

function csvCell(value: string): string {
  // 엑셀이 =, +, -, @로 시작하는 글을 수식으로 실행하지 않게 합니다.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export type WorkLogExportRow = {
  group: string;
  category: string;
  title: string;
  content: string;
  deptNames: string;
  requesterNames: string;
  workDate: string;
  workerName: string;
  reviewerName: string;
  workMinutes: number | null;
  status: string;
};

export function buildWorkLogCsv(rows: readonly WorkLogExportRow[]): string {
  const lines = [WORKLOG_SHEET_COLUMNS.map((c) => csvCell(c)).join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.group,
        r.category,
        r.title,
        r.content ? `${r.title}\n${r.content}` : r.title,
        r.deptNames,
        r.requesterNames,
        r.workDate,
        r.workerName,
        r.reviewerName,
        "",
        r.workMinutes ? String(Math.round((r.workMinutes / 60) * 100) / 100) : "",
        r.status,
      ]
        .map((c) => csvCell(c))
        .join(",")
    );
  }
  return "\uFEFF" + lines.join("\r\n");
}
