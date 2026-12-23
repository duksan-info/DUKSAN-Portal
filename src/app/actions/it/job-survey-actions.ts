"use server";

import { RbacAuthError } from "@/lib/rbac-policy";
import { findSecretKinds, isIsoDate, normalizeKey, type WorkCategoryDto } from "@/lib/worklog-parse";
import {
  loadErpEmployeeProfile,
  loadTeamCategories,
  loadTeamMembers,
  resolveWorkTeamContext,
  type WorkMemberDto,
  type WorkTeamInfoDto,
} from "@/lib/worklog-context";
import {
  clampScore1To5,
  comparePlanVsActual,
  emptyJobSurveySpec,
  inclusiveDaysBetween,
  isDurationUnit,
  isFreqPeriod,
  isSurveyStatus,
  normalizeJobPurposes,
  normalizeJobSurveySpec,
  recalculateDuties,
  type ActualCategoryStat,
  type JobPurposeItem,
  type JobSurveyDocument,
  type JobSurveyDutyComputed,
  type JobSurveyDutyInput,
  type JobSurveySpec,
  type PlanVsActualSummary,
  type SurveyStatus,
} from "@/lib/job-survey";

export type JobSurveyFailure = { success: false; error: string; code?: "CONFLICT" | "SECRET" };
export type JobSurveyResult<T> = ({ success: true } & T) | JobSurveyFailure;

export type JobSurveyWorkspaceDto = {
  team: WorkTeamInfoDto;
  me: { userId: string; name: string };
  members: WorkMemberDto[];
  categories: WorkCategoryDto[];
  canEdit: boolean;
  activeWorkDays: number;
  doc: JobSurveyDocument;
  actualStats: ActualCategoryStat[];
  comparison: PlanVsActualSummary;
};

export type SaveJobSurveyInput = {
  targetUserId?: string;
  surveyYear: number;
  revNo: number;
  deptName: string;
  jobTitle: string;
  positionName: string;
  supervisorName: string;
  subordinateNames: string;
  reviewer1Name: string;
  reviewer2Name: string;
  status: SurveyStatus;
  jobOverview: string;
  purposes: JobPurposeItem[];
  duties: JobSurveyDutyInput[];
  spec: JobSurveySpec;
};

class JobSurveyInputError extends Error {
  readonly code?: JobSurveyFailure["code"];
  constructor(message: string, code?: JobSurveyFailure["code"]) {
    super(message);
    this.name = "JobSurveyInputError";
    this.code = code;
  }
}

function sameUser(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function toFailure(err: unknown, context: string): JobSurveyFailure {
  if (err instanceof JobSurveyInputError) return { success: false, error: err.message, code: err.code };
  if (err instanceof RbacAuthError) return { success: false, error: err.message };
  console.error(`[직무조사표] ${context} 오류:`, err);
  return { success: false, error: `${context} 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.` };
}

function validateYear(year: unknown): number {
  const n = Math.round(Number(year));
  if (!Number.isInteger(n) || n < 2020 || n > 2100) {
    throw new JobSurveyInputError("기준연도를 확인해 주세요. (2020~2100)");
  }
  return n;
}

/**
 * 직무조사표(Ⅰ~Ⅴ장) + 선택 기간 실제 업무일지 집계 + 계획 대비 실적 비교 지표를 함께 불러옵니다.
 */
export async function getJobSurveyWorkspace(input: {
  targetUserId?: string;
  surveyYear: number;
  from: string;
  to: string;
}): Promise<JobSurveyResult<{ workspace: JobSurveyWorkspaceDto }>> {
  try {
    const surveyYear = validateYear(input?.surveyYear);
    if (!isIsoDate(input?.from) || !isIsoDate(input?.to) || input.from > input.to) {
      throw new JobSurveyInputError("실적 비교 기간을 확인해 주세요.");
    }

    const ctx = await resolveWorkTeamContext();
    const { db, userId, name, team } = ctx;
    const [members, categories] = await Promise.all([
      loadTeamMembers(db, team),
      loadTeamCategories(db, team.categoryMajorCode),
    ]);

    const requestedTarget = (input.targetUserId || userId).trim();
    const memberHit = members.find((m) => sameUser(m.userId, requestedTarget));
    if (!sameUser(requestedTarget, userId) && !memberHit && !team.isAdmin) {
      throw new JobSurveyInputError("같은 부서(팀) 구성원의 직무조사표만 조회할 수 있습니다.");
    }

    const targetUserId = memberHit?.userId ?? requestedTarget;
    const erpProfile = await loadErpEmployeeProfile(db, targetUserId).catch(() => null);
    const targetName = memberHit?.name || erpProfile?.userName || (sameUser(targetUserId, userId) ? name : targetUserId);
    const defaultPosition = memberHit?.positionName || erpProfile?.positionName || (sameUser(targetUserId, userId) ? team.myPositionName : "");
    const defaultDeptName = team.teamCode === "IT" ? "IT팀" : erpProfile?.deptName || team.teamName;
    const canEdit = sameUser(targetUserId, userId) || team.isAdmin;

    // 1. 저장된 직무조사표 조회
    const surveyRows = await db.$queryRaw<
      Array<{
        surveyId: bigint | number;
        userId: string;
        surveyYear: number;
        teamCode: string;
        deptName: string;
        jobTitle: string;
        positionName: string | null;
        supervisorName: string | null;
        subordinateNames: string | null;
        reviewer1Name: string | null;
        reviewer2Name: string | null;
        status: string;
        jobOverview: string | null;
        purposesJson: string;
        specJson: string;
        revNo: number;
        updatedAt: Date | string | null;
      }>
    >`
      SELECT TOP 1
        surveyId, userId, surveyYear, teamCode, deptName, jobTitle,
        positionName, supervisorName, subordinateNames, reviewer1Name, reviewer2Name,
        status, jobOverview, purposesJson, specJson, revNo,
        CONVERT(NVARCHAR(19), updatedAt, 120) AS updatedAt
      FROM dbo.DuksanPortal_JobSurvey
      WHERE userId = ${targetUserId} AND surveyYear = ${surveyYear}
    `;

    const saved = surveyRows[0];
    let duties: JobSurveyDutyComputed[] = [];

    if (saved) {
      const dutyRows = await db.$queryRaw<
        Array<{
          dutyId: bigint | number;
          sortOrder: number;
          unitWork: string;
          processDesc: string;
          categoryCodes: string | null;
          approverRank: string | null;
          difficulty: number;
          proficiency: number;
          freqPeriod: string;
          freqCount: number;
          durationValue: number;
          durationUnit: string;
        }>
      >`
        SELECT
          dutyId, sortOrder, unitWork, processDesc, categoryCodes, approverRank,
          difficulty, proficiency, freqPeriod,
          CAST(freqCount AS FLOAT) AS freqCount,
          CAST(durationValue AS FLOAT) AS durationValue,
          durationUnit
        FROM dbo.DuksanPortal_JobSurveyDuty
        WHERE surveyId = ${Number(saved.surveyId)}
        ORDER BY sortOrder ASC, dutyId ASC
      `;

      duties = recalculateDuties(
        dutyRows.map((r) => ({
          id: `duty-${Number(r.dutyId)}`,
          unitWork: r.unitWork,
          processDesc: r.processDesc,
          categoryCodes: (r.categoryCodes || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          approverRank: r.approverRank || defaultPosition || "팀장",
          difficulty: clampScore1To5(r.difficulty, 3),
          proficiency: clampScore1To5(r.proficiency, 3),
          freqPeriod: isFreqPeriod(r.freqPeriod) ? r.freqPeriod : "MONTH",
          freqCount: Number(r.freqCount) || 1,
          durationValue: Number(r.durationValue) || 1,
          durationUnit: isDurationUnit(r.durationUnit) ? r.durationUnit : "H",
        }))
      );
    }

    let parsedPurposes: JobPurposeItem[] = [];
    let parsedSpec: JobSurveySpec = emptyJobSurveySpec();
    if (saved) {
      try {
        parsedPurposes = normalizeJobPurposes(JSON.parse(saved.purposesJson || "[]"));
      } catch {
        parsedPurposes = [];
      }
      try {
        parsedSpec = normalizeJobSurveySpec(JSON.parse(saved.specJson || "{}"));
      } catch {
        parsedSpec = emptyJobSurveySpec();
      }
    }

    const doc: JobSurveyDocument = {
      surveyId: saved ? Number(saved.surveyId) : null,
      userId: targetUserId,
      userName: targetName,
      surveyYear,
      teamCode: saved?.teamCode || team.teamCode,
      deptName: saved?.deptName || defaultDeptName,
      jobTitle: saved?.jobTitle || "",
      positionName: saved?.positionName ?? defaultPosition,
      supervisorName: saved?.supervisorName ?? "",
      subordinateNames: saved?.subordinateNames ?? "",
      reviewer1Name: saved?.reviewer1Name ?? "",
      reviewer2Name: saved?.reviewer2Name ?? "",
      status: saved && isSurveyStatus(saved.status) ? saved.status : "작성중",
      jobOverview: saved?.jobOverview ?? "",
      purposes: parsedPurposes,
      duties,
      spec: parsedSpec,
      revNo: saved ? Number(saved.revNo) : 0,
      updatedAt: saved?.updatedAt ? String(saved.updatedAt) : null,
    };

    // 2. 선택 기간 실제 업무일지(WorkLog + WorkTask) 집계 (사실 근거 & 인사평가 비교 데이터)
    const [aggRows, titleRows, dayCountRows] = await Promise.all([
      db.$queryRaw<
        Array<{
          categoryCode: string | null;
          logCount: number;
          taskCount: number;
          workDays: number;
          totalMinutes: number;
          avgDifficulty: number | null;
          lastWorkDate: string | null;
        }>
      >`
        SELECT
          T.categoryCode,
          COUNT(*) AS logCount,
          COUNT(DISTINCT T.taskId) AS taskCount,
          COUNT(DISTINCT W.workDate) AS workDays,
          SUM(ISNULL(W.workMinutes, 0)) AS totalMinutes,
          AVG(CAST(T.difficulty AS FLOAT)) AS avgDifficulty,
          CONVERT(NVARCHAR(10), MAX(W.workDate), 23) AS lastWorkDate
        FROM dbo.DuksanPortal_WorkLog W
        INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
        WHERE W.isDeleted = 0
          AND W.workerUserId = ${targetUserId}
          AND W.workDate BETWEEN CAST(${input.from} AS DATE) AND CAST(${input.to} AS DATE)
        GROUP BY T.categoryCode
      `,
      db.$queryRaw<
        Array<{
          categoryCode: string | null;
          title: string;
          lastDate: string;
        }>
      >`
        SELECT
          T.categoryCode,
          T.title,
          CONVERT(NVARCHAR(10), MAX(W.workDate), 23) AS lastDate
        FROM dbo.DuksanPortal_WorkLog W
        INNER JOIN dbo.DuksanPortal_WorkTask T ON T.taskId = W.taskId
        WHERE W.isDeleted = 0
          AND W.workerUserId = ${targetUserId}
          AND W.workDate BETWEEN CAST(${input.from} AS DATE) AND CAST(${input.to} AS DATE)
        GROUP BY T.categoryCode, T.taskId, T.title
        ORDER BY MAX(W.workDate) DESC, T.taskId DESC
      `,
      db.$queryRaw<Array<{ activeWorkDays: number }>>`
        SELECT COUNT(DISTINCT W.workDate) AS activeWorkDays
        FROM dbo.DuksanPortal_WorkLog W
        WHERE W.isDeleted = 0
          AND W.workerUserId = ${targetUserId}
          AND W.workDate BETWEEN CAST(${input.from} AS DATE) AND CAST(${input.to} AS DATE)
      `,
    ]);

    const categoryByCode = new Map(categories.map((c) => [c.code, c]));
    const titlesByCat = new Map<string, string[]>();
    for (const r of titleRows) {
      const key = r.categoryCode ?? "__UNCAT__";
      const list = titlesByCat.get(key) ?? [];
      if (list.length < 5 && r.title && !list.includes(r.title)) {
        list.push(r.title);
        titlesByCat.set(key, list);
      }
    }

    const actualStats: ActualCategoryStat[] = aggRows
      .map((r) => {
        const cat = r.categoryCode ? categoryByCode.get(r.categoryCode) : undefined;
        return {
          categoryCode: r.categoryCode,
          group: cat?.group || (r.categoryCode ? "기타" : "미분류"),
          categoryName: cat?.name || (r.categoryCode ?? "미분류 업무"),
          remark: cat?.remark || "",
          logCount: Number(r.logCount) || 0,
          taskCount: Number(r.taskCount) || 0,
          workDays: Number(r.workDays) || 0,
          totalMinutes: Number(r.totalMinutes) || 0,
          avgDifficulty: r.avgDifficulty !== null ? Math.round(Number(r.avgDifficulty) * 10) / 10 : null,
          sampleTitles: titlesByCat.get(r.categoryCode ?? "__UNCAT__") ?? [],
          lastWorkDate: r.lastWorkDate,
        };
      })
      .sort((a, b) => b.totalMinutes - a.totalMinutes || b.logCount - a.logCount);

    const periodDays = inclusiveDaysBetween(input.from, input.to);
    const comparison = comparePlanVsActual({
      duties: doc.duties,
      actualStats,
      periodDays,
    });

    return {
      success: true,
      workspace: {
        team,
        me: { userId, name },
        members,
        categories,
        canEdit,
        activeWorkDays: Number(dayCountRows[0]?.activeWorkDays) || 0,
        doc,
        actualStats,
        comparison,
      },
    };
  } catch (err) {
    return toFailure(err, "직무조사표 조회");
  }
}

/**
 * 직무조사표(Ⅰ~Ⅴ장) 저장
 * - 본인 문서(또는 관리자)만 저장 가능하며, 모든 세부업무의 연간 공수 및 업무비중(100.0%)을 서버에서 다시 검증·계산합니다.
 */
export async function saveJobSurvey(
  input: SaveJobSurveyInput
): Promise<JobSurveyResult<{ surveyId: number; revNo: number; updatedAt: string; duties: JobSurveyDutyComputed[] }>> {
  try {
    const ctx = await resolveWorkTeamContext();
    const { db, userId, actor, team } = ctx;
    const surveyYear = validateYear(input?.surveyYear);
    const targetUserId = (input?.targetUserId || userId).trim();

    if (!sameUser(targetUserId, userId) && !team.isAdmin) {
      throw new JobSurveyInputError("본인의 직무조사표만 수정·저장할 수 있습니다.");
    }

    const deptName = String(input.deptName ?? "").trim().slice(0, 100) || team.teamName;
    const jobTitle = String(input.jobTitle ?? "").trim().slice(0, 150);
    if (!jobTitle) {
      throw new JobSurveyInputError("Ⅰ. 기본사항의 '직무명'을 입력해 주세요. (예: 전산기획, 내수영업, 원가관리)");
    }

    const positionName = String(input.positionName ?? "").trim().slice(0, 60);
    const supervisorName = String(input.supervisorName ?? "").trim().slice(0, 150);
    const subordinateNames = String(input.subordinateNames ?? "").trim().slice(0, 300);
    const reviewer1Name = String(input.reviewer1Name ?? "").trim().slice(0, 100);
    const reviewer2Name = String(input.reviewer2Name ?? "").trim().slice(0, 100);
    const status: SurveyStatus = isSurveyStatus(input.status) ? input.status : "작성중";
    const jobOverview = String(input.jobOverview ?? "").replace(/\r\n?/g, "\n").trim().slice(0, 10_000);
    const purposes = normalizeJobPurposes(input.purposes);
    const spec = normalizeJobSurveySpec(input.spec);

    const rawDuties = Array.isArray(input.duties) ? input.duties : [];
    if (rawDuties.length > 100) {
      throw new JobSurveyInputError("세부업무는 최대 100개까지 등록할 수 있습니다.");
    }
    const nonEmptyDuties = rawDuties.filter(
      (d) => String(d?.unitWork ?? "").trim() !== "" || String(d?.processDesc ?? "").trim() !== ""
    );
    for (let i = 0; i < nonEmptyDuties.length; i++) {
      if (!String(nonEmptyDuties[i].unitWork ?? "").trim()) {
        throw new JobSurveyInputError(`Ⅳ. 직무내용 ${i + 1}번째 행의 '단위업무'를 입력해 주세요.`);
      }
      if (!String(nonEmptyDuties[i].processDesc ?? "").trim()) {
        throw new JobSurveyInputError(`Ⅳ. 직무내용 ${i + 1}번째 행의 '세부업무 수행절차'를 입력해 주세요.`);
      }
    }

    const duties = recalculateDuties(nonEmptyDuties);

    const secrets = findSecretKinds(
      jobOverview,
      ...duties.map((d) => d.processDesc),
      spec.requiredKnowledge,
      spec.requiredTraining,
      spec.requiredSkills
    );
    if (secrets.length > 0) {
      throw new JobSurveyInputError(
        `직무조사표 본문에 ${secrets.join(", ")}로 보이는 민감 정보가 포함되어 있습니다. 제거 후 저장해 주세요.`,
        "SECRET"
      );
    }

    const purposesJson = JSON.stringify(purposes);
    const specJson = JSON.stringify(spec);
    const clientRevNo = Number(input.revNo) || 0;

    const saved = await db.$transaction(
      async (tx) => {
        const existing = await tx.$queryRaw<Array<{ surveyId: bigint | number; revNo: number }>>`
          SELECT surveyId, revNo
          FROM dbo.DuksanPortal_JobSurvey WITH (UPDLOCK, HOLDLOCK)
          WHERE userId = ${targetUserId} AND surveyYear = ${surveyYear}
        `;

        let surveyId: number;
        let nextRevNo: number;

        if (!existing[0]) {
          const inserted = await tx.$queryRaw<Array<{ surveyId: bigint | number; updatedAt: string }>>`
            INSERT INTO dbo.DuksanPortal_JobSurvey
              (userId, surveyYear, teamCode, deptName, jobTitle, positionName,
               supervisorName, subordinateNames, reviewer1Name, reviewer2Name,
               status, jobOverview, purposesJson, specJson, revNo, createdBy, updatedBy)
            OUTPUT INSERTED.surveyId, CONVERT(NVARCHAR(19), INSERTED.updatedAt, 120) AS updatedAt
            VALUES
              (${targetUserId}, ${surveyYear}, ${team.teamCode}, ${deptName}, ${jobTitle}, ${positionName || null},
               ${supervisorName || null}, ${subordinateNames || null}, ${reviewer1Name || null}, ${reviewer2Name || null},
               ${status}, ${jobOverview || null}, ${purposesJson}, ${specJson}, 1, ${actor}, ${actor})
          `;
          surveyId = Number(inserted[0].surveyId);
          nextRevNo = 1;
        } else {
          const curRev = Number(existing[0].revNo);
          if (clientRevNo > 0 && curRev !== clientRevNo) {
            throw new JobSurveyInputError(
              "다른 창에서 먼저 저장된 직무조사표가 있습니다. 새로고침 후 다시 저장해 주세요.",
              "CONFLICT"
            );
          }
          surveyId = Number(existing[0].surveyId);
          nextRevNo = curRev + 1;

          await tx.$executeRaw`
            UPDATE dbo.DuksanPortal_JobSurvey
            SET deptName = ${deptName},
                jobTitle = ${jobTitle},
                positionName = ${positionName || null},
                supervisorName = ${supervisorName || null},
                subordinateNames = ${subordinateNames || null},
                reviewer1Name = ${reviewer1Name || null},
                reviewer2Name = ${reviewer2Name || null},
                status = ${status},
                jobOverview = ${jobOverview || null},
                purposesJson = ${purposesJson},
                specJson = ${specJson},
                revNo = ${nextRevNo},
                updatedBy = ${actor},
                updatedAt = GETDATE()
            WHERE surveyId = ${surveyId}
          `;
        }

        await tx.$executeRaw`DELETE FROM dbo.DuksanPortal_JobSurveyDuty WHERE surveyId = ${surveyId}`;

        for (let i = 0; i < duties.length; i++) {
          const d = duties[i];
          const categoryCodesStr = d.categoryCodes.join(",").slice(0, 500) || null;
          await tx.$executeRaw`
            INSERT INTO dbo.DuksanPortal_JobSurveyDuty
              (surveyId, sortOrder, unitWork, processDesc, categoryCodes, approverRank,
               difficulty, proficiency, freqPeriod, freqCount, durationValue, durationUnit, annualHours, weightPct)
            VALUES
              (${surveyId}, ${i + 1}, ${d.unitWork}, ${d.processDesc}, ${categoryCodesStr}, ${d.approverRank || null},
               ${d.difficulty}, ${d.proficiency}, ${d.freqPeriod}, ${d.freqCount}, ${d.durationValue}, ${d.durationUnit},
               ${d.annualHours}, ${d.weightPct})
          `;
        }

        const logId = `CHG-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
        await tx.$executeRaw`
          INSERT INTO dbo.DuksanPortal_IT_ChangeLog
            (id, changedDate, targetSheet, targetId, fieldName, beforeValue, afterValue, changedBy, reason, isAuto, createdAt)
          VALUES
            (${logId}, CONVERT(NVARCHAR(10), GETDATE(), 23), N'직무조사표', ${`${targetUserId}:${surveyYear}`},
             N'직무조사표 저장', NULL,
             ${`${deptName} | ${jobTitle} | 세부업무 ${duties.length}건 | 상태=${status}`},
             ${actor}, N'직무조사표 저장 및 업무비중 100% 갱신', 1, GETDATE())
        `;

        const tsRows = await tx.$queryRaw<Array<{ updatedAt: string }>>`
          SELECT CONVERT(NVARCHAR(19), updatedAt, 120) AS updatedAt
          FROM dbo.DuksanPortal_JobSurvey
          WHERE surveyId = ${surveyId}
        `;
        return {
          surveyId,
          revNo: nextRevNo,
          updatedAt: tsRows[0]?.updatedAt || new Date().toISOString().slice(0, 19).replace("T", " "),
        };
      },
      { maxWait: 10_000, timeout: 25_000 }
    );

    return {
      success: true,
      ...saved,
      duties,
    };
  } catch (err) {
    return toFailure(err, "직무조사표 저장");
  }
}

/**
 * 전사 타 부서 확장 시 각 부서원이 자기 부서의 [단위업무(분야) · 세부업무(구분)]을 즉시 추가하여
 * 업무일지 및 직무조사표에 연결할 수 있도록 부서 전용 구분 코드를 등록합니다.
 */
export async function addTeamWorkCategory(input: {
  unitWork: string;
  categoryName: string;
  remark?: string;
}): Promise<JobSurveyResult<{ category: WorkCategoryDto }>> {
  try {
    const ctx = await resolveWorkTeamContext();
    const { db, team } = ctx;
    const unitWork = String(input?.unitWork ?? "").trim().slice(0, 60);
    const categoryName = String(input?.categoryName ?? "").trim().slice(0, 100);
    const remark = String(input?.remark ?? "").trim().slice(0, 300);

    if (!unitWork || !categoryName) {
      throw new JobSurveyInputError("단위업무(분야)와 세부업무 구분명을 모두 입력해 주세요.");
    }

    const existing = await loadTeamCategories(db, team.categoryMajorCode);
    const dup = existing.find(
      (c) => normalizeKey(c.group) === normalizeKey(unitWork) && normalizeKey(c.name) === normalizeKey(categoryName)
    );
    if (dup) {
      if (dup.isActive === false) {
        await db.sysCodeMinor.update({
          where: { majorCode_minorCode: { majorCode: team.categoryMajorCode, minorCode: dup.code } },
          data: { isActive: true, remark: remark || dup.remark || null },
        });
      }
      return { success: true, category: { ...dup, isActive: true } };
    }

    const nextSeq = existing.length + 1;
    const prefix = team.categoryMajorCode === "WORKLOG" ? "WL" : `${team.categoryMajorCode}_`;
    const minorCode = `${prefix}${String(nextSeq).padStart(3, "0")}_${Date.now().toString(36).slice(-3).toUpperCase()}`.slice(0, 30);

    await db.sysCodeMinor.create({
      data: {
        id: `syscode_${team.categoryMajorCode}_${minorCode}`.slice(0, 80),
        majorCode: team.categoryMajorCode,
        minorCode,
        minorName: categoryName,
        sortOrder: nextSeq,
        dictName: unitWork,
        remark: remark || null,
        isActive: true,
      },
    });

    return {
      success: true,
      category: {
        code: minorCode,
        group: unitWork,
        name: categoryName,
        remark,
        isActive: true,
      },
    };
  } catch (err) {
    return toFailure(err, "부서 업무 구분 추가");
  }
}
