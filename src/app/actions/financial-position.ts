"use server";

import { revalidatePath } from "next/cache";
import { getSessionPrisma } from "@/lib/db";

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

export async function getFinancialPositionsByYear(year: string) {
  try {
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
      data: records.map(r => ({
        ...r,
        currentAssets: r.currentAssets.toString(),
        nonCurrentAssets: r.nonCurrentAssets.toString(),
        totalAssets: r.totalAssets.toString(),
        currentLiabilities: r.currentLiabilities.toString(),
        nonCurrentLiabilities: r.nonCurrentLiabilities.toString(),
        totalLiabilities: r.totalLiabilities.toString(),
        capitalStock: r.capitalStock.toString(),
        capitalAdjustment: r.capitalAdjustment.toString(),
        retainedEarnings: r.retainedEarnings.toString(),
        totalEquity: r.totalEquity.toString(),
      })),
    };
  } catch (error) {
    console.error("Failed to fetch financial positions:", error);
    return { success: false, error: "데이터를 불러오는 데 실패했습니다.", data: [] };
  }
}

export async function saveBulkFinancialPositions(items: FinancialPositionInput[]) {
  try {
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
