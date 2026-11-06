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

export interface StdCostRollupResultDTO {
  id: string;
  versionCode: string;
  itemCode: string;
  itemName: string;
  itemType: string;
  spec: string | null;
  unit: string;
  lowLevelCode: number;
  yieldRate: number;
  slMaterialCost: number;
  slLaborCost: number;
  slVarOverheadCost: number;
  slFixOverheadCost: number;
  slOutsourceCost: number;
  mlMaterialCost: number;
  mlLaborCost: number;
  mlVarOverheadCost: number;
  mlFixOverheadCost: number;
  mlOutsourceCost: number;
  totalStdUnitCost: number;
  calculatedAt: string;
}

export interface StdCostSheetBomItemDTO {
  id: string;
  parentItemCode: string;
  childItemCode: string;
  childItemName: string;
  childItemType: string;
  childUnit: string;
  seqNo: number;
  netQty: number;
  lossRate: number;
  yieldRate: number;
  stdInputQty: number;
  childUnitStdCost: number;
  childMaterialCostContribution: number;
  workCenterCode: string | null;
  workCenterName: string | null;
  stdWorkHours: number;
  laborCostContribution: number;
  varOverheadCostContribution: number;
  fixOverheadCostContribution: number;
  isOutsourced: boolean;
  outsourceVendor: string | null;
  outsourceCostContribution: number;
  rowTotalCost: number;
}

export interface StdCost0003DataResponse {
  versions: StdCostVersionDto[];
  activeVersion: StdCostVersionDto | null;
  rollupResults: StdCostRollupResultDTO[];
  bomCostDetails: StdCostSheetBomItemDTO[];
  jobLogs: StdBatchJobLogDto[];
}

export async function getStdCost0003Data(
  requestedVersionCode?: string
): Promise<StdCost0003DataResponse> {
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
      rollupResults: [],
      bomCostDetails: [],
      jobLogs: [],
    };
  }

  const activeVersion =
    (requestedVersionCode
      ? versions.find((v) => v.versionCode === requestedVersionCode)
      : null) ?? versions[0];

  const versionCode = activeVersion.versionCode;

  const [rollupRaw, bomDetailRaw, jobLogsRaw] = await Promise.all([
    db.$queryRaw<any[]>`
      SELECT
        id, versionCode, itemCode, itemName, itemType, spec, unit, lowLevelCode, yieldRate,
        slMaterialCost, slLaborCost, slVarOverheadCost, slFixOverheadCost, slOutsourceCost,
        mlMaterialCost, mlLaborCost, mlVarOverheadCost, mlFixOverheadCost, mlOutsourceCost,
        totalStdUnitCost, calculatedAt
      FROM dbo.DuksanBI_StdCostRollupResult
      WHERE versionCode = ${versionCode}
      ORDER BY lowLevelCode ASC, itemCode ASC
    `,
    db.$queryRaw<any[]>`
      SELECT
        b.id,
        b.parentItemCode,
        b.childItemCode,
        c.itemName AS childItemName,
        c.itemType AS childItemType,
        c.unit AS childUnit,
        b.seqNo,
        b.netQty,
        b.lossRate,
        b.yieldRate,
        b.stdInputQty,
        c.totalStdUnitCost AS childUnitStdCost,
        b.workCenterCode,
        wc.workCenterName,
        b.stdWorkHours,
        wc.directLaborRate,
        wc.varOverheadRate,
        wc.fixOverheadRate,
        b.isOutsourced,
        b.outsourceVendor,
        b.outsourceUnitCost
      FROM dbo.DuksanBI_StdBomRouting b
      LEFT JOIN dbo.DuksanBI_StdCostRollupResult c
        ON c.versionCode = b.versionCode AND c.itemCode = b.childItemCode
      LEFT JOIN dbo.DuksanBI_StdCostCenterRate wc
        ON wc.versionCode = b.versionCode AND wc.workCenterCode = b.workCenterCode
      WHERE b.versionCode = ${versionCode}
      ORDER BY b.parentItemCode ASC, b.seqNo ASC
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

  const bomCostDetails: StdCostSheetBomItemDTO[] = bomDetailRaw.map((b) => {
    const childUnitStdCost = Number(b.childUnitStdCost ?? 0);
    const stdInputQty = Number(b.stdInputQty ?? 0);
    const stdWorkHours = Number(b.stdWorkHours ?? 0);
    const directLaborRate = Number(b.directLaborRate ?? 0);
    const varOverheadRate = Number(b.varOverheadRate ?? 0);
    const fixOverheadRate = Number(b.fixOverheadRate ?? 0);
    const isOutsourced = Boolean(b.isOutsourced);
    const outsourceCostContribution = isOutsourced ? Number(b.outsourceUnitCost ?? 0) : 0;

    const childMaterialCostContribution =
      Math.round(childUnitStdCost * stdInputQty * 100) / 100;
    const laborCostContribution =
      Math.round(stdWorkHours * directLaborRate * 100) / 100;
    const varOverheadCostContribution =
      Math.round(stdWorkHours * varOverheadRate * 100) / 100;
    const fixOverheadCostContribution =
      Math.round(stdWorkHours * fixOverheadRate * 100) / 100;
    const rowTotalCost =
      Math.round(
        (childMaterialCostContribution +
          laborCostContribution +
          varOverheadCostContribution +
          fixOverheadCostContribution +
          outsourceCostContribution) *
          100
      ) / 100;

    return {
      id: String(b.id),
      parentItemCode: String(b.parentItemCode),
      childItemCode: String(b.childItemCode),
      childItemName: b.childItemName ? String(b.childItemName) : String(b.childItemCode),
      childItemType: b.childItemType ? String(b.childItemType) : "RAW",
      childUnit: b.childUnit ? String(b.childUnit) : "KG",
      seqNo: Number(b.seqNo),
      netQty: Number(b.netQty),
      lossRate: Number(b.lossRate),
      yieldRate: Number(b.yieldRate),
      stdInputQty,
      childUnitStdCost,
      childMaterialCostContribution,
      workCenterCode: b.workCenterCode ? String(b.workCenterCode) : null,
      workCenterName: b.workCenterName ? String(b.workCenterName) : null,
      stdWorkHours,
      laborCostContribution,
      varOverheadCostContribution,
      fixOverheadCostContribution,
      isOutsourced,
      outsourceVendor: b.outsourceVendor ? String(b.outsourceVendor) : null,
      outsourceCostContribution,
      rowTotalCost,
    };
  });

  return {
    versions,
    activeVersion,
    rollupResults: rollupRaw.map((r) => ({
      id: String(r.id),
      versionCode: String(r.versionCode),
      itemCode: String(r.itemCode),
      itemName: String(r.itemName),
      itemType: String(r.itemType),
      spec: r.spec ? String(r.spec) : null,
      unit: String(r.unit),
      lowLevelCode: Number(r.lowLevelCode),
      yieldRate: Number(r.yieldRate),
      slMaterialCost: Number(r.slMaterialCost),
      slLaborCost: Number(r.slLaborCost),
      slVarOverheadCost: Number(r.slVarOverheadCost),
      slFixOverheadCost: Number(r.slFixOverheadCost),
      slOutsourceCost: Number(r.slOutsourceCost),
      mlMaterialCost: Number(r.mlMaterialCost),
      mlLaborCost: Number(r.mlLaborCost),
      mlVarOverheadCost: Number(r.mlVarOverheadCost),
      mlFixOverheadCost: Number(r.mlFixOverheadCost),
      mlOutsourceCost: Number(r.mlOutsourceCost),
      totalStdUnitCost: Number(r.totalStdUnitCost),
      calculatedAt: formatDateTime(r.calculatedAt) ?? "",
    })),
    bomCostDetails,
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
 * SP 2 (dbo.USP_STDCOST_ROLLUP_BATCH) 호출:
 * 저단계 코드(Low-Level Code) 산출 및 Bottom-Up 다단계 BOM 표준원가 일괄 적상 배치 실행
 */
export async function runStdCostRollupBatch(versionCode: string) {
  const { db, actor } = await resolveStdCostContext();

  const trimmedCode = versionCode.trim();
  if (!trimmedCode) {
    throw new Error("적상을 실행할 표준원가 버전 코드가 필요합니다.");
  }

  await db.$executeRaw`
    EXEC dbo.USP_STDCOST_ROLLUP_BATCH
      @VersionCode = ${trimmedCode},
      @ExecutedBy = ${actor}
  `;

  revalidatePath("/user-dashboard");
  return { success: true };
}
