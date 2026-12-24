/**
 * 주간업무일지 엑셀 파일을 업무일지, 처리예정, 장기미결과제로 옮기기 위한 해석
 *
 * - 화면(브라우저)에서만 돌고 서버로는 확인을 마친 행만 보냅니다.
 * - 같은 파일을 다시 올려도 겹치지 않도록 행마다 열쇠(key)를 만들어 저장된 일지의 sourceRef와 견줍니다.
 */
import type { XlsxSheet } from "./xlsx-read";
import {
  daysBetween,
  findUniquePerson,
  isWorkStatus,
  maskSecrets,
  normalizeKey,
  OLD_GROUP_NAMES,
  parseDurationInput,
  parseWorkDate,
  readTodoSheet,
  resolveCategory,
  resolveRequesterCells,
  resolveTodoRow,
  sameTodo,
  selectableCategories,
  splitNames,
  splitTopicAndBody,
  WORK_CONTENT_MAX,
  WORK_TITLE_MAX,
  WORKLOG_SHEET_COLUMNS,
  type NewWorkTodo,
  type TodoSourceRow,
  type WorkCategoryDto,
  type WorkPersonDto,
  type WorkRequesterDto,
  type WorkStatus,
} from "./worklog-parse";

/** 같은 제목이라도 이 날수보다 오래 끊겼으면 다른 업무로 봅니다. */
export const IMPORT_CHAIN_DAYS = 31;
export const IMPORT_CHUNK_LOGS = 100;
const IMPORT_CHUNK_CHARS = 150_000;

// ============================================================================
// 행의 열쇠
// ============================================================================

/** 띄어쓰기와 대소문자를 무시한 글의 열쇠 (16진수 14자리) */
export function textKey(...parts: string[]): string {
  const s = parts.map(normalizeKey).join("|");
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, "0");
}

export const IMPORT_KEY_PATTERN = /^[0-9a-f]{14}$/;
export const IMPORT_BATCH_PATTERN = /^[0-9a-z]{10}$/;

/** 한 번 올린 묶음의 번호. 되돌릴 때 이 번호로 찾습니다. */
export function newImportBatch(now: number = Date.now()): string {
  const time = Math.floor(now / 1000).toString(36).padStart(7, "0").slice(-7);
  const random = Math.floor(Math.random() * 36 ** 3).toString(36).padStart(3, "0");
  return `${time}${random}`;
}

// ============================================================================
// 읽은 결과의 모양
// ============================================================================

export type ImportLogRow = {
  key: string;
  /** 엑셀 위치 (시트 이름!행 번호) */
  at: string;
  rowNo: number;
  title: string;
  content: string;
  /** 저장할 작업일. review가 있으면 제안입니다. */
  workDate: string | null;
  /** 저장할 작업자. review가 있으면 제안입니다. */
  workerIds: string[];
  /** 사람이 확인해야 하는 까닭. 비어 있으면 바로 넣을 수 있습니다. */
  review: string[];
  categoryCode: string | null;
  /** 기준표에 없는 분야·구분이면 unmatched의 열쇠 */
  unmatchedKey: string | null;
  requesters: WorkRequesterDto[];
  reviewerUserId: string | null;
  workMinutes: number | null;
  status: WorkStatus;
  /** 작업내용 칸 전체의 열쇠. 나중에 주제를 채운 행을 알아보는 데 씁니다. */
  bodyKey: string;
};

export type ImportTodoRow = { key: string; at: string; rowNo: number; source: TodoSourceRow; isLong: boolean };

/** at은 엑셀 위치(시트 이름!행 번호) 목록입니다. */
export type ImportNotice = { text: string; at: string[] };

export type UnmatchedCategory = { key: string; group: string; name: string; count: number; suggested: string | null };

export type WorkbookImport = {
  logs: ImportLogRow[];
  /** 일지를 읽은 시트와 행 수 */
  logSheets: Array<{ name: string; count: number }>;
  todos: ImportTodoRow[];
  longs: ImportTodoRow[];
  /** 엑셀에서 이미 끝난 장기미결과제 */
  closedLongs: number;
  unmatched: UnmatchedCategory[];
  notices: ImportNotice[];
};

export type ImportContext = {
  members: readonly WorkPersonDto[];
  people: readonly WorkPersonDto[];
  categories: readonly WorkCategoryDto[];
  today: string;
};

// ============================================================================
// 이름, 구분, 비밀번호
// ============================================================================

/** 한글 이름이 자모 하나만 다른지 봅니다. (빅가람 → 박가람) */
function isTypoOf(a: string, b: string): boolean {
  if (a.length !== b.length || a.length < 2) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const x = a.charCodeAt(i) - 0xac00;
    const y = b.charCodeAt(i) - 0xac00;
    if (x < 0 || y < 0 || x > 11171 || y > 11171) return false;
    diff += Number(Math.floor(x / 588) !== Math.floor(y / 588));
    diff += Number(Math.floor((x % 588) / 28) !== Math.floor((y % 588) / 28));
    diff += Number(x % 28 !== y % 28);
  }
  return diff === 1;
}

function findMember(members: readonly WorkPersonDto[], raw: string): { person: WorkPersonDto; fixed: boolean } | null {
  const exact = findUniquePerson(members, raw);
  if (exact) return { person: exact, fixed: false };
  const near = members.filter((m) => isTypoOf(normalizeKey(raw), normalizeKey(m.name)));
  return near.length === 1 ? { person: near[0], fixed: true } : null;
}

/** 기준표에 없는 이름에서 가장 가까운 구분을 하나만 고릅니다. 확실하지 않으면 고르지 않습니다. */
function suggestCategory(group: string, name: string, categories: readonly WorkCategoryDto[]): string | null {
  const g = normalizeKey(OLD_GROUP_NAMES[normalizeKey(group)] ?? group).replace("시스템운용", "system운용");
  const n = normalizeKey(name);
  const all = selectableCategories(categories);
  const inGroup = all.filter((c) => normalizeKey(c.group) === g);
  const only = (list: WorkCategoryDto[]) => (list.length === 1 ? list[0].code : null);
  if (!n) return only(inGroup);
  return (
    only(inGroup.filter((c) => normalizeKey(c.name) === n)) ??
    only(inGroup.filter((c) => normalizeKey(c.name).includes(n) || n.includes(normalizeKey(c.name)))) ??
    only(all.filter((c) => normalizeKey(c.name) === n)) ??
    only(inGroup)
  );
}

const PASSWORD_THEN_TOKEN = /(?:비밀번호|비번|패스워드|암호)\s+[A-Za-z0-9!-/:-@]*[A-Za-z][!-~]{5,}/;
const SECRET_WORD = /비밀번호|비번|패스워드|암호(?!화)|password|passwd|(?<![a-z])pwd?(?![a-z])|계정\s*[:=]/i;
/** 숫자와 영문이 섞였거나 특수문자가 든 여섯 자 넘는 글자. 주소, 파일 이름, IP는 뺍니다. */
function looksLikePassword(token: string): boolean {
  const t = token.replace(/^[(["'<]+|[)\]"'>.,:;]+$/g, "");
  if (t.length < 6 || t.length > 40) return false;
  if (/^[\d.:/-]+$/.test(t) || /https?:|\.(?:kr|com|net|php|js|tsx?|env|exe|bak|zip|xlsx?|pdf)\b|[\\/()]|->|::/i.test(t)) return false;
  return (/[a-z]/i.test(t) && /\d/.test(t)) || (/[a-z0-9]/i.test(t) && /[!@#$%^&*]/.test(t));
}

/** 자동으로 지우지는 못했지만 비밀번호가 남아 있을 수 있는 글인지 봅니다. */
export function mayHoldSecret(text: string): boolean {
  return text
    .split("\n")
    .some((line) => PASSWORD_THEN_TOKEN.test(line) || (SECRET_WORD.test(line) && (line.match(/[!-~]+/g) ?? []).some(looksLikePassword)));
}

// ============================================================================
// 파일 읽기
// ============================================================================

const clean = (v: string | undefined) => String(v ?? "").replace(/\u3000/g, " ").trim();

const HEADER_ALIASES: Record<string, (typeof WORKLOG_SHEET_COLUMNS)[number]> = {
  작업자: "실행",
  발생일: "작업일",
  검토자: "검토",
  비고: "메모",
  업무제목: "주제",
};

/** 머리글 행이면 열 이름마다 몇 번째 칸인지 돌려줍니다. */
function readHeader(cells: readonly string[]): { kind: "log" | "todo"; columns: Map<string, number> } | null {
  const names = cells.map(normalizeKey);
  const isTodo = names.some((n) => n.startsWith("처리예정")) && names.includes("요청자");
  if (!isTodo && !(names.includes("작업내용") && names.includes("작업일"))) return null;
  const columns = new Map<string, number>();
  names.forEach((n, i) => {
    const label = n.startsWith("처리예정") ? "작업내용" : (HEADER_ALIASES[n] ?? WORKLOG_SHEET_COLUMNS.find((c) => normalizeKey(c) === n));
    if (label && !columns.has(label)) columns.set(label, i);
  });
  return { kind: isTodo ? "todo" : "log", columns };
}

const isLongSheet = (sheet: XlsxSheet) =>
  sheet.rows.slice(0, 5).some((r) => {
    const names = r.cells.map(normalizeKey);
    return names.includes("접수일") && names.some((n) => n.startsWith("업무명"));
  });

type RawLog = { sheet: string; rowNo: number; cells: string[] };

export function readWorkbook(sheets: readonly XlsxSheet[], ctx: ImportContext): WorkbookImport {
  const rawLogs: RawLog[] = [];
  const todos: ImportTodoRow[] = [];
  const longs: ImportTodoRow[] = [];
  const notices: ImportNotice[] = [];
  let closedLongs = 0;

  const addTodos = (sheet: XlsxSheet, rowNos: number[], table: string[][], target: ImportTodoRow[], isLong: boolean) => {
    const read = readTodoSheet(table, ctx.today);
    const masked: string[] = [];
    for (const row of read.rows) {
      const source = { ...row };
      for (const f of ["topic", "body", "solution", "memo"] as const) source[f] = maskSecrets(row[f]);
      const rowNo = rowNos[row.at];
      if (source.topic !== row.topic || source.body !== row.body || source.solution !== row.solution || source.memo !== row.memo) masked.push(`${sheet.name}!${rowNo}`);
      target.push({ key: textKey("할일", source.topic, source.body, source.solution), at: `${sheet.name}!${rowNo}`, rowNo, source, isLong });
    }
    if (masked.length > 0) notices.push({ text: `${isLong ? "장기미결과제" : "처리예정"}에서 비밀번호로 보이는 값을 지웠습니다.`, at: masked });
    if (isLong) closedLongs += read.closed;
  };

  for (const sheet of sheets) {
    if (sheet.hidden) {
      if (isLongSheet(sheet) || sheet.rows.some((r) => readHeader(r.cells))) notices.push({ text: `숨긴 시트 '${sheet.name}'은 읽지 않습니다.`, at: [] });
      continue;
    }
    if (isLongSheet(sheet)) {
      if (/처리한|완료/.test(sheet.name)) notices.push({ text: `'${sheet.name}' 시트는 이미 끝난 목록이라 읽지 않습니다.`, at: [] });
      else addTodos(sheet, sheet.rows.map((r) => r.no), sheet.rows.map((r) => r.cells), longs, true);
      continue;
    }

    let header: ReturnType<typeof readHeader> = null;
    let firstRow = 0;
    const todoTable: { nos: number[]; rows: string[][] } = { nos: [], rows: [] };
    const outside: string[] = [];
    for (const [i, row] of sheet.rows.entries()) {
      const found = readHeader(row.cells);
      if (found && (header || i < 15)) {
        header = found;
        firstRow ||= row.no;
        continue;
      }
      if (!header) continue;
      const { columns, kind } = header;
      const lastColumn = Math.max(...columns.values());
      if (row.cells.slice(lastColumn + 1).some((c) => clean(c).length >= 4)) outside.push(`${sheet.name}!${row.no}`);
      const cells = WORKLOG_SHEET_COLUMNS.map((label) => {
        const at = columns.get(label);
        return at === undefined ? "" : clean(row.cells[at]);
      });
      if (!cells[2] && !cells[3]) continue;
      if (kind === "log") rawLogs.push({ sheet: sheet.name, rowNo: row.no, cells });
      else {
        todoTable.nos.push(row.no);
        todoTable.rows.push(cells);
      }
    }
    if (!header) continue;
    if (todoTable.rows.length > 0) addTodos(sheet, todoTable.nos, todoTable.rows, todos, false);
    if (outside.length > 0) notices.push({ text: "표 바깥(오른쪽 빈 열)에 적힌 글은 넣지 않습니다.", at: outside });
    const notes = sheet.noteCells.map((ref) => Number(ref.replace(/\D/g, ""))).filter((n) => n > firstRow);
    if (notes.length > 0) notices.push({ text: "칸에 달린 메모와 댓글은 넣지 않습니다.", at: notes.map((n) => `${sheet.name}!${n}`) });
  }

  const { rows: logs, unmatched, notices: logNotices } = resolveLogs(rawLogs, ctx);
  for (const t of [...todos, ...longs]) {
    const { group, category } = t.source;
    if (!group && !category) continue;
    if (!resolveCategory(OLD_GROUP_NAMES[normalizeKey(group)] ?? group, category, ctx.categories)) countUnmatched(unmatched, group, category, ctx.categories);
  }
  const countBySheet = new Map<string, number>();
  for (const r of rawLogs) countBySheet.set(r.sheet, (countBySheet.get(r.sheet) ?? 0) + 1);
  return {
    logs,
    logSheets: [...countBySheet].map(([name, count]) => ({ name, count })),
    todos,
    longs,
    closedLongs,
    unmatched: [...unmatched.values()].sort((a, b) => b.count - a.count),
    notices: [...logNotices, ...notices],
  };
}

const unmatchedKeyOf = (group: string, name: string) => `${normalizeKey(group)}|${normalizeKey(name)}`;

function countUnmatched(map: Map<string, UnmatchedCategory>, group: string, name: string, categories: readonly WorkCategoryDto[]): string {
  const key = unmatchedKeyOf(group, name);
  const hit = map.get(key);
  if (hit) hit.count += 1;
  else map.set(key, { key, group, name, count: 1, suggested: suggestCategory(group, name, categories) });
  return key;
}

function resolveLogs(raws: readonly RawLog[], ctx: ImportContext) {
  const unmatched = new Map<string, UnmatchedCategory>();
  const typo = new Map<string, string[]>();
  const note = { year: [] as string[], masked: [] as string[], far: [] as string[], same: [] as string[], twoDates: [] as string[], cut: [] as string[] };
  const sheetSize = new Map<string, number>();
  for (const r of raws) sheetSize.set(r.sheet, (sheetSize.get(r.sheet) ?? 0) + 1);
  const seen = new Set<string>();
  const rows: ImportLogRow[] = [];
  const memberOf = (raw: string, at: string) => {
    const hit = findMember(ctx.members, raw);
    if (hit?.fixed) {
      const label = `${raw} → ${hit.person.name}`;
      typo.set(label, [...(typo.get(label) ?? []), at]);
    }
    return hit?.person ?? null;
  };

  let lastDate: string | null = null;
  let lastWorker: string | null = null;
  let lastSheet = "";
  for (const { sheet, rowNo, cells } of raws) {
    const at = `${sheet}!${rowNo}`;
    if (sheet !== lastSheet) [lastSheet, lastDate, lastWorker] = [sheet, null, null];
    const cell = (label: (typeof WORKLOG_SHEET_COLUMNS)[number]) => cells[WORKLOG_SHEET_COLUMNS.indexOf(label)];
    const topic = maskSecrets(cell("주제"));
    const body = maskSecrets(cell("작업내용"));
    const memo = maskSecrets(cell("메모"));
    const key = textKey(cell("작업일"), cell("실행"), topic, body);
    if (seen.has(key)) {
      note.same.push(at);
      continue;
    }
    seen.add(key);
    if (topic !== cell("주제") || body !== cell("작업내용") || memo !== cell("메모")) note.masked.push(at);

    const review: string[] = [];
    let { title, content } = splitTopicAndBody(topic, body);
    title = title.replace(/^[>\-\s]+(?=\S)/, "");
    if (title.length > WORK_TITLE_MAX) {
      content = body;
      title = title.slice(0, WORK_TITLE_MAX);
      note.cut.push(at);
    }
    if (memo) content = [content, `> 메모: ${memo}`].filter(Boolean).join("\n");
    content = content.slice(0, WORK_CONTENT_MAX);

    // 작업일
    const rawDate = cell("작업일");
    let workDate = parseWorkDate(rawDate, ctx.today);
    if (!workDate && rawDate.includes("\n")) {
      workDate = parseWorkDate(rawDate.split("\n")[0], ctx.today);
      if (workDate) note.twoDates.push(at);
    }
    if (workDate && lastDate && workDate.slice(0, 4) !== lastDate.slice(0, 4)) {
      const sameYear: string = `${lastDate.slice(0, 4)}${workDate.slice(4)}`;
      if (Math.abs(daysBetween(sameYear, lastDate) ?? 999) <= IMPORT_CHAIN_DAYS && Math.abs(daysBetween(workDate, lastDate) ?? 0) > 180) {
        workDate = sameYear;
        note.year.push(at);
      }
    }
    if (!workDate) {
      review.push(rawDate ? `작업일을 읽을 수 없음 (${rawDate.slice(0, 20)})` : "작업일이 비어 있음");
      workDate = lastDate;
    } else if (workDate > ctx.today) review.push("작업일이 오늘보다 뒤임");
    else if (lastDate && (sheetSize.get(sheet) ?? 0) >= 20 && Math.abs(daysBetween(workDate, lastDate) ?? 0) > 20) note.far.push(at);
    else lastDate = workDate;

    // 작업자
    const names = splitNames(cell("실행"));
    const known = names.map((n) => memberOf(n, at)?.userId).filter((id) => id !== undefined);
    let workerIds = [...new Set(known)];
    if (known.length < names.length || names.length === 0) {
      const strange = names.filter((n) => !findMember(ctx.members, n));
      review.push(names.length === 0 ? "작업자가 비어 있음" : `작업자를 알 수 없음 (${strange.join(", ").slice(0, 30)})`);
      if (workerIds.length === 0 && lastWorker) workerIds = [lastWorker];
    } else if (workerIds.length === 1) lastWorker = workerIds[0];

    if (mayHoldSecret(`${title}\n${content}`)) review.push("비밀번호가 남아 있을 수 있음");

    const group = cell("분야");
    const name = cell("구분");
    const categoryCode = resolveCategory(group, name, ctx.categories);
    const rawStatus = cell("상태");
    rows.push({
      key,
      at,
      rowNo,
      title,
      content,
      workDate,
      workerIds,
      review,
      categoryCode,
      unmatchedKey: !categoryCode && (group || name) ? countUnmatched(unmatched, group, name, ctx.categories) : null,
      requesters: resolveRequesterCells(cell("요청자"), cell("부서"), ctx.people),
      reviewerUserId: memberOf(splitNames(cell("검토"))[0] ?? "", at)?.userId ?? null,
      workMinutes: parseDurationInput(cell("작업시간")),
      status: isWorkStatus(rawStatus) ? rawStatus : "완료",
      bodyKey: textKey(body),
    });
  }

  const notices: ImportNotice[] = [];
  const add = (text: string, list: string[]) => list.length > 0 && notices.push({ text, at: [...new Set(list)] });
  add("비밀번호나 인증키로 보이는 값을 지웠습니다.", note.masked);
  add("연도만 잘못 적힌 작업일을 앞뒤 행에 맞춰 고쳤습니다.", note.year);
  for (const [label, list] of typo) add(`이름 오타를 고쳤습니다: ${label}`, list);
  add("작업일이 두 개 적혀 있어 앞의 날짜로 넣습니다.", note.twoDates);
  add("작업일이 앞뒤 행과 20일 넘게 떨어져 있습니다. 적힌 날짜 그대로 넣습니다.", note.far);
  add("똑같이 두 번 적힌 행은 한 번만 넣습니다.", note.same);
  add(`제목이 길어 ${WORK_TITLE_MAX}자까지만 제목으로 쓰고, 전체 글은 내용에 넣습니다.`, note.cut);
  return { rows, unmatched, notices };
}

// ============================================================================
// 저장된 자료와 견주어 넣을 것 고르기
// ============================================================================

export type ImportedLogState = {
  logId: number;
  taskId: number;
  worker: string;
  date: string;
  titleKey: string;
  /** 제목과 내용을 이은 글의 열쇠 */
  fullKey: string;
  /** 엑셀에서 올린 일지면 그 행의 열쇠 */
  key: string | null;
  /** 올린 뒤 웹에서 고친 일지 */
  edited: boolean;
  deleted: boolean;
};

export type ImportedTaskState = {
  taskId: number;
  title: string;
  plan: string;
  key: string | null;
  isLong: boolean;
  /** 처리예정이나 장기미결과제 목록에 있는 업무 */
  isTodo: boolean;
  isOpen: boolean;
  edited: boolean;
};

export type WorkImportLog = {
  key: string;
  at: string;
  workDate: string;
  workerIds: string[];
  content: string;
  reviewerUserId: string | null;
  workMinutes: number | null;
};

export type WorkImportReplace = { logIds: number[]; key: string; at: string; workDate: string; content: string };

export type WorkImportTask = {
  /** 이미 있는 업무에 이어 붙이면 그 번호 */
  taskId: number | null;
  title: string;
  categoryCode: string | null;
  requesters: WorkRequesterDto[];
  ownerUserId: string;
  status: WorkStatus;
  logs: WorkImportLog[];
  replaces: WorkImportReplace[];
};

export type LogPlan = {
  tasks: WorkImportTask[];
  /** 새로 넣을 일지 수. 함께 한 일은 사람마다 한 건으로 셉니다. */
  created: number;
  replaced: number;
  /** 이미 올라와 있는 엑셀 행 */
  known: number;
  /** 엑셀에서도 고쳤지만 웹에서 먼저 고쳐 그대로 두는 행 */
  keptEdited: number;
};

/**
 * 넣을 일지를 업무로 묶습니다.
 * - 제목과 요청자가 같고 한 달 안에 이어진 일지는 한 업무입니다.
 * - 전에 올린 행은 건너뛰고, 엑셀에서 내용이나 날짜를 고친 행은 바꿔 넣습니다. 웹에서 고친 일지는 건드리지 않습니다.
 */
export function planLogs(
  rows: readonly ImportLogRow[],
  allKeys: ReadonlySet<string>,
  saved: { logs: readonly ImportedLogState[]; tasks: readonly ImportedTaskState[] }
): LogPlan {
  const sameId = (id: string) => id.trim().toLowerCase();
  const byKey = new Map<string, ImportedLogState>();
  const byText = new Map<string, ImportedLogState>();
  const byTitle = new Map<string, ImportedLogState[]>();
  const byMovedText = new Map<string, ImportedLogState[]>();
  const push = (map: Map<string, ImportedLogState[]>, k: string, l: ImportedLogState) => map.set(k, [...(map.get(k) ?? []), l]);
  for (const l of saved.logs) {
    if (l.key && !(byKey.has(l.key) && l.deleted)) byKey.set(l.key, l);
    if (l.deleted) continue;
    const worker = sameId(l.worker);
    byText.set(`${worker}|${l.date}|${l.fullKey}`, l);
    if (l.key && !allKeys.has(l.key)) {
      push(byTitle, `${worker}|${l.date}|${l.titleKey}`, l);
      push(byMovedText, `${worker}|${l.fullKey}`, l);
    }
  }
  const claimed = new Set<number>();
  const claim = (list: ImportedLogState[] | undefined) => {
    const hit = list?.find((l) => !claimed.has(l.logId));
    if (hit) claimed.add(hit.logId);
    return hit;
  };

  type Chain = { titleKey: string; last: string; taskId: number | null; rows: ImportLogRow[]; logs: WorkImportLog[]; replaces: WorkImportReplace[] };
  const chains: Chain[] = [];
  const current = new Map<string, Chain>();
  const lastOfTitle = new Map<string, Chain>();
  const plan: LogPlan = { tasks: [], created: 0, replaced: 0, known: 0, keptEdited: 0 };

  const ready = rows.filter((r): r is ImportLogRow & { workDate: string } => r.workDate !== null && r.workerIds.length > 0);
  const ordered = [...ready].sort((a, b) => a.workDate.localeCompare(b.workDate) || a.rowNo - b.rowNo);
  for (const r of ordered) {
    const titleKey = normalizeKey(r.title);
    const chainKey = `${titleKey}|${r.requesters.map((q) => normalizeKey(`${q.userId ?? ""}${q.name}${q.deptName}`)).sort().join(",")}`;
    let chain = current.get(chainKey);
    if (!chain || (daysBetween(chain.last, r.workDate) ?? 0) > IMPORT_CHAIN_DAYS) {
      chain = { titleKey, last: r.workDate, taskId: null, rows: [], logs: [], replaces: [] };
      chains.push(chain);
      current.set(chainKey, chain);
    }
    chain.last = r.workDate;
    chain.rows.push(r);
    lastOfTitle.set(titleKey, chain);

    const before = byKey.get(r.key);
    if (before) {
      if (!before.deleted) chain.taskId = before.taskId;
      plan.known += 1;
      continue;
    }
    const fullKey = textKey(`${r.title}${r.content}`);
    const missing: string[] = [];
    const changed: number[] = [];
    let kept = false;
    for (const id of r.workerIds) {
      const worker = sameId(id);
      const same = byText.get(`${worker}|${r.workDate}|${fullKey}`) ?? byText.get(`${worker}|${r.workDate}|${r.bodyKey}`);
      if (same) {
        claimed.add(same.logId);
        chain.taskId = same.taskId;
        continue;
      }
      const moved = claim(byTitle.get(`${worker}|${r.workDate}|${titleKey}`)) ?? claim(byMovedText.get(`${worker}|${fullKey}`));
      if (!moved) {
        missing.push(id);
        continue;
      }
      chain.taskId = moved.taskId;
      if (moved.edited) kept = true;
      else changed.push(moved.logId);
    }
    if (changed.length > 0) {
      chain.replaces.push({ logIds: changed, key: r.key, at: r.at, workDate: r.workDate, content: r.content });
      plan.replaced += 1;
    }
    if (missing.length > 0) {
      chain.logs.push({
        key: r.key,
        at: r.at,
        workDate: r.workDate,
        workerIds: missing,
        content: r.content,
        reviewerUserId: r.reviewerUserId,
        workMinutes: r.workMinutes,
      });
      plan.created += missing.length;
    }
    if (missing.length === 0 && changed.length === 0) plan[kept ? "keptEdited" : "known"] += 1;
  }

  const openByTitle = new Map<string, ImportedTaskState>();
  for (const t of saved.tasks) {
    const k = normalizeKey(t.title);
    if (t.isOpen && !(openByTitle.get(k)?.isTodo && !t.isTodo)) openByTitle.set(k, t);
  }
  for (const c of chains) {
    if (c.logs.length === 0 && c.replaces.length === 0) continue;
    const last = c.rows[c.rows.length - 1];
    // 처리예정이나 진행 중인 업무와 제목이 같으면 가장 최근 묶음을 거기에 이어 붙입니다.
    if (c.taskId === null && lastOfTitle.get(c.titleKey) === c) c.taskId = openByTitle.get(c.titleKey)?.taskId ?? null;
    plan.tasks.push({
      taskId: c.taskId,
      title: last.title,
      categoryCode: [...c.rows].reverse().find((r) => r.categoryCode)?.categoryCode ?? null,
      requesters: last.requesters,
      ownerUserId: last.workerIds[0],
      status: last.status,
      logs: c.logs,
      replaces: c.replaces,
    });
  }
  const lastDate = (t: WorkImportTask) => [...t.logs, ...t.replaces].reduce((m, l) => (l.workDate > m ? l.workDate : m), "");
  plan.tasks.sort((a, b) => lastDate(a).localeCompare(lastDate(b)));
  return plan;
}

/** 한 번에 보낼 만큼씩 나눕니다. 업무 하나는 나누지 않습니다. */
export function chunkImportTasks(tasks: readonly WorkImportTask[]): WorkImportTask[][] {
  const chunks: WorkImportTask[][] = [];
  let current: WorkImportTask[] = [];
  let logs = 0;
  let chars = 0;
  for (const t of tasks) {
    const n = t.logs.length + t.replaces.length;
    const size = [...t.logs, ...t.replaces].reduce((sum, l) => sum + l.content.length + 120, t.title.length);
    if (current.length > 0 && (logs + n > IMPORT_CHUNK_LOGS || chars + size > IMPORT_CHUNK_CHARS)) {
      chunks.push(current);
      [current, logs, chars] = [[], 0, 0];
    }
    current.push(t);
    logs += n;
    chars += size;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export type WorkImportTodo = { key: string; at: string; taskId: number | null; row: NewWorkTodo };

export type TodoPlan = { todos: WorkImportTodo[]; created: number; replaced: number; known: number; keptEdited: number; blocked: ImportNotice[] };

/** 처리예정이나 장기미결과제에서 새로 넣을 것과 엑셀에서 고친 것을 고릅니다. */
export function planTodos(
  rows: readonly ImportTodoRow[],
  mapping: ReadonlyMap<string, string | null>,
  tasks: readonly ImportedTaskState[],
  ctx: ImportContext
): TodoPlan {
  const plan: TodoPlan = { todos: [], created: 0, replaced: 0, known: 0, keptEdited: 0, blocked: [] };
  const fileKeys = new Set(rows.map((r) => r.key));
  const savedKeys = new Set(tasks.map((t) => t.key).filter((k) => k !== null));
  const categoryByCode = new Map(ctx.categories.map((c) => [c.code, c]));
  const claimed = new Set<number>();
  for (const r of rows) {
    if (savedKeys.has(r.key)) {
      plan.known += 1;
      continue;
    }
    const mapped = categoryByCode.get(mapping.get(unmatchedKeyOf(r.source.group, r.source.category)) ?? "");
    const source = mapped ? { ...r.source, group: mapped.group, category: mapped.name } : r.source;
    const { row, errors } = resolveTodoRow(source, { ...ctx, asLong: r.isLong });
    if (errors.length > 0) {
      plan.blocked.push({ text: errors.join(". "), at: [r.at] });
      continue;
    }
    const listed = tasks.filter((t) => t.isTodo && t.isOpen);
    if (listed.some((t) => sameTodo(t, row))) {
      plan.known += 1;
      continue;
    }
    const old = listed.find(
      (t) => t.key !== null && !fileKeys.has(t.key) && !claimed.has(t.taskId) && normalizeKey(t.title) === normalizeKey(row.title)
    );
    if (old) {
      claimed.add(old.taskId);
      if (old.edited) {
        plan.keptEdited += 1;
        continue;
      }
      plan.replaced += 1;
    } else plan.created += 1;
    plan.todos.push({ key: r.key, at: r.at, taskId: old?.taskId ?? null, row });
  }
  return plan;
}

/** 구분 맞추기에서 고른 값을 일지에 넣습니다. 고르지 않은 분야·구분은 없어지지 않게 내용 끝에 적어 둡니다. */
export function applyCategoryMapping(rows: readonly ImportLogRow[], unmatched: readonly UnmatchedCategory[], mapping: ReadonlyMap<string, string | null>): ImportLogRow[] {
  const names = new Map(unmatched.map((u) => [u.key, [u.group, u.name].filter(Boolean).join(" · ").replace(/\s*\n\s*/g, " ")]));
  return rows.map((r) => {
    if (!r.unmatchedKey) return r;
    const categoryCode = mapping.get(r.unmatchedKey) ?? null;
    return categoryCode ? { ...r, categoryCode } : { ...r, content: [r.content, `> 엑셀 분류: ${names.get(r.unmatchedKey)}`].filter(Boolean).join("\n") };
  });
}
