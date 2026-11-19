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

export interface ErpImpDelvListItemDto {
  delvSeq: number;
  delvNo: string;
  delvDate: string;
  custSeq: number;
  custName: string;
  currSeq: number;
  currName: string;
  exRate: number;
  deptSeq: number;
  deptName: string;
  empSeq: number;
  empName: string;
  delvCostSeq: number | null;
  delvCostDate: string | null;
  slipId: string;
  itemCount: number;
  firstItemNo: string;
  firstItemName: string;
  totalDomAmt: number;
  totalOkDomAmt: number;
}

export interface ErpImpDelvMasterDto {
  delvSeq: number;
  bizUnit: number;
  bizUnitName: string;
  delvDate: string;
  delvNo: string;
  custSeq: number;
  custName: string;
  empSeq: number;
  empName: string;
  deptSeq: number;
  deptName: string;
  currSeq: number;
  currName: string;
  exRate: number;
  smImpKind: number;
  smImpKindName: string;
  remark: string;
  totalDomAmt: number;
  totalOkDomAmt: number;
}

export interface ErpImpDelvSheetRowDto {
  rowNo: number;
  delvSeq: number;
  delvSerl: number;
  itemSeq: number;
  itemNo: string;
  itemName: string;
  spec: string;
  unitSeq: number;
  unitName: string;
  qty: number;
  price: number; // 외화단가
  curAmt: number; // 외화금액
  domPrice: number; // 원화단가(물품대)
  domAmt: number; // 원화금액(물품대)
  okDomAmt: number; // 원화금액(비용계산)
  landedUnitCostKrw: number; // 비용계산 반영 원화단가 (OKDomAmt / Qty)
  importExpenseAmtKrw: number; // 부대비용 배부액 (OKDomAmt - DomAmt)
  importExpenseRatePct: number; // 부대비용 가산율 ((OKDomAmt - DomAmt) / DomAmt * 100)
  stdUnitName: string;
  stdQty: number;
  accName: string;
  pjtName: string;
  pjtNo: string;
  blNo: string;
  permitNo: string;
  poNo: string;
  whName: string;
  lotNo: string;
  memo1: string;
  memo2: string;
  assetName: string;
  suggestedStdCategory: "RAW" | "SUB" | "HALF" | "FIN";
  stdRegisteredUnitPriceKrw: number | null;
  stdUnitPriceDiffKrw: number | null;
}

export interface ErpImpDelvCostDivHeaderDto {
  delvSeq: number;
  delvCostSeq: number;
  delvCostDate: string;
  remark: string;
  slipId: string;
  slipSeq: number;
  totCostAmt: number; // 비용총액(원화)
  curTimeCostAmt: number; // 금회비용총액(원화)
  goodsDomAmt: number; // 물품대 금회비용
  extraExpenseDomAmt: number; // 부대비용(관세/입항료/보관료/운송료 등) 금회비용
  extraExpenseRatePct: number; // 부대비용 가산율(%)
}

export interface ErpImpDelvCostDivItemRowDto {
  rowNo: number;
  delvCostSeq: number;
  delvSeq: number;
  delvSerl: number;
  expenseSeq: number;
  expenseSerl: number;
  umExpenseGroup: number;
  umExpenseGroupName: string; // 비용그룹 (수입B/L인수결제, 수입통관 등)
  umExpenseItem: number;
  umExpenseItemName: string; // 비용항목 (물품대, 입항료, 보관료, 운송료 등)
  costCustSeq: number;
  costCustName: string; // 비용거래처
  totDomAmt: number; // 총비용금액
  domAmt: number; // 금회비용금액
  curAmt: number; // 외화금액
  exRate: number; // 환율
  accSeq: number;
  accName: string; // 정산항목 (미착품 등)
  slipId: string; // 전표번호
  setSlipId: string;
  slipSeq: number;
  currSeq: number;
  currName: string; // 통화 (USD, KRW 등)
  remark: string; // 적요
  totCostAmt: number;
}

export interface StdCost0013Filter {
  versionCode?: string;
  delvSeq?: number;
  delvNo?: string;
  delvDateFr?: string;
  delvDateTo?: string;
  custName?: string;
  itemKeyword?: string;
  settledOnly?: "ALL" | "SETTLED" | "UNSETTLED";
  metaOnly?: boolean;
}

export interface StdCost0013Response {
  versions: StdCostVersionDto[];
  selectedVersion: StdCostVersionDto | null;
  selectedVersionCode: string;
  quickPresets: ErpImpDelvListItemDto[];
  delvList: ErpImpDelvListItemDto[];
  selectedDelvSeq: number | null;
  master: ErpImpDelvMasterDto | null;
  sheetRows: ErpImpDelvSheetRowDto[];
  costDivHeader: ErpImpDelvCostDivHeaderDto | null;
  costDivItems: ErpImpDelvCostDivItemRowDto[];
  summary: {
    matchingDelvCount: number;
    sheetItemCount: number;
    totalForeignAmt: number;
    totalGoodsDomAmt: number;
    totalLandedOkDomAmt: number;
    totalExtraExpenseAmt: number;
    avgExpenseRatePct: number;
    expenseRowCount: number;
  };
  appliedFilter: {
    delvSeq: number;
    delvNo: string;
    delvDateFr: string;
    delvDateTo: string;
    custName: string;
    itemKeyword: string;
    settledOnly: "ALL" | "SETTLED" | "UNSETTLED";
  };
  spInfo: {
    masterProcedureName: string;
    sheetProcedureName: string;
    costDivProcedureName: string;
    costDivItemProcedureName: string;
    serviceSeq: number;
    pgmSeq: number;
  };
}

function inferStdCategory(assetName: string): "RAW" | "SUB" | "HALF" | "FIN" {
  const text = String(assetName || "").trim();
  if (text.includes("부자재") || text.includes("용기") || text.includes("포장")) return "SUB";
  if (text.includes("반제품") || text.includes("재공품")) return "HALF";
  if (text.includes("제품") || text.includes("상품")) return "FIN";
  return "RAW";
}

export async function getStdCost0013Data(
  filter?: StdCost0013Filter,
): Promise<StdCost0013Response> {
  const { db } = await resolveStdCostContext();

  const rawVersions = await db.$queryRawUnsafe<any[]>(`
    SELECT
      versionCode, versionName, baseYear, baseHalf, status,
      CAST(usdRate AS FLOAT) AS usdRate,
      CAST(eurRate AS FLOAT) AS eurRate,
      CAST(jpyRate AS FLOAT) AS jpyRate,
      CAST(cnyRate AS FLOAT) AS cnyRate,
      remark, lastCalculatedAt, confirmedBy, confirmedAt
    FROM dbo.DuksanBI_StdCostVersion
    ORDER BY baseYear DESC, versionCode ASC
  `);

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

  // Fetch quick presets (including DelvSeq = 2710 from user's example + recent settled deliveries)
  const rawPresets = await db.$queryRawUnsafe<any[]>(`
    SELECT TOP 15
      A.DelvSeq AS delvSeq,
      ISNULL(A.DelvNo, '') AS delvNo,
      ISNULL(A.DelvDate, '') AS delvDate,
      ISNULL(A.CustSeq, 0) AS custSeq,
      ISNULL(C.CustName, '') AS custName,
      ISNULL(A.CurrSeq, 0) AS currSeq,
      ISNULL(CU.CurrName, '') AS currName,
      CAST(ISNULL(A.ExRate, 1) AS FLOAT) AS exRate,
      ISNULL(A.DeptSeq, 0) AS deptSeq,
      ISNULL(DP.DeptName, '') AS deptName,
      ISNULL(A.EmpSeq, 0) AS empSeq,
      ISNULL(EM.EmpName, '') AS empName,
      D.DelvCostSeq AS delvCostSeq,
      CAST(D.DelvCostDate AS NVARCHAR(20)) AS delvCostDate,
      ISNULL((SELECT TOP 1 SlipID FROM dbo._TACSlipRow WITH (NOLOCK) WHERE CompanySeq = A.CompanySeq AND SlipSeq = D.SlipSeq), '') AS slipId,
      (SELECT COUNT(1) FROM dbo._TUIImpDelvItem I WITH (NOLOCK) WHERE I.CompanySeq = A.CompanySeq AND I.DelvSeq = A.DelvSeq) AS itemCount,
      ISNULL((SELECT TOP 1 IT.ItemNo FROM dbo._TUIImpDelvItem I WITH (NOLOCK) JOIN dbo._TDAItem IT WITH (NOLOCK) ON IT.CompanySeq = I.CompanySeq AND IT.ItemSeq = I.ItemSeq WHERE I.CompanySeq = A.CompanySeq AND I.DelvSeq = A.DelvSeq), '') AS firstItemNo,
      ISNULL((SELECT TOP 1 IT.ItemName FROM dbo._TUIImpDelvItem I WITH (NOLOCK) JOIN dbo._TDAItem IT WITH (NOLOCK) ON IT.CompanySeq = I.CompanySeq AND IT.ItemSeq = I.ItemSeq WHERE I.CompanySeq = A.CompanySeq AND I.DelvSeq = A.DelvSeq), '') AS firstItemName,
      CAST(ISNULL((SELECT SUM(I.DomAmt) FROM dbo._TUIImpDelvItem I WITH (NOLOCK) WHERE I.CompanySeq = A.CompanySeq AND I.DelvSeq = A.DelvSeq), 0) AS FLOAT) AS totalDomAmt,
      CAST(ISNULL((SELECT SUM(I.OKDomAmt) FROM dbo._TUIImpDelvItem I WITH (NOLOCK) WHERE I.CompanySeq = A.CompanySeq AND I.DelvSeq = A.DelvSeq), 0) AS FLOAT) AS totalOkDomAmt
    FROM dbo._TUIImpDelv A WITH (NOLOCK)
    INNER JOIN dbo._TUIImpDelvCostDiv D WITH (NOLOCK)
      ON D.CompanySeq = A.CompanySeq AND D.DelvSeq = A.DelvSeq
    LEFT JOIN dbo._TDACust C WITH (NOLOCK)
      ON C.CompanySeq = A.CompanySeq AND C.CustSeq = A.CustSeq
    LEFT JOIN dbo._TDACurr CU WITH (NOLOCK)
      ON CU.CompanySeq = A.CompanySeq AND CU.CurrSeq = A.CurrSeq
    LEFT JOIN dbo._TDADept DP WITH (NOLOCK)
      ON DP.CompanySeq = A.CompanySeq AND DP.DeptSeq = A.DeptSeq
    LEFT JOIN dbo._TDAEmp EM WITH (NOLOCK)
      ON EM.CompanySeq = A.CompanySeq AND EM.EmpSeq = A.EmpSeq
    WHERE A.CompanySeq = 1
    ORDER BY CASE WHEN A.DelvSeq = 2710 THEN 0 ELSE 1 END, A.DelvDate DESC, A.DelvSeq DESC
  `).catch(() => []);

  const quickPresets: ErpImpDelvListItemDto[] = rawPresets.map((r) => ({
    delvSeq: Number(r.delvSeq ?? 0),
    delvNo: String(r.delvNo ?? "").trim(),
    delvDate: formatYmdDash(r.delvDate),
    custSeq: Number(r.custSeq ?? 0),
    custName: String(r.custName ?? "").trim(),
    currSeq: Number(r.currSeq ?? 0),
    currName: String(r.currName ?? "").trim(),
    exRate: Number(r.exRate ?? 1),
    deptSeq: Number(r.deptSeq ?? 0),
    deptName: String(r.deptName ?? "").trim(),
    empSeq: Number(r.empSeq ?? 0),
    empName: String(r.empName ?? "").trim(),
    delvCostSeq: r.delvCostSeq != null ? Number(r.delvCostSeq) : null,
    delvCostDate: r.delvCostDate ? formatYmdDash(r.delvCostDate) : null,
    slipId: String(r.slipId ?? "").trim(),
    itemCount: Number(r.itemCount ?? 0),
    firstItemNo: String(r.firstItemNo ?? "").trim(),
    firstItemName: String(r.firstItemName ?? "").trim(),
    totalDomAmt: Number(r.totalDomAmt ?? 0),
    totalOkDomAmt: Number(r.totalOkDomAmt ?? 0),
  }));

  const delvSeq = Number(filter?.delvSeq ?? 0);
  const delvNo = String(filter?.delvNo ?? (delvSeq ? "" : "202605120004")).trim();
  const delvDateFr = normalizeYmd(filter?.delvDateFr, "20260101");
  const delvDateTo = normalizeYmd(filter?.delvDateTo, "20261231");
  const custName = String(filter?.custName ?? "").trim();
  const itemKeyword = String(filter?.itemKeyword ?? "").trim();
  const settledOnly: "ALL" | "SETTLED" | "UNSETTLED" = filter?.settledOnly ?? "ALL";

  if (filter?.metaOnly) {
    return {
      versions,
      selectedVersion,
      selectedVersionCode,
      quickPresets,
      delvList: [],
      selectedDelvSeq: null,
      master: null,
      sheetRows: [],
      costDivHeader: null,
      costDivItems: [],
      summary: {
        matchingDelvCount: 0,
        sheetItemCount: 0,
        totalForeignAmt: 0,
        totalGoodsDomAmt: 0,
        totalLandedOkDomAmt: 0,
        totalExtraExpenseAmt: 0,
        avgExpenseRatePct: 0,
        expenseRowCount: 0,
      },
      appliedFilter: {
        delvSeq,
        delvNo,
        delvDateFr: formatYmdDash(delvDateFr),
        delvDateTo: formatYmdDash(delvDateTo),
        custName,
        itemKeyword,
        settledOnly,
      },
      spInfo: {
        masterProcedureName: "_SSLImpDelvMasterQuery",
        sheetProcedureName: "_SSLImpDelvSheetQuery",
        costDivProcedureName: "_SSLImpDelvCostDivQuery",
        costDivItemProcedureName: "_SSLImpDelvCostDivItemQuery",
        serviceSeq: 4761,
        pgmSeq: 5376,
      },
    };
  }

  // Search matching import deliveries
  const rawDelvList = await db.$queryRawUnsafe<any[]>(
    `
    SELECT TOP 100
      A.DelvSeq AS delvSeq,
      ISNULL(A.DelvNo, '') AS delvNo,
      ISNULL(A.DelvDate, '') AS delvDate,
      ISNULL(A.CustSeq, 0) AS custSeq,
      ISNULL(C.CustName, '') AS custName,
      ISNULL(A.CurrSeq, 0) AS currSeq,
      ISNULL(CU.CurrName, '') AS currName,
      CAST(ISNULL(A.ExRate, 1) AS FLOAT) AS exRate,
      ISNULL(A.DeptSeq, 0) AS deptSeq,
      ISNULL(DP.DeptName, '') AS deptName,
      ISNULL(A.EmpSeq, 0) AS empSeq,
      ISNULL(EM.EmpName, '') AS empName,
      D.DelvCostSeq AS delvCostSeq,
      CAST(D.DelvCostDate AS NVARCHAR(20)) AS delvCostDate,
      ISNULL((SELECT TOP 1 SlipID FROM dbo._TACSlipRow WITH (NOLOCK) WHERE CompanySeq = A.CompanySeq AND SlipSeq = D.SlipSeq), '') AS slipId,
      (SELECT COUNT(1) FROM dbo._TUIImpDelvItem I WITH (NOLOCK) WHERE I.CompanySeq = A.CompanySeq AND I.DelvSeq = A.DelvSeq) AS itemCount,
      ISNULL((SELECT TOP 1 IT.ItemNo FROM dbo._TUIImpDelvItem I WITH (NOLOCK) JOIN dbo._TDAItem IT WITH (NOLOCK) ON IT.CompanySeq = I.CompanySeq AND IT.ItemSeq = I.ItemSeq WHERE I.CompanySeq = A.CompanySeq AND I.DelvSeq = A.DelvSeq), '') AS firstItemNo,
      ISNULL((SELECT TOP 1 IT.ItemName FROM dbo._TUIImpDelvItem I WITH (NOLOCK) JOIN dbo._TDAItem IT WITH (NOLOCK) ON IT.CompanySeq = I.CompanySeq AND IT.ItemSeq = I.ItemSeq WHERE I.CompanySeq = A.CompanySeq AND I.DelvSeq = A.DelvSeq), '') AS firstItemName,
      CAST(ISNULL((SELECT SUM(I.DomAmt) FROM dbo._TUIImpDelvItem I WITH (NOLOCK) WHERE I.CompanySeq = A.CompanySeq AND I.DelvSeq = A.DelvSeq), 0) AS FLOAT) AS totalDomAmt,
      CAST(ISNULL((SELECT SUM(I.OKDomAmt) FROM dbo._TUIImpDelvItem I WITH (NOLOCK) WHERE I.CompanySeq = A.CompanySeq AND I.DelvSeq = A.DelvSeq), 0) AS FLOAT) AS totalOkDomAmt
    FROM dbo._TUIImpDelv A WITH (NOLOCK)
    LEFT JOIN dbo._TUIImpDelvCostDiv D WITH (NOLOCK)
      ON D.CompanySeq = A.CompanySeq AND D.DelvSeq = A.DelvSeq
    LEFT JOIN dbo._TDACust C WITH (NOLOCK)
      ON C.CompanySeq = A.CompanySeq AND C.CustSeq = A.CustSeq
    LEFT JOIN dbo._TDACurr CU WITH (NOLOCK)
      ON CU.CompanySeq = A.CompanySeq AND CU.CurrSeq = A.CurrSeq
    LEFT JOIN dbo._TDADept DP WITH (NOLOCK)
      ON DP.CompanySeq = A.CompanySeq AND DP.DeptSeq = A.DeptSeq
    LEFT JOIN dbo._TDAEmp EM WITH (NOLOCK)
      ON EM.CompanySeq = A.CompanySeq AND EM.EmpSeq = A.EmpSeq
    WHERE A.CompanySeq = 1
      AND (@p1 = 0 OR A.DelvSeq = @p1)
      AND (@p2 = N'' OR A.DelvNo LIKE N'%' + @p2 + N'%')
      AND (@p1 > 0 OR @p2 <> N'' OR (A.DelvDate >= @p3 AND A.DelvDate <= @p4))
      AND (@p5 = N'' OR ISNULL(C.CustName, N'') LIKE N'%' + @p5 + N'%')
      AND (
        @p6 = N''
        OR EXISTS (
          SELECT 1
          FROM dbo._TUIImpDelvItem I WITH (NOLOCK)
          JOIN dbo._TDAItem IT WITH (NOLOCK)
            ON IT.CompanySeq = I.CompanySeq AND IT.ItemSeq = I.ItemSeq
          WHERE I.CompanySeq = A.CompanySeq
            AND I.DelvSeq = A.DelvSeq
            AND (IT.ItemNo LIKE N'%' + @p6 + N'%' OR IT.ItemName LIKE N'%' + @p6 + N'%')
        )
      )
      AND (
        @p7 = N'ALL'
        OR (@p7 = N'SETTLED' AND D.DelvCostSeq IS NOT NULL)
        OR (@p7 = N'UNSETTLED' AND D.DelvCostSeq IS NULL)
      )
    ORDER BY
      CASE WHEN D.DelvCostSeq IS NOT NULL THEN 0 ELSE 1 END,
      A.DelvDate DESC,
      A.DelvSeq DESC
    `,
    delvSeq,
    delvNo,
    delvDateFr,
    delvDateTo,
    custName,
    itemKeyword,
    settledOnly,
  );

  const delvList: ErpImpDelvListItemDto[] = rawDelvList.map((r) => ({
    delvSeq: Number(r.delvSeq ?? 0),
    delvNo: String(r.delvNo ?? "").trim(),
    delvDate: formatYmdDash(r.delvDate),
    custSeq: Number(r.custSeq ?? 0),
    custName: String(r.custName ?? "").trim(),
    currSeq: Number(r.currSeq ?? 0),
    currName: String(r.currName ?? "").trim(),
    exRate: Number(r.exRate ?? 1),
    deptSeq: Number(r.deptSeq ?? 0),
    deptName: String(r.deptName ?? "").trim(),
    empSeq: Number(r.empSeq ?? 0),
    empName: String(r.empName ?? "").trim(),
    delvCostSeq: r.delvCostSeq != null ? Number(r.delvCostSeq) : null,
    delvCostDate: r.delvCostDate ? formatYmdDash(r.delvCostDate) : null,
    slipId: String(r.slipId ?? "").trim(),
    itemCount: Number(r.itemCount ?? 0),
    firstItemNo: String(r.firstItemNo ?? "").trim(),
    firstItemName: String(r.firstItemName ?? "").trim(),
    totalDomAmt: Number(r.totalDomAmt ?? 0),
    totalOkDomAmt: Number(r.totalOkDomAmt ?? 0),
  }));

  const targetDelv =
    (delvSeq > 0 ? delvList.find((d) => d.delvSeq === delvSeq) : undefined) ??
    delvList[0] ??
    null;

  if (!targetDelv) {
    return {
      versions,
      selectedVersion,
      selectedVersionCode,
      quickPresets,
      delvList: [],
      selectedDelvSeq: null,
      master: null,
      sheetRows: [],
      costDivHeader: null,
      costDivItems: [],
      summary: {
        matchingDelvCount: 0,
        sheetItemCount: 0,
        totalForeignAmt: 0,
        totalGoodsDomAmt: 0,
        totalLandedOkDomAmt: 0,
        totalExtraExpenseAmt: 0,
        avgExpenseRatePct: 0,
        expenseRowCount: 0,
      },
      appliedFilter: {
        delvSeq,
        delvNo,
        delvDateFr: formatYmdDash(delvDateFr),
        delvDateTo: formatYmdDash(delvDateTo),
        custName,
        itemKeyword,
        settledOnly,
      },
      spInfo: {
        masterProcedureName: "_SSLImpDelvMasterQuery",
        sheetProcedureName: "_SSLImpDelvSheetQuery",
        costDivProcedureName: "_SSLImpDelvCostDivQuery",
        costDivItemProcedureName: "_SSLImpDelvCostDivItemQuery",
        serviceSeq: 4761,
        pgmSeq: 5376,
      },
    };
  }

  // 1. Execute _SSLImpDelvMasterQuery
  const xmlMaster = `<ROOT>
  <DataBlock1>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock1</TABLE_NAME>
    <IsChangedMst>0</IsChangedMst>
    <DelvNo>${escapeXml(targetDelv.delvNo)}</DelvNo>
    <DelvDate>${escapeXml(normalizeYmd(targetDelv.delvDate, ""))}</DelvDate>
    <BLNo />
    <DeptSeq>${targetDelv.deptSeq || ""}</DeptSeq>
    <DeptName>${escapeXml(targetDelv.deptName)}</DeptName>
    <EmpSeq>${targetDelv.empSeq || ""}</EmpSeq>
    <EmpName>${escapeXml(targetDelv.empName)}</EmpName>
    <CustSeq>${targetDelv.custSeq || ""}</CustSeq>
    <CustName>${escapeXml(targetDelv.custName)}</CustName>
    <ExRate>${targetDelv.exRate}</ExRate>
    <CurrSeq>${targetDelv.currSeq || ""}</CurrSeq>
    <CurrName>${escapeXml(targetDelv.currName)}</CurrName>
    <PermitNo />
    <DelvSeq>${targetDelv.delvSeq}</DelvSeq>
  </DataBlock1>
</ROOT>`;

  // 2. Execute _SSLImpDelvSheetQuery
  const xmlSheet = `<ROOT>
  <DataBlock2>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock2</TABLE_NAME>
    <IsChangedMst>0</IsChangedMst>
    <BLNo />
    <PermitNo />
    <DelvSeq>${targetDelv.delvSeq}</DelvSeq>
  </DataBlock2>
</ROOT>`;

  // 3. Execute _SSLImpDelvCostDivQuery
  const xmlCostDiv = `<ROOT>
  <DataBlock3>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock3</TABLE_NAME>
    <IsChangedMst>0</IsChangedMst>
    <SlipSeq />
    <DelvCostSeq>${targetDelv.delvCostSeq ?? ""}</DelvCostSeq>
    <DelvSeq>${targetDelv.delvSeq}</DelvSeq>
    <SlipID />
    <DelvCostDate />
    <Remark />
  </DataBlock3>
</ROOT>`;

  const [rawMasterRows, rawSheetRows, rawCostDivRows] = await Promise.all([
    db.$queryRawUnsafe<any[]>(
      `EXEC dbo._SSLImpDelvMasterQuery
        @xmlDocument = @p1,
        @xmlFlags = 2,
        @ServiceSeq = 4761,
        @WorkingTag = N'',
        @CompanySeq = 1,
        @LanguageSeq = 1,
        @UserSeq = 260,
        @PgmSeq = 5376`,
      xmlMaster,
    ),
    db.$queryRawUnsafe<any[]>(
      `EXEC dbo._SSLImpDelvSheetQuery
        @xmlDocument = @p1,
        @xmlFlags = 2,
        @ServiceSeq = 4761,
        @WorkingTag = N'',
        @CompanySeq = 1,
        @LanguageSeq = 1,
        @UserSeq = 260,
        @PgmSeq = 5376`,
      xmlSheet,
    ),
    db.$queryRawUnsafe<any[]>(
      `EXEC dbo._SSLImpDelvCostDivQuery
        @xmlDocument = @p1,
        @xmlFlags = 2,
        @ServiceSeq = 4761,
        @WorkingTag = N'',
        @CompanySeq = 1,
        @LanguageSeq = 1,
        @UserSeq = 260,
        @PgmSeq = 5376`,
      xmlCostDiv,
    ),
  ]);

  const divRow = rawCostDivRows[0] ?? null;
  const resolvedDelvCostSeq = Number(divRow?.DelvCostSeq ?? targetDelv.delvCostSeq ?? 0);

  // 4. Execute _SSLImpDelvCostDivItemQuery (DataBlock4) if DelvCostSeq exists
  let rawCostDivItemRows: any[] = [];
  if (resolvedDelvCostSeq > 0) {
    const xmlCostDivItem = `<ROOT>
  <DataBlock4>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock4</TABLE_NAME>
    <IsChangedMst>0</IsChangedMst>
    <SlipSeq>${Number(divRow?.SlipSeq ?? 0)}</SlipSeq>
    <DelvCostSeq>${resolvedDelvCostSeq}</DelvCostSeq>
    <DelvSeq>${targetDelv.delvSeq}</DelvSeq>
    <SlipID>${escapeXml(divRow?.SlipID ?? "")}</SlipID>
    <DelvCostDate>${escapeXml(divRow?.DelvCostDate ?? "")}</DelvCostDate>
    <Remark>${escapeXml(divRow?.Remark ?? "")}</Remark>
  </DataBlock4>
</ROOT>`;

    rawCostDivItemRows = await db
      .$queryRawUnsafe<any[]>(
        `EXEC dbo._SSLImpDelvCostDivItemQuery
          @xmlDocument = @p1,
          @xmlFlags = 2,
          @ServiceSeq = 4761,
          @WorkingTag = N'',
          @CompanySeq = 1,
          @LanguageSeq = 1,
          @UserSeq = 260,
          @PgmSeq = 5376`,
        xmlCostDivItem,
      )
      .catch(() => []);
  }

  // Enrich sheet items with asset classification & current standard cost price in selectedVersion
  const stdPriceMap = new Map<string, number>();
  if (selectedVersionCode) {
    const stdRows = await db
      .$queryRawUnsafe<any[]>(
        `SELECT itemCode, CAST(stdUnitPriceKrw AS FLOAT) AS stdUnitPriceKrw
         FROM dbo.DuksanBI_StdMaterialPrice
         WHERE versionCode = @p1`,
        selectedVersionCode,
      )
      .catch(() => []);
    for (const sr of stdRows) {
      stdPriceMap.set(String(sr.itemCode ?? "").trim(), Number(sr.stdUnitPriceKrw ?? 0));
    }
  }

  const sheetRows: ErpImpDelvSheetRowDto[] = rawSheetRows.map((r, idx) => {
    const itemNo = String(r.ItemNo ?? "").trim();
    const qty = Number(r.Qty ?? 0);
    const price = Number(r.Price ?? 0);
    const curAmt = Number(r.CurAmt ?? 0);
    const domPrice = Number(r.DomPrice ?? 0);
    const domAmt = Number(r.DomAmt ?? 0);
    const okDomAmt = Number(r.OKDomAmt ?? domAmt);
    const landedUnitCostKrw =
      qty > 0 ? Math.round((okDomAmt / qty) * 100) / 100 : domPrice;
    const importExpenseAmtKrw = Math.round(okDomAmt - domAmt);
    const importExpenseRatePct =
      domAmt > 0
        ? Math.round(((okDomAmt - domAmt) / domAmt) * 10000) / 100
        : 0;
    const accName = String(r.AccName ?? "").trim();
    const stdRegisteredUnitPriceKrw = stdPriceMap.has(itemNo)
      ? (stdPriceMap.get(itemNo) ?? null)
      : null;
    const stdUnitPriceDiffKrw =
      stdRegisteredUnitPriceKrw != null
        ? Math.round(landedUnitCostKrw - stdRegisteredUnitPriceKrw)
        : null;

    return {
      rowNo: idx + 1,
      delvSeq: Number(r.DelvSeq ?? targetDelv.delvSeq),
      delvSerl: Number(r.DelvSerl ?? idx + 1),
      itemSeq: Number(r.ItemSeq ?? 0),
      itemNo,
      itemName: String(r.ItemName ?? "").trim(),
      spec: String(r.Spec ?? "").trim(),
      unitSeq: Number(r.UnitSeq ?? 0),
      unitName: String(r.UnitName ?? "").trim(),
      qty,
      price,
      curAmt,
      domPrice,
      domAmt,
      okDomAmt,
      landedUnitCostKrw,
      importExpenseAmtKrw,
      importExpenseRatePct,
      stdUnitName: String(r.STDUnitName ?? "").trim(),
      stdQty: Number(r.STDQty ?? qty),
      accName,
      pjtName: String(r.PJTName ?? "").trim(),
      pjtNo: String(r.PJTNo ?? "").trim(),
      blNo: String(r.BLNo ?? "").trim(),
      permitNo: String(r.PermitNo ?? "").trim(),
      poNo: String(r.PONo ?? "").trim(),
      whName: String(r.WHName ?? "").trim(),
      lotNo: String(r.LotNo ?? "").trim(),
      memo1: String(r.Memo1 ?? "").trim(),
      memo2: String(r.Memo2 ?? "").trim(),
      assetName: accName,
      suggestedStdCategory: inferStdCategory(accName),
      stdRegisteredUnitPriceKrw,
      stdUnitPriceDiffKrw,
    };
  });

  const totalForeignAmt = sheetRows.reduce((acc, r) => acc + r.curAmt, 0);
  const totalGoodsDomAmt = sheetRows.reduce((acc, r) => acc + r.domAmt, 0);
  const totalLandedOkDomAmt = sheetRows.reduce((acc, r) => acc + r.okDomAmt, 0);
  const totalExtraExpenseAmt = totalLandedOkDomAmt - totalGoodsDomAmt;
  const avgExpenseRatePct =
    totalGoodsDomAmt > 0
      ? Math.round((totalExtraExpenseAmt / totalGoodsDomAmt) * 10000) / 100
      : 0;

  const mRow = rawMasterRows[0] ?? null;
  const master: ErpImpDelvMasterDto = {
    delvSeq: Number(mRow?.DelvSeq ?? targetDelv.delvSeq),
    bizUnit: Number(mRow?.BizUnit ?? 1),
    bizUnitName: String(mRow?.BizUnitName ?? "덕산").trim(),
    delvDate: formatYmdDash(mRow?.DelvDate ?? targetDelv.delvDate),
    delvNo: String(mRow?.DelvNo ?? targetDelv.delvNo).trim(),
    custSeq: Number(mRow?.CustSeq ?? targetDelv.custSeq),
    custName: String(mRow?.CustName ?? targetDelv.custName).trim(),
    empSeq: Number(mRow?.EmpSeq ?? targetDelv.empSeq),
    empName: String(mRow?.EmpName ?? targetDelv.empName).trim(),
    deptSeq: Number(mRow?.DeptSeq ?? targetDelv.deptSeq),
    deptName: String(mRow?.DeptName ?? targetDelv.deptName).trim(),
    currSeq: Number(mRow?.CurrSeq ?? targetDelv.currSeq),
    currName: String(mRow?.CurrName ?? targetDelv.currName).trim(),
    exRate: Number(mRow?.ExRate ?? targetDelv.exRate),
    smImpKind: Number(mRow?.SMImpKind ?? 0),
    smImpKindName: String(mRow?.SMImpKindName ?? "직수입").trim(),
    remark: String(mRow?.Remark ?? "").trim(),
    totalDomAmt: totalGoodsDomAmt,
    totalOkDomAmt: totalLandedOkDomAmt,
  };

  const costDivItems: ErpImpDelvCostDivItemRowDto[] = rawCostDivItemRows.map(
    (r, idx) => ({
      rowNo: idx + 1,
      delvCostSeq: Number(r.DelvCostSeq ?? resolvedDelvCostSeq),
      delvSeq: Number(r.DelvSeq ?? targetDelv.delvSeq),
      delvSerl: Number(r.DelvSerl ?? 1),
      expenseSeq: Number(r.ExpenseSeq ?? 0),
      expenseSerl: Number(r.ExpenseSerl ?? idx + 1),
      umExpenseGroup: Number(r.UMExpenseGroup ?? 0),
      umExpenseGroupName: String(r.UMExpenseGroupName ?? "").trim(),
      umExpenseItem: Number(r.UMExpenseItem ?? 0),
      umExpenseItemName: String(r.UMExpenseItemName ?? "").trim(),
      costCustSeq: Number(r.CostCustSeq ?? 0),
      costCustName: String(r.CostCustName ?? "").trim(),
      totDomAmt: Number(r.TotDomAmt ?? 0),
      domAmt: Number(r.DomAmt ?? 0),
      curAmt: Number(r.CurAmt ?? 0),
      exRate: Number(r.ExRate ?? 1),
      accSeq: Number(r.AccSeq ?? 0),
      accName: String(r.AccName ?? "").trim(),
      slipId: String(r.SlipID ?? "").trim(),
      setSlipId: String(r.SetSlipID ?? "").trim(),
      slipSeq: Number(r.SlipSeq ?? 0),
      currSeq: Number(r.CurrSeq ?? 1),
      currName: String(r.CurrName ?? "KRW").trim(),
      remark: String(r.Remark ?? "").trim(),
      totCostAmt: Number(r.TotCostAmt ?? 0),
    }),
  );

  const totCostAmtFromItems =
    costDivItems[0]?.totCostAmt ||
    costDivItems.reduce((acc, r) => acc + r.totDomAmt, 0);
  const curTimeCostAmtFromItems =
    costDivItems.reduce((acc, r) => acc + r.domAmt, 0) || totalLandedOkDomAmt;
  const goodsExpenseAmt = costDivItems
    .filter((r) => r.umExpenseItemName.includes("물품대"))
    .reduce((acc, r) => acc + r.domAmt, 0) || totalGoodsDomAmt;
  const extraExpenseAmt = Math.max(0, curTimeCostAmtFromItems - goodsExpenseAmt);
  const extraExpenseRatePct =
    goodsExpenseAmt > 0
      ? Math.round((extraExpenseAmt / goodsExpenseAmt) * 10000) / 100
      : avgExpenseRatePct;

  const costDivHeader: ErpImpDelvCostDivHeaderDto | null = divRow
    ? {
        delvSeq: Number(divRow.DelvSeq ?? targetDelv.delvSeq),
        delvCostSeq: Number(divRow.DelvCostSeq ?? resolvedDelvCostSeq),
        delvCostDate: formatYmdDash(divRow.DelvCostDate),
        remark: String(divRow.Remark ?? "").trim(),
        slipId: String(divRow.SlipID ?? "").trim(),
        slipSeq: Number(divRow.SlipSeq ?? 0),
        totCostAmt: totCostAmtFromItems,
        curTimeCostAmt: curTimeCostAmtFromItems,
        goodsDomAmt: goodsExpenseAmt,
        extraExpenseDomAmt: extraExpenseAmt,
        extraExpenseRatePct,
      }
    : null;

  return {
    versions,
    selectedVersion,
    selectedVersionCode,
    quickPresets,
    delvList,
    selectedDelvSeq: targetDelv.delvSeq,
    master,
    sheetRows,
    costDivHeader,
    costDivItems,
    summary: {
      matchingDelvCount: delvList.length,
      sheetItemCount: sheetRows.length,
      totalForeignAmt,
      totalGoodsDomAmt,
      totalLandedOkDomAmt,
      totalExtraExpenseAmt,
      avgExpenseRatePct,
      expenseRowCount: costDivItems.length,
    },
    appliedFilter: {
      delvSeq: targetDelv.delvSeq,
      delvNo,
      delvDateFr: formatYmdDash(delvDateFr),
      delvDateTo: formatYmdDash(delvDateTo),
      custName,
      itemKeyword,
      settledOnly,
    },
    spInfo: {
      masterProcedureName: "_SSLImpDelvMasterQuery",
      sheetProcedureName: "_SSLImpDelvSheetQuery",
      costDivProcedureName: "_SSLImpDelvCostDivQuery",
      costDivItemProcedureName: "_SSLImpDelvCostDivItemQuery",
      serviceSeq: 4761,
      pgmSeq: 5376,
    },
  };
}

export async function applyErpImportCostToStdCostVersion(input: {
  versionCode: string;
  delvNo: string;
  delvDate: string;
  custName: string;
  currName: string;
  exRate: number;
  slipId?: string;
  runRollupAfterSync?: boolean;
  items: {
    itemSeq: number;
    itemNo: string;
    itemName: string;
    spec: string;
    unitName: string;
    suggestedStdCategory: "RAW" | "SUB" | "HALF" | "FIN";
    foreignUnitPrice: number;
    domPrice: number;
    landedUnitCostKrw: number;
    importExpenseRatePct: number;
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
  if (!input.items || input.items.length === 0) {
    throw new Error("반영할 수입입고 품목을 선택해주세요.");
  }

  const currRaw = String(input.currName || "USD").trim().toUpperCase();
  const currency = ["KRW", "USD", "EUR", "JPY", "CNY"].includes(currRaw)
    ? currRaw
    : "USD";
  const exRate = Number(input.exRate || 1);

  let upsertedCount = 0;
  for (const item of input.items) {
    const itemCode = String(item.itemNo || "").trim();
    if (!itemCode) continue;

    const foreignPrice = Number(item.foreignUnitPrice || 0);
    const importDutyRate = Number(item.importExpenseRatePct || 0);
    const stdUnitPriceKrw =
      Math.round(
        Number(item.landedUnitCostKrw || item.domPrice || 0) * 100,
      ) / 100;

    const remarkText = `ERP 수입원가 반영 (입고번호:${input.delvNo}, 일자:${input.delvDate}, 통화:${currency}@${exRate}, 부대비용률:${importDutyRate.toFixed(2)}%${input.slipId ? `, 전표:${input.slipId}` : ""})`;
    const rowId = `MP_${versionCode}_${itemCode}`;

    await db.$executeRawUnsafe(
      `
      MERGE dbo.DuksanBI_StdMaterialPrice AS T
      USING (SELECT @p1 AS versionCode, @p2 AS itemCode) AS S
      ON (T.versionCode = S.versionCode AND T.itemCode = S.itemCode)
      WHEN MATCHED THEN
        UPDATE SET
          itemName = @p3,
          spec = @p4,
          itemType = @p5,
          unit = @p6,
          currency = @p7,
          foreignUnitPrice = @p8,
          exchangeRate = @p9,
          importDutyRate = @p10,
          stdUnitPriceKrw = @p11,
          vendorName = @p12,
          remark = @p13,
          updatedAt = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (
          id, versionCode, itemCode, itemName, itemType, spec, unit,
          currency, foreignUnitPrice, exchangeRate, importDutyRate,
          stdUnitPriceKrw, vendorName, remark, updatedAt
        )
        VALUES (
          @p14, @p1, @p2, @p3, @p5, @p4, @p6,
          @p7, @p8, @p9, @p10,
          @p11, @p12, @p13, GETDATE()
        );
      `,
      versionCode,
      itemCode,
      String(item.itemName || itemCode).trim(),
      String(item.spec || "").trim(),
      item.suggestedStdCategory || "RAW",
      String(item.unitName || "EA").trim(),
      currency,
      foreignPrice,
      exRate,
      importDutyRate,
      stdUnitPriceKrw,
      String(input.custName || "").trim(),
      remarkText,
      rowId,
    );
    upsertedCount++;
  }

  let rolledUpCount = 0;
  if (input.runRollupAfterSync !== false) {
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
    message: `수입입고(${input.delvNo}) 품목 ${upsertedCount}건의 외화단가·적용환율(${currency} ${exRate.toLocaleString()})·부대비용 가산율 및 미착대체 원화단가를 표준원가 기준단가(${versionCode})에 반영했습니다.${rolledUpCount > 0 ? ` (연관 제품 ${rolledUpCount}건 표준원가 자동 재롤업 완료)` : ""}`,
  };
}
