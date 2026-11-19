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

function formatErpDate(val: string | null | undefined): string {
  const s = String(val ?? "").trim();
  if (s.length === 8) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return s;
}

function formatErpTime(val: string | null | undefined): string {
  const s = String(val ?? "").trim();
  if (s.length === 4) {
    return `${s.slice(0, 2)}:${s.slice(2, 4)}`;
  }
  return s;
}

function escapeXml(str: string | number | null | undefined): string {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function normalizeDate8(val: string | undefined, fallback: string): string {
  const digits = String(val ?? "").replace(/[^0-9]/g, "");
  if (digits.length === 8) return digits;
  return fallback;
}

export type ErpOperationRateRowDto = {
  idxNo: number;
  workReportSeq: number;
  workOrderSeq: number;
  workOrderSerl: number;
  factUnit: number;
  factUnitName: string;
  workOrderNo: string;
  workDate: string;
  deptSeq: number;
  deptName: string;
  goodItemSeq: number;
  goodItemName: string;
  goodItemNo: string;
  goodItemSpec: string;
  goodItemSClassName: string;
  realLotNo: string;
  assyItemSeq: number;
  assyItemName: string;
  assyItemNo: string;
  assyItemSpec: string;
  procSeq: number;
  procNo: number;
  procName: string;
  workCenterSeq: number;
  workCenterName: string;
  cctrName: string;
  prodUnitName: string;
  orderQty: number;
  prodQty: number;
  okQty: number;
  badQty: number;
  stdUnitProdQty: number;
  stdUnitOkQty: number;
  workStartTime: string;
  workEndTime: string;
  workHour: number;
  procHour: number;
  workerQty: number;
  batchSize: number;
  stdWorkTimeMin: number;
  stdQtyPerMinute: number;
  stdProdQty: number;
  erpOperRate: number;
  shiftOperRate: number;
  orderAchieveRate: number;
  qtyPerWorkHour: number;
  qtyPerProcHour: number;
  workHourPerUnit: number;
  procHourPerUnit: number;
  empName: string;
  workType: number;
  workTypeName: string;
  itemBomRevName: string;
  isMatInput: boolean;
  isGoodIn: boolean;
  isProcQC: boolean;
  remark: string;
  // Enriched from _SPDSFCWorkReportPharmQueryStatus2
  isJobOrderEnd: boolean;
  sampleQty: number;
  stdSampleQty: number;
  sampleUnitName: string;
  qcNo: string;
  testReqNo: string;
  testStatus: number;
  testStatusName: string;
  isExistNotInput: boolean;
};

export type ErpWorkCenterOperSummaryDto = {
  workCenterSeq: number;
  workCenterName: string;
  cctrName: string;
  procName: string;
  deptName: string;
  reportCount: number;
  distinctItemCount: number;
  sumOrderQty: number;
  sumProdQty: number;
  sumOkQty: number;
  sumBadQty: number;
  sumWorkHour: number;
  sumProcHour: number;
  sumWorkerQty: number;
  avgShiftOperRate: number;
  avgOrderAchieveRate: number;
  avgQtyPerWorkHour: number;
  avgQtyPerProcHour: number;
  completedCount: number;
  qcPassCount: number;
};

export type StdCost0016TotalSummaryDto = {
  totalRows: number;
  distinctWorkOrders: number;
  distinctItems: number;
  distinctWorkCenters: number;
  sumOrderQty: number;
  sumProdQty: number;
  sumOkQty: number;
  sumBadQty: number;
  sumWorkHour: number;
  sumProcHour: number;
  sumWorkerQty: number;
  avgShiftOperRate: number;
  avgOrderAchieveRate: number;
  avgQtyPerWorkHour: number;
  completedCount: number;
  qcPassCount: number;
  matInputCount: number;
  goodInCount: number;
};

export type StdCost0016Payload = {
  versions: StdCostVersionDto[];
  selectedVersionCode: string;
  filters: {
    factUnit: string;
    deptName: string;
    empName: string;
    workDateFr: string;
    workDateTo: string;
    workType: string;
    workOrderNo: string;
    isJobOrderEnd: string;
    goodItemName: string;
    goodItemNo: string;
    realLotNo: string;
    goodItemSClassName: string;
    assyItemName: string;
    assyItemNo: string;
    procName: string;
    workCenterName: string;
  };
  factUnitOptions: { value: string; label: string }[];
  workTypeOptions: { value: string; label: string }[];
  sClassOptions: string[];
  rows: ErpOperationRateRowDto[];
  workCenterSummaries: ErpWorkCenterOperSummaryDto[];
  totalSummary: StdCost0016TotalSummaryDto;
  executedMainSp: string;
  executedStatusSp: string;
};

export async function getStdCost0016Data(params?: {
  versionCode?: string | null;
  factUnit?: string;
  deptName?: string;
  empName?: string;
  workDateFr?: string;
  workDateTo?: string;
  workType?: string;
  workOrderNo?: string;
  isJobOrderEnd?: string;
  goodItemName?: string;
  goodItemNo?: string;
  realLotNo?: string;
  goodItemSClassName?: string;
  assyItemName?: string;
  assyItemNo?: string;
  procName?: string;
  workCenterName?: string;
}): Promise<StdCost0016Payload> {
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
    versions.find((v) => v.versionCode === params?.versionCode) ??
    versions[0] ??
    null;
  const selectedVersionCode = selectedVersion?.versionCode ?? "2026-H1-STD";

  const factUnit = (params?.factUnit ?? "1").trim();
  const deptName = (params?.deptName ?? "").trim();
  const empName = (params?.empName ?? "").trim();
  const workDateFr = normalizeDate8(params?.workDateFr, "20261101");
  const workDateTo = normalizeDate8(params?.workDateTo, "20261106");
  const workType = (params?.workType ?? "").trim();
  const workOrderNo = (params?.workOrderNo ?? "").trim();
  const isJobOrderEnd = (params?.isJobOrderEnd ?? "").trim();
  const goodItemName = (params?.goodItemName ?? "").trim();
  const goodItemNo = (params?.goodItemNo ?? "").trim();
  const realLotNo = (params?.realLotNo ?? "").trim();
  const goodItemSClassName = (params?.goodItemSClassName ?? "").trim();
  const assyItemName = (params?.assyItemName ?? "").trim();
  const assyItemNo = (params?.assyItemNo ?? "").trim();
  const procName = (params?.procName ?? "").trim();
  const workCenterName = (params?.workCenterName ?? "").trim();

  const factUnitTag = factUnit
    ? `<FactUnit>${Number(factUnit)}</FactUnit>`
    : `<FactUnit>0</FactUnit>`;
  const workTypeTag = workType
    ? `<WorkType>${Number(workType)}</WorkType>`
    : `<WorkType>0</WorkType>`;

  const mainXml = `<ROOT>
  <DataBlock1>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock1</TABLE_NAME>
    ${factUnitTag}
    <WorkDate>${escapeXml(workDateFr)}</WorkDate>
    <WorkDateTo>${escapeXml(workDateTo)}</WorkDateTo>
    ${workTypeTag}
    <WorkOrderNo>${escapeXml(workOrderNo)}</WorkOrderNo>
    <DeptName>${escapeXml(deptName)}</DeptName>
    <GoodItemName>${escapeXml(goodItemName)}</GoodItemName>
    <GoodItemNo>${escapeXml(goodItemNo)}</GoodItemNo>
    <AssyItemName>${escapeXml(assyItemName)}</AssyItemName>
    <AssyItemNo>${escapeXml(assyItemNo)}</AssyItemNo>
    <ProcName>${escapeXml(procName)}</ProcName>
    <EmpName>${escapeXml(empName)}</EmpName>
    <RealLotNo>${escapeXml(realLotNo)}</RealLotNo>
  </DataBlock1>
</ROOT>`;

  // 1. Execute primary query SP: duksan_SPDSFCWorkReportQuery (@ServiceSeq=6283, @WorkingTag='S', @PgmSeq=93520042)
  const rawMainRows: any[] = await db.$queryRawUnsafe(`
    EXEC dbo.duksan_SPDSFCWorkReportQuery
      @xmlDocument = N'${mainXml.replace(/'/g, "''")}',
      @xmlFlags = 2,
      @ServiceSeq = 6283,
      @WorkingTag = N'S',
      @CompanySeq = 1,
      @LanguageSeq = 1,
      @UserSeq = 260,
      @PgmSeq = 93520042
  `);

  // 2. Execute secondary status enrichment SP: _SPDSFCWorkReportPharmQueryStatus2 (@ServiceSeq=6283, @WorkingTag='S', @PgmSeq=93520042)
  const statusMap = new Map<number, any>();
  if (rawMainRows.length > 0) {
    // Include row 1 dummy (0,0,0) + actual rows just like ERP trace
    const statusBlocks: string[] = [
      `<DataBlock1><WorkingTag /><IDX_NO>1</IDX_NO><DataSeq>1</DataSeq><Status>0</Status><Selected>0</Selected><WorkReportSeq>0</WorkReportSeq><WorkOrderSeq>0</WorkOrderSeq><WorkOrderSerl>0</WorkOrderSerl><TABLE_NAME>DataBlock1</TABLE_NAME></DataBlock1>`,
    ];
    rawMainRows.forEach((r, idx) => {
      const seqNum = idx + 2;
      statusBlocks.push(
        `<DataBlock1><WorkingTag /><IDX_NO>${seqNum}</IDX_NO><DataSeq>${seqNum}</DataSeq><Status>0</Status><Selected>0</Selected><WorkReportSeq>${Number(
          r.WorkReportSeq ?? 0
        )}</WorkReportSeq><WorkOrderSeq>${Number(
          r.WorkOrderSeq ?? 0
        )}</WorkOrderSeq><WorkOrderSerl>${Number(
          r.WorkOrderSerl ?? 0
        )}</WorkOrderSerl></DataBlock1>`
      );
    });
    const statusXml = `<ROOT>${statusBlocks.join("")}</ROOT>`;

    try {
      const rawStatusRows: any[] = await db.$queryRawUnsafe(`
        EXEC dbo._SPDSFCWorkReportPharmQueryStatus2
          @xmlDocument = N'${statusXml.replace(/'/g, "''")}',
          @xmlFlags = 2,
          @ServiceSeq = 6283,
          @WorkingTag = N'S',
          @CompanySeq = 1,
          @LanguageSeq = 1,
          @UserSeq = 260,
          @PgmSeq = 93520042
      `);
      for (const st of rawStatusRows) {
        const wrSeq = Number(st.WorkReportSeq ?? 0);
        if (wrSeq > 0) {
          statusMap.set(wrSeq, st);
        }
      }
    } catch (err) {
      console.error("_SPDSFCWorkReportPharmQueryStatus2 error:", err);
    }
  }

  const sClassSet = new Set<string>();
  const rows: ErpOperationRateRowDto[] = [];

  for (const r of rawMainRows) {
    const wrSeq = Number(r.WorkReportSeq ?? 0);
    const st = statusMap.get(wrSeq);

    const rSClassName = String(r.GoodItemSClassName ?? "").trim();
    if (rSClassName) sClassSet.add(rSClassName);

    const rWorkCenterName = String(r.WorkCenterName ?? "").trim();
    const rIsJobOrderEnd = String(st?.IsJobOrderEnd ?? "0").trim() === "1";

    // Apply client/supplementary filters (WorkCenterName substring, SClassName, IsJobOrderEnd)
    if (
      workCenterName &&
      !rWorkCenterName.toLowerCase().includes(workCenterName.toLowerCase())
    ) {
      continue;
    }
    if (
      goodItemSClassName &&
      !rSClassName.toLowerCase().includes(goodItemSClassName.toLowerCase())
    ) {
      continue;
    }
    if (isJobOrderEnd === "1" && !rIsJobOrderEnd) continue;
    if (isJobOrderEnd === "0" && rIsJobOrderEnd) continue;

    const orderQty = Number(r.OrderQty ?? 0);
    const prodQty = Number(r.ProdQty ?? 0);
    const okQty = Number(r.OKQty ?? 0);
    const badQty = Number(r.BadQty ?? 0);
    const stdUnitProdQty = Number(r.StdUnitProdQty ?? 0);
    const stdUnitOkQty = Number(r.StdUnitOKQty ?? 0);
    const workHour = Number(r.WorkHour ?? 0);
    const procHour = Number(r.ProcHour ?? 0);
    const workerQty = Number(r.WorkerQty ?? 0);
    const batchSize = Number(r.BatchSize ?? 0);
    const stdWorkTimeMin = Number(r.StdWorkTimeMin ?? 0);
    const stdQtyPerMinute = Number(r.StdQtyPerMinute ?? 0);
    const stdProdQty = Number(r.StdProdQty ?? 0);
    const erpOperRate = Number(r.OperRate ?? 0);

    // Shift Operation Rate (기준 8시간 대비 작업시간 가동율 %)
    const shiftOperRate = workHour > 0 ? (workHour / 8) * 100 : 0;
    // Order Achievement Rate (작업지시수량 대비 양품달성율 %)
    const orderAchieveRate = orderQty > 0 ? (okQty / orderQty) * 100 : 0;
    // Productivity metrics
    const qtyPerWorkHour = workHour > 0 ? okQty / workHour : 0;
    const qtyPerProcHour = procHour > 0 ? okQty / procHour : 0;
    const workHourPerUnit = okQty > 0 ? workHour / okQty : 0;
    const procHourPerUnit = okQty > 0 ? procHour / okQty : 0;

    rows.push({
      idxNo: rows.length + 1,
      workReportSeq: wrSeq,
      workOrderSeq: Number(r.WorkOrderSeq ?? 0),
      workOrderSerl: Number(r.WorkOrderSerl ?? 0),
      factUnit: Number(r.FactUnit ?? 0),
      factUnitName: String(r.FactUnitName ?? "").trim(),
      workOrderNo: String(r.WorkOrderNo ?? "").trim(),
      workDate: formatErpDate(r.WorkDate),
      deptSeq: Number(r.DeptSeq ?? 0),
      deptName: String(r.DeptName ?? "").trim(),
      goodItemSeq: Number(r.GoodItemSeq ?? 0),
      goodItemName: String(r.GoodItemName ?? "").trim(),
      goodItemNo: String(r.GoodItemNo ?? "").trim(),
      goodItemSpec: String(r.GoodItemSpec ?? "").trim(),
      goodItemSClassName: rSClassName,
      realLotNo: String(r.RealLotNo ?? "").trim(),
      assyItemSeq: Number(r.AssyItemSeq ?? 0),
      assyItemName: String(r.AssyItemName ?? "").trim(),
      assyItemNo: String(r.AssyItemNo ?? "").trim(),
      assyItemSpec: String(r.AssyItemSpec ?? "").trim(),
      procSeq: Number(r.ProcSeq ?? 0),
      procNo: Number(r.ProcNo ?? 0),
      procName: String(r.ProcName ?? "").trim(),
      workCenterSeq: Number(r.WorkCenterSeq ?? 0),
      workCenterName: rWorkCenterName,
      cctrName: String(r.CCtrName ?? "").trim(),
      prodUnitName: String(r.ProdUnitName ?? "").trim(),
      orderQty,
      prodQty,
      okQty,
      badQty,
      stdUnitProdQty,
      stdUnitOkQty,
      workStartTime: formatErpTime(r.WorkStartTime),
      workEndTime: formatErpTime(r.WorkEndTime),
      workHour,
      procHour,
      workerQty,
      batchSize,
      stdWorkTimeMin,
      stdQtyPerMinute,
      stdProdQty,
      erpOperRate,
      shiftOperRate,
      orderAchieveRate,
      qtyPerWorkHour,
      qtyPerProcHour,
      workHourPerUnit,
      procHourPerUnit,
      empName: String(r.EmpName ?? "").trim(),
      workType: Number(r.WorkType ?? 0),
      workTypeName: String(r.WorkTypeName ?? "").trim(),
      itemBomRevName: String(r.ItemBomRevName ?? "00").trim(),
      isMatInput: String(r.IsMatInput ?? "0").trim() === "1",
      isGoodIn: String(r.IsGoodIn ?? "0").trim() === "1",
      isProcQC: Number(r.IsProcQC ?? 0) === 1,
      remark: String(r.Remark ?? "").trim(),
      isJobOrderEnd: rIsJobOrderEnd,
      sampleQty: Number(st?.SampleQty ?? 0),
      stdSampleQty: Number(st?.StdSampleQty ?? 0),
      sampleUnitName: String(st?.SampleUnitName ?? "").trim(),
      qcNo: String(st?.QCNo ?? "").trim(),
      testReqNo: String(st?.TestReqNo ?? "").trim(),
      testStatus: Number(st?.TestStatus ?? 0),
      testStatusName: String(st?.TestStatusName ?? "미의뢰").trim(),
      isExistNotInput: String(st?.IsExistNotInput ?? "0").trim() === "1",
    });
  }

  // Build WorkCenter + Process aggregation
  const wcMap = new Map<
    string,
    ErpWorkCenterOperSummaryDto & { items: Set<number> }
  >();
  const distinctWoSet = new Set<string>();
  const distinctItemSet = new Set<number>();
  const distinctWcSet = new Set<number>();

  let sumOrderQty = 0;
  let sumProdQty = 0;
  let sumOkQty = 0;
  let sumBadQty = 0;
  let sumWorkHour = 0;
  let sumProcHour = 0;
  let sumWorkerQty = 0;
  let completedCount = 0;
  let qcPassCount = 0;
  let matInputCount = 0;
  let goodInCount = 0;

  for (const row of rows) {
    if (row.workOrderNo) distinctWoSet.add(row.workOrderNo);
    if (row.goodItemSeq > 0) distinctItemSet.add(row.goodItemSeq);
    if (row.workCenterSeq > 0) distinctWcSet.add(row.workCenterSeq);

    sumOrderQty += row.orderQty;
    sumProdQty += row.prodQty;
    sumOkQty += row.okQty;
    sumBadQty += row.badQty;
    sumWorkHour += row.workHour;
    sumProcHour += row.procHour;
    sumWorkerQty += row.workerQty;
    if (row.isJobOrderEnd) completedCount++;
    if (row.testStatusName === "합격") qcPassCount++;
    if (row.isMatInput) matInputCount++;
    if (row.isGoodIn) goodInCount++;

    const key = `${row.workCenterSeq}__${row.procName}`;
    const existing = wcMap.get(key);
    if (!existing) {
      const items = new Set<number>();
      if (row.goodItemSeq > 0) items.add(row.goodItemSeq);
      wcMap.set(key, {
        workCenterSeq: row.workCenterSeq,
        workCenterName: row.workCenterName || "(미지정)",
        cctrName: row.cctrName || row.workCenterName || "-",
        procName: row.procName || "-",
        deptName: row.deptName || "-",
        reportCount: 1,
        distinctItemCount: items.size,
        sumOrderQty: row.orderQty,
        sumProdQty: row.prodQty,
        sumOkQty: row.okQty,
        sumBadQty: row.badQty,
        sumWorkHour: row.workHour,
        sumProcHour: row.procHour,
        sumWorkerQty: row.workerQty,
        avgShiftOperRate: 0,
        avgOrderAchieveRate: 0,
        avgQtyPerWorkHour: 0,
        avgQtyPerProcHour: 0,
        completedCount: row.isJobOrderEnd ? 1 : 0,
        qcPassCount: row.testStatusName === "합격" ? 1 : 0,
        items,
      });
    } else {
      existing.reportCount += 1;
      if (row.goodItemSeq > 0) existing.items.add(row.goodItemSeq);
      existing.distinctItemCount = existing.items.size;
      existing.sumOrderQty += row.orderQty;
      existing.sumProdQty += row.prodQty;
      existing.sumOkQty += row.okQty;
      existing.sumBadQty += row.badQty;
      existing.sumWorkHour += row.workHour;
      existing.sumProcHour += row.procHour;
      existing.sumWorkerQty += row.workerQty;
      if (row.isJobOrderEnd) existing.completedCount += 1;
      if (row.testStatusName === "합격") existing.qcPassCount += 1;
    }
  }

  const workCenterSummaries: ErpWorkCenterOperSummaryDto[] = Array.from(
    wcMap.values()
  )
    .map(({ items, ...rest }) => ({
      ...rest,
      avgShiftOperRate:
        rest.reportCount > 0
          ? (rest.sumWorkHour / (rest.reportCount * 8)) * 100
          : 0,
      avgOrderAchieveRate:
        rest.sumOrderQty > 0 ? (rest.sumOkQty / rest.sumOrderQty) * 100 : 0,
      avgQtyPerWorkHour:
        rest.sumWorkHour > 0 ? rest.sumOkQty / rest.sumWorkHour : 0,
      avgQtyPerProcHour:
        rest.sumProcHour > 0 ? rest.sumOkQty / rest.sumProcHour : 0,
    }))
    .sort((a, b) => b.sumWorkHour - a.sumWorkHour);

  const totalSummary: StdCost0016TotalSummaryDto = {
    totalRows: rows.length,
    distinctWorkOrders: distinctWoSet.size,
    distinctItems: distinctItemSet.size,
    distinctWorkCenters: distinctWcSet.size,
    sumOrderQty,
    sumProdQty,
    sumOkQty,
    sumBadQty,
    sumWorkHour,
    sumProcHour,
    sumWorkerQty,
    avgShiftOperRate:
      rows.length > 0 ? (sumWorkHour / (rows.length * 8)) * 100 : 0,
    avgOrderAchieveRate: sumOrderQty > 0 ? (sumOkQty / sumOrderQty) * 100 : 0,
    avgQtyPerWorkHour: sumWorkHour > 0 ? sumOkQty / sumWorkHour : 0,
    completedCount,
    qcPassCount,
    matInputCount,
    goodInCount,
  };

  return {
    versions,
    selectedVersionCode,
    filters: {
      factUnit,
      deptName,
      empName,
      workDateFr: formatErpDate(workDateFr),
      workDateTo: formatErpDate(workDateTo),
      workType,
      workOrderNo,
      isJobOrderEnd,
      goodItemName,
      goodItemNo,
      realLotNo,
      goodItemSClassName,
      assyItemName,
      assyItemNo,
      procName,
      workCenterName,
    },
    factUnitOptions: [
      { value: "", label: "전체 사업장" },
      { value: "1", label: "안산공장" },
      { value: "2", label: "진천공장" },
      { value: "3", label: "영등포지점" },
    ],
    workTypeOptions: [
      { value: "", label: "전체 작업구분" },
      { value: "6041001", label: "생산계획" },
      { value: "6041002", label: "추가작업" },
      { value: "6041003", label: "재작업" },
      { value: "6041004", label: "해체작업" },
      { value: "6041005", label: "Lot전용" },
      { value: "6041007", label: "생산지시" },
    ],
    sClassOptions: Array.from(sClassSet).sort(),
    rows,
    workCenterSummaries,
    totalSummary,
    executedMainSp: `EXEC dbo.duksan_SPDSFCWorkReportQuery @WorkingTag=N'S', @ServiceSeq=6283, @PgmSeq=93520042 (FactUnit=${factUnit || "전체"}, WorkDate=${workDateFr}~${workDateTo})`,
    executedStatusSp: `EXEC dbo._SPDSFCWorkReportPharmQueryStatus2 @WorkingTag=N'S', @ServiceSeq=6283, @PgmSeq=93520042 (${rawMainRows.length}건 상태매핑)`,
  };
}

export async function syncErpOperationRateToStdCost(input: {
  versionCode: string;
  items: {
    goodItemSeq: number;
    goodItemNo: string;
    goodItemName: string;
    goodItemSpec: string;
    prodUnitName: string;
    procName: string;
    workCenterSeq: number;
    workCenterName: string;
    okQty: number;
    workHour: number;
    procHour: number;
    workerQty: number;
  }[];
}) {
  const { db, actor } = await resolveStdCostContext();
  const versionCode = (input.versionCode ?? "").trim();
  if (!versionCode) {
    throw new Error("표준원가 버전을 선택해주세요.");
  }
  if (!input.items || input.items.length === 0) {
    throw new Error("반영할 생산 가동율/작업시간 대상 건을 선택해주세요.");
  }

  // Group by GoodItemNo + ProcName to compute weighted average unit work hours
  const grouped = new Map<
    string,
    {
      goodItemSeq: number;
      goodItemNo: string;
      goodItemName: string;
      goodItemSpec: string;
      prodUnitName: string;
      procName: string;
      workCenterSeq: number;
      workCenterName: string;
      sumOkQty: number;
      sumWorkHour: number;
      sumProcHour: number;
      sumWorkerQty: number;
      count: number;
    }
  >();

  for (const it of input.items) {
    if (!it.goodItemNo || it.okQty <= 0) continue;
    const key = `${it.goodItemNo}__${it.procName || "포장"}`;
    const cur = grouped.get(key);
    if (!cur) {
      grouped.set(key, {
        goodItemSeq: it.goodItemSeq,
        goodItemNo: it.goodItemNo,
        goodItemName: it.goodItemName,
        goodItemSpec: it.goodItemSpec,
        prodUnitName: it.prodUnitName || "EA",
        procName: it.procName || "포장",
        workCenterSeq: it.workCenterSeq,
        workCenterName: it.workCenterName || "안산생산",
        sumOkQty: it.okQty,
        sumWorkHour: it.workHour,
        sumProcHour: it.procHour,
        sumWorkerQty: it.workerQty,
        count: 1,
      });
    } else {
      cur.sumOkQty += it.okQty;
      cur.sumWorkHour += it.workHour;
      cur.sumProcHour += it.procHour;
      cur.sumWorkerQty += it.workerQty;
      cur.count += 1;
    }
  }

  let updatedRoutings = 0;

  for (const g of grouped.values()) {
    const unitProcHour = g.sumOkQty > 0 ? g.sumProcHour / g.sumOkQty : 0;
    const unitWorkHour = g.sumOkQty > 0 ? g.sumWorkHour / g.sumOkQty : 0;
    const stdWorkHours = Number(
      (unitProcHour > 0 ? unitProcHour : unitWorkHour).toFixed(6)
    );
    const workCenterCode =
      g.workCenterSeq > 0 ? `WC_${g.workCenterSeq}` : "WC_PKG_01";
    const wcId = `WC_${versionCode}_${workCenterCode}`.slice(0, 60);
    const wcRemark = `ERP 생산가동율 조회(${g.count}건, 작업시간 ${g.sumWorkHour.toFixed(1)}h / 공수 ${g.sumProcHour.toFixed(1)}MH)`;

    // 1. Ensure WorkCenter Rate exists in DuksanBI_StdCostCenterRate
    await db.$executeRaw`
      MERGE dbo.DuksanBI_StdCostCenterRate AS target
      USING (SELECT ${versionCode} AS versionCode, ${workCenterCode} AS workCenterCode) AS source
      ON target.versionCode = source.versionCode AND target.workCenterCode = source.workCenterCode
      WHEN MATCHED THEN
        UPDATE SET
          workCenterName = ${g.workCenterName || workCenterCode},
          remark = ${wcRemark},
          updatedAt = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (
          id, versionCode, workCenterCode, workCenterName, timeUnit,
          directLaborRate, varOverheadRate, fixOverheadRate, stdMonthlyHours,
          remark, updatedAt
        )
        VALUES (
          ${wcId}, ${versionCode}, ${workCenterCode}, ${g.workCenterName || workCenterCode}, 'MH',
          36000, 25000, 34000, 1600,
          ${wcRemark}, GETDATE()
        );
    `;

    // 2. Ensure Product exists in DuksanBI_StdMaterialPrice
    const mpId = `MP_${versionCode}_${g.goodItemNo}`.slice(0, 60);
    await db.$executeRaw`
      MERGE dbo.DuksanBI_StdMaterialPrice AS target
      USING (SELECT ${versionCode} AS versionCode, ${g.goodItemNo} AS itemCode) AS source
      ON target.versionCode = source.versionCode AND target.itemCode = source.itemCode
      WHEN NOT MATCHED THEN
        INSERT (
          id, versionCode, itemCode, itemName, itemType, spec, unit,
          currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw,
          vendorName, remark, updatedAt
        )
        VALUES (
          ${mpId}, ${versionCode}, ${g.goodItemNo}, ${g.goodItemName}, 'FIN', ${g.goodItemSpec || null}, ${g.prodUnitName || "EA"},
          'KRW', 0, 1, 0, 0,
          ${`자체생산(${g.procName})`}, ${wcRemark}, GETDATE()
        );
    `;

    // 3. Update or Insert Routing in DuksanBI_StdBomRouting
    const bomId = `BOM_${versionCode}_${g.goodItemNo}_OPER`.slice(0, 60);
    const bomRemark = `ERP 가동율 실적반영 (양품합:${g.sumOkQty.toLocaleString()}, 공수합:${g.sumProcHour.toFixed(1)}MH, 작업시간:${g.sumWorkHour.toFixed(1)}H)`;
    await db.$executeRaw`
      MERGE dbo.DuksanBI_StdBomRouting AS target
      USING (SELECT ${versionCode} AS versionCode, ${g.goodItemNo} AS parentItemCode) AS source
      ON target.versionCode = source.versionCode AND target.parentItemCode = source.parentItemCode AND target.seqNo = 1
      WHEN MATCHED THEN
        UPDATE SET
          workCenterCode = ${workCenterCode},
          stdWorkHours = ${stdWorkHours},
          remark = ${bomRemark},
          updatedAt = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (
          id, versionCode, parentItemCode, childItemCode, seqNo,
          netQty, lossRate, yieldRate, stdInputQty,
          workCenterCode, stdWorkHours, isOutsourced, outsourceVendor, outsourceUnitCost,
          remark, updatedAt
        )
        VALUES (
          ${bomId}, ${versionCode}, ${g.goodItemNo}, 'SM-BOX-002', 1,
          1.0, 0.0, 100.0, 1.0,
          ${workCenterCode}, ${stdWorkHours}, 0, NULL, 0,
          ${bomRemark}, GETDATE()
        );
    `;
    updatedRoutings++;
  }

  await db.$executeRaw`
    EXEC dbo.DuksanBI_SP_STDCOST_ROLLUP_BATCH
      @VersionCode = ${versionCode},
      @ExecutedBy = ${actor};
  `;

  revalidatePath("/user-dashboard");
  return {
    success: true,
    updatedRoutings,
    message: `ERP 생산 가동율/작업시간 실적 ${updatedRoutings}개 품목 공정을 [${versionCode}] 표준원가 라우팅에 반영하고 원가 롤업을 완료했습니다.`,
  };
}
