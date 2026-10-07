"use server";

import { getSessionPrisma } from "@/lib/db";

export async function getIncomeStatementsByYear(year: string) {
  try {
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

    // Convert BigInts to Strings so they can be passed to Client Components safely
    return {
      success: true,
      data: statements.map(s => ({
        ...s,
        revenue: s.revenue.toString(),
        cogs: s.cogs.toString(),
        grossProfit: s.grossProfit.toString(),
        operatingExpenses: s.operatingExpenses.toString(),
        operatingIncome: s.operatingIncome.toString(),
        nonOperatingIncome: s.nonOperatingIncome.toString(),
        nonOperatingExpenses: s.nonOperatingExpenses.toString(),
        netIncome: s.netIncome.toString(),
      })),
    };
  } catch (error) {
    console.error("Failed to fetch income statements:", error);
    return { success: false, error: "데이터를 불러오는 데 실패했습니다.", data: [] };
  }
}

export async function getAllIncomeStatements() {
  try {
    const db = await getSessionPrisma();
    const statements = await db.monthlyIncomeStatement.findMany({
      orderBy: {
        yearMonth: "asc",
      },
    });

    // Convert BigInts to Strings so they can be passed to Client Components safely
    return {
      success: true,
      data: statements.map(s => ({
        ...s,
        revenue: s.revenue.toString(),
        cogs: s.cogs.toString(),
        grossProfit: s.grossProfit.toString(),
        operatingExpenses: s.operatingExpenses.toString(),
        operatingIncome: s.operatingIncome.toString(),
        nonOperatingIncome: s.nonOperatingIncome.toString(),
        nonOperatingExpenses: s.nonOperatingExpenses.toString(),
        netIncome: s.netIncome.toString(),
      })),
    };
  } catch (error) {
    console.error("Failed to fetch all income statements:", error);
    return { success: false, error: "전체 데이터를 불러오는 데 실패했습니다.", data: [] };
  }
}
