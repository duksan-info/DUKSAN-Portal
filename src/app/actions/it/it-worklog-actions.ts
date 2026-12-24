"use server";

import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/db";
import { RbacAuthError } from "@/lib/rbac-policy";
import {
  loadTeamCategories,
  loadTeamMembers,
  resolveWorkTeamContext,
} from "@/lib/worklog-context";
import {
  findSecretKinds,
  findSimilarTasks,
  GRID_PAGE_SIZE,
  isIsoDate,
  isWorkStatus,
  normalizeKey,
  priorityLabel,
  rankCategoryCandidates,
  sameTodo,
  searchTerms,
  shiftIsoDate,
  WORK_BULK_MAX,
  WORK_CONTENT_MAX,
  WORK_MINUTES_MAX,
  WORK_PRIORITIES,
  WORK_TITLE_MAX,
  type BulkResolvedRow,
  type NewWorkTodo,
  type WorkCategoryDto,
  type WorkLogExportRow,
  type WorkPersonDto,
  type WorkRequesterDto,
  type WorkStatus,
} from "@/lib/worklog-parse";
import {
  IMPORT_BATCH_PATTERN,
  IMPORT_CHUNK_LOGS,
  IMPORT_KEY_PATTERN,
  textKey,
  type ImportedLogState,
  type ImportedTaskState,
  type WorkImportTask,
  type WorkImportTodo,
} from "@/lib/worklog-import";

/**
 * 전사 범용 업무일지 서버 기능 (IT_0006 및 전사 부서 확장 호환)
 * - 모든 기능은 메뉴 권한(RBAC)과 소속 부서/팀(teamCode) 컨텍스트를 서버에서 다시 확인합니다.
 * - 일지는 본인 것만 만들고 고칠 수 있습니다. 작업자는 화면 값이 아니라 로그인 세션에서 가져옵니다.
 *   엑셀 파일 올리기만은 부서가 함께 쓰던 파일을 옮기는 일이라 부서원의 일지를 함께 넣고, 올린 사람을 createdBy에 남깁니다.
 */

type Db = ReturnType<typeof getPrisma>;
type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

export type WorkLogFailure = { success: false; error: string; code?: "SECRET" | "CONFLICT" };
export type WorkLogResult<T> = ({ success: true } & T) | WorkLogFailure;

export type WorkTaskDto = {
  taskId: number;
  title: string;
  categoryCode: string | null;
  status: string;
  difficulty: number | null;
  followUpDate: string | null;
  /** 일지가 아직 없으면 null */
  lastWorkDate: string | null;
  lastContent: string;
  /** 처리예정으로 등록할 때 적은 내용 */
  plan: string;
  /** 장기미결과제 탭에 두는 업무 */
  isLong: boolean;
  requesters: WorkRequesterDto[];
};

export type WorkLogDto = {
  logId: number;
  taskId: number;
  title: string;
  categoryCode: string | null;
  taskStatus: string;
  difficulty: number | null;
  content: string;
  workDate: string;
  workMinutes: number | null;
  workerUserId: string;
  workerName: string;
  revNo: number;
  isMine: boolean;
};

/** 그리드 한 행. 제목·구분·상태·난이도·요청자·후속일은 업무의 값이라 같은 업무의 다른 행과 함께 바뀝니다. */
export type WorkGridRowDto = {
  logId: number;
  taskId: number;
  revNo: number;
  workDate: string;
  title: string;
  content: string;
  categoryCode: string | null;
  status: string;
  difficulty: number | null;
  followUpDate: string | null;
  isLong: boolean;
  requesters: WorkRequesterDto[];
  workMinutes: number | null;
  reviewerUserId: string | null;
  workerUserId: string;
  workerName: string;
  isMine: boolean;
};

/** 바뀐 칸만 담습니다. */
export type WorkLogPatch = {
  workDate?: string;
  content?: string;
  workMinutes?: number | null;
  reviewerUserId?: string | null;
  title?: string;
  categoryCode?: string | null;
  status?: WorkStatus;
  difficulty?: number | null;
  followUpDate?: string | null;
  isLong?: boolean;
  requesters?: WorkRequesterDto[];
};

/** 처리예정과 장기미결과제 목록의 한 행 */
export type WorkTodoDto = WorkTaskDto & {
  solution: string;
  priority: number | null;
  ownerUserId: string | null;
  ownerName: string;
  receivedDate: string | null;
  closedDate: string | null;
  logCount: number;
  /** 처리예정으로 등록한 업무. false면 일지를 쓰다가 대기·보류가 되거나 후속일을 정한 업무입니다. */
  isTodo: boolean;
  canEdit: boolean;
  canDelete: boolean;
};

/** 바뀐 칸만 담습니다. */
export type WorkTodoPatch = Partial<NewWorkTodo>;

/** 업무 하나에 쌓인 일지 */
export type WorkHistoryDto = { logId: number; workDate: string; workerName: string; content: string; workMinutes: number | null };

/** 탭에 보여 줄 건수. due는 후속일(다음 확인일)이 오늘이거나 지난 건입니다. */
export type WorkTodoCounts = { todo: number; todoDue: number; long: number; longDue: number };

export type WorkBoardDto = {
  team: {
    teamCode: string;
    teamName: string;
    myPositionName: string;
  };
  me: { userId: string; name: string };
  members: WorkPersonDto[];
  categories: WorkCategoryDto[];
  tasks: WorkTaskDto[];
  logs: WorkLogDto[];
  counts: WorkTodoCounts;
};

export type SaveWorkLogInput = {
  workDate: string;
  taskId?: number | null;
  title?: string;
  content: string;
  categoryCode?: string | null;
  status: WorkStatus;
  difficulty?: number | null;
  followUpDate?: string | null;
  requesters: WorkRequesterDto[];
  workMinutes?: number | null;
  reviewerUserId?: string | null;
  coWorkerIds?: string[];
  allowSecret?: boolean;
  /** 그리드에서는 구분을 나중에 채울 수 있게 미분류 저장을 허용합니다. */
  allowUncategorized?: boolean;
};

class WorkLogInputError extends Error {
  readonly code?: WorkLogFailure["code"];
  constructor(message: string, code?: WorkLogFailure["code"]) {
    super(message);
    this.name = "WorkLogInputError";
    this.code = code;
  }
}

function toFailure(err: unknown, context: string): WorkLogFailure {
  if (err instanceof WorkLogInputError) return { success: false, error: err.message, code: err.code };
  if (err instanceof RbacAuthError) return { success: false, error: err.message };
  console.error(`[업무일지] ${context} 오류:`, err);
  return { success: false, error: `${context} 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.` };
}

function sameUser(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function cleanDifficulty(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 5) {
    throw new WorkLogInputError("업무난이도는 1(단순) ~ 5(정책·총괄) 사이로 선택해 주세요.");
  }
  return n;
}

/** 변경이력에는 비밀번호로 보이는 값을 남기지 않습니다. */
function maskForHistory(text: string): string {
  return findSecretKinds(text).length > 0 ? "(민감한 값이 있어 내용을 기록하지 않음)" : text;
}

/**
 * 처리예정 탭에서 등록한 업무는 sourceRef가 '처리예정'으로 시작합니다. (엑셀 이관분은 뒤에 원본 위치를 붙입니다)
 * 일지 없이도 목록에 보이는 업무를 이 값으로 가려냅니다.
 */
const TODO_SOURCE = "처리예정";
const IS_TODO = Prisma.sql`T.sourceRef LIKE N'처리예정%'`;

async function loadRequesters(db: Db, taskIds: number[]): Promise<Map<number, WorkRequesterDto[]>> {
  const map = new Map<number, WorkRequesterDto[]>();
  for (let i = 0; i < taskIds.length; i += 1000) {
    const chunk = taskIds.slice(i, i + 1000);
    const rows = await db.$queryRaw<
      Array<{ taskId: bigint | number; userId: string | null; personName: string | null; deptName: string | null }>
    >`
      SELECT taskId, userId, personName, deptName
      FROM dbo.DuksanPortal_WorkTaskRequester
      WHERE taskId IN (${Prisma.join(chunk)})
      ORDER BY id ASC
    `;
    for (const r of rows) {
      const id = Number(r.taskId);
      const list = map.get(id) ?? [];
      list.push({ userId: r.userId, name: r.personName ?? "", deptName: r.deptName ?? "" });
      map.set(id, list);
    }
  }
  return map;
}

// ============================================================================
// 조회
// ============================================================================

/** 오늘 입력 탭에 필요한 값: 부서 정보, 진행 중인 내 업무, 해당 날짜의 일지, 구분 목록, 부서원 */
export async function getWorkBoard(input: {
  workDate: string;
  today: string;
  scope: "me" | "team";
}): Promise<WorkLogResult<{ board: WorkBoardDto }>> {
  try {
    if (!isIsoDate(input?.workDate) || !isIsoDate(input.today)) throw new WorkLogInputError("날짜를 확인해 주세요.");
    const { db, userId, name, team } = await resolveWorkTeamContext();
    const teamScope = input.scope === "team" ? 1 : 0;

    const [members, categories, taskRows, logRows, countRows] = await Promise.all([
      loadTeamMembers(db, team),
      loadTeamCategories(db, team.categoryMajorCode),
      db.$queryRaw<
        Array<{
          taskId: bigint | number;
          title: string;
          categoryCode: string | null;
          status: string;
          difficulty: number | null;
          followUpDate: string | null;
          isLongTerm: boolean;
          lastWorkDate: string | null;
          lastContent: string | null;
          planText: string | null;
        }>
      >`
        SELECT TOP 100
          T.taskId, T.title, T.categoryCode, T.status, T.difficulty, T.isLongTerm,
          CONVERT(NVARCHAR(10), T.followUpDate, 23) AS followUpDate,
          CONVERT(NVARCHAR(10), L.workDate, 23) AS lastWorkDate,
          LEFT(L.content, 2000) AS lastContent,
          LEFT(T.actionPlan, 2000) AS planText
        FROM dbo.DuksanPortal_WorkTask T
        OUTER APPLY (
          SELECT TOP 1 W.workDate, W.content
          FROM dbo.DuksanPortal_WorkLog W
          WHERE W.taskId = T.taskId AND W.isDeleted = 0
          ORDER BY W.workDate DESC, W.logId DESC
        ) L
        WHERE T.teamCode = ${team.teamCode}
          AND T.status <> N'완료'
          AND (L.workDate IS NOT NULL OR T.sourceRef IS NOT NULL)
          AND (T.isLongTerm = 0 OR T.followUpDate <= CAST(${input.workDate} AS DATE))
          AND (
            T.ownerUserId = ${userId}
            OR EXISTS (
              SELECT 1 FROM dbo.DuksanPortal_WorkLog M
              WHERE M.taskId = T.taskId AND M.workerUserId = ${userId} AND M.isDeleted = 0
            )
          )
        ORDER BY
          CASE WHEN T.followUpDate <= CAST(${input.workDate} AS DATE) THEN 0 ELSE 1 END ASC,
          CASE WHEN T.status = N'보류' THEN 1 ELSE 0 END ASC,
          L.workDate DESC,
          T.taskId DESC
      `,
      db.$queryRaw<
        Array<{
          logId: bigint | number;
          taskId: bigint | number;
          title: string;
          categoryCode: string | null;
          taskStatus: string;
          difficulty: number | null;
          content: string;
          workDate: string;
          workMinutes: number | null;
          workerUserId: string;
          revNo: number;
        }>
      >`
        SELECT
          W.logId, W.taskId, T.title, T.categoryCode, T.status AS taskStatus, T.difficulty, W.content,
          CONVERT(NVARCHAR(10), W.workDate, 23) AS workDate,
          W.workMinutes, W.workerUserId, W.revNo
        FROM dbo.DuksanPortal_WorkLog W
        INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
        WHERE W.isDeleted = 0
          AND T.teamCode = ${team.teamCode}
          AND W.workDate = CAST(${input.workDate} AS DATE)
          AND (${teamScope} = 1 OR W.workerUserId = ${userId})
        ORDER BY W.workerUserId ASC, W.logId ASC
      `,
      db.$queryRaw<Array<{ todo: number | null; todoDue: number | null; longAll: number | null; longDue: number | null }>>`
        SELECT
          SUM(CASE WHEN T.isLongTerm = 0 THEN 1 ELSE 0 END) AS todo,
          SUM(CASE WHEN T.isLongTerm = 0 AND T.followUpDate <= CAST(${input.today} AS DATE) THEN 1 ELSE 0 END) AS todoDue,
          SUM(CASE WHEN T.isLongTerm = 1 THEN 1 ELSE 0 END) AS longAll,
          SUM(CASE WHEN T.isLongTerm = 1 AND T.followUpDate <= CAST(${input.today} AS DATE) THEN 1 ELSE 0 END) AS longDue
        FROM dbo.DuksanPortal_WorkTask T
        WHERE T.teamCode = ${team.teamCode} AND T.status <> N'완료'
          AND (
            T.isLongTerm = 1
            OR ${IS_TODO}
            OR (
              (T.status <> N'진행' OR T.followUpDate IS NOT NULL)
              AND EXISTS (SELECT 1 FROM dbo.DuksanPortal_WorkLog W WHERE W.taskId = T.taskId AND W.isDeleted = 0)
            )
          )
      `,
    ]);

    const requesters = await loadRequesters(
      db,
      taskRows.map((t) => Number(t.taskId))
    );
    const nameById = new Map(members.map((m) => [m.userId.toLowerCase(), m.name]));

    return {
      success: true,
      board: {
        team: {
          teamCode: team.teamCode,
          teamName: team.teamName,
          myPositionName: team.myPositionName,
        },
        me: { userId, name },
        members,
        categories,
        tasks: taskRows.map((t) => ({
          taskId: Number(t.taskId),
          title: t.title,
          categoryCode: t.categoryCode,
          status: t.status,
          difficulty: t.difficulty === null ? null : Number(t.difficulty),
          followUpDate: t.followUpDate,
          lastWorkDate: t.lastWorkDate,
          lastContent: t.lastContent ?? "",
          plan: t.planText ?? "",
          isLong: Boolean(t.isLongTerm),
          requesters: requesters.get(Number(t.taskId)) ?? [],
        })),
        counts: {
          todo: Number(countRows[0]?.todo ?? 0),
          todoDue: Number(countRows[0]?.todoDue ?? 0),
          long: Number(countRows[0]?.longAll ?? 0),
          longDue: Number(countRows[0]?.longDue ?? 0),
        },
        logs: logRows.map((l) => ({
          logId: Number(l.logId),
          taskId: Number(l.taskId),
          title: l.title,
          categoryCode: l.categoryCode,
          taskStatus: l.taskStatus,
          difficulty: l.difficulty === null ? null : Number(l.difficulty),
          content: l.content,
          workDate: l.workDate,
          workMinutes: l.workMinutes === null ? null : Number(l.workMinutes),
          workerUserId: l.workerUserId,
          workerName: nameById.get(l.workerUserId.trim().toLowerCase()) ?? l.workerUserId,
          revNo: Number(l.revNo),
          isMine: sameUser(l.workerUserId, userId),
        })),
      },
    };
  } catch (err) {
    return toFailure(err, "업무일지 조회");
  }
}

/**
 * 찾을 말마다 붙는 조건. 제목, 내용, 요청자, 요청 부서, 작업자, 분야, 구분, 상태, 날짜(2026-05) 가운데 하나에라도 있으면 맞습니다.
 * 글자 수가 많은 칸도 띄어쓰기와 대소문자를 무시하고 견줍니다.
 */
function searchCondition(term: string, members: readonly WorkPersonDto[], categories: readonly WorkCategoryDto[]) {
  const has = (value: string) => normalizeKey(value).includes(term);
  const any = [
    Prisma.sql`CHARINDEX(${term}, LOWER(REPLACE(T.title, N' ', N''))) > 0`,
    Prisma.sql`CHARINDEX(${term}, LOWER(REPLACE(W.content, N' ', N''))) > 0`,
    Prisma.sql`EXISTS (
      SELECT 1 FROM dbo.DuksanPortal_WorkTaskRequester R
      WHERE R.taskId = T.taskId AND CHARINDEX(${term}, LOWER(REPLACE(CONCAT(R.personName, N'|', R.deptName), N' ', N''))) > 0
    )`,
  ];
  const workers = members.filter((m) => has(m.name)).map((m) => m.userId);
  if (workers.length > 0) any.push(Prisma.sql`W.workerUserId IN (${Prisma.join(workers)})`);
  const codes = categories.filter((c) => has(c.name) || has(c.group)).map((c) => c.code);
  if (codes.length > 0) any.push(Prisma.sql`T.categoryCode IN (${Prisma.join(codes)})`);
  if (term === "미분류") any.push(Prisma.sql`T.categoryCode IS NULL`);
  if (isWorkStatus(term)) any.push(Prisma.sql`T.status = ${term}`);
  if (/^\d{4}-\d{2}/.test(term)) any.push(Prisma.sql`CHARINDEX(${term}, CONVERT(NVARCHAR(10), W.workDate, 23)) > 0`);
  return Prisma.sql`(${Prisma.join(any, " OR ")})`;
}

/**
 * 그리드용 기간 조회. 최근 날짜가 위로 오고, 많으면 GRID_PAGE_SIZE건씩 나눕니다.
 * query가 있으면 기간 안의 일지 전체에서 찾습니다. total과 totalMinutes는 나누기 전의 합계입니다.
 */
export async function getWorkLogGrid(input: {
  from: string;
  to: string;
  scope: "me" | "team";
  query?: string;
  /** 0부터 */
  page?: number;
}): Promise<WorkLogResult<{ rows: WorkGridRowDto[]; total: number; totalMinutes: number }>> {
  try {
    if (!isIsoDate(input?.from) || !isIsoDate(input?.to) || input.from > input.to) {
      throw new WorkLogInputError("조회할 기간을 확인해 주세요.");
    }
    const { db, userId, team } = await resolveWorkTeamContext();
    const teamScope = input.scope === "team" ? 1 : 0;
    const terms = searchTerms(input.query);
    const page = Number.isInteger(input.page) && Number(input.page) > 0 ? Number(input.page) : 0;
    const memberList = loadTeamMembers(db, team);
    const search =
      terms.length > 0
        ? await Promise.all([memberList, loadTeamCategories(db, team.categoryMajorCode)]).then(([members, categories]) =>
            Prisma.join(terms.map((t) => Prisma.sql`AND ${searchCondition(t, members, categories)}`), " ")
          )
        : Prisma.empty;
    const [members, logs] = await Promise.all([
      memberList,
      db.$queryRaw<
        Array<{
          total: bigint | number;
          totalMinutes: bigint | number | null;
          logId: bigint | number;
          taskId: bigint | number;
          revNo: number;
          workDate: string;
          title: string;
          content: string;
          categoryCode: string | null;
          status: string;
          difficulty: number | null;
          followUpDate: string | null;
          isLongTerm: boolean;
          workMinutes: number | null;
          reviewerUserId: string | null;
          workerUserId: string;
        }>
      >`
        SELECT
          COUNT(*) OVER () AS total, SUM(W.workMinutes) OVER () AS totalMinutes,
          W.logId, W.taskId, W.revNo,
          CONVERT(NVARCHAR(10), W.workDate, 23) AS workDate,
          T.title, W.content, T.categoryCode, T.status, T.difficulty,
          CONVERT(NVARCHAR(10), T.followUpDate, 23) AS followUpDate, T.isLongTerm,
          W.workMinutes, W.reviewerUserId, W.workerUserId
        FROM dbo.DuksanPortal_WorkLog W
        INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
        WHERE W.isDeleted = 0 AND T.teamCode = ${team.teamCode}
          AND W.workDate BETWEEN CAST(${input.from} AS DATE) AND CAST(${input.to} AS DATE)
          AND (${teamScope} = 1 OR W.workerUserId = ${userId})
          ${search}
        ORDER BY W.workDate DESC, W.logId DESC
        OFFSET ${page * GRID_PAGE_SIZE} ROWS FETCH NEXT ${GRID_PAGE_SIZE} ROWS ONLY
      `,
    ]);
    const requesters = await loadRequesters(db, [...new Set(logs.map((l) => Number(l.taskId)))]);
    const nameById = new Map(members.map((m) => [m.userId.toLowerCase(), m.name]));
    return {
      success: true,
      total: Number(logs[0]?.total ?? 0),
      totalMinutes: Number(logs[0]?.totalMinutes ?? 0),
      rows: logs.map((l) => ({
        logId: Number(l.logId),
        taskId: Number(l.taskId),
        revNo: Number(l.revNo),
        workDate: l.workDate,
        title: l.title,
        content: l.content,
        categoryCode: l.categoryCode,
        status: l.status,
        difficulty: l.difficulty === null ? null : Number(l.difficulty),
        followUpDate: l.followUpDate,
        isLong: Boolean(l.isLongTerm),
        requesters: requesters.get(Number(l.taskId)) ?? [],
        workMinutes: l.workMinutes === null ? null : Number(l.workMinutes),
        reviewerUserId: l.reviewerUserId,
        workerUserId: l.workerUserId,
        workerName: nameById.get(l.workerUserId.trim().toLowerCase()) ?? l.workerUserId,
        isMine: sameUser(l.workerUserId, userId),
      })),
    };
  } catch (err) {
    return toFailure(err, "업무일지 조회");
  }
}

/** 요청자 검색용 목록: ERP 재직자(이름·부서) */
export async function getWorkPeople(): Promise<WorkLogResult<{ people: WorkPersonDto[] }>> {
  try {
    const { db } = await resolveWorkTeamContext();
    const rows = await db.$queryRaw<
      Array<{ userId: string; userName: string | null; deptName: string | null; retireDate: string | null }>
    >`
      SELECT
        RTRIM(U.UserId) AS userId,
        RTRIM(U.UserName) AS userName,
        RTRIM(D.DeptName) AS deptName,
        RTRIM(E.RetireDate) AS retireDate
      FROM dbo._TCAUser U WITH (NOLOCK)
      LEFT JOIN dbo._TDAEmp E WITH (NOLOCK)
        ON E.CompanySeq = ISNULL(U.CompanySeq, 1)
       AND E.EmpSeq = U.EmpSeq
       AND ISNULL(U.EmpSeq, 0) > 0
      LEFT JOIN dbo._TDADept D WITH (NOLOCK)
        ON D.CompanySeq = ISNULL(U.CompanySeq, 1)
       AND D.DeptSeq = COALESCE(NULLIF(U.DeptSeq, 0), NULLIF(E.DeptSeq, 0))
      WHERE ISNULL(RTRIM(U.UserId), N'') <> N''
    `;
    const todayYmd = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const seen = new Set<string>();
    const people: WorkPersonDto[] = [];
    for (const r of rows) {
      const id = (r.userId || "").trim();
      const name = (r.userName || "").trim();
      const retire = (r.retireDate || "").trim();
      const retired = /^\d{8}$/.test(retire) && retire !== "99991231" && retire < todayYmd;
      const key = id.toLowerCase();
      if (!name || retired || name.includes("퇴사") || seen.has(key)) continue;
      seen.add(key);
      people.push({ userId: id, name, deptName: (r.deptName || "").trim() });
    }
    people.sort((a, b) => a.name.localeCompare(b.name, "ko"));
    return { success: true, people };
  } catch (err) {
    return toFailure(err, "요청자 목록 조회");
  }
}

/** 적고 있는 글과 비슷한 기존 업무, 그리고 구분 후보 */
export async function getWorkSuggestions(input: {
  title: string;
  content: string;
}): Promise<WorkLogResult<{ similarTasks: WorkTaskDto[]; categoryCodes: string[] }>> {
  try {
    const { db, userId, team } = await resolveWorkTeamContext();
    const title = String(input?.title ?? "").slice(0, WORK_TITLE_MAX);
    const content = String(input?.content ?? "").slice(0, 2000);

    const [categories, history, recent] = await Promise.all([
      loadTeamCategories(db, team.categoryMajorCode),
      db.$queryRaw<
        Array<{
          taskId: bigint | number;
          title: string;
          categoryCode: string | null;
          status: string;
          difficulty: number | null;
          followUpDate: string | null;
          isLongTerm: boolean;
          lastWorkDate: string | null;
          lastContent: string | null;
          planText: string | null;
        }>
      >`
        SELECT TOP 600
          T.taskId, T.title, T.categoryCode, T.status, T.difficulty, T.isLongTerm,
          CONVERT(NVARCHAR(10), T.followUpDate, 23) AS followUpDate,
          CONVERT(NVARCHAR(10), L.workDate, 23) AS lastWorkDate,
          LEFT(L.content, 300) AS lastContent,
          LEFT(T.actionPlan, 2000) AS planText
        FROM dbo.DuksanPortal_WorkTask T
        OUTER APPLY (
          SELECT TOP 1 W.workDate, W.content
          FROM dbo.DuksanPortal_WorkLog W
          WHERE W.taskId = T.taskId AND W.isDeleted = 0
          ORDER BY W.workDate DESC, W.logId DESC
        ) L
        WHERE T.teamCode = ${team.teamCode}
          AND (L.workDate IS NOT NULL OR (${IS_TODO} AND T.status <> N'완료'))
        ORDER BY T.taskId DESC
      `,
      db.$queryRaw<Array<{ categoryCode: string }>>`
        SELECT TOP 60 T.categoryCode
        FROM dbo.DuksanPortal_WorkLog W
        INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
        WHERE W.workerUserId = ${userId} AND W.isDeleted = 0 AND T.categoryCode IS NOT NULL
        ORDER BY W.logId DESC
      `,
    ]);

    const similar = findSimilarTasks(title, history);
    const requesters = await loadRequesters(
      db,
      similar.map((t) => Number(t.taskId))
    );

    return {
      success: true,
      similarTasks: similar.map((t) => ({
        taskId: Number(t.taskId),
        title: t.title,
        categoryCode: t.categoryCode,
        status: t.status,
        difficulty: t.difficulty === null ? null : Number(t.difficulty),
        followUpDate: t.followUpDate,
        lastWorkDate: t.lastWorkDate,
        lastContent: t.lastContent ?? "",
        plan: t.planText ?? "",
        isLong: Boolean(t.isLongTerm),
        requesters: requesters.get(Number(t.taskId)) ?? [],
      })),
      categoryCodes: rankCategoryCandidates({
        text: `${title} ${content}`,
        history: history
          .filter((h) => h.categoryCode)
          .map((h) => ({ text: `${h.title} ${h.lastContent ?? h.planText?.slice(0, 300) ?? ""}`, code: h.categoryCode as string })),
        recentCodes: [...new Set(recent.map((r) => r.categoryCode))],
        categories,
      }),
    };
  } catch (err) {
    return toFailure(err, "추천 조회");
  }
}

// ============================================================================
// 저장
// ============================================================================

type CleanLogInput = {
  workDate: string;
  title: string;
  content: string;
  categoryCode: string | null;
  status: WorkStatus;
  difficulty: number | null | undefined;
  followUpDate: string | null;
  requesters: WorkRequesterDto[];
  workMinutes: number | null;
  reviewerUserId: string | null;
  coWorkerIds: string[];
};

function cleanMinutes(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > WORK_MINUTES_MAX) {
    throw new WorkLogInputError("작업시간은 1분에서 24시간 사이로 입력해 주세요.");
  }
  return n;
}

function cleanRequesters(list: readonly WorkRequesterDto[] | null | undefined): WorkRequesterDto[] {
  return (Array.isArray(list) ? list : [])
    .slice(0, 20)
    .map((r) => ({
      userId: r?.userId ? String(r.userId).trim().slice(0, 100) : null,
      name: String(r?.name ?? "").trim().slice(0, 100),
      deptName: String(r?.deptName ?? "").trim().slice(0, 100),
    }))
    .filter((r) => r.name || r.deptName);
}

function cleanLogInput(
  raw: Omit<SaveWorkLogInput, "taskId" | "allowSecret" | "allowUncategorized">,
  ref: { categoryCodes: ReadonlySet<string>; members: readonly WorkPersonDto[]; userId: string; teamName: string }
): CleanLogInput {
  if (!isIsoDate(raw?.workDate)) throw new WorkLogInputError("작업일을 확인해 주세요.");
  if (!isWorkStatus(raw.status)) throw new WorkLogInputError("상태를 확인해 주세요.");
  const followUpDate = raw.followUpDate || null;
  if (followUpDate && !isIsoDate(followUpDate)) throw new WorkLogInputError("후속일을 확인해 주세요.");

  const title = String(raw.title ?? "").replace(/\s*\n\s*/g, " ").trim();
  const content = String(raw.content ?? "").replace(/\r\n?/g, "\n").trimEnd();
  if (title.length > WORK_TITLE_MAX) throw new WorkLogInputError(`업무 제목은 ${WORK_TITLE_MAX}자까지 쓸 수 있습니다.`);
  if (content.length > WORK_CONTENT_MAX) throw new WorkLogInputError("작업내용이 너무 깁니다.");

  const categoryCode = raw.categoryCode || null;
  if (categoryCode && !ref.categoryCodes.has(categoryCode)) {
    throw new WorkLogInputError("구분이 기준표에 없습니다. 다시 골라 주세요.");
  }

  const difficulty = raw.difficulty === undefined ? undefined : cleanDifficulty(raw.difficulty);

  const findMember = (id: string) => ref.members.find((m) => sameUser(m.userId, id));
  const coWorkerIds = [
    ...new Set(
      (raw.coWorkerIds ?? [])
        .filter((id) => !sameUser(String(id), ref.userId))
        .map((id) => {
          const m = findMember(String(id));
          if (!m) throw new WorkLogInputError(`공동 작업자는 ${ref.teamName} 구성원만 고를 수 있습니다.`);
          return m.userId;
        })
    ),
  ];
  const reviewer = raw.reviewerUserId ? findMember(raw.reviewerUserId) : null;
  if (raw.reviewerUserId && !reviewer) {
    throw new WorkLogInputError(`검토자는 ${ref.teamName} 구성원만 고를 수 있습니다.`);
  }

  return {
    workDate: raw.workDate,
    title,
    content,
    categoryCode,
    status: raw.status,
    difficulty,
    followUpDate: raw.status === "완료" ? null : followUpDate,
    requesters: cleanRequesters(raw.requesters),
    workMinutes: cleanMinutes(raw.workMinutes),
    reviewerUserId: reviewer?.userId ?? null,
    coWorkerIds,
  };
}

async function writeChangeLog(
  tx: Tx,
  p: { targetId: string; fieldName: string; before: string | null; after: string | null; actor: string; reason: string }
) {
  const id = `CHG-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  await tx.$executeRaw`
    INSERT INTO dbo.DuksanPortal_IT_ChangeLog
      (id, changedDate, targetSheet, targetId, fieldName, beforeValue, afterValue, changedBy, reason, isAuto, createdAt)
    VALUES
      (${id}, CONVERT(NVARCHAR(10), GETDATE(), 23), N'업무일지', ${p.targetId}, ${p.fieldName},
       ${p.before?.slice(0, 1000) ?? null}, ${p.after?.slice(0, 1000) ?? null}, ${p.actor}, ${p.reason}, 1, GETDATE())
  `;
}

async function replaceRequesters(tx: Tx, taskId: number, requesters: WorkRequesterDto[]) {
  await tx.$executeRaw`DELETE FROM dbo.DuksanPortal_WorkTaskRequester WHERE taskId = ${taskId}`;
  for (const r of requesters) {
    await tx.$executeRaw`
      INSERT INTO dbo.DuksanPortal_WorkTaskRequester (taskId, userId, personName, deptName)
      VALUES (${taskId}, ${r.userId}, ${r.name || null}, ${r.deptName || null})
    `;
  }
}

async function insertTask(
  tx: Tx,
  c: CleanLogInput,
  teamCode: string,
  userId: string,
  actor: string
): Promise<number> {
  const closedDate = c.status === "완료" ? c.workDate : null;
  const diff = c.difficulty ?? null;
  const rows = await tx.$queryRaw<Array<{ taskId: bigint | number }>>`
    INSERT INTO dbo.DuksanPortal_WorkTask
      (teamCode, title, categoryCode, status, difficulty, ownerUserId, receivedDate, followUpDate, closedDate, createdBy, updatedBy)
    OUTPUT INSERTED.taskId
    VALUES
      (${teamCode}, ${c.title}, ${c.categoryCode}, ${c.status}, ${diff}, ${userId},
       CAST(${c.workDate} AS DATE), CAST(${c.followUpDate} AS DATE), CAST(${closedDate} AS DATE), ${actor}, ${actor})
  `;
  const taskId = Number(rows[0]?.taskId);
  if (!Number.isSafeInteger(taskId)) throw new Error("업무 번호를 받지 못했습니다.");
  if (c.requesters.length > 0) await replaceRequesters(tx, taskId, c.requesters);
  return taskId;
}

async function insertLogs(tx: Tx, taskId: number, c: CleanLogInput, userId: string, actor: string): Promise<number> {
  const workers = [userId, ...c.coWorkerIds];
  for (const worker of workers) {
    await tx.$executeRaw`
      INSERT INTO dbo.DuksanPortal_WorkLog
        (taskId, workDate, workerUserId, content, workMinutes, reviewerUserId, createdBy, updatedBy)
      VALUES
        (${taskId}, CAST(${c.workDate} AS DATE), ${worker}, ${c.content}, ${c.workMinutes}, ${c.reviewerUserId}, ${actor}, ${actor})
    `;
  }
  return workers.length;
}

type TaskPatch = Pick<WorkLogPatch, "title" | "categoryCode" | "status" | "difficulty" | "followUpDate" | "isLong" | "requesters"> &
  Pick<WorkTodoPatch, "plan" | "solution" | "priority" | "ownerUserId" | "receivedDate">;

/** 넘겨받은 항목 가운데 실제로 달라진 업무 정보만 반영하고 변경이력을 남깁니다. */
async function applyTaskChanges(
  tx: Tx,
  taskId: number,
  teamCode: string,
  patch: TaskPatch,
  workDate: string,
  actor: string,
  reason = "업무일지에서 업무 정보 변경"
) {
  const rows = await tx.$queryRaw<
    Array<{
      title: string;
      categoryCode: string | null;
      status: string;
      difficulty: number | null;
      followUpDate: string | null;
      planText: string | null;
      solutionText: string | null;
      isLongTerm: boolean;
      priority: number | null;
      ownerUserId: string | null;
      receivedDate: string | null;
    }>
  >`
    SELECT title, categoryCode, status, difficulty, CONVERT(NVARCHAR(10), followUpDate, 23) AS followUpDate,
           actionPlan AS planText, solutionText, isLongTerm, priority, ownerUserId,
           CONVERT(NVARCHAR(10), receivedDate, 23) AS receivedDate
    FROM dbo.DuksanPortal_WorkTask WITH (UPDLOCK)
    WHERE taskId = ${taskId} AND teamCode = ${teamCode}
  `;
  const prev = rows[0];
  if (!prev) throw new WorkLogInputError("업무를 찾을 수 없습니다. 새로고침 후 다시 시도해 주세요.");

  const status = patch.status ?? prev.status;
  const prevDiff = prev.difficulty === null ? null : Number(prev.difficulty);
  const prevPriority = prev.priority === null ? null : Number(prev.priority);
  const next = {
    title: patch.title ?? prev.title,
    categoryCode: patch.categoryCode === undefined ? prev.categoryCode : patch.categoryCode,
    status,
    difficulty: patch.difficulty === undefined ? prevDiff : patch.difficulty,
    followUpDate: status === "완료" ? null : patch.followUpDate === undefined ? prev.followUpDate : patch.followUpDate,
    plan: patch.plan ?? prev.planText ?? "",
    solution: patch.solution ?? prev.solutionText ?? "",
    isLong: patch.isLong ?? Boolean(prev.isLongTerm),
    priority: patch.priority === undefined ? prevPriority : patch.priority,
    ownerUserId: patch.ownerUserId === undefined ? prev.ownerUserId : patch.ownerUserId,
    receivedDate: patch.receivedDate === undefined ? prev.receivedDate : patch.receivedDate,
  };

  const changes: Array<[label: string, before: string, after: string]> = [];
  if (prev.title !== next.title) changes.push(["제목", prev.title, next.title]);
  if ((prev.categoryCode ?? "") !== (next.categoryCode ?? "")) changes.push(["구분", prev.categoryCode ?? "", next.categoryCode ?? ""]);
  if (prev.status !== next.status) changes.push(["상태", prev.status, next.status]);
  if ((prevDiff ?? "") !== (next.difficulty ?? "")) changes.push(["난이도", String(prevDiff ?? ""), String(next.difficulty ?? "")]);
  if (Boolean(prev.isLongTerm) !== next.isLong) {
    changes.push(["목록", prev.isLongTerm ? "장기미결과제" : "처리예정", next.isLong ? "장기미결과제" : "처리예정"]);
  }
  if ((prev.followUpDate ?? "") !== (next.followUpDate ?? "")) changes.push(["후속일", prev.followUpDate ?? "", next.followUpDate ?? ""]);
  if (prevPriority !== next.priority) changes.push(["우선순위", priorityLabel(prevPriority), priorityLabel(next.priority)]);
  if ((prev.ownerUserId ?? "") !== (next.ownerUserId ?? "")) changes.push(["담당", prev.ownerUserId ?? "미정", next.ownerUserId ?? "미정"]);
  if ((prev.receivedDate ?? "") !== (next.receivedDate ?? "")) changes.push(["발생일", prev.receivedDate ?? "", next.receivedDate ?? ""]);
  if ((prev.planText ?? "") !== next.plan) {
    changes.push(["업무 내용", maskForHistory(prev.planText ?? "").slice(0, 300), maskForHistory(next.plan).slice(0, 300)]);
  }
  if ((prev.solutionText ?? "") !== next.solution) {
    changes.push(["처리방안", maskForHistory(prev.solutionText ?? "").slice(0, 300), maskForHistory(next.solution).slice(0, 300)]);
  }

  if (patch.requesters !== undefined) {
    const prevReq = await tx.$queryRaw<
      Array<{ userId: string | null; personName: string | null; deptName: string | null }>
    >`SELECT userId, personName, deptName FROM dbo.DuksanPortal_WorkTaskRequester WHERE taskId = ${taskId} ORDER BY id ASC`;
    const describe = (list: Array<{ name: string; deptName: string }>) =>
      list.map((r) => [r.name, r.deptName].filter(Boolean).join("/")).join(", ");
    const beforeReq = describe(prevReq.map((r) => ({ name: r.personName ?? "", deptName: r.deptName ?? "" })));
    const afterReq = describe(patch.requesters);
    if (beforeReq !== afterReq) {
      changes.push(["요청자", beforeReq, afterReq]);
      await replaceRequesters(tx, taskId, patch.requesters);
    }
  }
  if (changes.length === 0) return;

  const closedDate = next.status === "완료" ? workDate : null;
  await tx.$executeRaw`
    UPDATE dbo.DuksanPortal_WorkTask
    SET title = ${next.title},
        categoryCode = ${next.categoryCode},
        status = ${next.status},
        difficulty = ${next.difficulty},
        followUpDate = CAST(${next.followUpDate} AS DATE),
        closedDate = CASE WHEN ${next.status} = N'완료' THEN COALESCE(closedDate, CAST(${closedDate} AS DATE)) ELSE NULL END,
        actionPlan = ${next.plan || null},
        solutionText = ${next.solution || null},
        isLongTerm = ${next.isLong ? 1 : 0},
        priority = ${next.priority},
        ownerUserId = ${next.ownerUserId},
        receivedDate = CAST(${next.receivedDate} AS DATE),
        updatedBy = ${actor},
        updatedAt = GETDATE()
    WHERE taskId = ${taskId}
  `;
  await writeChangeLog(tx, {
    targetId: `업무 ${taskId}`,
    fieldName: changes.map((x) => x[0]).join(", "),
    before: changes.map((x) => `${x[0]}=${x[1]}`).join(" | "),
    after: changes.map((x) => `${x[0]}=${x[2]}`).join(" | "),
    actor,
    reason,
  });
}

export async function saveWorkLog(input: SaveWorkLogInput): Promise<WorkLogResult<{ taskId: number; count: number }>> {
  try {
    const { db, userId, actor, team } = await resolveWorkTeamContext();
    const [members, categories] = await Promise.all([
      loadTeamMembers(db, team),
      loadTeamCategories(db, team.categoryMajorCode),
    ]);
    const c = cleanLogInput(input, {
      members,
      userId,
      teamName: team.teamName,
      categoryCodes: new Set(categories.map((x) => x.code)),
    });

    const existingTaskId = input.taskId ? Number(input.taskId) : null;
    if (existingTaskId !== null && !Number.isSafeInteger(existingTaskId)) throw new WorkLogInputError("업무를 다시 골라 주세요.");
    if (existingTaskId === null) {
      if (!c.title) throw new WorkLogInputError("첫 줄에 업무 제목을 적어 주세요.");
      if (!c.categoryCode && input.allowUncategorized !== true) throw new WorkLogInputError("구분을 골라 주세요.");
    } else if (!c.content.trim()) {
      throw new WorkLogInputError("작업내용을 적어 주세요.");
    }

    const secrets = findSecretKinds(c.title, c.content);
    if (secrets.length > 0 && input.allowSecret !== true) {
      throw new WorkLogInputError(`${secrets.join(", ")}로 보이는 값이 있습니다.`, "SECRET");
    }

    const result = await db.$transaction(
      async (tx) => {
        let taskId = existingTaskId;
        if (taskId === null) taskId = await insertTask(tx, c, team.teamCode, userId, actor);
        else {
          const { categoryCode, status, difficulty, followUpDate, requesters } = c;
          await applyTaskChanges(
            tx,
            taskId,
            team.teamCode,
            { categoryCode, status, difficulty, followUpDate, requesters },
            c.workDate,
            actor
          );
          // 담당이 정해지지 않은 처리예정 업무는 일지를 쓴 사람이 맡습니다.
          await tx.$executeRaw`
            UPDATE dbo.DuksanPortal_WorkTask SET ownerUserId = ${userId}
            WHERE taskId = ${taskId} AND ownerUserId IS NULL
          `;
        }
        return { taskId, count: await insertLogs(tx, taskId, c, userId, actor) };
      },
      { maxWait: 10_000, timeout: 20_000 }
    );
    return { success: true, ...result };
  } catch (err) {
    return toFailure(err, "일지 저장");
  }
}

/**
 * 본인 일지에서 바뀐 칸만 저장합니다. 그리드의 칸 저장과 한 건 수정에 함께 씁니다.
 * - 작업일·내용·시간·검토자는 일지의 값이고, 다른 창에서 먼저 고쳤으면 덮어쓰지 않습니다.
 * - 제목·구분·상태·난이도·후속일·요청자는 업무의 값이라 같은 업무의 다른 일지에도 함께 보입니다.
 */
export async function patchWorkLog(input: {
  logId: number;
  revNo: number;
  patch: WorkLogPatch;
  allowSecret?: boolean;
}): Promise<WorkLogResult<{ logId: number; revNo: number }>> {
  try {
    const { db, userId, actor, team } = await resolveWorkTeamContext();
    const logId = Number(input?.logId);
    const revNo = Number(input?.revNo);
    const raw = input?.patch ?? {};
    if (!Number.isSafeInteger(logId) || !Number.isSafeInteger(revNo)) throw new WorkLogInputError("일지를 다시 골라 주세요.");

    const p: WorkLogPatch = {};
    if (raw.workDate !== undefined) {
      if (!isIsoDate(raw.workDate)) throw new WorkLogInputError("작업일을 확인해 주세요.");
      p.workDate = raw.workDate;
    }
    if (raw.content !== undefined) {
      p.content = String(raw.content ?? "").replace(/\r\n?/g, "\n").trimEnd();
      if (p.content.length > WORK_CONTENT_MAX) throw new WorkLogInputError("작업내용이 너무 깁니다.");
    }
    if (raw.workMinutes !== undefined) p.workMinutes = cleanMinutes(raw.workMinutes);
    if (raw.title !== undefined) {
      p.title = String(raw.title ?? "").replace(/\s*\n\s*/g, " ").trim();
      if (!p.title) throw new WorkLogInputError("업무 제목은 비울 수 없습니다.");
      if (p.title.length > WORK_TITLE_MAX) throw new WorkLogInputError(`업무 제목은 ${WORK_TITLE_MAX}자까지 쓸 수 있습니다.`);
    }
    if (raw.status !== undefined) {
      if (!isWorkStatus(raw.status)) throw new WorkLogInputError("상태를 확인해 주세요.");
      p.status = raw.status;
    }
    if (raw.difficulty !== undefined) {
      p.difficulty = cleanDifficulty(raw.difficulty);
    }
    if (raw.followUpDate !== undefined) {
      if (raw.followUpDate && !isIsoDate(raw.followUpDate)) throw new WorkLogInputError("후속일을 확인해 주세요.");
      p.followUpDate = raw.followUpDate || null;
    }
    if (raw.isLong !== undefined) p.isLong = raw.isLong === true;
    if (raw.requesters !== undefined) p.requesters = cleanRequesters(raw.requesters);
    if (raw.categoryCode !== undefined) {
      p.categoryCode = raw.categoryCode || null;
      if (p.categoryCode && !(await loadTeamCategories(db, team.categoryMajorCode)).some((c) => c.code === p.categoryCode)) {
        throw new WorkLogInputError("구분이 기준표에 없습니다. 다시 골라 주세요.");
      }
    }
    if (raw.reviewerUserId !== undefined) {
      const reviewer = raw.reviewerUserId
        ? (await loadTeamMembers(db, team)).find((m) => sameUser(m.userId, String(raw.reviewerUserId)))
        : null;
      if (raw.reviewerUserId && !reviewer) throw new WorkLogInputError(`검토자는 ${team.teamName} 구성원만 고를 수 있습니다.`);
      p.reviewerUserId = reviewer?.userId ?? null;
    }

    const secrets = findSecretKinds(p.title, p.content);
    if (secrets.length > 0 && input.allowSecret !== true) {
      throw new WorkLogInputError(`${secrets.join(", ")}로 보이는 값이 있습니다.`, "SECRET");
    }

    const nextRev = await db.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<
          Array<{
            taskId: bigint | number;
            revNo: number;
            content: string;
            workDate: string;
            workMinutes: number | null;
            reviewerUserId: string | null;
          }>
        >`
          SELECT W.taskId, W.revNo, W.content, CONVERT(NVARCHAR(10), W.workDate, 23) AS workDate, W.workMinutes, W.reviewerUserId
          FROM dbo.DuksanPortal_WorkLog W WITH (UPDLOCK)
          INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
          WHERE W.logId = ${logId} AND W.isDeleted = 0 AND W.workerUserId = ${userId} AND T.teamCode = ${team.teamCode}
        `;
        const prev = rows[0];
        if (!prev) throw new WorkLogInputError("본인이 쓴 일지만 고칠 수 있습니다.");
        const next = {
          workDate: p.workDate ?? prev.workDate,
          content: p.content ?? prev.content,
          workMinutes: p.workMinutes === undefined ? prev.workMinutes : p.workMinutes,
          reviewerUserId: p.reviewerUserId === undefined ? prev.reviewerUserId : p.reviewerUserId,
        };

        let currentRev = Number(prev.revNo);
        const logChanged =
          next.workDate !== prev.workDate ||
          next.content !== prev.content ||
          next.workMinutes !== prev.workMinutes ||
          next.reviewerUserId !== prev.reviewerUserId;
        if (logChanged) {
          if (currentRev !== revNo) {
            throw new WorkLogInputError("다른 창에서 먼저 고친 일지입니다. 새로고침한 뒤 다시 고쳐 주세요.", "CONFLICT");
          }
          await tx.$executeRaw`
            UPDATE dbo.DuksanPortal_WorkLog
            SET content = ${next.content},
                workDate = CAST(${next.workDate} AS DATE),
                workMinutes = ${next.workMinutes},
                reviewerUserId = ${next.reviewerUserId},
                revNo = revNo + 1,
                updatedBy = ${actor},
                updatedAt = GETDATE()
            WHERE logId = ${logId}
          `;
          currentRev += 1;
          await writeChangeLog(tx, {
            targetId: `일지 ${logId}`,
            fieldName: "일지 수정",
            before: `${prev.workDate} | ${prev.workMinutes ?? "-"}분 | ${maskForHistory(prev.content)}`,
            after: `${next.workDate} | ${next.workMinutes ?? "-"}분 | ${maskForHistory(next.content)}`,
            actor,
            reason: "본인 일지 수정",
          });
        }

        const { title, categoryCode, status, difficulty, followUpDate, isLong, requesters } = p;
        await applyTaskChanges(
          tx,
          Number(prev.taskId),
          team.teamCode,
          { title, categoryCode, status, difficulty, followUpDate, isLong, requesters },
          next.workDate,
          actor
        );
        return currentRev;
      },
      { maxWait: 10_000, timeout: 20_000 }
    );
    return { success: true, logId, revNo: nextRev };
  } catch (err) {
    return toFailure(err, "일지 수정");
  }
}

/** 본인 일지 삭제 표시. 자료는 남겨 두고 화면에서만 뺍니다. */
export async function deleteWorkLog(input: { logId: number; revNo: number }): Promise<WorkLogResult<{ logId: number }>> {
  try {
    const { db, userId, actor } = await resolveWorkTeamContext();
    const logId = Number(input?.logId);
    const revNo = Number(input?.revNo);
    if (!Number.isSafeInteger(logId) || !Number.isSafeInteger(revNo)) throw new WorkLogInputError("일지를 다시 골라 주세요.");
    await db.$transaction(
      async (tx) => {
        const deleted = await tx.$executeRaw`
          UPDATE dbo.DuksanPortal_WorkLog
          SET isDeleted = 1, revNo = revNo + 1, updatedBy = ${actor}, updatedAt = GETDATE()
          WHERE logId = ${logId} AND revNo = ${revNo} AND isDeleted = 0 AND workerUserId = ${userId}
        `;
        if (Number(deleted) !== 1) {
          throw new WorkLogInputError("지울 수 없는 일지입니다. 본인 일지인지, 다른 창에서 고치지 않았는지 확인해 주세요.", "CONFLICT");
        }
        await writeChangeLog(tx, {
          targetId: `일지 ${logId}`,
          fieldName: "일지 삭제",
          before: null,
          after: null,
          actor,
          reason: "본인 일지 삭제",
        });
      },
      { maxWait: 10_000, timeout: 20_000 }
    );
    return { success: true, logId };
  } catch (err) {
    return toFailure(err, "일지 삭제");
  }
}

/** 이어쓰기 목록에서 업무를 바로 완료 처리합니다. 본인이 담당하거나 일지를 쓴 업무만 됩니다. */
export async function completeWorkTask(input: { taskId: number; closedDate: string }): Promise<WorkLogResult<{ taskId: number }>> {
  try {
    const { db, userId, actor, team } = await resolveWorkTeamContext();
    const taskId = Number(input?.taskId);
    if (!Number.isSafeInteger(taskId) || !isIsoDate(input.closedDate)) throw new WorkLogInputError("업무를 다시 골라 주세요.");
    await db.$transaction(
      async (tx) => {
        const n = await tx.$executeRaw`
          UPDATE dbo.DuksanPortal_WorkTask
          SET status = N'완료', followUpDate = NULL, closedDate = CAST(${input.closedDate} AS DATE),
              updatedBy = ${actor}, updatedAt = GETDATE()
          WHERE taskId = ${taskId} AND teamCode = ${team.teamCode} AND status <> N'완료'
            AND (
              ownerUserId = ${userId}
              OR EXISTS (
                SELECT 1 FROM dbo.DuksanPortal_WorkLog M
                WHERE M.taskId = ${taskId} AND M.workerUserId = ${userId} AND M.isDeleted = 0
              )
            )
        `;
        if (Number(n) !== 1) throw new WorkLogInputError("이미 완료됐거나 내 업무가 아닙니다. 새로고침해 주세요.");
        await writeChangeLog(tx, {
          targetId: `업무 ${taskId}`,
          fieldName: "상태",
          before: null,
          after: "상태=완료",
          actor,
          reason: "이어쓰기 목록에서 완료 처리",
        });
      },
      { maxWait: 10_000, timeout: 20_000 }
    );
    return { success: true, taskId };
  } catch (err) {
    return toFailure(err, "완료 처리");
  }
}

/**
 * 엑셀에서 붙여넣은 본인 일지를 한꺼번에 저장합니다.
 * - 제목이 같은 행은 한 업무로 묶고, 내가 쓰던 진행 중 업무나 내 처리예정과 제목이 같으면 거기에 이어 붙입니다.
 * - 같은 날짜·제목·내용이 이미 있으면 건너뜁니다. 한 건이라도 실패하면 전부 되돌립니다.
 */
export async function bulkSaveWorkLogs(input: {
  rows: BulkResolvedRow[];
}): Promise<WorkLogResult<{ saved: number; skipped: number }>> {
  try {
    const rows = Array.isArray(input?.rows) ? input.rows : [];
    if (rows.length === 0) throw new WorkLogInputError("저장할 행이 없습니다.");
    if (rows.length > WORK_BULK_MAX) throw new WorkLogInputError(`한 번에 ${WORK_BULK_MAX}행까지 저장할 수 있습니다.`);

    const { db, userId, actor, team } = await resolveWorkTeamContext();
    const [members, categories] = await Promise.all([
      loadTeamMembers(db, team),
      loadTeamCategories(db, team.categoryMajorCode),
    ]);
    const ref = { members, userId, teamName: team.teamName, categoryCodes: new Set(categories.map((x) => x.code)) };

    const cleaned = rows.map((r, i) => {
      try {
        const c = cleanLogInput(r, ref);
        if (!c.title) throw new WorkLogInputError("제목이 없습니다.");
        if (findSecretKinds(c.title, c.content).length > 0) throw new WorkLogInputError("비밀번호나 인증키로 보이는 값이 있습니다.");
        return c;
      } catch (err) {
        if (err instanceof WorkLogInputError) throw new WorkLogInputError(`${i + 1}번째 행: ${err.message}`);
        throw err;
      }
    });
    cleaned.sort((a, b) => a.workDate.localeCompare(b.workDate));
    const from = cleaned[0].workDate;
    const to = cleaned[cleaned.length - 1].workDate;
    const logKey = (date: string, title: string, content: string) =>
      `${date}|${normalizeKey(title)}|${normalizeKey(content)}`;

    const result = await db.$transaction(
      async (tx) => {
        const existing = await tx.$queryRaw<Array<{ workDate: string; title: string; content: string }>>`
          SELECT CONVERT(NVARCHAR(10), W.workDate, 23) AS workDate, T.title, W.content
          FROM dbo.DuksanPortal_WorkLog W
          INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
          WHERE W.workerUserId = ${userId} AND W.isDeleted = 0
            AND W.workDate BETWEEN CAST(${from} AS DATE) AND CAST(${to} AS DATE)
        `;
        const seen = new Set(existing.map((e) => logKey(e.workDate, e.title, e.content)));

        const openTasks = await tx.$queryRaw<Array<{ taskId: bigint | number; title: string }>>`
          SELECT T.taskId, T.title
          FROM dbo.DuksanPortal_WorkTask T
          WHERE T.teamCode = ${team.teamCode} AND T.status <> N'완료'
            AND (
              EXISTS (
                SELECT 1 FROM dbo.DuksanPortal_WorkLog M
                WHERE M.taskId = T.taskId AND M.workerUserId = ${userId} AND M.isDeleted = 0
              )
              OR (${IS_TODO} AND T.ownerUserId = ${userId})
            )
          ORDER BY T.taskId ASC
        `;
        const taskByTitle = new Map(openTasks.map((t) => [normalizeKey(t.title), Number(t.taskId)]));
        const lastOfNewTask = new Map<number, CleanLogInput>();

        let saved = 0;
        let skipped = 0;
        for (const c of cleaned) {
          const key = logKey(c.workDate, c.title, c.content);
          if (seen.has(key)) {
            skipped += 1;
            continue;
          }
          seen.add(key);
          const titleKey = normalizeKey(c.title);
          let taskId = taskByTitle.get(titleKey);
          if (taskId === undefined) {
            taskId = await insertTask(tx, c, team.teamCode, userId, actor);
            taskByTitle.set(titleKey, taskId);
            lastOfNewTask.set(taskId, c);
          } else if (lastOfNewTask.has(taskId)) {
            lastOfNewTask.set(taskId, c);
          }
          await insertLogs(tx, taskId, c, userId, actor);
          saved += 1;
        }
        for (const [taskId, c] of lastOfNewTask) {
          const closed = c.status === "완료" ? c.workDate : null;
          await tx.$executeRaw`
            UPDATE dbo.DuksanPortal_WorkTask
            SET status = ${c.status}, closedDate = CAST(${closed} AS DATE)
            WHERE taskId = ${taskId}
          `;
        }
        return { saved, skipped };
      },
      { maxWait: 10_000, timeout: 120_000 }
    );
    return { success: true, ...result };
  } catch (err) {
    return toFailure(err, "일괄 저장");
  }
}

// ============================================================================
// 처리예정과 장기미결과제
// ============================================================================

const TODO_ROW_LIMIT = 500;

/**
 * 부서의 끝나지 않은 업무 목록. 담당이 누구든 모두 보입니다.
 * - open: 처리예정으로 등록했거나, 대기·보류이거나, 후속일을 정한 업무
 * - all: 위에 더해 일지를 쓰며 진행 중인 업무까지
 * - done: 최근 30일 안에 끝낸 처리예정 업무
 * - long: 장기미결과제 탭으로 옮긴 업무. 위 세 목록에는 나오지 않습니다.
 * - longDone: 최근 1년 안에 끝낸 장기미결과제
 */
export async function getWorkTodos(input: {
  view: "open" | "all" | "done" | "long" | "longDone";
  today: string;
}): Promise<WorkLogResult<{ rows: WorkTodoDto[]; truncated: boolean }>> {
  try {
    if (!isIsoDate(input?.today)) throw new WorkLogInputError("날짜를 확인해 주세요.");
    const { db, userId, actor, team } = await resolveWorkTeamContext();
    const filters = {
      open: () => Prisma.sql`T.isLongTerm = 0 AND T.status <> N'완료' AND (
        ${IS_TODO}
        OR (L.workDate IS NOT NULL AND (T.status <> N'진행' OR T.followUpDate IS NOT NULL))
      )`,
      all: () => Prisma.sql`T.isLongTerm = 0 AND T.status <> N'완료' AND (L.workDate IS NOT NULL OR ${IS_TODO})`,
      done: () => Prisma.sql`T.isLongTerm = 0 AND T.status = N'완료' AND ${IS_TODO}
        AND T.closedDate >= CAST(${shiftIsoDate(input.today, -30)} AS DATE)`,
      long: () => Prisma.sql`T.isLongTerm = 1 AND T.status <> N'완료'`,
      longDone: () => Prisma.sql`T.isLongTerm = 1 AND T.status = N'완료'
        AND T.closedDate >= CAST(${shiftIsoDate(input.today, -365)} AS DATE)`,
    };
    const filter = (filters[input.view] ?? filters.open)();
    const [members, found] = await Promise.all([
      loadTeamMembers(db, team),
      // TOP은 TODO_ROW_LIMIT보다 하나 많아야 합니다(넘쳤는지 확인용).
      db.$queryRaw<
        Array<{
          taskId: bigint | number;
          title: string;
          planText: string | null;
          solutionText: string | null;
          isLongTerm: boolean;
          categoryCode: string | null;
          status: string;
          priority: number | null;
          difficulty: number | null;
          ownerUserId: string | null;
          receivedDate: string | null;
          followUpDate: string | null;
          closedDate: string | null;
          createdBy: string | null;
          isTodo: number;
          lastWorkDate: string | null;
          lastContent: string | null;
          logCount: number | null;
          myLogCount: number | null;
        }>
      >`
        SELECT TOP 501
          T.taskId, T.title, T.actionPlan AS planText, T.solutionText, T.isLongTerm, T.categoryCode, T.status,
          T.priority, T.difficulty, T.ownerUserId,
          CONVERT(NVARCHAR(10), T.receivedDate, 23) AS receivedDate,
          CONVERT(NVARCHAR(10), T.followUpDate, 23) AS followUpDate,
          CONVERT(NVARCHAR(10), T.closedDate, 23) AS closedDate,
          T.createdBy,
          CASE WHEN ${IS_TODO} THEN 1 ELSE 0 END AS isTodo,
          CONVERT(NVARCHAR(10), L.workDate, 23) AS lastWorkDate,
          LEFT(L.content, 2000) AS lastContent,
          N.logCount, N.myLogCount
        FROM dbo.DuksanPortal_WorkTask T
        OUTER APPLY (
          SELECT TOP 1 W.workDate, W.content
          FROM dbo.DuksanPortal_WorkLog W
          WHERE W.taskId = T.taskId AND W.isDeleted = 0
          ORDER BY W.workDate DESC, W.logId DESC
        ) L
        OUTER APPLY (
          SELECT COUNT(*) AS logCount, SUM(CASE WHEN W.workerUserId = ${userId} THEN 1 ELSE 0 END) AS myLogCount
          FROM dbo.DuksanPortal_WorkLog W
          WHERE W.taskId = T.taskId AND W.isDeleted = 0
        ) N
        WHERE T.teamCode = ${team.teamCode} AND ${filter}
        ORDER BY T.taskId DESC
      `,
    ]);
    const tasks = found.slice(0, TODO_ROW_LIMIT);
    const requesters = await loadRequesters(
      db,
      tasks.map((t) => Number(t.taskId))
    );
    const nameById = new Map(members.map((m) => [m.userId.toLowerCase(), m.name]));
    return {
      success: true,
      truncated: found.length > TODO_ROW_LIMIT,
      rows: tasks.map((t) => {
        const owner = t.ownerUserId?.trim() || null;
        const isMine = owner !== null && sameUser(owner, userId);
        const isTodo = Number(t.isTodo) === 1;
        const isLong = Boolean(t.isLongTerm);
        const logCount = Number(t.logCount ?? 0);
        return {
          taskId: Number(t.taskId),
          title: t.title,
          plan: t.planText ?? "",
          solution: t.solutionText ?? "",
          isLong,
          categoryCode: t.categoryCode,
          status: t.status,
          priority: t.priority === null ? null : Number(t.priority),
          difficulty: t.difficulty === null ? null : Number(t.difficulty),
          ownerUserId: owner,
          ownerName: owner ? (nameById.get(owner.toLowerCase()) ?? owner) : "",
          receivedDate: t.receivedDate,
          followUpDate: t.followUpDate,
          closedDate: t.closedDate,
          lastWorkDate: t.lastWorkDate,
          lastContent: t.lastContent ?? "",
          logCount,
          isTodo,
          requesters: requesters.get(Number(t.taskId)) ?? [],
          canEdit: isTodo || isLong || owner === null || isMine || Number(t.myLogCount ?? 0) > 0,
          canDelete: isTodo && logCount === 0 && (owner === null || isMine || t.createdBy === actor),
        };
      }),
    };
  } catch (err) {
    return toFailure(err, "업무 목록 조회");
  }
}

/** 업무 하나에 쌓인 일지를 최근 순서로 봅니다. */
export async function getWorkTaskHistory(input: { taskId: number }): Promise<WorkLogResult<{ logs: WorkHistoryDto[] }>> {
  try {
    const { db, team } = await resolveWorkTeamContext();
    const taskId = Number(input?.taskId);
    if (!Number.isSafeInteger(taskId)) throw new WorkLogInputError("업무를 다시 골라 주세요.");
    const [members, rows] = await Promise.all([
      loadTeamMembers(db, team),
      db.$queryRaw<
        Array<{ logId: bigint | number; workDate: string; workerUserId: string; content: string; workMinutes: number | null }>
      >`
        SELECT TOP 200
          W.logId, CONVERT(NVARCHAR(10), W.workDate, 23) AS workDate, W.workerUserId, W.content, W.workMinutes
        FROM dbo.DuksanPortal_WorkLog W
        INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
        WHERE W.taskId = ${taskId} AND T.teamCode = ${team.teamCode} AND W.isDeleted = 0
        ORDER BY W.workDate DESC, W.logId DESC
      `,
    ]);
    const nameById = new Map(members.map((m) => [m.userId.toLowerCase(), m.name]));
    return {
      success: true,
      logs: rows.map((r) => ({
        logId: Number(r.logId),
        workDate: r.workDate,
        workerName: nameById.get(r.workerUserId.trim().toLowerCase()) ?? r.workerUserId,
        content: r.content,
        workMinutes: r.workMinutes === null ? null : Number(r.workMinutes),
      })),
    };
  } catch (err) {
    return toFailure(err, "업무 이력 조회");
  }
}

/** 넘겨받은 항목만 검사하고 정리합니다. 등록과 칸 수정에 함께 씁니다. */
function cleanTodo(
  raw: WorkTodoPatch,
  ref: { categoryCodes: ReadonlySet<string>; members: readonly WorkPersonDto[]; teamName: string }
): WorkTodoPatch {
  const p: WorkTodoPatch = {};
  const cleanDate = (value: string | null, label: string) => {
    if (value && !isIsoDate(value)) throw new WorkLogInputError(`${label}을 확인해 주세요.`);
    return value || null;
  };
  if (raw.title !== undefined) {
    p.title = String(raw.title ?? "").replace(/\s*\n\s*/g, " ").trim();
    if (!p.title) throw new WorkLogInputError("제목은 비울 수 없습니다.");
    if (p.title.length > WORK_TITLE_MAX) throw new WorkLogInputError(`제목은 ${WORK_TITLE_MAX}자까지 쓸 수 있습니다.`);
  }
  if (raw.plan !== undefined) {
    p.plan = String(raw.plan ?? "").replace(/\r\n?/g, "\n").trimEnd();
    if (p.plan.length > WORK_CONTENT_MAX) throw new WorkLogInputError("내용이 너무 깁니다.");
  }
  if (raw.solution !== undefined) {
    p.solution = String(raw.solution ?? "").replace(/\r\n?/g, "\n").trimEnd();
    if (p.solution.length > WORK_CONTENT_MAX) throw new WorkLogInputError("처리방안이 너무 깁니다.");
  }
  if (raw.isLong !== undefined) p.isLong = raw.isLong === true;
  if (raw.categoryCode !== undefined) {
    p.categoryCode = raw.categoryCode || null;
    if (p.categoryCode && !ref.categoryCodes.has(p.categoryCode)) {
      throw new WorkLogInputError("구분이 기준표에 없습니다. 다시 골라 주세요.");
    }
  }
  if (raw.status !== undefined) {
    if (!isWorkStatus(raw.status)) throw new WorkLogInputError("상태를 확인해 주세요.");
    p.status = raw.status;
  }
  if (raw.priority !== undefined) {
    if (raw.priority !== null && !WORK_PRIORITIES.some((x) => x.level === raw.priority)) {
      throw new WorkLogInputError("우선순위는 긴급, 중기, 장기 가운데 골라 주세요.");
    }
    p.priority = raw.priority;
  }
  if (raw.difficulty !== undefined) p.difficulty = cleanDifficulty(raw.difficulty);
  if (raw.ownerUserId !== undefined) {
    const owner = raw.ownerUserId ? ref.members.find((m) => sameUser(m.userId, String(raw.ownerUserId))) : null;
    if (raw.ownerUserId && !owner) throw new WorkLogInputError(`담당은 ${ref.teamName} 구성원만 고를 수 있습니다.`);
    p.ownerUserId = owner?.userId ?? null;
  }
  if (raw.receivedDate !== undefined) p.receivedDate = cleanDate(raw.receivedDate, "발생일");
  if (raw.followUpDate !== undefined) p.followUpDate = cleanDate(raw.followUpDate, "후속일");
  if (raw.requesters !== undefined) p.requesters = cleanRequesters(raw.requesters);
  return p;
}

async function loadTodoRef(db: Db, team: Awaited<ReturnType<typeof resolveWorkTeamContext>>["team"]) {
  const [members, categories] = await Promise.all([loadTeamMembers(db, team), loadTeamCategories(db, team.categoryMajorCode)]);
  return { members, teamName: team.teamName, categoryCodes: new Set(categories.map((x) => x.code)) };
}

function rejectSecrets(texts: Array<string | undefined>, allowSecret: boolean | undefined) {
  const kinds = findSecretKinds(...texts);
  if (kinds.length > 0 && allowSecret !== true) {
    throw new WorkLogInputError(`${kinds.join(", ")}로 보이는 값이 있습니다.`, "SECRET");
  }
}

/**
 * 일지 없이 할 일만 등록합니다. 제목과 내용이 같은 미완료 업무가 이미 있으면 건너뜁니다.
 * 처리예정과 장기미결과제 어느 쪽에 있든 같은 업무로 봅니다.
 */
export async function createWorkTodos(input: {
  rows: NewWorkTodo[];
  allowSecret?: boolean;
}): Promise<WorkLogResult<{ created: number; skipped: number }>> {
  try {
    const rows = Array.isArray(input?.rows) ? input.rows : [];
    if (rows.length === 0) throw new WorkLogInputError("등록할 내용이 없습니다.");
    if (rows.length > WORK_BULK_MAX) throw new WorkLogInputError(`한 번에 ${WORK_BULK_MAX}건까지 등록할 수 있습니다.`);
    const { db, actor, team } = await resolveWorkTeamContext();
    const ref = await loadTodoRef(db, team);
    const cleaned = rows.map((r, i) => {
      try {
        const c = cleanTodo({ ...r, title: r?.title ?? "" }, ref);
        if (c.status === "완료") throw new WorkLogInputError("이미 끝낸 일은 업무일지에 적어 주세요.");
        rejectSecrets([c.title, c.plan, c.solution], input.allowSecret);
        return c;
      } catch (err) {
        if (err instanceof WorkLogInputError && rows.length > 1) throw new WorkLogInputError(`${i + 1}번째: ${err.message}`, err.code);
        throw err;
      }
    });

    const result = await db.$transaction(
      async (tx) => {
        const open = await tx.$queryRaw<Array<{ title: string; planText: string | null }>>`
          SELECT T.title, T.actionPlan AS planText
          FROM dbo.DuksanPortal_WorkTask T
          WHERE T.teamCode = ${team.teamCode} AND T.status <> N'완료' AND (T.isLongTerm = 1 OR ${IS_TODO})
        `;
        const seen = open.map((t) => ({ title: t.title, plan: t.planText ?? "" }));
        let created = 0;
        for (const c of cleaned) {
          if (seen.some((t) => sameTodo(t, c))) continue;
          seen.push({ title: c.title ?? "", plan: c.plan ?? "" });
          const inserted = await tx.$queryRaw<Array<{ taskId: bigint | number }>>`
            INSERT INTO dbo.DuksanPortal_WorkTask
              (teamCode, title, categoryCode, status, priority, difficulty, actionPlan, solutionText, isLongTerm, ownerUserId,
               receivedDate, followUpDate, sourceRef, createdBy, updatedBy)
            OUTPUT INSERTED.taskId
            VALUES
              (${team.teamCode}, ${c.title}, ${c.categoryCode ?? null}, ${c.status ?? "대기"}, ${c.priority ?? null},
               ${c.difficulty ?? null}, ${c.plan || null}, ${c.solution || null}, ${c.isLong ? 1 : 0}, ${c.ownerUserId ?? null},
               CAST(${c.receivedDate ?? null} AS DATE), CAST(${c.followUpDate ?? null} AS DATE), ${TODO_SOURCE}, ${actor}, ${actor})
          `;
          const taskId = Number(inserted[0]?.taskId);
          if (!Number.isSafeInteger(taskId)) throw new Error("업무 번호를 받지 못했습니다.");
          if (c.requesters && c.requesters.length > 0) await replaceRequesters(tx, taskId, c.requesters);
          created += 1;
        }
        return { created, skipped: cleaned.length - created };
      },
      { maxWait: 10_000, timeout: 120_000 }
    );
    return { success: true, ...result };
  } catch (err) {
    return toFailure(err, "업무 등록");
  }
}

/**
 * 처리예정이나 장기미결과제에서 바뀐 칸만 저장합니다.
 * - 처리예정으로 등록했거나 장기미결과제에 둔 업무는 부서원 누구나, 그 밖의 업무는 담당자와 일지를 쓴 사람만 고칠 수 있습니다.
 * - 내용과 처리방안은 여러 줄이라 다른 사람이 먼저 고쳤으면(base와 다르면) 덮어쓰지 않습니다.
 */
export async function patchWorkTodo(input: {
  taskId: number;
  patch: WorkTodoPatch;
  base: { plan: string; solution: string };
  today: string;
  allowSecret?: boolean;
}): Promise<WorkLogResult<{ taskId: number }>> {
  try {
    const { db, userId, actor, team } = await resolveWorkTeamContext();
    const taskId = Number(input?.taskId);
    if (!Number.isSafeInteger(taskId) || !isIsoDate(input.today)) throw new WorkLogInputError("업무를 다시 골라 주세요.");
    const patch = cleanTodo(input.patch ?? {}, await loadTodoRef(db, team));
    rejectSecrets([patch.title, patch.plan, patch.solution], input.allowSecret);

    await db.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<Array<{ planText: string | null; solutionText: string | null }>>`
          SELECT T.actionPlan AS planText, T.solutionText
          FROM dbo.DuksanPortal_WorkTask T WITH (UPDLOCK)
          WHERE T.taskId = ${taskId} AND T.teamCode = ${team.teamCode}
            AND (
              ${IS_TODO}
              OR T.isLongTerm = 1
              OR T.ownerUserId IS NULL
              OR T.ownerUserId = ${userId}
              OR EXISTS (
                SELECT 1 FROM dbo.DuksanPortal_WorkLog M
                WHERE M.taskId = T.taskId AND M.workerUserId = ${userId} AND M.isDeleted = 0
              )
            )
        `;
        if (!rows[0]) throw new WorkLogInputError("고칠 수 없는 업무입니다. 담당자이거나 일지를 쓴 업무인지 확인해 주세요.");
        if (
          (patch.plan !== undefined && (rows[0].planText ?? "") !== input.base?.plan) ||
          (patch.solution !== undefined && (rows[0].solutionText ?? "") !== input.base?.solution)
        ) {
          throw new WorkLogInputError("다른 사람이 먼저 고친 내용입니다. 새로고침한 뒤 다시 고쳐 주세요.", "CONFLICT");
        }
        await applyTaskChanges(tx, taskId, team.teamCode, patch, input.today, actor, "처리예정·장기미결과제 목록에서 변경");
      },
      { maxWait: 10_000, timeout: 20_000 }
    );
    return { success: true, taskId };
  } catch (err) {
    return toFailure(err, "업무 수정");
  }
}

/** 잘못 등록한 처리예정을 지웁니다. 일지가 한 번이라도 붙은 업무는 지우지 않습니다. */
export async function deleteWorkTodo(input: { taskId: number }): Promise<WorkLogResult<{ taskId: number }>> {
  try {
    const { db, userId, actor, team } = await resolveWorkTeamContext();
    const taskId = Number(input?.taskId);
    if (!Number.isSafeInteger(taskId)) throw new WorkLogInputError("업무를 다시 골라 주세요.");
    await db.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<Array<{ title: string; planText: string | null }>>`
          SELECT T.title, T.actionPlan AS planText
          FROM dbo.DuksanPortal_WorkTask T WITH (UPDLOCK)
          WHERE T.taskId = ${taskId} AND T.teamCode = ${team.teamCode} AND ${IS_TODO}
            AND (T.ownerUserId IS NULL OR T.ownerUserId = ${userId} OR T.createdBy = ${actor})
            AND NOT EXISTS (SELECT 1 FROM dbo.DuksanPortal_WorkLog W WHERE W.taskId = T.taskId)
        `;
        if (!rows[0]) {
          throw new WorkLogInputError("지울 수 없는 업무입니다. 일지를 쓴 업무는 상태를 완료로 바꿔 주세요.");
        }
        await tx.$executeRaw`DELETE FROM dbo.DuksanPortal_WorkTask WHERE taskId = ${taskId}`;
        await writeChangeLog(tx, {
          targetId: `업무 ${taskId}`,
          fieldName: "업무 삭제",
          before: maskForHistory(`${rows[0].title} | ${rows[0].planText ?? ""}`),
          after: null,
          actor,
          reason: "처리예정·장기미결과제 목록에서 삭제",
        });
      },
      { maxWait: 10_000, timeout: 20_000 }
    );
    return { success: true, taskId };
  } catch (err) {
    return toFailure(err, "업무 삭제");
  }
}

// ============================================================================
// 내보내기
// ============================================================================

export async function getWorkLogExport(input: {
  from: string;
  to: string;
  scope: "me" | "team";
}): Promise<WorkLogResult<{ rows: WorkLogExportRow[] }>> {
  try {
    if (!isIsoDate(input?.from) || !isIsoDate(input?.to) || input.from > input.to) {
      throw new WorkLogInputError("내보낼 기간을 확인해 주세요.");
    }
    if (input.to > shiftIsoDate(input.from, 366)) throw new WorkLogInputError("한 번에 1년까지 내보낼 수 있습니다.");
    const { db, userId, team } = await resolveWorkTeamContext();
    const teamScope = input.scope === "team" ? 1 : 0;

    const [members, categories, logs] = await Promise.all([
      loadTeamMembers(db, team),
      loadTeamCategories(db, team.categoryMajorCode),
      db.$queryRaw<
        Array<{
          taskId: bigint | number;
          title: string;
          categoryCode: string | null;
          status: string;
          content: string;
          workDate: string;
          workMinutes: number | null;
          workerUserId: string;
          reviewerUserId: string | null;
        }>
      >`
        SELECT T.taskId, T.title, T.categoryCode, T.status, W.content,
               CONVERT(NVARCHAR(10), W.workDate, 23) AS workDate,
               W.workMinutes, W.workerUserId, W.reviewerUserId
        FROM dbo.DuksanPortal_WorkLog W
        INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
        WHERE W.isDeleted = 0 AND T.teamCode = ${team.teamCode}
          AND W.workDate BETWEEN CAST(${input.from} AS DATE) AND CAST(${input.to} AS DATE)
          AND (${teamScope} = 1 OR W.workerUserId = ${userId})
        ORDER BY W.workDate ASC, W.workerUserId ASC, W.logId ASC
      `,
    ]);
    const requesters = await loadRequesters(db, [...new Set(logs.map((l) => Number(l.taskId)))]);
    const nameById = new Map(members.map((m) => [m.userId.toLowerCase(), m.name]));
    const nameOf = (id: string | null) => (id ? nameById.get(id.trim().toLowerCase()) ?? id : "");
    const categoryByCode = new Map(categories.map((c) => [c.code, c]));

    return {
      success: true,
      rows: logs.map((l) => {
        const reqs = requesters.get(Number(l.taskId)) ?? [];
        const cat = l.categoryCode ? categoryByCode.get(l.categoryCode) : undefined;
        const depts = [...new Set(reqs.map((r) => r.deptName).filter(Boolean))];
        return {
          group: cat?.group ?? "",
          category: cat?.name ?? l.categoryCode ?? "",
          title: l.title,
          content: l.content,
          deptNames: depts.length > 0 ? depts.join("\n") : team.teamName,
          requesterNames: reqs.map((r) => r.name).filter(Boolean).join("\n"),
          workDate: l.workDate,
          workerName: nameOf(l.workerUserId),
          reviewerName: nameOf(l.reviewerUserId),
          workMinutes: l.workMinutes === null ? null : Number(l.workMinutes),
          status: l.status,
        };
      }),
    };
  } catch (err) {
    return toFailure(err, "내보내기");
  }
}

// ============================================================================
// 부서 업무 구분 추가
// ============================================================================

/** 자기 부서의 업무 구분(분야 · 구분)을 추가합니다. 관리자 콘솔의 시스템 정의 코드에 저장됩니다. */
export async function addTeamWorkCategory(input: {
  unitWork: string;
  categoryName: string;
  remark?: string;
}): Promise<WorkLogResult<{ category: WorkCategoryDto }>> {
  try {
    const { db, team } = await resolveWorkTeamContext();
    const unitWork = String(input?.unitWork ?? "").trim().slice(0, 60);
    const categoryName = String(input?.categoryName ?? "").trim().slice(0, 100);
    const remark = String(input?.remark ?? "").trim().slice(0, 300);
    if (!unitWork || !categoryName) return { success: false, error: "분야와 구분 이름을 모두 적어 주세요." };

    const existing = await loadTeamCategories(db, team.categoryMajorCode);
    const same = existing.find((c) => normalizeKey(c.group) === normalizeKey(unitWork) && normalizeKey(c.name) === normalizeKey(categoryName));
    if (same) {
      if (same.isActive === false) {
        await db.sysCodeMinor.update({
          where: { majorCode_minorCode: { majorCode: team.categoryMajorCode, minorCode: same.code } },
          data: { isActive: true, remark: remark || same.remark || null },
        });
      }
      return { success: true, category: { ...same, isActive: true } };
    }

    const sortOrder = existing.length + 1;
    const prefix = team.categoryMajorCode === "WORKLOG" ? "WL" : `${team.categoryMajorCode}_`;
    const minorCode = `${prefix}${String(sortOrder).padStart(3, "0")}_${Date.now().toString(36).slice(-3).toUpperCase()}`.slice(0, 30);
    await db.sysCodeMinor.create({
      data: {
        id: `syscode_${team.categoryMajorCode}_${minorCode}`.slice(0, 80),
        majorCode: team.categoryMajorCode,
        minorCode,
        minorName: categoryName,
        sortOrder,
        dictName: unitWork,
        remark: remark || null,
        isActive: true,
      },
    });
    return { success: true, category: { code: minorCode, group: unitWork, name: categoryName, remark, isActive: true } };
  } catch (err) {
    return toFailure(err, "업무 구분 추가");
  }
}

// ============================================================================
// 엑셀 파일 올리기
// ============================================================================

/**
 * 엑셀에서 올린 자료는 sourceRef로 알아봅니다. 자리가 정해져 있으므로 모양을 바꾸지 않습니다.
 * - 일지:   엑셀#(묶음 10자)#(행 열쇠 14자)#시트!행
 * - 업무:   엑셀#(묶음 10자)
 * - 할 일:  처리예정#(묶음 10자)#(행 열쇠 14자)#시트!행   (처리예정과 장기미결과제)
 */
const logSource = (batch: string, key: string, at: string) => `엑셀#${batch}#${key}#${at}`.slice(0, 100);
const todoSource = (batch: string, key: string, at: string) => `${TODO_SOURCE}#${batch}#${key}#${at}`.slice(0, 100);
/** 만든 뒤 고친 적이 있는 업무 */
const TASK_EDITED = Prisma.sql`DATEDIFF(SECOND, T.createdAt, T.updatedAt) > 2`;

export type WorkImportBatchDto = { batch: string; createdBy: string; createdAt: string; logs: number; todos: number; canUndo: boolean };

function cleanBatch(value: unknown): string {
  const batch = String(value ?? "");
  if (!IMPORT_BATCH_PATTERN.test(batch)) throw new WorkLogInputError("올리기를 처음부터 다시 해 주세요.");
  return batch;
}

function cleanImportKey(key: unknown, at: unknown): { key: string; at: string } {
  if (!IMPORT_KEY_PATTERN.test(String(key))) throw new WorkLogInputError("파일을 다시 읽어 주세요.");
  return { key: String(key), at: String(at ?? "").replace(/\s+/g, " ").slice(0, 60) };
}

/** 두 사람이 같은 파일을 한꺼번에 올려도 겹치지 않게, 부서마다 한 번에 한 묶음씩 저장합니다. */
async function lockImport(tx: Tx, teamCode: string) {
  await tx.$executeRaw`
    DECLARE @locked INT;
    EXEC @locked = sp_getapplock @Resource = ${`DuksanPortal_WorkImport_${teamCode}`}, @LockMode = N'Exclusive', @LockOwner = N'Transaction', @LockTimeout = 30000;
    IF @locked < 0 RAISERROR(N'다른 사람이 엑셀을 올리고 있습니다.', 16, 1);
  `;
}

/** 파일과 견주어 볼, 이미 저장된 일지와 업무를 가져옵니다. 글은 열쇠로 바꿔 보냅니다. */
export async function getWorkImportState(input: {
  from: string;
  to: string;
  /** 올린 내역만 필요할 때 */
  only?: "batches";
}): Promise<WorkLogResult<{ logs: ImportedLogState[]; tasks: ImportedTaskState[]; batches: WorkImportBatchDto[] }>> {
  try {
    if (!isIsoDate(input?.from) || !isIsoDate(input?.to)) throw new WorkLogInputError("파일의 작업일을 확인해 주세요.");
    const { db, userId, actor, team } = await resolveWorkTeamContext();
    const everything = input.only !== "batches";
    const [logs, tasks, logBatches, todoBatches] = await Promise.all([
      !everything ? [] : db.$queryRaw<
        Array<{
          logId: bigint | number;
          taskId: bigint | number;
          workerUserId: string;
          workDate: string;
          title: string;
          content: string;
          sourceRef: string | null;
          revNo: number;
          isDeleted: boolean;
        }>
      >`
        SELECT W.logId, W.taskId, W.workerUserId, CONVERT(NVARCHAR(10), W.workDate, 23) AS workDate, T.title, W.content,
               W.sourceRef, W.revNo, W.isDeleted
        FROM dbo.DuksanPortal_WorkLog W
        INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
        WHERE T.teamCode = ${team.teamCode}
          AND (
            W.sourceRef LIKE N'엑셀#%'
            OR (W.isDeleted = 0 AND W.workDate BETWEEN CAST(${input.from} AS DATE) AND CAST(${input.to} AS DATE))
          )
      `,
      !everything ? [] : db.$queryRaw<
        Array<{
          taskId: bigint | number;
          title: string;
          planText: string | null;
          sourceRef: string | null;
          isLongTerm: boolean;
          status: string;
          isTodo: number;
          isEdited: number;
        }>
      >`
        SELECT T.taskId, T.title, T.actionPlan AS planText, T.sourceRef, T.isLongTerm, T.status,
               CASE WHEN ${IS_TODO} OR T.isLongTerm = 1 THEN 1 ELSE 0 END AS isTodo,
               CASE WHEN ${TASK_EDITED} THEN 1 ELSE 0 END AS isEdited
        FROM dbo.DuksanPortal_WorkTask T
        WHERE T.teamCode = ${team.teamCode} AND (T.status <> N'완료' OR T.sourceRef LIKE N'처리예정#%')
      `,
      db.$queryRaw<Array<{ batch: string; createdBy: string | null; createdAt: string; n: number }>>`
        SELECT SUBSTRING(W.sourceRef, 4, 10) AS batch, MIN(W.createdBy) AS createdBy,
               CONVERT(NVARCHAR(16), MIN(W.createdAt), 120) AS createdAt, COUNT(*) AS n
        FROM dbo.DuksanPortal_WorkLog W
        INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
        WHERE T.teamCode = ${team.teamCode} AND W.sourceRef LIKE N'엑셀#%' AND W.isDeleted = 0
        GROUP BY SUBSTRING(W.sourceRef, 4, 10)
      `,
      db.$queryRaw<Array<{ batch: string; createdBy: string | null; createdAt: string; n: number }>>`
        SELECT SUBSTRING(T.sourceRef, 6, 10) AS batch, MIN(T.createdBy) AS createdBy,
               CONVERT(NVARCHAR(16), MIN(T.createdAt), 120) AS createdAt, COUNT(*) AS n
        FROM dbo.DuksanPortal_WorkTask T
        WHERE T.teamCode = ${team.teamCode} AND T.sourceRef LIKE N'처리예정#%'
        GROUP BY SUBSTRING(T.sourceRef, 6, 10)
      `,
    ]);

    const batches = new Map<string, WorkImportBatchDto>();
    for (const [list, field] of [[logBatches, "logs"], [todoBatches, "todos"]] as const) {
      for (const b of list) {
        const prev = batches.get(b.batch) ?? { batch: b.batch, createdBy: b.createdBy ?? "", createdAt: b.createdAt, logs: 0, todos: 0, canUndo: false };
        const createdAt = b.createdAt < prev.createdAt ? b.createdAt : prev.createdAt;
        batches.set(b.batch, { ...prev, createdAt, [field]: Number(b.n), canUndo: team.isAdmin || prev.createdBy === actor || prev.createdBy.endsWith(`(${userId})`) });
      }
    }
    return {
      success: true,
      logs: logs.map((l) => ({
        logId: Number(l.logId),
        taskId: Number(l.taskId),
        worker: l.workerUserId.trim(),
        date: l.workDate,
        titleKey: normalizeKey(l.title),
        fullKey: textKey(`${l.title}${l.content}`),
        key: l.sourceRef?.startsWith("엑셀#") ? l.sourceRef.slice(14, 28) : null,
        edited: Number(l.revNo) > 1,
        deleted: Boolean(l.isDeleted),
      })),
      tasks: tasks.map((t) => ({
        taskId: Number(t.taskId),
        title: t.title,
        plan: t.planText ?? "",
        key: t.sourceRef?.startsWith(`${TODO_SOURCE}#`) ? t.sourceRef.slice(16, 30) : null,
        isLong: Boolean(t.isLongTerm),
        isTodo: Number(t.isTodo) === 1,
        isOpen: t.status !== "완료",
        edited: Number(t.isEdited) === 1,
      })),
      batches: [...batches.values()].sort((a, b) => `${b.createdAt}${b.batch}`.localeCompare(`${a.createdAt}${a.batch}`)).slice(0, 20),
    };
  } catch (err) {
    return toFailure(err, "저장된 일지 확인");
  }
}

/**
 * 엑셀에서 읽은 일지를 업무별로 넣습니다. 한 번에 보낸 묶음은 모두 들어가거나 모두 취소됩니다.
 * - 이미 올린 행(같은 열쇠)은 건너뜁니다. 저장된 뒤 응답을 받지 못해 다시 보내도 겹치지 않습니다.
 * - 웹에서 고친 일지는 바꾸지 않습니다.
 */
export async function importWorkbookLogs(input: {
  batch: string;
  tasks: WorkImportTask[];
}): Promise<WorkLogResult<{ created: number; replaced: number; skipped: number }>> {
  try {
    const batch = cleanBatch(input?.batch);
    const raw = Array.isArray(input?.tasks) ? input.tasks : [];
    const total = raw.reduce((n, t) => n + (t?.logs?.length ?? 0) + (t?.replaces?.length ?? 0), 0);
    if (total === 0) throw new WorkLogInputError("올릴 일지가 없습니다.");
    if (total > IMPORT_CHUNK_LOGS * 5) throw new WorkLogInputError("한 번에 보낸 일지가 너무 많습니다.");

    const { db, userId, actor, team } = await resolveWorkTeamContext();
    const [members, categories] = await Promise.all([loadTeamMembers(db, team), loadTeamCategories(db, team.categoryMajorCode)]);
    const ref = { members, userId, teamName: team.teamName, categoryCodes: new Set(categories.map((x) => x.code)) };
    const memberId = (id: unknown) => {
      const m = members.find((x) => sameUser(x.userId, String(id ?? "")));
      if (!m) throw new WorkLogInputError(`작업자는 ${team.teamName} 구성원만 고를 수 있습니다.`);
      return m.userId;
    };
    const tasks = raw.map((t) => {
      const cleanRow = (l: { key: string; at: string; workDate: string; content: string }, extra: Partial<SaveWorkLogInput> = {}) => {
        const id = cleanImportKey(l.key, l.at);
        try {
          const c = cleanLogInput(
            { title: t.title, categoryCode: t.categoryCode, status: t.status, requesters: t.requesters, followUpDate: null, workMinutes: null, reviewerUserId: null, ...extra, workDate: l.workDate, content: l.content },
            ref
          );
          if (!c.title) throw new WorkLogInputError("제목이 없습니다.");
          rejectSecrets([c.title, c.content], false);
          return { ...id, c };
        } catch (err) {
          if (err instanceof WorkLogInputError) throw new WorkLogInputError(`${id.at}행: ${err.message}`);
          throw err;
        }
      };
      return {
        taskId: t.taskId === null ? null : Number(t.taskId),
        ownerUserId: memberId(t.ownerUserId),
        logs: (t.logs ?? []).map((l) => ({
          ...cleanRow(l, { workMinutes: l.workMinutes, reviewerUserId: l.reviewerUserId }),
          workers: [...new Set(l.workerIds.map(memberId))],
        })),
        replaces: (t.replaces ?? []).map((l) => ({ ...cleanRow(l), logIds: l.logIds.map(Number).filter(Number.isSafeInteger) })),
      };
    });
    const keys = [...new Set(tasks.flatMap((t) => t.logs.map((l) => l.key)))];

    const result = await db.$transaction(
      async (tx) => {
        await lockImport(tx, team.teamCode);
        const known = new Map<string, number>();
        if (keys.length > 0) {
          const rows = await tx.$queryRaw<Array<{ k: string; worker: string; taskId: bigint | number }>>`
            SELECT SUBSTRING(W.sourceRef, 15, 14) AS k, W.workerUserId AS worker, W.taskId
            FROM dbo.DuksanPortal_WorkLog W
            INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
            WHERE T.teamCode = ${team.teamCode} AND W.sourceRef LIKE N'엑셀#%'
              AND SUBSTRING(W.sourceRef, 15, 14) IN (${Prisma.join(keys)})
          `;
          for (const r of rows) known.set(`${r.k}|${r.worker.trim().toLowerCase()}`, Number(r.taskId));
        }

        let created = 0;
        let replaced = 0;
        let skipped = 0;
        for (const t of tasks) {
          for (const r of t.replaces) {
            const n =
              r.logIds.length === 0
                ? 0
                : await tx.$executeRaw`
                    UPDATE dbo.DuksanPortal_WorkLog
                    SET content = ${r.c.content},
                        workDate = CAST(${r.c.workDate} AS DATE),
                        sourceRef = CONCAT(LEFT(sourceRef, 14), ${`${r.key}#${r.at}`}),
                        updatedBy = ${actor},
                        updatedAt = GETDATE()
                    WHERE logId IN (${Prisma.join(r.logIds)}) AND revNo = 1 AND isDeleted = 0 AND sourceRef LIKE N'엑셀#%'
                      AND taskId IN (SELECT taskId FROM dbo.DuksanPortal_WorkTask WHERE teamCode = ${team.teamCode})
                  `;
            if (Number(n) > 0) replaced += 1;
            else skipped += 1;
          }

          let taskId = t.taskId;
          const fresh = t.logs.flatMap((l) =>
            l.workers.flatMap((worker) => {
              const at = known.get(`${l.key}|${worker.toLowerCase()}`);
              if (at === undefined) return [{ ...l, worker }];
              taskId ??= at;
              skipped += 1;
              return [];
            })
          );
          if (fresh.length === 0) continue;
          const first = fresh.reduce((m, l) => (l.c.workDate < m ? l.c.workDate : m), fresh[0].c.workDate);
          const last = fresh.reduce((m, l) => (l.c.workDate > m ? l.c.workDate : m), fresh[0].c.workDate);
          const info = fresh[fresh.length - 1].c;
          if (taskId === null) {
            const rows = await tx.$queryRaw<Array<{ taskId: bigint | number }>>`
              INSERT INTO dbo.DuksanPortal_WorkTask
                (teamCode, title, categoryCode, status, ownerUserId, receivedDate, closedDate, sourceRef, createdBy, updatedBy)
              OUTPUT INSERTED.taskId
              VALUES
                (${team.teamCode}, ${info.title}, ${info.categoryCode}, ${info.status}, ${t.ownerUserId}, CAST(${first} AS DATE),
                 CAST(${info.status === "완료" ? last : null} AS DATE), ${`엑셀#${batch}`}, ${actor}, ${actor})
            `;
            taskId = Number(rows[0]?.taskId);
            if (!Number.isSafeInteger(taskId)) throw new Error("업무 번호를 받지 못했습니다.");
            if (info.requesters.length > 0) await replaceRequesters(tx, taskId, info.requesters);
          } else {
            const n = await tx.$executeRaw`
              UPDATE dbo.DuksanPortal_WorkTask
              SET closedDate = CASE WHEN status = N'완료' AND (closedDate IS NULL OR closedDate < CAST(${last} AS DATE)) THEN CAST(${last} AS DATE) ELSE closedDate END
              WHERE taskId = ${taskId} AND teamCode = ${team.teamCode}
            `;
            if (Number(n) !== 1) throw new WorkLogInputError("이어 붙일 업무가 없어졌습니다. 파일을 다시 읽어 주세요.");
          }
          for (const l of fresh) {
            await tx.$executeRaw`
              INSERT INTO dbo.DuksanPortal_WorkLog
                (taskId, workDate, workerUserId, content, workMinutes, reviewerUserId, sourceRef, createdBy, updatedBy)
              VALUES
                (${taskId}, CAST(${l.c.workDate} AS DATE), ${l.worker}, ${l.c.content}, ${l.c.workMinutes}, ${l.c.reviewerUserId},
                 ${logSource(batch, l.key, l.at)}, ${actor}, ${actor})
            `;
            created += 1;
          }
        }
        return { created, replaced, skipped };
      },
      { maxWait: 10_000, timeout: 180_000 }
    );
    return { success: true, ...result };
  } catch (err) {
    return toFailure(err, "엑셀 일지 올리기");
  }
}

/**
 * 엑셀의 처리예정과 장기미결과제를 넣습니다.
 * - 제목이 같은 진행 중 업무나 엑셀에서 올린 지난 업무가 있으면 새로 만들지 않고 그 업무를 목록에 올립니다. 그동안 쓴 일지가 이력으로 이어집니다.
 */
export async function importWorkbookTodos(input: {
  batch: string;
  todos: WorkImportTodo[];
  today: string;
}): Promise<WorkLogResult<{ created: number; linked: number; replaced: number; skipped: number }>> {
  try {
    const batch = cleanBatch(input?.batch);
    const raw = Array.isArray(input?.todos) ? input.todos : [];
    if (raw.length === 0) throw new WorkLogInputError("올릴 업무가 없습니다.");
    if (raw.length > WORK_BULK_MAX) throw new WorkLogInputError(`한 번에 ${WORK_BULK_MAX}건까지 올릴 수 있습니다.`);
    if (!isIsoDate(input.today)) throw new WorkLogInputError("날짜를 확인해 주세요.");
    const { db, actor, team } = await resolveWorkTeamContext();
    const ref = await loadTodoRef(db, team);
    const todos = raw.map((t) => {
      const id = cleanImportKey(t.key, t.at);
      try {
        const row = cleanTodo({ ...t.row, title: t.row?.title ?? "" }, ref);
        if (row.status === "완료") throw new WorkLogInputError("이미 끝낸 업무입니다.");
        rejectSecrets([row.title, row.plan, row.solution], false);
        return { ...id, taskId: t.taskId === null ? null : Number(t.taskId), row };
      } catch (err) {
        if (err instanceof WorkLogInputError) throw new WorkLogInputError(`${id.at}행: ${err.message}`);
        throw err;
      }
    });

    const result = await db.$transaction(
      async (tx) => {
        await lockImport(tx, team.teamCode);
        const saved = await tx.$queryRaw<
          Array<{ taskId: bigint | number; title: string; planText: string | null; status: string; sourceRef: string | null; isTodo: number }>
        >`
          SELECT T.taskId, T.title, T.actionPlan AS planText, T.status, T.sourceRef,
                 CASE WHEN ${IS_TODO} OR T.isLongTerm = 1 THEN 1 ELSE 0 END AS isTodo
          FROM dbo.DuksanPortal_WorkTask T
          WHERE T.teamCode = ${team.teamCode} AND (T.status <> N'완료' OR T.sourceRef LIKE N'처리예정#%' OR T.sourceRef LIKE N'엑셀#%')
          ORDER BY T.taskId ASC
        `;
        const keys = new Set(saved.filter((t) => t.sourceRef?.startsWith(`${TODO_SOURCE}#`)).map((t) => t.sourceRef!.slice(16, 30)));
        const listed = saved.filter((t) => Number(t.isTodo) === 1 && t.status !== "완료").map((t) => ({ title: t.title, plan: t.planText ?? "" }));
        const linkable = new Map(saved.filter((t) => Number(t.isTodo) === 0).map((t) => [normalizeKey(t.title), t]));

        const count = { created: 0, linked: 0, replaced: 0, skipped: 0 };
        for (const { key, at, taskId, row } of todos) {
          if (keys.has(key) || (taskId === null && listed.some((t) => sameTodo(t, row)))) {
            count.skipped += 1;
            continue;
          }
          keys.add(key);
          listed.push({ title: row.title ?? "", plan: row.plan ?? "" });
          const source = todoSource(batch, key, at);
          const past = taskId === null ? linkable.get(normalizeKey(row.title)) : undefined;
          const target = taskId ?? (past ? Number(past.taskId) : null);
          if (target !== null) {
            linkable.delete(normalizeKey(row.title));
            // 엑셀에 비어 있는 칸은 그 업무에 이미 있는 값을 그대로 둡니다.
            const { requesters, ...filled } = Object.fromEntries(
              Object.entries(row).filter(([, v]) => v !== null && v !== undefined && v !== "")
            ) as WorkTodoPatch;
            if (past && past.status !== "완료") delete filled.status;
            await applyTaskChanges(
              tx,
              target,
              team.teamCode,
              { ...filled, ...(requesters && requesters.length > 0 ? { requesters } : {}) },
              input.today,
              actor,
              "엑셀 파일 올리기"
            );
            // 올리면서 바꾼 것은 사람이 고친 것으로 보지 않도록 만든 시각을 맞춥니다. 전에 올린 묶음 번호는 그대로 둡니다.
            await tx.$executeRaw`
              UPDATE dbo.DuksanPortal_WorkTask
              SET sourceRef = CASE WHEN sourceRef LIKE N'처리예정#%' THEN CONCAT(LEFT(sourceRef, 16), ${`${key}#${at}`}) ELSE ${source} END,
                  createdAt = updatedAt
              WHERE taskId = ${target} AND teamCode = ${team.teamCode}
            `;
            count[past ? "linked" : "replaced"] += 1;
            continue;
          }
          const inserted = await tx.$queryRaw<Array<{ taskId: bigint | number }>>`
            INSERT INTO dbo.DuksanPortal_WorkTask
              (teamCode, title, categoryCode, status, priority, difficulty, actionPlan, solutionText, isLongTerm, ownerUserId,
               receivedDate, followUpDate, sourceRef, createdBy, updatedBy)
            OUTPUT INSERTED.taskId
            VALUES
              (${team.teamCode}, ${row.title}, ${row.categoryCode ?? null}, ${row.status ?? "대기"}, ${row.priority ?? null},
               ${row.difficulty ?? null}, ${row.plan || null}, ${row.solution || null}, ${row.isLong ? 1 : 0}, ${row.ownerUserId ?? null},
               CAST(${row.receivedDate ?? null} AS DATE), CAST(${row.followUpDate ?? null} AS DATE), ${source}, ${actor}, ${actor})
          `;
          const id = Number(inserted[0]?.taskId);
          if (!Number.isSafeInteger(id)) throw new Error("업무 번호를 받지 못했습니다.");
          if (row.requesters && row.requesters.length > 0) await replaceRequesters(tx, id, row.requesters);
          count.created += 1;
        }
        return count;
      },
      { maxWait: 10_000, timeout: 180_000 }
    );
    return { success: true, ...result };
  } catch (err) {
    return toFailure(err, "엑셀 업무 올리기");
  }
}

/** 한 번 올린 묶음을 지웁니다. 올린 뒤 웹에서 고친 일지와 업무, 새 일지가 붙은 업무는 남깁니다. */
export async function undoWorkImport(input: { batch: string }): Promise<WorkLogResult<{ logs: number; tasks: number; kept: number }>> {
  try {
    const batch = cleanBatch(input?.batch);
    const { db, userId, actor, team } = await resolveWorkTeamContext();
    const logs = `엑셀#${batch}#%`;
    const todos = `${TODO_SOURCE}#${batch}#%`;
    const inTeam = Prisma.sql`taskId IN (SELECT taskId FROM dbo.DuksanPortal_WorkTask WHERE teamCode = ${team.teamCode})`;
    const result = await db.$transaction(
      async (tx) => {
        await lockImport(tx, team.teamCode);
        const owners = await tx.$queryRaw<Array<{ createdBy: string | null }>>`
          SELECT createdBy FROM dbo.DuksanPortal_WorkLog WHERE sourceRef LIKE ${logs} AND ${inTeam}
          UNION
          SELECT createdBy FROM dbo.DuksanPortal_WorkTask WHERE teamCode = ${team.teamCode} AND sourceRef LIKE ${todos}
        `;
        if (owners.length === 0) throw new WorkLogInputError("이미 되돌렸거나 없는 올리기입니다. 새로고침해 주세요.");
        const mine = owners.some((o) => o.createdBy === actor || (o.createdBy ?? "").endsWith(`(${userId})`));
        if (!mine && !team.isAdmin) throw new WorkLogInputError("올린 사람만 되돌릴 수 있습니다.");

        const removedLogs = await tx.$executeRaw`
          DELETE FROM dbo.DuksanPortal_WorkLog
          WHERE sourceRef LIKE ${logs} AND (revNo = 1 OR isDeleted = 1) AND ${inTeam}
        `;
        // 일지에서 만든 업무는 일지가 모두 없어지면 어디에도 보이지 않으므로 함께 지웁니다.
        const removedTasks = await tx.$executeRaw`
          DELETE FROM dbo.DuksanPortal_WorkTask
          WHERE teamCode = ${team.teamCode}
            AND (sourceRef LIKE N'엑셀#%' OR (sourceRef LIKE ${todos} AND DATEDIFF(SECOND, createdAt, updatedAt) <= 2))
            AND taskId NOT IN (SELECT taskId FROM dbo.DuksanPortal_WorkLog)
        `;
        const [left] = await tx.$queryRaw<Array<{ n: number }>>`
          SELECT
            (SELECT COUNT(*) FROM dbo.DuksanPortal_WorkLog WHERE sourceRef LIKE ${logs} AND ${inTeam})
            + (SELECT COUNT(*) FROM dbo.DuksanPortal_WorkTask WHERE teamCode = ${team.teamCode} AND sourceRef LIKE ${todos}) AS n
        `;
        const count = { logs: Number(removedLogs), tasks: Number(removedTasks), kept: Number(left?.n ?? 0) };
        await writeChangeLog(tx, {
          targetId: `엑셀 올리기 ${batch}`,
          fieldName: "올리기 되돌림",
          before: `일지 ${count.logs}건, 업무 ${count.tasks}건`,
          after: count.kept > 0 ? `고친 자료 ${count.kept}건 남김` : null,
          actor,
          reason: "엑셀 파일 올리기 되돌리기",
        });
        return count;
      },
      { maxWait: 10_000, timeout: 180_000 }
    );
    return { success: true, ...result };
  } catch (err) {
    return toFailure(err, "되돌리기");
  }
}
