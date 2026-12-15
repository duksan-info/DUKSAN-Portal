"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { requireStdCostMenuAccess } from "@/lib/stdcost-auth";
import { ensureStdCostInfrastructure } from "./stdcost-setup";
import type { StdCostVersionDto } from "./stdcost-0001";

async function resolveStdCostContext() {
  // 유효한 로그인 세션이 없으면 즉시 거부 (default DB / "ADMIN" 대체 실행 금지)
  const user = await requireStdCostMenuAccess("STDCOST_0008");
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

function formatYmdHyphen(ymd: string | null | undefined): string {
  const s = String(ymd || "").trim();
  if (s.length === 8) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return s;
}

function formatHmColon(hm: string | null | undefined): string {
  const s = String(hm || "").trim();
  if (s.length === 4) {
    return `${s.slice(0, 2)}:${s.slice(2, 4)}`;
  }
  return s;
}

function normalizeYmd8(dateStr: string | undefined, fallback: string): string {
  const cleaned = String(dateStr || "")
    .replace(/[^0-9]/g, "")
    .trim();
  return cleaned.length === 8 ? cleaned : fallback;
}

export interface ErpWorkReportRowDTO {
  rowKey: string;
  idxNo: number;
  workReportSeq: number;
  factUnit: number;
  factUnitName: string;
  workDate: string; // YYYY-MM-DD
  deptSeq: number;
  deptName: string;
  workOrderSeq: number;
  workOrderNo: string;
  orderQty: number;
  workCenterSeq: number;
  workCenterName: string;
  cctrSeq: number;
  cctrName: string;
  procSeq: number;
  procNo: number;
  procName: string;
  procRevName: string;
  goodItemSeq: number;
  goodItemNo: string;
  goodItemName: string;
  goodItemSpec: string;
  goodItemSClassName: string;
  assyItemNo: string;
  assyItemName: string;
  assyItemSpec: string;
  prodUnitName: string;
  prodQty: number;
  okQty: number;
  badQty: number;
  reOrderQty: number;
  lossCostQty: number;
  disuseQty: number;
  workStartTime: string;
  workEndTime: string;
  workHour: number; // 작업시간 (설비/실가동시간)
  procHour: number; // 투입공수 (맨아워 = 작업시간 × 인원)
  workerQty: number; // 작업인원
  unitWorkHour: number; // 단위당 작업시간 (WorkHour / OKQty)
  unitProcHour: number; // 단위당 투입공수 (ProcHour / OKQty)
  realLotNo: string;
  empName: string;
  workTypeName: string;
  isLastProc: string;
  isMatInput: string;
  isGoodIn: string;
  remark: string;
  // 표준원가 연동 상태
  isItemRegisteredInStd: boolean;
  isWcRegisteredInStd: boolean;
  stdWorkHours: number | null;
}

export interface ErpWorkReportRoutingSummaryDTO {
  summaryKey: string; // `${goodItemNo}__${procName}__${workCenterSeq || workCenterName}`
  goodItemNo: string;
  goodItemName: string;
  goodItemSpec: string;
  goodItemSClassName: string;
  prodUnitName: string;
  deptName: string;
  procName: string;
  workCenterSeq: number;
  workCenterName: string;
  cctrSeq: number;
  cctrName: string;
  reportCount: number;
  workOrderCount: number;
  totalOrderQty: number;
  totalProdQty: number;
  totalOkQty: number;
  totalBadQty: number;
  yieldRate: number; // 양품수율 (%)
  totalWorkHour: number;
  totalProcHour: number;
  avgWorkerQty: number;
  avgWorkHourPerUnit: number; // 단위당 작업(설비)시간
  avgProcHourPerUnit: number; // 단위당 투입공수(노무시간)
  isItemRegisteredInStd: boolean;
  isWcRegisteredInStd: boolean;
  stdWorkHours: number | null;
}

export interface StdCost0008QueryParams {
  versionCode?: string;
  factUnit?: string; // "1", "2", or "ALL"
  workDateFr?: string; // YYYY-MM-DD or YYYYMMDD
  workDateTo?: string; // YYYY-MM-DD or YYYYMMDD
  deptFilter?: string;
  procFilter?: string;
  workCenterFilter?: string;
  sClassFilter?: string;
  keyword?: string;
  metaOnly?: boolean;
}

export interface StdCost0008DataResponse {
  versions: StdCostVersionDto[];
  activeVersion: StdCostVersionDto | null;
  workDateFr: string;
  workDateTo: string;
  deptOptions: string[];
  procOptions: string[];
  workCenterOptions: string[];
  sClassOptions: string[];
  totals: {
    rowCount: number;
    uniqueWorkOrderCount: number;
    uniqueGoodItemCount: number;
    sumOrderQty: number;
    sumProdQty: number;
    sumOkQty: number;
    sumBadQty: number;
    sumWorkHour: number;
    sumProcHour: number;
  };
  rows: ErpWorkReportRowDTO[];
  routingSummaries: ErpWorkReportRoutingSummaryDTO[];
}

export async function getStdCost0008Data(
  params?: StdCost0008QueryParams
): Promise<StdCost0008DataResponse> {
  const { db } = await resolveStdCostContext();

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
    (params?.versionCode
      ? versions.find((v) => v.versionCode === params.versionCode)
      : null) ??
    versions[0] ??
    null;

  const versionCode = activeVersion?.versionCode ?? "2026-H1-STD";
  const dateFr8 = normalizeYmd8(params?.workDateFr, "20261101");
  const dateTo8 = normalizeYmd8(params?.workDateTo, "20261106");

  if (params?.metaOnly) {
    return {
      versions,
      activeVersion,
      workDateFr: formatYmdHyphen(dateFr8),
      workDateTo: formatYmdHyphen(dateTo8),
      deptOptions: [],
      procOptions: [],
      workCenterOptions: [],
      sClassOptions: [],
      totals: {
        rowCount: 0,
        uniqueWorkOrderCount: 0,
        uniqueGoodItemCount: 0,
        sumOrderQty: 0,
        sumProdQty: 0,
        sumOkQty: 0,
        sumBadQty: 0,
        sumWorkHour: 0,
        sumProcHour: 0,
      },
      rows: [],
      routingSummaries: [],
    };
  }

  // 현재 표준원가 버전의 품목, 워크센터, BOM/공정 표준공수 조회
  const [stdItemsRaw, stdWcsRaw, stdBomsRaw] = await Promise.all([
    db.$queryRaw<Array<{ itemCode: string }>>`
      SELECT itemCode
      FROM dbo.DuksanPortal_StdMaterialPrice
      WHERE versionCode = ${versionCode}
    `,
    db.$queryRaw<Array<{ workCenterCode: string; workCenterName: string }>>`
      SELECT workCenterCode, workCenterName
      FROM dbo.DuksanPortal_StdCostCenterRate
      WHERE versionCode = ${versionCode}
    `,
    db.$queryRaw<
      Array<{
        parentItemCode: string;
        workCenterCode: string | null;
        stdWorkHours: number;
      }>
    >`
      SELECT parentItemCode, workCenterCode, stdWorkHours
      FROM dbo.DuksanPortal_StdBomRouting
      WHERE versionCode = ${versionCode}
    `,
  ]);

  const stdItemSet = new Set<string>(
    stdItemsRaw.map((r) => String(r.itemCode || "").trim().toUpperCase())
  );
  const stdWcCodeSet = new Set<string>(
    stdWcsRaw.map((r) => String(r.workCenterCode || "").trim().toUpperCase())
  );
  const stdWcNameSet = new Set<string>(
    stdWcsRaw.map((r) => String(r.workCenterName || "").trim())
  );

  // 모품목별 최대/합산 표준 작업시간 매핑
  const stdItemWorkHourMap = new Map<string, number>();
  for (const b of stdBomsRaw) {
    const pCode = String(b.parentItemCode || "").trim().toUpperCase();
    const prev = stdItemWorkHourMap.get(pCode) ?? 0;
    stdItemWorkHourMap.set(
      pCode,
      Math.round((prev + Number(b.stdWorkHours || 0)) * 1000000) / 1000000
    );
  }

  const factUnitXml =
    params?.factUnit && params.factUnit !== "ALL"
      ? `<FactUnit>${params.factUnit}</FactUnit>`
      : `<FactUnit />`;

  const xmlDoc = `<ROOT>
  <DataBlock1>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock1</TABLE_NAME>
    <IsChangedMst>0</IsChangedMst>
    ${factUnitXml}
    <DeptSeq />
    <DeptName />
    <EmpName />
    <WorkDate>${dateFr8}</WorkDate>
    <WorkDateTo>${dateTo8}</WorkDateTo>
    <WorkType />
    <WorkOrderNo />
    <GoodItemName />
    <GoodItemNo />
    <RealLotNo />
    <GoodItemSClass />
    <GoodItemSClassName />
    <AssyItemName />
    <AssyItemNo />
    <ProcName />
    <WorkCenterSeq />
    <WorkCenterName />
  </DataBlock1>
</ROOT>`;

  const spRows = await db.$queryRaw<any[]>`
    EXEC dbo._SPDSFCWorkReportQuery
      @xmlDocument = ${xmlDoc},
      @xmlFlags = 2,
      @ServiceSeq = 2909,
      @WorkingTag = N'S',
      @CompanySeq = 1,
      @LanguageSeq = 1,
      @UserSeq = 260,
      @PgmSeq = 8749
  `;

  const deptSet = new Set<string>();
  const procSet = new Set<string>();
  const wcSet = new Set<string>();
  const sClassSet = new Set<string>();

  const allMappedRows: ErpWorkReportRowDTO[] = spRows.map((r, idx) => {
    const deptName = String(r.DeptName || "").trim();
    const procName = String(r.ProcName || "").trim();
    const workCenterName = String(r.WorkCenterName || "").trim();
    const workCenterSeq = Number(r.WorkCenterSeq || 0);
    const cctrSeq = Number(r.CCtrSeq || 0);
    const cctrName = String(r.CCtrName || "").trim();
    const goodItemNo = String(r.GoodItemNo || "").trim();
    const goodItemSClassName = String(r.GoodItemSClassName || "").trim();

    if (deptName) deptSet.add(deptName);
    if (procName) procSet.add(procName);
    if (workCenterName) wcSet.add(workCenterName);
    if (goodItemSClassName) sClassSet.add(goodItemSClassName);

    const prodQty = Number(r.ProdQty || 0);
    const okQty = Number(r.OKQty || 0);
    const badQty = Number(r.BadQty || 0);
    const workHour = Number(r.WorkHour || 0);
    const procHour = Number(r.ProcHour || 0);
    const workerQty = Number(r.WorkerQty || 0);

    const baseQty = okQty > 0 ? okQty : prodQty;
    const unitWorkHour =
      baseQty > 0 ? Math.round((workHour / baseQty) * 1000000) / 1000000 : 0;
    const unitProcHour =
      baseQty > 0 ? Math.round((procHour / baseQty) * 1000000) / 1000000 : 0;

    const upperGood = goodItemNo.toUpperCase();
    const wcCodeCandidate =
      workCenterSeq > 0
        ? `WC_ERP_${workCenterSeq}`
        : cctrSeq > 0
          ? `WC_ERP_${cctrSeq}`
          : "";

    const isWcRegistered =
      (wcCodeCandidate ? stdWcCodeSet.has(wcCodeCandidate) : false) ||
      (workCenterName ? stdWcNameSet.has(workCenterName) : false);

    return {
      rowKey: `${r.WorkReportSeq || idx}_${r.WorkOrderSerl || idx}_${idx}`,
      idxNo: Number(r.IDX_NO ?? idx) + 1,
      workReportSeq: Number(r.WorkReportSeq || 0),
      factUnit: Number(r.FactUnit || 1),
      factUnitName: String(r.FactUnitName || (Number(r.FactUnit) === 2 ? "진천공장" : "안산공장")).trim(),
      workDate: formatYmdHyphen(r.WorkDate),
      deptSeq: Number(r.DeptSeq || 0),
      deptName,
      workOrderSeq: Number(r.WorkOrderSeq || 0),
      workOrderNo: String(r.WorkOrderNo || "").trim(),
      orderQty: Number(r.OrderQty || 0),
      workCenterSeq,
      workCenterName,
      cctrSeq,
      cctrName,
      procSeq: Number(r.ProcSeq || 0),
      procNo: Number(r.ProcNo || 1),
      procName,
      procRevName: String(r.ProcRevName || "").trim(),
      goodItemSeq: Number(r.GoodItemSeq || 0),
      goodItemNo,
      goodItemName: String(r.GoodItemName || "").trim(),
      goodItemSpec: String(r.GoodItemSpec || "").trim(),
      goodItemSClassName,
      assyItemNo: String(r.AssyItemNo || "").trim(),
      assyItemName: String(r.AssyItemName || "").trim(),
      assyItemSpec: String(r.AssyItemSpec || "").trim(),
      prodUnitName: String(r.ProdUnitName || "EA").trim(),
      prodQty,
      okQty,
      badQty,
      reOrderQty: Number(r.ReOrderQty || 0),
      lossCostQty: Number(r.LossCostQty || 0),
      disuseQty: Number(r.DisuseQty || 0),
      workStartTime: formatHmColon(r.WorkStartTime),
      workEndTime: formatHmColon(r.WorkEndTime),
      workHour,
      procHour,
      workerQty,
      unitWorkHour,
      unitProcHour,
      realLotNo: String(r.RealLotNo || "").trim(),
      empName: String(r.EmpName || "").trim(),
      workTypeName: String(r.WorkTypeName || "").trim(),
      isLastProc: String(r.IsLastProc || "0").trim(),
      isMatInput: String(r.IsMatInput || "0").trim(),
      isGoodIn: String(r.IsGoodIn || "0").trim(),
      remark: String(r.Remark || "").trim(),
      isItemRegisteredInStd: stdItemSet.has(upperGood),
      isWcRegisteredInStd: isWcRegistered,
      stdWorkHours: stdItemWorkHourMap.has(upperGood)
        ? stdItemWorkHourMap.get(upperGood)!
        : null,
    };
  });

  const deptFilter = params?.deptFilter || "ALL";
  const procFilter = params?.procFilter || "ALL";
  const workCenterFilter = params?.workCenterFilter || "ALL";
  const sClassFilter = params?.sClassFilter || "ALL";
  const kw = (params?.keyword || "").trim().toLowerCase();

  const filteredRows = allMappedRows.filter((row) => {
    if (deptFilter !== "ALL" && row.deptName !== deptFilter) return false;
    if (procFilter !== "ALL" && row.procName !== procFilter) return false;
    if (workCenterFilter !== "ALL" && row.workCenterName !== workCenterFilter) {
      return false;
    }
    if (sClassFilter !== "ALL" && row.goodItemSClassName !== sClassFilter) {
      return false;
    }
    if (!kw) return true;
    return (
      row.workOrderNo.toLowerCase().includes(kw) ||
      row.goodItemNo.toLowerCase().includes(kw) ||
      row.goodItemName.toLowerCase().includes(kw) ||
      row.goodItemSpec.toLowerCase().includes(kw) ||
      row.goodItemSClassName.toLowerCase().includes(kw) ||
      row.workCenterName.toLowerCase().includes(kw) ||
      row.procName.toLowerCase().includes(kw) ||
      row.empName.toLowerCase().includes(kw) ||
      row.realLotNo.toLowerCase().includes(kw) ||
      row.remark.toLowerCase().includes(kw)
    );
  });

  const uniqueWorkOrderSet = new Set<string>();
  const uniqueGoodItemSet = new Set<string>();
  for (const r of filteredRows) {
    if (r.workOrderNo) uniqueWorkOrderSet.add(r.workOrderNo);
    if (r.goodItemNo) uniqueGoodItemSet.add(r.goodItemNo);
  }

  // 품목(GoodItemNo) + 공정(ProcName) + 워크센터(WorkCenterName) 기준 생산공수 집계
  const routingGroupMap = new Map<string, ErpWorkReportRowDTO[]>();
  for (const r of filteredRows) {
    if (!r.goodItemNo) continue;
    const summaryKey = `${r.goodItemNo}__${r.procName || "DEFAULT"}__${
      r.workCenterSeq || r.workCenterName || "WC"
    }`;
    const list = routingGroupMap.get(summaryKey) || [];
    list.push(r);
    routingGroupMap.set(summaryKey, list);
  }

  const routingSummaries: ErpWorkReportRoutingSummaryDTO[] = [];
  for (const [summaryKey, list] of routingGroupMap.entries()) {
    const first = list[0];
    const woSet = new Set(list.map((x) => x.workOrderNo).filter(Boolean));
    const totalOrderQty = list.reduce((a, b) => a + b.orderQty, 0);
    const totalProdQty = list.reduce((a, b) => a + b.prodQty, 0);
    const totalOkQty = list.reduce((a, b) => a + b.okQty, 0);
    const totalBadQty = list.reduce((a, b) => a + b.badQty, 0);
    const totalWorkHour =
      Math.round(list.reduce((a, b) => a + b.workHour, 0) * 100) / 100;
    const totalProcHour =
      Math.round(list.reduce((a, b) => a + b.procHour, 0) * 100) / 100;
    const avgWorkerQty =
      list.length > 0
        ? Math.round(
            (list.reduce((a, b) => a + b.workerQty, 0) / list.length) * 10
          ) / 10
        : 0;

    const yieldRate =
      totalProdQty > 0
        ? Math.round((totalOkQty / totalProdQty) * 10000) / 100
        : 100;
    const baseQty = totalOkQty > 0 ? totalOkQty : totalProdQty;
    const avgWorkHourPerUnit =
      baseQty > 0
        ? Math.round((totalWorkHour / baseQty) * 1000000) / 1000000
        : 0;
    const avgProcHourPerUnit =
      baseQty > 0
        ? Math.round((totalProcHour / baseQty) * 1000000) / 1000000
        : 0;

    routingSummaries.push({
      summaryKey,
      goodItemNo: first.goodItemNo,
      goodItemName: first.goodItemName,
      goodItemSpec: first.goodItemSpec,
      goodItemSClassName: first.goodItemSClassName,
      prodUnitName: first.prodUnitName,
      deptName: first.deptName,
      procName: first.procName,
      workCenterSeq: first.workCenterSeq,
      workCenterName: first.workCenterName,
      cctrSeq: first.cctrSeq,
      cctrName: first.cctrName,
      reportCount: list.length,
      workOrderCount: woSet.size,
      totalOrderQty,
      totalProdQty,
      totalOkQty,
      totalBadQty,
      yieldRate,
      totalWorkHour,
      totalProcHour,
      avgWorkerQty,
      avgWorkHourPerUnit,
      avgProcHourPerUnit,
      isItemRegisteredInStd: first.isItemRegisteredInStd,
      isWcRegisteredInStd: first.isWcRegisteredInStd,
      stdWorkHours: first.stdWorkHours,
    });
  }

  return {
    versions,
    activeVersion,
    workDateFr: formatYmdHyphen(dateFr8),
    workDateTo: formatYmdHyphen(dateTo8),
    deptOptions: Array.from(deptSet).sort(),
    procOptions: Array.from(procSet).sort(),
    workCenterOptions: Array.from(wcSet).sort(),
    sClassOptions: Array.from(sClassSet).sort(),
    totals: {
      rowCount: filteredRows.length,
      uniqueWorkOrderCount: uniqueWorkOrderSet.size,
      uniqueGoodItemCount: uniqueGoodItemSet.size,
      sumOrderQty: filteredRows.reduce((a, b) => a + b.orderQty, 0),
      sumProdQty: filteredRows.reduce((a, b) => a + b.prodQty, 0),
      sumOkQty: filteredRows.reduce((a, b) => a + b.okQty, 0),
      sumBadQty: filteredRows.reduce((a, b) => a + b.badQty, 0),
      sumWorkHour:
        Math.round(filteredRows.reduce((a, b) => a + b.workHour, 0) * 100) / 100,
      sumProcHour:
        Math.round(filteredRows.reduce((a, b) => a + b.procHour, 0) * 100) / 100,
    },
    rows: filteredRows,
    routingSummaries,
  };
}

/**
 * ERP 생산실적(작업일보)에서 집계된 생산품·워크센터 및 단위당 작업시간/투입공수를
 * 선택한 표준원가 버전(DuksanPortal_StdMaterialPrice, DuksanPortal_StdCostCenterRate, DuksanPortal_StdBomRouting)에 반영
 */
export async function applyErpWorkReportToStdCostVersion(input: {
  versionCode: string;
  hourBasis: "PROC_HOUR" | "WORK_HOUR";
  items: Array<{
    goodItemNo: string;
    goodItemName: string;
    goodItemSpec: string;
    prodUnitName: string;
    procName: string;
    workCenterSeq: number;
    workCenterName: string;
    cctrSeq: number;
    cctrName: string;
    yieldRate: number;
    stdWorkHours: number;
  }>;
}): Promise<{
  success: boolean;
  appliedCount: number;
  error?: string;
}> {
  const { db } = await resolveStdCostContext();
  const ver = input.versionCode.trim();
  if (!ver || input.items.length === 0) {
    return {
      success: false,
      appliedCount: 0,
      error: "반영할 표준원가 버전과 생산실적 항목을 선택해 주세요.",
    };
  }

  try {
    let appliedCount = 0;

    for (const it of input.items) {
      const parentCode = it.goodItemNo.trim();
      if (!parentCode) continue;

      const wcCode =
        it.workCenterSeq > 0
          ? `WC_ERP_${it.workCenterSeq}`
          : it.cctrSeq > 0
            ? `WC_ERP_${it.cctrSeq}`
            : "WC_PKG_01";
      const wcName = (
        it.workCenterName ||
        it.cctrName ||
        it.procName ||
        "표준생산공정"
      ).slice(0, 190);
      const timeUnit = input.hourBasis === "PROC_HOUR" ? "MH" : "MCH";

      // 1. 워크센터 등록/갱신
      const wcId = `WC_${ver}_${wcCode}`.slice(0, 95);
      await db.$executeRaw`
        IF NOT EXISTS (
          SELECT 1 FROM dbo.DuksanPortal_StdCostCenterRate
          WHERE versionCode = ${ver} AND workCenterCode = ${wcCode}
        )
        BEGIN
          INSERT INTO dbo.DuksanPortal_StdCostCenterRate (
            id, versionCode, workCenterCode, workCenterName, timeUnit,
            directLaborRate, varOverheadRate, fixOverheadRate, stdMonthlyHours, remark, updatedAt
          )
          VALUES (
            ${wcId}, ${ver}, ${wcCode}, ${wcName}, ${timeUnit},
            38000, 32000, 45000, 1600, N'ERP 생산실적(_SPDSFCWorkReportQuery) 워크센터 자동연동', GETDATE()
          );
        END
      `;

      // 2. 생산품(완제품) 미등록 시 품목 마스터(FIN)에 자동 등록
      const itemId = `MP_${ver}_${parentCode}`.slice(0, 95);
      await db.$executeRaw`
        IF NOT EXISTS (
          SELECT 1 FROM dbo.DuksanPortal_StdMaterialPrice
          WHERE versionCode = ${ver} AND itemCode = ${parentCode}
        )
        BEGIN
          INSERT INTO dbo.DuksanPortal_StdMaterialPrice (
            id, versionCode, itemCode, itemName, itemType, spec, unit,
            currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw, vendorName, remark, updatedAt
          )
          VALUES (
            ${itemId}, ${ver}, ${parentCode}, ${it.goodItemName.slice(0, 190)}, 'FIN',
            ${(it.goodItemSpec || "").slice(0, 190)}, ${(it.prodUnitName || "EA").slice(0, 20)},
            'KRW', 0, 1, 0, 0, N'자체생산(ERP생산실적연동)', N'ERP 생산실적 품목 자동등록', GETDATE()
          );
        END
      `;

      // 3. 해당 생산품의 BOM 라우팅이 이미 존재하면 워크센터, 표준작업시간, 수율 업데이트
      const hours = Math.max(Number(it.stdWorkHours) || 0.01, 0.0001);
      const yieldVal = Math.min(Math.max(Number(it.yieldRate) || 100, 1), 100);
      await db.$executeRaw`
        UPDATE dbo.DuksanPortal_StdBomRouting
        SET
          workCenterCode = ${wcCode},
          stdWorkHours = ${hours},
          yieldRate = ${yieldVal},
          stdInputQty = ROUND(netQty * (1.0 + lossRate / 100.0) / NULLIF(${yieldVal} / 100.0, 0), 6),
          updatedAt = GETDATE()
        WHERE versionCode = ${ver} AND parentItemCode = ${parentCode}
      `;

      appliedCount++;
    }

    revalidatePath("/user-dashboard/stdcost/stdcost-0001");
    revalidatePath("/user-dashboard/stdcost/stdcost-0002");
    revalidatePath("/user-dashboard/stdcost/stdcost-0008");
    return { success: true, appliedCount };
  } catch (err) {
    console.error("applyErpWorkReportToStdCostVersion error:", err);
    return {
      success: false,
      appliedCount: 0,
      error:
        err instanceof Error
          ? err.message
          : "표준원가 생산공수 반영 중 오류가 발생했습니다.",
    };
  }
}
