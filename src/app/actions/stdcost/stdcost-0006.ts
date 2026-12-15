"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { requireStdCostMenuAccess } from "@/lib/stdcost-auth";
import { ensureStdCostInfrastructure } from "./stdcost-setup";
import type { StdCostVersionDto } from "./stdcost-0001";

async function resolveStdCostContext() {
  // 유효한 로그인 세션이 없으면 즉시 거부 (default DB / "ADMIN" 대체 실행 금지)
  const user = await requireStdCostMenuAccess("STDCOST_0006");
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

export interface ErpDelvInBuyingRowDTO {
  rowKey: string;
  buyingAccSeq: number;
  bizUnitName: string;
  factUnitName: string;
  custSeq: number;
  custName: string;
  custNo: string;
  delvInDate: string; // YYYY-MM-DD
  buyingAccDate: string; // YYYY-MM-DD
  delvInNo: string;
  poNo: string;
  assetName: string;
  mappedStdItemType: "RAW" | "SUB" | "HALF" | "FIN";
  itemLClassName: string;
  itemMClassName: string;
  itemSClassName: string;
  accName: string;
  itemSeq: number;
  itemName: string;
  itemNo: string;
  spec: string;
  unitName: string;
  currName: string;
  exRate: number;
  price: number; // 구매(외화/기준)단가
  domPrice: number; // 원화환산단가
  qty: number;
  priceQty: number;
  priceUnitName: string;
  curAmt: number;
  curVat: number;
  totCurAmt: number;
  domAmt: number; // 원화금액계
  domVat: number; // 원화부가세계
  totDomAmt: number; // 원화총액
  whName: string;
  deptName: string;
  empName: string;
  poEmpName: string;
  smImpTypeName: string; // 내외자구분 (내수/수입)
  sourceTypeName: string; // 원천구분 (구매/외주)
  cctrName: string;
  poReqCctrName: string;
  umCostTypeName: string;
  slipId: string;
  remark: string;
  isRegisteredInStdCost: boolean;
  stdUnitPriceKrw: number | null;
}

export interface ErpItemPurchasePriceSummaryDTO {
  itemNo: string;
  itemName: string;
  spec: string;
  unitName: string;
  assetName: string;
  mappedStdItemType: "RAW" | "SUB" | "HALF" | "FIN";
  accName: string;
  itemLClassName: string;
  itemMClassName: string;
  receiptCount: number;
  totalQty: number;
  totalDomAmt: number;
  weightedAvgPriceKrw: number;
  latestPriceKrw: number;
  latestForeignPrice: number;
  latestCurrName: string;
  latestExRate: number;
  latestDelvInDate: string;
  latestCustName: string;
  minPriceKrw: number;
  maxPriceKrw: number;
  isRegisteredInStdCost: boolean;
  stdUnitPriceKrw: number | null;
}

export interface StdCost0006QueryParams {
  versionCode?: string;
  dateFr?: string; // YYYY-MM-DD or YYYYMMDD
  dateTo?: string; // YYYY-MM-DD or YYYYMMDD
  factUnitFilter?: string;
  assetFilter?: string;
  accFilter?: string;
  keyword?: string;
  metaOnly?: boolean;
}

export interface StdCost0006DataResponse {
  versions: StdCostVersionDto[];
  activeVersion: StdCostVersionDto | null;
  dateFr: string; // YYYY-MM-DD
  dateTo: string; // YYYY-MM-DD
  factUnitOptions: string[];
  assetOptions: string[];
  accOptions: string[];
  totals: {
    rowCount: number;
    uniqueItemCount: number;
    sumDomAmt: number;
    sumDomVat: number;
    sumTotDomAmt: number;
  };
  rows: ErpDelvInBuyingRowDTO[];
  itemSummaries: ErpItemPurchasePriceSummaryDTO[];
}

function mapAssetAndAccToStdType(
  assetName: string,
  accName: string
): "RAW" | "SUB" | "HALF" | "FIN" {
  const a = (assetName || "").trim();
  const acc = (accName || "").trim();
  if (a.includes("원자재") || acc.includes("원재료")) return "RAW";
  if (a.includes("부자재") || a.includes("용기") || acc.includes("부재료")) return "SUB";
  if (a.includes("반제품")) return "HALF";
  if (a.includes("제품") || a.includes("상품") || acc.includes("상품")) return "FIN";
  return "RAW";
}

export async function getStdCost0006Data(
  params?: StdCost0006QueryParams
): Promise<StdCost0006DataResponse> {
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
  const dateFr8 = normalizeYmd8(params?.dateFr, "20261101");
  const dateTo8 = normalizeYmd8(params?.dateTo, "20261106");

  if (params?.metaOnly) {
    return {
      versions,
      activeVersion,
      dateFr: formatYmdHyphen(dateFr8),
      dateTo: formatYmdHyphen(dateTo8),
      factUnitOptions: [],
      assetOptions: [],
      accOptions: [],
      totals: {
        rowCount: 0,
        uniqueItemCount: 0,
        sumDomAmt: 0,
        sumDomVat: 0,
        sumTotDomAmt: 0,
      },
      rows: [],
      itemSummaries: [],
    };
  }

  // 현재 표준원가 버전의 품목별 표준단가 맵 조회
  const stdPriceRows = await db.$queryRaw<
    Array<{ itemCode: string; stdUnitPriceKrw: number }>
  >`
    SELECT itemCode, stdUnitPriceKrw
    FROM dbo.DuksanPortal_StdMaterialPrice
    WHERE versionCode = ${versionCode}
  `;
  const stdPriceMap = new Map<string, number>();
  for (const r of stdPriceRows) {
    stdPriceMap.set(String(r.itemCode).trim().toUpperCase(), Number(r.stdUnitPriceKrw));
  }

  // ERP 저장 프로시저 _SPUDelvInBuyingAccQuery 호출용 XML 구성
  const xmlDoc = `<ROOT>
  <DataBlock2>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock2</TABLE_NAME>
    <IsChangedMst>0</IsChangedMst>
    <IsPJTPur />
    <BizUnit />
    <FactUnit />
    <DateFr>${dateFr8}</DateFr>
    <DateTo>${dateTo8}</DateTo>
    <SMSourceType />
    <DeptSeq />
    <EmpSeq />
    <SMImpType />
    <IsSlip />
    <CustSeq />
    <CustNo />
    <DelvInNo />
    <DelvMngNo />
    <PONo />
    <PODeptSeq />
    <POEmpSeq />
    <PJTName />
    <PJTNo />
    <MakerSeq />
    <OrderTypeSeq />
    <OrderType />
    <TopItemName />
    <TopItemNo />
    <DelvCustSeq />
    <DelvNo />
    <Spec />
    <EvidSeq />
    <WorkOrderNo />
    <ItemLClass />
    <ItemMClass />
    <WHSeq />
    <ItemSeq />
    <ItemName />
    <AssetSeq />
    <SlipId />
  </DataBlock2>
</ROOT>`;

  const spRows = await db.$queryRaw<any[]>`
    EXEC dbo._SPUDelvInBuyingAccQuery
      @xmlDocument = ${xmlDoc},
      @xmlFlags = 2,
      @ServiceSeq = 3528,
      @WorkingTag = N'',
      @CompanySeq = 1,
      @LanguageSeq = 1,
      @UserSeq = 260,
      @PgmSeq = 4012
  `;

  const factSet = new Set<string>();
  const assetSet = new Set<string>();
  const accSet = new Set<string>();

  const allMappedRows: ErpDelvInBuyingRowDTO[] = spRows.map((r, idx) => {
    const factUnitName = String(r.FactUnitName || "").trim();
    const assetName = String(r.AssetName || "").trim();
    const accName = String(r.AccName || "").trim();
    const itemNo = String(r.ItemNo || "").trim();
    const upperNo = itemNo.toUpperCase();

    if (factUnitName) factSet.add(factUnitName);
    if (assetName) assetSet.add(assetName);
    if (accName) accSet.add(accName);

    const hasStd = stdPriceMap.has(upperNo);
    const stdPrice = hasStd ? stdPriceMap.get(upperNo)! : null;

    return {
      rowKey: `${r.BuyingAccSeq || idx}_${r.SourceSeq || 0}_${r.SourceSerl || idx}`,
      buyingAccSeq: Number(r.BuyingAccSeq || 0),
      bizUnitName: String(r.BizUnitName || "").trim(),
      factUnitName,
      custSeq: Number(r.CustSeq || 0),
      custName: String(r.CustName || "").trim(),
      custNo: String(r.CustNo || "").trim(),
      delvInDate: formatYmdHyphen(r.DelvInDate),
      buyingAccDate: formatYmdHyphen(r.BuyingAccDate),
      delvInNo: String(r.DelvInNo || "").trim(),
      poNo: String(r.PONo || "").trim(),
      assetName,
      mappedStdItemType: mapAssetAndAccToStdType(assetName, accName),
      itemLClassName: String(r.ItemLClassName || "").trim(),
      itemMClassName: String(r.ItemMClassName || "").trim(),
      itemSClassName: String(r.ItemSClassName || "").trim(),
      accName,
      itemSeq: Number(r.ItemSeq || 0),
      itemName: String(r.ItemName || "").trim(),
      itemNo,
      spec: String(r.Spec || "").trim(),
      unitName: String(r.UnitName || "KG").trim(),
      currName: String(r.CurrName || "KRW").trim(),
      exRate: Number(r.ExRate || 1),
      price: Number(r.Price || 0),
      domPrice: Number(r.DomPrice || 0),
      qty: Number(r.Qty || 0),
      priceQty: Number(r.PriceQty || 0),
      priceUnitName: String(r.PriceUnitName || "").trim(),
      curAmt: Number(r.CurAmt || 0),
      curVat: Number(r.CurVAT || 0),
      totCurAmt: Number(r.TotCurAmt || 0),
      domAmt: Number(r.DomAmt || 0),
      domVat: Number(r.DomVAT || 0),
      totDomAmt: Number(r.TotDomAmt || 0),
      whName: String(r.WHName || "").trim(),
      deptName: String(r.DeptName || "").trim(),
      empName: String(r.EmpName || "").trim(),
      poEmpName: String(r.POEmpName || "").trim(),
      smImpTypeName: String(r.SMImpTypeName || "").trim(),
      sourceTypeName: String(r.SourceTypeName || "").trim(),
      cctrName: String(r.CCtrName || "").trim(),
      poReqCctrName: String(r.POReqCCtrName || "").trim(),
      umCostTypeName: String(r.UMCostTypeName || "").trim(),
      slipId: String(r.SlipId || "").trim(),
      remark: String(r.Remark || "").trim(),
      isRegisteredInStdCost: hasStd,
      stdUnitPriceKrw: stdPrice,
    };
  });

  // 클라이언트/서버 필터링 적용
  const factFilter = params?.factUnitFilter || "ALL";
  const assetFilter = params?.assetFilter || "ALL";
  const accFilter = params?.accFilter || "ALL";
  const kw = (params?.keyword || "").trim().toLowerCase();

  const filteredRows = allMappedRows.filter((row) => {
    if (factFilter !== "ALL" && row.factUnitName !== factFilter) return false;
    if (assetFilter !== "ALL" && row.assetName !== assetFilter) return false;
    if (accFilter !== "ALL" && row.accName !== accFilter) return false;
    if (!kw) return true;
    return (
      row.itemNo.toLowerCase().includes(kw) ||
      row.itemName.toLowerCase().includes(kw) ||
      row.spec.toLowerCase().includes(kw) ||
      row.custName.toLowerCase().includes(kw) ||
      row.custNo.toLowerCase().includes(kw) ||
      row.delvInNo.toLowerCase().includes(kw) ||
      row.poNo.toLowerCase().includes(kw) ||
      row.empName.toLowerCase().includes(kw) ||
      row.poEmpName.toLowerCase().includes(kw)
    );
  });

  // 품목(ItemNo) 기준 구매단가 집계 (가중평균단가, 최근단가, 최저/최고단가)
  const groupMap = new Map<string, ErpDelvInBuyingRowDTO[]>();
  for (const r of filteredRows) {
    if (!r.itemNo) continue;
    const list = groupMap.get(r.itemNo) || [];
    list.push(r);
    groupMap.set(r.itemNo, list);
  }

  const itemSummaries: ErpItemPurchasePriceSummaryDTO[] = [];
  for (const [itemNo, list] of groupMap.entries()) {
    // 최근 입고일 순 정렬
    const sorted = [...list].sort((a, b) =>
      b.delvInDate.localeCompare(a.delvInDate)
    );
    const latest = sorted[0];
    const totalQty = list.reduce((acc, x) => acc + x.qty, 0);
    const totalDomAmt = list.reduce((acc, x) => acc + x.domAmt, 0);
    const weightedAvgPriceKrw =
      totalQty > 0
        ? Math.round((totalDomAmt / totalQty) * 100) / 100
        : latest.domPrice;
    const prices = list.map((x) => x.domPrice).filter((p) => p > 0);
    const minPriceKrw = prices.length > 0 ? Math.min(...prices) : latest.domPrice;
    const maxPriceKrw = prices.length > 0 ? Math.max(...prices) : latest.domPrice;

    itemSummaries.push({
      itemNo,
      itemName: latest.itemName,
      spec: latest.spec,
      unitName: latest.unitName,
      assetName: latest.assetName,
      mappedStdItemType: latest.mappedStdItemType,
      accName: latest.accName,
      itemLClassName: latest.itemLClassName,
      itemMClassName: latest.itemMClassName,
      receiptCount: list.length,
      totalQty,
      totalDomAmt,
      weightedAvgPriceKrw,
      latestPriceKrw: latest.domPrice,
      latestForeignPrice: latest.price,
      latestCurrName: latest.currName || "KRW",
      latestExRate: latest.exRate || 1,
      latestDelvInDate: latest.delvInDate,
      latestCustName: latest.custName,
      minPriceKrw,
      maxPriceKrw,
      isRegisteredInStdCost: latest.isRegisteredInStdCost,
      stdUnitPriceKrw: latest.stdUnitPriceKrw,
    });
  }

  itemSummaries.sort((a, b) => b.totalDomAmt - a.totalDomAmt);

  const sumDomAmt = filteredRows.reduce((acc, r) => acc + r.domAmt, 0);
  const sumDomVat = filteredRows.reduce((acc, r) => acc + r.domVat, 0);
  const sumTotDomAmt = filteredRows.reduce((acc, r) => acc + r.totDomAmt, 0);

  return {
    versions,
    activeVersion,
    dateFr: formatYmdHyphen(dateFr8),
    dateTo: formatYmdHyphen(dateTo8),
    factUnitOptions: Array.from(factSet).sort(),
    assetOptions: Array.from(assetSet).sort(),
    accOptions: Array.from(accSet).sort(),
    totals: {
      rowCount: filteredRows.length,
      uniqueItemCount: itemSummaries.length,
      sumDomAmt,
      sumDomVat,
      sumTotDomAmt,
    },
    rows: filteredRows,
    itemSummaries,
  };
}

/**
 * ERP 구매외주 입고정산 실적에서 선택한 품목 및 구매단가를
 * 지정된 표준원가 버전(DuksanPortal_StdMaterialPrice)에 일괄 등록/업데이트
 */
export async function applyErpPurchasePricesToStdCostVersion(params: {
  versionCode: string;
  items: Array<{
    itemNo: string;
    itemName: string;
    mappedStdItemType: "RAW" | "SUB" | "HALF" | "FIN";
    spec: string;
    unitName: string;
    currName: string;
    foreignUnitPrice: number;
    exchangeRate: number;
    stdUnitPriceKrw: number;
    vendorName: string;
    remark: string;
  }>;
}): Promise<{ success: boolean; appliedCount: number; error?: string }> {
  const { db } = await resolveStdCostContext();

  try {
    const verRows = await db.$queryRaw<any[]>`
      SELECT versionCode, status FROM dbo.DuksanPortal_StdCostVersion WHERE versionCode = ${params.versionCode}
    `;
    const version = verRows[0];
    if (!version) {
      return { success: false, appliedCount: 0, error: "버전 정보를 찾을 수 없습니다." };
    }
    if (version.status === "CONFIRMED") {
      return {
        success: false,
        appliedCount: 0,
        error: "확정 마감된 버전에는 단가를 반영할 수 없습니다.",
      };
    }

    let appliedCount = 0;

    for (const it of params.items) {
      const itemCode = it.itemNo.trim().toUpperCase();
      const itemName = it.itemName.trim();
      if (!itemCode || !itemName) continue;

      const itemType = it.mappedStdItemType || "RAW";
      const spec = it.spec?.trim() || null;
      const unit = (it.unitName || "KG").trim().toUpperCase();
      const currency = (it.currName || "KRW").trim().toUpperCase();
      const foreignUnitPrice = Number(it.foreignUnitPrice) || 0;
      const exchangeRate = Number(it.exchangeRate) || 1;
      const stdUnitPriceKrw = Number(it.stdUnitPriceKrw) || 0;
      const vendorName = it.vendorName?.trim() || null;
      const remark = it.remark?.trim() || "ERP 구매입고정산 단가 반영";

      const mpId = `MP_${params.versionCode}_${itemCode}`;
      const rollId = `ROLL_${params.versionCode}_${itemCode}`;

      await db.$executeRaw`
        IF EXISTS (
          SELECT 1 FROM dbo.DuksanPortal_StdMaterialPrice
          WHERE versionCode = ${params.versionCode} AND itemCode = ${itemCode}
        )
        BEGIN
          UPDATE dbo.DuksanPortal_StdMaterialPrice
          SET
            itemName = ${itemName},
            itemType = ${itemType},
            spec = COALESCE(${spec}, spec),
            unit = ${unit},
            currency = ${currency},
            foreignUnitPrice = ${foreignUnitPrice},
            exchangeRate = ${exchangeRate},
            stdUnitPriceKrw = ${stdUnitPriceKrw},
            vendorName = COALESCE(${vendorName}, vendorName),
            remark = ${remark},
            updatedAt = GETDATE()
          WHERE versionCode = ${params.versionCode} AND itemCode = ${itemCode};
        END
        ELSE
        BEGIN
          INSERT INTO dbo.DuksanPortal_StdMaterialPrice (
            id, versionCode, itemCode, itemName, itemType, spec, unit,
            currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw,
            vendorName, remark, updatedAt
          )
          VALUES (
            ${mpId}, ${params.versionCode}, ${itemCode}, ${itemName}, ${itemType}, ${spec}, ${unit},
            ${currency}, ${foreignUnitPrice}, ${exchangeRate}, 0, ${stdUnitPriceKrw},
            ${vendorName}, ${remark}, GETDATE()
          );
        END
      `;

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
            ${stdUnitPriceKrw}, 0, 0, 0, 0,
            ${stdUnitPriceKrw}, 0, 0, 0, 0,
            ${stdUnitPriceKrw}, GETDATE()
          );
        END
      `;

      appliedCount++;
    }

    revalidatePath("/user-dashboard");
    return { success: true, appliedCount };
  } catch (err) {
    console.error("applyErpPurchasePricesToStdCostVersion failed:", err);
    return {
      success: false,
      appliedCount: 0,
      error:
        err instanceof Error
          ? err.message
          : "ERP 구매단가 표준원가 반영 중 오류가 발생했습니다.",
    };
  }
}

