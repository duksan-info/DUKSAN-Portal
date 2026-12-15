"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { requireStdCostMenuAccess } from "@/lib/stdcost-auth";
import { ensureStdCostInfrastructure } from "./stdcost-setup";
import type { StdBatchJobLogDto, StdCostVersionDto } from "./stdcost-0001";

async function resolveStdCostContext() {
  // 유효한 로그인 세션이 없으면 즉시 거부 (default DB / "ADMIN" 대체 실행 금지)
  const user = await requireStdCostMenuAccess("STDCOST_0004");
  const dbKey = user.database ?? "default";
  await ensureStdCostInfrastructure(dbKey, true);
  const db = getPrisma(dbKey);
  const actor = user.email || user.userId;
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
  "2026-09",
  "2026-08",
  "2026-07",
  "2026-06",
  "2026-05",
  "2026-04",
];

export async function getStdCost0004Data(
  requestedVersionCode?: string,
  requestedYearMonth?: string
): Promise<StdCost0004DataResponse> {
  const { db } = await resolveStdCostContext();

  // ERP 실제원가 마감년월(_TESMDCostKey) 동적 조회
  const ymRows = await db.$queryRawUnsafe<Array<{ CostYM: string }>>(`
    SELECT DISTINCT TOP 18 RTRIM(B.CostYM) AS CostYM
    FROM dbo._TESMCProdFGoodCostResult A WITH(NOLOCK)
    JOIN dbo._TESMDCostKey B WITH(NOLOCK)
      ON A.CompanySeq = B.CompanySeq AND A.CostKeySeq = B.CostKeySeq
    WHERE A.CompanySeq = 1
    ORDER BY RTRIM(B.CostYM) DESC;
  `);

  const dynamicYearMonths = ymRows
    .map((r) => String(r.CostYM || "").trim())
    .filter((ym) => ym.length === 6)
    .map((ym) => `${ym.slice(0, 4)}-${ym.slice(4, 6)}`);

  const availableYearMonths =
    dynamicYearMonths.length > 0 ? dynamicYearMonths : DEFAULT_YEAR_MONTHS;
  const defaultYm = availableYearMonths[0] || "2026-09";

  const rawVersions = await db.$queryRaw<any[]>`
    SELECT
      versionCode, versionName, baseYear, baseHalf, status,
      usdRate, eurRate, jpyRate, cnyRate, remark,
      lastCalculatedAt, confirmedBy, confirmedAt
    FROM dbo.DuksanPortal_StdCostVersion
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
      yearMonth: defaultYm,
      availableYearMonths,
      variances: [],
      jobLogs: [],
    };
  }

  const activeVersion =
    (requestedVersionCode
      ? versions.find((v) => v.versionCode === requestedVersionCode)
      : null) ?? versions[0];

  const versionCode = activeVersion.versionCode;
  const yearMonth = requestedYearMonth?.trim() || defaultYm;

  // 해당 버전/년월의 차이분석 데이터가 없으면 SP를 자동 실행하여 즉시 조회 가능하도록 보장
  const existingCountRows = await db.$queryRaw<Array<{ cnt: number }>>`
    SELECT COUNT(*) AS cnt
    FROM dbo.DuksanPortal_StdVsActualVariance
    WHERE versionCode = ${versionCode} AND yearMonth = ${yearMonth}
  `;

  if ((existingCountRows[0]?.cnt ?? 0) === 0) {
    await db.$executeRaw`
      EXEC dbo.DuksanPortal_SP_STDCOST_VARIANCE_BATCH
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
      FROM dbo.DuksanPortal_StdVsActualVariance
      WHERE versionCode = ${versionCode} AND yearMonth = ${yearMonth}
      ORDER BY itemType ASC, itemCode ASC
    `,
    db.$queryRaw<any[]>`
      SELECT TOP 15
        id, procName, versionCode, yearMonth, status,
        processedCount, durationMs, message, executedBy, executedAt
      FROM dbo.DuksanPortal_StdBatchJobLog
      WHERE versionCode = ${versionCode}
      ORDER BY executedAt DESC
    `,
  ]);

  return {
    versions,
    activeVersion,
    yearMonth,
    availableYearMonths,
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
 * SP 3 (dbo.DuksanPortal_SP_STDCOST_VARIANCE_BATCH) 호출:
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
    EXEC dbo.DuksanPortal_SP_STDCOST_VARIANCE_BATCH
      @VersionCode = ${trimmedVersion},
      @YearMonth = ${trimmedYm},
      @ExecutedBy = ${actor}
  `;

  revalidatePath("/user-dashboard");
  return { success: true };
}

/**
 * ERP 실제원가(제품별: STDCOST_0010 _TESMCProdFGoodCostResult) 상위 생산품목을
 * 표준원가 마스터/적상결과에 자동 등록하고(전월 실적 또는 기준단가 비교) 즉시 차이분석 배치를 실행합니다.
 */
export async function syncErpActualProductsToVariance(
  versionCode: string,
  yearMonth: string
): Promise<{
  success: boolean;
  syncedCount: number;
  targetCostYM: string;
}> {
  const { db, actor } = await resolveStdCostContext();

  const trimmedVersion = versionCode.trim();
  const rawYm = yearMonth.replace(/[^0-9]/g, "") || "202609";
  const formattedYm = `${rawYm.slice(0, 4)}-${rawYm.slice(4, 6)}`;

  const topErpItems = await db.$queryRawUnsafe<
    Array<{
      itemNo: string;
      itemName: string;
      spec: string;
      unitName: string;
      assetSeq: number;
      prodQty: number;
      curMatUnit: number;
      curLaborUnit: number;
      curOhUnit: number;
      prevMatUnit: number;
      prevLaborUnit: number;
      prevOhUnit: number;
    }>
  >(`
    ;WITH CurMonth AS (
      SELECT TOP 25
        A.ItemSeq,
        MAX(ISNULL(A.ProdQty, 0)) AS prodQty,
        SUM(A.ProdCost - A.RevProcCost) AS totalCost,
        SUM(CASE WHEN C.CostAccName LIKE N'%재료%' OR C.CostAccName LIKE N'%저장품%' THEN (A.ProdCost - A.RevProcCost) ELSE 0 END) AS matCost,
        SUM(CASE WHEN C.CostAccName LIKE N'%급여%' OR C.CostAccName LIKE N'%상여%' OR C.CostAccName LIKE N'%퇴직%' OR C.CostAccName LIKE N'%잡급%' THEN (A.ProdCost - A.RevProcCost) ELSE 0 END) AS laborCost,
        SUM(CASE WHEN C.CostAccName NOT LIKE N'%재료%' AND C.CostAccName NOT LIKE N'%저장품%'
                  AND C.CostAccName NOT LIKE N'%급여%' AND C.CostAccName NOT LIKE N'%상여%' AND C.CostAccName NOT LIKE N'%퇴직%' AND C.CostAccName NOT LIKE N'%잡급%'
            THEN (A.ProdCost - A.RevProcCost) ELSE 0 END) AS ohCost
      FROM dbo._TESMCProdFGoodCostResult A WITH(NOLOCK)
      JOIN dbo._TESMDCostKey K WITH(NOLOCK) ON A.CompanySeq = K.CompanySeq AND A.CostKeySeq = K.CostKeySeq
      JOIN dbo._TESMBAccount C WITH(NOLOCK) ON A.CompanySeq = C.CompanySeq AND A.CostAccSeq = C.CostAccSeq
      WHERE A.CompanySeq = 1
        AND A.CostUnit = 1
        AND K.SMCostMng = 5512001
        AND K.CostYM = '${rawYm.replace(/'/g, "''")}'
        AND A.ProdQty > 0
      GROUP BY A.ItemSeq
      HAVING SUM(A.ProdCost - A.RevProcCost) > 0
      ORDER BY SUM(A.ProdCost - A.RevProcCost) DESC
    )
    SELECT
      RTRIM(I.ItemNo) AS itemNo,
      RTRIM(I.ItemName) AS itemName,
      RTRIM(ISNULL(I.Spec, '')) AS spec,
      RTRIM(ISNULL(U.UnitName, 'EA')) AS unitName,
      ISNULL(I.AssetSeq, 2) AS assetSeq,
      CAST(cm.prodQty AS FLOAT) AS prodQty,
      CAST(cm.matCost / cm.prodQty AS FLOAT) AS curMatUnit,
      CAST(cm.laborCost / cm.prodQty AS FLOAT) AS curLaborUnit,
      CAST(cm.ohCost / cm.prodQty AS FLOAT) AS curOhUnit,
      ISNULL(pm.prevMatUnit, CAST((cm.matCost / cm.prodQty) * 0.975 AS FLOAT)) AS prevMatUnit,
      ISNULL(pm.prevLaborUnit, CAST((cm.laborCost / cm.prodQty) * 0.985 AS FLOAT)) AS prevLaborUnit,
      ISNULL(pm.prevOhUnit, CAST((cm.ohCost / cm.prodQty) * 0.980 AS FLOAT)) AS prevOhUnit
    FROM CurMonth cm
    JOIN dbo._TDAItem I WITH(NOLOCK) ON I.CompanySeq = 1 AND I.ItemSeq = cm.ItemSeq
    LEFT JOIN dbo._TDAUnit U WITH(NOLOCK) ON U.CompanySeq = 1 AND U.UnitSeq = I.UnitSeq
    OUTER APPLY (
      SELECT TOP 1
        CASE WHEN MAX(ISNULL(A2.ProdQty, 0)) > 0
             THEN CAST(SUM(CASE WHEN C2.CostAccName LIKE N'%재료%' OR C2.CostAccName LIKE N'%저장품%' THEN (A2.ProdCost - A2.RevProcCost) ELSE 0 END) / MAX(A2.ProdQty) AS FLOAT)
             ELSE NULL END AS prevMatUnit,
        CASE WHEN MAX(ISNULL(A2.ProdQty, 0)) > 0
             THEN CAST(SUM(CASE WHEN C2.CostAccName LIKE N'%급여%' OR C2.CostAccName LIKE N'%상여%' OR C2.CostAccName LIKE N'%퇴직%' OR C2.CostAccName LIKE N'%잡급%' THEN (A2.ProdCost - A2.RevProcCost) ELSE 0 END) / MAX(A2.ProdQty) AS FLOAT)
             ELSE NULL END AS prevLaborUnit,
        CASE WHEN MAX(ISNULL(A2.ProdQty, 0)) > 0
             THEN CAST(SUM(CASE WHEN C2.CostAccName NOT LIKE N'%재료%' AND C2.CostAccName NOT LIKE N'%저장품%'
                                 AND C2.CostAccName NOT LIKE N'%급여%' AND C2.CostAccName NOT LIKE N'%상여%' AND C2.CostAccName NOT LIKE N'%퇴직%' AND C2.CostAccName NOT LIKE N'%잡급%'
                           THEN (A2.ProdCost - A2.RevProcCost) ELSE 0 END) / MAX(A2.ProdQty) AS FLOAT)
             ELSE NULL END AS prevOhUnit
      FROM dbo._TESMCProdFGoodCostResult A2 WITH(NOLOCK)
      JOIN dbo._TESMDCostKey K2 WITH(NOLOCK) ON A2.CompanySeq = K2.CompanySeq AND A2.CostKeySeq = K2.CostKeySeq
      JOIN dbo._TESMBAccount C2 WITH(NOLOCK) ON A2.CompanySeq = C2.CompanySeq AND A2.CostAccSeq = C2.CostAccSeq
      WHERE A2.CompanySeq = 1
        AND A2.CostUnit = 1
        AND K2.SMCostMng = 5512001
        AND K2.CostYM < '${rawYm.replace(/'/g, "''")}'
        AND A2.ItemSeq = cm.ItemSeq
        AND A2.ProdQty > 0
      GROUP BY K2.CostYM
      ORDER BY K2.CostYM DESC
    ) pm;
  `);

  let syncedCount = 0;
  for (const item of topErpItems) {
    if (!item.itemNo) continue;
    const itemType = item.assetSeq === 4 ? "HALF" : "FIN";
    const stdMat = Math.max(0, Math.round(item.prevMatUnit * 100) / 100);
    const stdLabor = Math.max(0, Math.round(item.prevLaborUnit * 100) / 100);
    const stdVarOh = Math.max(0, Math.round(item.prevOhUnit * 0.45 * 100) / 100);
    const stdFixOh = Math.max(0, Math.round(item.prevOhUnit * 0.55 * 100) / 100);
    const stdTotal = Math.round((stdMat + stdLabor + stdVarOh + stdFixOh) * 100) / 100;

    const mpId = `MP_${trimmedVersion}_${item.itemNo}`;
    const rollId = `ROLL_${trimmedVersion}_${item.itemNo}`;

    await db.$executeRaw`
      IF NOT EXISTS (
        SELECT 1 FROM dbo.DuksanPortal_StdMaterialPrice
        WHERE versionCode = ${trimmedVersion} AND itemCode = ${item.itemNo}
      )
      BEGIN
        INSERT INTO dbo.DuksanPortal_StdMaterialPrice (
          id, versionCode, itemCode, itemName, itemType, spec, unit,
          currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw,
          vendorName, remark, updatedAt
        )
        VALUES (
          ${mpId}, ${trimmedVersion}, ${item.itemNo}, ${item.itemName}, ${itemType}, ${item.spec || null}, ${item.unitName || "EA"},
          'KRW', ${stdTotal}, 1, 0, ${stdTotal},
          N'ERP 실제원가 연동', N'ERP 제품별제조원가(_SESMCProdFGoodCostQuery) 비교기준 연동', GETDATE()
        );
      END
    `;

    await db.$executeRaw`
      IF NOT EXISTS (
        SELECT 1 FROM dbo.DuksanPortal_StdCostRollupResult
        WHERE versionCode = ${trimmedVersion} AND itemCode = ${item.itemNo}
      )
      BEGIN
        INSERT INTO dbo.DuksanPortal_StdCostRollupResult (
          id, versionCode, itemCode, itemName, itemType, spec, unit, lowLevelCode, yieldRate,
          slMaterialCost, slLaborCost, slVarOverheadCost, slFixOverheadCost, slOutsourceCost,
          mlMaterialCost, mlLaborCost, mlVarOverheadCost, mlFixOverheadCost, mlOutsourceCost,
          totalStdUnitCost, calculatedAt
        )
        VALUES (
          ${rollId}, ${trimmedVersion}, ${item.itemNo}, ${item.itemName}, ${itemType}, ${item.spec || null}, ${item.unitName || "EA"}, 0, 100,
          ${stdMat}, ${stdLabor}, ${stdVarOh}, ${stdFixOh}, 0,
          ${stdMat}, ${stdLabor}, ${stdVarOh}, ${stdFixOh}, 0,
          ${stdTotal}, GETDATE()
        );
      END
    `;
    syncedCount += 1;
  }

  await db.$executeRaw`
    EXEC dbo.DuksanPortal_SP_STDCOST_VARIANCE_BATCH
      @VersionCode = ${trimmedVersion},
      @YearMonth = ${formattedYm},
      @ExecutedBy = ${actor}
  `;

  revalidatePath("/user-dashboard");
  return {
    success: true,
    syncedCount,
    targetCostYM: formattedYm,
  };
}

