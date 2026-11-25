"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { getSessionPrisma } from "@/lib/db";
import { serializeBigInt } from "@/lib/serialize";
import {
  evaluateMenuAccess,
  loadUserPermittedMenus,
  RBAC_FORBIDDEN_MENU_MESSAGE,
} from "@/lib/rbac-server";

export type FinancialPositionInput = {
  yearMonth: string;
  currentAssets: number;
  nonCurrentAssets: number;
  currentLiabilities: number;
  nonCurrentLiabilities: number;
  capitalStock: number;
  capitalAdjustment: number;
  retainedEarnings: number;
  notes?: string;
};

const FINANCIAL_POSITION_READ_CODES = [
  "SIDE_SUB_BALANCE_SHEET",
  "P_FIN_POS_01",
  "SIDE_SUB_FINANCIAL_POSITION_INPUT",
  "P_FIN_POS_02",
] as const;

const FINANCIAL_POSITION_READ_PATHS = [
  "/user-dashboard/settlement/financial-position",
  "/user-dashboard/settlement/financial-position-input",
] as const;

const FINANCIAL_POSITION_WRITE_CODES = [
  "SIDE_SUB_FINANCIAL_POSITION_INPUT",
  "P_FIN_POS_02",
] as const;

const FINANCIAL_POSITION_WRITE_PATHS = [
  "/user-dashboard/settlement/financial-position-input",
] as const;

export async function getFinancialPositionsByYear(year: string) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return { success: false, error: "로그인이 필요합니다.", data: [] };
    }

    const permitted = await loadUserPermittedMenus(user);
    if (
      !evaluateMenuAccess(
        permitted,
        FINANCIAL_POSITION_READ_CODES,
        FINANCIAL_POSITION_READ_PATHS
      )
    ) {
      return { success: false, error: RBAC_FORBIDDEN_MENU_MESSAGE, data: [] };
    }

    const db = await getSessionPrisma();
    const records = await db.monthlyFinancialPosition.findMany({
      where: {
        yearMonth: {
          startsWith: `${year}-`,
        },
      },
      orderBy: {
        yearMonth: "asc",
      },
    });

    return {
      success: true,
      data: serializeBigInt(records),
    };
  } catch (error) {
    console.error("Failed to fetch financial positions:", error);
    return { success: false, error: "데이터를 불러오는 데 실패했습니다.", data: [] };
  }
}

export async function saveBulkFinancialPositions(items: FinancialPositionInput[]) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return { success: false, error: "로그인이 필요합니다." };
    }

    const permitted = await loadUserPermittedMenus(user);
    if (
      !evaluateMenuAccess(
        permitted,
        FINANCIAL_POSITION_WRITE_CODES,
        FINANCIAL_POSITION_WRITE_PATHS
      )
    ) {
      return { success: false, error: RBAC_FORBIDDEN_MENU_MESSAGE };
    }

    const db = await getSessionPrisma();
    await db.$transaction(
      items.map((data) => {
        const totalAssets = data.currentAssets + data.nonCurrentAssets;
        const totalLiabilities = data.currentLiabilities + data.nonCurrentLiabilities;
        const totalEquity = data.capitalStock + data.capitalAdjustment + data.retainedEarnings;

        return db.monthlyFinancialPosition.upsert({
          where: { yearMonth: data.yearMonth },
          update: {
            currentAssets: BigInt(data.currentAssets),
            nonCurrentAssets: BigInt(data.nonCurrentAssets),
            totalAssets: BigInt(totalAssets),
            currentLiabilities: BigInt(data.currentLiabilities),
            nonCurrentLiabilities: BigInt(data.nonCurrentLiabilities),
            totalLiabilities: BigInt(totalLiabilities),
            capitalStock: BigInt(data.capitalStock),
            capitalAdjustment: BigInt(data.capitalAdjustment),
            retainedEarnings: BigInt(data.retainedEarnings),
            totalEquity: BigInt(totalEquity),
            notes: data.notes || null,
          },
          create: {
            yearMonth: data.yearMonth,
            currentAssets: BigInt(data.currentAssets),
            nonCurrentAssets: BigInt(data.nonCurrentAssets),
            totalAssets: BigInt(totalAssets),
            currentLiabilities: BigInt(data.currentLiabilities),
            nonCurrentLiabilities: BigInt(data.nonCurrentLiabilities),
            totalLiabilities: BigInt(totalLiabilities),
            capitalStock: BigInt(data.capitalStock),
            capitalAdjustment: BigInt(data.capitalAdjustment),
            retainedEarnings: BigInt(data.retainedEarnings),
            totalEquity: BigInt(totalEquity),
            notes: data.notes || null,
          },
        });
      })
    );

    revalidatePath("/user-dashboard/settlement/financial-position-input");
    revalidatePath("/user-dashboard/settlement/financial-position");
    return { success: true };
  } catch (error) {
    console.error("Failed to save bulk financial positions:", error);
    return { success: false, error: "일괄 저장에 실패했습니다." };
  }
}
