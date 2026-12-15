"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { requireStdCostMenuAccess } from "@/lib/stdcost-auth";
import { ensureStdCostInfrastructure } from "./stdcost-setup";
import type { StdCostVersionDto } from "./stdcost-0001";

async function resolveStdCostContext() {
  // 유효한 로그인 세션이 없으면 즉시 거부 (default DB / "ADMIN" 대체 실행 금지)
  const user = await requireStdCostMenuAccess("STDCOST_0007");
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

function normalizeYmd8(dateStr: string | undefined, fallback: string): string {
  const cleaned = String(dateStr || "")
    .replace(/[^0-9]/g, "")
    .trim();
  return cleaned.length === 8 ? cleaned : fallback;
}

function mapAssetToStdType(
  assetSeq: number,
  assetName: string
): "RAW" | "SUB" | "HALF" | "FIN" {
  const a = (assetName || "").trim();
  if (assetSeq === 6 || a.includes("원자재") || a.includes("원재료")) return "RAW";
  if (assetSeq === 7 || assetSeq === 10 || a.includes("부자재") || a.includes("용기")) {
    return "SUB";
  }
  if (assetSeq === 4 || a.includes("반제품")) return "HALF";
  if (assetSeq === 2 || assetSeq === 1 || a.includes("제품") || a.includes("상품")) {
    return "FIN";
  }
  return "RAW";
}

export interface ErpProdMatInputRowDTO {
  rowKey: string;
  idxNo: number;
  factUnit: number;
  workOrderNo: string;
  inputDate: string; // YYYY-MM-DD
  deptName: string;
  workCenterName: string;
  cctrSeq: number;
  cctrName: string;
  procName: string;
  itemBomRev: string;
  procRev: string;
  prodPlanNo: string;
  workTypeName: string;
  isOspName: string;
  custName: string;
  // 생산품(모품목) 정보
  goodItemNo: string;
  goodItemName: string;
  goodItemSpec: string;
  rRealLotNo: string; // 생산품 LOT
  prodQty: number;
  okQty: number;
  badQty: number;
  // 투입자재(자품목) 정보
  matItemSeq: number;
  matItemNo: string;
  matItemName: string;
  matItemSpec: string;
  matUnitName: string;
  stdUnitName: string;
  assetSeq: number;
  assetName: string;
  mappedMatStdType: "RAW" | "SUB" | "HALF" | "FIN";
  realLotNo: string; // 투입자재 LOT
  matNeedQty: number; // 소요량
  qty: number; // 실제투입수량
  stdUnitQty: number;
  matNeedBalance: number; // 소요량차이
  balance: number;
  price: number;
  amt: number;
  workReportSeq: number;
  itemSerl: number;
  isHarm: string;
  remark: string;
  // 표준원가 연동 상태
  isGoodRegisteredInStd: boolean;
  isMatRegisteredInStd: boolean;
  isBomRegisteredInStd: boolean;
  stdBomNetQty: number | null;
}

export interface ErpProdBomSummaryDTO {
  summaryKey: string; // `${goodItemNo}__${matItemNo}`
  goodItemNo: string;
  goodItemName: string;
  goodItemSpec: string;
  matItemNo: string;
  matItemName: string;
  matItemSpec: string;
  matUnitName: string;
  assetName: string;
  mappedMatStdType: "RAW" | "SUB" | "HALF" | "FIN";
  procName: string;
  workCenterName: string;
  cctrSeq: number;
  cctrName: string;
  workOrderCount: number;
  totalProdOkQty: number;
  totalMatNeedQty: number;
  totalMatInputQty: number;
  avgPlannedUnitQty: number; // 단위당 계획소요량 (총소요량 / 총양품수량)
  avgActualUnitQty: number; // 단위당 실제투입량 (총투입량 / 총양품수량)
  lossVariancePct: number; // 소요량 대비 과부족율(%)
  isGoodRegisteredInStd: boolean;
  isMatRegisteredInStd: boolean;
  isBomRegisteredInStd: boolean;
  stdBomNetQty: number | null;
}

export interface StdCost0007QueryParams {
  versionCode?: string;
  factUnit?: string; // "1", "2", or "" (ALL)
  inputDateFr?: string; // YYYY-MM-DD or YYYYMMDD
  inputDateTo?: string; // YYYY-MM-DD or YYYYMMDD
  deptFilter?: string;
  procFilter?: string;
  assetFilter?: string;
  isHarm?: "0" | "1";
  keyword?: string;
  metaOnly?: boolean;
}

export interface StdCost0007DataResponse {
  versions: StdCostVersionDto[];
  activeVersion: StdCostVersionDto | null;
  inputDateFr: string;
  inputDateTo: string;
  deptOptions: string[];
  procOptions: string[];
  assetOptions: string[];
  totals: {
    rowCount: number;
    uniqueWorkOrderCount: number;
    uniqueGoodItemCount: number;
    uniqueMatItemCount: number;
    sumProdOkQty: number;
    sumMatNeedQty: number;
    sumMatInputQty: number;
  };
  rows: ErpProdMatInputRowDTO[];
  bomSummaries: ErpProdBomSummaryDTO[];
}

export async function getStdCost0007Data(
  params?: StdCost0007QueryParams
): Promise<StdCost0007DataResponse> {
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
  const dateFr8 = normalizeYmd8(params?.inputDateFr, "20261101");
  const dateTo8 = normalizeYmd8(params?.inputDateTo, "20261106");

  if (params?.metaOnly) {
    return {
      versions,
      activeVersion,
      inputDateFr: formatYmdHyphen(dateFr8),
      inputDateTo: formatYmdHyphen(dateTo8),
      deptOptions: [],
      procOptions: [],
      assetOptions: [],
      totals: {
        rowCount: 0,
        uniqueWorkOrderCount: 0,
        uniqueGoodItemCount: 0,
        uniqueMatItemCount: 0,
        sumProdOkQty: 0,
        sumMatNeedQty: 0,
        sumMatInputQty: 0,
      },
      rows: [],
      bomSummaries: [],
    };
  }

  // 현재 표준원가 버전의 품목 및 BOM 등록 현황 조회
  const [stdItemsRaw, stdBomsRaw] = await Promise.all([
    db.$queryRaw<Array<{ itemCode: string }>>`
      SELECT itemCode
      FROM dbo.DuksanPortal_StdMaterialPrice
      WHERE versionCode = ${versionCode}
    `,
    db.$queryRaw<Array<{ parentItemCode: string; childItemCode: string; netQty: number }>>`
      SELECT parentItemCode, childItemCode, netQty
      FROM dbo.DuksanPortal_StdBomRouting
      WHERE versionCode = ${versionCode}
    `,
  ]);

  const stdItemSet = new Set<string>(
    stdItemsRaw.map((r) => String(r.itemCode || "").trim().toUpperCase())
  );
  const stdBomMap = new Map<string, number>();
  for (const b of stdBomsRaw) {
    const key = `${String(b.parentItemCode || "").trim().toUpperCase()}__${String(
      b.childItemCode || ""
    )
      .trim()
      .toUpperCase()}`;
    stdBomMap.set(key, Number(b.netQty || 0));
  }

  const factUnitXml =
    params?.factUnit && params.factUnit !== "ALL"
      ? `<FactUnit>${params.factUnit}</FactUnit>`
      : `<FactUnit />`;
  const isHarmVal = params?.isHarm === "1" ? "1" : "0";

  const xmlDoc = `<ROOT>
  <DataBlock1>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock1</TABLE_NAME>
    <IsChangedMst>0</IsChangedMst>
    <PJTTypeSeq />
    <PJTTypeName />
    <PJTName />
    <PJTNo />
    ${factUnitXml}
    <InputDate>${dateFr8}</InputDate>
    <InputDateTo>${dateTo8}</InputDateTo>
    <DeptSeq />
    <DeptName />
    <WorkCenterName />
    <GoodItemName />
    <GoodItemNo />
    <GoodItemSpec />
    <RRealLotNo />
    <MatItemName />
    <MatItemNo />
    <MatItemSpec />
    <RealLotNo />
    <ProdPlanNo />
    <WorkOrderNo />
    <ProcName />
    <IsHarm>${isHarmVal}</IsHarm>
    <CustName />
    <IsOSP />
    <AssetSeq />
    <WorkType />
  </DataBlock1>
</ROOT>`;

  const spRows = await db.$queryRaw<any[]>`
    EXEC dbo.duksan_SPDSFCMatInputListQuery
      @xmlDocument = ${xmlDoc},
      @xmlFlags = 2,
      @ServiceSeq = 93520055,
      @WorkingTag = N'',
      @CompanySeq = 1,
      @LanguageSeq = 1,
      @UserSeq = 260,
      @PgmSeq = 93520046
  `;

  const deptSet = new Set<string>();
  const procSet = new Set<string>();
  const assetSet = new Set<string>();

  const allMappedRows: ErpProdMatInputRowDTO[] = spRows.map((r, idx) => {
    const deptName = String(r.DeptName || "").trim();
    const procName = String(r.ProcName || "").trim();
    const assetName = String(r.AssetName || "").trim();
    const assetSeq = Number(r.AssetSeq || 0);
    const goodItemNo = String(r.GoodItemNo || "").trim();
    const matItemNo = String(r.MatItemNo || "").trim();

    if (deptName) deptSet.add(deptName);
    if (procName) procSet.add(procName);
    if (assetName) assetSet.add(assetName);

    const upperGood = goodItemNo.toUpperCase();
    const upperMat = matItemNo.toUpperCase();
    const bomKey = `${upperGood}__${upperMat}`;

    return {
      rowKey: `${r.WorkReportSeq || idx}_${r.ItemSerl || idx}_${idx}`,
      idxNo: Number(r.IDX_NO || idx + 1),
      factUnit: Number(r.FactUnit || 1),
      workOrderNo: String(r.WorkOrderNo || "").trim(),
      inputDate: formatYmdHyphen(r.InputDate),
      deptName,
      workCenterName: String(r.WorkCenterName || "").trim(),
      cctrSeq: Number(r.CCtrSeq || 0),
      cctrName: String(r.CCtrName || "").trim(),
      procName,
      itemBomRev: String(r.ItemBOMRev || "").trim(),
      procRev: String(r.ProcRev || "").trim(),
      prodPlanNo: String(r.ProdPlanNo || "").trim(),
      workTypeName: String(r.WorkTypeName || "").trim(),
      isOspName: String(r.IsOSPName || "사내").trim(),
      custName: String(r.CustName || "").trim(),
      goodItemNo,
      goodItemName: String(r.GoodItemName || "").trim(),
      goodItemSpec: String(r.GoodItemSpec || "").trim(),
      rRealLotNo: String(r.RRealLotNo || "").trim(),
      prodQty: Number(r.ProdQty || 0),
      okQty: Number(r.OKQty || 0),
      badQty: Number(r.BadQty || 0),
      matItemSeq: Number(r.MatItemSeq || 0),
      matItemNo,
      matItemName: String(r.MatItemName || "").trim(),
      matItemSpec: String(r.MatItemSpec || "").trim(),
      matUnitName: String(r.MatUnitName || "EA").trim(),
      stdUnitName: String(r.StdUnitName || "EA").trim(),
      assetSeq,
      assetName,
      mappedMatStdType: mapAssetToStdType(assetSeq, assetName),
      realLotNo: String(r.RealLotNo || "").trim(),
      matNeedQty: Number(r.MatNeedQty || 0),
      qty: Number(r.Qty || 0),
      stdUnitQty: Number(r.StdUnitQty || 0),
      matNeedBalance: Number(r.MatNeedBalance || 0),
      balance: Number(r.Balance || 0),
      price: Number(r.Price || 0),
      amt: Number(r.Amt || 0),
      workReportSeq: Number(r.WorkReportSeq || 0),
      itemSerl: Number(r.ItemSerl || 0),
      isHarm: String(r.IsHarm || "0").trim(),
      remark: String(r.Remark || "").trim(),
      isGoodRegisteredInStd: stdItemSet.has(upperGood),
      isMatRegisteredInStd: stdItemSet.has(upperMat),
      isBomRegisteredInStd: stdBomMap.has(bomKey),
      stdBomNetQty: stdBomMap.has(bomKey) ? stdBomMap.get(bomKey)! : null,
    };
  });

  const deptFilter = params?.deptFilter || "ALL";
  const procFilter = params?.procFilter || "ALL";
  const assetFilter = params?.assetFilter || "ALL";
  const kw = (params?.keyword || "").trim().toLowerCase();

  const filteredRows = allMappedRows.filter((row) => {
    if (deptFilter !== "ALL" && row.deptName !== deptFilter) return false;
    if (procFilter !== "ALL" && row.procName !== procFilter) return false;
    if (assetFilter !== "ALL" && row.assetName !== assetFilter) return false;
    if (!kw) return true;
    return (
      row.workOrderNo.toLowerCase().includes(kw) ||
      row.goodItemNo.toLowerCase().includes(kw) ||
      row.goodItemName.toLowerCase().includes(kw) ||
      row.goodItemSpec.toLowerCase().includes(kw) ||
      row.matItemNo.toLowerCase().includes(kw) ||
      row.matItemName.toLowerCase().includes(kw) ||
      row.matItemSpec.toLowerCase().includes(kw) ||
      row.workCenterName.toLowerCase().includes(kw) ||
      row.cctrName.toLowerCase().includes(kw) ||
      row.rRealLotNo.toLowerCase().includes(kw) ||
      row.realLotNo.toLowerCase().includes(kw)
    );
  });

  // 작업지시별 양품생산수량 합계 (동일 작업실적에 자재가 여러 줄일 때 중복 합산 방지)
  const workOrderOkQtyMap = new Map<string, number>();
  const uniqueGoodSet = new Set<string>();
  const uniqueMatSet = new Set<string>();

  for (const r of filteredRows) {
    const woKey = `${r.workReportSeq || r.workOrderNo}__${r.goodItemNo}`;
    if (!workOrderOkQtyMap.has(woKey)) {
      workOrderOkQtyMap.set(woKey, r.okQty || r.prodQty || 0);
    }
    if (r.goodItemNo) uniqueGoodSet.add(r.goodItemNo);
    if (r.matItemNo) uniqueMatSet.add(r.matItemNo);
  }

  // 모품목(GoodItemNo) + 자품목(MatItemNo) 기준 단위소요량(BOM) 집계
  const bomGroupMap = new Map<string, ErpProdMatInputRowDTO[]>();
  for (const r of filteredRows) {
    if (!r.goodItemNo || !r.matItemNo) continue;
    const key = `${r.goodItemNo}__${r.matItemNo}`;
    const list = bomGroupMap.get(key) || [];
    list.push(r);
    bomGroupMap.set(key, list);
  }

  const bomSummaries: ErpProdBomSummaryDTO[] = [];
  for (const [summaryKey, list] of bomGroupMap.entries()) {
    const first = list[0];
    // 해당 모품목+자품목 조합이 등장한 작업실적들의 양품생산수량 합산
    const woMap = new Map<string, number>();
    for (const item of list) {
      const woKey = `${item.workReportSeq || item.workOrderNo}`;
      if (!woMap.has(woKey)) {
        woMap.set(woKey, item.okQty || item.prodQty || 0);
      }
    }
    const totalProdOkQty = Array.from(woMap.values()).reduce((a, b) => a + b, 0);
    const totalMatNeedQty = list.reduce((acc, x) => acc + x.matNeedQty, 0);
    const totalMatInputQty = list.reduce((acc, x) => acc + x.qty, 0);

    const avgPlannedUnitQty =
      totalProdOkQty > 0
        ? Math.round((totalMatNeedQty / totalProdOkQty) * 1000000) / 1000000
        : totalMatNeedQty;
    const avgActualUnitQty =
      totalProdOkQty > 0
        ? Math.round((totalMatInputQty / totalProdOkQty) * 1000000) / 1000000
        : totalMatInputQty;
    const lossVariancePct =
      totalMatNeedQty > 0
        ? Math.round(((totalMatInputQty - totalMatNeedQty) / totalMatNeedQty) * 10000) / 100
        : 0;

    bomSummaries.push({
      summaryKey,
      goodItemNo: first.goodItemNo,
      goodItemName: first.goodItemName,
      goodItemSpec: first.goodItemSpec,
      matItemNo: first.matItemNo,
      matItemName: first.matItemName,
      matItemSpec: first.matItemSpec,
      matUnitName: first.matUnitName,
      assetName: first.assetName,
      mappedMatStdType: first.mappedMatStdType,
      procName: first.procName,
      workCenterName: first.workCenterName,
      cctrSeq: first.cctrSeq,
      cctrName: first.cctrName,
      workOrderCount: woMap.size,
      totalProdOkQty,
      totalMatNeedQty,
      totalMatInputQty,
      avgPlannedUnitQty,
      avgActualUnitQty,
      lossVariancePct,
      isGoodRegisteredInStd: first.isGoodRegisteredInStd,
      isMatRegisteredInStd: first.isMatRegisteredInStd,
      isBomRegisteredInStd: first.isBomRegisteredInStd,
      stdBomNetQty: first.stdBomNetQty,
    });
  }

  return {
    versions,
    activeVersion,
    inputDateFr: formatYmdHyphen(dateFr8),
    inputDateTo: formatYmdHyphen(dateTo8),
    deptOptions: Array.from(deptSet).sort(),
    procOptions: Array.from(procSet).sort(),
    assetOptions: Array.from(assetSet).sort(),
    totals: {
      rowCount: filteredRows.length,
      uniqueWorkOrderCount: workOrderOkQtyMap.size,
      uniqueGoodItemCount: uniqueGoodSet.size,
      uniqueMatItemCount: uniqueMatSet.size,
      sumProdOkQty: Array.from(workOrderOkQtyMap.values()).reduce((a, b) => a + b, 0),
      sumMatNeedQty: filteredRows.reduce((acc, r) => acc + r.matNeedQty, 0),
      sumMatInputQty: filteredRows.reduce((acc, r) => acc + r.qty, 0),
    },
    rows: filteredRows,
    bomSummaries,
  };
}

/**
 * ERP 생산실적에서 집계된 모품목/자품목/워크센터 및 단위소요량(BOM)을
 * 선택한 표준원가 버전(DuksanPortal_StdMaterialPrice, DuksanPortal_StdCostCenterRate, DuksanPortal_StdBomRouting)에 일괄 반영
 */
export async function applyErpProdBomToStdCostVersion(input: {
  versionCode: string;
  qtyBasis: "ACTUAL" | "PLANNED";
  items: Array<{
    goodItemNo: string;
    goodItemName: string;
    goodItemSpec: string;
    matItemNo: string;
    matItemName: string;
    matItemSpec: string;
    matUnitName: string;
    mappedMatStdType: "RAW" | "SUB" | "HALF" | "FIN";
    procName: string;
    workCenterName: string;
    cctrSeq: number;
    cctrName: string;
    unitNetQty: number;
  }>;
}): Promise<{
  success: boolean;
  appliedBomCount: number;
  error?: string;
}> {
  const { db } = await resolveStdCostContext();
  const ver = input.versionCode.trim();
  if (!ver || input.items.length === 0) {
    return {
      success: false,
      appliedBomCount: 0,
      error: "반영할 표준원가 버전과 생산실적 BOM 항목을 선택해 주세요.",
    };
  }

  try {
    let appliedBomCount = 0;

    for (let i = 0; i < input.items.length; i++) {
      const it = input.items[i];
      const parentCode = it.goodItemNo.trim();
      const childCode = it.matItemNo.trim();
      if (!parentCode || !childCode) continue;

      const wcCode = it.cctrSeq > 0 ? `WC_ERP_${it.cctrSeq}` : "WC_PKG_01";
      const wcName =
        (it.cctrName || it.workCenterName || it.procName || "표준생산공정").slice(0, 190);

      // 1. 워크센터(공정) 미등록 시 기본 임율로 자동 등록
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
            ${wcId}, ${ver}, ${wcCode}, ${wcName}, 'MH',
            38000, 32000, 45000, 1600, N'ERP 생산실적 워크센터 자동연동', GETDATE()
          );
        END
      `;

      // 2. 모품목(생산품) 미등록 시 품목 마스터(FIN)에 자동 등록
      const parentId = `MP_${ver}_${parentCode}`.slice(0, 95);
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
            ${parentId}, ${ver}, ${parentCode}, ${it.goodItemName.slice(0, 190)}, 'FIN',
            ${(it.goodItemSpec || "").slice(0, 190)}, 'EA',
            'KRW', 0, 1, 0, 0, N'자체생산(ERP실적연동)', N'ERP 생산실적 모품목 자동등록', GETDATE()
          );
        END
      `;

      // 3. 자품목(투입자재) 미등록 시 품목 마스터에 자동 등록
      const childId = `MP_${ver}_${childCode}`.slice(0, 95);
      await db.$executeRaw`
        IF NOT EXISTS (
          SELECT 1 FROM dbo.DuksanPortal_StdMaterialPrice
          WHERE versionCode = ${ver} AND itemCode = ${childCode}
        )
        BEGIN
          INSERT INTO dbo.DuksanPortal_StdMaterialPrice (
            id, versionCode, itemCode, itemName, itemType, spec, unit,
            currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw, vendorName, remark, updatedAt
          )
          VALUES (
            ${childId}, ${ver}, ${childCode}, ${it.matItemName.slice(0, 190)}, ${it.mappedMatStdType},
            ${(it.matItemSpec || "").slice(0, 190)}, ${(it.matUnitName || "EA").slice(0, 20)},
            'KRW', 0, 1, 0, 0, N'ERP자재연동', N'ERP 생산실적 투입자재 자동등록', GETDATE()
          );
        END
      `;

      // 4. 표준 BOM (DuksanPortal_StdBomRouting) Upsert
      const netQty = Math.max(Number(it.unitNetQty) || 1, 0.000001);
      const bomId = `BOM_${ver}_${parentCode}_${childCode}`.slice(0, 95);
      const remark = `ERP 생산실적(${
        input.qtyBasis === "ACTUAL" ? "실제투입량" : "계획소요량"
      }) 연동 (${it.procName || "공정"})`.slice(0, 290);

      await db.$executeRaw`
        MERGE dbo.DuksanPortal_StdBomRouting AS target
        USING (
          SELECT ${ver} AS versionCode, ${parentCode} AS parentItemCode, ${childCode} AS childItemCode
        ) AS src
        ON target.versionCode = src.versionCode
          AND target.parentItemCode = src.parentItemCode
          AND target.childItemCode = src.childItemCode
        WHEN MATCHED THEN
          UPDATE SET
            netQty = ${netQty},
            stdInputQty = ROUND(${netQty} * (1.0 + target.lossRate / 100.0) / NULLIF(target.yieldRate / 100.0, 0), 6),
            workCenterCode = ${wcCode},
            remark = ${remark},
            updatedAt = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (
            id, versionCode, parentItemCode, childItemCode, seqNo,
            netQty, lossRate, yieldRate, stdInputQty,
            workCenterCode, stdWorkHours, isOutsourced, outsourceVendor, outsourceUnitCost, remark, updatedAt
          )
          VALUES (
            ${bomId}, ${ver}, ${parentCode}, ${childCode}, ${i + 1},
            ${netQty}, 0.0, 100.0, ${netQty},
            ${wcCode}, 0.5, 0, NULL, 0, ${remark}, GETDATE()
          );
      `;

      appliedBomCount++;
    }

    revalidatePath("/user-dashboard/stdcost/stdcost-0001");
    revalidatePath("/user-dashboard/stdcost/stdcost-0002");
    revalidatePath("/user-dashboard/stdcost/stdcost-0007");
    return { success: true, appliedBomCount };
  } catch (err) {
    console.error("applyErpProdBomToStdCostVersion error:", err);
    return {
      success: false,
      appliedBomCount: 0,
      error: err instanceof Error ? err.message : "표준원가 BOM 반영 중 오류가 발생했습니다.",
    };
  }
}
