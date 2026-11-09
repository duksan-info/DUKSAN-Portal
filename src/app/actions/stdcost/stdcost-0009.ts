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

export interface ErpItemAccountCostRow {
  rowKey: string;
  costKeySeq: number;
  costYM: string;
  assetName: string;
  itemSeq: number;
  itemNo: string;
  itemName: string;
  costAccSeq: number;
  costAccName: string;
  costCategory: "MAT" | "LABOR" | "OSP" | "OVERHEAD_DIRECT" | "OVERHEAD_INDIRECT";
  costCategoryLabel: string;
  isDirect: boolean;
  prodQty: number;
  inQty: number;
  preProcAmt: number;
  inputAmt: number;
  procAmt: number;
  subFCost: number;
  prodCost: number;
  unitProdCost: number;
}

export interface ErpItemCostSummaryRow {
  itemSeq: number;
  itemNo: string;
  itemName: string;
  assetName: string;
  prodQty: number;
  inQty: number;
  preProcAmt: number;
  inputAmt: number;
  procAmt: number;
  subFCost: number;
  totalProdCost: number;
  unitActualCost: number;
  matCost: number;
  unitMatCost: number;
  laborCost: number;
  unitLaborCost: number;
  ospCost: number;
  unitOspCost: number;
  directOverheadCost: number;
  indirectOverheadCost: number;
  unitOverheadCost: number;
  accountCount: number;
  isRegisteredInStd: boolean;
  stdTotalUnitCost: number | null;
  stdMatUnitCost: number | null;
  stdLaborUnitCost: number | null;
  stdOverheadUnitCost: number | null;
  unitCostDiff: number | null;
  diffRatePct: number | null;
}

export interface StdCost0009Filter {
  versionCode?: string;
  costYM?: string;
  costYMFr?: string;
  costYMTo?: string;
  smCostMng?: string;
  costUnit?: string;
  assetSeq?: string;
  itemNo?: string;
  itemName?: string;
  costAccSeq?: string;
  costAccName?: string;
  costCategoryFilter?: string;
  metaOnly?: boolean;
}

export interface StdCost0009PageData {
  versions: StdCostVersionDto[];
  selectedVersionCode: string;
  availableCostYMs: string[];
  latestCostYM: string;
  assetOptions: Array<{ assetSeq: number; assetName: string }>;
  costAccOptions: Array<{ costAccSeq: number; costAccName: string }>;
  summary: {
    totalRows: number;
    distinctItemCount: number;
    distinctAccountCount: number;
    totalInputAmt: number;
    totalProdCost: number;
    totalMatCost: number;
    totalLaborCost: number;
    totalOspCost: number;
    totalOverheadCost: number;
    registeredInVersionItemCount: number;
  };
  rows: ErpItemAccountCostRow[];
  itemSummaries: ErpItemCostSummaryRow[];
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

function classifyCostAccount(costAccName: string): {
  category: "MAT" | "LABOR" | "OSP" | "OVERHEAD_DIRECT" | "OVERHEAD_INDIRECT";
  label: string;
  isDirect: boolean;
} {
  const name = costAccName || "";
  const isDirect = name.includes("생산직접") || name.includes("직접");
  if (
    name.includes("원재료") ||
    name.includes("부재료") ||
    name.includes("재료비") ||
    name.includes("저장품")
  ) {
    return {
      category: "MAT",
      label: isDirect ? "직접재료비" : "간접재료비",
      isDirect,
    };
  }
  if (
    name.includes("급여") ||
    name.includes("상여") ||
    name.includes("퇴직급여") ||
    name.includes("잡급") ||
    name.includes("임금")
  ) {
    return {
      category: "LABOR",
      label: isDirect ? "직접노무비" : "간접노무비",
      isDirect,
    };
  }
  if (name.includes("외주") || name.includes("임가공")) {
    return {
      category: "OSP",
      label: isDirect ? "외주가공비(직접)" : "외주용역비(간접)",
      isDirect,
    };
  }
  if (isDirect) {
    return {
      category: "OVERHEAD_DIRECT",
      label: "직접제조경비",
      isDirect: true,
    };
  }
  return {
    category: "OVERHEAD_INDIRECT",
    label: "간접제조경비",
    isDirect: false,
  };
}

export async function getStdCost0009Data(
  filter?: StdCost0009Filter
): Promise<StdCost0009PageData> {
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

  // Query available CostYM list & CostKeySeq map from _TESMDCostKey
  const costKeyRows = await db.$queryRawUnsafe<
    Array<{ CostKeySeq: number; CostYM: string }>
  >(`
    SELECT DISTINCT A.CostKeySeq, RTRIM(B.CostYM) AS CostYM
    FROM dbo._TESMCProdFGoodCostResult A WITH(NOLOCK)
    JOIN dbo._TESMDCostKey B WITH(NOLOCK)
      ON A.CompanySeq = B.CompanySeq AND A.CostKeySeq = B.CostKeySeq
    WHERE A.CompanySeq = 1
    ORDER BY RTRIM(B.CostYM) DESC;
  `);

  const costKeyToYMMap = new Map<number, string>();
  const availableYMSet = new Set<string>();
  for (const r of costKeyRows) {
    const ym = String(r.CostYM || "").trim();
    if (ym) {
      costKeyToYMMap.set(Number(r.CostKeySeq), ym);
      availableYMSet.add(ym);
    }
  }
  const availableCostYMs = Array.from(availableYMSet).sort((a, b) =>
    b.localeCompare(a)
  );
  const latestCostYM = availableCostYMs[0] || "202609";

  // Asset options & CostAccount options
  const [assetOptions, costAccOptions] = await Promise.all([
    db.$queryRawUnsafe<Array<{ assetSeq: number; assetName: string }>>(`
      SELECT AssetSeq AS assetSeq, AssetName AS assetName
      FROM dbo._TDAItemAsset WITH(NOLOCK)
      WHERE CompanySeq = 1 AND AssetSeq IN (2, 4, 1, 5, 6, 7)
      ORDER BY CASE AssetSeq WHEN 2 THEN 1 WHEN 4 THEN 2 WHEN 1 THEN 3 ELSE 9 END, AssetSeq;
    `),
    db.$queryRawUnsafe<Array<{ costAccSeq: number; costAccName: string }>>(`
      SELECT DISTINCT C.CostAccSeq AS costAccSeq, C.CostAccName AS costAccName
      FROM dbo._TESMCProdFGoodCostResult A WITH(NOLOCK)
      JOIN dbo._TESMBAccount C WITH(NOLOCK)
        ON A.CompanySeq = C.CompanySeq AND A.CostAccSeq = C.CostAccSeq
      WHERE A.CompanySeq = 1
      ORDER BY C.CostAccSeq;
    `),
  ]);

  // Existing standard cost rollup map for selected version
  const stdRollupMap = new Map<
    string,
    {
      totalStdCost: number;
      matCost: number;
      laborCost: number;
      overheadCost: number;
    }
  >();

  if (selectedVersionCode) {
    const stdRows = await db.$queryRaw<
      Array<{
        itemCode: string;
        totalStdUnitCost: number;
        mlMaterialCost: number;
        mlLaborCost: number;
        mlVarOverheadCost: number;
        mlFixOverheadCost: number;
        mlOutsourceCost: number;
      }>
    >`
      SELECT
        itemCode,
        CAST(totalStdUnitCost AS FLOAT) AS totalStdUnitCost,
        CAST(mlMaterialCost AS FLOAT) AS mlMaterialCost,
        CAST(mlLaborCost AS FLOAT) AS mlLaborCost,
        CAST(mlVarOverheadCost AS FLOAT) AS mlVarOverheadCost,
        CAST(mlFixOverheadCost AS FLOAT) AS mlFixOverheadCost,
        CAST(mlOutsourceCost AS FLOAT) AS mlOutsourceCost
      FROM dbo.DuksanBI_StdCostRollupResult
      WHERE versionCode = ${selectedVersionCode}
    `;
    for (const r of stdRows) {
      stdRollupMap.set(r.itemCode, {
        totalStdCost: Number(r.totalStdUnitCost || 0),
        matCost: Number(r.mlMaterialCost || 0),
        laborCost: Number(r.mlLaborCost || 0),
        overheadCost:
          Number(r.mlOutsourceCost || 0) +
          Number(r.mlVarOverheadCost || 0) +
          Number(r.mlFixOverheadCost || 0),
      });
    }
  }

  if (filter?.metaOnly) {
    return {
      versions,
      selectedVersionCode,
      availableCostYMs,
      latestCostYM,
      assetOptions,
      costAccOptions,
      summary: {
        totalRows: 0,
        distinctItemCount: 0,
        distinctAccountCount: 0,
        totalInputAmt: 0,
        totalProdCost: 0,
        totalMatCost: 0,
        totalLaborCost: 0,
        totalOspCost: 0,
        totalOverheadCost: 0,
        registeredInVersionItemCount: stdRollupMap.size,
      },
      rows: [],
      itemSummaries: [],
    };
  }

  const costYMFr = normalizeYM(filter?.costYMFr, latestCostYM);
  const costYMTo = normalizeYM(filter?.costYMTo, costYMFr);
  const costYM = normalizeYM(filter?.costYM, costYMTo);
  const smCostMng = filter?.smCostMng?.trim() || "5512001";
  const costUnit = filter?.costUnit?.trim() || "1";
  const assetSeqTag =
    filter?.assetSeq && filter.assetSeq !== "ALL"
      ? `<AssetSeq>${escapeXml(filter.assetSeq)}</AssetSeq>`
      : `<AssetSeq />`;
  const costAccSeqTag =
    filter?.costAccSeq && filter.costAccSeq !== "ALL"
      ? `<CostAccSeq>${escapeXml(filter.costAccSeq)}</CostAccSeq>`
      : `<CostAccSeq />`;

  const xmlDocument = `<ROOT>
  <DataBlock1>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock1</TABLE_NAME>
    <IsChangedMst>0</IsChangedMst>
    <CostYM>${escapeXml(costYM)}</CostYM>
    <RptUnit />
    <SMCostMng>${escapeXml(smCostMng)}</SMCostMng>
    <PlanYear />
    <CostMngAmdSeq />
    <CostYMFr>${escapeXml(costYMFr)}</CostYMFr>
    <CostYMTo>${escapeXml(costYMTo)}</CostYMTo>
    ${assetSeqTag}
    <CostUnit>${escapeXml(costUnit)}</CostUnit>
    <ItemNo>${escapeXml(filter?.itemNo?.trim())}</ItemNo>
    <ItemName>${escapeXml(filter?.itemName?.trim())}</ItemName>
    ${costAccSeqTag}
    <CostAccName>${escapeXml(filter?.costAccName?.trim())}</CostAccName>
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
      @PgmSeq = 697;
  `);

  const categoryFilter = filter?.costCategoryFilter?.trim() || "ALL";
  const costAccNameFilter = filter?.costAccName?.trim().toLowerCase() || "";

  let totalInputAmt = 0;
  let totalProdCost = 0;
  let totalMatCost = 0;
  let totalLaborCost = 0;
  let totalOspCost = 0;
  let totalOverheadCost = 0;

  const distinctItems = new Set<string>();
  const distinctAccounts = new Set<number>();

  const itemAggMap = new Map<
    string,
    {
      itemSeq: number;
      itemNo: string;
      itemName: string;
      assetName: string;
      prodQty: number;
      inQty: number;
      preProcAmt: number;
      inputAmt: number;
      procAmt: number;
      subFCost: number;
      totalProdCost: number;
      matCost: number;
      laborCost: number;
      ospCost: number;
      directOverheadCost: number;
      indirectOverheadCost: number;
      accountCount: number;
    }
  >();

  const rows: ErpItemAccountCostRow[] = [];

  for (let idx = 0; idx < rawRows.length; idx++) {
    const r = rawRows[idx];
    const itemSeq = Number(r.ItemSeq ?? 0);
    const itemNo = String(r.ItemNo ?? "").trim();
    const itemName = String(r.ItemName ?? "").trim();
    const costAccSeq = Number(r.CostAccSeq ?? 0);
    const costAccName = String(r.CostAccName ?? "").trim();
    const assetName = String(r.AssetName ?? "제품").trim();
    const costKeySeq = Number(r.CostKeySeq ?? 0);
    const rowCostYM = costKeyToYMMap.get(costKeySeq) || costYMFr;

    if (
      costAccNameFilter &&
      !costAccName.toLowerCase().includes(costAccNameFilter)
    ) {
      continue;
    }

    const cls = classifyCostAccount(costAccName);
    if (categoryFilter !== "ALL" && cls.category !== categoryFilter) {
      continue;
    }

    const prodQty = Number(r.ProdQty ?? 0);
    const inQty = Number(r.InQty ?? 0);
    const preProcAmt = Number(r.PreProcAmt ?? 0);
    const inputAmt = Number(r.Amt ?? 0);
    const procAmt = Number(r.ProcAmt ?? 0);
    const subFCost = Number(r.SubFCost ?? 0);
    const prodCost = Number(r.ProdCost ?? 0);
    const unitProdCost = prodQty > 0 ? prodCost / prodQty : 0;

    totalInputAmt += inputAmt;
    totalProdCost += prodCost;
    if (cls.category === "MAT") totalMatCost += prodCost;
    else if (cls.category === "LABOR") totalLaborCost += prodCost;
    else if (cls.category === "OSP") totalOspCost += prodCost;
    else totalOverheadCost += prodCost;

    if (itemNo) distinctItems.add(itemNo);
    if (costAccSeq) distinctAccounts.add(costAccSeq);

    rows.push({
      rowKey: `${costKeySeq}-${itemSeq}-${costAccSeq}-${idx}`,
      costKeySeq,
      costYM: rowCostYM,
      assetName,
      itemSeq,
      itemNo,
      itemName,
      costAccSeq,
      costAccName,
      costCategory: cls.category,
      costCategoryLabel: cls.label,
      isDirect: cls.isDirect,
      prodQty,
      inQty,
      preProcAmt,
      inputAmt,
      procAmt,
      subFCost,
      prodCost,
      unitProdCost: Math.round(unitProdCost * 100) / 100,
    });

    if (itemNo) {
      const existing = itemAggMap.get(itemNo);
      if (existing) {
        existing.prodQty = Math.max(existing.prodQty, prodQty);
        existing.inQty = Math.max(existing.inQty, inQty);
        existing.preProcAmt += preProcAmt;
        existing.inputAmt += inputAmt;
        existing.procAmt += procAmt;
        existing.subFCost += subFCost;
        existing.totalProdCost += prodCost;
        if (cls.category === "MAT") existing.matCost += prodCost;
        else if (cls.category === "LABOR") existing.laborCost += prodCost;
        else if (cls.category === "OSP") existing.ospCost += prodCost;
        else if (cls.category === "OVERHEAD_DIRECT")
          existing.directOverheadCost += prodCost;
        else existing.indirectOverheadCost += prodCost;
        existing.accountCount += 1;
      } else {
        itemAggMap.set(itemNo, {
          itemSeq,
          itemNo,
          itemName,
          assetName,
          prodQty,
          inQty,
          preProcAmt,
          inputAmt,
          procAmt,
          subFCost,
          totalProdCost: prodCost,
          matCost: cls.category === "MAT" ? prodCost : 0,
          laborCost: cls.category === "LABOR" ? prodCost : 0,
          ospCost: cls.category === "OSP" ? prodCost : 0,
          directOverheadCost: cls.category === "OVERHEAD_DIRECT" ? prodCost : 0,
          indirectOverheadCost:
            cls.category === "OVERHEAD_INDIRECT" ? prodCost : 0,
          accountCount: 1,
        });
      }
    }
  }

  let registeredInVersionItemCount = 0;
  const itemSummaries: ErpItemCostSummaryRow[] = Array.from(
    itemAggMap.values()
  )
    .map((agg) => {
      const qty = agg.prodQty > 0 ? agg.prodQty : agg.inQty > 0 ? agg.inQty : 0;
      const unitActualCost =
        qty > 0 ? Math.round((agg.totalProdCost / qty) * 100) / 100 : 0;
      const unitMatCost =
        qty > 0 ? Math.round((agg.matCost / qty) * 100) / 100 : 0;
      const unitLaborCost =
        qty > 0 ? Math.round((agg.laborCost / qty) * 100) / 100 : 0;
      const unitOspCost =
        qty > 0 ? Math.round((agg.ospCost / qty) * 100) / 100 : 0;
      const unitOverheadCost =
        qty > 0
          ? Math.round(
              ((agg.directOverheadCost + agg.indirectOverheadCost) / qty) * 100
            ) / 100
          : 0;

      const stdInfo = stdRollupMap.get(agg.itemNo);
      const isRegisteredInStd = Boolean(stdInfo);
      if (isRegisteredInStd) registeredInVersionItemCount += 1;

      const stdTotalUnitCost = stdInfo ? stdInfo.totalStdCost : null;
      const unitCostDiff =
        stdTotalUnitCost !== null && qty > 0
          ? Math.round((unitActualCost - stdTotalUnitCost) * 100) / 100
          : null;
      const diffRatePct =
        stdTotalUnitCost && stdTotalUnitCost > 0 && unitCostDiff !== null
          ? Math.round((unitCostDiff / stdTotalUnitCost) * 10000) / 100
          : null;

      return {
        itemSeq: agg.itemSeq,
        itemNo: agg.itemNo,
        itemName: agg.itemName,
        assetName: agg.assetName,
        prodQty: agg.prodQty,
        inQty: agg.inQty,
        preProcAmt: Math.round(agg.preProcAmt),
        inputAmt: Math.round(agg.inputAmt),
        procAmt: Math.round(agg.procAmt),
        subFCost: Math.round(agg.subFCost),
        totalProdCost: Math.round(agg.totalProdCost),
        unitActualCost,
        matCost: Math.round(agg.matCost),
        unitMatCost,
        laborCost: Math.round(agg.laborCost),
        unitLaborCost,
        ospCost: Math.round(agg.ospCost),
        unitOspCost,
        directOverheadCost: Math.round(agg.directOverheadCost),
        indirectOverheadCost: Math.round(agg.indirectOverheadCost),
        unitOverheadCost,
        accountCount: agg.accountCount,
        isRegisteredInStd,
        stdTotalUnitCost,
        stdMatUnitCost: stdInfo ? stdInfo.matCost : null,
        stdLaborUnitCost: stdInfo ? stdInfo.laborCost : null,
        stdOverheadUnitCost: stdInfo ? stdInfo.overheadCost : null,
        unitCostDiff,
        diffRatePct,
      };
    })
    .sort((a, b) => b.totalProdCost - a.totalProdCost);

  return {
    versions,
    selectedVersionCode,
    availableCostYMs,
    latestCostYM,
    assetOptions,
    costAccOptions,
    summary: {
      totalRows: rows.length,
      distinctItemCount: distinctItems.size,
      distinctAccountCount: distinctAccounts.size,
      totalInputAmt: Math.round(totalInputAmt),
      totalProdCost: Math.round(totalProdCost),
      totalMatCost: Math.round(totalMatCost),
      totalLaborCost: Math.round(totalLaborCost),
      totalOspCost: Math.round(totalOspCost),
      totalOverheadCost: Math.round(totalOverheadCost),
      registeredInVersionItemCount,
    },
    rows: rows.slice(0, 1200),
    itemSummaries,
  };
}

export async function applyErpItemCostToStdCostVersion(input: {
  versionCode: string;
  yearMonth?: string;
  items: Array<{
    itemNo: string;
    itemName: string;
    assetName: string;
    prodQty: number;
    unitActualCost: number;
    unitMatCost: number;
    unitLaborCost: number;
    unitOspCost: number;
    unitOverheadCost: number;
  }>;
}): Promise<{
  syncedItemCount: number;
  syncedVarianceCount: number;
  yearMonth: string;
}> {
  const { db } = await resolveStdCostContext();

  if (!input.versionCode || !input.items.length) {
    throw new Error("동기화할 품목을 1건 이상 선택해 주세요.");
  }

  const rawYM = (input.yearMonth || "202609").replace(/[^0-9]/g, "");
  const formattedYM =
    rawYM.length === 6
      ? `${rawYM.slice(0, 4)}-${rawYM.slice(4, 6)}`
      : "2026-09";

  let syncedItemCount = 0;
  let syncedVarianceCount = 0;

  for (const item of input.items) {
    if (!item.itemNo) continue;
    const itemType = item.assetName.includes("반제품") ? "HALF" : "FIN";
    const basePrice = Math.max(0, Math.round(item.unitActualCost * 100) / 100);
    const mpId = `MP_${input.versionCode}_${item.itemNo}`;
    const remarkText = `ERP 계정별원가(_SESMZItemListQuery, ${formattedYM}) 실제단가 연동`;

    // 1. Upsert into DuksanBI_StdMaterialPrice
    await db.$executeRaw`
      MERGE dbo.DuksanBI_StdMaterialPrice AS target
      USING (SELECT ${input.versionCode} AS versionCode, ${item.itemNo} AS itemCode) AS src
      ON (target.versionCode = src.versionCode AND target.itemCode = src.itemCode)
      WHEN MATCHED THEN
        UPDATE SET
          itemName = ${item.itemName},
          itemType = ${itemType},
          foreignUnitPrice = ${basePrice},
          stdUnitPriceKrw = ${basePrice},
          remark = ${remarkText},
          updatedAt = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (id, versionCode, itemCode, itemName, itemType, spec, unit, currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw, vendorName, remark, updatedAt)
        VALUES (${mpId}, ${input.versionCode}, ${item.itemNo}, ${item.itemName}, ${itemType}, ${item.assetName}, N'EA', N'KRW', ${basePrice}, 1, 0, ${basePrice}, N'ERP 제조원가(_SESMZItemListQuery)', ${remarkText}, GETDATE());
    `;
    syncedItemCount += 1;

    // 2. Check or seed DuksanBI_StdCostRollupResult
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
    let stdOsp = Number(existingRollup[0]?.mlOutsourceCost ?? 0);
    let stdOvh =
      Number(existingRollup[0]?.mlVarOverheadCost ?? 0) +
      Number(existingRollup[0]?.mlFixOverheadCost ?? 0);

    if (!existingRollup[0] || stdTotal <= 0) {
      stdMat = Math.round(item.unitMatCost * 100) / 100;
      stdLabor = Math.round(item.unitLaborCost * 100) / 100;
      stdOsp = Math.round(item.unitOspCost * 100) / 100;
      stdOvh = Math.round(item.unitOverheadCost * 100) / 100;
      stdTotal = Math.round((stdMat + stdLabor + stdOsp + stdOvh) * 100) / 100;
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
            slOutsourceCost = ${stdOsp},
            mlMaterialCost = ${stdMat},
            mlLaborCost = ${stdLabor},
            mlVarOverheadCost = ${stdOvh},
            mlFixOverheadCost = 0,
            mlOutsourceCost = ${stdOsp},
            totalStdUnitCost = ${stdTotal},
            calculatedAt = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (id, versionCode, itemCode, itemName, itemType, spec, unit, lowLevelCode, yieldRate,
                  slMaterialCost, slLaborCost, slVarOverheadCost, slFixOverheadCost, slOutsourceCost,
                  mlMaterialCost, mlLaborCost, mlVarOverheadCost, mlFixOverheadCost, mlOutsourceCost,
                  totalStdUnitCost, calculatedAt)
          VALUES (${rollId}, ${input.versionCode}, ${item.itemNo}, ${item.itemName}, ${itemType}, ${item.assetName}, N'EA', 0, 100,
                  ${stdMat}, ${stdLabor}, ${stdOvh}, 0, ${stdOsp},
                  ${stdMat}, ${stdLabor}, ${stdOvh}, 0, ${stdOsp},
                  ${stdTotal}, GETDATE());
      `;
    }

    // 3. Upsert actual vs standard record into DuksanBI_StdVsActualVariance for STDCOST_0004
    const prodQty = item.prodQty > 0 ? item.prodQty : 1;
    const actUnitCost = Math.round(item.unitActualCost * 100) / 100;
    const stdTotalCost = Math.round(stdTotal * prodQty);
    const actualTotalCost = Math.round(actUnitCost * prodQty);
    const totalVariance = actualTotalCost - stdTotalCost;
    const matVariance = Math.round((item.unitMatCost - stdMat) * prodQty);
    const laborVariance = Math.round((item.unitLaborCost - stdLabor) * prodQty);
    const outsourceVariance = Math.round((item.unitOspCost - stdOsp) * prodQty);
    const overheadVariance =
      totalVariance - matVariance - laborVariance - outsourceVariance;
    const priceVariance = Math.round(
      matVariance * 0.62 + laborVariance * 0.45 + outsourceVariance
    );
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
          actualProdQty = ${prodQty},
          stdUnitCost = ${stdTotal},
          actualUnitCost = ${actUnitCost},
          stdTotalCost = ${stdTotalCost},
          actualTotalCost = ${actualTotalCost},
          matVariance = ${matVariance},
          laborVariance = ${laborVariance},
          overheadVariance = ${overheadVariance},
          outsourceVariance = ${outsourceVariance},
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
        VALUES (${varId}, ${input.versionCode}, ${formattedYM}, ${item.itemNo}, ${item.itemName}, ${itemType}, N'EA',
                ${prodQty}, ${stdTotal}, ${actUnitCost}, ${stdTotalCost}, ${actualTotalCost},
                ${matVariance}, ${laborVariance}, ${overheadVariance}, ${outsourceVariance},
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
