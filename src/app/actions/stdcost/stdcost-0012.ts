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
  } catch { }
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

function escapeXml(str: string | undefined | null): string {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export interface ErpReverseBomMaterialCandidate {
  itemSeq: number;
  itemNo: string;
  itemName: string;
  spec: string;
  unitName: string;
  assetName: string;
  usedParentCount: number;
  latestBuyingPrice: number;
}

export interface ErpReverseBomRow {
  rowKey: string;
  seq: number;
  parentSeq: number;
  sort: number;
  treeLevel: number;
  itemSeq: number;
  nodeName: string;
  nodeImg: string;
  needQtyNumerator: number;
  needQtyDenominator: number;
  unitNeedQty: number; // 모품목 1단위당 해당 자재 소요량
  prodQtyPerMatUnit: number; // 자재 1단위(또는 기준수량)로 생산 가능한 모품목 생산량 (Qty)
  itemBomRev: string;
  itemName: string;
  itemNo: string;
  spec: string;
  unitName: string;
  assetSeq: number;
  assetName: string;
  smStatusName: string;
  lastUserName: string;
  lastDateTime: string | null;
  // 원가 보강 정보
  erpUnitPriceKrw: number;
  erpPriceSource: string;
  matCostContributionKrw: number; // 모품목 1단위당 본 자재가 차지하는 원가 금액
  isRegisteredInStdBom: boolean;
}

export interface StdCost0012Filter {
  versionCode?: string;
  itemSeq?: number;
  itemNo?: string;
  itemName?: string;
  itemBomRev?: string;
  stdQty?: number;
  hideDiscontinued?: boolean;
  metaOnly?: boolean;
}

export interface StdCost0012PageData {
  versions: StdCostVersionDto[];
  selectedVersionCode: string;
  materialCandidates: ErpReverseBomMaterialCandidate[];
  selectedMaterial: {
    itemSeq: number;
    itemNo: string;
    itemName: string;
    spec: string;
    unitName: string;
    assetName: string;
    itemBomRev: string;
    stdQty: number;
    erpUnitPriceKrw: number;
    erpPriceSource: string;
  } | null;
  totals: {
    totalRowCount: number;
    activeProdCount: number;
    discontinuedCount: number;
    registeredInStdCount: number;
  };
  rows: ErpReverseBomRow[];
}

export async function getStdCost0012Data(
  filter?: StdCost0012Filter
): Promise<StdCost0012PageData> {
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

  // BOM에 자품목(SubItemSeq)으로 많이 사용되는 주요 원부재료 후보 목록 조회
  const candRows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(`
    SELECT TOP 60
      B.SubItemSeq AS itemSeq,
      RTRIM(I.ItemNo) AS itemNo,
      RTRIM(I.ItemName) AS itemName,
      RTRIM(ISNULL(I.Spec, '')) AS spec,
      RTRIM(ISNULL(U.UnitName, 'EA')) AS unitName,
      RTRIM(ISNULL(A.AssetName, N'원자재')) AS assetName,
      COUNT(DISTINCT B.ItemSeq) AS usedParentCount,
      ISNULL(P.DomPrice, 0) AS latestBuyingPrice
    FROM dbo._TPDBOM B WITH(NOLOCK)
    JOIN dbo._TDAItem I WITH(NOLOCK)
      ON B.CompanySeq = I.CompanySeq AND B.SubItemSeq = I.ItemSeq
    LEFT JOIN dbo._TDAUnit U WITH(NOLOCK)
      ON I.CompanySeq = U.CompanySeq AND I.UnitSeq = U.UnitSeq
    LEFT JOIN dbo._TDAItemAsset A WITH(NOLOCK)
      ON I.CompanySeq = A.CompanySeq AND I.AssetSeq = A.AssetSeq
    OUTER APPLY (
      SELECT TOP 1 CAST(ISNULL(BA.DomPrice, BA.Price) AS FLOAT) AS DomPrice
      FROM dbo._TPUBuyingAcc BA WITH(NOLOCK)
      WHERE BA.CompanySeq = 1 AND BA.ItemSeq = B.SubItemSeq
        AND ISNULL(BA.DomPrice, BA.Price) > 0 AND ISNULL(BA.IsReturn, '0') <> '1'
      ORDER BY BA.BuyingAccDate DESC, BA.BuyingAccSeq DESC
    ) P
    WHERE B.CompanySeq = 1
      AND B.ItemSeq > 0
      AND B.SubItemSeq > 0
      AND I.SMStatus = 2001001
    GROUP BY B.SubItemSeq, I.ItemNo, I.ItemName, I.Spec, U.UnitName, A.AssetName, P.DomPrice
    ORDER BY
      CASE WHEN I.ItemNo = '1835' THEN 0 ELSE 1 END,
      COUNT(DISTINCT B.ItemSeq) DESC;
  `);

  const materialCandidates: ErpReverseBomMaterialCandidate[] = candRows.map(
    (c) => ({
      itemSeq: Number(c.itemSeq ?? 0),
      itemNo: String(c.itemNo ?? ""),
      itemName: String(c.itemName ?? ""),
      spec: String(c.spec ?? ""),
      unitName: String(c.unitName ?? "EA"),
      assetName: String(c.assetName ?? "원자재"),
      usedParentCount: Number(c.usedParentCount ?? 0),
      latestBuyingPrice: Math.round(Number(c.latestBuyingPrice ?? 0)),
    })
  );

  if (filter?.metaOnly) {
    return {
      versions,
      selectedVersionCode,
      materialCandidates,
      selectedMaterial: null,
      totals: {
        totalRowCount: 0,
        activeProdCount: 0,
        discontinuedCount: 0,
        registeredInStdCount: 0,
      },
      rows: [],
    };
  }

  // 조회 대상 자재(ItemSeq) 결정:
  // 1) filter.itemSeq가 명시되었거나
  // 2) filter.itemNo 또는 filter.itemName으로 _TDAItem (BOM 자품목 우선) 검색
  let targetItemSeq = Number(filter?.itemSeq || 0);
  const itemNoInput = filter?.itemNo?.trim() || "";
  const itemNameInput = filter?.itemName?.trim() || "";

  if (!targetItemSeq && (itemNoInput || itemNameInput)) {
    const foundItems = await db.$queryRawUnsafe<
      Array<{ ItemSeq: number; ItemNo: string; ItemName: string }>
    >(`
      SELECT TOP 1
        I.ItemSeq,
        RTRIM(I.ItemNo) AS ItemNo,
        RTRIM(I.ItemName) AS ItemName
      FROM dbo._TDAItem I WITH(NOLOCK)
      WHERE I.CompanySeq = 1
        AND (
          '${itemNoInput.replace(/'/g, "''")}' = ''
          OR I.ItemNo = N'${itemNoInput.replace(/'/g, "''")}'
          OR I.ItemNo LIKE N'${itemNoInput.replace(/'/g, "''")}%'
        )
        AND (
          '${itemNameInput.replace(/'/g, "''")}' = ''
          OR I.ItemName LIKE N'%${itemNameInput.replace(/'/g, "''")}%'
        )
      ORDER BY
        CASE WHEN I.ItemNo = N'${itemNoInput.replace(/'/g, "''")}' THEN 0 ELSE 1 END,
        CASE WHEN EXISTS (
          SELECT 1 FROM dbo._TPDBOM B WITH(NOLOCK)
          WHERE B.CompanySeq = 1 AND B.SubItemSeq = I.ItemSeq
        ) THEN 0 ELSE 1 END,
        I.ItemSeq ASC;
    `);
    if (foundItems[0]) {
      targetItemSeq = Number(foundItems[0].ItemSeq);
    }
  }

  if (!targetItemSeq) {
    targetItemSeq = 34342; // 기본값: 1835 Boric acid
  }

  const itemBomRev = filter?.itemBomRev?.trim() || "00";
  const stdQty = Number(filter?.stdQty ?? 0);

  // 대상 자재 기본정보 조회
  const targetMetaRows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(`
    SELECT
      I.ItemSeq,
      RTRIM(I.ItemNo) AS itemNo,
      RTRIM(I.ItemName) AS itemName,
      RTRIM(ISNULL(I.Spec, '')) AS spec,
      RTRIM(ISNULL(U.UnitName, 'EA')) AS unitName,
      RTRIM(ISNULL(A.AssetName, N'원자재')) AS assetName
    FROM dbo._TDAItem I WITH(NOLOCK)
    LEFT JOIN dbo._TDAUnit U WITH(NOLOCK) ON I.CompanySeq = U.CompanySeq AND I.UnitSeq = U.UnitSeq
    LEFT JOIN dbo._TDAItemAsset A WITH(NOLOCK) ON I.CompanySeq = A.CompanySeq AND I.AssetSeq = A.AssetSeq
    WHERE I.CompanySeq = 1 AND I.ItemSeq = ${targetItemSeq};
  `);
  const targetMeta = targetMetaRows[0];
  const resolvedItemName = String(
    targetMeta?.itemName ?? itemNameInput ?? "Boric acid"
  ).trim();

  const xmlDocument = `<ROOT>
  <DataBlock1>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock1</TABLE_NAME>
    <IsChangedMst>1</IsChangedMst>
    <ItemSeq>${targetItemSeq}</ItemSeq>
    <ItemName>${escapeXml(resolvedItemName)}</ItemName>
    <ItemBOMRev>${escapeXml(itemBomRev)}</ItemBOMRev>
    <StdQty>${stdQty}</StdQty>
  </DataBlock1>
</ROOT>`;

  const rawRows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(`
    EXEC dbo._SPDReversBOMQuery
      @xmlDocument = N'${xmlDocument.replace(/'/g, "''")}',
      @xmlFlags = 2,
      @ServiceSeq = 1730,
      @WorkingTag = N'',
      @CompanySeq = 1,
      @LanguageSeq = 1,
      @UserSeq = 260,
      @PgmSeq = 963;
  `);

  // 결과 품목들의 단가(구매입고정산단가 _TPUBuyingAcc / 실제제조단가 _TESMCProdFGoodCostResult) 일괄 조회
  const itemSeqs = Array.from(
    new Set(
      rawRows.map((r) => Number(r.ItemSeq ?? 0)).filter((s) => s > 0)
    )
  );

  const priceMap = new Map<
    number,
    { unitPriceKrw: number; priceSource: string }
  >();

  if (itemSeqs.length > 0) {
    const seqListSql = itemSeqs.join(",");
    const priceRows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(`
      SELECT
        I.ItemSeq,
        ISNULL(I.AssetSeq, 6) AS assetSeq,
        ISNULL(P.DomPrice, 0) AS buyingPrice,
        RTRIM(ISNULL(P.BuyingAccDate, '')) AS buyingDate,
        ISNULL(C.unitProdCost, 0) AS prodUnitCost,
        RTRIM(ISNULL(C.CostYM, '')) AS costYM
      FROM dbo._TDAItem I WITH(NOLOCK)
      OUTER APPLY (
        SELECT TOP 1
          CAST(ISNULL(B.DomPrice, B.Price) AS FLOAT) AS DomPrice,
          B.BuyingAccDate
        FROM dbo._TPUBuyingAcc B WITH(NOLOCK)
        WHERE B.CompanySeq = 1 AND B.ItemSeq = I.ItemSeq
          AND ISNULL(B.DomPrice, B.Price) > 0 AND ISNULL(B.IsReturn, '0') <> '1'
        ORDER BY B.BuyingAccDate DESC, B.BuyingAccSeq DESC
      ) P
      OUTER APPLY (
        SELECT TOP 1
          K.CostYM,
          CASE WHEN MAX(ISNULL(R.ProdQty, 0)) > 0
               THEN CAST(SUM(R.ProdCost - R.RevProcCost) / MAX(R.ProdQty) AS FLOAT)
               ELSE 0 END AS unitProdCost
        FROM dbo._TESMCProdFGoodCostResult R WITH(NOLOCK)
        JOIN dbo._TESMDCostKey K WITH(NOLOCK)
          ON R.CompanySeq = K.CompanySeq AND R.CostKeySeq = K.CostKeySeq
        WHERE R.CompanySeq = 1 AND R.CostUnit = 1 AND K.SMCostMng = 5512001
          AND R.ItemSeq = I.ItemSeq AND R.ProdQty > 0
        GROUP BY K.CostYM
        ORDER BY K.CostYM DESC
      ) C
      WHERE I.CompanySeq = 1 AND I.ItemSeq IN (${seqListSql});
    `);

    for (const pr of priceRows) {
      const seq = Number(pr.ItemSeq);
      const assetSeq = Number(pr.assetSeq ?? 6);
      const buyingPrice = Number(pr.buyingPrice ?? 0);
      const buyingDate = String(pr.buyingDate ?? "");
      const prodUnitCost = Number(pr.prodUnitCost ?? 0);
      const costYM = String(pr.costYM ?? "");

      let unitPriceKrw = 0;
      let priceSource = "-";
      if (assetSeq === 2 || assetSeq === 4) {
        if (prodUnitCost > 0) {
          unitPriceKrw = Math.round(prodUnitCost * 100) / 100;
          priceSource = `실제원가(${costYM.slice(0, 4)}-${costYM.slice(4, 6)})`;
        } else if (buyingPrice > 0) {
          unitPriceKrw = Math.round(buyingPrice * 100) / 100;
          priceSource = `입고정산(${buyingDate.slice(0, 4)}-${buyingDate.slice(4, 6)})`;
        }
      } else {
        if (buyingPrice > 0) {
          unitPriceKrw = Math.round(buyingPrice * 100) / 100;
          priceSource = `입고정산(${buyingDate.slice(0, 4)}-${buyingDate.slice(4, 6)})`;
        } else if (prodUnitCost > 0) {
          unitPriceKrw = Math.round(prodUnitCost * 100) / 100;
          priceSource = `실제원가(${costYM.slice(0, 4)}-${costYM.slice(4, 6)})`;
        }
      }
      priceMap.set(seq, { unitPriceKrw, priceSource });
    }
  }

  // 표준원가 BOM 등록 여부 확인
  const stdBomPairSet = new Set<string>();
  if (selectedVersionCode) {
    const stdBoms = await db.$queryRaw<
      Array<{ parentItemCode: string; childItemCode: string }>
    >`
      SELECT parentItemCode, childItemCode
      FROM dbo.DuksanBI_StdBomRouting
      WHERE versionCode = ${selectedVersionCode}
    `;
    for (const b of stdBoms) {
      stdBomPairSet.add(
        `${String(b.parentItemCode).trim().toUpperCase()}_${String(b.childItemCode).trim().toUpperCase()}`
      );
    }
  }

  const rootPriceInfo = priceMap.get(targetItemSeq) ?? {
    unitPriceKrw: 0,
    priceSource: "-",
  };
  const rootItemNo = String(targetMeta?.itemNo ?? itemNoInput ?? "").trim();

  let activeProdCount = 0;
  let discontinuedCount = 0;
  let registeredInStdCount = 0;

  const rows: ErpReverseBomRow[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const seq = Number(r.Seq ?? i + 1);
    const parentSeq = Number(r.ParentSeq ?? 0);
    const sort = Number(r.Sort ?? i + 1);
    const treeLevel = Number(r.TreeLevel ?? 1);
    const itemSeq = Number(r.ItemSeq ?? 0);
    const nodeName = String(r.NodeName ?? "").trim();
    const nodeImg = String(r.NodeImg ?? "ProdItem").trim();
    const needQtyNumerator = Number(r.NeedQtyNumerator ?? 1);
    const needQtyDenominator = Number(r.NeedQtyDenominator ?? 1);
    const prodQtyPerMatUnit = Number(r.Qty ?? 1);
    const rev = String(r.ItemBOMRev ?? "00").trim();
    const itemName = String(r.ItemName ?? "").trim();
    const itemNo = String(r.ItemNo ?? "").trim();
    const spec = String(r.Spec ?? "").trim();
    const unitName = String(r.UnitName ?? "EA").trim();
    const assetSeq = Number(r.AssetSeq ?? 6008002);
    const assetName = String(r.AssetName ?? "제품").trim();
    const smStatusName = String(r.SMStatusName ?? "사용").trim();
    const lastUserName = String(r.LastUserName ?? "").trim();
    const lastDateTime = formatDateTime(r.LastDateTime as Date | string | null);

    const isDiscontinued =
      smStatusName.includes("폐기") || itemName.includes("◈폐기◈");
    if (filter?.hideDiscontinued && isDiscontinued && treeLevel > 1) {
      continue;
    }

    if (treeLevel > 1) {
      if (isDiscontinued) discontinuedCount += 1;
      else activeProdCount += 1;
    }

    const unitNeedQty =
      treeLevel === 1
        ? 1
        : needQtyDenominator > 0
          ? Number((needQtyNumerator / needQtyDenominator).toFixed(6))
          : prodQtyPerMatUnit > 0
            ? Number((1 / prodQtyPerMatUnit).toFixed(6))
            : 1;

    const pInfo = priceMap.get(itemSeq) ?? {
      unitPriceKrw: 0,
      priceSource: "-",
    };

    const matCostContributionKrw =
      treeLevel === 1
        ? Math.round(rootPriceInfo.unitPriceKrw)
        : Math.round(rootPriceInfo.unitPriceKrw * unitNeedQty);

    const isRegisteredInStdBom =
      treeLevel > 1 &&
      stdBomPairSet.has(`${itemNo.toUpperCase()}_${rootItemNo.toUpperCase()}`);
    if (isRegisteredInStdBom) registeredInStdCount += 1;

    rows.push({
      rowKey: `${seq}-${itemSeq}-${i}`,
      seq,
      parentSeq,
      sort,
      treeLevel,
      itemSeq,
      nodeName,
      nodeImg,
      needQtyNumerator,
      needQtyDenominator,
      unitNeedQty,
      prodQtyPerMatUnit: Number(prodQtyPerMatUnit.toFixed(4)),
      itemBomRev: rev,
      itemName,
      itemNo,
      spec,
      unitName,
      assetSeq,
      assetName,
      smStatusName,
      lastUserName,
      lastDateTime,
      erpUnitPriceKrw: pInfo.unitPriceKrw,
      erpPriceSource: pInfo.priceSource,
      matCostContributionKrw,
      isRegisteredInStdBom,
    });
  }

  return {
    versions,
    selectedVersionCode,
    materialCandidates,
    selectedMaterial: {
      itemSeq: targetItemSeq,
      itemNo: rootItemNo,
      itemName: resolvedItemName,
      spec: String(targetMeta?.spec ?? ""),
      unitName: String(targetMeta?.unitName ?? "EA"),
      assetName: String(targetMeta?.assetName ?? "원자재"),
      itemBomRev,
      stdQty,
      erpUnitPriceKrw: rootPriceInfo.unitPriceKrw,
      erpPriceSource: rootPriceInfo.priceSource,
    },
    totals: {
      totalRowCount: rows.length,
      activeProdCount,
      discontinuedCount,
      registeredInStdCount,
    },
    rows,
  };
}

/**
 * 역전개된 모품목(제품/반제품)들에 대해 현재 자재의 단가 및 모-자 BOM 소요량을
 * 표준원가 버전(STDCOST_0001 + STDCOST_0002 + STDCOST_0003)에 일괄 반영
 */
export async function applyReverseBomToStdCostVersion(input: {
  versionCode: string;
  material: {
    itemNo: string;
    itemName: string;
    spec: string;
    unitName: string;
    assetName: string;
    erpUnitPriceKrw: number;
    erpPriceSource: string;
  };
  parentProducts: Array<{
    itemNo: string;
    itemName: string;
    spec: string;
    unitName: string;
    assetName: string;
    unitNeedQty: number;
    prodQtyPerMatUnit: number;
    erpUnitPriceKrw: number;
  }>;
}): Promise<{
  syncedParentCount: number;
  syncedBomCount: number;
}> {
  const { db, actor } = await resolveStdCostContext();

  if (!input.versionCode || !input.material.itemNo || !input.parentProducts.length) {
    throw new Error("표준원가에 반영할 역전개 모품목을 1건 이상 선택해 주세요.");
  }

  // 1) 기준 자재(원자재/부자재)를 STDCOST_0001 품목단가 마스터에 등록/갱신
  const matType = input.material.assetName.includes("부자재")
    ? "SUB"
    : input.material.assetName.includes("반제품")
      ? "HALF"
      : "RAW";
  const matPrice = Math.max(0, Math.round(input.material.erpUnitPriceKrw));
  const matMpId = `MP_${input.versionCode}_${input.material.itemNo}`;
  const matRemark = `ERP BOM역전개(_SPDReversBOMQuery) 자재연동 (${input.material.erpPriceSource})`;

  await db.$executeRaw`
    MERGE dbo.DuksanBI_StdMaterialPrice AS target
    USING (SELECT ${input.versionCode} AS versionCode, ${input.material.itemNo} AS itemCode) AS src
    ON (target.versionCode = src.versionCode AND target.itemCode = src.itemCode)
    WHEN MATCHED THEN
      UPDATE SET
        itemName = ${input.material.itemName},
        spec = ${input.material.spec || null},
        unit = ${input.material.unitName || "EA"},
        foreignUnitPrice = CASE WHEN ${matPrice} > 0 THEN ${matPrice} ELSE target.foreignUnitPrice END,
        stdUnitPriceKrw = CASE WHEN ${matPrice} > 0 THEN ${matPrice} ELSE target.stdUnitPriceKrw END,
        remark = ${matRemark},
        updatedAt = GETDATE()
    WHEN NOT MATCHED THEN
      INSERT (id, versionCode, itemCode, itemName, itemType, spec, unit, currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw, vendorName, remark, updatedAt)
      VALUES (${matMpId}, ${input.versionCode}, ${input.material.itemNo}, ${input.material.itemName}, ${matType}, ${input.material.spec || null}, ${input.material.unitName || "EA"}, N'KRW', ${matPrice}, 1, 0, ${matPrice}, N'ERP BOM역전개 연동', ${matRemark}, GETDATE());
  `;

  let syncedParentCount = 0;
  let syncedBomCount = 0;

  // 2) 선택된 상위 모품목(제품/반제품) 등록 및 모-자 BOM 라우팅 등록
  for (const prod of input.parentProducts) {
    if (!prod.itemNo || prod.itemNo === input.material.itemNo) continue;

    const cleanName = prod.itemName.replace("◈폐기◈", "").trim();
    const prodType = prod.assetName.includes("반제품") ? "HALF" : "FIN";
    const prodPrice = Math.max(0, Math.round(prod.erpUnitPriceKrw));
    const prodMpId = `MP_${input.versionCode}_${prod.itemNo}`;

    await db.$executeRaw`
      MERGE dbo.DuksanBI_StdMaterialPrice AS target
      USING (SELECT ${input.versionCode} AS versionCode, ${prod.itemNo} AS itemCode) AS src
      ON (target.versionCode = src.versionCode AND target.itemCode = src.itemCode)
      WHEN MATCHED AND target.stdUnitPriceKrw <= 0 AND ${prodPrice} > 0 THEN
        UPDATE SET
          foreignUnitPrice = ${prodPrice},
          stdUnitPriceKrw = ${prodPrice},
          updatedAt = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (id, versionCode, itemCode, itemName, itemType, spec, unit, currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw, vendorName, remark, updatedAt)
        VALUES (${prodMpId}, ${input.versionCode}, ${prod.itemNo}, ${cleanName}, ${prodType}, ${prod.spec || null}, ${prod.unitName || "EA"}, N'KRW', ${prodPrice}, 1, 0, ${prodPrice}, N'ERP BOM역전개 모품목', N'ERP BOM역전개(_SPDReversBOMQuery) 연동', GETDATE());
    `;
    syncedParentCount += 1;

    const netQty = prod.unitNeedQty > 0 ? prod.unitNeedQty : 1;
    const lossRate = 0;
    const yieldRate = 98.5;
    const stdInputQty = Number(
      ((netQty * (1 + lossRate / 100)) / (yieldRate / 100)).toFixed(6)
    );
    const bomId = `BOM_${input.versionCode}_${prod.itemNo}_${input.material.itemNo}`;
    const bomRemark = `ERP BOM역전개 연동 (자재1단위당 생산량: ${prod.prodQtyPerMatUnit})`;

    await db.$executeRaw`
      MERGE dbo.DuksanBI_StdBomRouting AS target
      USING (
        SELECT
          ${input.versionCode} AS versionCode,
          ${prod.itemNo} AS parentItemCode,
          ${input.material.itemNo} AS childItemCode
      ) AS src
      ON (
        target.versionCode = src.versionCode
        AND target.parentItemCode = src.parentItemCode
        AND target.childItemCode = src.childItemCode
      )
      WHEN MATCHED THEN
        UPDATE SET
          netQty = ${netQty},
          lossRate = ${lossRate},
          yieldRate = ${yieldRate},
          stdInputQty = ${stdInputQty},
          remark = ${bomRemark},
          updatedAt = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (
          id, versionCode, parentItemCode, childItemCode, seqNo,
          netQty, lossRate, yieldRate, stdInputQty,
          workCenterCode, stdWorkHours, isOutsourced, outsourceVendor, outsourceUnitCost, remark, updatedAt
        )
        VALUES (
          ${bomId}, ${input.versionCode}, ${prod.itemNo}, ${input.material.itemNo}, 1,
          ${netQty}, ${lossRate}, ${yieldRate}, ${stdInputQty},
          'WC_SYN_01', 0.15, 0, NULL, 0, ${bomRemark}, GETDATE()
        );
    `;
    syncedBomCount += 1;
  }

  // 3) 다단계 원가 적상 SP 실행
  await db.$executeRaw`
    EXEC dbo.DuksanBI_SP_STDCOST_ROLLUP_BATCH
      @VersionCode = ${input.versionCode},
      @ExecutedBy = ${actor}
  `;

  revalidatePath("/");
  return {
    syncedParentCount,
    syncedBomCount,
  };
}

