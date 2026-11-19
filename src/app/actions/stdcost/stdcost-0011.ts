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

function escapeXml(str: string | undefined | null): string {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export interface ErpBomParentItemRow {
  rowKey: string;
  itemSeqTree: number;
  itemNoTree: string;
  itemNameTree: string;
  itemSpecTree: string;
  unit: string;
  assetSeq: number;
  assetName: string;
  itemClassName: string;
  smStatus: number;
  smStatusName: string;
  itemBomRevTree: string;
  childCount: number;
  isRegisteredInStdBom: boolean;
}

export interface ErpBomTreeNodeRow {
  seq: number;
  parentSeq: number;
  level: number;
  sort: number;
  nodeImg: string;
  nodeName: string;
  itemSeqTree: number;
  itemBomRevTree: string;
  itemRemark: string;
  // 상세 품목/원가 보강 정보
  itemNo: string;
  itemName: string;
  spec: string;
  unitName: string;
  assetSeq: number;
  assetName: string;
  needQtyNumerator: number;
  needQtyDenominator: number;
  netQty: number;
  inLossRate: number;
  outLossRate: number;
  erpUnitPriceKrw: number;
  erpPriceSource: string;
  estMaterialCostKrw: number;
}

export interface StdCost0011Filter {
  versionCode?: string;
  itemNameTree?: string;
  itemNoTree?: string;
  itemSpecTree?: string;
  itemClassKeyword?: string;
  assetSeq?: string;
  smStatus?: string;
  metaOnly?: boolean;
}

export interface StdCost0011PageData {
  versions: StdCostVersionDto[];
  selectedVersionCode: string;
  assetOptions: Array<{ assetSeq: number; assetName: string }>;
  totals: {
    totalParentCount: number;
    registeredStdBomParentCount: number;
  };
  rows: ErpBomParentItemRow[];
}

export async function getStdCost0011Data(
  filter?: StdCost0011Filter
): Promise<StdCost0011PageData> {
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

  const assetOptions = await db.$queryRawUnsafe<
    Array<{ assetSeq: number; assetName: string }>
  >(`
    SELECT AssetSeq AS assetSeq, AssetName AS assetName
    FROM dbo._TDAItemAsset WITH(NOLOCK)
    WHERE CompanySeq = 1 AND AssetSeq IN (2, 4, 1, 5, 6, 7)
    ORDER BY CASE AssetSeq WHEN 2 THEN 1 WHEN 4 THEN 2 WHEN 1 THEN 3 ELSE 9 END, AssetSeq;
  `);

  const stdBomParentSet = new Set<string>();
  if (selectedVersionCode) {
    const stdBomParents = await db.$queryRaw<Array<{ parentItemCode: string }>>`
      SELECT DISTINCT parentItemCode
      FROM dbo.DuksanBI_StdBomRouting
      WHERE versionCode = ${selectedVersionCode}
    `;
    for (const p of stdBomParents) {
      stdBomParentSet.add(String(p.parentItemCode).trim().toUpperCase());
    }
  }

  if (filter?.metaOnly) {
    return {
      versions,
      selectedVersionCode,
      assetOptions,
      totals: {
        totalParentCount: 0,
        registeredStdBomParentCount: stdBomParentSet.size,
      },
      rows: [],
    };
  }

  const assetTag =
    filter?.assetSeq && filter.assetSeq !== "ALL"
      ? `<AssetSeq>${escapeXml(filter.assetSeq)}</AssetSeq>`
      : `<AssetSeq />`;
  const smStatusTag =
    filter?.smStatus && filter.smStatus !== "ALL"
      ? `<SMStatus>${escapeXml(filter.smStatus)}</SMStatus>`
      : `<SMStatus />`;

  const xmlDocument = `<ROOT>
  <DataBlock2>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock2</TABLE_NAME>
    <IsChangedMst>1</IsChangedMst>
    <ItemNameTree>${escapeXml(filter?.itemNameTree?.trim())}</ItemNameTree>
    <UMItemClass />
    <ItemNoTree>${escapeXml(filter?.itemNoTree?.trim())}</ItemNoTree>
    ${assetTag}
    <ItemSpecTree>${escapeXml(filter?.itemSpecTree?.trim())}</ItemSpecTree>
    ${smStatusTag}
  </DataBlock2>
</ROOT>`;

  const rawRows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(`
    EXEC dbo._SPDBOMListQuery
      @xmlDocument = N'${xmlDocument.replace(/'/g, "''")}',
      @xmlFlags = 2,
      @ServiceSeq = 1874,
      @WorkingTag = N'',
      @CompanySeq = 1,
      @LanguageSeq = 1,
      @UserSeq = 260,
      @PgmSeq = 3281;
  `);

  // 모품목별 자품목 개수(_TPDBOM) 조회
  const bomCountRows = await db.$queryRawUnsafe<
    Array<{ ItemSeq: number; cnt: number }>
  >(`
    SELECT ItemSeq, COUNT(*) AS cnt
    FROM dbo._TPDBOM WITH(NOLOCK)
    WHERE CompanySeq = 1 AND ItemSeq > 0
    GROUP BY ItemSeq;
  `);
  const bomCountMap = new Map<number, number>();
  for (const bc of bomCountRows) {
    bomCountMap.set(Number(bc.ItemSeq), Number(bc.cnt));
  }

  const classKw = filter?.itemClassKeyword?.trim().toLowerCase() || "";
  let registeredCount = 0;

  const rows: ErpBomParentItemRow[] = [];
  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const itemSeqTree = Number(r.ItemSeqTree ?? 0);
    const itemNoTree = String(r.ItemNoTree ?? "").trim();
    const itemNameTree = String(r.ItemNameTree ?? "").trim();
    const itemSpecTree = String(r.ItemSpecTree ?? "").trim();
    const unit = String(r.Unit ?? "EA").trim();
    const assetSeq = Number(r.AssetSeq ?? 2);
    const assetName = String(r.AssetName ?? "제품").trim();
    const itemClassName = String(r.ItemClassName ?? "").trim();
    const smStatus = Number(r.SMStatus ?? 2001001);
    const smStatusName = String(r.SMStatusName ?? "사용").trim();

    if (classKw && !itemClassName.toLowerCase().includes(classKw)) {
      continue;
    }

    const isRegisteredInStdBom = stdBomParentSet.has(itemNoTree.toUpperCase());
    if (isRegisteredInStdBom) registeredCount += 1;

    rows.push({
      rowKey: `${itemSeqTree}-${i}`,
      itemSeqTree,
      itemNoTree,
      itemNameTree,
      itemSpecTree,
      unit,
      assetSeq,
      assetName,
      itemClassName,
      smStatus,
      smStatusName,
      itemBomRevTree: "00",
      childCount: bomCountMap.get(itemSeqTree) ?? 0,
      isRegisteredInStdBom,
    });

    if (rows.length >= 600) break;
  }

  return {
    versions,
    selectedVersionCode,
    assetOptions,
    totals: {
      totalParentCount: rows.length,
      registeredStdBomParentCount: registeredCount,
    },
    rows,
  };
}

/**
 * 좌측 모품목 클릭 시 우측 BOM 트리 전개 조회 (_SPDBOMTreeQuery @ServiceSeq=1874, @PgmSeq=3281)
 * + 각 노드의 소요량(_TPDBOM) 및 ERP 최근 단가(_TPUBuyingAcc / _TESMCProdFGoodCostResult) 보강
 */
export async function getStdCost0011BomTree(params: {
  itemSeqTree: number;
  itemBomRevTree?: string;
  itemSpecTree?: string;
  unit?: string;
}): Promise<{
  nodes: ErpBomTreeNodeRow[];
  summary: {
    childNodeCount: number;
    estTotalMatCostKrw: number;
  };
}> {
  const { db } = await resolveStdCostContext();

  const rev = params.itemBomRevTree?.trim() || "00";
  const spec = params.itemSpecTree?.trim() || "";
  const unit = params.unit?.trim() || "EA";

  const xmlDocument = `<ROOT>
  <DataBlock2>
    <WorkingTag>A</WorkingTag>
    <IDX_NO>1</IDX_NO>
    <Status>0</Status>
    <DataSeq>1</DataSeq>
    <Selected>1</Selected>
    <TABLE_NAME>DataBlock2</TABLE_NAME>
    <IsChangedMst>0</IsChangedMst>
    <ItemSpecTree>${escapeXml(spec)}</ItemSpecTree>
    <Unit>${escapeXml(unit)}</Unit>
    <ItemSeqTree>${params.itemSeqTree}</ItemSeqTree>
    <ItemBomRevTree>${escapeXml(rev)}</ItemBomRevTree>
  </DataBlock2>
</ROOT>`;

  const rawTree = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(`
    EXEC dbo._SPDBOMTreeQuery
      @xmlDocument = N'${xmlDocument.replace(/'/g, "''")}',
      @xmlFlags = 2,
      @ServiceSeq = 1874,
      @WorkingTag = N'',
      @CompanySeq = 1,
      @LanguageSeq = 1,
      @UserSeq = 260,
      @PgmSeq = 3281;
  `);

  if (rawTree.length === 0) {
    return {
      nodes: [],
      summary: { childNodeCount: 0, estTotalMatCostKrw: 0 },
    };
  }

  // 트리 내 모든 ItemSeqTree 수집하여 품목정보·단가·_TPDBOM 소요량 일괄 조회
  const itemSeqs = Array.from(
    new Set(
      rawTree
        .map((n) => Number(n.ItemSeqTree ?? 0))
        .filter((seq) => seq > 0)
    )
  );

  const itemMetaMap = new Map<
    number,
    {
      itemNo: string;
      itemName: string;
      spec: string;
      unitName: string;
      assetSeq: number;
      assetName: string;
      buyingPrice: number;
      buyingDate: string;
      prodUnitCost: number;
      costYM: string;
    }
  >();

  if (itemSeqs.length > 0) {
    const seqListSql = itemSeqs.join(",");
    const metaRows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(`
      SELECT
        I.ItemSeq,
        RTRIM(I.ItemNo) AS itemNo,
        RTRIM(I.ItemName) AS itemName,
        RTRIM(ISNULL(I.Spec, '')) AS spec,
        RTRIM(ISNULL(U.UnitName, 'EA')) AS unitName,
        ISNULL(I.AssetSeq, 6) AS assetSeq,
        RTRIM(ISNULL(A.AssetName, N'원자재')) AS assetName,
        ISNULL(P.DomPrice, 0) AS buyingPrice,
        RTRIM(ISNULL(P.BuyingAccDate, '')) AS buyingDate,
        ISNULL(C.unitProdCost, 0) AS prodUnitCost,
        RTRIM(ISNULL(C.CostYM, '')) AS costYM
      FROM dbo._TDAItem I WITH(NOLOCK)
      LEFT JOIN dbo._TDAUnit U WITH(NOLOCK)
        ON I.CompanySeq = U.CompanySeq AND I.UnitSeq = U.UnitSeq
      LEFT JOIN dbo._TDAItemAsset A WITH(NOLOCK)
        ON I.CompanySeq = A.CompanySeq AND I.AssetSeq = A.AssetSeq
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

    for (const m of metaRows) {
      itemMetaMap.set(Number(m.ItemSeq), {
        itemNo: String(m.itemNo ?? ""),
        itemName: String(m.itemName ?? ""),
        spec: String(m.spec ?? ""),
        unitName: String(m.unitName ?? "EA"),
        assetSeq: Number(m.assetSeq ?? 6),
        assetName: String(m.assetName ?? ""),
        buyingPrice: Number(m.buyingPrice ?? 0),
        buyingDate: String(m.buyingDate ?? ""),
        prodUnitCost: Number(m.prodUnitCost ?? 0),
        costYM: String(m.costYM ?? ""),
      });
    }
  }

  // _TPDBOM 테이블에서 모-자 소요량 정보 조회
  const bomRelMap = new Map<
    string,
    {
      needQtyNumerator: number;
      needQtyDenominator: number;
      inLossRate: number;
      outLossRate: number;
    }
  >();

  if (itemSeqs.length > 0) {
    const seqListSql = itemSeqs.join(",");
    const bomRelRows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(`
      SELECT
        ItemSeq,
        SubItemSeq,
        CAST(ISNULL(NeedQtyNumerator, 1) AS FLOAT) AS needQtyNumerator,
        CAST(ISNULL(NeedQtyDenominator, 1) AS FLOAT) AS needQtyDenominator,
        CAST(ISNULL(InLossRate, 0) AS FLOAT) AS inLossRate,
        CAST(ISNULL(OutLossRate, 0) AS FLOAT) AS outLossRate
      FROM dbo._TPDBOM WITH(NOLOCK)
      WHERE CompanySeq = 1
        AND ItemSeq IN (${seqListSql});
    `);
    for (const br of bomRelRows) {
      bomRelMap.set(`${Number(br.ItemSeq)}_${Number(br.SubItemSeq)}`, {
        needQtyNumerator: Number(br.needQtyNumerator || 1),
        needQtyDenominator: Number(br.needQtyDenominator || 1),
        inLossRate: Number(br.inLossRate || 0),
        outLossRate: Number(br.outLossRate || 0),
      });
    }
  }

  // Seq -> ItemSeqTree 매핑
  const seqToItemSeq = new Map<number, number>();
  for (const r of rawTree) {
    seqToItemSeq.set(Number(r.Seq ?? 0), Number(r.ItemSeqTree ?? 0));
  }

  let estTotalMatCostKrw = 0;

  const nodes: ErpBomTreeNodeRow[] = rawTree.map((r) => {
    const seq = Number(r.Seq ?? 0);
    const parentSeq = Number(r.ParentSeq ?? 0);
    const level = Number(r.Level ?? 1);
    const sort = Number(r.Sort ?? seq);
    const nodeImg = String(r.NodeImg ?? "MatItem").trim();
    const nodeName = String(r.NodeName ?? "").trim();
    const itemSeqTree = Number(r.ItemSeqTree ?? 0);
    const itemBomRevTree = String(r.ItemBomRevTree ?? "00").trim();
    const itemRemark = String(r.ItemRemark ?? "").trim();

    const meta = itemMetaMap.get(itemSeqTree);
    const parentItemSeq = seqToItemSeq.get(parentSeq) ?? params.itemSeqTree;
    const rel = bomRelMap.get(`${parentItemSeq}_${itemSeqTree}`);

    // NodeName 끝부분의 소요량 파싱 폴백 (예: "...[00] 0.0400000000EA")
    let parsedQty = 1;
    const matchQty = nodeName.match(/\]\s*([0-9.]+)/);
    if (matchQty && matchQty[1]) {
      const q = parseFloat(matchQty[1]);
      if (!Number.isNaN(q) && q > 0) parsedQty = q;
    }

    const num = rel?.needQtyNumerator ?? parsedQty;
    const den = rel && rel.needQtyDenominator > 0 ? rel.needQtyDenominator : 1;
    const netQty = level === 1 ? 1 : Number((num / den).toFixed(6));
    const inLossRate = rel?.inLossRate ?? 0;
    const outLossRate = rel?.outLossRate ?? 0;

    let erpUnitPriceKrw = 0;
    let erpPriceSource = "-";
    if (meta) {
      if (meta.assetSeq === 2 || meta.assetSeq === 4) {
        if (meta.prodUnitCost > 0) {
          erpUnitPriceKrw = Math.round(meta.prodUnitCost * 100) / 100;
          erpPriceSource = `실제원가(${meta.costYM.slice(0, 4)}-${meta.costYM.slice(4, 6)})`;
        } else if (meta.buyingPrice > 0) {
          erpUnitPriceKrw = Math.round(meta.buyingPrice * 100) / 100;
          erpPriceSource = `입고정산(${meta.buyingDate.slice(0, 4)}-${meta.buyingDate.slice(4, 6)})`;
        }
      } else {
        if (meta.buyingPrice > 0) {
          erpUnitPriceKrw = Math.round(meta.buyingPrice * 100) / 100;
          erpPriceSource = `입고정산(${meta.buyingDate.slice(0, 4)}-${meta.buyingDate.slice(4, 6)})`;
        } else if (meta.prodUnitCost > 0) {
          erpUnitPriceKrw = Math.round(meta.prodUnitCost * 100) / 100;
          erpPriceSource = `실제원가(${meta.costYM.slice(0, 4)}-${meta.costYM.slice(4, 6)})`;
        }
      }
    }

    const estMaterialCostKrw =
      level === 1
        ? Math.round(erpUnitPriceKrw)
        : Math.round(
            netQty * (1 + (inLossRate + outLossRate) / 100) * erpUnitPriceKrw
          );

    if (level > 1) {
      estTotalMatCostKrw += estMaterialCostKrw;
    }

    return {
      seq,
      parentSeq,
      level,
      sort,
      nodeImg,
      nodeName,
      itemSeqTree,
      itemBomRevTree,
      itemRemark,
      itemNo: meta?.itemNo || "",
      itemName: meta?.itemName || nodeName,
      spec: meta?.spec || "",
      unitName: meta?.unitName || "EA",
      assetSeq: meta?.assetSeq ?? 6,
      assetName: meta?.assetName || (level === 1 ? "제품" : "원자재"),
      needQtyNumerator: num,
      needQtyDenominator: den,
      netQty,
      inLossRate,
      outLossRate,
      erpUnitPriceKrw,
      erpPriceSource,
      estMaterialCostKrw,
    };
  });

  return {
    nodes,
    summary: {
      childNodeCount: Math.max(0, nodes.length - 1),
      estTotalMatCostKrw: Math.round(estTotalMatCostKrw),
    },
  };
}

/**
 * 선택한 ERP 모품목들의 BOM(_SPDBOMTreeQuery / _TPDBOM) 및 자품목 단가를
 * 표준원가 버전(STDCOST_0001 품목단가 + STDCOST_0002 표준BOM + STDCOST_0003 원가적상)에 일괄 반영
 */
export async function applyErpBomToStdCostVersion(input: {
  versionCode: string;
  parents: Array<{
    itemSeqTree: number;
    itemNoTree: string;
    itemNameTree: string;
    itemSpecTree: string;
    unit: string;
    itemBomRevTree?: string;
  }>;
}): Promise<{
  syncedParentCount: number;
  syncedBomLineCount: number;
  syncedItemCount: number;
}> {
  const { db, actor } = await resolveStdCostContext();

  if (!input.versionCode || !input.parents.length) {
    throw new Error("표준원가 BOM으로 반영할 모품목을 1건 이상 선택해 주세요.");
  }

  let syncedParentCount = 0;
  let syncedBomLineCount = 0;
  let syncedItemCount = 0;

  for (const p of input.parents) {
    const treeRes = await getStdCost0011BomTree({
      itemSeqTree: p.itemSeqTree,
      itemBomRevTree: p.itemBomRevTree || "00",
      itemSpecTree: p.itemSpecTree,
      unit: p.unit,
    });

    if (treeRes.nodes.length === 0) continue;
    syncedParentCount += 1;

    // Seq -> Node 매핑
    const seqToNode = new Map<number, ErpBomTreeNodeRow>();
    for (const n of treeRes.nodes) {
      seqToNode.set(n.seq, n);

      if (!n.itemNo) continue;
      const itemType =
        n.assetSeq === 2
          ? "FIN"
          : n.assetSeq === 4
          ? "HALF"
          : n.assetSeq === 7
          ? "SUB"
          : "RAW";
      const mpId = `MP_${input.versionCode}_${n.itemNo}`;
      const price = Math.max(0, Math.round(n.erpUnitPriceKrw));
      const remark = `ERP BOM조회(_SPDBOMTreeQuery) 연동 (${n.erpPriceSource})`;

      await db.$executeRaw`
        MERGE dbo.DuksanBI_StdMaterialPrice AS target
        USING (SELECT ${input.versionCode} AS versionCode, ${n.itemNo} AS itemCode) AS src
        ON (target.versionCode = src.versionCode AND target.itemCode = src.itemCode)
        WHEN MATCHED AND (target.stdUnitPriceKrw <= 0 AND ${price} > 0) THEN
          UPDATE SET
            foreignUnitPrice = ${price},
            stdUnitPriceKrw = ${price},
            remark = ${remark},
            updatedAt = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (id, versionCode, itemCode, itemName, itemType, spec, unit, currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw, vendorName, remark, updatedAt)
          VALUES (${mpId}, ${input.versionCode}, ${n.itemNo}, ${n.itemName}, ${itemType}, ${n.spec || null}, ${n.unitName || "EA"}, N'KRW', ${price}, 1, 0, ${price}, N'ERP BOM 연동', ${remark}, GETDATE());
      `;
      syncedItemCount += 1;
    }

    // 모-자 관계(Level >= 2)를 DuksanBI_StdBomRouting에 저장
    let seqIdx = 1;
    for (const childNode of treeRes.nodes) {
      if (childNode.level <= 1) continue;
      const parentNode =
        seqToNode.get(childNode.parentSeq) ?? treeRes.nodes[0];
      if (!parentNode?.itemNo || !childNode.itemNo) continue;
      if (parentNode.itemNo === childNode.itemNo) continue;

      const netQty = childNode.netQty > 0 ? childNode.netQty : 1;
      const lossRate = Number(
        (childNode.inLossRate + childNode.outLossRate).toFixed(2)
      );
      const yieldRate = 98.5;
      const stdInputQty = Number(
        ((netQty * (1 + lossRate / 100)) / (yieldRate / 100)).toFixed(6)
      );
      const bomId = `BOM_${input.versionCode}_${parentNode.itemNo}_${childNode.itemNo}`;
      const remark = `ERP BOM조회(_SPDBOMTreeQuery 차수:${childNode.itemBomRevTree}) 연동`;

      await db.$executeRaw`
        MERGE dbo.DuksanBI_StdBomRouting AS target
        USING (
          SELECT
            ${input.versionCode} AS versionCode,
            ${parentNode.itemNo} AS parentItemCode,
            ${childNode.itemNo} AS childItemCode
        ) AS src
        ON (
          target.versionCode = src.versionCode
          AND target.parentItemCode = src.parentItemCode
          AND target.childItemCode = src.childItemCode
        )
        WHEN MATCHED THEN
          UPDATE SET
            seqNo = ${seqIdx},
            netQty = ${netQty},
            lossRate = ${lossRate},
            yieldRate = ${yieldRate},
            stdInputQty = ${stdInputQty},
            remark = ${remark},
            updatedAt = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (
            id, versionCode, parentItemCode, childItemCode, seqNo,
            netQty, lossRate, yieldRate, stdInputQty,
            workCenterCode, stdWorkHours, isOutsourced, outsourceVendor, outsourceUnitCost, remark, updatedAt
          )
          VALUES (
            ${bomId}, ${input.versionCode}, ${parentNode.itemNo}, ${childNode.itemNo}, ${seqIdx},
            ${netQty}, ${lossRate}, ${yieldRate}, ${stdInputQty},
            'WC_SYN_01', 0.15, 0, NULL, 0, ${remark}, GETDATE()
          );
      `;
      seqIdx += 1;
      syncedBomLineCount += 1;
    }
  }

  // 다단계 표준원가 적상 SP 실행
  await db.$executeRaw`
    EXEC dbo.DuksanBI_SP_STDCOST_ROLLUP_BATCH
      @VersionCode = ${input.versionCode},
      @ExecutedBy = ${actor}
  `;

  revalidatePath("/");
  return {
    syncedParentCount,
    syncedBomLineCount,
    syncedItemCount,
  };
}

