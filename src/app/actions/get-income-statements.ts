"use server";

import { getCurrentUser } from "@/lib/auth";
import { getSessionPrisma } from "@/lib/db";
import { serializeBigInt } from "@/lib/serialize";

export async function getIncomeStatementsByYear(year: string) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return { success: false, error: "로그인이 필요합니다.", data: [] };
    }

    const db = await getSessionPrisma();
    const statements = await db.monthlyIncomeStatement.findMany({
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
      data: serializeBigInt(statements),
    };
  } catch (error) {
    console.error("Failed to fetch income statements:", error);
    return { success: false, error: "데이터를 불러오는 데 실패했습니다.", data: [] };
  }
}

export async function getAllIncomeStatements() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return { success: false, error: "로그인이 필요합니다.", data: [] };
    }

    const db = await getSessionPrisma();
    const statements = await db.monthlyIncomeStatement.findMany({
      orderBy: {
        yearMonth: "asc",
      },
    });

    return {
      success: true,
      data: serializeBigInt(statements),
    };
  } catch (error) {
    console.error("Failed to fetch all income statements:", error);
    return { success: false, error: "전체 데이터를 불러오는 데 실패했습니다.", data: [] };
  }
}
