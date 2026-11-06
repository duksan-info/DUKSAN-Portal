"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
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
  const user =
    (await getCurrentUser("USER")) ||
    (await getCurrentUser("ADMIN")) ||
    (await getCurrentUser());
  const dbKey = user?.database ?? "default";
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
        FROM dbo.DuksanBI_StdMaterialPrice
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
        FROM dbo.DuksanBI_StdCostCenterRate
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
        FROM dbo.DuksanBI_StdBomRouting b
        LEFT JOIN dbo.DuksanBI_StdMaterialPrice p
          ON p.versionCode = b.versionCode AND p.itemCode = b.parentItemCode
        LEFT JOIN dbo.DuksanBI_StdMaterialPrice c
          ON c.versionCode = b.versionCode AND c.itemCode = b.childItemCode
        LEFT JOIN dbo.DuksanBI_StdCostRollupResult r
          ON r.versionCode = b.versionCode AND r.itemCode = b.childItemCode
        LEFT JOIN dbo.DuksanBI_StdCostCenterRate wc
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
      SELECT versionCode, status FROM dbo.DuksanBI_StdCostVersion WHERE versionCode = ${data.versionCode}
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
        SELECT 1 FROM dbo.DuksanBI_StdBomRouting
        WHERE versionCode = ${data.versionCode}
          AND parentItemCode = ${parentItemCode}
          AND childItemCode = ${childItemCode}
      )
      BEGIN
        UPDATE dbo.DuksanBI_StdBomRouting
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
        INSERT INTO dbo.DuksanBI_StdBomRouting (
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
      FROM dbo.DuksanBI_StdBomRouting b
      INNER JOIN dbo.DuksanBI_StdCostVersion v ON v.versionCode = b.versionCode
      WHERE b.id = ${id}
    `;
    if (rows.length === 0) return { success: true };
    if (rows[0].status === "CONFIRMED") {
      return { success: false, error: "확정 마감된 버전은 삭제할 수 없습니다." };
    }

    await db.$executeRaw`DELETE FROM dbo.DuksanBI_StdBomRouting WHERE id = ${id}`;
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("deleteStdBomRouting failed:", err);
    return { success: false, error: "BOM 항목 삭제 중 오류가 발생했습니다." };
  }
}

