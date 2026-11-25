"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { getSessionPrisma } from "@/lib/db";
import {
  evaluateMenuAccess,
  loadUserPermittedMenus,
  RBAC_FORBIDDEN_MENU_MESSAGE,
} from "@/lib/rbac-server";

export type IncomeStatementInput = {
  yearMonth: string;
  revenue: number;
  cogs: number;
  operatingExpenses: number;
  nonOperatingIncome: number;
  nonOperatingExpenses: number;
  notes?: string;
};

const INCOME_STATEMENT_WRITE_CODES = [
  "SIDE_SUB_INCOME_STATEMENT_INPUT",
  "P_FIN_INC_02",
] as const;

const INCOME_STATEMENT_WRITE_PATHS = [
  "/user-dashboard/settlement/income-statement-input",
] as const;

export async function saveIncomeStatement(data: IncomeStatementInput) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return { success: false, error: "로그인이 필요합니다." };
    }

    const permitted = await loadUserPermittedMenus(user);
    if (
      !evaluateMenuAccess(
        permitted,
        INCOME_STATEMENT_WRITE_CODES,
        INCOME_STATEMENT_WRITE_PATHS
      )
    ) {
      return { success: false, error: RBAC_FORBIDDEN_MENU_MESSAGE };
    }

    const db = await getSessionPrisma();
    const grossProfit = data.revenue - data.cogs;
    const operatingIncome = grossProfit - data.operatingExpenses;
    const netIncome = operatingIncome + data.nonOperatingIncome - data.nonOperatingExpenses;

    await db.monthlyIncomeStatement.upsert({
      where: { yearMonth: data.yearMonth },
      update: {
        revenue: BigInt(data.revenue),
        cogs: BigInt(data.cogs),
        grossProfit: BigInt(grossProfit),
        operatingExpenses: BigInt(data.operatingExpenses),
        operatingIncome: BigInt(operatingIncome),
        nonOperatingIncome: BigInt(data.nonOperatingIncome),
        nonOperatingExpenses: BigInt(data.nonOperatingExpenses),
        netIncome: BigInt(netIncome),
        notes: data.notes || null,
      },
      create: {
        yearMonth: data.yearMonth,
        revenue: BigInt(data.revenue),
        cogs: BigInt(data.cogs),
        grossProfit: BigInt(grossProfit),
        operatingExpenses: BigInt(data.operatingExpenses),
        operatingIncome: BigInt(operatingIncome),
        nonOperatingIncome: BigInt(data.nonOperatingIncome),
        nonOperatingExpenses: BigInt(data.nonOperatingExpenses),
        netIncome: BigInt(netIncome),
        notes: data.notes || null,
      },
    });

    revalidatePath("/user-dashboard/settlement/income-statement-input");
    return { success: true };
  } catch (error) {
    console.error("Failed to save income statement:", error);
    return { success: false, error: "저장에 실패했습니다." };
  }
}

export async function saveBulkIncomeStatements(items: IncomeStatementInput[]) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return { success: false, error: "로그인이 필요합니다." };
    }

    const permitted = await loadUserPermittedMenus(user);
    if (
      !evaluateMenuAccess(
        permitted,
        INCOME_STATEMENT_WRITE_CODES,
        INCOME_STATEMENT_WRITE_PATHS
      )
    ) {
      return { success: false, error: RBAC_FORBIDDEN_MENU_MESSAGE };
    }

    const db = await getSessionPrisma();
    await db.$transaction(
      items.map((data) => {
        const grossProfit = data.revenue - data.cogs;
        const operatingIncome = grossProfit - data.operatingExpenses;
        const netIncome = operatingIncome + data.nonOperatingIncome - data.nonOperatingExpenses;

        return db.monthlyIncomeStatement.upsert({
          where: { yearMonth: data.yearMonth },
          update: {
            revenue: BigInt(data.revenue),
            cogs: BigInt(data.cogs),
            grossProfit: BigInt(grossProfit),
            operatingExpenses: BigInt(data.operatingExpenses),
            operatingIncome: BigInt(operatingIncome),
            nonOperatingIncome: BigInt(data.nonOperatingIncome),
            nonOperatingExpenses: BigInt(data.nonOperatingExpenses),
            netIncome: BigInt(netIncome),
            notes: data.notes || null,
          },
          create: {
            yearMonth: data.yearMonth,
            revenue: BigInt(data.revenue),
            cogs: BigInt(data.cogs),
            grossProfit: BigInt(grossProfit),
            operatingExpenses: BigInt(data.operatingExpenses),
            operatingIncome: BigInt(operatingIncome),
            nonOperatingIncome: BigInt(data.nonOperatingIncome),
            nonOperatingExpenses: BigInt(data.nonOperatingExpenses),
            netIncome: BigInt(netIncome),
            notes: data.notes || null,
          },
        });
      })
    );

    revalidatePath("/user-dashboard/settlement/income-statement-input");
    revalidatePath("/user-dashboard/settlement/income-statement");
    return { success: true };
  } catch (error) {
    console.error("Failed to save bulk income statements:", error);
    return { success: false, error: "일괄 저장에 실패했습니다." };
  }
}
