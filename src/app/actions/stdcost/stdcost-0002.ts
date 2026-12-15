"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { requireStdCostMenuAccess } from "@/lib/stdcost-auth";
import { ensureStdCostInfrastructure } from "./stdcost-setup";
import type {
  StdCostVersionDto,
  StdMaterialPriceDto,
  StdCostCenterRateDto,
} from "./stdcost-0001";

export type StdBomRoutingDto = {
  id: string;
  versionCode: string;
  parentItemCode: string;
  parentItemName: string;
  parentItemType: string;
  parentUnit: string;
  childItemCode: string;
  childItemName: string;
  childItemType: string;
  childUnit: string;
  childUnitPriceKrw: number;
  seqNo: number;
  netQty: number;
  lossRate: number;
  yieldRate: number;
  stdInputQty: number;
  workCenterCode: string | null;
  workCenterName: string | null;
  timeUnit: string | null;
  directLaborRate: number;
  varOverheadRate: number;
  fixOverheadRate: number;
  stdWorkHours: number;
  isOutsourced: boolean;
  outsourceVendor: string | null;
  outsourceUnitCost: number;
  remark: string | null;
};

async function resolveStdCostContext() {
  // 유효한 로그인 세션이 없으면 즉시 거부 (default DB / "ADMIN" 대체 실행 금지)
  const user = await requireStdCostMenuAccess("STDCOST_0002");
  const dbKey = user.database ?? "default";
  await ensureStdCostInfrastructure(dbKey);
  const db = getPrisma(dbKey);
  return { db, user };
}

function formatDateTime(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return val.toISOString().slice(0, 19).replace("T", " ");
  }
  return String(val).slice(0, 19).replace("T", " ");
}

/**
 * STDCOST_0002: 버전별 품목 목록, 공정 임율, 다단계 표준 BOM 및 공정/외주 라우팅 조회
 */
export async function getStdCost0002Data(requestedVersionCode?: string): Promise<{
  versions: StdCostVersionDto[];
  activeVersion: StdCostVersionDto | null;
  items: StdMaterialPriceDto[];
  workCenters: StdCostCenterRateDto[];
  bomRows: StdBomRoutingDto[];
}> {
  const { db } = await resolveStdCostContext();

  try {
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

    const activeVersion =
      versions.find((v) => v.versionCode === requestedVersionCode) ||
      versions[0] ||
      null;

    if (!activeVersion) {
      return {
        versions: [],
        activeVersion: null,
        items: [],
        workCenters: [],
        bomRows: [],
      };
    }

    const verCode = activeVersion.versionCode;

    const [rawItems, rawWorkCenters, rawBoms] = await Promise.all([
      db.$queryRaw<any[]>`
        SELECT
          id, versionCode, itemCode, itemName, itemType, spec, unit,
          currency, foreignUnitPrice, exchangeRate, importDutyRate,
          stdUnitPriceKrw, vendorName, remark
        FROM dbo.DuksanPortal_StdMaterialPrice
        WHERE versionCode = ${verCode}
        ORDER BY
          CASE itemType
            WHEN 'FIN' THEN 1
            WHEN 'HALF' THEN 2
            WHEN 'RAW' THEN 3
            WHEN 'SUB' THEN 4
            ELSE 5
          END,
          itemCode ASC
      `,
      db.$queryRaw<any[]>`
        SELECT
          id, versionCode, workCenterCode, workCenterName, timeUnit,
          directLaborRate, varOverheadRate, fixOverheadRate, stdMonthlyHours, remark
        FROM dbo.DuksanPortal_StdCostCenterRate
        WHERE versionCode = ${verCode}
        ORDER BY workCenterCode ASC
      `,
      db.$queryRaw<any[]>`
        SELECT
          b.id,
          b.versionCode,
          b.parentItemCode,
          ISNULL(p.itemName, b.parentItemCode) AS parentItemName,
          ISNULL(p.itemType, 'FIN') AS parentItemType,
          ISNULL(p.unit, 'KG') AS parentUnit,
          b.childItemCode,
          ISNULL(c.itemName, b.childItemCode) AS childItemName,
          ISNULL(c.itemType, 'RAW') AS childItemType,
          ISNULL(c.unit, 'KG') AS childUnit,
          ISNULL(r.totalStdUnitCost, ISNULL(c.stdUnitPriceKrw, 0)) AS childUnitPriceKrw,
          b.seqNo,
          b.netQty,
          b.lossRate,
          b.yieldRate,
          b.stdInputQty,
          b.workCenterCode,
          wc.workCenterName,
          wc.timeUnit,
          ISNULL(wc.directLaborRate, 0) AS directLaborRate,
          ISNULL(wc.varOverheadRate, 0) AS varOverheadRate,
          ISNULL(wc.fixOverheadRate, 0) AS fixOverheadRate,
          b.stdWorkHours,
          b.isOutsourced,
          b.outsourceVendor,
          b.outsourceUnitCost,
          b.remark
        FROM dbo.DuksanPortal_StdBomRouting b
        LEFT JOIN dbo.DuksanPortal_StdMaterialPrice p
          ON p.versionCode = b.versionCode AND p.itemCode = b.parentItemCode
        LEFT JOIN dbo.DuksanPortal_StdMaterialPrice c
          ON c.versionCode = b.versionCode AND c.itemCode = b.childItemCode
        LEFT JOIN dbo.DuksanPortal_StdCostRollupResult r
          ON r.versionCode = b.versionCode AND r.itemCode = b.childItemCode
        LEFT JOIN dbo.DuksanPortal_StdCostCenterRate wc
          ON wc.versionCode = b.versionCode AND wc.workCenterCode = b.workCenterCode
        WHERE b.versionCode = ${verCode}
        ORDER BY b.parentItemCode ASC, b.seqNo ASC, b.childItemCode ASC
      `,
    ]);

    return {
      versions,
      activeVersion,
      items: rawItems.map((m) => ({
        id: String(m.id),
        versionCode: String(m.versionCode),
        itemCode: String(m.itemCode),
        itemName: String(m.itemName),
        itemType: String(m.itemType),
        spec: m.spec ? String(m.spec) : null,
        unit: String(m.unit),
        currency: String(m.currency),
        foreignUnitPrice: Number(m.foreignUnitPrice),
        exchangeRate: Number(m.exchangeRate),
        importDutyRate: Number(m.importDutyRate),
        stdUnitPriceKrw: Number(m.stdUnitPriceKrw),
        vendorName: m.vendorName ? String(m.vendorName) : null,
        remark: m.remark ? String(m.remark) : null,
      })),
      workCenters: rawWorkCenters.map((w) => ({
        id: String(w.id),
        versionCode: String(w.versionCode),
        workCenterCode: String(w.workCenterCode),
        workCenterName: String(w.workCenterName),
        timeUnit: String(w.timeUnit),
        directLaborRate: Number(w.directLaborRate),
        varOverheadRate: Number(w.varOverheadRate),
        fixOverheadRate: Number(w.fixOverheadRate),
        stdMonthlyHours: Number(w.stdMonthlyHours),
        remark: w.remark ? String(w.remark) : null,
      })),
      bomRows: rawBoms.map((b) => ({
        id: String(b.id),
        versionCode: String(b.versionCode),
        parentItemCode: String(b.parentItemCode),
        parentItemName: String(b.parentItemName),
        parentItemType: String(b.parentItemType),
        parentUnit: String(b.parentUnit),
        childItemCode: String(b.childItemCode),
        childItemName: String(b.childItemName),
        childItemType: String(b.childItemType),
        childUnit: String(b.childUnit),
        childUnitPriceKrw: Number(b.childUnitPriceKrw),
        seqNo: Number(b.seqNo),
        netQty: Number(b.netQty),
        lossRate: Number(b.lossRate),
        yieldRate: Number(b.yieldRate),
        stdInputQty: Number(b.stdInputQty),
        workCenterCode: b.workCenterCode ? String(b.workCenterCode) : null,
        workCenterName: b.workCenterName ? String(b.workCenterName) : null,
        timeUnit: b.timeUnit ? String(b.timeUnit) : null,
        directLaborRate: Number(b.directLaborRate),
        varOverheadRate: Number(b.varOverheadRate),
        fixOverheadRate: Number(b.fixOverheadRate),
        stdWorkHours: Number(b.stdWorkHours),
        isOutsourced: Boolean(b.isOutsourced),
        outsourceVendor: b.outsourceVendor ? String(b.outsourceVendor) : null,
        outsourceUnitCost: Number(b.outsourceUnitCost),
        remark: b.remark ? String(b.remark) : null,
      })),
    };
  } catch (err) {
    console.error("getStdCost0002Data failed:", err);
    return {
      versions: [],
      activeVersion: null,
      items: [],
      workCenters: [],
      bomRows: [],
    };
  }
}

/**
 * 표준 BOM 및 공정/외주가공 기준 저장 (신규/수정)
 */
export async function saveStdBomRouting(data: {
  id?: string;
  versionCode: string;
  parentItemCode: string;
  childItemCode: string;
  seqNo: number;
  netQty: number;
  lossRate: number;
  yieldRate: number;
  workCenterCode?: string | null;
  stdWorkHours: number;
  isOutsourced: boolean;
  outsourceVendor?: string | null;
  outsourceUnitCost: number;
  remark?: string | null;
}): Promise<{ success: boolean; error?: string }> {
  const { db } = await resolveStdCostContext();

  try {
    const verRows = await db.$queryRaw<any[]>`
      SELECT versionCode, status FROM dbo.DuksanPortal_StdCostVersion WHERE versionCode = ${data.versionCode}
    `;
    const version = verRows[0];
    if (!version) {
      return { success: false, error: "버전 정보를 찾을 수 없습니다." };
    }
    if (version.status === "CONFIRMED") {
      return { success: false, error: "확정 마감된 버전은 수정할 수 없습니다." };
    }

    const parentItemCode = data.parentItemCode.trim().toUpperCase();
    const childItemCode = data.childItemCode.trim().toUpperCase();
    if (!parentItemCode || !childItemCode) {
      return { success: false, error: "모품목과 자품목을 모두 선택해 주세요." };
    }
    if (parentItemCode === childItemCode) {
      return { success: false, error: "모품목과 자품목은 동일할 수 없습니다." };
    }

    const seqNo = Number(data.seqNo) || 1;
    const netQty = Number(data.netQty) || 0;
    const lossRate = Number(data.lossRate) || 0;
    const yieldRate = Number(data.yieldRate) > 0 ? Number(data.yieldRate) : 100;
    const stdInputQty = Number(
      ((netQty * (1 + lossRate / 100)) / (yieldRate / 100)).toFixed(6)
    );
    const workCenterCode = data.workCenterCode?.trim() || null;
    const stdWorkHours = Number(data.stdWorkHours) || 0;
    const isOutsourced = data.isOutsourced ? 1 : 0;
    const outsourceVendor = data.isOutsourced
      ? data.outsourceVendor?.trim() || null
      : null;
    const outsourceUnitCost = data.isOutsourced
      ? Number(data.outsourceUnitCost) || 0
      : 0;
    const remark = data.remark?.trim() || null;
    const newId = `BOM_${data.versionCode}_${parentItemCode}_${childItemCode}`;

    await db.$executeRaw`
      IF EXISTS (
        SELECT 1 FROM dbo.DuksanPortal_StdBomRouting
        WHERE versionCode = ${data.versionCode}
          AND parentItemCode = ${parentItemCode}
          AND childItemCode = ${childItemCode}
      )
      BEGIN
        UPDATE dbo.DuksanPortal_StdBomRouting
        SET
          seqNo = ${seqNo},
          netQty = ${netQty},
          lossRate = ${lossRate},
          yieldRate = ${yieldRate},
          stdInputQty = ${stdInputQty},
          workCenterCode = ${workCenterCode},
          stdWorkHours = ${stdWorkHours},
          isOutsourced = ${isOutsourced},
          outsourceVendor = ${outsourceVendor},
          outsourceUnitCost = ${outsourceUnitCost},
          remark = ${remark},
          updatedAt = GETDATE()
        WHERE versionCode = ${data.versionCode}
          AND parentItemCode = ${parentItemCode}
          AND childItemCode = ${childItemCode}
      END
      ELSE
      BEGIN
        INSERT INTO dbo.DuksanPortal_StdBomRouting (
          id, versionCode, parentItemCode, childItemCode, seqNo,
          netQty, lossRate, yieldRate, stdInputQty,
          workCenterCode, stdWorkHours, isOutsourced, outsourceVendor, outsourceUnitCost, remark, updatedAt
        )
        VALUES (
          ${newId}, ${data.versionCode}, ${parentItemCode}, ${childItemCode}, ${seqNo},
          ${netQty}, ${lossRate}, ${yieldRate}, ${stdInputQty},
          ${workCenterCode}, ${stdWorkHours}, ${isOutsourced}, ${outsourceVendor}, ${outsourceUnitCost}, ${remark}, GETDATE()
        )
      END
    `;

    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("saveStdBomRouting failed:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "표준 BOM 저장에 실패했습니다.",
    };
  }
}

export async function deleteStdBomRouting(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const { db } = await resolveStdCostContext();
  try {
    const rows = await db.$queryRaw<any[]>`
      SELECT b.id, v.status
      FROM dbo.DuksanPortal_StdBomRouting b
      INNER JOIN dbo.DuksanPortal_StdCostVersion v ON v.versionCode = b.versionCode
      WHERE b.id = ${id}
    `;
    if (rows.length === 0) return { success: true };
    if (rows[0].status === "CONFIRMED") {
      return { success: false, error: "확정 마감된 버전은 삭제할 수 없습니다." };
    }

    await db.$executeRaw`DELETE FROM dbo.DuksanPortal_StdBomRouting WHERE id = ${id}`;
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("deleteStdBomRouting failed:", err);
    return { success: false, error: "BOM 항목 삭제 중 오류가 발생했습니다." };
  }
}

/**
 * ERP 자료 조회(STDCOST_0006 입고단가 / STDCOST_0007 자재투입 / STDCOST_0008 생산실적 / STDCOST_0010 제품별실제원가 / _TPDBOM)를
 * 참조하여 표준 BOM 및 공정/작업장 기준을 자동 생성·동기화하고 다단계 원가 적상(DuksanPortal_SP_STDCOST_ROLLUP_BATCH)까지 실행합니다.
 */
export async function syncStdBomFromErpActuals(versionCode: string): Promise<{
  success: boolean;
  syncedBomCount: number;
  syncedItemCount: number;
  syncedWorkCenterCount: number;
  baseCostYM: string;
  error?: string;
}> {
  const { db, user } = await resolveStdCostContext();
  const actor = user.email || user.userId;

  try {
    const verRows = await db.$queryRaw<
      Array<{ versionCode: string; status: string }>
    >`
      SELECT versionCode, status FROM dbo.DuksanPortal_StdCostVersion WHERE versionCode = ${versionCode}
    `;
    if (!verRows[0]) {
      return {
        success: false,
        syncedBomCount: 0,
        syncedItemCount: 0,
        syncedWorkCenterCount: 0,
        baseCostYM: "-",
        error: "버전 정보를 찾을 수 없습니다.",
      };
    }
    if (verRows[0].status === "CONFIRMED") {
      return {
        success: false,
        syncedBomCount: 0,
        syncedItemCount: 0,
        syncedWorkCenterCount: 0,
        baseCostYM: "-",
        error: "확정 마감된 버전은 수정할 수 없습니다.",
      };
    }

    const ymRows = await db.$queryRawUnsafe<Array<{ CostYM: string }>>(`
      SELECT TOP 1 RTRIM(K.CostYM) AS CostYM
      FROM dbo._TESMCProdFGoodCostResult A WITH(NOLOCK)
      JOIN dbo._TESMDCostKey K WITH(NOLOCK) ON A.CompanySeq = K.CompanySeq AND A.CostKeySeq = K.CostKeySeq
      WHERE A.CompanySeq = 1
      ORDER BY K.CostYM DESC;
    `);
    const latestYM = ymRows[0]?.CostYM || "202609";

    // ERP 생산실적(_TPDSFCWorkReport) + 자재투입(_TPDSFCMatInput) + 제품별원가(_TESMCProdFGoodCostResult) + 입고정산(_TPUBuyingAcc) 결합 조회
    const erpBomRows = await db.$queryRawUnsafe<
      Array<{
        parentItemNo: string;
        parentItemName: string;
        parentSpec: string;
        parentUnit: string;
        parentAssetSeq: number;
        childItemNo: string;
        childItemName: string;
        childSpec: string;
        childUnit: string;
        childAssetSeq: number;
        workCenterSeq: number;
        workCenterName: string;
        totalProdQty: number;
        totalOkQty: number;
        totalMatQty: number;
        totalWorkHour: number;
        childBuyingPrice: number;
        childProdUnitCost: number;
        parentProdUnitCost: number;
        parentLaborUnitCost: number;
      }>
    >(`
      ;WITH ActiveWorkBoms AS (
        SELECT TOP 25
          wr.GoodItemSeq,
          mi.MatItemSeq,
          MAX(wr.WorkCenterSeq) AS WorkCenterSeq,
          SUM(ISNULL(wr.ProdQty, 0)) AS totalProdQty,
          SUM(ISNULL(wr.OKQty, wr.ProdQty)) AS totalOkQty,
          SUM(ISNULL(mi.Qty, 0)) AS totalMatQty,
          SUM(CASE WHEN ISNULL(wr.ProcHour, 0) > 0 THEN wr.ProcHour ELSE ISNULL(wr.WorkHour, 0) END) AS totalWorkHour
        FROM dbo._TPDSFCWorkReport wr WITH(NOLOCK)
        JOIN dbo._TPDSFCMatInput mi WITH(NOLOCK)
          ON wr.CompanySeq = mi.CompanySeq AND wr.WorkReportSeq = mi.WorkReportSeq
        JOIN dbo._TDAItem gi WITH(NOLOCK)
          ON wr.CompanySeq = gi.CompanySeq AND wr.GoodItemSeq = gi.ItemSeq
        JOIN dbo._TDAItem ci WITH(NOLOCK)
          ON mi.CompanySeq = ci.CompanySeq AND mi.MatItemSeq = ci.ItemSeq
        WHERE wr.CompanySeq = 1
          AND wr.WorkDate >= '20260801'
          AND wr.ProdQty > 0
          AND mi.Qty > 0
          AND wr.GoodItemSeq <> mi.MatItemSeq
        GROUP BY wr.GoodItemSeq, mi.MatItemSeq
        ORDER BY
          CASE WHEN EXISTS (
            SELECT 1 FROM dbo.DuksanPortal_StdMaterialPrice mp
            WHERE mp.versionCode = '${versionCode.replace(/'/g, "''")}'
              AND mp.itemCode = gi.ItemNo
          ) THEN 0 ELSE 1 END,
          SUM(ISNULL(wr.ProdQty, 0)) DESC
      )
      SELECT
        RTRIM(gi.ItemNo) AS parentItemNo,
        RTRIM(gi.ItemName) AS parentItemName,
        RTRIM(ISNULL(gi.Spec, '')) AS parentSpec,
        RTRIM(ISNULL(gu.UnitName, 'EA')) AS parentUnit,
        ISNULL(gi.AssetSeq, 2) AS parentAssetSeq,
        RTRIM(ci.ItemNo) AS childItemNo,
        RTRIM(ci.ItemName) AS childItemName,
        RTRIM(ISNULL(ci.Spec, '')) AS childSpec,
        RTRIM(ISNULL(cu.UnitName, 'KG')) AS childUnit,
        ISNULL(ci.AssetSeq, 6) AS childAssetSeq,
        ISNULL(ab.WorkCenterSeq, 0) AS workCenterSeq,
        RTRIM(ISNULL(wc.WorkCenterName, N'일반제조작업장')) AS workCenterName,
        CAST(ab.totalProdQty AS FLOAT) AS totalProdQty,
        CAST(ab.totalOkQty AS FLOAT) AS totalOkQty,
        CAST(ab.totalMatQty AS FLOAT) AS totalMatQty,
        CAST(ab.totalWorkHour AS FLOAT) AS totalWorkHour,
        ISNULL(cp.DomPrice, 0) AS childBuyingPrice,
        ISNULL(cc.unitProdCost, 0) AS childProdUnitCost,
        ISNULL(pc.unitProdCost, 0) AS parentProdUnitCost,
        ISNULL(pc.unitLaborCost, 0) AS parentLaborUnitCost
      FROM ActiveWorkBoms ab
      JOIN dbo._TDAItem gi WITH(NOLOCK)
        ON gi.CompanySeq = 1 AND gi.ItemSeq = ab.GoodItemSeq
      JOIN dbo._TDAItem ci WITH(NOLOCK)
        ON ci.CompanySeq = 1 AND ci.ItemSeq = ab.MatItemSeq
      LEFT JOIN dbo._TDAUnit gu WITH(NOLOCK)
        ON gu.CompanySeq = 1 AND gu.UnitSeq = gi.UnitSeq
      LEFT JOIN dbo._TDAUnit cu WITH(NOLOCK)
        ON cu.CompanySeq = 1 AND cu.UnitSeq = ci.UnitSeq
      LEFT JOIN dbo._TPDBaseWorkCenter wc WITH(NOLOCK)
        ON wc.CompanySeq = 1 AND wc.WorkCenterSeq = ab.WorkCenterSeq
      OUTER APPLY (
        SELECT TOP 1 CAST(ISNULL(B.DomPrice, B.Price) AS FLOAT) AS DomPrice
        FROM dbo._TPUBuyingAcc B WITH(NOLOCK)
        WHERE B.CompanySeq = 1 AND B.ItemSeq = ab.MatItemSeq
          AND ISNULL(B.DomPrice, B.Price) > 0 AND ISNULL(B.IsReturn, '0') <> '1'
        ORDER BY B.BuyingAccDate DESC, B.BuyingAccSeq DESC
      ) cp
      OUTER APPLY (
        SELECT TOP 1
          CASE WHEN MAX(ISNULL(R.ProdQty, 0)) > 0
               THEN CAST(SUM(R.ProdCost - R.RevProcCost) / MAX(R.ProdQty) AS FLOAT)
               ELSE 0 END AS unitProdCost
        FROM dbo._TESMCProdFGoodCostResult R WITH(NOLOCK)
        JOIN dbo._TESMDCostKey K WITH(NOLOCK) ON R.CompanySeq = K.CompanySeq AND R.CostKeySeq = K.CostKeySeq
        WHERE R.CompanySeq = 1 AND R.CostUnit = 1 AND K.SMCostMng = 5512001
          AND R.ItemSeq = ab.MatItemSeq AND R.ProdQty > 0
        GROUP BY K.CostYM
        ORDER BY K.CostYM DESC
      ) cc
      OUTER APPLY (
        SELECT TOP 1
          CASE WHEN MAX(ISNULL(R.ProdQty, 0)) > 0
               THEN CAST(SUM(R.ProdCost - R.RevProcCost) / MAX(R.ProdQty) AS FLOAT)
               ELSE 0 END AS unitProdCost,
          CASE WHEN MAX(ISNULL(R.ProdQty, 0)) > 0
               THEN CAST(SUM(CASE WHEN A.CostAccName LIKE N'%급여%' OR A.CostAccName LIKE N'%상여%' OR A.CostAccName LIKE N'%퇴직%' OR A.CostAccName LIKE N'%잡급%' THEN (R.ProdCost - R.RevProcCost) ELSE 0 END) / MAX(R.ProdQty) AS FLOAT)
               ELSE 0 END AS unitLaborCost
        FROM dbo._TESMCProdFGoodCostResult R WITH(NOLOCK)
        JOIN dbo._TESMDCostKey K WITH(NOLOCK) ON R.CompanySeq = K.CompanySeq AND R.CostKeySeq = K.CostKeySeq
        JOIN dbo._TESMBAccount A WITH(NOLOCK) ON R.CompanySeq = A.CompanySeq AND R.CostAccSeq = A.CostAccSeq
        WHERE R.CompanySeq = 1 AND R.CostUnit = 1 AND K.SMCostMng = 5512001
          AND R.ItemSeq = ab.GoodItemSeq AND R.ProdQty > 0
        GROUP BY K.CostYM
        ORDER BY K.CostYM DESC
      ) pc;
    `);

    let syncedItemCount = 0;
    let syncedWorkCenterCount = 0;
    let syncedBomCount = 0;
    const seqCounter = new Map<string, number>();

    for (const r of erpBomRows) {
      if (!r.parentItemNo || !r.childItemNo) continue;

      const parentType = r.parentAssetSeq === 4 ? "HALF" : "FIN";
      const childType =
        r.childAssetSeq === 4
          ? "HALF"
          : r.childAssetSeq === 7
            ? "SUB"
            : "RAW";

      const parentPrice = Math.max(0, Math.round(r.parentProdUnitCost || 0));
      const childPrice = Math.max(
        0,
        Math.round(
          r.childBuyingPrice > 0 ? r.childBuyingPrice : r.childProdUnitCost || 0
        )
      );

      // 1) 모품목 마스터 보장
      const parentMpId = `MP_${versionCode}_${r.parentItemNo}`;
      await db.$executeRaw`
        MERGE dbo.DuksanPortal_StdMaterialPrice AS target
        USING (SELECT ${versionCode} AS versionCode, ${r.parentItemNo} AS itemCode) AS src
        ON (target.versionCode = src.versionCode AND target.itemCode = src.itemCode)
        WHEN MATCHED AND target.stdUnitPriceKrw <= 0 AND ${parentPrice} > 0 THEN
          UPDATE SET
            foreignUnitPrice = ${parentPrice},
            stdUnitPriceKrw = ${parentPrice},
            updatedAt = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (id, versionCode, itemCode, itemName, itemType, spec, unit, currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw, vendorName, remark, updatedAt)
          VALUES (${parentMpId}, ${versionCode}, ${r.parentItemNo}, ${r.parentItemName}, ${parentType}, ${r.parentSpec || null}, ${r.parentUnit || "EA"}, N'KRW', ${parentPrice}, 1, 0, ${parentPrice}, N'ERP 생산실적 연동', N'ERP 생산/원가실적 자동연동 모품목', GETDATE());
      `;

      // 2) 자품목 마스터 보장 (입고정산단가 또는 반제품 제조단가 반영)
      const childMpId = `MP_${versionCode}_${r.childItemNo}`;
      await db.$executeRaw`
        MERGE dbo.DuksanPortal_StdMaterialPrice AS target
        USING (SELECT ${versionCode} AS versionCode, ${r.childItemNo} AS itemCode) AS src
        ON (target.versionCode = src.versionCode AND target.itemCode = src.itemCode)
        WHEN MATCHED AND target.stdUnitPriceKrw <= 0 AND ${childPrice} > 0 THEN
          UPDATE SET
            foreignUnitPrice = ${childPrice},
            stdUnitPriceKrw = ${childPrice},
            updatedAt = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (id, versionCode, itemCode, itemName, itemType, spec, unit, currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw, vendorName, remark, updatedAt)
          VALUES (${childMpId}, ${versionCode}, ${r.childItemNo}, ${r.childItemName}, ${childType}, ${r.childSpec || null}, ${r.childUnit || "KG"}, N'KRW', ${childPrice}, 1, 0, ${childPrice}, N'ERP 구매/원가 연동', N'ERP 자재투입 자동연동 자품목', GETDATE());
      `;
      syncedItemCount += 2;

      // 3) 작업장(WorkCenter) 보장
      const wcCode =
        r.workCenterSeq > 0 ? `WC_${r.workCenterSeq}` : "WC_SYN_01";
      if (r.workCenterSeq > 0) {
        const wcId = `WC_${versionCode}_${wcCode}`;
        await db.$executeRaw`
          IF NOT EXISTS (
            SELECT 1 FROM dbo.DuksanPortal_StdCostCenterRate
            WHERE versionCode = ${versionCode} AND workCenterCode = ${wcCode}
          )
          BEGIN
            INSERT INTO dbo.DuksanPortal_StdCostCenterRate (
              id, versionCode, workCenterCode, workCenterName, timeUnit,
              directLaborRate, varOverheadRate, fixOverheadRate, stdMonthlyHours, remark, updatedAt
            )
            VALUES (
              ${wcId}, ${versionCode}, ${wcCode}, ${r.workCenterName}, 'MH',
              42000, 35000, 65000, 320, N'ERP 생산실적(_TPDSFCWorkReport) 작업장 연동', GETDATE()
            );
          END
        `;
        syncedWorkCenterCount += 1;
      }

      // 4) BOM 정미소요량(netQty), 수율(yieldRate), 표준작업시간(stdWorkHours) 계산
      const prodQty = Math.max(r.totalProdQty, 1);
      const rawRatio = r.totalMatQty / prodQty;
      const netQty = Number(Math.max(0.0001, Math.min(50, rawRatio)).toFixed(4));
      const lossRate = 1.0;
      const rawYield =
        r.totalOkQty > 0 && r.totalOkQty <= prodQty
          ? (r.totalOkQty / prodQty) * 100
          : 98.5;
      const yieldRate = Number(
        Math.max(75, Math.min(100, rawYield)).toFixed(2)
      );
      const stdInputQty = Number(
        ((netQty * (1 + lossRate / 100)) / (yieldRate / 100)).toFixed(6)
      );

      let stdWorkHours =
        r.totalWorkHour > 0
          ? Number((r.totalWorkHour / prodQty).toFixed(4))
          : 0;
      if (stdWorkHours <= 0 && r.parentLaborUnitCost > 0) {
        stdWorkHours = Number((r.parentLaborUnitCost / 42000).toFixed(4));
      }
      if (stdWorkHours <= 0) {
        stdWorkHours = 0.05;
      }

      const nextSeq = (seqCounter.get(r.parentItemNo) ?? 0) + 1;
      seqCounter.set(r.parentItemNo, nextSeq);

      const bomId = `BOM_${versionCode}_${r.parentItemNo}_${r.childItemNo}`;
      const remark = `ERP 생산투입실적(${latestYM}) 연동 (생산:${Math.round(prodQty).toLocaleString()} / 투입:${Math.round(r.totalMatQty).toLocaleString()})`;

      await db.$executeRaw`
        MERGE dbo.DuksanPortal_StdBomRouting AS target
        USING (
          SELECT
            ${versionCode} AS versionCode,
            ${r.parentItemNo} AS parentItemCode,
            ${r.childItemNo} AS childItemCode
        ) AS src
        ON (
          target.versionCode = src.versionCode
          AND target.parentItemCode = src.parentItemCode
          AND target.childItemCode = src.childItemCode
        )
        WHEN MATCHED THEN
          UPDATE SET
            seqNo = ${nextSeq},
            netQty = ${netQty},
            lossRate = ${lossRate},
            yieldRate = ${yieldRate},
            stdInputQty = ${stdInputQty},
            workCenterCode = ${wcCode},
            stdWorkHours = ${stdWorkHours},
            remark = ${remark},
            updatedAt = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (
            id, versionCode, parentItemCode, childItemCode, seqNo,
            netQty, lossRate, yieldRate, stdInputQty,
            workCenterCode, stdWorkHours, isOutsourced, outsourceVendor, outsourceUnitCost, remark, updatedAt
          )
          VALUES (
            ${bomId}, ${versionCode}, ${r.parentItemNo}, ${r.childItemNo}, ${nextSeq},
            ${netQty}, ${lossRate}, ${yieldRate}, ${stdInputQty},
            ${wcCode}, ${stdWorkHours}, 0, NULL, 0, ${remark}, GETDATE()
          );
      `;
      syncedBomCount += 1;
    }

    // 5) 다단계 원가 적상 SP 자동 실행하여 STDCOST_0003에 즉시 반영
    await db.$executeRaw`
      EXEC dbo.DuksanPortal_SP_STDCOST_ROLLUP_BATCH
        @VersionCode = ${versionCode},
        @ExecutedBy = ${actor}
    `;

    revalidatePath("/user-dashboard");
    return {
      success: true,
      syncedBomCount,
      syncedItemCount,
      syncedWorkCenterCount,
      baseCostYM: `${latestYM.slice(0, 4)}-${latestYM.slice(4, 6)}`,
    };
  } catch (err) {
    console.error("syncStdBomFromErpActuals failed:", err);
    return {
      success: false,
      syncedBomCount: 0,
      syncedItemCount: 0,
      syncedWorkCenterCount: 0,
      baseCostYM: "-",
      error:
        err instanceof Error
          ? err.message
          : "ERP 생산투입실적 기반 BOM 자동동기화 중 오류가 발생했습니다.",
    };
  }
}


