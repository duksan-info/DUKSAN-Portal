"use server";

import { getPrisma } from "@/lib/db";
import { requireStdCostMenuAccess } from "@/lib/stdcost-auth";
import { ensureStdCostInfrastructure } from "./stdcost-setup";
import type { StdCostVersionDto } from "./stdcost-0001";

async function resolveStdCostContext() {
  // 유효한 로그인 세션이 없으면 즉시 거부 (default DB / "ADMIN" 대체 실행 금지)
  const user = await requireStdCostMenuAccess("STDCOST_0005");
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

export interface ErpTdaItemDetailDTO {
  itemSeq: number;
  itemNo: string;
  itemName: string;
  trunName: string | null;
  itemEngName: string | null;
  spec: string | null;
  itemUnit: string;
  assetSeq: number;
  assetName: string;
  mappedStdItemType: "RAW" | "SUB" | "HALF" | "FIN";
  smStatus: number;
  smStatusName: string;
  itemClassLName: string | null;
  itemClassMName: string | null;
  itemClassSName: string | null;
  itemGrade: string | null;
  itemMaker: string | null;
  itemCapacity: string | null;
  itemWeightKg: number;
  itemVolumeL: number;
  itemSpecificGravity: number;
  itemPackUnit: string | null;
  itemPackKind: string | null;
  itemStockKind: string | null;
  itemMajorItemNo: string | null;
  itemMajorItemName: string | null;
  itemMajorItemSpec: string | null;
  itemStateOfMatter: string | null;
  casNo: string | null;
  msdsDangerClass: string | null;
  itemToxicYN: string;
  itemDangerYN: string;
  itemRestrictYN: string;
  itemBanYN: string;
  itemPermissonYN: string;
  itemAccidentYN: string;
  itemDrug1YN: string;
  itemStrategyYN: string;
  itemSpecialYN: string;
  isRegisteredInStdCost: boolean;
  stdUnitPriceKrw: number | null;
}

export interface StdCost0005FilterParams {
  versionCode?: string;
  keyword?: string;
  smStatusFilter?: "USE" | "DISCARD" | "ALL";
  assetFilter?: string; // ALL, FIN(제품), HALF(반제품), RAW(원자재), SUB(부자재), GOODS(상품)
  classLFilter?: string; // ALL or ItemClassLName
  hazardFilter?: "ALL" | "TOXIC" | "DANGER" | "REGULATED";
  stdCostRegFilter?: "ALL" | "REGISTERED" | "UNREGISTERED";
  page?: number;
  pageSize?: number;
  metaOnly?: boolean;
}

export interface StdCost0005DataResponse {
  versions: StdCostVersionDto[];
  activeVersion: StdCostVersionDto | null;
  classLOptions: string[];
  summaryCounts: {
    totalActive: number;
    finCount: number;
    halfCount: number;
    rawCount: number;
    subCount: number;
    goodsCount: number;
    stdCostRegisteredCount: number;
  };
  totalMatched: number;
  page: number;
  pageSize: number;
  items: ErpTdaItemDetailDTO[];
}

function mapErpAssetToStdType(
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

export async function getStdCost0005Data(
  params?: StdCost0005FilterParams
): Promise<StdCost0005DataResponse> {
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
  const kw = (params?.keyword || "").trim();
  const likeKw = `%${kw}%`;
  const smStatusFilter = params?.smStatusFilter || "USE";
  const assetFilter = params?.assetFilter || "ALL";
  const classLFilter = params?.classLFilter || "ALL";
  const hazardFilter = params?.hazardFilter || "ALL";
  const stdCostRegFilter = params?.stdCostRegFilter || "ALL";
  const page = Math.max(Number(params?.page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(params?.pageSize) || 50, 20), 200);
  const offset = (page - 1) * pageSize;

  if (params?.metaOnly) {
    const [summaryRaw, classLRaw] = await Promise.all([
      db.$queryRaw<any[]>`
        SELECT
          SUM(CASE WHEN SMStatus = 2001001 THEN 1 ELSE 0 END) AS totalActive,
          SUM(CASE WHEN SMStatus = 2001001 AND AssetSeq = 2 THEN 1 ELSE 0 END) AS finCount,
          SUM(CASE WHEN SMStatus = 2001001 AND AssetSeq = 4 THEN 1 ELSE 0 END) AS halfCount,
          SUM(CASE WHEN SMStatus = 2001001 AND AssetSeq = 6 THEN 1 ELSE 0 END) AS rawCount,
          SUM(CASE WHEN SMStatus = 2001001 AND AssetSeq IN (7, 10) THEN 1 ELSE 0 END) AS subCount,
          SUM(CASE WHEN SMStatus = 2001001 AND AssetSeq = 1 THEN 1 ELSE 0 END) AS goodsCount,
          (SELECT COUNT(*) FROM dbo.DuksanPortal_StdMaterialPrice WHERE versionCode = ${versionCode}) AS stdCostRegisteredCount
        FROM dbo.duksan_TDAItem
      `,
      db.$queryRaw<Array<{ ItemClassLName: string }>>`
        SELECT DISTINCT ItemClassLName
        FROM dbo.duksan_TDAItem
        WHERE ItemClassLName IS NOT NULL AND LTRIM(RTRIM(ItemClassLName)) <> ''
        ORDER BY ItemClassLName ASC
      `,
    ]);

    const sRow = summaryRaw[0] || {};
    return {
      versions,
      activeVersion,
      classLOptions: classLRaw.map((c) => String(c.ItemClassLName).trim()),
      summaryCounts: {
        totalActive: Number(sRow.totalActive || 0),
        finCount: Number(sRow.finCount || 0),
        halfCount: Number(sRow.halfCount || 0),
        rawCount: Number(sRow.rawCount || 0),
        subCount: Number(sRow.subCount || 0),
        goodsCount: Number(sRow.goodsCount || 0),
        stdCostRegisteredCount: Number(sRow.stdCostRegisteredCount || 0),
      },
      totalMatched: 0,
      page,
      pageSize,
      items: [],
    };
  }

  const [summaryRaw, classLRaw, matchedCountRaw, itemsRaw] = await Promise.all([
    db.$queryRaw<any[]>`
      SELECT
        SUM(CASE WHEN SMStatus = 2001001 THEN 1 ELSE 0 END) AS totalActive,
        SUM(CASE WHEN SMStatus = 2001001 AND AssetSeq = 2 THEN 1 ELSE 0 END) AS finCount,
        SUM(CASE WHEN SMStatus = 2001001 AND AssetSeq = 4 THEN 1 ELSE 0 END) AS halfCount,
        SUM(CASE WHEN SMStatus = 2001001 AND AssetSeq = 6 THEN 1 ELSE 0 END) AS rawCount,
        SUM(CASE WHEN SMStatus = 2001001 AND AssetSeq IN (7, 10) THEN 1 ELSE 0 END) AS subCount,
        SUM(CASE WHEN SMStatus = 2001001 AND AssetSeq = 1 THEN 1 ELSE 0 END) AS goodsCount,
        (SELECT COUNT(*) FROM dbo.DuksanPortal_StdMaterialPrice WHERE versionCode = ${versionCode}) AS stdCostRegisteredCount
      FROM dbo.duksan_TDAItem
    `,
    db.$queryRaw<Array<{ ItemClassLName: string }>>`
      SELECT DISTINCT ItemClassLName
      FROM dbo.duksan_TDAItem
      WHERE ItemClassLName IS NOT NULL AND LTRIM(RTRIM(ItemClassLName)) <> ''
      ORDER BY ItemClassLName ASC
    `,
    db.$queryRaw<Array<{ cnt: number }>>`
      SELECT COUNT(*) AS cnt
      FROM dbo.duksan_TDAItem t
      LEFT JOIN dbo.DuksanPortal_StdMaterialPrice mp
        ON mp.versionCode = ${versionCode} AND mp.itemCode = t.ItemNo
      WHERE t.ItemNo IS NOT NULL
        AND LTRIM(RTRIM(t.ItemNo)) <> ''
        AND (
          ${smStatusFilter} = 'ALL'
          OR (${smStatusFilter} = 'USE' AND t.SMStatus = 2001001)
          OR (${smStatusFilter} = 'DISCARD' AND t.SMStatus <> 2001001)
        )
        AND (
          ${assetFilter} = 'ALL'
          OR (${assetFilter} = 'FIN' AND t.AssetSeq = 2)
          OR (${assetFilter} = 'HALF' AND t.AssetSeq = 4)
          OR (${assetFilter} = 'RAW' AND t.AssetSeq = 6)
          OR (${assetFilter} = 'SUB' AND t.AssetSeq IN (7, 10, 15, 17))
          OR (${assetFilter} = 'GOODS' AND t.AssetSeq = 1)
        )
        AND (
          ${classLFilter} = 'ALL'
          OR t.ItemClassLName = ${classLFilter}
        )
        AND (
          ${hazardFilter} = 'ALL'
          OR (${hazardFilter} = 'TOXIC' AND t.ItemToxicYN = 'Y')
          OR (${hazardFilter} = 'DANGER' AND t.ItemDangerYN = 'Y')
          OR (
            ${hazardFilter} = 'REGULATED'
            AND (
              t.ItemToxicYN = 'Y'
              OR t.ItemDangerYN = 'Y'
              OR t.ItemRestrictYN = 'Y'
              OR t.ItemBanYN = 'Y'
              OR t.ItemPermissonYN = 'Y'
              OR t.ItemAccidentYN = 'Y'
              OR t.ItemDrug1YN = 'Y'
              OR t.ItemSpecialYN = 'Y'
            )
          )
        )
        AND (
          ${stdCostRegFilter} = 'ALL'
          OR (${stdCostRegFilter} = 'REGISTERED' AND mp.id IS NOT NULL)
          OR (${stdCostRegFilter} = 'UNREGISTERED' AND mp.id IS NULL)
        )
        AND (
          ${kw} = ''
          OR t.ItemNo LIKE ${likeKw}
          OR t.ItemName LIKE ${likeKw}
          OR ISNULL(t.ItemEngName, '') LIKE ${likeKw}
          OR ISNULL(t.Spec, '') LIKE ${likeKw}
          OR ISNULL(t.CasNo, '') LIKE ${likeKw}
          OR ISNULL(t.ItemMaker, '') LIKE ${likeKw}
          OR ISNULL(t.ItemMajorItemNo, '') LIKE ${likeKw}
        )
    `,
    db.$queryRaw<any[]>`
      SELECT
        t.ItemSeq,
        t.ItemNo,
        t.ItemName,
        t.TrunName,
        t.ItemEngName,
        t.Spec,
        t.ItemUnit,
        t.AssetSeq,
        t.AssetName,
        t.SMStatus,
        t.SMStatusName,
        t.ItemClassLName,
        t.ItemClassMName,
        t.ItemClassSName,
        t.ItemGrade,
        t.ItemMaker,
        t.ItemCapacity,
        t.ItemWeightKG,
        t.ItemVolumeL,
        t.ItemSpecificGravity,
        t.ItemPackUnit,
        t.ItemPackKind,
        t.ItemStockKind,
        t.ItemMajorItemNo,
        t.ItemMajorItemName,
        t.ItemMajorItemSpec,
        t.ItemStateOfMatter,
        t.CasNo,
        t.msdsdangerclass,
        t.ItemToxicYN,
        t.ItemDangerYN,
        t.ItemRestrictYN,
        t.ItemBanYN,
        t.ItemPermissonYN,
        t.ItemAccidentYN,
        t.ItemDrug1YN,
        t.ItemStrategyYN,
        t.ItemSpecialYN,
        mp.id AS stdPriceId,
        mp.stdUnitPriceKrw
      FROM dbo.duksan_TDAItem t
      LEFT JOIN dbo.DuksanPortal_StdMaterialPrice mp
        ON mp.versionCode = ${versionCode} AND mp.itemCode = t.ItemNo
      WHERE t.ItemNo IS NOT NULL
        AND LTRIM(RTRIM(t.ItemNo)) <> ''
        AND (
          ${smStatusFilter} = 'ALL'
          OR (${smStatusFilter} = 'USE' AND t.SMStatus = 2001001)
          OR (${smStatusFilter} = 'DISCARD' AND t.SMStatus <> 2001001)
        )
        AND (
          ${assetFilter} = 'ALL'
          OR (${assetFilter} = 'FIN' AND t.AssetSeq = 2)
          OR (${assetFilter} = 'HALF' AND t.AssetSeq = 4)
          OR (${assetFilter} = 'RAW' AND t.AssetSeq = 6)
          OR (${assetFilter} = 'SUB' AND t.AssetSeq IN (7, 10, 15, 17))
          OR (${assetFilter} = 'GOODS' AND t.AssetSeq = 1)
        )
        AND (
          ${classLFilter} = 'ALL'
          OR t.ItemClassLName = ${classLFilter}
        )
        AND (
          ${hazardFilter} = 'ALL'
          OR (${hazardFilter} = 'TOXIC' AND t.ItemToxicYN = 'Y')
          OR (${hazardFilter} = 'DANGER' AND t.ItemDangerYN = 'Y')
          OR (
            ${hazardFilter} = 'REGULATED'
            AND (
              t.ItemToxicYN = 'Y'
              OR t.ItemDangerYN = 'Y'
              OR t.ItemRestrictYN = 'Y'
              OR t.ItemBanYN = 'Y'
              OR t.ItemPermissonYN = 'Y'
              OR t.ItemAccidentYN = 'Y'
              OR t.ItemDrug1YN = 'Y'
              OR t.ItemSpecialYN = 'Y'
            )
          )
        )
        AND (
          ${stdCostRegFilter} = 'ALL'
          OR (${stdCostRegFilter} = 'REGISTERED' AND mp.id IS NOT NULL)
          OR (${stdCostRegFilter} = 'UNREGISTERED' AND mp.id IS NULL)
        )
        AND (
          ${kw} = ''
          OR t.ItemNo LIKE ${likeKw}
          OR t.ItemName LIKE ${likeKw}
          OR ISNULL(t.ItemEngName, '') LIKE ${likeKw}
          OR ISNULL(t.Spec, '') LIKE ${likeKw}
          OR ISNULL(t.CasNo, '') LIKE ${likeKw}
          OR ISNULL(t.ItemMaker, '') LIKE ${likeKw}
          OR ISNULL(t.ItemMajorItemNo, '') LIKE ${likeKw}
        )
      ORDER BY
        CASE WHEN mp.id IS NOT NULL THEN 0 ELSE 1 END,
        t.AssetSeq ASC,
        t.ItemNo ASC
      OFFSET ${offset} ROWS FETCH NEXT ${pageSize} ROWS ONLY
    `,
  ]);

  const sRow = summaryRaw[0] || {};

  return {
    versions,
    activeVersion,
    classLOptions: classLRaw.map((c) => String(c.ItemClassLName).trim()),
    summaryCounts: {
      totalActive: Number(sRow.totalActive || 0),
      finCount: Number(sRow.finCount || 0),
      halfCount: Number(sRow.halfCount || 0),
      rawCount: Number(sRow.rawCount || 0),
      subCount: Number(sRow.subCount || 0),
      goodsCount: Number(sRow.goodsCount || 0),
      stdCostRegisteredCount: Number(sRow.stdCostRegisteredCount || 0),
    },
    totalMatched: Number(matchedCountRaw[0]?.cnt || 0),
    page,
    pageSize,
    items: itemsRaw.map((r) => {
      const assetSeq = Number(r.AssetSeq || 0);
      const assetName = String(r.AssetName || "").trim();
      return {
        itemSeq: Number(r.ItemSeq || 0),
        itemNo: String(r.ItemNo || "").trim(),
        itemName: String(r.ItemName || "").trim(),
        trunName: r.TrunName ? String(r.TrunName).trim() : null,
        itemEngName: r.ItemEngName ? String(r.ItemEngName).trim() : null,
        spec: r.Spec ? String(r.Spec).trim() : null,
        itemUnit: String(r.ItemUnit || "KG").trim().toUpperCase(),
        assetSeq,
        assetName,
        mappedStdItemType: mapErpAssetToStdType(assetSeq, assetName),
        smStatus: Number(r.SMStatus || 0),
        smStatusName: String(r.SMStatusName || "").trim(),
        itemClassLName: r.ItemClassLName ? String(r.ItemClassLName).trim() : null,
        itemClassMName: r.ItemClassMName ? String(r.ItemClassMName).trim() : null,
        itemClassSName: r.ItemClassSName ? String(r.ItemClassSName).trim() : null,
        itemGrade: r.ItemGrade ? String(r.ItemGrade).trim() : null,
        itemMaker: r.ItemMaker ? String(r.ItemMaker).trim() : null,
        itemCapacity: r.ItemCapacity ? String(r.ItemCapacity).trim() : null,
        itemWeightKg: Number(r.ItemWeightKG || 0),
        itemVolumeL: Number(r.ItemVolumeL || 0),
        itemSpecificGravity: Number(r.ItemSpecificGravity || 0),
        itemPackUnit: r.ItemPackUnit ? String(r.ItemPackUnit).trim() : null,
        itemPackKind: r.ItemPackKind ? String(r.ItemPackKind).trim() : null,
        itemStockKind: r.ItemStockKind ? String(r.ItemStockKind).trim() : null,
        itemMajorItemNo: r.ItemMajorItemNo ? String(r.ItemMajorItemNo).trim() : null,
        itemMajorItemName: r.ItemMajorItemName ? String(r.ItemMajorItemName).trim() : null,
        itemMajorItemSpec: r.ItemMajorItemSpec ? String(r.ItemMajorItemSpec).trim() : null,
        itemStateOfMatter: r.ItemStateOfMatter ? String(r.ItemStateOfMatter).trim() : null,
        casNo: r.CasNo ? String(r.CasNo).trim() : null,
        msdsDangerClass: r.msdsdangerclass ? String(r.msdsdangerclass).trim() : null,
        itemToxicYN: String(r.ItemToxicYN || "N").trim(),
        itemDangerYN: String(r.ItemDangerYN || "N").trim(),
        itemRestrictYN: String(r.ItemRestrictYN || "N").trim(),
        itemBanYN: String(r.ItemBanYN || "N").trim(),
        itemPermissonYN: String(r.ItemPermissonYN || "N").trim(),
        itemAccidentYN: String(r.ItemAccidentYN || "N").trim(),
        itemDrug1YN: String(r.ItemDrug1YN || "N").trim(),
        itemStrategyYN: String(r.ItemStrategyYN || "N").trim(),
        itemSpecialYN: String(r.ItemSpecialYN || "N").trim(),
        isRegisteredInStdCost: Boolean(r.stdPriceId),
        stdUnitPriceKrw: r.stdUnitPriceKrw !== null && r.stdUnitPriceKrw !== undefined
          ? Number(r.stdUnitPriceKrw)
          : null,
      };
    }),
  };
}

