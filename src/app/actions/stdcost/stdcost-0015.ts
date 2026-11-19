"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { ensureStdCostInfrastructure } from "./stdcost-setup";
import type { StdCostVersionDto } from "./stdcost-0001";

async function resolveStdCostContext() {
  let user = null;
  try {
    user =
      (await getCurrentUser("USER")) ||
      (await getCurrentUser("ADMIN")) ||
      (await getCurrentUser());
  } catch {}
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

function escapeXml(str: string | undefined | null): string {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function normalizeYM(ym: string | undefined, fallback: string): string {
  if (!ym) return fallback;
  const cleaned = ym.replace(/[^0-9]/g, "");
  return cleaned.length === 6 ? cleaned : fallback;
}

export interface ErpProdProcCostRow {
  rowKey: string;
  itemSeq: number;
  itemNo: string;
  itemName: string;
  spec: string;
  assetSeq: number;
  assetName: string;
  classLName: string;
  classMName: string;
  classSName: string;
  procSeq: number;
  procName: string;
  assyItemSeq: number;
  assyItemNo: string;
  assyItemName: string;
  workOrderSeq: number;
  workOrderNo: string;
  // 수량 수불
  preQty: number; // 전월재공수량
  prodQty: number; // 생산수량
  inQty: number; // 입고수량
  outQty: number; // 출고수량
  sumOutQty: number; // 입고수량+출고수량
  updateQty: number; // 재공조정수량
  procQty: number; // 기말재공수량
  // 금액 (전월재공)
  preCost: number;
  preMat: number;
  preLabor: number;
  preExp: number;
  // 금액 (당월투입)
  totalAmt: number; // 당월투입금액 (InputMat + InputLabor + InputExp)
  inputMat: number;
  inputLabor: number;
  inputExp: number;
  // 금액 (당월반제품투입 & 전공정투입)
  subFGoodCost: number;
  subFGoodMat: number;
  subFGoodLabor: number;
  subFGoodExp: number;
  inPutProcAmt: number;
  inPutProcMat: number;
  inPutProcLabor: number;
  inPutProcExp: number;
  // 금액 (당월제품제조원가)
  prodAmt: number;
  prodAmtUnit: number; // 단위당 제조원가
  prodMat: number;
  prodLabor: number;
  prodExp: number;
  // 금액 (기말재공)
  procAmt: number;
  procMat: number;
  procLabor: number;
  procExp: number;
  // 기타
  updateAmt: number;
  lotConvQty: number;
  lotConvCost: number;
  disUseQty: number;
  disUseCost: number;
  // 단위당 원가요소
  unitMatCost: number;
  unitLaborCost: number;
  unitExpCost: number;
  // 표준원가 비교
  isRegisteredInStd: boolean;
  stdTotalUnitCost: number | null;
  unitCostDiff: number | null;
  diffRatePct: number | null;
}

export interface ErpProcCostSummaryRow {
  procSeq: number;
  procName: string;
  itemCount: number;
  rowCount: number;
  sumPreQty: number;
  sumProdQty: number;
  sumInQty: number;
  sumOutQty: number;
  sumSumOutQty: number;
  sumProcQty: number;
  sumPreCost: number;
  sumTotalAmt: number;
  sumInputMat: number;
  sumInputLabor: number;
  sumInputExp: number;
  sumSubFGoodCost: number;
  sumInPutProcAmt: number;
  sumProdAmt: number;
  sumProdMat: number;
  sumProdLabor: number;
  sumProdExp: number;
  sumProcAmt: number;
  avgUnitProdCost: number;
  avgUnitConversionCost: number; // 단위당 가공비(노무비+경비)
  laborSharePct: number;
  expSharePct: number;
  matSharePct: number;
}

export interface StdCost0015Filter {
  versionCode?: string;
  costYMFr?: string;
  costYMTo?: string;
  costUnit?: string;
  assetSeq?: string;
  procSeq?: string;
  itemNo?: string;
  itemName?: string;
  assyItemNo?: string;
  assyItemName?: string;
  procName?: string;
  classKeyword?: string;
  metaOnly?: boolean;
}

export interface StdCost0015PageData {
  versions: StdCostVersionDto[];
  selectedVersionCode: string;
  availableCostYMs: string[];
  latestCostYM: string;
  assetOptions: Array<{ assetSeq: number; assetName: string }>;
  procOptions: Array<{ procSeq: number; procName: string }>;
  totals: {
    rowCount: number;
    uniqueItemCount: number;
    uniqueProcCount: number;
    sumPreQty: number;
    sumProdQty: number;
    sumInQty: number;
    sumOutQty: number;
    sumSumOutQty: number;
    sumUpdateQty: number;
    sumProcQty: number;
    sumPreCost: number;
    sumTotalAmt: number;
    sumInputMat: number;
    sumInputLabor: number;
    sumInputExp: number;
    sumSubFGoodCost: number;
    sumInPutProcAmt: number;
    sumProdAmt: number;
    sumProdAmtUnit: number;
    sumProdMat: number;
    sumProdLabor: number;
    sumProdExp: number;
    sumProcAmt: number;
    registeredInStdCount: number;
  };
  rows: ErpProdProcCostRow[];
  procSummaries: ErpProcCostSummaryRow[];
}

export async function getStdCost0015Data(
  filter?: StdCost0015Filter
): Promise<StdCost0015PageData> {
  const { db } = await resolveStdCostContext();

  const rawVersions = await db.$queryRaw<Array<Record<string, unknown>>>`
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
    lastCalculatedAt: formatDateTime(v.lastCalculatedAt as Date | string | null),
    confirmedBy: v.confirmedBy ? String(v.confirmedBy) : null,
    confirmedAt: formatDateTime(v.confirmedAt as Date | string | null),
  }));

  const selectedVersion =
    versions.find((v) => v.versionCode === filter?.versionCode) ??
    versions[0] ??
    null;
  const selectedVersionCode = selectedVersion?.versionCode ?? "2026-H1-STD";

  const ymRows = await db.$queryRawUnsafe<Array<{ CostYM: string }>>(`
    SELECT DISTINCT TOP 24 RTRIM(B.CostYM) AS CostYM
    FROM dbo._TESMCProdFGoodCostResult A WITH(NOLOCK)
    JOIN dbo._TESMDCostKey B WITH(NOLOCK)
      ON A.CompanySeq = B.CompanySeq AND A.CostKeySeq = B.CostKeySeq
    WHERE A.CompanySeq = 1
    ORDER BY RTRIM(B.CostYM) DESC;
  `);
  const availableCostYMs = ymRows
    .map((r) => String(r.CostYM || "").trim())
    .filter(Boolean);
  const latestCostYM = availableCostYMs[0] || "202609";

  const assetOptions = await db.$queryRawUnsafe<
    Array<{ assetSeq: number; assetName: string }>
  >(`
    SELECT AssetSeq AS assetSeq, AssetName AS assetName
    FROM dbo._TDAItemAsset WITH(NOLOCK)
    WHERE CompanySeq = 1 AND AssetSeq IN (2, 4, 1, 5, 6, 7)
    ORDER BY CASE AssetSeq WHEN 2 THEN 1 WHEN 4 THEN 2 WHEN 1 THEN 3 ELSE 9 END, AssetSeq;
  `);

  const procOptions = await db.$queryRawUnsafe<
    Array<{ procSeq: number; procName: string }>
  >(`
    SELECT DISTINCT A.ProcSeq AS procSeq, ISNULL(B.ProcName, CONCAT(N'공정#', A.ProcSeq)) AS procName
    FROM dbo._TESMCProdFGoodCostResult A WITH(NOLOCK)
    LEFT JOIN dbo._TPDBaseProcess B WITH(NOLOCK)
      ON A.CompanySeq = B.CompanySeq AND A.ProcSeq = B.ProcSeq
    WHERE A.CompanySeq = 1 AND A.ProcSeq > 0
    ORDER BY A.ProcSeq;
  `);

  const stdRollupMap = new Map<string, number>();
  if (selectedVersionCode) {
    const stdRows = await db.$queryRaw<
      Array<{ itemCode: string; totalStdUnitCost: number }>
    >`
      SELECT itemCode, CAST(totalStdUnitCost AS FLOAT) AS totalStdUnitCost
      FROM dbo.DuksanBI_StdCostRollupResult
      WHERE versionCode = ${selectedVersionCode}
    `;
    for (const r of stdRows) {
      stdRollupMap.set(r.itemCode, Number(r.totalStdUnitCost || 0));
    }
  }

  if (filter?.metaOnly) {
    return {
      versions,
      selectedVersionCode,
      availableCostYMs,
      latestCostYM,
      assetOptions,
      procOptions,
      totals: {
        rowCount: 0,
        uniqueItemCount: 0,
        uniqueProcCount: 0,
        sumPreQty: 0,
        sumProdQty: 0,
        sumInQty: 0,
        sumOutQty: 0,
        sumSumOutQty: 0,
        sumUpdateQty: 0,
        sumProcQty: 0,
        sumPreCost: 0,
        sumTotalAmt: 0,
        sumInputMat: 0,
        sumInputLabor: 0,
        sumInputExp: 0,
        sumSubFGoodCost: 0,
        sumInPutProcAmt: 0,
        sumProdAmt: 0,
        sumProdAmtUnit: 0,
        sumProdMat: 0,
        sumProdLabor: 0,
        sumProdExp: 0,
        sumProcAmt: 0,
        registeredInStdCount: stdRollupMap.size,
      },
      rows: [],
      procSummaries: [],
    };
  }

  const costYMFr = normalizeYM(filter?.costYMFr, latestCostYM);
  const costYMTo = normalizeYM(filter?.costYMTo, costYMFr);
  const costUnit =
    filter?.costUnit && filter.costUnit !== "ALL" ? filter.costUnit.trim() : "";
  const assetSeqTag =
    filter?.assetSeq && filter.assetSeq !== "ALL"
      ? `<AssetSeq>${escapeXml(filter.assetSeq)}</AssetSeq>`
      : `<AssetSeq />`;
  const procSeqTag =
    filter?.procSeq && filter.procSeq !== "ALL"
      ? `<ProcSeq>${escapeXml(filter.procSeq)}</ProcSeq>`
      : `<ProcSeq />`;
  const costUnitTag = costUnit
    ? `<CostUnit>${escapeXml(costUnit)}</CostUnit>`
    : `<CostUnit />`;

  const xmlDocument = `<ROOT>
  <DataBlock1>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock1</TABLE_NAME>
    <IsChangedMst>0</IsChangedMst>
    <RptUnit />
    <SMCostMng>5512001</SMCostMng>
    <PlanYear />
    <FSDomainSeq>11</FSDomainSeq>
    <CostMngAmdSeq />
    <WorkOrderNo />
    ${assetSeqTag}
    ${costUnitTag}
    <CostYMFr>${escapeXml(costYMFr)}</CostYMFr>
    <CostYMTo>${escapeXml(costYMTo)}</CostYMTo>
    <ItemSeq />
    <ItemNo>${escapeXml(filter?.itemNo?.trim())}</ItemNo>
    <ItemClassKind />
    <ItemClassKindName />
    <ItemClassSeq />
    <AssyItemSeq />
    <AssyItemNo>${escapeXml(filter?.assyItemNo?.trim())}</AssyItemNo>
    ${procSeqTag}
  </DataBlock1>
</ROOT>`;

  const rawRows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(`
    EXEC dbo._SESMCProdFGoodCostForProcMngQuery
      @xmlDocument = N'${xmlDocument.replace(/'/g, "''")}',
      @xmlFlags = 2,
      @ServiceSeq = 3135,
      @WorkingTag = N'',
      @CompanySeq = 1,
      @LanguageSeq = 1,
      @UserSeq = 260,
      @PgmSeq = 5896;
  `);

  const itemNameFilter = filter?.itemName?.trim().toLowerCase() || "";
  const assyItemNameFilter = filter?.assyItemName?.trim().toLowerCase() || "";
  const procNameFilter = filter?.procName?.trim().toLowerCase() || "";
  const classKwFilter = filter?.classKeyword?.trim().toLowerCase() || "";

  let sumPreQty = 0;
  let sumProdQty = 0;
  let sumInQty = 0;
  let sumOutQty = 0;
  let sumSumOutQty = 0;
  let sumUpdateQty = 0;
  let sumProcQty = 0;
  let sumPreCost = 0;
  let sumTotalAmt = 0;
  let sumInputMat = 0;
  let sumInputLabor = 0;
  let sumInputExp = 0;
  let sumSubFGoodCost = 0;
  let sumInPutProcAmt = 0;
  let sumProdAmt = 0;
  let sumProdAmtUnit = 0;
  let sumProdMat = 0;
  let sumProdLabor = 0;
  let sumProdExp = 0;
  let sumProcAmt = 0;
  let registeredInStdCount = 0;

  const uniqueItemSet = new Set<string>();
  const uniqueProcSet = new Set<number>();
  const procMap = new Map<
    number,
    {
      procSeq: number;
      procName: string;
      itemSet: Set<string>;
      rowCount: number;
      sumPreQty: number;
      sumProdQty: number;
      sumInQty: number;
      sumOutQty: number;
      sumSumOutQty: number;
      sumProcQty: number;
      sumPreCost: number;
      sumTotalAmt: number;
      sumInputMat: number;
      sumInputLabor: number;
      sumInputExp: number;
      sumSubFGoodCost: number;
      sumInPutProcAmt: number;
      sumProdAmt: number;
      sumProdMat: number;
      sumProdLabor: number;
      sumProdExp: number;
      sumProcAmt: number;
    }
  >();

  const rows: ErpProdProcCostRow[] = [];

  for (let idx = 0; idx < rawRows.length; idx++) {
    const r = rawRows[idx];
    const itemNo = String(r.ItemNo || "").trim();
    const itemName = String(r.ItemName || "").trim();
    if (!itemNo && !itemName) continue;

    const spec = String(r.Spec || "").trim();
    const assetSeq = Number(r.AssetSeq || 0);
    const assetName = String(r.AssetName || "").trim();
    const classLName = String(r.UMItemClassLName || "").trim();
    const classMName = String(r.UMItemClassMName || "").trim();
    const classSName = String(r.UMItemClassSName || "").trim();
    const procSeq = Number(r.ProcSeq || 0);
    const procName = String(r.ProcName || "").trim();
    const assyItemSeq = Number(r.AssyItemSeq || 0);
    const assyItemNo = String(r.AssyItemNo || "").trim();
    const assyItemName = String(r.AssyItemName || "").trim();

    if (itemNameFilter && !itemName.toLowerCase().includes(itemNameFilter)) {
      continue;
    }
    if (
      assyItemNameFilter &&
      !assyItemName.toLowerCase().includes(assyItemNameFilter)
    ) {
      continue;
    }
    if (procNameFilter && !procName.toLowerCase().includes(procNameFilter)) {
      continue;
    }
    if (classKwFilter) {
      const combinedClass =
        `${classLName} ${classMName} ${classSName}`.toLowerCase();
      if (!combinedClass.includes(classKwFilter)) continue;
    }

    const preQty = Number(r.PreQty || 0);
    const prodQty = Number(r.ProdQty || 0);
    const inQty = Number(r.InQty || 0);
    const outQty = Number(r.OutQty || 0);
    const rowSumOutQty = Number(r.SumOutQty ?? inQty + outQty);
    const updateQty = Number(r.UpdateQty || 0);
    const procQty = Number(r.ProcQty || 0);

    const preCost = Number(r.PreCost || 0);
    const preMat = Number(r.PreMat || 0);
    const preLabor = Number(r.PreLabor || 0);
    const preExp = Number(r.PreExp || 0);

    const totalAmt = Number(r.TotalAmt || 0);
    const inputMat = Number(r.InputMat || 0);
    const inputLabor = Number(r.InputLabor || 0);
    const inputExp = Number(r.InputExp || 0);

    const subFGoodCost = Number(r.SubFGoodCost || 0);
    const subFGoodMat = Number(r.SubFGoodMat || 0);
    const subFGoodLabor = Number(r.SubFGoodLabor || 0);
    const subFGoodExp = Number(r.SubFGoodExp || 0);

    const inPutProcAmt = Number(r.InPutProcAmt || 0);
    const inPutProcMat = Number(r.InPutProcMat || 0);
    const inPutProcLabor = Number(r.InPutProcLabor || 0);
    const inPutProcExp = Number(r.InPutProcExp || 0);

    const prodAmt = Number(r.ProdAmt || 0);
    const prodAmtUnit = Number(r.ProdAmtUnit || 0);
    const prodMat = Number(r.ProdMat || 0);
    const prodLabor = Number(r.ProdLabor || 0);
    const prodExp = Number(r.ProdExp || 0);

    const procAmt = Number(r.ProcAmt || 0);
    const procMat = Number(r.ProcMat || 0);
    const procLabor = Number(r.ProcLabor || 0);
    const procExp = Number(r.ProcExp || 0);

    const updateAmt = Number(r.UpdateAmt || 0);
    const lotConvQty = Number(r.LotConvQty || 0);
    const lotConvCost = Number(r.LotConvCost || 0);
    const disUseQty = Number(r.DisUseQty || 0);
    const disUseCost = Number(r.DisUseCost || 0);

    const baseQty = inQty > 0 ? inQty : prodQty > 0 ? prodQty : 0;
    const unitMatCost = baseQty > 0 ? prodMat / baseQty : 0;
    const unitLaborCost = baseQty > 0 ? prodLabor / baseQty : 0;
    const unitExpCost = baseQty > 0 ? prodExp / baseQty : 0;

    const stdTotalUnitCost = stdRollupMap.has(itemNo)
      ? (stdRollupMap.get(itemNo) ?? null)
      : null;
    const isRegisteredInStd = stdTotalUnitCost !== null;
    if (isRegisteredInStd) registeredInStdCount++;

    const unitCostDiff =
      stdTotalUnitCost !== null && prodAmtUnit > 0
        ? prodAmtUnit - stdTotalUnitCost
        : null;
    const diffRatePct =
      unitCostDiff !== null && stdTotalUnitCost && stdTotalUnitCost > 0
        ? (unitCostDiff / stdTotalUnitCost) * 100
        : null;

    sumPreQty += preQty;
    sumProdQty += prodQty;
    sumInQty += inQty;
    sumOutQty += outQty;
    sumSumOutQty += rowSumOutQty;
    sumUpdateQty += updateQty;
    sumProcQty += procQty;
    sumPreCost += preCost;
    sumTotalAmt += totalAmt;
    sumInputMat += inputMat;
    sumInputLabor += inputLabor;
    sumInputExp += inputExp;
    sumSubFGoodCost += subFGoodCost;
    sumInPutProcAmt += inPutProcAmt;
    sumProdAmt += prodAmt;
    sumProdAmtUnit += prodAmtUnit;
    sumProdMat += prodMat;
    sumProdLabor += prodLabor;
    sumProdExp += prodExp;
    sumProcAmt += procAmt;

    uniqueItemSet.add(itemNo);
    uniqueProcSet.add(procSeq);

    const existingProc = procMap.get(procSeq) || {
      procSeq,
      procName: procName || `공정#${procSeq}`,
      itemSet: new Set<string>(),
      rowCount: 0,
      sumPreQty: 0,
      sumProdQty: 0,
      sumInQty: 0,
      sumOutQty: 0,
      sumSumOutQty: 0,
      sumProcQty: 0,
      sumPreCost: 0,
      sumTotalAmt: 0,
      sumInputMat: 0,
      sumInputLabor: 0,
      sumInputExp: 0,
      sumSubFGoodCost: 0,
      sumInPutProcAmt: 0,
      sumProdAmt: 0,
      sumProdMat: 0,
      sumProdLabor: 0,
      sumProdExp: 0,
      sumProcAmt: 0,
    };
    existingProc.itemSet.add(itemNo);
    existingProc.rowCount += 1;
    existingProc.sumPreQty += preQty;
    existingProc.sumProdQty += prodQty;
    existingProc.sumInQty += inQty;
    existingProc.sumOutQty += outQty;
    existingProc.sumSumOutQty += rowSumOutQty;
    existingProc.sumProcQty += procQty;
    existingProc.sumPreCost += preCost;
    existingProc.sumTotalAmt += totalAmt;
    existingProc.sumInputMat += inputMat;
    existingProc.sumInputLabor += inputLabor;
    existingProc.sumInputExp += inputExp;
    existingProc.sumSubFGoodCost += subFGoodCost;
    existingProc.sumInPutProcAmt += inPutProcAmt;
    existingProc.sumProdAmt += prodAmt;
    existingProc.sumProdMat += prodMat;
    existingProc.sumProdLabor += prodLabor;
    existingProc.sumProdExp += prodExp;
    existingProc.sumProcAmt += procAmt;
    procMap.set(procSeq, existingProc);

    const itemSeq = Number(r.ItemSeq || 0);
    const workOrderSeq = Number(r.WorkOrderSeq || 0);

    rows.push({
      rowKey: `${itemSeq}_${procSeq}_${assyItemSeq}_${workOrderSeq}_${idx}`,
      itemSeq,
      itemNo,
      itemName,
      spec,
      assetSeq,
      assetName,
      classLName,
      classMName,
      classSName,
      procSeq,
      procName,
      assyItemSeq,
      assyItemNo,
      assyItemName,
      workOrderSeq,
      workOrderNo: String(r.WorkOrderNo || "").trim(),
      preQty,
      prodQty,
      inQty,
      outQty,
      sumOutQty: rowSumOutQty,
      updateQty,
      procQty,
      preCost,
      preMat,
      preLabor,
      preExp,
      totalAmt,
      inputMat,
      inputLabor,
      inputExp,
      subFGoodCost,
      subFGoodMat,
      subFGoodLabor,
      subFGoodExp,
      inPutProcAmt,
      inPutProcMat,
      inPutProcLabor,
      inPutProcExp,
      prodAmt,
      prodAmtUnit,
      prodMat,
      prodLabor,
      prodExp,
      procAmt,
      procMat,
      procLabor,
      procExp,
      updateAmt,
      lotConvQty,
      lotConvCost,
      disUseQty,
      disUseCost,
      unitMatCost,
      unitLaborCost,
      unitExpCost,
      isRegisteredInStd,
      stdTotalUnitCost,
      unitCostDiff,
      diffRatePct,
    });
  }

  const procSummaries: ErpProcCostSummaryRow[] = Array.from(procMap.values())
    .map((p) => {
      const denom = p.sumProdAmt > 0 ? p.sumProdAmt : 1;
      const qtyDenom = p.sumInQty > 0 ? p.sumInQty : p.sumProdQty > 0 ? p.sumProdQty : 1;
      return {
        procSeq: p.procSeq,
        procName: p.procName,
        itemCount: p.itemSet.size,
        rowCount: p.rowCount,
        sumPreQty: p.sumPreQty,
        sumProdQty: p.sumProdQty,
        sumInQty: p.sumInQty,
        sumOutQty: p.sumOutQty,
        sumSumOutQty: p.sumSumOutQty,
        sumProcQty: p.sumProcQty,
        sumPreCost: p.sumPreCost,
        sumTotalAmt: p.sumTotalAmt,
        sumInputMat: p.sumInputMat,
        sumInputLabor: p.sumInputLabor,
        sumInputExp: p.sumInputExp,
        sumSubFGoodCost: p.sumSubFGoodCost,
        sumInPutProcAmt: p.sumInPutProcAmt,
        sumProdAmt: p.sumProdAmt,
        sumProdMat: p.sumProdMat,
        sumProdLabor: p.sumProdLabor,
        sumProdExp: p.sumProdExp,
        sumProcAmt: p.sumProcAmt,
        avgUnitProdCost: p.sumProdAmt / qtyDenom,
        avgUnitConversionCost: (p.sumProdLabor + p.sumProdExp) / qtyDenom,
        matSharePct: (p.sumProdMat / denom) * 100,
        laborSharePct: (p.sumProdLabor / denom) * 100,
        expSharePct: (p.sumProdExp / denom) * 100,
      };
    })
    .sort((a, b) => b.sumProdAmt - a.sumProdAmt);

  return {
    versions,
    selectedVersionCode,
    availableCostYMs,
    latestCostYM,
    assetOptions,
    procOptions,
    totals: {
      rowCount: rows.length,
      uniqueItemCount: uniqueItemSet.size,
      uniqueProcCount: uniqueProcSet.size,
      sumPreQty,
      sumProdQty,
      sumInQty,
      sumOutQty,
      sumSumOutQty,
      sumUpdateQty,
      sumProcQty,
      sumPreCost,
      sumTotalAmt,
      sumInputMat,
      sumInputLabor,
      sumInputExp,
      sumSubFGoodCost,
      sumInPutProcAmt,
      sumProdAmt,
      sumProdAmtUnit,
      sumProdMat,
      sumProdLabor,
      sumProdExp,
      sumProcAmt,
      registeredInStdCount,
    },
    rows,
    procSummaries,
  };
}

/**
 * 선택된 제품별·공정별 실제원가 내역을 표준원가 마스터 및 표준원가 적상에 반영
 */
export async function syncErpProcCostToStdCost(input: {
  versionCode: string;
  costYMFr: string;
  costYMTo: string;
  items: Array<{
    itemNo: string;
    itemName: string;
    spec: string;
    assetName: string;
    procName: string;
    inQty: number;
    prodAmtUnit: number;
    unitMatCost: number;
    unitLaborCost: number;
    unitExpCost: number;
  }>;
}): Promise<{ ok: boolean; message: string; updatedCount: number }> {
  try {
    const { db, actor } = await resolveStdCostContext();
    const versionCode = input.versionCode.trim();
    if (!versionCode) {
      return { ok: false, message: "적용할 표준원가 버전을 선택하세요.", updatedCount: 0 };
    }
    if (!input.items.length) {
      return { ok: false, message: "반영할 제품·공정 행을 선택하세요.", updatedCount: 0 };
    }

    let updatedCount = 0;
    for (const item of input.items) {
      const itemCode = item.itemNo.trim();
      if (!itemCode) continue;

      const itemType = item.assetName.includes("반제품") ? "HALF" : "FIN";
      const unitCost = Math.round(item.prodAmtUnit * 100) / 100;
      const id = `MP_${versionCode}_${itemCode}`.slice(0, 60);
      const remark = `ERP 공정원가(${input.costYMFr}~${input.costYMTo}, ${item.procName}) 재료:${Math.round(
        item.unitMatCost
      ).toLocaleString()} 노무:${Math.round(
        item.unitLaborCost
      ).toLocaleString()} 경비:${Math.round(item.unitExpCost).toLocaleString()}`;

      await db.$executeRaw`
        MERGE dbo.DuksanBI_StdMaterialPrice AS target
        USING (SELECT ${versionCode} AS versionCode, ${itemCode} AS itemCode) AS source
        ON target.versionCode = source.versionCode AND target.itemCode = source.itemCode
        WHEN MATCHED THEN
          UPDATE SET
            foreignUnitPrice = ${unitCost},
            stdUnitPriceKrw = ${unitCost},
            vendorName = ${`자체생산(${item.procName})`},
            remark = ${remark},
            updatedAt = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (
            id, versionCode, itemCode, itemName, itemType, spec, unit,
            currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw,
            vendorName, remark, updatedAt
          )
          VALUES (
            ${id}, ${versionCode}, ${itemCode}, ${item.itemName}, ${itemType}, ${item.spec || null}, 'EA',
            'KRW', ${unitCost}, 1, 0, ${unitCost},
            ${`자체생산(${item.procName})`}, ${remark}, GETDATE()
          );
      `;
      updatedCount++;
    }

    await db.$executeRaw`
      EXEC dbo.DuksanBI_SP_STDCOST_ROLLUP_BATCH
        @VersionCode = ${versionCode},
        @ExecutedBy = ${actor};
    `;

    revalidatePath("/user-dashboard");
    return {
      ok: true,
      message: `${updatedCount}건의 제품별·공정별 실제제조원가가 [${versionCode}] 표준원가 마스터 및 적상 결과에 반영되었습니다.`,
      updatedCount,
    };
  } catch (err: unknown) {
    const msg =
      err instanceof Error
        ? err.message
        : "표준원가 반영 중 오류가 발생했습니다.";
    return { ok: false, message: msg, updatedCount: 0 };
  }
}
