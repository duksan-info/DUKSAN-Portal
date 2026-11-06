"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { ensureStdCostInfrastructure } from "./stdcost-setup";
import type { StdBatchJobLogDto, StdCostVersionDto } from "./stdcost-0001";

async function resolveStdCostContext() {
  const user =
    (await getCurrentUser("USER")) ||
    (await getCurrentUser("ADMIN")) ||
    (await getCurrentUser());
  const dbKey = user?.database ?? "default";
  await ensureStdCostInfrastructure(dbKey, true);
  const db = getPrisma(dbKey);
  const actor = user?.email || user?.userId || "ADMIN";
  return { db, actor, user };
}

function formatDateTime(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return val.toISOString().slice(0, 19).replace("T", " ");
  }
  return String(val).slice(0, 19).replace("T", " ");
}

export interface StdVsActualVarianceDTO {
  id: string;
  versionCode: string;
  yearMonth: string;
  itemCode: string;
  itemName: string;
  itemType: string;
  unit: string;
  actualProdQty: number;
  stdUnitCost: number;
  actualUnitCost: number;
  stdTotalCost: number;
  actualTotalCost: number;
  matVariance: number;
  laborVariance: number;
  overheadVariance: number;
  outsourceVariance: number;
  priceVariance: number;
  usageVariance: number;
  volumeVariance: number;
  totalVariance: number;
  varianceRate: number;
  analyzedAt: string;
}

export interface StdCost0004DataResponse {
  versions: StdCostVersionDto[];
  activeVersion: StdCostVersionDto | null;
  yearMonth: string;
  availableYearMonths: string[];
  variances: StdVsActualVarianceDTO[];
  jobLogs: StdBatchJobLogDto[];
}

const DEFAULT_YEAR_MONTHS = [
  "2026-01",
  "2026-02",
  "2026-03",
  "2026-04",
  "2026-05",
  "2026-06",
];

export async function getStdCost0004Data(
  requestedVersionCode?: string,
  requestedYearMonth?: string
): Promise<StdCost0004DataResponse> {
  const { db } = await resolveStdCostContext();

  const rawVersions = await db.$queryRaw<any[]>`
    SELECT
      versionCode, versionName, baseYear, baseHalf, status,
      usdRate, eurRate, jpyRate, cnyRate, remark,
      lastCalculatedAt, confirmedBy, confirmedAt
    FROM dbo.DuksanBI_StdCostVersion
    ORDER BY baseYear DESC, versionCode ASC
  `;

  const versions: StdCostVersionDto[] = rawVersions.map((v) => ({
    versionCode: String(v.versionCode),
    versionName: String(v.versionName),
    baseYear: String(v.baseYear),
    baseHalf: String(v.baseHalf),
    status: String(v.status),
    usdRate: Number(v.usdRate),
    eurRate: Number(v.eurRate),
    jpyRate: Number(v.jpyRate),
    cnyRate: Number(v.cnyRate),
    remark: v.remark ? String(v.remark) : null,
    lastCalculatedAt: formatDateTime(v.lastCalculatedAt),
    confirmedBy: v.confirmedBy ? String(v.confirmedBy) : null,
    confirmedAt: formatDateTime(v.confirmedAt),
  }));

  if (versions.length === 0) {
    return {
      versions: [],
      activeVersion: null,
      yearMonth: "2026-04",
      availableYearMonths: DEFAULT_YEAR_MONTHS,
      variances: [],
      jobLogs: [],
    };
  }

  const activeVersion =
    (requestedVersionCode
      ? versions.find((v) => v.versionCode === requestedVersionCode)
      : null) ?? versions[0];

  const versionCode = activeVersion.versionCode;
  const yearMonth = requestedYearMonth?.trim() || "2026-04";

  // 해당 버전/년월의 차이분석 데이터가 없으면 SP를 자동 실행하여 즉시 조회 가능하도록 보장
  const existingCountRows = await db.$queryRaw<Array<{ cnt: number }>>`
    SELECT COUNT(*) AS cnt
    FROM dbo.DuksanBI_StdVsActualVariance
    WHERE versionCode = ${versionCode} AND yearMonth = ${yearMonth}
  `;

  if ((existingCountRows[0]?.cnt ?? 0) === 0) {
    await db.$executeRaw`
      EXEC dbo.USP_STDCOST_VARIANCE_BATCH
        @VersionCode = ${versionCode},
        @YearMonth = ${yearMonth},
        @ExecutedBy = ${"SYSTEM"}
    `;
  }

  const [variancesRaw, jobLogsRaw] = await Promise.all([
    db.$queryRaw<any[]>`
      SELECT
        id, versionCode, yearMonth, itemCode, itemName, itemType, unit,
        actualProdQty, stdUnitCost, actualUnitCost, stdTotalCost, actualTotalCost,
        matVariance, laborVariance, overheadVariance, outsourceVariance,
        priceVariance, usageVariance, volumeVariance, totalVariance, varianceRate, analyzedAt
      FROM dbo.DuksanBI_StdVsActualVariance
      WHERE versionCode = ${versionCode} AND yearMonth = ${yearMonth}
      ORDER BY itemType ASC, itemCode ASC
    `,
    db.$queryRaw<any[]>`
      SELECT TOP 15
        id, procName, versionCode, yearMonth, status,
        processedCount, durationMs, message, executedBy, executedAt
      FROM dbo.DuksanBI_StdBatchJobLog
      WHERE versionCode = ${versionCode}
      ORDER BY executedAt DESC
    `,
  ]);

  return {
    versions,
    activeVersion,
    yearMonth,
    availableYearMonths: DEFAULT_YEAR_MONTHS,
    variances: variancesRaw.map((v) => ({
      id: String(v.id),
      versionCode: String(v.versionCode),
      yearMonth: String(v.yearMonth),
      itemCode: String(v.itemCode),
      itemName: String(v.itemName),
      itemType: String(v.itemType),
      unit: String(v.unit),
      actualProdQty: Number(v.actualProdQty),
      stdUnitCost: Number(v.stdUnitCost),
      actualUnitCost: Number(v.actualUnitCost),
      stdTotalCost: Number(v.stdTotalCost),
      actualTotalCost: Number(v.actualTotalCost),
      matVariance: Number(v.matVariance),
      laborVariance: Number(v.laborVariance),
      overheadVariance: Number(v.overheadVariance),
      outsourceVariance: Number(v.outsourceVariance),
      priceVariance: Number(v.priceVariance),
      usageVariance: Number(v.usageVariance),
      volumeVariance: Number(v.volumeVariance),
      totalVariance: Number(v.totalVariance),
      varianceRate: Number(v.varianceRate),
      analyzedAt: formatDateTime(v.analyzedAt) ?? "",
    })),
    jobLogs: jobLogsRaw.map((l) => ({
      id: String(l.id),
      procName: String(l.procName),
      versionCode: String(l.versionCode),
      yearMonth: l.yearMonth ? String(l.yearMonth) : null,
      status: String(l.status),
      processedCount: Number(l.processedCount),
      durationMs: Number(l.durationMs),
      message: l.message ? String(l.message) : null,
      executedBy: l.executedBy ? String(l.executedBy) : null,
      executedAt: formatDateTime(l.executedAt) ?? "",
    })),
  };
}

/**
 * SP 3 (dbo.USP_STDCOST_VARIANCE_BATCH) 호출:
 * 월별 실제 결산원가 대비 표준원가 차이(가격차이/수량차이/조업도차이) 일괄 산출 배치 실행
 */
export async function runStdCostVarianceBatch(versionCode: string, yearMonth: string) {
  const { db, actor } = await resolveStdCostContext();

  const trimmedVersion = versionCode.trim();
  const trimmedYm = yearMonth.trim() || "2026-04";

  if (!trimmedVersion) {
    throw new Error("차이분석을 실행할 표준원가 버전 코드가 필요합니다.");
  }

  await db.$executeRaw`
    EXEC dbo.USP_STDCOST_VARIANCE_BATCH
      @VersionCode = ${trimmedVersion},
      @YearMonth = ${trimmedYm},
      @ExecutedBy = ${actor}
  `;

  revalidatePath("/user-dashboard");
  return { success: true };
}
