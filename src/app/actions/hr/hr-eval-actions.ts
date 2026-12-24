"use server";

import {
  buildEvalItems,
  combineScores,
  DEFAULT_STD_HOURS,
  EVAL_STATUSES,
  findConfigErrors,
  gradeOf,
  normalizeEvalConfig,
  normalizeScores,
  scoreOf,
  type EvalConfig,
  type EvalItem,
  type EvalScores,
  type EvalStatus,
} from "@/lib/hr-eval";
import {
  HrInputError,
  resolveHrContext,
  sameUser,
  toHrFailure,
  writeHrLog,
  type HrContext,
  type HrDb,
  type HrResult,
} from "@/lib/hr-context";
import { computeDuties, normalizeDuties, normalizeJobSpec, type SurveyDuty } from "@/lib/job-survey";
import { findSecretKinds, isIsoDate } from "@/lib/worklog-parse";

type Tx = Parameters<Parameters<HrDb["$transaction"]>[0]>[0];
const TX = { maxWait: 10_000, timeout: 30_000 };

function checkYear(year: unknown): number {
  const n = Number(year);
  if (!Number.isInteger(n) || n < 2020 || n > 2100) throw new HrInputError("기준연도를 확인해 주세요.");
  return n;
}
function requireHr(ctx: HrContext) {
  if (!ctx.isHr) throw new HrInputError("인사 담당 그룹(GRP_HR)에 등록된 사람만 할 수 있습니다.");
}
const comment = (v: unknown, max: number) =>
  String(v ?? "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, max);
function parseJson(text: string | null): unknown {
  try {
    return JSON.parse(text || "null");
  } catch {
    return null;
  }
}

// ============================================================================
// 1. 평가 기준
// ============================================================================

export type HrPlanDto = {
  year: number;
  status: "초안" | "확정";
  stdHours: number;
  openResult: boolean;
  config: EvalConfig;
  revNo: number;
};

async function loadPlan(db: HrDb | Tx, year: number): Promise<HrPlanDto> {
  const rows = await db.$queryRaw<Array<{ status: string; stdHours: number; configJson: string; openResult: boolean; revNo: number }>>`
    SELECT status, stdHours, configJson, openResult, revNo FROM dbo.DuksanPortal_HR_EvalPlan WHERE planYear = ${year}
  `;
  const r = rows[0];
  return {
    year,
    status: r?.status === "확정" ? "확정" : "초안",
    stdHours: Number(r?.stdHours) || DEFAULT_STD_HOURS,
    openResult: Boolean(r?.openResult),
    config: normalizeEvalConfig(parseJson(r?.configJson ?? null)),
    revNo: Number(r?.revNo ?? 0),
  };
}

export async function getHrPlan(input: { year: number }): Promise<HrResult<{ plan: HrPlanDto }>> {
  try {
    const ctx = await resolveHrContext();
    requireHr(ctx);
    return { success: true, plan: await loadPlan(ctx.db, checkYear(input?.year)) };
  } catch (err) {
    return toHrFailure(err, "평가 기준 조회");
  }
}

export async function saveHrPlan(input: HrPlanDto): Promise<HrResult<{ plan: HrPlanDto }>> {
  try {
    const ctx = await resolveHrContext();
    requireHr(ctx);
    const year = checkYear(input?.year);
    const config = normalizeEvalConfig(input.config);
    const status = input.status === "확정" ? "확정" : "초안";
    const stdHours = Math.round(Number(input.stdHours));
    if (!Number.isFinite(stdHours) || stdHours < 500 || stdHours > 4000) throw new HrInputError("연간 소정근로시간을 500~4,000시간 사이로 적어 주세요.");
    if (status === "확정") {
      const errors = findConfigErrors(config);
      if (errors.length > 0) throw new HrInputError(errors.join(" "));
    }
    const plan = await ctx.db.$transaction(async (tx) => {
      const found = await tx.$queryRaw<Array<{ revNo: number }>>`
        SELECT revNo FROM dbo.DuksanPortal_HR_EvalPlan WITH (UPDLOCK, HOLDLOCK) WHERE planYear = ${year}
      `;
      if (Number(found[0]?.revNo ?? 0) !== Number(input.revNo)) {
        throw new HrInputError("다른 사람이 먼저 고친 평가 기준입니다. 새로고침한 뒤 다시 고쳐 주세요.", "CONFLICT");
      }
      const json = JSON.stringify(config);
      const open = input.openResult === true;
      if (found[0]) {
        await tx.$executeRaw`
          UPDATE dbo.DuksanPortal_HR_EvalPlan
          SET status = ${status}, stdHours = ${stdHours}, configJson = ${json}, openResult = ${open},
              revNo = revNo + 1, updatedBy = ${ctx.actor}, updatedAt = GETDATE()
          WHERE planYear = ${year}
        `;
      } else {
        await tx.$executeRaw`
          INSERT INTO dbo.DuksanPortal_HR_EvalPlan (planYear, status, stdHours, configJson, openResult, updatedBy)
          VALUES (${year}, ${status}, ${stdHours}, ${json}, ${open}, ${ctx.actor})
        `;
      }
      await writeHrLog(tx, { target: "평가기준", targetId: year, action: "저장", detail: `${status} | 결과 공개 ${open ? "예" : "아니오"} | ${json}`, actor: ctx.actor });
      return loadPlan(tx, year);
    }, TX);
    return { success: true, plan };
  } catch (err) {
    return toHrFailure(err, "평가 기준 저장");
  }
}

// ============================================================================
// 2. 평가
// ============================================================================

export type HrEvalRow = {
  evalId: number;
  userId: string;
  userName: string;
  deptName: string;
  positionName: string;
  /** 이 사람이 맡은 직무. 직무 → 부서 → 사람으로 묶어 볼 때 씁니다. */
  jobNames: string[];
  status: EvalStatus;
  reviewer1Name: string;
  reviewer2Name: string;
  myStage: 1 | 2 | null;
  isMe: boolean;
  /** 볼 수 없는 점수는 null입니다. */
  score1: number | null;
  score2: number | null;
  finalScore: number | null;
  finalGrade: string;
};

export type HrEvalDetail = HrEvalRow & {
  revNo: number;
  config: EvalConfig;
  items: EvalItem[];
  scores1: EvalScores | null;
  scores2: EvalScores | null;
  comment1: string | null;
  comment2: string | null;
  hrNote: string | null;
};

type EvalRecord = {
  evalId: bigint | number;
  userId: string;
  status: string;
  reviewer1UserId: string | null;
  reviewer2UserId: string | null;
  configJson: string;
  itemsJson: string;
  scores1Json: string;
  scores2Json: string;
  comment1: string | null;
  comment2: string | null;
  finalScore: number | null;
  finalGrade: string | null;
  hrNote: string | null;
  revNo: number;
  planYear: number;
  openResult: boolean | null;
};

const asStatus = (v: string): EvalStatus => ((EVAL_STATUSES as readonly string[]).includes(v) ? (v as EvalStatus) : "1차평가");

/**
 * 보는 사람에 따라 점수를 가립니다.
 * - 인사 담당: 전부. 다만 본인 평가는 다른 직원과 똑같이 봅니다.
 * - 1차 평가자: 본인이 준 점수만 (2차 점수와 최종 결과는 보지 않음)
 * - 2차 평가자: 1차 점수와 본인이 준 점수
 * - 본인: 결과를 공개한 해의 확정된 점수와 등급만
 */
function toDetail(ctx: HrContext, r: EvalRecord, jobNames: string[]): HrEvalDetail | null {
  const status = asStatus(r.status);
  const isR1 = sameUser(r.reviewer1UserId, ctx.userId);
  const isR2 = sameUser(r.reviewer2UserId, ctx.userId);
  const isMe = sameUser(r.userId, ctx.userId);
  const asHr = ctx.isHr && !isMe;
  if (!asHr && !isR1 && !isR2 && !isMe) return null;
  const see1 = asHr || isR1 || (isR2 && status !== "1차평가");
  const see2 = asHr || isR2;
  const seeFinal = asHr || (isMe && status === "확정" && Boolean(r.openResult));
  const config = normalizeEvalConfig(parseJson(r.configJson));
  const items = (parseJson(r.itemsJson) as EvalItem[] | null) ?? [];
  const scores1 = normalizeScores(parseJson(r.scores1Json), items);
  const scores2 = normalizeScores(parseJson(r.scores2Json), items);
  const e = ctx.employeeOf(r.userId);
  const nameOf = (id: string | null) => (id ? (ctx.employeeOf(id)?.name ?? id) : "");
  return {
    evalId: Number(r.evalId),
    userId: r.userId,
    userName: nameOf(r.userId),
    deptName: e?.deptName ?? "",
    positionName: e?.positionName ?? "",
    jobNames,
    status,
    reviewer1Name: nameOf(r.reviewer1UserId),
    reviewer2Name: nameOf(r.reviewer2UserId),
    myStage: status === "1차평가" && isR1 ? 1 : status === "2차평가" && isR2 ? 2 : null,
    isMe,
    score1: see1 ? scoreOf(items, scores1) : null,
    score2: see2 ? scoreOf(items, scores2) : null,
    finalScore: seeFinal && r.finalScore !== null ? Number(r.finalScore) : null,
    finalGrade: seeFinal ? (r.finalGrade ?? "") : "",
    revNo: Number(r.revNo),
    config,
    items,
    scores1: see1 ? scores1 : null,
    scores2: see2 ? scores2 : null,
    comment1: see1 ? (r.comment1 ?? "") : null,
    comment2: see2 ? (r.comment2 ?? "") : null,
    hrNote: asHr ? (r.hrNote ?? "") : null,
  };
}

async function loadEvals(db: HrDb | Tx, ctx: HrContext, where: { year: number } | { evalId: number }): Promise<HrEvalDetail[]> {
  const year = "year" in where ? where.year : 0;
  const evalId = "evalId" in where ? where.evalId : 0;
  const all = ctx.isHr ? 1 : 0;
  const rows = await db.$queryRaw<EvalRecord[]>`
    SELECT V.evalId, V.planYear, V.userId, V.status, V.reviewer1UserId, V.reviewer2UserId, V.configJson, V.itemsJson,
           V.scores1Json, V.scores2Json, V.comment1, V.comment2, CAST(V.finalScore AS FLOAT) AS finalScore, V.finalGrade,
           V.hrNote, V.revNo, P.openResult
    FROM dbo.DuksanPortal_HR_Evaluation V
    LEFT JOIN dbo.DuksanPortal_HR_EvalPlan P ON P.planYear = V.planYear
    WHERE (${evalId} = 0 OR V.evalId = ${evalId}) AND (${year} = 0 OR V.planYear = ${year})
      AND (${all} = 1 OR V.userId = ${ctx.userId} OR V.reviewer1UserId = ${ctx.userId} OR V.reviewer2UserId = ${ctx.userId})
  `;
  if (rows.length === 0) return [];
  const jobs = await db.$queryRaw<Array<{ userId: string; jobName: string; surveyYear: number }>>`
    SELECT A.userId, J.jobName, S.surveyYear
    FROM dbo.DuksanPortal_HR_JobSurvey S
    INNER JOIN dbo.DuksanPortal_HR_JobAssign A ON A.assignId = S.assignId
    INNER JOIN dbo.DuksanPortal_HR_JobDept D ON D.jobDeptId = A.jobDeptId
    INNER JOIN dbo.DuksanPortal_HR_Job J ON J.jobId = D.jobId
    WHERE S.surveyYear = ${Number(rows[0].planYear)} AND S.status = N'완료'
  `;
  return rows
    .map((r) => toDetail(ctx, r, [...new Set(jobs.filter((j) => sameUser(j.userId, r.userId)).map((j) => j.jobName))].sort()))
    .filter((d) => d !== null)
    .sort((a, b) => a.deptName.localeCompare(b.deptName, "ko") || a.userName.localeCompare(b.userName, "ko"));
}

export type HrEvalCandidate = { userId: string; userName: string; deptName: string; jobNames: string[]; problem: string };

type SurveyRecord = {
  surveyId: bigint | number;
  assignId: bigint | number;
  userId: string;
  reviewer1UserId: string | null;
  reviewer2UserId: string | null;
  jobName: string;
  status: string | null;
  specJson: string | null;
};

async function loadYearSurveys(db: HrDb | Tx, year: number): Promise<SurveyRecord[]> {
  return db.$queryRaw<SurveyRecord[]>`
    SELECT S.surveyId, A.assignId, A.userId, A.reviewer1UserId, A.reviewer2UserId, J.jobName, S.status, S.specJson
    FROM dbo.DuksanPortal_HR_JobAssign A
    INNER JOIN dbo.DuksanPortal_HR_JobDept D ON D.jobDeptId = A.jobDeptId
    INNER JOIN dbo.DuksanPortal_HR_Job J ON J.jobId = D.jobId
    LEFT JOIN dbo.DuksanPortal_HR_JobSurvey S ON S.assignId = A.assignId AND S.surveyYear = ${year}
    WHERE A.isActive = 1 OR S.status = N'완료'
    ORDER BY A.assignId
  `;
}

/** 평가할 수 있는지 판단합니다. 맡은 직무의 조사표가 모두 완료돼야 하고 평가자가 있어야 합니다. */
function findCandidateProblem(own: readonly SurveyRecord[]): string {
  const open = own.filter((s) => s.status !== "완료");
  if (open.length > 0) return `${open.map((s) => s.jobName).join(", ")} 조사표가 아직 완료되지 않았습니다.`;
  if (!own.some((s) => s.reviewer1UserId || s.reviewer2UserId)) return "확인자가 정해지지 않았습니다.";
  return "";
}

export async function getHrEvaluations(input: {
  year: number;
}): Promise<HrResult<{ rows: HrEvalRow[]; candidates: HrEvalCandidate[]; planStatus: "초안" | "확정"; isHr: boolean }>> {
  try {
    const year = checkYear(input?.year);
    const ctx = await resolveHrContext();
    const [details, plan, surveys] = await Promise.all([
      loadEvals(ctx.db, ctx, { year }),
      loadPlan(ctx.db, year),
      ctx.isHr ? loadYearSurveys(ctx.db, year) : Promise.resolve([]),
    ]);
    const started = new Set(details.map((d) => d.userId.toLowerCase()));
    const byUser = new Map<string, SurveyRecord[]>();
    for (const s of surveys) {
      const k = s.userId.toLowerCase();
      if (!started.has(k)) byUser.set(k, [...(byUser.get(k) ?? []), s]);
    }
    return {
      success: true,
      isHr: ctx.isHr,
      planStatus: plan.status,
      rows: details.map((d) => ({
        evalId: d.evalId,
        userId: d.userId,
        userName: d.userName,
        deptName: d.deptName,
        positionName: d.positionName,
        jobNames: d.jobNames,
        status: d.status,
        reviewer1Name: d.reviewer1Name,
        reviewer2Name: d.reviewer2Name,
        myStage: d.myStage,
        isMe: d.isMe,
        score1: d.score1,
        score2: d.score2,
        finalScore: d.finalScore,
        finalGrade: d.finalGrade,
      })),
      candidates: [...byUser.values()].map((own) => {
        const e = ctx.employeeOf(own[0].userId);
        return {
          userId: own[0].userId,
          userName: e?.name ?? own[0].userId,
          deptName: e?.deptName ?? "",
          jobNames: [...new Set(own.map((s) => s.jobName))],
          problem: findCandidateProblem(own),
        };
      }),
    };
  } catch (err) {
    return toHrFailure(err, "인사평가 조회");
  }
}

/** 완료된 조사표로 평가표를 만듭니다. 항목과 배점은 이때 정해지고 나중에 기준을 바꿔도 그대로입니다. */
export async function startHrEvaluations(input: { year: number; userIds: string[] }): Promise<HrResult<{ started: number }>> {
  try {
    const ctx = await resolveHrContext();
    requireHr(ctx);
    const year = checkYear(input?.year);
    const userIds = [...new Set((input.userIds ?? []).map((u) => String(u).toLowerCase()))].slice(0, 500);
    if (userIds.length === 0) throw new HrInputError("평가할 사람을 골라 주세요.");
    const started = await ctx.db.$transaction(
      async (tx) => {
        const plan = await loadPlan(tx, year);
        if (plan.status !== "확정") throw new HrInputError("평가 기준을 먼저 확정해 주세요.");
        const surveys = await loadYearSurveys(tx, year);
        const config = JSON.stringify(plan.config);
        let n = 0;
        for (const uid of userIds) {
          const own = surveys.filter((s) => s.userId.toLowerCase() === uid);
          const name = ctx.employeeOf(uid)?.name ?? uid;
          const problem = own.length === 0 ? "조사표가 없습니다." : findCandidateProblem(own);
          if (problem) throw new HrInputError(`${name}: ${problem}`);
          const parts = [];
          for (const s of own) {
            const rows = await tx.$queryRaw<SurveyDuty[]>`
              SELECT unitWork, processDesc, difficulty, proficiency, freqPeriod, CAST(freqCount AS FLOAT) AS freqCount,
                     CAST(durationValue AS FLOAT) AS durationValue, durationUnit
              FROM dbo.DuksanPortal_HR_JobSurveyDuty WHERE surveyId = ${Number(s.surveyId)} ORDER BY sortOrder
            `;
            const spec = normalizeJobSpec(parseJson(s.specJson));
            parts.push({ jobName: s.jobName, duties: computeDuties(normalizeDuties(rows)), knowledge: spec.knowledge, training: spec.training, skills: spec.skills });
          }
          const items = buildEvalItems(parts, plan.config);
          const lead = own.find((s) => s.reviewer1UserId || s.reviewer2UserId);
          const r1 = lead?.reviewer1UserId ?? null;
          const r2 = lead?.reviewer2UserId ?? null;
          const inserted = await tx.$executeRaw`
            INSERT INTO dbo.DuksanPortal_HR_Evaluation
              (planYear, userId, status, reviewer1UserId, reviewer2UserId, configJson, itemsJson, createdBy, updatedBy)
            SELECT ${year}, ${own[0].userId}, ${r1 ? "1차평가" : "2차평가"}, ${r1}, ${r2}, ${config}, ${JSON.stringify(items)}, ${ctx.actor}, ${ctx.actor}
            WHERE NOT EXISTS (
              SELECT 1 FROM dbo.DuksanPortal_HR_Evaluation WITH (UPDLOCK, HOLDLOCK) WHERE planYear = ${year} AND userId = ${own[0].userId}
            )
          `;
          if (inserted === 1) {
            n += 1;
            await writeHrLog(tx, { target: "평가", targetId: `${year}:${own[0].userId}`, action: "평가 시작", detail: `항목 ${items.length}개`, actor: ctx.actor });
          }
        }
        return n;
      },
      { maxWait: 10_000, timeout: 120_000 }
    );
    return { success: true, started };
  } catch (err) {
    return toHrFailure(err, "평가 시작");
  }
}

async function loadEvalFor(db: HrDb | Tx, ctx: HrContext, evalId: unknown): Promise<HrEvalDetail> {
  const id = Number(evalId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HrInputError("평가할 사람을 다시 골라 주세요.");
  const [detail] = await loadEvals(db, ctx, { evalId: id });
  if (!detail) throw new HrInputError("볼 수 없는 평가표입니다.");
  return detail;
}

export async function getHrEvaluation(input: { evalId: number }): Promise<HrResult<{ detail: HrEvalDetail }>> {
  try {
    const ctx = await resolveHrContext();
    return { success: true, detail: await loadEvalFor(ctx.db, ctx, input?.evalId) };
  } catch (err) {
    return toHrFailure(err, "평가표 조회");
  }
}

/** 평가자가 점수를 저장하거나 제출합니다. 제출하면 다음 단계로 넘어갑니다. */
export async function saveHrScores(input: {
  evalId: number;
  revNo: number;
  scores: EvalScores;
  comment: string;
  submit: boolean;
}): Promise<HrResult<{ detail: HrEvalDetail }>> {
  try {
    const ctx = await resolveHrContext();
    const note = comment(input?.comment, 2000);
    if (findSecretKinds(note).length > 0) throw new HrInputError("의견에 비밀번호로 보이는 값이 있습니다. 지우고 다시 저장해 주세요.", "SECRET");
    const detail = await ctx.db.$transaction(async (tx) => {
      const before = await loadEvalFor(tx, ctx, input.evalId);
      if (before.myStage === null) throw new HrInputError("지금은 점수를 줄 차례가 아닙니다. 새로고침해 확인해 주세요.");
      const scores = normalizeScores(input.scores, before.items);
      if (input.submit && scoreOf(before.items, scores) === null) throw new HrInputError("모든 항목에 점수를 준 뒤 제출해 주세요.");
      const json = JSON.stringify(scores);
      const stage = before.myStage;
      const next: EvalStatus = !input.submit ? before.status : stage === 1 && before.reviewer2Name ? "2차평가" : "HR확인";
      const saved =
        stage === 1
          ? await tx.$executeRaw`
              UPDATE dbo.DuksanPortal_HR_Evaluation
              SET scores1Json = ${json}, comment1 = ${note || null}, status = ${next}, revNo = revNo + 1, updatedBy = ${ctx.actor}, updatedAt = GETDATE()
              WHERE evalId = ${before.evalId} AND revNo = ${Number(input.revNo)}
            `
          : await tx.$executeRaw`
              UPDATE dbo.DuksanPortal_HR_Evaluation
              SET scores2Json = ${json}, comment2 = ${note || null}, status = ${next}, revNo = revNo + 1, updatedBy = ${ctx.actor}, updatedAt = GETDATE()
              WHERE evalId = ${before.evalId} AND revNo = ${Number(input.revNo)}
            `;
      if (saved !== 1) throw new HrInputError("다른 창에서 먼저 저장했습니다. 새로고침한 뒤 다시 해 주세요.", "CONFLICT");
      await writeHrLog(tx, {
        target: "평가",
        targetId: before.evalId,
        action: input.submit ? `${stage}차 평가 제출` : `${stage}차 평가 저장`,
        actor: ctx.actor,
      });
      return loadEvalFor(tx, ctx, before.evalId);
    }, TX);
    return { success: true, detail };
  } catch (err) {
    return toHrFailure(err, "평가 저장");
  }
}

/** HR이 결과를 확정하거나 평가자에게 되돌립니다. 등급을 계산값과 다르게 정하면 까닭을 남겨야 합니다. */
export async function closeHrEvaluation(input: {
  evalId: number;
  revNo: number;
  action: "finalize" | "reopen";
  grade?: string;
  note?: string;
}): Promise<HrResult<{ detail: HrEvalDetail }>> {
  try {
    const ctx = await resolveHrContext();
    requireHr(ctx);
    const note = comment(input?.note, 1000);
    const detail = await ctx.db.$transaction(async (tx) => {
      const before = await loadEvalFor(tx, ctx, input.evalId);
      if (before.isMe) throw new HrInputError("본인 평가는 다른 인사 담당자가 처리해야 합니다.");
      let status: EvalStatus;
      let score: number | null = null;
      let grade = "";
      if (input.action === "finalize") {
        if (before.status !== "HR확인") throw new HrInputError("평가자가 모두 제출한 뒤 확정할 수 있습니다.");
        score = combineScores(before.score1, before.score2, before.config);
        if (score === null) throw new HrInputError("점수가 없습니다.");
        const calculated = gradeOf(score, before.config);
        grade = input.grade || calculated;
        if (!before.config.grades.some((g) => g.grade === grade)) throw new HrInputError("등급을 다시 골라 주세요.");
        if (grade !== calculated && !note) throw new HrInputError(`계산한 등급은 ${calculated}입니다. 다르게 정하는 까닭을 적어 주세요.`);
        status = "확정";
      } else {
        if (before.status === "1차평가") throw new HrInputError("아직 1차 평가 중입니다.");
        status = before.reviewer1Name ? "1차평가" : "2차평가";
      }
      const saved = await tx.$executeRaw`
        UPDATE dbo.DuksanPortal_HR_Evaluation
        SET status = ${status}, finalScore = ${score}, finalGrade = ${grade || null}, hrNote = ${note || null},
            revNo = revNo + 1, updatedBy = ${ctx.actor}, updatedAt = GETDATE()
        WHERE evalId = ${before.evalId} AND revNo = ${Number(input.revNo)}
      `;
      if (saved !== 1) throw new HrInputError("다른 사람이 먼저 처리했습니다. 새로고침한 뒤 다시 해 주세요.", "CONFLICT");
      await writeHrLog(tx, {
        target: "평가",
        targetId: before.evalId,
        action: input.action === "finalize" ? "확정" : "평가자에게 되돌림",
        detail: input.action === "finalize" ? `${score}점 ${grade}${note ? ` | ${note}` : ""}` : note || undefined,
        actor: ctx.actor,
      });
      return loadEvalFor(tx, ctx, before.evalId);
    }, TX);
    return { success: true, detail };
  } catch (err) {
    return toHrFailure(err, "평가 확정");
  }
}

// ============================================================================
// 3. 업무일지 근거 (참고용. 점수에 들어가지 않음)
// ============================================================================

export type HrEvidenceRow = { group: string; logCount: number; hours: number; untimed: number; titles: string[] };

export async function getHrEvidence(input: { evalId: number; from: string; to: string }): Promise<HrResult<{ rows: HrEvidenceRow[] }>> {
  try {
    if (!isIsoDate(input?.from) || !isIsoDate(input?.to) || input.from > input.to) throw new HrInputError("기간을 확인해 주세요.");
    const ctx = await resolveHrContext();
    const { userId } = await loadEvalFor(ctx.db, ctx, input.evalId);
    const exists = await ctx.db.$queryRaw<Array<{ ok: number }>>`
      SELECT CASE WHEN OBJECT_ID(N'dbo.DuksanPortal_WorkLog', N'U') IS NULL THEN 0 ELSE 1 END AS ok
    `;
    if (Number(exists[0]?.ok) !== 1) return { success: true, rows: [] };
    const logs = await ctx.db.$queryRaw<Array<{ groupName: string | null; title: string; logCount: number; minutes: number | null; untimed: number }>>`
      SELECT MAX(C.dictName) AS groupName, T.title, COUNT(*) AS logCount, SUM(W.workMinutes) AS minutes,
             SUM(CASE WHEN W.workMinutes IS NULL THEN 1 ELSE 0 END) AS untimed
      FROM dbo.DuksanPortal_WorkLog W
      INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
      LEFT JOIN dbo.DuksanPortal_SysCodeMinor C
        ON C.minorCode = T.categoryCode AND (C.majorCode = N'WORKLOG' OR C.majorCode LIKE N'WL[_]%')
      WHERE W.isDeleted = 0 AND W.workerUserId = ${userId}
        AND W.workDate BETWEEN CAST(${input.from} AS DATE) AND CAST(${input.to} AS DATE)
      GROUP BY T.taskId, T.title
      ORDER BY COUNT(*) DESC
    `;
    const groups = new Map<string, HrEvidenceRow & { minutes: number }>();
    for (const l of logs) {
      const name = l.groupName?.trim() || "미분류";
      const g = groups.get(name) ?? { group: name, logCount: 0, hours: 0, untimed: 0, titles: [], minutes: 0 };
      g.logCount += Number(l.logCount);
      g.minutes += Number(l.minutes ?? 0);
      g.untimed += Number(l.untimed);
      if (g.titles.length < 5) g.titles.push(l.title);
      groups.set(name, g);
    }
    return {
      success: true,
      rows: [...groups.values()]
        .sort((a, b) => b.logCount - a.logCount)
        .map(({ minutes, ...g }) => ({ ...g, hours: Math.round((minutes / 60) * 10) / 10 })),
    };
  } catch (err) {
    return toHrFailure(err, "업무일지 근거 조회");
  }
}
