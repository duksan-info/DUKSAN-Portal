"use server";

import {
  computeDuties,
  findSurveyGaps,
  isSurveyStatus,
  normalizeCareers,
  normalizeDuties,
  normalizeProfile,
  normalizeTasks,
  type JobCareer,
  type JobProfile,
  type JobStatus,
  type JobTask,
  type SurveyBasics,
  type SurveyContent,
  type SurveyDuty,
  type SurveyStatus,
} from "@/lib/job-survey";
import { DEFAULT_STD_HOURS, type SurveyFact } from "@/lib/hr-eval";
import {
  HrInputError,
  resolveHrContext,
  sameUser,
  toHrFailure,
  writeHrLog,
  type HrContext,
  type HrDb,
  type HrEmployee,
  type HrResult,
} from "@/lib/hr-context";
import { findSecretKinds } from "@/lib/worklog-parse";
import { Prisma } from "@/generated/prisma/client";

type Tx = Parameters<Parameters<HrDb["$transaction"]>[0]>[0];
const TX = { maxWait: 10_000, timeout: 30_000 };

// ============================================================================
// 조회용 자료
// ============================================================================

export type HrJobRow = { jobId: number; jobGroup: string; jobName: string; status: JobStatus; taskCount: number };
export type HrJobDeptRow = { jobDeptId: number; jobId: number; deptSeq: number; deptName: string; headcount: number | null };
export type HrAssignRow = {
  assignId: number;
  jobDeptId: number;
  jobId: number;
  userId: string;
  userName: string;
  positionName: string;
  reviewer1UserId: string | null;
  reviewer1Name: string;
  reviewer2UserId: string | null;
  reviewer2Name: string;
  status: SurveyStatus | null;
  isMe: boolean;
  /** 지금 내가 확인할 차례 */
  myTurn: boolean;
};
export type HrBoardDto = {
  year: number;
  me: { userId: string; name: string };
  isManager: boolean;
  isHr: boolean;
  stdHours: number;
  jobs: HrJobRow[];
  depts: HrJobDeptRow[];
  assigns: HrAssignRow[];
  /** 관리자에게만 보냅니다. */
  employees: HrEmployee[];
  /** 업무일지 화면에서 예전에 작성한 조사표 가운데 아직 옮기지 않은 것 */
  legacyCount: number;
};

function checkYear(year: unknown): number {
  const n = Number(year);
  if (!Number.isInteger(n) || n < 2020 || n > 2100) throw new HrInputError("기준연도를 확인해 주세요.");
  return n;
}
function checkId(id: unknown, label: string): number {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n <= 0) throw new HrInputError(`${label}을(를) 다시 골라 주세요.`);
  return n;
}
function requireManager(ctx: HrContext) {
  if (!ctx.isManager) throw new HrInputError("인사 담당자만 할 수 있습니다.");
}
function rejectSecrets(...texts: string[]) {
  const kinds = findSecretKinds(...texts);
  if (kinds.length > 0) throw new HrInputError(`${kinds.join(", ")}로 보이는 값이 있습니다. 지우고 다시 저장해 주세요.`, "SECRET");
}
const clip = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
function parseJson(text: string | null): unknown {
  try {
    return JSON.parse(text || "null");
  } catch {
    return null;
  }
}

type AssignRecord = {
  assignId: bigint | number;
  jobDeptId: bigint | number;
  jobId: bigint | number;
  userId: string;
  reviewer1UserId: string | null;
  reviewer2UserId: string | null;
  surveyId: bigint | number | null;
  status: string | null;
};

/** 볼 수 있는 담당 목록. 관리자는 전체, 그 밖에는 본인, 내가 확인할 사람, 같은 부서에서 같은 직무를 맡은 동료입니다. */
async function loadVisibleAssigns(ctx: HrContext, year: number): Promise<AssignRecord[]> {
  const all = ctx.isManager ? 1 : 0;
  return ctx.db.$queryRaw<AssignRecord[]>`
    SELECT A.assignId, A.jobDeptId, D.jobId, A.userId, A.reviewer1UserId, A.reviewer2UserId, S.surveyId, S.status
    FROM dbo.DuksanPortal_HR_JobAssign A
    INNER JOIN dbo.DuksanPortal_HR_JobDept D ON D.jobDeptId = A.jobDeptId
    LEFT JOIN dbo.DuksanPortal_HR_JobSurvey S ON S.assignId = A.assignId AND S.surveyYear = ${year}
    WHERE (A.isActive = 1 OR S.surveyId IS NOT NULL)
      AND (
        ${all} = 1
        OR A.userId = ${ctx.userId}
        OR A.reviewer1UserId = ${ctx.userId}
        OR A.reviewer2UserId = ${ctx.userId}
        OR EXISTS (
          SELECT 1 FROM dbo.DuksanPortal_HR_JobAssign M
          WHERE M.jobDeptId = A.jobDeptId AND M.userId = ${ctx.userId} AND M.isActive = 1
        )
      )
  `;
}

function isMyTurn(ctx: HrContext, a: Pick<AssignRecord, "userId" | "reviewer1UserId" | "reviewer2UserId" | "status">): boolean {
  if (a.status === "1차확인") return sameUser(a.reviewer1UserId, ctx.userId);
  if (a.status === "2차확인") return sameUser(a.reviewer2UserId, ctx.userId);
  return sameUser(a.userId, ctx.userId) && a.status !== "완료";
}

/** 직무 → 부서 → 사람 목록과 조사표 진행 상태 */
export async function getHrBoard(input: { year: number }): Promise<HrResult<{ board: HrBoardDto }>> {
  try {
    const year = checkYear(input?.year);
    const ctx = await resolveHrContext();
    const { db } = ctx;
    const [jobs, depts, assigns, plan, legacyCount] = await Promise.all([
      db.$queryRaw<Array<{ jobId: bigint | number; jobGroup: string; jobName: string; status: string; taskCount: number }>>`
        SELECT J.jobId, J.jobGroup, J.jobName, J.status,
               (SELECT COUNT(*) FROM dbo.DuksanPortal_HR_JobTask T WHERE T.jobId = J.jobId) AS taskCount
        FROM dbo.DuksanPortal_HR_Job J
        ORDER BY J.jobGroup, J.jobName
      `,
      db.$queryRaw<Array<{ jobDeptId: bigint | number; jobId: bigint | number; deptSeq: number; deptName: string; headcount: number | null }>>`
        SELECT jobDeptId, jobId, deptSeq, deptName, CAST(headcount AS FLOAT) AS headcount
        FROM dbo.DuksanPortal_HR_JobDept
        ORDER BY deptName
      `,
      loadVisibleAssigns(ctx, year),
      db.$queryRaw<Array<{ stdHours: number }>>`SELECT stdHours FROM dbo.DuksanPortal_HR_EvalPlan WHERE planYear = ${year}`,
      ctx.isManager ? countLegacy(db) : Promise.resolve(0),
    ]);
    const jobIds = new Set(assigns.map((a) => Number(a.jobId)));
    const deptIds = new Set(assigns.map((a) => Number(a.jobDeptId)));
    const nameOf = (id: string | null) => (id ? (ctx.employeeOf(id)?.name ?? id) : "");
    return {
      success: true,
      board: {
        year,
        me: { userId: ctx.userId, name: nameOf(ctx.userId) },
        isManager: ctx.isManager,
        isHr: ctx.isHr,
        stdHours: Number(plan[0]?.stdHours) || DEFAULT_STD_HOURS,
        jobs: jobs
          .filter((j) => ctx.isManager || jobIds.has(Number(j.jobId)))
          .map((j) => ({ ...j, jobId: Number(j.jobId), status: j.status === "확정" ? "확정" : "초안", taskCount: Number(j.taskCount) })),
        depts: depts
          .filter((d) => ctx.isManager || deptIds.has(Number(d.jobDeptId)))
          .map((d) => ({
            jobDeptId: Number(d.jobDeptId),
            jobId: Number(d.jobId),
            deptSeq: Number(d.deptSeq),
            deptName: d.deptName,
            headcount: d.headcount === null ? null : Number(d.headcount),
          })),
        assigns: assigns
          .map((a) => ({
            assignId: Number(a.assignId),
            jobDeptId: Number(a.jobDeptId),
            jobId: Number(a.jobId),
            userId: a.userId,
            userName: nameOf(a.userId),
            positionName: ctx.employeeOf(a.userId)?.positionName ?? "",
            reviewer1UserId: a.reviewer1UserId,
            reviewer1Name: nameOf(a.reviewer1UserId),
            reviewer2UserId: a.reviewer2UserId,
            reviewer2Name: nameOf(a.reviewer2UserId),
            status: isSurveyStatus(a.status) ? a.status : null,
            isMe: sameUser(a.userId, ctx.userId),
            myTurn: isMyTurn(ctx, a),
          }))
          .sort((a, b) => a.userName.localeCompare(b.userName, "ko")),
        employees: ctx.isManager ? ctx.employees : [],
        legacyCount,
      },
    };
  } catch (err) {
    return toHrFailure(err, "직무 목록 조회");
  }
}

async function loadDuties(db: HrDb | Tx, surveyIds: readonly number[]): Promise<Map<number, SurveyDuty[]>> {
  const map = new Map<number, SurveyDuty[]>();
  for (let i = 0; i < surveyIds.length; i += 1000) {
    const rows = await db.$queryRaw<
      Array<{
        surveyId: bigint | number;
        taskId: bigint | number | null;
        unitWork: string;
        processDesc: string;
        approverRank: string | null;
        difficulty: number | null;
        proficiency: number | null;
        freqPeriod: string;
        freqCount: number;
        durationValue: number;
        durationUnit: string;
      }>
    >`
      SELECT surveyId, taskId, unitWork, processDesc, approverRank, difficulty, proficiency, freqPeriod,
             CAST(freqCount AS FLOAT) AS freqCount, CAST(durationValue AS FLOAT) AS durationValue, durationUnit
      FROM dbo.DuksanPortal_HR_JobSurveyDuty
      WHERE surveyId IN (${Prisma.join(surveyIds.slice(i, i + 1000))})
      ORDER BY surveyId, sortOrder
    `;
    for (const r of rows) {
      const id = Number(r.surveyId);
      const [duty] = normalizeDuties([{ ...r, taskId: r.taskId === null ? null : Number(r.taskId) }]);
      if (duty) map.set(id, [...(map.get(id) ?? []), duty]);
    }
  }
  return map;
}

/** 분석에 쓰는 자료. 볼 수 있는 사람의 조사표만 담습니다. */
export async function getHrFacts(input: { year: number }): Promise<HrResult<{ facts: SurveyFact[]; tasks: Record<number, JobTask[]> }>> {
  try {
    const year = checkYear(input?.year);
    const ctx = await resolveHrContext();
    const assigns = await loadVisibleAssigns(ctx, year);
    const [duties, tasks] = await Promise.all([
      loadDuties(
        ctx.db,
        assigns.filter((a) => a.surveyId !== null).map((a) => Number(a.surveyId))
      ),
      loadTasks(ctx.db, [...new Set(assigns.map((a) => Number(a.jobId)))]),
    ]);
    return {
      success: true,
      tasks: Object.fromEntries(tasks),
      facts: assigns.map((a) => ({
        assignId: Number(a.assignId),
        jobId: Number(a.jobId),
        jobDeptId: Number(a.jobDeptId),
        userId: a.userId,
        status: isSurveyStatus(a.status) ? a.status : null,
        duties: computeDuties(duties.get(Number(a.surveyId ?? 0)) ?? []),
      })),
    };
  } catch (err) {
    return toHrFailure(err, "직무 분석 조회");
  }
}

// ============================================================================
// 1. 직무 (기준서)
// ============================================================================

export type HrJobDto = JobProfile & {
  jobId: number;
  jobGroup: string;
  jobName: string;
  status: JobStatus;
  tasks: JobTask[];
  revNo: number;
};

async function loadTasks(db: HrDb | Tx, jobIds: readonly number[]): Promise<Map<number, JobTask[]>> {
  const map = new Map<number, JobTask[]>();
  if (jobIds.length === 0) return map;
  const rows = await db.$queryRaw<
    Array<{ taskId: bigint | number; jobId: bigint | number; unitWork: string; processDesc: string; difficulty: number; proficiency: number }>
  >`
    SELECT taskId, jobId, unitWork, processDesc, difficulty, proficiency
    FROM dbo.DuksanPortal_HR_JobTask
    WHERE jobId IN (${Prisma.join([...jobIds])})
    ORDER BY jobId, sortOrder
  `;
  for (const r of rows) {
    const id = Number(r.jobId);
    map.set(id, [...(map.get(id) ?? []), ...normalizeTasks([{ ...r, taskId: Number(r.taskId) }])]);
  }
  return map;
}

async function loadJob(db: HrDb | Tx, jobId: number): Promise<HrJobDto | null> {
  const [rows, tasks] = await Promise.all([
    db.$queryRaw<
      Array<{ jobGroup: string; jobName: string; status: string; overview: string | null; purposesJson: string; specJson: string; revNo: number }>
    >`
      SELECT jobGroup, jobName, status, overview, purposesJson, specJson, revNo
      FROM dbo.DuksanPortal_HR_Job WHERE jobId = ${jobId}
    `,
    loadTasks(db, [jobId]),
  ]);
  const r = rows[0];
  if (!r) return null;
  return {
    jobId,
    jobGroup: r.jobGroup,
    jobName: r.jobName,
    status: r.status === "확정" ? "확정" : "초안",
    revNo: Number(r.revNo),
    tasks: tasks.get(jobId) ?? [],
    ...normalizeProfile({ overview: r.overview, purposes: parseJson(r.purposesJson), spec: parseJson(r.specJson) }),
  };
}

export async function getHrJob(input: { jobId: number }): Promise<HrResult<{ job: HrJobDto }>> {
  try {
    const ctx = await resolveHrContext();
    const job = await loadJob(ctx.db, checkId(input?.jobId, "직무"));
    if (!job) throw new HrInputError("직무를 찾을 수 없습니다.");
    return { success: true, job };
  } catch (err) {
    return toHrFailure(err, "직무 기준서 조회");
  }
}

export type SaveHrJobInput = Omit<HrJobDto, "jobId"> & { jobId: number | null };

async function saveJob(tx: Tx, input: SaveHrJobInput, actor: string): Promise<number> {
  const jobName = clip(input.jobName, 100);
  const jobGroup = clip(input.jobGroup, 60);
  if (!jobName) throw new HrInputError("직무명을 적어 주세요.");
  const status: JobStatus = input.status === "확정" ? "확정" : "초안";
  const profile = normalizeProfile(input);
  const tasks = normalizeTasks(input.tasks);
  const half = tasks.findIndex((t) => !t.unitWork || !t.processDesc);
  if (half >= 0) throw new HrInputError(`기준 업무 ${half + 1}번째 줄의 단위업무와 세부업무를 모두 적어 주세요.`);
  if (status === "확정" && (tasks.length === 0 || !profile.overview)) {
    throw new HrInputError("확정하려면 직무개요와 기준 업무를 먼저 적어 주세요.");
  }
  rejectSecrets(profile.overview, profile.spec.knowledge, profile.spec.training, profile.spec.skills, ...tasks.map((t) => t.processDesc));

  const same = await tx.$queryRaw<Array<{ jobId: bigint | number }>>`
    SELECT jobId FROM dbo.DuksanPortal_HR_Job WITH (UPDLOCK, HOLDLOCK) WHERE jobName = ${jobName}
  `;
  if (same[0] && Number(same[0].jobId) !== input.jobId) throw new HrInputError(`'${jobName}' 직무가 이미 있습니다.`);

  const purposes = JSON.stringify(profile.purposes);
  const spec = JSON.stringify(profile.spec);
  let jobId = input.jobId ?? 0;
  if (!jobId) {
    const inserted = await tx.$queryRaw<Array<{ jobId: bigint | number }>>`
      INSERT INTO dbo.DuksanPortal_HR_Job (jobGroup, jobName, status, overview, purposesJson, specJson, createdBy, updatedBy)
      OUTPUT INSERTED.jobId
      VALUES (${jobGroup}, ${jobName}, ${status}, ${profile.overview || null}, ${purposes}, ${spec}, ${actor}, ${actor})
    `;
    jobId = Number(inserted[0]?.jobId);
    if (!Number.isSafeInteger(jobId) || jobId <= 0) throw new Error("직무 번호를 받지 못했습니다.");
  } else {
    const updated = await tx.$executeRaw`
      UPDATE dbo.DuksanPortal_HR_Job
      SET jobGroup = ${jobGroup}, jobName = ${jobName}, status = ${status}, overview = ${profile.overview || null},
          purposesJson = ${purposes}, specJson = ${spec}, revNo = revNo + 1, updatedBy = ${actor}, updatedAt = GETDATE()
      WHERE jobId = ${jobId} AND revNo = ${Number(input.revNo)}
    `;
    if (updated !== 1) throw new HrInputError("다른 사람이 먼저 고친 기준서입니다. 새로고침한 뒤 다시 고쳐 주세요.", "CONFLICT");
  }

  // 조사표가 기준 업무 번호를 가리키므로 있던 줄은 번호를 지키며 고칩니다.
  const existing = new Set(((await loadTasks(tx, [jobId])).get(jobId) ?? []).map((t) => t.taskId));
  const kept = new Set<number>();
  for (const [i, t] of tasks.entries()) {
    if (t.taskId !== null && existing.has(t.taskId) && !kept.has(t.taskId)) {
      kept.add(t.taskId);
      await tx.$executeRaw`
        UPDATE dbo.DuksanPortal_HR_JobTask
        SET sortOrder = ${i + 1}, unitWork = ${t.unitWork}, processDesc = ${t.processDesc}, difficulty = ${t.difficulty}, proficiency = ${t.proficiency}
        WHERE taskId = ${t.taskId} AND jobId = ${jobId}
      `;
    } else {
      await tx.$executeRaw`
        INSERT INTO dbo.DuksanPortal_HR_JobTask (jobId, sortOrder, unitWork, processDesc, difficulty, proficiency)
        VALUES (${jobId}, ${i + 1}, ${t.unitWork}, ${t.processDesc}, ${t.difficulty}, ${t.proficiency})
      `;
    }
  }
  for (const taskId of existing) {
    if (taskId === null || kept.has(taskId)) continue;
    await tx.$executeRaw`UPDATE dbo.DuksanPortal_HR_JobSurveyDuty SET taskId = NULL WHERE taskId = ${taskId}`;
    await tx.$executeRaw`DELETE FROM dbo.DuksanPortal_HR_JobTask WHERE taskId = ${taskId} AND jobId = ${jobId}`;
  }
  await writeHrLog(tx, {
    target: "직무",
    targetId: jobId,
    action: input.jobId ? "기준서 수정" : "직무 추가",
    detail: `${jobGroup} | ${jobName} | ${status} | 기준 업무 ${tasks.length}건`,
    actor,
  });
  return jobId;
}

export async function saveHrJob(input: SaveHrJobInput): Promise<HrResult<{ jobId: number }>> {
  try {
    const ctx = await resolveHrContext();
    requireManager(ctx);
    const jobId = await ctx.db.$transaction((tx) => saveJob(tx, input, ctx.actor), TX);
    return { success: true, jobId };
  } catch (err) {
    return toHrFailure(err, "직무 기준서 저장");
  }
}

/** 부서가 배치되지 않은 직무만 지웁니다. */
export async function deleteHrJob(input: { jobId: number }): Promise<HrResult<object>> {
  try {
    const ctx = await resolveHrContext();
    requireManager(ctx);
    const jobId = checkId(input?.jobId, "직무");
    await ctx.db.$transaction(async (tx) => {
      const removed = await tx.$executeRaw`
        DELETE FROM dbo.DuksanPortal_HR_Job
        WHERE jobId = ${jobId} AND NOT EXISTS (SELECT 1 FROM dbo.DuksanPortal_HR_JobDept D WHERE D.jobId = ${jobId})
      `;
      if (removed !== 1) throw new HrInputError("부서가 배치된 직무는 지울 수 없습니다. 부서를 먼저 빼 주세요.");
      await writeHrLog(tx, { target: "직무", targetId: jobId, action: "직무 삭제", actor: ctx.actor });
    }, TX);
    return { success: true };
  } catch (err) {
    return toHrFailure(err, "직무 삭제");
  }
}

// ============================================================================
// 2. 부서 배치
// ============================================================================

async function ensureJobDept(tx: Tx, ctx: HrContext, jobId: number, deptSeq: number): Promise<number> {
  const deptName = ctx.employees.find((e) => e.deptSeq === deptSeq)?.deptName;
  if (!deptName) throw new HrInputError("부서를 다시 골라 주세요.");
  const found = await tx.$queryRaw<Array<{ jobDeptId: bigint | number }>>`
    SELECT jobDeptId FROM dbo.DuksanPortal_HR_JobDept WITH (UPDLOCK, HOLDLOCK) WHERE jobId = ${jobId} AND deptSeq = ${deptSeq}
  `;
  if (found[0]) return Number(found[0].jobDeptId);
  const inserted = await tx.$queryRaw<Array<{ jobDeptId: bigint | number }>>`
    INSERT INTO dbo.DuksanPortal_HR_JobDept (jobId, deptSeq, deptName, createdBy)
    OUTPUT INSERTED.jobDeptId
    VALUES (${jobId}, ${deptSeq}, ${deptName}, ${ctx.actor})
  `;
  const jobDeptId = Number(inserted[0]?.jobDeptId);
  await writeHrLog(tx, { target: "부서", targetId: jobDeptId, action: "부서 배치", detail: deptName, actor: ctx.actor });
  return jobDeptId;
}

export async function addHrJobDept(input: { jobId: number; deptSeq: number }): Promise<HrResult<{ jobDeptId: number }>> {
  try {
    const ctx = await resolveHrContext();
    requireManager(ctx);
    const jobId = checkId(input?.jobId, "직무");
    const deptSeq = checkId(input?.deptSeq, "부서");
    const jobDeptId = await ctx.db.$transaction((tx) => ensureJobDept(tx, ctx, jobId, deptSeq), TX);
    return { success: true, jobDeptId };
  } catch (err) {
    return toHrFailure(err, "부서 배치");
  }
}

export async function setHrHeadcount(input: { jobDeptId: number; headcount: number | null }): Promise<HrResult<object>> {
  try {
    const ctx = await resolveHrContext();
    requireManager(ctx);
    const jobDeptId = checkId(input?.jobDeptId, "부서");
    const n = input.headcount === null ? null : Number(input.headcount);
    if (n !== null && (!Number.isFinite(n) || n < 0 || n > 9999)) throw new HrInputError("정원을 숫자로 적어 주세요.");
    await ctx.db.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE dbo.DuksanPortal_HR_JobDept SET headcount = ${n} WHERE jobDeptId = ${jobDeptId}`;
      await writeHrLog(tx, { target: "부서", targetId: jobDeptId, action: "정원 변경", detail: n === null ? "비움" : `${n}명`, actor: ctx.actor });
    }, TX);
    return { success: true };
  } catch (err) {
    return toHrFailure(err, "정원 저장");
  }
}

export async function removeHrJobDept(input: { jobDeptId: number }): Promise<HrResult<object>> {
  try {
    const ctx = await resolveHrContext();
    requireManager(ctx);
    const jobDeptId = checkId(input?.jobDeptId, "부서");
    await ctx.db.$transaction(async (tx) => {
      const removed = await tx.$executeRaw`
        DELETE FROM dbo.DuksanPortal_HR_JobDept
        WHERE jobDeptId = ${jobDeptId} AND NOT EXISTS (SELECT 1 FROM dbo.DuksanPortal_HR_JobAssign A WHERE A.jobDeptId = ${jobDeptId})
      `;
      if (removed !== 1) throw new HrInputError("담당자가 있거나 조사표가 남아 있는 부서는 뺄 수 없습니다.");
      await writeHrLog(tx, { target: "부서", targetId: jobDeptId, action: "부서 빼기", actor: ctx.actor });
    }, TX);
    return { success: true };
  } catch (err) {
    return toHrFailure(err, "부서 빼기");
  }
}

// ============================================================================
// 3. 사람 배정
// ============================================================================

function checkReviewers(ctx: HrContext, userId: string, r1: string | null, r2: string | null): [string | null, string | null] {
  const resolve = (id: string | null, label: string) => {
    if (!id) return null;
    const e = ctx.employeeOf(id);
    if (!e) throw new HrInputError(`${label}를 사원 목록에서 다시 골라 주세요.`);
    if (sameUser(e.userId, userId)) throw new HrInputError(`${ctx.employeeOf(userId)?.name ?? userId}님을 본인의 확인자로 정할 수 없습니다.`);
    return e.userId;
  };
  const a = resolve(r1, "1차 확인자");
  const b = resolve(r2, "2차 확인자");
  if (a && b && sameUser(a, b)) throw new HrInputError("1차와 2차 확인자는 다른 사람이어야 합니다.");
  return [a, b];
}

async function ensureAssign(tx: Tx, ctx: HrContext, jobDeptId: number, userId: string): Promise<number> {
  const e = ctx.employeeOf(userId);
  if (!e) throw new HrInputError("사람을 사원 목록에서 다시 골라 주세요.");
  const found = await tx.$queryRaw<Array<{ assignId: bigint | number; isActive: boolean }>>`
    SELECT assignId, isActive FROM dbo.DuksanPortal_HR_JobAssign WITH (UPDLOCK, HOLDLOCK)
    WHERE jobDeptId = ${jobDeptId} AND userId = ${e.userId}
  `;
  if (found[0]) {
    await tx.$executeRaw`
      UPDATE dbo.DuksanPortal_HR_JobAssign SET isActive = 1, updatedBy = ${ctx.actor}, updatedAt = GETDATE()
      WHERE assignId = ${Number(found[0].assignId)}
    `;
    return Number(found[0].assignId);
  }
  const inserted = await tx.$queryRaw<Array<{ assignId: bigint | number }>>`
    INSERT INTO dbo.DuksanPortal_HR_JobAssign (jobDeptId, userId, createdBy, updatedBy)
    OUTPUT INSERTED.assignId
    VALUES (${jobDeptId}, ${e.userId}, ${ctx.actor}, ${ctx.actor})
  `;
  const assignId = Number(inserted[0]?.assignId);
  await writeHrLog(tx, { target: "담당", targetId: assignId, action: "담당자 배정", detail: `${e.deptName} ${e.name}`, actor: ctx.actor });
  return assignId;
}

export async function addHrAssigns(input: { jobDeptId: number; userIds: string[] }): Promise<HrResult<object>> {
  try {
    const ctx = await resolveHrContext();
    requireManager(ctx);
    const jobDeptId = checkId(input?.jobDeptId, "부서");
    const userIds = [...new Set(input.userIds ?? [])].slice(0, 200);
    if (userIds.length === 0) throw new HrInputError("담당자를 골라 주세요.");
    await ctx.db.$transaction(async (tx) => {
      for (const id of userIds) await ensureAssign(tx, ctx, jobDeptId, id);
    }, TX);
    return { success: true };
  } catch (err) {
    return toHrFailure(err, "담당자 배정");
  }
}

/** 확인자를 정합니다. 넘기지 않은 쪽은 그대로 두고 null이면 비웁니다. 여러 사람에게 한꺼번에 적용할 때 본인은 건너뜁니다. */
export async function setHrReviewers(input: {
  assignIds: number[];
  reviewer1UserId?: string | null;
  reviewer2UserId?: string | null;
}): Promise<HrResult<{ skipped: string[] }>> {
  try {
    const ctx = await resolveHrContext();
    requireManager(ctx);
    const ids = [...new Set(input?.assignIds ?? [])].map((id) => checkId(id, "담당자"));
    if (ids.length === 0) throw new HrInputError("담당자를 골라 주세요.");
    const skipped = await ctx.db.$transaction(async (tx) => {
      const out: string[] = [];
      for (const assignId of ids) {
        const rows = await tx.$queryRaw<Array<{ userId: string; reviewer1UserId: string | null; reviewer2UserId: string | null }>>`
          SELECT userId, reviewer1UserId, reviewer2UserId FROM dbo.DuksanPortal_HR_JobAssign WITH (UPDLOCK) WHERE assignId = ${assignId}
        `;
        const userId = rows[0]?.userId;
        if (!userId) throw new HrInputError("담당자를 찾을 수 없습니다.");
        if (ids.length > 1 && (sameUser(userId, input.reviewer1UserId) || sameUser(userId, input.reviewer2UserId))) {
          out.push(ctx.employeeOf(userId)?.name ?? userId);
          continue;
        }
        const [r1, r2] = checkReviewers(
          ctx,
          userId,
          input.reviewer1UserId === undefined ? rows[0].reviewer1UserId : input.reviewer1UserId,
          input.reviewer2UserId === undefined ? rows[0].reviewer2UserId : input.reviewer2UserId
        );
        await tx.$executeRaw`
          UPDATE dbo.DuksanPortal_HR_JobAssign
          SET reviewer1UserId = ${r1}, reviewer2UserId = ${r2}, updatedBy = ${ctx.actor}, updatedAt = GETDATE()
          WHERE assignId = ${assignId}
        `;
        await writeHrLog(tx, { target: "담당", targetId: assignId, action: "확인자 지정", detail: `1차 ${r1 ?? "없음"}, 2차 ${r2 ?? "없음"}`, actor: ctx.actor });
      }
      return out;
    }, TX);
    return { success: true, skipped };
  } catch (err) {
    return toHrFailure(err, "확인자 저장");
  }
}

/** 담당에서 뺍니다. 조사표가 있으면 기록은 남기고 배정만 끝냅니다. */
export async function removeHrAssign(input: { assignId: number }): Promise<HrResult<object>> {
  try {
    const ctx = await resolveHrContext();
    requireManager(ctx);
    const assignId = checkId(input?.assignId, "담당자");
    await ctx.db.$transaction(async (tx) => {
      const removed = await tx.$executeRaw`
        DELETE FROM dbo.DuksanPortal_HR_JobAssign
        WHERE assignId = ${assignId} AND NOT EXISTS (SELECT 1 FROM dbo.DuksanPortal_HR_JobSurvey S WHERE S.assignId = ${assignId})
      `;
      if (removed !== 1) {
        await tx.$executeRaw`
          UPDATE dbo.DuksanPortal_HR_JobAssign SET isActive = 0, updatedBy = ${ctx.actor}, updatedAt = GETDATE() WHERE assignId = ${assignId}
        `;
      }
      await writeHrLog(tx, { target: "담당", targetId: assignId, action: removed === 1 ? "담당 삭제" : "담당 종료", actor: ctx.actor });
    }, TX);
    return { success: true };
  } catch (err) {
    return toHrFailure(err, "담당 빼기");
  }
}

// ============================================================================
// 4. 직무조사표
// ============================================================================

export type HrSurveyDto = SurveyBasics &
  SurveyContent & {
    assignId: number;
    surveyId: number | null;
    surveyYear: number;
    jobId: number;
    status: SurveyStatus;
    revNo: number;
    returnNote: string;
    reviewed1: string;
    reviewed2: string;
    updatedAt: string;
    /** 기준서가 확정돼 Ⅱ·Ⅲ·Ⅴ장을 기준서에서 가져옴 */
    usesStandard: boolean;
    tasks: JobTask[];
    can: { edit: boolean; submit: boolean; confirm: boolean; sendBack: boolean; reopen: boolean };
  };

async function loadSurvey(ctx: HrContext, db: HrDb | Tx, assignId: number, year: number): Promise<HrSurveyDto> {
  const heads = await db.$queryRaw<
    Array<{
      userId: string;
      reviewer1UserId: string | null;
      reviewer2UserId: string | null;
      jobDeptId: bigint | number;
      jobId: bigint | number;
      deptName: string;
      surveyId: bigint | number | null;
      status: string | null;
      positionName: string | null;
      supervisorName: string | null;
      subordinateNames: string | null;
      overview: string | null;
      purposesJson: string | null;
      specJson: string | null;
      careersJson: string | null;
      returnNote: string | null;
      reviewed1By: string | null;
      reviewed1At: string | null;
      reviewed2By: string | null;
      reviewed2At: string | null;
      revNo: number | null;
      updatedAt: string | null;
      isPeer: number;
    }>
  >`
    SELECT A.userId, A.reviewer1UserId, A.reviewer2UserId, A.jobDeptId, D.jobId, D.deptName,
           S.surveyId, S.status, S.positionName, S.supervisorName, S.subordinateNames, S.overview,
           S.purposesJson, S.specJson, S.careersJson, S.returnNote,
           S.reviewed1By, CONVERT(NVARCHAR(16), S.reviewed1At, 120) AS reviewed1At,
           S.reviewed2By, CONVERT(NVARCHAR(16), S.reviewed2At, 120) AS reviewed2At,
           S.revNo, CONVERT(NVARCHAR(16), S.updatedAt, 120) AS updatedAt,
           CASE WHEN EXISTS (
             SELECT 1 FROM dbo.DuksanPortal_HR_JobAssign M
             WHERE M.jobDeptId = A.jobDeptId AND M.userId = ${ctx.userId} AND M.isActive = 1
           ) THEN 1 ELSE 0 END AS isPeer
    FROM dbo.DuksanPortal_HR_JobAssign A
    INNER JOIN dbo.DuksanPortal_HR_JobDept D ON D.jobDeptId = A.jobDeptId
    LEFT JOIN dbo.DuksanPortal_HR_JobSurvey S ON S.assignId = A.assignId AND S.surveyYear = ${year}
    WHERE A.assignId = ${assignId}
  `;
  const h = heads[0];
  const isSelf = sameUser(h?.userId, ctx.userId);
  const isR1 = sameUser(h?.reviewer1UserId, ctx.userId);
  const isR2 = sameUser(h?.reviewer2UserId, ctx.userId);
  if (!h || !(ctx.isManager || isSelf || isR1 || isR2 || Number(h.isPeer) === 1)) {
    throw new HrInputError("볼 수 없는 직무조사표입니다.");
  }
  const jobId = Number(h.jobId);
  const job = await loadJob(db, jobId);
  if (!job) throw new HrInputError("직무를 찾을 수 없습니다.");
  const surveyId = h.surveyId === null ? null : Number(h.surveyId);
  const status: SurveyStatus = isSurveyStatus(h.status) ? h.status : "작성중";
  const usesStandard = job.status === "확정" && status !== "완료";
  const own = surveyId !== null && !usesStandard;
  const profile = own
    ? normalizeProfile({ overview: h.overview, purposes: parseJson(h.purposesJson), spec: parseJson(h.specJson) })
    : { overview: job.overview, purposes: job.purposes, spec: job.spec };
  const duties: SurveyDuty[] =
    surveyId !== null
      ? ((await loadDuties(db, [surveyId])).get(surveyId) ?? [])
      : job.tasks.map((t) => ({
          taskId: t.taskId,
          unitWork: t.unitWork,
          processDesc: t.processDesc,
          approverRank: "",
          difficulty: t.difficulty,
          proficiency: null,
          freqPeriod: "MONTH",
          freqCount: 0,
          durationValue: 0,
          durationUnit: "H",
        }));
  const employee = ctx.employeeOf(h.userId);
  const nameOf = (id: string | null) => (id ? (ctx.employeeOf(id)?.name ?? id) : "");
  const waiting = status === "1차확인" || status === "2차확인";
  const reviewer = (status === "1차확인" && isR1) || (status === "2차확인" && isR2);
  // 관리자도 본인 조사표는 스스로 확인하지 못합니다.
  const manage = ctx.isManager && !isSelf;
  return {
    assignId,
    surveyId,
    surveyYear: year,
    jobId,
    status,
    revNo: Number(h.revNo ?? 0),
    returnNote: h.returnNote ?? "",
    reviewed1: h.reviewed1At ? `${h.reviewed1By ?? ""} ${h.reviewed1At}`.trim() : "",
    reviewed2: h.reviewed2At ? `${h.reviewed2By ?? ""} ${h.reviewed2At}`.trim() : "",
    updatedAt: h.updatedAt ?? "",
    usesStandard,
    tasks: job.tasks,
    deptName: h.deptName,
    jobName: job.jobName,
    userName: employee?.name ?? h.userId,
    positionName: h.positionName ?? employee?.positionName ?? "",
    supervisorName: h.supervisorName ?? "",
    subordinateNames: h.subordinateNames ?? "",
    reviewer1Name: nameOf(h.reviewer1UserId),
    reviewer2Name: nameOf(h.reviewer2UserId),
    ...profile,
    careers: normalizeCareers(parseJson(h.careersJson)),
    duties,
    can: {
      // 작성지침 9항: 1차 확인자는 검토만, 2차 확인자는 수정·보완까지 합니다.
      edit: (status === "작성중" && (isSelf || ctx.isManager)) || (status === "2차확인" && (isR2 || manage)),
      submit: status === "작성중" && (isSelf || ctx.isManager),
      confirm: waiting && (reviewer || manage),
      sendBack: waiting && (reviewer || manage),
      reopen: status === "완료" && manage,
    },
  };
}

export async function getHrSurvey(input: { assignId: number; year: number }): Promise<HrResult<{ survey: HrSurveyDto }>> {
  try {
    const ctx = await resolveHrContext();
    const survey = await loadSurvey(ctx, ctx.db, checkId(input?.assignId, "담당자"), checkYear(input?.year));
    return { success: true, survey };
  } catch (err) {
    return toHrFailure(err, "직무조사표 조회");
  }
}

export type SaveHrSurveyInput = SurveyContent &
  Pick<SurveyBasics, "positionName" | "supervisorName" | "subordinateNames"> & { assignId: number; year: number; revNo: number };

async function writeSurvey(tx: Tx, ctx: HrContext, input: SaveHrSurveyInput, sourceRef: string | null): Promise<number> {
  const assignId = checkId(input.assignId, "담당자");
  const year = checkYear(input.year);
  const profile = normalizeProfile(input);
  const careers = normalizeCareers(input.careers);
  const duties = computeDuties(normalizeDuties(input.duties));
  rejectSecrets(
    profile.overview,
    profile.spec.knowledge,
    profile.spec.training,
    profile.spec.skills,
    ...profile.purposes.map((p) => p.purpose),
    ...duties.map((d) => d.processDesc)
  );
  const fields = {
    position: clip(input.positionName, 60) || null,
    supervisor: clip(input.supervisorName, 150) || null,
    subordinates: clip(input.subordinateNames, 300) || null,
    overview: profile.overview || null,
    purposes: JSON.stringify(profile.purposes),
    spec: JSON.stringify(profile.spec),
    careers: JSON.stringify(careers),
  };
  const found = await tx.$queryRaw<Array<{ surveyId: bigint | number; revNo: number }>>`
    SELECT surveyId, revNo FROM dbo.DuksanPortal_HR_JobSurvey WITH (UPDLOCK, HOLDLOCK)
    WHERE assignId = ${assignId} AND surveyYear = ${year}
  `;
  let surveyId: number;
  if (!found[0]) {
    const inserted = await tx.$queryRaw<Array<{ surveyId: bigint | number }>>`
      INSERT INTO dbo.DuksanPortal_HR_JobSurvey
        (assignId, surveyYear, positionName, supervisorName, subordinateNames, overview, purposesJson, specJson, careersJson, sourceRef, createdBy, updatedBy)
      OUTPUT INSERTED.surveyId
      VALUES (${assignId}, ${year}, ${fields.position}, ${fields.supervisor}, ${fields.subordinates}, ${fields.overview},
              ${fields.purposes}, ${fields.spec}, ${fields.careers}, ${sourceRef}, ${ctx.actor}, ${ctx.actor})
    `;
    surveyId = Number(inserted[0]?.surveyId);
    if (!Number.isSafeInteger(surveyId) || surveyId <= 0) throw new Error("조사표 번호를 받지 못했습니다.");
  } else {
    if (Number(found[0].revNo) !== Number(input.revNo)) {
      throw new HrInputError("다른 사람이 먼저 고친 조사표입니다. 새로고침한 뒤 다시 고쳐 주세요.", "CONFLICT");
    }
    surveyId = Number(found[0].surveyId);
    await tx.$executeRaw`
      UPDATE dbo.DuksanPortal_HR_JobSurvey
      SET positionName = ${fields.position}, supervisorName = ${fields.supervisor}, subordinateNames = ${fields.subordinates},
          overview = ${fields.overview}, purposesJson = ${fields.purposes}, specJson = ${fields.spec}, careersJson = ${fields.careers},
          revNo = revNo + 1, updatedBy = ${ctx.actor}, updatedAt = GETDATE()
      WHERE surveyId = ${surveyId}
    `;
    await tx.$executeRaw`DELETE FROM dbo.DuksanPortal_HR_JobSurveyDuty WHERE surveyId = ${surveyId}`;
  }
  for (const [i, d] of duties.entries()) {
    await tx.$executeRaw`
      INSERT INTO dbo.DuksanPortal_HR_JobSurveyDuty
        (surveyId, sortOrder, taskId, unitWork, processDesc, approverRank, difficulty, proficiency,
         freqPeriod, freqCount, durationValue, durationUnit, annualHours, weightPct)
      VALUES (${surveyId}, ${i + 1}, ${d.taskId}, ${d.unitWork}, ${d.processDesc}, ${d.approverRank || null}, ${d.difficulty}, ${d.proficiency},
              ${d.freqPeriod}, ${d.freqCount}, ${d.durationValue}, ${d.durationUnit}, ${d.annualHours}, ${d.weightPct})
    `;
  }
  await writeHrLog(tx, {
    target: "조사표",
    targetId: surveyId,
    action: sourceRef ? "가져오기" : "저장",
    detail: `${year}년 | 세부업무 ${duties.length}건`,
    actor: ctx.actor,
  });
  return surveyId;
}

export async function saveHrSurvey(input: SaveHrSurveyInput): Promise<HrResult<{ survey: HrSurveyDto }>> {
  try {
    const ctx = await resolveHrContext();
    const assignId = checkId(input?.assignId, "담당자");
    const year = checkYear(input.year);
    const survey = await ctx.db.$transaction(async (tx) => {
      const before = await loadSurvey(ctx, tx, assignId, year);
      if (!before.can.edit) throw new HrInputError("지금은 고칠 수 없는 조사표입니다. 새로고침해 진행 상태를 확인해 주세요.");
      // 확정된 기준서가 있으면 Ⅱ·Ⅲ·Ⅴ장은 언제나 기준서 내용입니다.
      const profile = before.usesStandard ? { overview: before.overview, purposes: before.purposes, spec: before.spec } : {};
      await writeSurvey(tx, ctx, { ...input, ...profile, assignId, year }, null);
      return loadSurvey(ctx, tx, assignId, year);
    }, TX);
    return { success: true, survey };
  } catch (err) {
    return toHrFailure(err, "직무조사표 저장");
  }
}

/** 제출, 확인, 돌려보내기, 다시 열기 */
export async function moveHrSurvey(input: {
  assignId: number;
  year: number;
  revNo: number;
  action: "submit" | "confirm" | "return" | "reopen";
  note?: string;
}): Promise<HrResult<{ survey: HrSurveyDto }>> {
  try {
    const ctx = await resolveHrContext();
    const assignId = checkId(input?.assignId, "담당자");
    const year = checkYear(input.year);
    const note = clip(input.note, 500);
    const survey = await ctx.db.$transaction(async (tx) => {
      const s = await loadSurvey(ctx, tx, assignId, year);
      if (s.surveyId === null) throw new HrInputError("먼저 저장해 주세요.");
      if (s.revNo !== Number(input.revNo)) {
        throw new HrInputError("다른 사람이 먼저 고친 조사표입니다. 새로고침한 뒤 다시 해 주세요.", "CONFLICT");
      }
      const allowed = { submit: s.can.submit, confirm: s.can.confirm, return: s.can.sendBack, reopen: s.can.reopen }[input.action];
      if (!allowed) throw new HrInputError("지금은 할 수 없는 단계입니다. 새로고침해 진행 상태를 확인해 주세요.");

      let next: SurveyStatus;
      if (input.action === "submit") {
        const gaps = findSurveyGaps(s);
        if (gaps.length > 0) throw new HrInputError(gaps.join(" "));
        if (!s.reviewer1Name && !s.reviewer2Name) throw new HrInputError("확인자가 정해지지 않았습니다. 인사 담당자에게 확인자 지정을 요청해 주세요.");
        next = s.reviewer1Name ? "1차확인" : "2차확인";
      } else if (input.action === "confirm") {
        next = s.status === "1차확인" && s.reviewer2Name ? "2차확인" : "완료";
      } else {
        if (input.action === "return" && !note) throw new HrInputError("돌려보내는 까닭을 적어 주세요.");
        next = "작성중";
      }
      const by1 = input.action === "confirm" && s.status === "1차확인" ? 1 : 0;
      const by2 = input.action === "confirm" && s.status === "2차확인" ? 1 : 0;
      const reset = next === "작성중" || input.action === "submit" ? 1 : 0;
      // 완료하면 그때의 기준서 내용을 조사표에 남겨, 기준서가 나중에 바뀌어도 기록이 그대로 있게 합니다.
      const moved = await tx.$executeRaw`
        UPDATE dbo.DuksanPortal_HR_JobSurvey
        SET status = ${next},
            returnNote = ${next === "작성중" ? note || null : null},
            reviewed1By = CASE WHEN ${by1} = 1 THEN ${ctx.actor} WHEN ${reset} = 1 THEN NULL ELSE reviewed1By END,
            reviewed1At = CASE WHEN ${by1} = 1 THEN GETDATE() WHEN ${reset} = 1 THEN NULL ELSE reviewed1At END,
            reviewed2By = CASE WHEN ${by2} = 1 THEN ${ctx.actor} WHEN ${reset} = 1 THEN NULL ELSE reviewed2By END,
            reviewed2At = CASE WHEN ${by2} = 1 THEN GETDATE() WHEN ${reset} = 1 THEN NULL ELSE reviewed2At END,
            overview = ${s.overview || null}, purposesJson = ${JSON.stringify(s.purposes)}, specJson = ${JSON.stringify(s.spec)},
            revNo = revNo + 1, updatedBy = ${ctx.actor}, updatedAt = GETDATE()
        WHERE surveyId = ${s.surveyId} AND revNo = ${s.revNo}
      `;
      if (moved !== 1) throw new HrInputError("다른 사람이 먼저 처리했습니다. 새로고침해 확인해 주세요.", "CONFLICT");
      await writeHrLog(tx, { target: "조사표", targetId: s.surveyId, action: `${s.status} → ${next}`, detail: note || undefined, actor: ctx.actor });
      return loadSurvey(ctx, tx, assignId, year);
    }, TX);
    return { success: true, survey };
  } catch (err) {
    return toHrFailure(err, "직무조사표 처리");
  }
}

// ============================================================================
// 5. 가져오기 (인사팀 엑셀 양식, 예전 화면에서 작성한 조사표)
// ============================================================================

export type HrImportItem = SurveyContent &
  Pick<SurveyBasics, "jobName" | "positionName" | "supervisorName" | "subordinateNames"> & {
    jobGroup: string;
    deptSeq: number;
    userId: string;
    year: number;
    sourceRef: string;
  };

/**
 * 조사표 한 장으로 직무 → 부서 → 사람을 차례로 만들고 조사표를 넣습니다.
 * 새 직무면 조사표 내용이 기준서 초안이 됩니다. 이미 그 해 조사표가 있으면 덮어쓰지 않습니다.
 */
export async function importHrSurvey(input: HrImportItem): Promise<HrResult<{ jobId: number; assignId: number; newJob: boolean }>> {
  try {
    const ctx = await resolveHrContext();
    requireManager(ctx);
    const year = checkYear(input?.year);
    const deptSeq = checkId(input.deptSeq, "부서");
    const jobName = clip(input.jobName, 100);
    if (!jobName) throw new HrInputError("직무명을 적어 주세요.");
    const result = await ctx.db.$transaction(async (tx) => {
      const found = await tx.$queryRaw<Array<{ jobId: bigint | number }>>`
        SELECT jobId FROM dbo.DuksanPortal_HR_Job WHERE jobName = ${jobName}
      `;
      const newJob = !found[0];
      const jobId = found[0]
        ? Number(found[0].jobId)
        : await saveJob(
            tx,
            {
              ...normalizeProfile(input),
              jobId: null,
              jobGroup: input.jobGroup,
              jobName,
              status: "초안",
              revNo: 0,
              tasks: normalizeTasks(input.duties),
            },
            ctx.actor
          );
      const jobDeptId = await ensureJobDept(tx, ctx, jobId, deptSeq);
      const assignId = await ensureAssign(tx, ctx, jobDeptId, input.userId);
      const exists = await tx.$queryRaw<Array<{ surveyId: bigint | number }>>`
        SELECT surveyId FROM dbo.DuksanPortal_HR_JobSurvey WHERE assignId = ${assignId} AND surveyYear = ${year}
      `;
      if (exists[0]) throw new HrInputError(`${ctx.employeeOf(input.userId)?.name ?? input.userId}님의 ${year}년 '${jobName}' 조사표가 이미 있습니다.`);
      // 기준서에 같은 업무가 있으면 이어 붙입니다.
      const tasks = (await loadTasks(tx, [jobId])).get(jobId) ?? [];
      const keyOf = (t: { unitWork: string; processDesc: string }) => `${t.unitWork}|${t.processDesc}`.replace(/\s/g, "").toLowerCase();
      const idByKey = new Map(tasks.map((t) => [keyOf(t), t.taskId]));
      const duties = normalizeDuties(input.duties).map((d) => ({ ...d, taskId: idByKey.get(keyOf(d)) ?? null }));
      await writeSurvey(tx, ctx, { ...input, duties, assignId, year, revNo: 0 }, clip(input.sourceRef, 100) || "가져오기");
      return { jobId, assignId, newJob };
    }, TX);
    return { success: true, ...result };
  } catch (err) {
    return toHrFailure(err, "조사표 가져오기");
  }
}

async function hasLegacyTable(db: HrDb): Promise<boolean> {
  const rows = await db.$queryRaw<Array<{ ok: number }>>`
    SELECT CASE WHEN OBJECT_ID(N'dbo.DuksanPortal_JobSurvey', N'U') IS NULL THEN 0 ELSE 1 END AS ok
  `;
  return Number(rows[0]?.ok) === 1;
}

async function countLegacy(db: HrDb): Promise<number> {
  if (!(await hasLegacyTable(db))) return 0;
  const rows = await db.$queryRaw<Array<{ n: number }>>`
    SELECT COUNT(*) AS n FROM dbo.DuksanPortal_JobSurvey L
    WHERE NOT EXISTS (
      SELECT 1 FROM dbo.DuksanPortal_HR_JobSurvey S WHERE S.sourceRef = CONCAT(N'예전조사표:', L.surveyId)
    )
  `;
  return Number(rows[0]?.n ?? 0);
}

/** 업무일지 화면에서 예전에 작성한 조사표를 새 구조에 맞춰 읽습니다. 옛 자료는 고치지 않습니다. */
export async function getLegacySurveys(): Promise<HrResult<{ items: Array<HrImportItem & { userName: string; deptName: string }> }>> {
  try {
    const ctx = await resolveHrContext();
    requireManager(ctx);
    const { db } = ctx;
    if (!(await hasLegacyTable(db))) return { success: true, items: [] };
    const heads = await db.$queryRaw<
      Array<{
        surveyId: bigint | number;
        userId: string;
        surveyYear: number;
        deptName: string;
        jobTitle: string;
        positionName: string | null;
        supervisorName: string | null;
        subordinateNames: string | null;
        jobOverview: string | null;
        purposesJson: string;
        specJson: string;
      }>
    >`
      SELECT L.surveyId, L.userId, L.surveyYear, L.deptName, L.jobTitle, L.positionName, L.supervisorName, L.subordinateNames,
             L.jobOverview, L.purposesJson, L.specJson
      FROM dbo.DuksanPortal_JobSurvey L
      WHERE NOT EXISTS (
        SELECT 1 FROM dbo.DuksanPortal_HR_JobSurvey S WHERE S.sourceRef = CONCAT(N'예전조사표:', L.surveyId)
      )
      ORDER BY L.surveyYear DESC, L.surveyId
    `;
    const rows = await db.$queryRaw<Array<Record<string, unknown> & { surveyId: bigint | number }>>`
      SELECT surveyId, unitWork, processDesc, approverRank, difficulty, proficiency, freqPeriod,
             CAST(freqCount AS FLOAT) AS freqCount, CAST(durationValue AS FLOAT) AS durationValue, durationUnit
      FROM dbo.DuksanPortal_JobSurveyDuty ORDER BY surveyId, sortOrder
    `;
    const items = heads.map((h) => {
      const old = (parseJson(h.specJson) ?? {}) as Record<string, unknown>;
      const equip = (old.equipments ?? {}) as Record<string, unknown>;
      const langs = Array.isArray(old.foreignLanguages) ? (old.foreignLanguages as Array<Record<string, unknown>>) : [];
      const profile = normalizeProfile({
        overview: h.jobOverview,
        purposes: parseJson(h.purposesJson),
        spec: {
          ...old,
          languages: langs.map((l) => ({ name: l.name, level: l.levelText })),
          languageGrade: old.foreignLangGrade,
          knowledge: old.requiredKnowledge,
          training: old.requiredTraining,
          skills: old.requiredSkills,
          nextJobs: old.transferableJobs,
          places: old.workPlacePct,
          postures: old.workPosturePct,
          usesPc: equip.pc,
          usesMachine: equip.machinery,
          otherEquipment: equip.etcText,
        },
      });
      const employee = ctx.employeeOf(h.userId);
      const careers: JobCareer[] = normalizeCareers(old.careerHistory);
      return {
        ...profile,
        careers,
        duties: normalizeDuties(rows.filter((d) => Number(d.surveyId) === Number(h.surveyId)).map((d) => ({ ...d, taskId: null }))),
        jobName: h.jobTitle.trim(),
        jobGroup: "",
        deptSeq: employee?.deptSeq ?? 0,
        userId: h.userId,
        year: Number(h.surveyYear),
        positionName: h.positionName ?? "",
        supervisorName: h.supervisorName ?? "",
        subordinateNames: h.subordinateNames ?? "",
        sourceRef: `예전조사표:${Number(h.surveyId)}`,
        userName: employee?.name ?? h.userId,
        deptName: h.deptName,
      };
    });
    return { success: true, items };
  } catch (err) {
    return toHrFailure(err, "예전 조사표 조회");
  }
}
