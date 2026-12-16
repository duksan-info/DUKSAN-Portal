"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { requireStdCostMenuAccess } from "@/lib/stdcost-auth";
import { ensureStdCostInfrastructure } from "./stdcost-setup";

export type StdCostVersionDto = {
  versionCode: string;
  versionName: string;
  baseYear: string;
  baseHalf: string;
  status: string;
  usdRate: number;
  eurRate: number;
  jpyRate: number;
  cnyRate: number;
  remark: string | null;
  lastCalculatedAt: string | null;
  confirmedBy: string | null;
  confirmedAt: string | null;
};

export type StdMaterialPriceDto = {
  id: string;
  versionCode: string;
  itemCode: string;
  itemName: string;
  itemType: string; // RAW, SUB, HALF, FIN
  spec: string | null;
  unit: string;
  currency: string;
  foreignUnitPrice: number;
  exchangeRate: number;
  importDutyRate: number;
  stdUnitPriceKrw: number;
  vendorName: string | null;
  remark: string | null;
  updatedAt?: string | null;
};

export type StdCostCenterRateDto = {
  id: string;
  versionCode: string;
  workCenterCode: string;
  workCenterName: string;
  timeUnit: string; // MH, MCH
  directLaborRate: number;
  varOverheadRate: number;
  fixOverheadRate: number;
  stdMonthlyHours: number;
  remark: string | null;
  updatedAt?: string | null;
};

export type StdBatchJobLogDto = {
  id: string;
  procName: string;
  versionCode: string;
  yearMonth: string | null;
  status: string;
  processedCount: number;
  durationMs: number;
  message: string | null;
  executedBy: string | null;
  executedAt: string;
};

async function resolveStdCostContext(
  programCodes: string | readonly string[] = "STDCOST_0001"
) {
  // 유효한 로그인 세션 및 해당 표준원가 화면 메뉴 권한(RBAC) 검증
  const user = await requireStdCostMenuAccess(programCodes);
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

/**
 * STDCOST_0001: 버전 목록, 선택된 버전의 원부재료 표준단가, 공정별 표준임율, SP 배치 로그 조회
 */
export async function getStdCost0001Data(requestedVersionCode?: string): Promise<{
  versions: StdCostVersionDto[];
  activeVersion: StdCostVersionDto | null;
  materials: StdMaterialPriceDto[];
  workCenters: StdCostCenterRateDto[];
  jobLogs: StdBatchJobLogDto[];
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
        materials: [],
        workCenters: [],
        jobLogs: [],
      };
    }

    const verCode = activeVersion.versionCode;

    const [rawMaterials, rawWorkCenters, rawLogs] = await Promise.all([
      db.$queryRaw<any[]>`
        SELECT
          id, versionCode, itemCode, itemName, itemType, spec, unit,
          currency, foreignUnitPrice, exchangeRate, importDutyRate,
          stdUnitPriceKrw, vendorName, remark, updatedAt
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
          directLaborRate, varOverheadRate, fixOverheadRate, stdMonthlyHours, remark, updatedAt
        FROM dbo.DuksanPortal_StdCostCenterRate
        WHERE versionCode = ${verCode}
        ORDER BY workCenterCode ASC
      `,
      db.$queryRaw<any[]>`
        SELECT TOP 15
          id, procName, versionCode, yearMonth, status,
          processedCount, durationMs, message, executedBy, executedAt
        FROM dbo.DuksanPortal_StdBatchJobLog
        WHERE versionCode = ${verCode}
        ORDER BY executedAt DESC
      `,
    ]);

    return {
      versions,
      activeVersion,
      materials: rawMaterials.map((m) => ({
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
        updatedAt: formatDateTime(m.updatedAt),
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
        updatedAt: formatDateTime(w.updatedAt),
      })),
      jobLogs: rawLogs.map((l) => ({
        id: String(l.id),
        procName: String(l.procName),
        versionCode: String(l.versionCode),
        yearMonth: l.yearMonth ? String(l.yearMonth) : null,
        status: String(l.status),
        processedCount: Number(l.processedCount),
        durationMs: Number(l.durationMs),
        message: l.message ? String(l.message) : null,
        executedBy: l.executedBy ? String(l.executedBy) : null,
        executedAt: formatDateTime(l.executedAt) || "",
      })),
    };
  } catch (err) {
    console.error("getStdCost0001Data failed:", err);
    return {
      versions: [],
      activeVersion: null,
      materials: [],
      workCenters: [],
      jobLogs: [],
    };
  }
}

/**
 * 신규 표준원가 버전 생성 및 기존 버전 기준정보 복제 SP(DuksanPortal_SP_STDCOST_SYNC_MASTER) 실행
 */
export async function createOrCopyStdCostVersion(data: {
  versionCode: string;
  versionName: string;
  baseYear: string;
  baseHalf: string;
  usdRate: number;
  eurRate: number;
  jpyRate: number;
  cnyRate: number;
  remark?: string;
  sourceVersionCode?: string;
}): Promise<{ success: boolean; error?: string }> {
  const { db, actor } = await resolveStdCostContext();

  try {
    const versionCode = data.versionCode.trim().toUpperCase();
    const versionName = data.versionName.trim();
    if (!versionCode || !versionName) {
      return { success: false, error: "버전 코드와 버전명을 입력해 주세요." };
    }

    const existing = await db.$queryRaw<any[]>`
      SELECT versionCode FROM dbo.DuksanPortal_StdCostVersion WHERE versionCode = ${versionCode}
    `;
    if (existing.length > 0) {
      return { success: false, error: `이미 존재하는 버전 코드입니다: ${versionCode}` };
    }

    const baseYear = data.baseYear.trim() || "2026";
    const baseHalf = data.baseHalf.trim() || "H1";
    const usdRate = Number(data.usdRate) || 1380;
    const eurRate = Number(data.eurRate) || 1490;
    const jpyRate = Number(data.jpyRate) || 9.2;
    const cnyRate = Number(data.cnyRate) || 192;
    const remark = data.remark?.trim() || null;

    await db.$executeRaw`
      INSERT INTO dbo.DuksanPortal_StdCostVersion (
        versionCode, versionName, baseYear, baseHalf, status,
        usdRate, eurRate, jpyRate, cnyRate, remark, createdAt, updatedAt
      )
      VALUES (
        ${versionCode}, ${versionName}, ${baseYear}, ${baseHalf}, 'DRAFT',
        ${usdRate}, ${eurRate}, ${jpyRate}, ${cnyRate}, ${remark}, GETDATE(), GETDATE()
      )
    `;

    // 원본 버전이 지정되어 있거나 기본 버전(2026-H1-STD)이 있으면 SP 복제 실행
    const srcVer = data.sourceVersionCode?.trim() || "";
    if (srcVer) {
      await db.$executeRaw`EXEC dbo.DuksanPortal_SP_STDCOST_SYNC_MASTER @TargetVersionCode = ${versionCode}, @SourceVersionCode = ${srcVer}, @ExecutedBy = ${actor}`;
    }

    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("createOrCopyStdCostVersion failed:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "버전 생성 중 오류가 발생했습니다.",
    };
  }
}

/**
 * 버전 환율/기본정보 저장 및 SP(DuksanPortal_SP_STDCOST_SYNC_MASTER) 호출로 외화 품목 원화표준단가 일괄 재산출
 */
export async function updateStdCostVersionAndSyncRates(data: {
  versionCode: string;
  versionName: string;
  usdRate: number;
  eurRate: number;
  jpyRate: number;
  cnyRate: number;
  remark?: string;
}): Promise<{ success: boolean; error?: string }> {
  const { db, actor } = await resolveStdCostContext();

  try {
    const rows = await db.$queryRaw<any[]>`
      SELECT versionCode, versionName, status, remark
      FROM dbo.DuksanPortal_StdCostVersion
      WHERE versionCode = ${data.versionCode}
    `;
    const existing = rows[0];
    if (!existing) {
      return { success: false, error: "대상 버전을 찾을 수 없습니다." };
    }
    if (existing.status === "CONFIRMED") {
      return { success: false, error: "확정 마감된 버전은 수정할 수 없습니다. 먼저 잠금을 해제해 주세요." };
    }

    const versionName = data.versionName.trim() || String(existing.versionName);
    const usdRate = Number(data.usdRate) || 1380;
    const eurRate = Number(data.eurRate) || 1490;
    const jpyRate = Number(data.jpyRate) || 9.2;
    const cnyRate = Number(data.cnyRate) || 192;
    const remark = data.remark !== undefined ? data.remark : existing.remark;

    await db.$executeRaw`
      UPDATE dbo.DuksanPortal_StdCostVersion
      SET
        versionName = ${versionName},
        usdRate = ${usdRate},
        eurRate = ${eurRate},
        jpyRate = ${jpyRate},
        cnyRate = ${cnyRate},
        remark = ${remark},
        updatedAt = GETDATE()
      WHERE versionCode = ${data.versionCode}
    `;

    // SP 호출: 변경된 환율을 원부재료 단가에 일괄 반영
    await db.$executeRaw`EXEC dbo.DuksanPortal_SP_STDCOST_SYNC_MASTER @TargetVersionCode = ${data.versionCode}, @SourceVersionCode = ${""}, @ExecutedBy = ${actor}`;

    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("updateStdCostVersionAndSyncRates failed:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "환율 적용 중 오류가 발생했습니다.",
    };
  }
}

/**
 * 버전 확정(CONFIRMED) 또는 확정 해제(CALCULATED)
 */
export async function toggleStdCostVersionConfirm(
  versionCode: string,
  confirm: boolean
): Promise<{ success: boolean; error?: string }> {
  const { db, actor } = await resolveStdCostContext();

  try {
    const nextStatus = confirm ? "CONFIRMED" : "CALCULATED";
    if (confirm) {
      await db.$executeRaw`
        UPDATE dbo.DuksanPortal_StdCostVersion
        SET status = ${nextStatus}, confirmedBy = ${actor}, confirmedAt = GETDATE(), updatedAt = GETDATE()
        WHERE versionCode = ${versionCode}
      `;
    } else {
      await db.$executeRaw`
        UPDATE dbo.DuksanPortal_StdCostVersion
        SET status = ${nextStatus}, confirmedBy = NULL, confirmedAt = NULL, updatedAt = GETDATE()
        WHERE versionCode = ${versionCode}
      `;
    }

    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("toggleStdCostVersionConfirm failed:", err);
    return { success: false, error: "버전 상태 변경에 실패했습니다." };
  }
}

/**
 * 품목 및 원부재료 표준단가 저장 (신규/수정)
 */
export async function saveStdMaterialPrice(data: {
  id?: string;
  versionCode: string;
  itemCode: string;
  itemName: string;
  itemType: string;
  spec?: string;
  unit: string;
  currency: string;
  foreignUnitPrice: number;
  importDutyRate: number;
  vendorName?: string;
  remark?: string;
}): Promise<{ success: boolean; error?: string }> {
  const { db } = await resolveStdCostContext();

  try {
    const verRows = await db.$queryRaw<any[]>`
      SELECT versionCode, status, usdRate, eurRate, jpyRate, cnyRate
      FROM dbo.DuksanPortal_StdCostVersion
      WHERE versionCode = ${data.versionCode}
    `;
    const version = verRows[0];
    if (!version) {
      return { success: false, error: "버전 정보를 찾을 수 없습니다." };
    }
    if (version.status === "CONFIRMED") {
      return { success: false, error: "확정 마감된 버전은 수정할 수 없습니다." };
    }

    const itemCode = data.itemCode.trim().toUpperCase();
    const itemName = data.itemName.trim();
    if (!itemCode || !itemName) {
      return { success: false, error: "품목코드와 품목명을 모두 입력해 주세요." };
    }

    const currency = (data.currency || "KRW").toUpperCase();
    let exchangeRate = 1;
    if (currency === "USD") exchangeRate = Number(version.usdRate);
    else if (currency === "EUR") exchangeRate = Number(version.eurRate);
    else if (currency === "JPY") exchangeRate = Number(version.jpyRate);
    else if (currency === "CNY") exchangeRate = Number(version.cnyRate);

    const foreignPrice = Number(data.foreignUnitPrice) || 0;
    const dutyRate = Number(data.importDutyRate) || 0;
    const stdUnitPriceKrw =
      Math.round(foreignPrice * exchangeRate * (1 + dutyRate / 100) * 100) / 100;
    const itemType = data.itemType || "RAW";
    const spec = data.spec?.trim() || null;
    const unit = data.unit?.trim() || "KG";
    const vendorName = data.vendorName?.trim() || null;
    const remark = data.remark?.trim() || null;
    const newId = `MP_${data.versionCode}_${itemCode}`;

    await db.$executeRaw`
      IF EXISTS (
        SELECT 1 FROM dbo.DuksanPortal_StdMaterialPrice
        WHERE versionCode = ${data.versionCode} AND itemCode = ${itemCode}
      )
      BEGIN
        UPDATE dbo.DuksanPortal_StdMaterialPrice
        SET
          itemName = ${itemName},
          itemType = ${itemType},
          spec = ${spec},
          unit = ${unit},
          currency = ${currency},
          foreignUnitPrice = ${foreignPrice},
          exchangeRate = ${exchangeRate},
          importDutyRate = ${dutyRate},
          stdUnitPriceKrw = ${stdUnitPriceKrw},
          vendorName = ${vendorName},
          remark = ${remark},
          updatedAt = GETDATE()
        WHERE versionCode = ${data.versionCode} AND itemCode = ${itemCode}
      END
      ELSE
      BEGIN
        INSERT INTO dbo.DuksanPortal_StdMaterialPrice (
          id, versionCode, itemCode, itemName, itemType, spec, unit,
          currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw,
          vendorName, remark, updatedAt
        )
        VALUES (
          ${newId}, ${data.versionCode}, ${itemCode}, ${itemName}, ${itemType}, ${spec}, ${unit},
          ${currency}, ${foreignPrice}, ${exchangeRate}, ${dutyRate}, ${stdUnitPriceKrw},
          ${vendorName}, ${remark}, GETDATE()
        )
      END
    `;

    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("saveStdMaterialPrice failed:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "품목 표준단가 저장에 실패했습니다.",
    };
  }
}

export async function deleteStdMaterialPrice(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const { db } = await resolveStdCostContext();
  try {
    const rows = await db.$queryRaw<any[]>`
      SELECT m.id, v.status
      FROM dbo.DuksanPortal_StdMaterialPrice m
      INNER JOIN dbo.DuksanPortal_StdCostVersion v ON v.versionCode = m.versionCode
      WHERE m.id = ${id}
    `;
    if (rows.length === 0) return { success: true };
    if (rows[0].status === "CONFIRMED") {
      return { success: false, error: "확정 마감된 버전은 삭제할 수 없습니다." };
    }

    await db.$executeRaw`DELETE FROM dbo.DuksanPortal_StdMaterialPrice WHERE id = ${id}`;
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("deleteStdMaterialPrice failed:", err);
    return { success: false, error: "품목 삭제 중 오류가 발생했습니다." };
  }
}

/**
 * 공정(작업장)별 표준 임율 및 제조경비 배부율 저장 (신규/수정)
 */
export async function saveStdCostCenterRate(data: {
  id?: string;
  versionCode: string;
  workCenterCode: string;
  workCenterName: string;
  timeUnit: string;
  directLaborRate: number;
  varOverheadRate: number;
  fixOverheadRate: number;
  stdMonthlyHours: number;
  remark?: string;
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

    const workCenterCode = data.workCenterCode.trim().toUpperCase();
    const workCenterName = data.workCenterName.trim();
    if (!workCenterCode || !workCenterName) {
      return { success: false, error: "공정코드와 공정명을 모두 입력해 주세요." };
    }

    const timeUnit = data.timeUnit || "MH";
    const directLaborRate = Number(data.directLaborRate) || 0;
    const varOverheadRate = Number(data.varOverheadRate) || 0;
    const fixOverheadRate = Number(data.fixOverheadRate) || 0;
    const stdMonthlyHours = Number(data.stdMonthlyHours) || 1600;
    const remark = data.remark?.trim() || null;
    const newId = `WC_${data.versionCode}_${workCenterCode}`;

    await db.$executeRaw`
      IF EXISTS (
        SELECT 1 FROM dbo.DuksanPortal_StdCostCenterRate
        WHERE versionCode = ${data.versionCode} AND workCenterCode = ${workCenterCode}
      )
      BEGIN
        UPDATE dbo.DuksanPortal_StdCostCenterRate
        SET
          workCenterName = ${workCenterName},
          timeUnit = ${timeUnit},
          directLaborRate = ${directLaborRate},
          varOverheadRate = ${varOverheadRate},
          fixOverheadRate = ${fixOverheadRate},
          stdMonthlyHours = ${stdMonthlyHours},
          remark = ${remark},
          updatedAt = GETDATE()
        WHERE versionCode = ${data.versionCode} AND workCenterCode = ${workCenterCode}
      END
      ELSE
      BEGIN
        INSERT INTO dbo.DuksanPortal_StdCostCenterRate (
          id, versionCode, workCenterCode, workCenterName, timeUnit,
          directLaborRate, varOverheadRate, fixOverheadRate, stdMonthlyHours, remark, updatedAt
        )
        VALUES (
          ${newId}, ${data.versionCode}, ${workCenterCode}, ${workCenterName}, ${timeUnit},
          ${directLaborRate}, ${varOverheadRate}, ${fixOverheadRate}, ${stdMonthlyHours}, ${remark}, GETDATE()
        )
      END
    `;

    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("saveStdCostCenterRate failed:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "공정 임율 저장에 실패했습니다.",
    };
  }
}

export async function deleteStdCostCenterRate(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const { db } = await resolveStdCostContext();
  try {
    const rows = await db.$queryRaw<any[]>`
      SELECT w.id, v.status
      FROM dbo.DuksanPortal_StdCostCenterRate w
      INNER JOIN dbo.DuksanPortal_StdCostVersion v ON v.versionCode = w.versionCode
      WHERE w.id = ${id}
    `;
    if (rows.length === 0) return { success: true };
    if (rows[0].status === "CONFIRMED") {
      return { success: false, error: "확정 마감된 버전은 삭제할 수 없습니다." };
    }

    await db.$executeRaw`DELETE FROM dbo.DuksanPortal_StdCostCenterRate WHERE id = ${id}`;
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("deleteStdCostCenterRate failed:", err);
    return { success: false, error: "공정 임율 삭제 중 오류가 발생했습니다." };
  }
}

export type ErpTdaItemDto = {
  itemSeq: number;
  itemNo: string;
  itemName: string;
  spec: string | null;
  itemUnit: string;
  assetSeq: number;
  assetName: string;
  mappedItemType: "RAW" | "SUB" | "HALF" | "FIN";
  itemClassLName: string | null;
  itemClassMName: string | null;
  itemMaker: string | null;
  casNo: string | null;
  alreadyRegistered: boolean;
  erpSuggestedPriceKrw?: number;
  erpPriceSource?: string | null;
};

function mapErpAssetToStdItemType(
  assetSeq: number,
  assetName: string | null
): "RAW" | "SUB" | "HALF" | "FIN" {
  const name = (assetName || "").trim();
  if (assetSeq === 6 || name.includes("원자재")) return "RAW";
  if (assetSeq === 7 || assetSeq === 10 || name.includes("부자재") || name.includes("용기")) {
    return "SUB";
  }
  if (assetSeq === 4 || name.includes("반제품")) return "HALF";
  if (assetSeq === 2 || assetSeq === 1 || name.includes("제품") || name.includes("상품")) {
    return "FIN";
  }
  return "RAW";
}

/**
 * ERP 품목 뷰(dbo.duksan_TDAItem)에서 사용 중인 품목 검색 + ERP 최근 입고정산단가(_TPUBuyingAcc) 및 실제 제조원가(_TESMCProdFGoodCostResult) 자동 매칭
 */
export async function searchErpTdaItems(params: {
  versionCode: string;
  keyword?: string;
  assetFilter?: string; // ALL, RAW, SUB, HALF, FIN, PRODUCT_ONLY(제품만), GOODS_ONLY(상품만)
  limit?: number;
}): Promise<{
  success: boolean;
  items: ErpTdaItemDto[];
  totalMatched?: number;
  error?: string;
}> {
  const { db } = await resolveStdCostContext();
  const topN = Math.min(Math.max(params.limit || 60, 10), 200);
  const kw = (params.keyword || "").trim();
  const likeKw = `%${kw}%`;
  const assetFilter = params.assetFilter || "ALL";

  try {
    // 현재 버전에 이미 등록된 품목코드 조회
    const existingRows = await db.$queryRaw<Array<{ itemCode: string }>>`
      SELECT itemCode
      FROM dbo.DuksanPortal_StdMaterialPrice
      WHERE versionCode = ${params.versionCode}
    `;
    const existingSet = new Set(
      existingRows.map((r) => String(r.itemCode).trim().toUpperCase())
    );

    const rows = await db.$queryRaw<any[]>`
      SELECT TOP (${topN})
        I.ItemSeq,
        I.ItemNo,
        I.ItemName,
        I.Spec,
        I.ItemUnit,
        I.AssetSeq,
        I.AssetName,
        I.ItemClassLName,
        I.ItemClassMName,
        I.ItemMaker,
        I.CasNo,
        P.DomPrice AS latestBuyingPrice,
        P.BuyingAccDate AS latestBuyingDate,
        C.unitProdCost AS latestUnitProdCost,
        C.CostYM AS latestCostYM
      FROM dbo.duksan_TDAItem I
      OUTER APPLY (
        SELECT TOP 1
          CAST(ISNULL(B.DomPrice, B.Price) AS FLOAT) AS DomPrice,
          B.BuyingAccDate
        FROM dbo._TPUBuyingAcc B WITH(NOLOCK)
        WHERE B.CompanySeq = 1
          AND B.ItemSeq = I.ItemSeq
          AND ISNULL(B.DomPrice, B.Price) > 0
          AND ISNULL(B.IsReturn, '0') <> '1'
        ORDER BY B.BuyingAccDate DESC, B.BuyingAccSeq DESC
      ) P
      OUTER APPLY (
        SELECT TOP 1
          RTRIM(K.CostYM) AS CostYM,
          CASE WHEN MAX(ISNULL(R.ProdQty, 0)) > 0
               THEN CAST(SUM(R.ProdCost - R.RevProcCost) / MAX(R.ProdQty) AS FLOAT)
               ELSE 0
          END AS unitProdCost
        FROM dbo._TESMCProdFGoodCostResult R WITH(NOLOCK)
        JOIN dbo._TESMDCostKey K WITH(NOLOCK)
          ON R.CompanySeq = K.CompanySeq AND R.CostKeySeq = K.CostKeySeq
        WHERE R.CompanySeq = 1
          AND R.CostUnit = 1
          AND K.SMCostMng = 5512001
          AND R.ItemSeq = I.ItemSeq
          AND R.ProdQty > 0
        GROUP BY K.CostYM
        ORDER BY K.CostYM DESC
      ) C
      WHERE I.SMStatus = 2001001
        AND I.ItemNo IS NOT NULL
        AND LTRIM(RTRIM(I.ItemNo)) <> ''
        AND (
          ${assetFilter} = 'ALL'
          OR (${assetFilter} = 'RAW' AND I.AssetSeq = 6)
          OR (${assetFilter} = 'SUB' AND I.AssetSeq IN (7, 10, 15, 17))
          OR (${assetFilter} = 'HALF' AND I.AssetSeq = 4)
          OR (${assetFilter} = 'FIN' AND I.AssetSeq = 2)
          OR (${assetFilter} = 'GOODS' AND I.AssetSeq = 1)
          OR (${assetFilter} = 'FIN_ALL' AND I.AssetSeq IN (1, 2))
        )
        AND (
          ${kw} = ''
          OR I.ItemNo LIKE ${likeKw}
          OR I.ItemName LIKE ${likeKw}
          OR ISNULL(I.Spec, '') LIKE ${likeKw}
          OR ISNULL(I.CasNo, '') LIKE ${likeKw}
          OR ISNULL(I.ItemMaker, '') LIKE ${likeKw}
          OR ISNULL(I.ItemClassLName, '') LIKE ${likeKw}
        )
      ORDER BY
        CASE WHEN I.ItemNo = ${kw} THEN 0 WHEN I.ItemNo LIKE ${kw + "%"} THEN 1 ELSE 2 END,
        CASE WHEN ISNULL(P.DomPrice, 0) > 0 OR ISNULL(C.unitProdCost, 0) > 0 THEN 0 ELSE 1 END,
        I.AssetSeq ASC,
        I.ItemNo ASC
    `;

    const items: ErpTdaItemDto[] = rows.map((r) => {
      const itemNo = String(r.ItemNo || "").trim();
      const assetSeq = Number(r.AssetSeq || 0);
      const assetName = String(r.AssetName || "").trim();
      const rawUnit = String(r.ItemUnit || "KG").trim().toUpperCase();
      const mappedType = mapErpAssetToStdItemType(assetSeq, assetName);

      const buyingPrice = Number(r.latestBuyingPrice || 0);
      const buyingDate = String(r.latestBuyingDate || "").trim();
      const prodCost = Number(r.latestUnitProdCost || 0);
      const costYM = String(r.latestCostYM || "").trim();

      let erpSuggestedPriceKrw = 0;
      let erpPriceSource: string | null = null;

      if (mappedType === "HALF" || mappedType === "FIN") {
        if (prodCost > 0) {
          erpSuggestedPriceKrw = Math.round(prodCost);
          erpPriceSource = `제조원가(${costYM.slice(0, 4)}-${costYM.slice(4, 6)})`;
        } else if (buyingPrice > 0) {
          erpSuggestedPriceKrw = Math.round(buyingPrice);
          erpPriceSource = `입고정산(${buyingDate.slice(0, 4)}-${buyingDate.slice(4, 6)})`;
        }
      } else {
        if (buyingPrice > 0) {
          erpSuggestedPriceKrw = Math.round(buyingPrice);
          erpPriceSource = `입고정산(${buyingDate.slice(0, 4)}-${buyingDate.slice(4, 6)})`;
        } else if (prodCost > 0) {
          erpSuggestedPriceKrw = Math.round(prodCost);
          erpPriceSource = `제조원가(${costYM.slice(0, 4)}-${costYM.slice(4, 6)})`;
        }
      }

      return {
        itemSeq: Number(r.ItemSeq || 0),
        itemNo,
        itemName: String(r.ItemName || "").trim(),
        spec: r.Spec ? String(r.Spec).trim() : null,
        itemUnit: rawUnit || "KG",
        assetSeq,
        assetName,
        mappedItemType: mappedType,
        itemClassLName: r.ItemClassLName ? String(r.ItemClassLName).trim() : null,
        itemClassMName: r.ItemClassMName ? String(r.ItemClassMName).trim() : null,
        itemMaker: r.ItemMaker ? String(r.ItemMaker).trim() : null,
        casNo: r.CasNo ? String(r.CasNo).trim() : null,
        alreadyRegistered: existingSet.has(itemNo.toUpperCase()),
        erpSuggestedPriceKrw,
        erpPriceSource,
      };
    });

    return {
      success: true,
      items,
    };
  } catch (err) {
    console.error("searchErpTdaItems failed:", err);
    return {
      success: false,
      items: [],
      error:
        err instanceof Error
          ? err.message
          : "ERP 품목 뷰(duksan_TDAItem) 조회 중 오류가 발생했습니다.",
    };
  }
}

/**
 * ERP 품목 뷰(dbo.duksan_TDAItem)에서 선택한 품목들을 현재 표준원가 버전에 일괄 등록
 */
export async function importErpTdaItemsToVersion(params: {
  versionCode: string;
  items: Array<{
    itemNo: string;
    itemName: string;
    mappedItemType: "RAW" | "SUB" | "HALF" | "FIN";
    spec: string | null;
    itemUnit: string;
    itemMaker: string | null;
    casNo: string | null;
    itemClassLName: string | null;
    stdUnitPriceKrw?: number;
  }>;
}): Promise<{ success: boolean; importedCount: number; error?: string }> {
  const { db } = await resolveStdCostContext(["STDCOST_0001", "STDCOST_0005"]);

  try {
    const verRows = await db.$queryRaw<any[]>`
      SELECT versionCode, status FROM dbo.DuksanPortal_StdCostVersion WHERE versionCode = ${params.versionCode}
    `;
    const version = verRows[0];
    if (!version) {
      return { success: false, importedCount: 0, error: "버전 정보를 찾을 수 없습니다." };
    }
    if (version.status === "CONFIRMED") {
      return {
        success: false,
        importedCount: 0,
        error: "확정 마감된 버전에는 품목을 추가할 수 없습니다.",
      };
    }

    let importedCount = 0;

    for (const item of params.items) {
      const itemCode = item.itemNo.trim().toUpperCase();
      const itemName = item.itemName.trim();
      if (!itemCode || !itemName) continue;

      const itemType = item.mappedItemType || "RAW";
      const spec = item.spec?.trim() || null;
      const unit = (item.itemUnit || "KG").trim().toUpperCase();
      const vendorName = item.itemMaker?.trim() || null;
      const priceKrw = Number(item.stdUnitPriceKrw) || 0;

      const remarkParts: string[] = ["ERP(duksan_TDAItem) 연동"];
      if (item.itemClassLName) remarkParts.push(`분류:${item.itemClassLName}`);
      if (item.casNo) remarkParts.push(`CAS:${item.casNo}`);
      const remark = remarkParts.join(" | ");

      const mpId = `MP_${params.versionCode}_${itemCode}`;
      const rollId = `ROLL_${params.versionCode}_${itemCode}`;

      await db.$executeRaw`
        IF NOT EXISTS (
          SELECT 1 FROM dbo.DuksanPortal_StdMaterialPrice
          WHERE versionCode = ${params.versionCode} AND itemCode = ${itemCode}
        )
        BEGIN
          INSERT INTO dbo.DuksanPortal_StdMaterialPrice (
            id, versionCode, itemCode, itemName, itemType, spec, unit,
            currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw,
            vendorName, remark, updatedAt
          )
          VALUES (
            ${mpId}, ${params.versionCode}, ${itemCode}, ${itemName}, ${itemType}, ${spec}, ${unit},
            'KRW', ${priceKrw}, 1, 0, ${priceKrw},
            ${vendorName}, ${remark}, GETDATE()
          );
        END
      `;

      // Rollup 테이블에도 기초 행을 생성하여 STDCOST_0002 / STDCOST_0003에서 즉시 조회 가능하도록 보장
      await db.$executeRaw`
        IF NOT EXISTS (
          SELECT 1 FROM dbo.DuksanPortal_StdCostRollupResult
          WHERE versionCode = ${params.versionCode} AND itemCode = ${itemCode}
        )
        BEGIN
          INSERT INTO dbo.DuksanPortal_StdCostRollupResult (
            id, versionCode, itemCode, itemName, itemType, spec, unit, lowLevelCode, yieldRate,
            slMaterialCost, slLaborCost, slVarOverheadCost, slFixOverheadCost, slOutsourceCost,
            mlMaterialCost, mlLaborCost, mlVarOverheadCost, mlFixOverheadCost, mlOutsourceCost,
            totalStdUnitCost, calculatedAt
          )
          VALUES (
            ${rollId}, ${params.versionCode}, ${itemCode}, ${itemName}, ${itemType}, ${spec}, ${unit}, 0, 100,
            ${priceKrw}, 0, 0, 0, 0,
            ${priceKrw}, 0, 0, 0, 0,
            ${priceKrw}, GETDATE()
          );
        END
      `;

      importedCount++;
    }

    revalidatePath("/user-dashboard");
    return { success: true, importedCount };
  } catch (err) {
    console.error("importErpTdaItemsToVersion failed:", err);
    return {
      success: false,
      importedCount: 0,
      error:
        err instanceof Error
          ? err.message
          : "ERP 품목 일괄 등록 중 오류가 발생했습니다.",
    };
  }
}

/**
 * ERP 조회 데이터(구매입고정산 _TPUBuyingAcc + 생산실적 _TPDSFCWorkReport + 계정별원가 _TESMCProdFGoodCostResult)를
 * 기반으로 현재 표준원가 버전의 품목 단가 및 공정별 표준 임율을 일괄 동기화/산출합니다.
 */
export async function syncVersionMasterFromErpActuals(
  versionCode: string
): Promise<{
  success: boolean;
  updatedPriceCount: number;
  syncedWorkCenterCount: number;
  baseCostYM: string;
  error?: string;
}> {
  const { db } = await resolveStdCostContext();

  try {
    const verRows = await db.$queryRaw<Array<{ versionCode: string; status: string }>>`
      SELECT versionCode, status FROM dbo.DuksanPortal_StdCostVersion WHERE versionCode = ${versionCode}
    `;
    if (!verRows[0]) {
      return {
        success: false,
        updatedPriceCount: 0,
        syncedWorkCenterCount: 0,
        baseCostYM: "-",
        error: "버전 정보를 찾을 수 없습니다.",
      };
    }
    if (verRows[0].status === "CONFIRMED") {
      return {
        success: false,
        updatedPriceCount: 0,
        syncedWorkCenterCount: 0,
        baseCostYM: "-",
        error: "확정 마감된 버전은 수정할 수 없습니다.",
      };
    }

    // 1. 최신 ERP 원가 마감년월 조회 (_TESMDCostKey)
    const ymRows = await db.$queryRawUnsafe<Array<{ CostYM: string }>>(`
      SELECT TOP 1 RTRIM(K.CostYM) AS CostYM
      FROM dbo._TESMCProdFGoodCostResult A WITH(NOLOCK)
      JOIN dbo._TESMDCostKey K WITH(NOLOCK) ON A.CompanySeq = K.CompanySeq AND A.CostKeySeq = K.CostKeySeq
      WHERE A.CompanySeq = 1
      ORDER BY K.CostYM DESC;
    `);
    const latestYM = ymRows[0]?.CostYM || "202609";

    // 2. 현재 버전에 등록된 품목들의 단가를 ERP 원재료소모원가(_TESMGMatInput) / 수입원가(_TUIImpDelvItem) / 구매정산단가(_TPUBuyingAcc) / 실제제조단가(_TESMCProdFGoodCostResult)로 갱신
    const updatedPriceCount = await db.$executeRaw`
      ;WITH ErpPrices AS (
        SELECT
          mp.id,
          mp.itemType,
          P.DomPrice AS buyingPrice,
          P.BuyingAccDate,
          M.matConsumeUnitCost,
          IMP.impLandedUnitCost,
          IMP.DelvDate AS impDelvDate,
          C.unitProdCost
        FROM dbo.DuksanPortal_StdMaterialPrice mp
        JOIN dbo._TDAItem I WITH(NOLOCK)
          ON I.CompanySeq = 1 AND I.ItemNo = mp.itemCode
        OUTER APPLY (
          SELECT TOP 1
            CAST(ISNULL(B.DomPrice, B.Price) AS FLOAT) AS DomPrice,
            B.BuyingAccDate
          FROM dbo._TPUBuyingAcc B WITH(NOLOCK)
          WHERE B.CompanySeq = 1
            AND B.ItemSeq = I.ItemSeq
            AND ISNULL(B.DomPrice, B.Price) > 0
            AND ISNULL(B.IsReturn, '0') <> '1'
          ORDER BY B.BuyingAccDate DESC, B.BuyingAccSeq DESC
        ) P
        OUTER APPLY (
          SELECT
            CASE WHEN SUM(ISNULL(MI.Qty, 0)) > 0
                 THEN CAST(SUM(ISNULL(MI.Amt, 0)) / SUM(ISNULL(MI.Qty, 0)) AS FLOAT)
                 ELSE 0
            END AS matConsumeUnitCost
          FROM dbo._TESMGMatInput MI WITH(NOLOCK)
          JOIN dbo._TESMDCostKey MK WITH(NOLOCK)
            ON MI.CompanySeq = MK.CompanySeq AND MI.CostKeySeq = MK.CostKeySeq
          WHERE MI.CompanySeq = 1
            AND MK.SMCostMng = 5512001
            AND MK.CostYM = ${latestYM}
            AND MI.ItemSeq = I.ItemSeq
            AND ISNULL(MI.Amt, 0) > 0
        ) M
        OUTER APPLY (
          SELECT TOP 1
            CASE WHEN ISNULL(DI.Qty, 0) > 0
                 THEN CAST(ISNULL(NULLIF(DI.OKDomAmt, 0), DI.DomAmt) / DI.Qty AS FLOAT)
                 ELSE 0
            END AS impLandedUnitCost,
            D.DelvDate
          FROM dbo._TUIImpDelvItem DI WITH(NOLOCK)
          JOIN dbo._TUIImpDelv D WITH(NOLOCK)
            ON DI.CompanySeq = D.CompanySeq AND DI.DelvSeq = D.DelvSeq
          WHERE DI.CompanySeq = 1
            AND DI.ItemSeq = I.ItemSeq
            AND ISNULL(DI.Qty, 0) > 0
            AND ISNULL(NULLIF(DI.OKDomAmt, 0), DI.DomAmt) > 0
          ORDER BY D.DelvDate DESC, DI.DelvSeq DESC
        ) IMP
        OUTER APPLY (
          SELECT
            CASE WHEN MAX(ISNULL(R.ProdQty, 0)) > 0
                 THEN CAST(SUM(R.ProdCost - R.RevProcCost) / MAX(R.ProdQty) AS FLOAT)
                 ELSE 0
            END AS unitProdCost
          FROM dbo._TESMCProdFGoodCostResult R WITH(NOLOCK)
          JOIN dbo._TESMDCostKey K WITH(NOLOCK)
            ON R.CompanySeq = K.CompanySeq AND R.CostKeySeq = K.CostKeySeq
          WHERE R.CompanySeq = 1
            AND R.CostUnit = 1
            AND K.SMCostMng = 5512001
            AND K.CostYM = ${latestYM}
            AND R.ItemSeq = I.ItemSeq
        ) C
        WHERE mp.versionCode = ${versionCode}
          AND (
            ISNULL(M.matConsumeUnitCost, 0) > 0
            OR ISNULL(IMP.impLandedUnitCost, 0) > 0
            OR ISNULL(P.DomPrice, 0) > 0
            OR ISNULL(C.unitProdCost, 0) > 0
          )
      )
      UPDATE target
      SET
        target.currency = 'KRW',
        target.exchangeRate = 1,
        target.foreignUnitPrice = ROUND(
          CASE
            WHEN ep.itemType IN ('RAW', 'SUB') AND ISNULL(ep.matConsumeUnitCost, 0) > 0 THEN ep.matConsumeUnitCost
            WHEN ep.itemType IN ('RAW', 'SUB') AND ISNULL(ep.impLandedUnitCost, 0) > 0 THEN ep.impLandedUnitCost
            WHEN ep.itemType IN ('RAW', 'SUB') AND ISNULL(ep.buyingPrice, 0) > 0 THEN ep.buyingPrice
            WHEN ISNULL(ep.unitProdCost, 0) > 0 THEN ep.unitProdCost
            ELSE COALESCE(NULLIF(ep.matConsumeUnitCost, 0), NULLIF(ep.impLandedUnitCost, 0), ep.buyingPrice)
          END, 0
        ),
        target.stdUnitPriceKrw = ROUND(
          CASE
            WHEN ep.itemType IN ('RAW', 'SUB') AND ISNULL(ep.matConsumeUnitCost, 0) > 0 THEN ep.matConsumeUnitCost
            WHEN ep.itemType IN ('RAW', 'SUB') AND ISNULL(ep.impLandedUnitCost, 0) > 0 THEN ep.impLandedUnitCost
            WHEN ep.itemType IN ('RAW', 'SUB') AND ISNULL(ep.buyingPrice, 0) > 0 THEN ep.buyingPrice
            WHEN ISNULL(ep.unitProdCost, 0) > 0 THEN ep.unitProdCost
            ELSE COALESCE(NULLIF(ep.matConsumeUnitCost, 0), NULLIF(ep.impLandedUnitCost, 0), ep.buyingPrice)
          END, 0
        ),
        target.remark = CONCAT(
          N'ERP 실데이터 자동연동 (',
          CASE
            WHEN ep.itemType IN ('RAW', 'SUB') AND ISNULL(ep.matConsumeUnitCost, 0) > 0 THEN CONCAT(N'소모원가:', ${latestYM})
            WHEN ep.itemType IN ('RAW', 'SUB') AND ISNULL(ep.impLandedUnitCost, 0) > 0 THEN CONCAT(N'수입원가:', ep.impDelvDate)
            WHEN ep.itemType IN ('RAW', 'SUB') AND ISNULL(ep.buyingPrice, 0) > 0 THEN CONCAT(N'입고정산:', ep.BuyingAccDate)
            ELSE CONCAT(N'계정별원가:', ${latestYM})
          END,
          N')'
        ),
        target.updatedAt = GETDATE()
      FROM dbo.DuksanPortal_StdMaterialPrice target
      INNER JOIN ErpPrices ep ON target.id = ep.id;
    `;

    // 3. ERP 계정별 실제원가(_TESMCProdFGoodCostResult) 및 생산실적(_TPDSFCWorkReport) 기반 시간당 공정임율 산출
    const costPoolRows = await db.$queryRawUnsafe<
      Array<{
        directLaborAmt: number;
        directOhAmt: number;
        indirectAmt: number;
        totalWorkHours: number;
      }>
    >(`
      SELECT
        ISNULL(SUM(CASE WHEN C.CostAccName LIKE N'%급여%' OR C.CostAccName LIKE N'%상여%' OR C.CostAccName LIKE N'%퇴직%' OR C.CostAccName LIKE N'%잡급%' THEN (A.ProdCost - A.RevProcCost) ELSE 0 END), 0) AS directLaborAmt,
        ISNULL(SUM(CASE WHEN (C.CostAccName NOT LIKE N'%재료%' AND C.CostAccName NOT LIKE N'%저장품%' AND C.CostAccName NOT LIKE N'%급여%' AND C.CostAccName NOT LIKE N'%상여%' AND C.CostAccName NOT LIKE N'%퇴직%' AND C.CostAccName NOT LIKE N'%잡급%')
                         AND C.CostAccName LIKE N'%직접%' THEN (A.ProdCost - A.RevProcCost) ELSE 0 END), 0) AS directOhAmt,
        ISNULL(SUM(CASE WHEN (C.CostAccName NOT LIKE N'%재료%' AND C.CostAccName NOT LIKE N'%저장품%' AND C.CostAccName NOT LIKE N'%급여%' AND C.CostAccName NOT LIKE N'%상여%' AND C.CostAccName NOT LIKE N'%퇴직%' AND C.CostAccName NOT LIKE N'%잡급%')
                         AND C.CostAccName NOT LIKE N'%직접%' THEN (A.ProdCost - A.RevProcCost) ELSE 0 END), 0) AS indirectAmt,
        ISNULL((
          SELECT SUM(CASE WHEN ISNULL(W.ProcHour, 0) > 0 THEN W.ProcHour ELSE ISNULL(W.WorkHour, 0) END)
          FROM dbo._TPDSFCWorkReport W WITH(NOLOCK)
          WHERE W.CompanySeq = 1 AND LEFT(W.WorkDate, 6) = '${latestYM}'
        ), 0) AS totalWorkHours
      FROM dbo._TESMCProdFGoodCostResult A WITH(NOLOCK)
      JOIN dbo._TESMDCostKey K WITH(NOLOCK) ON A.CompanySeq = K.CompanySeq AND A.CostKeySeq = K.CostKeySeq
      JOIN dbo._TESMBAccount C WITH(NOLOCK) ON A.CompanySeq = C.CompanySeq AND A.CostAccSeq = C.CostAccSeq
      WHERE A.CompanySeq = 1
        AND A.CostUnit = 1
        AND K.SMCostMng = 5512001
        AND K.CostYM = '${latestYM}';
    `);

    const pool = costPoolRows[0];
    const totalHours = Math.max(Number(pool?.totalWorkHours || 0), 100);
    const calcLaborRate = Math.max(
      25000,
      Math.min(150000, Math.round(Number(pool?.directLaborAmt || 0) / totalHours / 100) * 100 || 42000)
    );
    const calcVarOhRate = Math.max(
      15000,
      Math.min(150000, Math.round(Number(pool?.directOhAmt || 0) / totalHours / 100) * 100 || 35000)
    );
    const calcFixOhRate = Math.max(
      20000,
      Math.min(200000, Math.round(Number(pool?.indirectAmt || 0) / totalHours / 100) * 100 || 65000)
    );

    // ERP 생산실적이 존재하는 주요 작업장(_TPDBaseWorkCenter) 상위 10개를 공정임율 마스터에 자동 등록/갱신
    const wcRows = await db.$queryRawUnsafe<
      Array<{ workCenterSeq: number; workCenterName: string; monthlyHours: number }>
    >(`
      SELECT TOP 10
        W.WorkCenterSeq AS workCenterSeq,
        MAX(WC.WorkCenterName) AS workCenterName,
        SUM(CASE WHEN ISNULL(W.ProcHour, 0) > 0 THEN W.ProcHour ELSE ISNULL(W.WorkHour, 0) END) AS monthlyHours
      FROM dbo._TPDSFCWorkReport W WITH(NOLOCK)
      JOIN dbo._TPDBaseWorkCenter WC WITH(NOLOCK)
        ON W.CompanySeq = WC.CompanySeq AND W.WorkCenterSeq = WC.WorkCenterSeq
      WHERE W.CompanySeq = 1
        AND LEFT(W.WorkDate, 6) = '${latestYM}'
      GROUP BY W.WorkCenterSeq
      ORDER BY monthlyHours DESC;
    `);

    let syncedWorkCenterCount = 0;
    for (const wc of wcRows) {
      const wcCode = `WC_${wc.workCenterSeq}`;
      const wcName = String(wc.workCenterName || wcCode).trim();
      const wcId = `WC_${versionCode}_${wcCode}`;
      const stdHours = Math.max(160, Math.round(Number(wc.monthlyHours || 160)));
      const remark = `ERP 실적(${latestYM}) 연동 산출임율`;

      await db.$executeRaw`
        MERGE dbo.DuksanPortal_StdCostCenterRate AS target
        USING (SELECT ${versionCode} AS versionCode, ${wcCode} AS workCenterCode) AS src
        ON (target.versionCode = src.versionCode AND target.workCenterCode = src.workCenterCode)
        WHEN MATCHED THEN
          UPDATE SET
            workCenterName = ${wcName},
            directLaborRate = ${calcLaborRate},
            varOverheadRate = ${calcVarOhRate},
            fixOverheadRate = ${calcFixOhRate},
            stdMonthlyHours = ${stdHours},
            remark = ${remark},
            updatedAt = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (id, versionCode, workCenterCode, workCenterName, timeUnit, directLaborRate, varOverheadRate, fixOverheadRate, stdMonthlyHours, remark, updatedAt)
          VALUES (${wcId}, ${versionCode}, ${wcCode}, ${wcName}, 'MH', ${calcLaborRate}, ${calcVarOhRate}, ${calcFixOhRate}, ${stdHours}, ${remark}, GETDATE());
      `;
      syncedWorkCenterCount++;
    }

    revalidatePath("/user-dashboard");
    return {
      success: true,
      updatedPriceCount: Number(updatedPriceCount || 0),
      syncedWorkCenterCount,
      baseCostYM: `${latestYM.slice(0, 4)}-${latestYM.slice(4, 6)}`,
    };
  } catch (err) {
    console.error("syncVersionMasterFromErpActuals failed:", err);
    return {
      success: false,
      updatedPriceCount: 0,
      syncedWorkCenterCount: 0,
      baseCostYM: "-",
      error:
        err instanceof Error
          ? err.message
          : "ERP 실데이터 기반 기준정보 동기화 중 오류가 발생했습니다.",
    };
  }
}
