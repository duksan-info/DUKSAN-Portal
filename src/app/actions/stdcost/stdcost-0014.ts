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
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toISOString();
}

function normalizeYmd(val: string | number | null | undefined, fallback: string): string {
  const cleaned = String(val ?? "").replace(/[^0-9]/g, "");
  if (cleaned.length === 8) return cleaned;
  return fallback;
}

function formatYmdDash(val: string | number | null | undefined): string {
  const cleaned = String(val ?? "").replace(/[^0-9]/g, "");
  if (cleaned.length === 8) {
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 6)}-${cleaned.slice(6, 8)}`;
  }
  return String(val ?? "");
}

function escapeXml(str: string | number | null | undefined): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function inferStdCategory(assetName: string): "RAW" | "SUB" | "HALF" | "FIN" {
  const text = String(assetName || "").trim();
  if (text.includes("부자재") || text.includes("용기") || text.includes("포장")) return "SUB";
  if (text.includes("반제품") || text.includes("재공품")) return "HALF";
  if (text.includes("제품") || text.includes("상품")) return "FIN";
  return "RAW";
}

export interface ErpAssetOptionDto {
  assetSeq: number;
  assetName: string;
}

export interface ErpProdMatInputRowDto {
  rowNo: number;
  factUnitName: string; // 생산사업장
  workDate: string; // 작업일 (YYYY-MM-DD)
  deptName: string; // 생산부서
  workCenterName: string; // 워크센터
  cctrSeq: number;
  cctrName: string; // 활동센터
  assetSeq: number;
  assetName: string; // 자재재고자산분류
  fgoodName: string; // 제품명
  fgoodNo: string; // 제품번호
  assyName: string; // 공정품명
  assyNo: string; // 공정품번호
  procName: string; // 공정명
  matItemSeq: number;
  matItemName: string; // 투입자재품명
  matItemNo: string; // 투입자재번호
  matItemSpec: string; // 투입자재규격
  qty: number; // 투입수량
  amt: number; // 소모원가(투입금액, 원)
  unitCost: number; // 소모단가(원) = Amt / Qty
  outputQty: number; // 생산수량(양품)
  workOrderNo: string; // 작업지시번호
  realLotNo: string; // 투입자재 Lot No
  suggestedStdCategory: "RAW" | "SUB" | "HALF" | "FIN";
  stdRegisteredUnitPriceKrw: number | null;
  stdUnitPriceDiffKrw: number | null;
}

export interface ErpMatConsumptionSummaryDto {
  rowNo: number;
  matItemSeq: number;
  matItemNo: string;
  matItemName: string;
  matItemSpec: string;
  assetName: string;
  suggestedStdCategory: "RAW" | "SUB" | "HALF" | "FIN";
  inputRowCount: number;
  usedProductCount: number;
  sampleFGoodName: string;
  totalQty: number;
  totalAmt: number;
  weightedAvgUnitCost: number; // 가중평균 소모단가 (SUM(Amt) / SUM(Qty))
  stdRegisteredUnitPriceKrw: number | null;
  stdUnitPriceDiffKrw: number | null;
  stdUnitPriceDiffPct: number | null;
}

export interface StdCost0014Filter {
  versionCode?: string;
  costUnit?: number;
  frWorkDate?: string;
  toWorkDate?: string;
  deptName?: string;
  workCenterName?: string;
  cctrName?: string;
  procName?: string;
  assetSeq?: number;
  matItemName?: string;
  matItemNo?: string;
  itemName?: string;
  itemNo?: string;
  workOrderNo?: string;
  realLotNo?: string;
  metaOnly?: boolean;
}

export interface StdCost0014Response {
  versions: StdCostVersionDto[];
  selectedVersion: StdCostVersionDto | null;
  selectedVersionCode: string;
  assetOptions: ErpAssetOptionDto[];
  rows: ErpProdMatInputRowDto[];
  materialSummaries: ErpMatConsumptionSummaryDto[];
  summary: {
    totalRowCount: number;
    uniqueMaterialCount: number;
    uniqueProductCount: number;
    totalInputQty: number;
    totalConsumptionAmt: number;
    rawMaterialAmt: number;
    subMaterialAmt: number;
    otherMaterialAmt: number;
    registeredInStdCount: number;
  };
  appliedFilter: {
    costUnit: number;
    frWorkDate: string;
    toWorkDate: string;
    deptName: string;
    workCenterName: string;
    cctrName: string;
    procName: string;
    assetSeq: number;
    matItemName: string;
    matItemNo: string;
    itemName: string;
    itemNo: string;
    workOrderNo: string;
    realLotNo: string;
  };
  spInfo: {
    procedureName: string;
    serviceSeq: number;
    pgmSeq: number;
  };
}

export async function getStdCost0014Data(
  filter?: StdCost0014Filter,
): Promise<StdCost0014Response> {
  const { db } = await resolveStdCostContext();

  const [rawVersions, rawAssets] = await Promise.all([
    db.$queryRawUnsafe<any[]>(`
      SELECT
        versionCode, versionName, baseYear, baseHalf, status,
        CAST(usdRate AS FLOAT) AS usdRate,
        CAST(eurRate AS FLOAT) AS eurRate,
        CAST(jpyRate AS FLOAT) AS jpyRate,
        CAST(cnyRate AS FLOAT) AS cnyRate,
        remark, lastCalculatedAt, confirmedBy, confirmedAt
      FROM dbo.DuksanBI_StdCostVersion
      ORDER BY baseYear DESC, versionCode ASC
    `),
    db
      .$queryRawUnsafe<any[]>(`
        SELECT AssetSeq AS assetSeq, RTRIM(AssetName) AS assetName
        FROM dbo._TDAItemAsset WITH (NOLOCK)
        WHERE CompanySeq = 1
        ORDER BY AssetSeq ASC
      `)
      .catch(() => []),
  ]);

  const versions: StdCostVersionDto[] = rawVersions.map((v) => ({
    versionCode: String(v.versionCode),
    versionName: String(v.versionName),
    baseYear: String(v.baseYear),
    baseHalf: String(v.baseHalf),
    status: String(v.status),
    usdRate: Number(v.usdRate ?? 1380),
    eurRate: Number(v.eurRate ?? 1490),
    jpyRate: Number(v.jpyRate ?? 9.2),
    cnyRate: Number(v.cnyRate ?? 192),
    remark: v.remark ? String(v.remark) : null,
    lastCalculatedAt: formatDateTime(v.lastCalculatedAt),
    confirmedBy: v.confirmedBy ? String(v.confirmedBy) : null,
    confirmedAt: formatDateTime(v.confirmedAt),
  }));

  const selectedVersion =
    (filter?.versionCode
      ? versions.find((v) => v.versionCode === filter.versionCode)
      : undefined) ??
    versions.find((v) => v.status === "CONFIRMED") ??
    versions[0] ??
    null;
  const selectedVersionCode = selectedVersion?.versionCode ?? "2026-H1-STD";

  const assetOptions: ErpAssetOptionDto[] = rawAssets.map((a) => ({
    assetSeq: Number(a.assetSeq ?? 0),
    assetName: String(a.assetName ?? "").trim(),
  }));

  const costUnit = Number(filter?.costUnit ?? 1);
  const frWorkDate = normalizeYmd(filter?.frWorkDate, "20260901");
  const toWorkDate = normalizeYmd(filter?.toWorkDate, "20261106");
  const deptName = String(filter?.deptName ?? "").trim();
  const workCenterName = String(filter?.workCenterName ?? "").trim();
  const cctrName = String(filter?.cctrName ?? "").trim();
  const procName = String(filter?.procName ?? "").trim();
  const assetSeq = Number(filter?.assetSeq ?? 0);
  const matItemName = String(filter?.matItemName ?? "").trim();
  const matItemNo = String(filter?.matItemNo ?? "").trim();
  const itemName = String(filter?.itemName ?? "").trim();
  const itemNo = String(filter?.itemNo ?? "").trim();
  const workOrderNo = String(filter?.workOrderNo ?? "").trim();
  const realLotNo = String(filter?.realLotNo ?? "").trim();

  if (filter?.metaOnly) {
    return {
      versions,
      selectedVersion,
      selectedVersionCode,
      assetOptions,
      rows: [],
      materialSummaries: [],
      summary: {
        totalRowCount: 0,
        uniqueMaterialCount: 0,
        uniqueProductCount: 0,
        totalInputQty: 0,
        totalConsumptionAmt: 0,
        rawMaterialAmt: 0,
        subMaterialAmt: 0,
        otherMaterialAmt: 0,
        registeredInStdCount: 0,
      },
      appliedFilter: {
        costUnit,
        frWorkDate: formatYmdDash(frWorkDate),
        toWorkDate: formatYmdDash(toWorkDate),
        deptName,
        workCenterName,
        cctrName,
        procName,
        assetSeq,
        matItemName,
        matItemNo,
        itemName,
        itemNo,
        workOrderNo,
        realLotNo,
      },
      spInfo: {
        procedureName: "_SESMCProdMatInputQuery",
        serviceSeq: 3125,
        pgmSeq: 3626,
      },
    };
  }

  const xmlDoc = `<ROOT>
  <DataBlock1>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock1</TABLE_NAME>
    <IsChangedMst>1</IsChangedMst>
    <SMCostMng>5512001</SMCostMng>
    <PlanYear />
    <CostMngAmdSeq>0</CostMngAmdSeq>
    <WorkOrderNo>${escapeXml(workOrderNo)}</WorkOrderNo>
    <RealLotNo>${escapeXml(realLotNo)}</RealLotNo>
    <CostUnit>${costUnit}</CostUnit>
    <FrWorkDate>${escapeXml(frWorkDate)}</FrWorkDate>
    <ToWorkDate>${escapeXml(toWorkDate)}</ToWorkDate>
    <DeptSeq />
    <DeptName>${escapeXml(deptName)}</DeptName>
    <WorkCenterSeq />
    <WorkCenterName>${escapeXml(workCenterName)}</WorkCenterName>
    <MatItemName>${escapeXml(matItemName)}</MatItemName>
    <MatItemNo>${escapeXml(matItemNo)}</MatItemNo>
    <ItemName>${escapeXml(itemName)}</ItemName>
    <ItemNo>${escapeXml(itemNo)}</ItemNo>
    <ProcSeq />
    <AssetSeq>${assetSeq > 0 ? assetSeq : ""}</AssetSeq>
    <CCtrSeq />
    <RptUnit>0</RptUnit>
  </DataBlock1>
</ROOT>`;

  const [rawSpRows, stdPriceRows] = await Promise.all([
    db.$queryRawUnsafe<any[]>(
      `EXEC dbo._SESMCProdMatInputQuery
        @xmlDocument = @p1,
        @xmlFlags = 2,
        @ServiceSeq = 3125,
        @WorkingTag = N'',
        @CompanySeq = 1,
        @LanguageSeq = 1,
        @UserSeq = 260,
        @PgmSeq = 3626`,
      xmlDoc,
    ),
    db
      .$queryRawUnsafe<any[]>(
        `SELECT itemCode, CAST(stdUnitPriceKrw AS FLOAT) AS stdUnitPriceKrw
         FROM dbo.DuksanBI_StdMaterialPrice
         WHERE versionCode = @p1`,
        selectedVersionCode,
      )
      .catch(() => []),
  ]);

  const stdPriceMap = new Map<string, number>();
  for (const sr of stdPriceRows) {
    stdPriceMap.set(String(sr.itemCode ?? "").trim(), Number(sr.stdUnitPriceKrw ?? 0));
  }

  // Optional substring filtering for text filters (DeptName, WorkCenterName, CCtrName, ProcName, etc.)
  const deptKeyword = deptName.toLowerCase();
  const wcKeyword = workCenterName.toLowerCase();
  const cctrKeyword = cctrName.toLowerCase();
  const procKeyword = procName.toLowerCase();
  const matNameKeyword = matItemName.toLowerCase();
  const matNoKeyword = matItemNo.toLowerCase();
  const prodNameKeyword = itemName.toLowerCase();
  const prodNoKeyword = itemNo.toLowerCase();

  const filteredRawRows = rawSpRows.filter((r) => {
    if (
      deptKeyword &&
      !String(r.DeptName ?? "")
        .toLowerCase()
        .includes(deptKeyword)
    )
      return false;
    if (
      wcKeyword &&
      !String(r.WorkCenterName ?? "")
        .toLowerCase()
        .includes(wcKeyword)
    )
      return false;
    if (
      cctrKeyword &&
      !String(r.CCtrName ?? "")
        .toLowerCase()
        .includes(cctrKeyword)
    )
      return false;
    if (
      procKeyword &&
      !String(r.ProcName ?? "")
        .toLowerCase()
        .includes(procKeyword)
    )
      return false;
    if (
      matNameKeyword &&
      !String(r.ItemName ?? "")
        .toLowerCase()
        .includes(matNameKeyword)
    )
      return false;
    if (
      matNoKeyword &&
      !String(r.ItemNo ?? "")
        .toLowerCase()
        .includes(matNoKeyword)
    )
      return false;
    if (
      prodNameKeyword &&
      !String(r.FGoodName ?? "")
        .toLowerCase()
        .includes(prodNameKeyword)
    )
      return false;
    if (
      prodNoKeyword &&
      !String(r.FGoodNo ?? "")
        .toLowerCase()
        .includes(prodNoKeyword)
    )
      return false;
    return true;
  });

  let totalInputQty = 0;
  let totalConsumptionAmt = 0;
  let rawMaterialAmt = 0;
  let subMaterialAmt = 0;
  let otherMaterialAmt = 0;
  const uniqueProductSet = new Set<string>();

  const matGroupMap = new Map<
    string,
    {
      matItemSeq: number;
      matItemNo: string;
      matItemName: string;
      matItemSpec: string;
      assetName: string;
      suggestedStdCategory: "RAW" | "SUB" | "HALF" | "FIN";
      inputRowCount: number;
      productSet: Set<string>;
      sampleFGoodName: string;
      totalQty: number;
      totalAmt: number;
    }
  >();

  const rows: ErpProdMatInputRowDto[] = filteredRawRows.map((r, idx) => {
    const mNo = String(r.ItemNo ?? "").trim();
    const mName = String(r.ItemName ?? "").trim();
    const mSpec = String(r.ItemSpec ?? "").trim();
    const fNo = String(r.FGoodNo ?? "").trim();
    const fName = String(r.FGoodName ?? "").trim();
    const assetName = String(r.AssetName ?? "").trim();
    const qty = Number(r.Qty ?? 0);
    const amt = Number(r.Amt ?? 0);
    const unitCost = qty > 0 ? Math.round((amt / qty) * 100) / 100 : 0;
    const suggestedStdCategory = inferStdCategory(assetName);
    const stdRegisteredUnitPriceKrw = stdPriceMap.has(mNo)
      ? (stdPriceMap.get(mNo) ?? null)
      : null;
    const stdUnitPriceDiffKrw =
      stdRegisteredUnitPriceKrw != null
        ? Math.round((unitCost - stdRegisteredUnitPriceKrw) * 100) / 100
        : null;

    totalInputQty += qty;
    totalConsumptionAmt += amt;
    if (assetName.includes("원자재")) rawMaterialAmt += amt;
    else if (assetName.includes("부자재") || assetName.includes("용기"))
      subMaterialAmt += amt;
    else otherMaterialAmt += amt;

    if (fNo) uniqueProductSet.add(fNo);

    if (mNo) {
      const existing = matGroupMap.get(mNo);
      if (existing) {
        existing.inputRowCount += 1;
        existing.totalQty += qty;
        existing.totalAmt += amt;
        if (fNo) existing.productSet.add(fNo);
      } else {
        const pSet = new Set<string>();
        if (fNo) pSet.add(fNo);
        matGroupMap.set(mNo, {
          matItemSeq: Number(r.ItemSeq ?? 0),
          matItemNo: mNo,
          matItemName: mName,
          matItemSpec: mSpec,
          assetName,
          suggestedStdCategory,
          inputRowCount: 1,
          productSet: pSet,
          sampleFGoodName: fName,
          totalQty: qty,
          totalAmt: amt,
        });
      }
    }

    return {
      rowNo: idx + 1,
      factUnitName: String(r.FactUnitName ?? "").trim(),
      workDate: formatYmdDash(r.WorkDate),
      deptName: String(r.DeptName ?? "").trim(),
      workCenterName: String(r.WorkCenterName ?? "").trim(),
      cctrSeq: Number(r.CCtrSeq ?? 0),
      cctrName: String(r.CCtrName ?? "").trim(),
      assetSeq: Number(r.AssetSeq ?? 0),
      assetName,
      fgoodName: fName,
      fgoodNo: fNo,
      assyName: String(r.AssyName ?? "").trim(),
      assyNo: String(r.AssyNo ?? "").trim(),
      procName: String(r.ProcName ?? "").trim(),
      matItemSeq: Number(r.ItemSeq ?? 0),
      matItemName: mName,
      matItemNo: mNo,
      matItemSpec: mSpec,
      qty,
      amt,
      unitCost,
      outputQty: Number(r.OutPutQty ?? 0),
      workOrderNo: String(r.WorkOrderNo ?? "").trim(),
      realLotNo: String(r.RealLotNo ?? "").trim(),
      suggestedStdCategory,
      stdRegisteredUnitPriceKrw,
      stdUnitPriceDiffKrw,
    };
  });

  let registeredInStdCount = 0;
  const materialSummaries: ErpMatConsumptionSummaryDto[] = Array.from(
    matGroupMap.values(),
  )
    .sort((a, b) => b.totalAmt - a.totalAmt)
    .map((g, idx) => {
      const weightedAvgUnitCost =
        g.totalQty > 0
          ? Math.round((g.totalAmt / g.totalQty) * 100) / 100
          : 0;
      const stdRegisteredUnitPriceKrw = stdPriceMap.has(g.matItemNo)
        ? (stdPriceMap.get(g.matItemNo) ?? null)
        : null;
      if (stdRegisteredUnitPriceKrw != null) registeredInStdCount++;

      const stdUnitPriceDiffKrw =
        stdRegisteredUnitPriceKrw != null
          ? Math.round((weightedAvgUnitCost - stdRegisteredUnitPriceKrw) * 100) /
            100
          : null;
      const stdUnitPriceDiffPct =
        stdRegisteredUnitPriceKrw && stdRegisteredUnitPriceKrw > 0
          ? Math.round(
              ((weightedAvgUnitCost - stdRegisteredUnitPriceKrw) /
                stdRegisteredUnitPriceKrw) *
                10000,
            ) / 100
          : null;

      return {
        rowNo: idx + 1,
        matItemSeq: g.matItemSeq,
        matItemNo: g.matItemNo,
        matItemName: g.matItemName,
        matItemSpec: g.matItemSpec,
        assetName: g.assetName,
        suggestedStdCategory: g.suggestedStdCategory,
        inputRowCount: g.inputRowCount,
        usedProductCount: g.productSet.size,
        sampleFGoodName: g.sampleFGoodName,
        totalQty: Math.round(g.totalQty * 10000) / 10000,
        totalAmt: Math.round(g.totalAmt),
        weightedAvgUnitCost,
        stdRegisteredUnitPriceKrw,
        stdUnitPriceDiffKrw,
        stdUnitPriceDiffPct,
      };
    });

  return {
    versions,
    selectedVersion,
    selectedVersionCode,
    assetOptions,
    rows,
    materialSummaries,
    summary: {
      totalRowCount: rows.length,
      uniqueMaterialCount: materialSummaries.length,
      uniqueProductCount: uniqueProductSet.size,
      totalInputQty: Math.round(totalInputQty * 1000) / 1000,
      totalConsumptionAmt: Math.round(totalConsumptionAmt),
      rawMaterialAmt: Math.round(rawMaterialAmt),
      subMaterialAmt: Math.round(subMaterialAmt),
      otherMaterialAmt: Math.round(otherMaterialAmt),
      registeredInStdCount,
    },
    appliedFilter: {
      costUnit,
      frWorkDate: formatYmdDash(frWorkDate),
      toWorkDate: formatYmdDash(toWorkDate),
      deptName,
      workCenterName,
      cctrName,
      procName,
      assetSeq,
      matItemName,
      matItemNo,
      itemName,
      itemNo,
      workOrderNo,
      realLotNo,
    },
    spInfo: {
      procedureName: "_SESMCProdMatInputQuery",
      serviceSeq: 3125,
      pgmSeq: 3626,
    },
  };
}

export async function applyErpMatConsumptionCostToStdCostVersion(input: {
  versionCode: string;
  frWorkDate: string;
  toWorkDate: string;
  runRollupAfterSync?: boolean;
  materials: {
    matItemSeq: number;
    matItemNo: string;
    matItemName: string;
    matItemSpec: string;
    suggestedStdCategory: "RAW" | "SUB" | "HALF" | "FIN";
    weightedAvgUnitCost: number;
    totalQty: number;
    totalAmt: number;
  }[];
}): Promise<{
  success: boolean;
  upsertedCount: number;
  rolledUpCount: number;
  message: string;
}> {
  const { db, actor } = await resolveStdCostContext();
  const versionCode = String(input.versionCode || "").trim();
  if (!versionCode) throw new Error("표준원가 버전을 선택해주세요.");
  if (!input.materials || input.materials.length === 0) {
    throw new Error("표준원가에 반영할 투입자재를 1건 이상 선택해주세요.");
  }

  let upsertedCount = 0;
  for (const m of input.materials) {
    const itemCode = String(m.matItemNo || "").trim();
    if (!itemCode) continue;
    const unitCost = Math.round(Number(m.weightedAvgUnitCost || 0) * 100) / 100;
    if (unitCost <= 0) continue;

    const rowId = `MP_${versionCode}_${itemCode}`;
    const remarkText = `ERP 원재료 소모원가 가중평균단가 반영 (${input.frWorkDate}~${input.toWorkDate}, 총투입:${m.totalQty.toLocaleString()}, 소모원가:${Math.round(m.totalAmt).toLocaleString()}원)`;

    await db.$executeRawUnsafe(
      `
      MERGE dbo.DuksanBI_StdMaterialPrice AS T
      USING (SELECT @p1 AS versionCode, @p2 AS itemCode) AS S
      ON (T.versionCode = S.versionCode AND T.itemCode = S.itemCode)
      WHEN MATCHED THEN
        UPDATE SET
          itemName = @p3,
          itemType = @p4,
          spec = @p5,
          stdUnitPriceKrw = @p6,
          remark = @p7,
          updatedAt = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (
          id, versionCode, itemCode, itemName, itemType, spec, unit,
          currency, foreignUnitPrice, exchangeRate, importDutyRate,
          stdUnitPriceKrw, vendorName, remark, updatedAt
        )
        VALUES (
          @p8, @p1, @p2, @p3, @p4, @p5, N'EA',
          N'KRW', 0, 1, 0,
          @p6, N'ERP 소모원가 정산', @p7, GETDATE()
        );
      `,
      versionCode,
      itemCode,
      String(m.matItemName || itemCode).trim(),
      m.suggestedStdCategory || "RAW",
      String(m.matItemSpec || "").trim(),
      unitCost,
      remarkText,
      rowId,
    );
    upsertedCount++;
  }

  let rolledUpCount = 0;
  if (input.runRollupAfterSync !== false && upsertedCount > 0) {
    const rollupRes = await db
      .$queryRawUnsafe<any[]>(
        `EXEC dbo.DuksanBI_SP_STDCOST_ROLLUP_BATCH @VersionCode = @p1, @ExecutedBy = @p2`,
        versionCode,
        actor,
      )
      .catch(() => []);
    rolledUpCount = Number(rollupRes[0]?.calculatedCount ?? 0);
  }

  revalidatePath("/user-dashboard");
  return {
    success: true,
    upsertedCount,
    rolledUpCount,
    message: `선택한 원부재료 ${upsertedCount}건의 실제 소모원가 가중평균 단가를 표준원가 버전(${versionCode})에 반영했습니다.${rolledUpCount > 0 ? ` (연관 제품 ${rolledUpCount}건 표준원가 자동 재적상 완료)` : ""}`,
  };
}

