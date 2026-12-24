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
  isIsoDate,
  isWorkStatus,
  normalizeKey,
  priorityLabel,
  rankCategoryCandidates,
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

/**
 * 전사 범용 업무일지 서버 기능 (IT_0006 및 전사 부서 확장 호환)
 * - 모든 기능은 메뉴 권한(RBAC)과 소속 부서/팀(teamCode) 컨텍스트를 서버에서 다시 확인합니다.
 * - 일지는 본인 것만 만들고 고칠 수 있습니다. 작업자는 화면 값이 아니라 로그인 세션에서 가져옵니다.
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
  requesters?: WorkRequesterDto[];
};

/** 처리예정 목록 한 행 */
export type WorkTodoDto = WorkTaskDto & {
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
  scope: "me" | "team";
}): Promise<WorkLogResult<{ board: WorkBoardDto }>> {
  try {
    if (!isIsoDate(input?.workDate)) throw new WorkLogInputError("날짜를 확인해 주세요.");
    const { db, userId, name, team } = await resolveWorkTeamContext();
    const teamScope = input.scope === "team" ? 1 : 0;

    const [members, categories, taskRows, logRows] = await Promise.all([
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
          lastWorkDate: string | null;
          lastContent: string | null;
          planText: string | null;
        }>
      >`
        SELECT TOP 100
          T.taskId, T.title, T.categoryCode, T.status, T.difficulty,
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
          AND (
            L.workDate IS NOT NULL
            OR (
              T.sourceRef IS NOT NULL
              AND (ISNULL(T.priority, 0) <> 3 OR T.followUpDate <= CAST(${input.workDate} AS DATE))
            )
          )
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
          requesters: requesters.get(Number(t.taskId)) ?? [],
        })),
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

/** 아래 조회문의 TOP 501은 이 값보다 하나 많아야 합니다(넘쳤는지 확인용). */
const GRID_ROW_LIMIT = 500;

/** 그리드용 기간 조회. 최근 날짜가 위로 옵니다. */
export async function getWorkLogGrid(input: {
  from: string;
  to: string;
  scope: "me" | "team";
}): Promise<WorkLogResult<{ rows: WorkGridRowDto[]; truncated: boolean }>> {
  try {
    if (!isIsoDate(input?.from) || !isIsoDate(input?.to) || input.from > input.to) {
      throw new WorkLogInputError("조회할 기간을 확인해 주세요.");
    }
    const { db, userId, team } = await resolveWorkTeamContext();
    const teamScope = input.scope === "team" ? 1 : 0;
    const [members, found] = await Promise.all([
      loadTeamMembers(db, team),
      db.$queryRaw<
        Array<{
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
          workMinutes: number | null;
          reviewerUserId: string | null;
          workerUserId: string;
        }>
      >`
        SELECT TOP 501
          W.logId, W.taskId, W.revNo,
          CONVERT(NVARCHAR(10), W.workDate, 23) AS workDate,
          T.title, W.content, T.categoryCode, T.status, T.difficulty,
          CONVERT(NVARCHAR(10), T.followUpDate, 23) AS followUpDate,
          W.workMinutes, W.reviewerUserId, W.workerUserId
        FROM dbo.DuksanPortal_WorkLog W
        INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
        WHERE W.isDeleted = 0 AND T.teamCode = ${team.teamCode}
          AND W.workDate BETWEEN CAST(${input.from} AS DATE) AND CAST(${input.to} AS DATE)
          AND (${teamScope} = 1 OR W.workerUserId = ${userId})
        ORDER BY W.workDate DESC, W.logId DESC
      `,
    ]);
    const logs = found.slice(0, GRID_ROW_LIMIT);
    const requesters = await loadRequesters(db, [...new Set(logs.map((l) => Number(l.taskId)))]);
    const nameById = new Map(members.map((m) => [m.userId.toLowerCase(), m.name]));
    return {
      success: true,
      truncated: found.length > GRID_ROW_LIMIT,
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
          lastWorkDate: string | null;
          lastContent: string | null;
          planText: string | null;
        }>
      >`
        SELECT TOP 600
          T.taskId, T.title, T.categoryCode, T.status, T.difficulty,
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

type TaskPatch = Pick<WorkLogPatch, "title" | "categoryCode" | "status" | "difficulty" | "followUpDate" | "requesters"> &
  Pick<WorkTodoPatch, "plan" | "priority" | "ownerUserId" | "receivedDate">;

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
      priority: number | null;
      ownerUserId: string | null;
      receivedDate: string | null;
    }>
  >`
    SELECT title, categoryCode, status, difficulty, CONVERT(NVARCHAR(10), followUpDate, 23) AS followUpDate,
           actionPlan AS planText, priority, ownerUserId, CONVERT(NVARCHAR(10), receivedDate, 23) AS receivedDate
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
    priority: patch.priority === undefined ? prevPriority : patch.priority,
    ownerUserId: patch.ownerUserId === undefined ? prev.ownerUserId : patch.ownerUserId,
    receivedDate: patch.receivedDate === undefined ? prev.receivedDate : patch.receivedDate,
  };

  const changes: Array<[label: string, before: string, after: string]> = [];
  if (prev.title !== next.title) changes.push(["제목", prev.title, next.title]);
  if ((prev.categoryCode ?? "") !== (next.categoryCode ?? "")) changes.push(["구분", prev.categoryCode ?? "", next.categoryCode ?? ""]);
  if (prev.status !== next.status) changes.push(["상태", prev.status, next.status]);
  if ((prevDiff ?? "") !== (next.difficulty ?? "")) changes.push(["난이도", String(prevDiff ?? ""), String(next.difficulty ?? "")]);
  if ((prev.followUpDate ?? "") !== (next.followUpDate ?? "")) changes.push(["후속일", prev.followUpDate ?? "", next.followUpDate ?? ""]);
  if (prevPriority !== next.priority) changes.push(["우선순위", priorityLabel(prevPriority), priorityLabel(next.priority)]);
  if ((prev.ownerUserId ?? "") !== (next.ownerUserId ?? "")) changes.push(["담당", prev.ownerUserId ?? "미정", next.ownerUserId ?? "미정"]);
  if ((prev.receivedDate ?? "") !== (next.receivedDate ?? "")) changes.push(["발생일", prev.receivedDate ?? "", next.receivedDate ?? ""]);
  if ((prev.planText ?? "") !== next.plan) {
    changes.push(["처리예정 내용", maskForHistory(prev.planText ?? "").slice(0, 300), maskForHistory(next.plan).slice(0, 300)]);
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

        const { title, categoryCode, status, difficulty, followUpDate, requesters } = p;
        await applyTaskChanges(
          tx,
          Number(prev.taskId),
          team.teamCode,
          { title, categoryCode, status, difficulty, followUpDate, requesters },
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
// 처리예정
// ============================================================================

const TODO_ROW_LIMIT = 500;

/**
 * 부서의 끝나지 않은 업무 목록. 담당이 누구든 모두 보입니다.
 * - open: 처리예정으로 등록했거나, 대기·보류이거나, 후속일을 정한 업무
 * - all: 위에 더해 일지를 쓰며 진행 중인 업무까지
 * - done: 최근 30일 안에 끝낸 처리예정 업무
 */
export async function getWorkTodos(input: {
  view: "open" | "all" | "done";
  today: string;
}): Promise<WorkLogResult<{ rows: WorkTodoDto[]; truncated: boolean }>> {
  try {
    if (!isIsoDate(input?.today)) throw new WorkLogInputError("날짜를 확인해 주세요.");
    const { db, userId, actor, team } = await resolveWorkTeamContext();
    const filter =
      input.view === "done"
        ? Prisma.sql`T.status = N'완료' AND ${IS_TODO} AND T.closedDate >= CAST(${shiftIsoDate(input.today, -30)} AS DATE)`
        : input.view === "all"
          ? Prisma.sql`T.status <> N'완료' AND (L.workDate IS NOT NULL OR ${IS_TODO})`
          : Prisma.sql`T.status <> N'완료' AND (
              ${IS_TODO}
              OR (L.workDate IS NOT NULL AND (T.status <> N'진행' OR T.followUpDate IS NOT NULL))
            )`;
    const [members, found] = await Promise.all([
      loadTeamMembers(db, team),
      // TOP은 TODO_ROW_LIMIT보다 하나 많아야 합니다(넘쳤는지 확인용).
      db.$queryRaw<
        Array<{
          taskId: bigint | number;
          title: string;
          planText: string | null;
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
          T.taskId, T.title, T.actionPlan AS planText, T.categoryCode, T.status, T.priority, T.difficulty, T.ownerUserId,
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
        ORDER BY CASE WHEN T.priority = 3 THEN 1 ELSE 0 END ASC, T.taskId DESC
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
        const logCount = Number(t.logCount ?? 0);
        return {
          taskId: Number(t.taskId),
          title: t.title,
          plan: t.planText ?? "",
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
          canEdit: isTodo || owner === null || isMine || Number(t.myLogCount ?? 0) > 0,
          canDelete: isTodo && logCount === 0 && (owner === null || isMine || t.createdBy === actor),
        };
      }),
    };
  } catch (err) {
    return toFailure(err, "처리예정 조회");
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

/** 일지 없이 할 일만 등록합니다. 제목과 내용이 같은 미완료 업무가 이미 있으면 건너뜁니다. */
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
        rejectSecrets([c.title, c.plan], input.allowSecret);
        return c;
      } catch (err) {
        if (err instanceof WorkLogInputError && rows.length > 1) throw new WorkLogInputError(`${i + 1}번째: ${err.message}`, err.code);
        throw err;
      }
    });
    const keyOf = (title: string, plan: string) => `${normalizeKey(title)}|${normalizeKey(plan)}`;

    const result = await db.$transaction(
      async (tx) => {
        const open = await tx.$queryRaw<Array<{ title: string; planText: string | null }>>`
          SELECT T.title, T.actionPlan AS planText
          FROM dbo.DuksanPortal_WorkTask T
          WHERE T.teamCode = ${team.teamCode} AND T.status <> N'완료' AND ${IS_TODO}
        `;
        const seen = new Set(open.map((t) => keyOf(t.title, t.planText ?? "")));
        let created = 0;
        for (const c of cleaned) {
          const key = keyOf(c.title ?? "", c.plan ?? "");
          if (seen.has(key)) continue;
          seen.add(key);
          const inserted = await tx.$queryRaw<Array<{ taskId: bigint | number }>>`
            INSERT INTO dbo.DuksanPortal_WorkTask
              (teamCode, title, categoryCode, status, priority, difficulty, actionPlan, ownerUserId,
               receivedDate, followUpDate, sourceRef, createdBy, updatedBy)
            OUTPUT INSERTED.taskId
            VALUES
              (${team.teamCode}, ${c.title}, ${c.categoryCode ?? null}, ${c.status ?? "대기"}, ${c.priority ?? null},
               ${c.difficulty ?? null}, ${c.plan || null}, ${c.ownerUserId ?? null},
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
    return toFailure(err, "처리예정 등록");
  }
}

/**
 * 처리예정 목록에서 바뀐 칸만 저장합니다.
 * - 처리예정으로 등록한 업무는 부서원 누구나, 그 밖의 업무는 담당자와 일지를 쓴 사람만 고칠 수 있습니다.
 * - 내용은 여러 줄이라 다른 사람이 먼저 고쳤으면(basePlan과 다르면) 덮어쓰지 않습니다.
 */
export async function patchWorkTodo(input: {
  taskId: number;
  patch: WorkTodoPatch;
  basePlan: string;
  today: string;
  allowSecret?: boolean;
}): Promise<WorkLogResult<{ taskId: number }>> {
  try {
    const { db, userId, actor, team } = await resolveWorkTeamContext();
    const taskId = Number(input?.taskId);
    if (!Number.isSafeInteger(taskId) || !isIsoDate(input.today)) throw new WorkLogInputError("업무를 다시 골라 주세요.");
    const patch = cleanTodo(input.patch ?? {}, await loadTodoRef(db, team));
    rejectSecrets([patch.title, patch.plan], input.allowSecret);

    await db.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<Array<{ planText: string | null }>>`
          SELECT T.actionPlan AS planText
          FROM dbo.DuksanPortal_WorkTask T WITH (UPDLOCK)
          WHERE T.taskId = ${taskId} AND T.teamCode = ${team.teamCode}
            AND (
              ${IS_TODO}
              OR T.ownerUserId IS NULL
              OR T.ownerUserId = ${userId}
              OR EXISTS (
                SELECT 1 FROM dbo.DuksanPortal_WorkLog M
                WHERE M.taskId = T.taskId AND M.workerUserId = ${userId} AND M.isDeleted = 0
              )
            )
        `;
        if (!rows[0]) throw new WorkLogInputError("고칠 수 없는 업무입니다. 담당자이거나 일지를 쓴 업무인지 확인해 주세요.");
        if (patch.plan !== undefined && (rows[0].planText ?? "") !== input.basePlan) {
          throw new WorkLogInputError("다른 사람이 먼저 고친 내용입니다. 새로고침한 뒤 다시 고쳐 주세요.", "CONFLICT");
        }
        await applyTaskChanges(tx, taskId, team.teamCode, patch, input.today, actor, "처리예정 목록에서 변경");
      },
      { maxWait: 10_000, timeout: 20_000 }
    );
    return { success: true, taskId };
  } catch (err) {
    return toFailure(err, "처리예정 수정");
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
          fieldName: "처리예정 삭제",
          before: maskForHistory(`${rows[0].title} | ${rows[0].planText ?? ""}`),
          after: null,
          actor,
          reason: "처리예정 목록에서 삭제",
        });
      },
      { maxWait: 10_000, timeout: 20_000 }
    );
    return { success: true, taskId };
  } catch (err) {
    return toFailure(err, "처리예정 삭제");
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
