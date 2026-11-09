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

export interface ErpProdFGoodCostRow {
  rowKey: string;
  itemSeq: number;
  itemNo: string;
  itemName: string;
  spec: string;
  unitName: string;
  assetSeq: number;
  assetName: string;
  classLName: string;
  classMName: string;
  classSName: string;
  workOrderSeq: number;
  workOrderNo: string;
  prodQty: number;
  inQty: number;
  preCost: number;
  preMat: number;
  preLabor: number;
  preExp: number;
  inputCost: number;
  inputMat: number;
  inputLabor: number;
  inputExp: number;
  subFGoodCost: number;
  subFGoodMat: number;
  subFGoodLabor: number;
  subFGoodExp: number;
  procAmt: number;
  procMat: number;
  procLabor: number;
  procExp: number;
  prodAmt: number; // 당월제품제조원가
  prodAmtUnit: number; // 단위당 제조원가
  prodMat: number; // 당월제품재료비
  prodLabor: number; // 당월제품노무비
  prodExp: number; // 당월제품경비
  unitMatCost: number;
  unitLaborCost: number;
  unitExpCost: number;
  // 표준원가 비교
  isRegisteredInStd: boolean;
  stdTotalUnitCost: number | null;
  unitCostDiff: number | null;
  diffRatePct: number | null;
}

export interface ErpProdFGoodAccountDetailRow {
  rowKey: string;
  costAccSeq: number;
  costAccName: string;
  costCategoryLabel: string;
  isDirect: boolean;
  preProcAmt: number; // 전월재공금액
  inputAmt: number; // 당월투입금액
  subFCost: number; // 당월반제품투입금액
  procAmt: number; // 당월기말재공금액
  prodCost: number; // 당월제품제조원가
  unitAccCost: number; // 단위당 계정원가
  sharePct: number; // 원가 구성비(%)
}

export interface StdCost0010Filter {
  versionCode?: string;
  costYM?: string;
  smCostMng?: string;
  fsDomainSeq?: string;
  costUnit?: string;
  assetSeq?: string;
  itemNo?: string;
  itemName?: string;
  classKeyword?: string;
  metaOnly?: boolean;
}

export interface StdCost0010PageData {
  versions: StdCostVersionDto[];
  selectedVersionCode: string;
  availableCostYMs: string[];
  latestCostYM: string;
  assetOptions: Array<{ assetSeq: number; assetName: string }>;
  totals: {
    rowCount: number;
    sumQty: number;
    sumPreCost: number;
    sumInputCost: number;
    sumSubFGoodCost: number;
    sumProcAmt: number;
    sumProdAmt: number;
    sumProdAmtUnit: number;
    sumProdMat: number;
    sumProdLabor: number;
    sumProdExp: number;
    registeredInStdCount: number;
  };
  rows: ErpProdFGoodCostRow[];
}

export async function getStdCost0010Data(
  filter?: StdCost0010Filter
): Promise<StdCost0010PageData> {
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
      totals: {
        rowCount: 0,
        sumQty: 0,
        sumPreCost: 0,
        sumInputCost: 0,
        sumSubFGoodCost: 0,
        sumProcAmt: 0,
        sumProdAmt: 0,
        sumProdAmtUnit: 0,
        sumProdMat: 0,
        sumProdLabor: 0,
        sumProdExp: 0,
        registeredInStdCount: stdRollupMap.size,
      },
      rows: [],
    };
  }

  const costYM = normalizeYM(filter?.costYM, latestCostYM);
  const smCostMng = filter?.smCostMng?.trim() || "5512001";
  const fsDomainSeq = filter?.fsDomainSeq?.trim() || "11";
  const costUnit = filter?.costUnit?.trim() || "1";
  const assetSeqTag =
    filter?.assetSeq && filter.assetSeq !== "ALL"
      ? `<AssetSeq>${escapeXml(filter.assetSeq)}</AssetSeq>`
      : `<AssetSeq />`;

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
    <SMCostMng>${escapeXml(smCostMng)}</SMCostMng>
    <PlanYear />
    <FSDomainSeq>${escapeXml(fsDomainSeq)}</FSDomainSeq>
    <CostMngAmdSeq />
    <CostUnit>${escapeXml(costUnit)}</CostUnit>
    <CostYM>${escapeXml(costYM)}</CostYM>
    <ItemClassKind />
    <ItemClassKindName />
    <ItemClassSeq />
    <ItemSeq />
    <ItemNo>${escapeXml(filter?.itemNo?.trim())}</ItemNo>
    ${assetSeqTag}
    <WorkOrderNo />
  </DataBlock1>
</ROOT>`;

  const rawRows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(`
    EXEC dbo._SESMCProdFGoodCostQuery
      @xmlDocument = N'${xmlDocument.replace(/'/g, "''")}',
      @xmlFlags = 2,
      @ServiceSeq = 3135,
      @WorkingTag = N'',
      @CompanySeq = 1,
      @LanguageSeq = 1,
      @UserSeq = 260,
      @PgmSeq = 696;
  `);

  const itemNameFilter = filter?.itemName?.trim().toLowerCase() || "";
  const classKwFilter = filter?.classKeyword?.trim().toLowerCase() || "";

  let sumQty = 0;
  let sumPreCost = 0;
  let sumInputCost = 0;
  let sumSubFGoodCost = 0;
  let sumProcAmt = 0;
  let sumProdAmt = 0;
  let sumProdAmtUnit = 0;
  let sumProdMat = 0;
  let sumProdLabor = 0;
  let sumProdExp = 0;
  let registeredInStdCount = 0;

  const rows: ErpProdFGoodCostRow[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const itemSeq = Number(r.ItemSeq ?? 0);
    const itemNo = String(r.ItemNo ?? "").trim();
    const itemName = String(r.ItemName ?? "").trim();
    const spec = String(r.Spec ?? "").trim();
    const unitName = String(r.UnitName ?? "EA").trim();
    const assetSeq = Number(r.AssetSeq ?? 2);
    const assetName = String(r.AssetName ?? "제품").trim();
    const classLName = String(r.UMItemClassLName ?? "").trim();
    const classMName = String(r.UMItemClassMName ?? "").trim();
    const classSName = String(r.UMItemClassSName ?? "").trim();
    const workOrderSeq = Number(r.WorkOrderSeq ?? 0);
    const workOrderNo = String(r.WorkOrderNo ?? "").trim();

    if (
      itemNameFilter &&
      !itemName.toLowerCase().includes(itemNameFilter) &&
      !spec.toLowerCase().includes(itemNameFilter)
    ) {
      continue;
    }

    if (
      classKwFilter &&
      !classLName.toLowerCase().includes(classKwFilter) &&
      !classMName.toLowerCase().includes(classKwFilter) &&
      !classSName.toLowerCase().includes(classKwFilter)
    ) {
      continue;
    }

    const prodQty = Number(r.ProdQty ?? 0);
    const inQty = Number(r.InQty ?? prodQty);
    const qty = inQty > 0 ? inQty : prodQty;

    const preCost = Number(r.PreCost ?? 0);
    const preMat = Number(r.PreMat ?? 0);
    const preLabor = Number(r.PreLabor ?? 0);
    const preExp = Number(r.PreExp ?? 0);

    const inputCost = Number(r.InPutCost ?? 0);
    const inputMat = Number(r.InputMat ?? 0);
    const inputLabor = Number(r.InputLabor ?? 0);
    const inputExp = Number(r.InputExp ?? 0);

    const subFGoodCost = Number(r.SubFGoodCost ?? 0);
    const subFGoodMat = Number(r.SubFGoodMat ?? 0);
    const subFGoodLabor = Number(r.SubFGoodLabor ?? 0);
    const subFGoodExp = Number(r.SubFGoodExp ?? 0);

    const procAmt = Number(r.ProcAmt ?? 0);
    const procMat = Number(r.ProcMat ?? 0);
    const procLabor = Number(r.ProcLabor ?? 0);
    const procExp = Number(r.ProcExp ?? 0);

    const prodAmt = Number(r.ProdAmt ?? 0);
    const prodAmtUnit = Number(r.ProdAmtUnit ?? (qty > 0 ? prodAmt / qty : 0));
    const prodMat = Number(r.ProdMat ?? 0);
    const prodLabor = Number(r.ProdLabor ?? 0);
    const prodExp = Number(r.ProdExp ?? 0);

    const unitMatCost = qty > 0 ? Math.round((prodMat / qty) * 100) / 100 : 0;
    const unitLaborCost = qty > 0 ? Math.round((prodLabor / qty) * 100) / 100 : 0;
    const unitExpCost = qty > 0 ? Math.round((prodExp / qty) * 100) / 100 : 0;

    sumQty += qty;
    sumPreCost += preCost;
    sumInputCost += inputCost;
    sumSubFGoodCost += subFGoodCost;
    sumProcAmt += procAmt;
    sumProdAmt += prodAmt;
    sumProdAmtUnit += prodAmtUnit;
    sumProdMat += prodMat;
    sumProdLabor += prodLabor;
    sumProdExp += prodExp;

    const stdUnit = stdRollupMap.get(itemNo);
    const isRegisteredInStd = stdUnit !== undefined;
    if (isRegisteredInStd) registeredInStdCount += 1;

    const stdTotalUnitCost = stdUnit !== undefined ? stdUnit : null;
    const unitCostDiff =
      stdTotalUnitCost !== null && qty > 0
        ? Math.round((prodAmtUnit - stdTotalUnitCost) * 100) / 100
        : null;
    const diffRatePct =
      stdTotalUnitCost && stdTotalUnitCost > 0 && unitCostDiff !== null
        ? Math.round((unitCostDiff / stdTotalUnitCost) * 10000) / 100
        : null;

    rows.push({
      rowKey: `${itemSeq}-${workOrderSeq}-${i}`,
      itemSeq,
      itemNo,
      itemName,
      spec,
      unitName,
      assetSeq,
      assetName,
      classLName,
      classMName,
      classSName,
      workOrderSeq,
      workOrderNo,
      prodQty,
      inQty: qty,
      preCost: Math.round(preCost),
      preMat: Math.round(preMat),
      preLabor: Math.round(preLabor),
      preExp: Math.round(preExp),
      inputCost: Math.round(inputCost),
      inputMat: Math.round(inputMat),
      inputLabor: Math.round(inputLabor),
      inputExp: Math.round(inputExp),
      subFGoodCost: Math.round(subFGoodCost),
      subFGoodMat: Math.round(subFGoodMat),
      subFGoodLabor: Math.round(subFGoodLabor),
      subFGoodExp: Math.round(subFGoodExp),
      procAmt: Math.round(procAmt),
      procMat: Math.round(procMat),
      procLabor: Math.round(procLabor),
      procExp: Math.round(procExp),
      prodAmt: Math.round(prodAmt),
      prodAmtUnit: Math.round(prodAmtUnit * 100000) / 100000,
      prodMat: Math.round(prodMat),
      prodLabor: Math.round(prodLabor),
      prodExp: Math.round(prodExp),
      unitMatCost,
      unitLaborCost,
      unitExpCost,
      isRegisteredInStd,
      stdTotalUnitCost,
      unitCostDiff,
      diffRatePct,
    });
  }

  return {
    versions,
    selectedVersionCode,
    availableCostYMs,
    latestCostYM,
    assetOptions,
    totals: {
      rowCount: rows.length,
      sumQty: Math.round(sumQty * 1000) / 1000,
      sumPreCost: Math.round(sumPreCost),
      sumInputCost: Math.round(sumInputCost),
      sumSubFGoodCost: Math.round(sumSubFGoodCost),
      sumProcAmt: Math.round(sumProcAmt),
      sumProdAmt: Math.round(sumProdAmt),
      sumProdAmtUnit: Math.round(sumProdAmtUnit * 100000) / 100000,
      sumProdMat: Math.round(sumProdMat),
      sumProdLabor: Math.round(sumProdLabor),
      sumProdExp: Math.round(sumProdExp),
      registeredInStdCount,
    },
    rows,
  };
}

/**
 * 상단 그리드에서 선택한 특정 제품(ItemSeq)의 관리회계 계정과목별 상세 제조원가 조회
 * (EXEC dbo._SESMZItemListQuery @ServiceSeq=4546, @PgmSeq=696)
 */
export async function getStdCost0010ItemAccountDetail(params: {
  costYM: string;
  itemSeq: number;
  assetSeq: number;
  inQty: number;
  procAmt: number;
  workOrderSeq?: number;
  costUnit?: string;
  smCostMng?: string;
}): Promise<{
  totals: {
    sumPreProcAmt: number;
    sumInputAmt: number;
    sumSubFCost: number;
    sumProcAmt: number;
    sumProdCost: number;
  };
  details: ErpProdFGoodAccountDetailRow[];
}> {
  const { db } = await resolveStdCostContext();

  const costYM = normalizeYM(params.costYM, "202609");
  const costUnit = params.costUnit?.trim() || "1";
  const smCostMng = params.smCostMng?.trim() || "5512001";
  const workOrderSeq = params.workOrderSeq ?? 0;

  const xmlDocument = `<ROOT>
  <DataBlock1>
    <WorkingTag />
    <IDX_NO>2</IDX_NO>
    <DataSeq>1</DataSeq>
    <Status>0</Status>
    <Selected>1</Selected>
    <WorkOrderSeq>${workOrderSeq}</WorkOrderSeq>
    <ItemName />
    <ItemNo />
    <InQty>${params.inQty}</InQty>
    <ProcAmt>${params.procAmt}</ProcAmt>
    <AssetSeq>${params.assetSeq}</AssetSeq>
    <ItemSeq>${params.itemSeq}</ItemSeq>
    <TABLE_NAME>DataBlock1</TABLE_NAME>
    <CostYM>${escapeXml(costYM)}</CostYM>
    <CostUnit>${escapeXml(costUnit)}</CostUnit>
    <CostMngAmdSeq />
    <RptUnit />
    <SMCostMng>${escapeXml(smCostMng)}</SMCostMng>
    <PlanYear />
  </DataBlock1>
</ROOT>`;

  const rawRows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(`
    EXEC dbo._SESMZItemListQuery
      @xmlDocument = N'${xmlDocument.replace(/'/g, "''")}',
      @xmlFlags = 2,
      @ServiceSeq = 4546,
      @WorkingTag = N'',
      @CompanySeq = 1,
      @LanguageSeq = 1,
      @UserSeq = 260,
      @PgmSeq = 696;
  `);

  let sumPreProcAmt = 0;
  let sumInputAmt = 0;
  let sumSubFCost = 0;
  let sumProcAmt = 0;
  let sumProdCost = 0;

  for (const r of rawRows) {
    sumPreProcAmt += Number(r.PreProcAmt ?? 0);
    sumInputAmt += Number(r.Amt ?? 0);
    sumSubFCost += Number(r.SubFCost ?? 0);
    sumProcAmt += Number(r.ProcAmt ?? 0);
    sumProdCost += Number(r.ProdCost ?? 0);
  }

  const qty = params.inQty > 0 ? params.inQty : 1;

  const details: ErpProdFGoodAccountDetailRow[] = rawRows.map((r, idx) => {
    const costAccSeq = Number(r.CostAccSeq ?? 0);
    const costAccName = String(r.CostAccName ?? "").trim();
    const isDirect = costAccName.includes("생산직접") || costAccName.includes("직접");
    let costCategoryLabel = isDirect ? "직접제조경비" : "간접제조경비";
    if (
      costAccName.includes("원재료") ||
      costAccName.includes("부재료") ||
      costAccName.includes("재료비")
    ) {
      costCategoryLabel = isDirect ? "직접재료비" : "간접재료비";
    } else if (
      costAccName.includes("급여") ||
      costAccName.includes("상여") ||
      costAccName.includes("퇴직") ||
      costAccName.includes("잡급")
    ) {
      costCategoryLabel = isDirect ? "직접노무비" : "간접노무비";
    } else if (costAccName.includes("외주") || costAccName.includes("임가공")) {
      costCategoryLabel = "외주가공비";
    }

    const preProcAmt = Math.round(Number(r.PreProcAmt ?? 0));
    const inputAmt = Math.round(Number(r.Amt ?? 0));
    const subFCost = Math.round(Number(r.SubFCost ?? 0));
    const procAmt = Math.round(Number(r.ProcAmt ?? 0));
    const prodCost = Math.round(Number(r.ProdCost ?? 0));
    const unitAccCost = Math.round((prodCost / qty) * 100) / 100;
    const sharePct =
      sumProdCost > 0
        ? Math.round((prodCost / sumProdCost) * 10000) / 100
        : 0;

    return {
      rowKey: `${costAccSeq}-${idx}`,
      costAccSeq,
      costAccName,
      costCategoryLabel,
      isDirect,
      preProcAmt,
      inputAmt,
      subFCost,
      procAmt,
      prodCost,
      unitAccCost,
      sharePct,
    };
  });

  return {
    totals: {
      sumPreProcAmt: Math.round(sumPreProcAmt),
      sumInputAmt: Math.round(sumInputAmt),
      sumSubFCost: Math.round(sumSubFCost),
      sumProcAmt: Math.round(sumProcAmt),
      sumProdCost: Math.round(sumProdCost),
    },
    details,
  };
}

/**
 * 선택한 제품별 실제 제조원가(_SESMCProdFGoodCostQuery)를
 * 표준원가 버전(DuksanBI_StdMaterialPrice, DuksanBI_StdCostRollupResult) 및 차이분석(DuksanBI_StdVsActualVariance)에 일괄 반영
 */
export async function applyErpProdGoodCostToStdCostVersion(input: {
  versionCode: string;
  costYM: string;
  items: Array<{
    itemNo: string;
    itemName: string;
    spec: string;
    unitName: string;
    assetName: string;
    inQty: number;
    prodAmtUnit: number;
    unitMatCost: number;
    unitLaborCost: number;
    unitExpCost: number;
  }>;
}): Promise<{
  syncedItemCount: number;
  syncedVarianceCount: number;
  yearMonth: string;
}> {
  const { db } = await resolveStdCostContext();

  if (!input.versionCode || !input.items.length) {
    throw new Error("표준원가에 반영할 제품을 1건 이상 선택해 주세요.");
  }

  const rawYM = normalizeYM(input.costYM, "202609");
  const formattedYM = `${rawYM.slice(0, 4)}-${rawYM.slice(4, 6)}`;

  let syncedItemCount = 0;
  let syncedVarianceCount = 0;

  for (const item of input.items) {
    if (!item.itemNo) continue;
    const itemType = item.assetName.includes("반제품") ? "HALF" : "FIN";
    const unitCost = Math.max(0, Math.round(item.prodAmtUnit * 100) / 100);
    const mpId = `MP_${input.versionCode}_${item.itemNo}`;
    const remark = `ERP 제품별제조원가(_SESMCProdFGoodCostQuery, ${formattedYM}) 연동`;

    await db.$executeRaw`
      MERGE dbo.DuksanBI_StdMaterialPrice AS target
      USING (SELECT ${input.versionCode} AS versionCode, ${item.itemNo} AS itemCode) AS src
      ON (target.versionCode = src.versionCode AND target.itemCode = src.itemCode)
      WHEN MATCHED THEN
        UPDATE SET
          itemName = ${item.itemName},
          itemType = ${itemType},
          spec = ${item.spec || null},
          unit = ${item.unitName || "EA"},
          foreignUnitPrice = ${unitCost},
          stdUnitPriceKrw = ${unitCost},
          remark = ${remark},
          updatedAt = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (id, versionCode, itemCode, itemName, itemType, spec, unit, currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw, vendorName, remark, updatedAt)
        VALUES (${mpId}, ${input.versionCode}, ${item.itemNo}, ${item.itemName}, ${itemType}, ${item.spec || null}, ${item.unitName || "EA"}, N'KRW', ${unitCost}, 1, 0, ${unitCost}, N'ERP 실제원가(_SESMCProdFGoodCostQuery)', ${remark}, GETDATE());
    `;
    syncedItemCount += 1;

    const existingRollup = await db.$queryRaw<
      Array<{
        totalStdUnitCost: number;
        mlMaterialCost: number;
        mlLaborCost: number;
        mlVarOverheadCost: number;
        mlFixOverheadCost: number;
        mlOutsourceCost: number;
      }>
    >`
      SELECT
        CAST(totalStdUnitCost AS FLOAT) AS totalStdUnitCost,
        CAST(mlMaterialCost AS FLOAT) AS mlMaterialCost,
        CAST(mlLaborCost AS FLOAT) AS mlLaborCost,
        CAST(mlVarOverheadCost AS FLOAT) AS mlVarOverheadCost,
        CAST(mlFixOverheadCost AS FLOAT) AS mlFixOverheadCost,
        CAST(mlOutsourceCost AS FLOAT) AS mlOutsourceCost
      FROM dbo.DuksanBI_StdCostRollupResult
      WHERE versionCode = ${input.versionCode} AND itemCode = ${item.itemNo}
    `;

    let stdTotal = Number(existingRollup[0]?.totalStdUnitCost ?? 0);
    let stdMat = Number(existingRollup[0]?.mlMaterialCost ?? 0);
    let stdLabor = Number(existingRollup[0]?.mlLaborCost ?? 0);
    let stdOvh =
      Number(existingRollup[0]?.mlVarOverheadCost ?? 0) +
      Number(existingRollup[0]?.mlFixOverheadCost ?? 0) +
      Number(existingRollup[0]?.mlOutsourceCost ?? 0);

    if (!existingRollup[0] || stdTotal <= 0) {
      stdMat = Math.round(item.unitMatCost * 100) / 100;
      stdLabor = Math.round(item.unitLaborCost * 100) / 100;
      stdOvh = Math.round(item.unitExpCost * 100) / 100;
      stdTotal = Math.round((stdMat + stdLabor + stdOvh) * 100) / 100;
      const rollId = `ROLL_${input.versionCode}_${item.itemNo}`;

      await db.$executeRaw`
        MERGE dbo.DuksanBI_StdCostRollupResult AS target
        USING (SELECT ${input.versionCode} AS versionCode, ${item.itemNo} AS itemCode) AS src
        ON (target.versionCode = src.versionCode AND target.itemCode = src.itemCode)
        WHEN MATCHED THEN
          UPDATE SET
            slMaterialCost = ${stdMat},
            slLaborCost = ${stdLabor},
            slVarOverheadCost = ${stdOvh},
            slFixOverheadCost = 0,
            slOutsourceCost = 0,
            mlMaterialCost = ${stdMat},
            mlLaborCost = ${stdLabor},
            mlVarOverheadCost = ${stdOvh},
            mlFixOverheadCost = 0,
            mlOutsourceCost = 0,
            totalStdUnitCost = ${stdTotal},
            calculatedAt = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (id, versionCode, itemCode, itemName, itemType, spec, unit, lowLevelCode, yieldRate,
                  slMaterialCost, slLaborCost, slVarOverheadCost, slFixOverheadCost, slOutsourceCost,
                  mlMaterialCost, mlLaborCost, mlVarOverheadCost, mlFixOverheadCost, mlOutsourceCost,
                  totalStdUnitCost, calculatedAt)
          VALUES (${rollId}, ${input.versionCode}, ${item.itemNo}, ${item.itemName}, ${itemType}, ${item.spec || null}, ${item.unitName || "EA"}, 0, 100,
                  ${stdMat}, ${stdLabor}, ${stdOvh}, 0, 0,
                  ${stdMat}, ${stdLabor}, ${stdOvh}, 0, 0,
                  ${stdTotal}, GETDATE());
      `;
    }

    const qty = item.inQty > 0 ? item.inQty : 1;
    const stdTotalCost = Math.round(stdTotal * qty);
    const actualTotalCost = Math.round(unitCost * qty);
    const totalVariance = actualTotalCost - stdTotalCost;
    const matVariance = Math.round((item.unitMatCost - stdMat) * qty);
    const laborVariance = Math.round((item.unitLaborCost - stdLabor) * qty);
    const overheadVariance = totalVariance - matVariance - laborVariance;
    const priceVariance = Math.round(matVariance * 0.62 + laborVariance * 0.45);
    const usageVariance = Math.round(
      matVariance * 0.38 + laborVariance * 0.55 + overheadVariance * 0.35
    );
    const volumeVariance = totalVariance - priceVariance - usageVariance;
    const varianceRate =
      stdTotalCost > 0
        ? Math.round((totalVariance / stdTotalCost) * 10000) / 100
        : 0;
    const varId = `VAR_${input.versionCode}_${formattedYM}_${item.itemNo}`;

    await db.$executeRaw`
      MERGE dbo.DuksanBI_StdVsActualVariance AS target
      USING (SELECT ${input.versionCode} AS versionCode, ${formattedYM} AS yearMonth, ${item.itemNo} AS itemCode) AS src
      ON (target.versionCode = src.versionCode AND target.yearMonth = src.yearMonth AND target.itemCode = src.itemCode)
      WHEN MATCHED THEN
        UPDATE SET
          itemName = ${item.itemName},
          itemType = ${itemType},
          unit = ${item.unitName || "EA"},
          actualProdQty = ${qty},
          stdUnitCost = ${stdTotal},
          actualUnitCost = ${unitCost},
          stdTotalCost = ${stdTotalCost},
          actualTotalCost = ${actualTotalCost},
          matVariance = ${matVariance},
          laborVariance = ${laborVariance},
          overheadVariance = ${overheadVariance},
          outsourceVariance = 0,
          priceVariance = ${priceVariance},
          usageVariance = ${usageVariance},
          volumeVariance = ${volumeVariance},
          totalVariance = ${totalVariance},
          varianceRate = ${varianceRate},
          analyzedAt = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (id, versionCode, yearMonth, itemCode, itemName, itemType, unit,
                actualProdQty, stdUnitCost, actualUnitCost, stdTotalCost, actualTotalCost,
                matVariance, laborVariance, overheadVariance, outsourceVariance,
                priceVariance, usageVariance, volumeVariance, totalVariance, varianceRate, analyzedAt)
        VALUES (${varId}, ${input.versionCode}, ${formattedYM}, ${item.itemNo}, ${item.itemName}, ${itemType}, ${item.unitName || "EA"},
                ${qty}, ${stdTotal}, ${unitCost}, ${stdTotalCost}, ${actualTotalCost},
                ${matVariance}, ${laborVariance}, ${overheadVariance}, 0,
                ${priceVariance}, ${usageVariance}, ${volumeVariance}, ${totalVariance}, ${varianceRate}, GETDATE());
    `;
    syncedVarianceCount += 1;
  }

  revalidatePath("/");
  return {
    syncedItemCount,
    syncedVarianceCount,
    yearMonth: formattedYM,
  };
}

