"use server";

import { getCurrentUser } from "@/lib/auth";
import { getSessionPrisma } from "@/lib/db";
import { serializeBigInt } from "@/lib/serialize";
import {
  evaluateMenuAccess,
  loadUserPermittedMenus,
  RBAC_FORBIDDEN_MENU_MESSAGE,
} from "@/lib/rbac-server";

const INCOME_STATEMENT_READ_CODES = [
  "SIDE_SUB_INCOME_STATEMENT",
  "P_FIN_INC_01",
  "SIDE_SUB_INCOME_STATEMENT_INPUT",
  "P_FIN_INC_02",
] as const;

const INCOME_STATEMENT_READ_PATHS = [
  "/user-dashboard/settlement/income-statement",
  "/user-dashboard/settlement/income-statement-input",
] as const;

export async function getIncomeStatementsByYear(year: string) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return { success: false, error: "로그인이 필요합니다.", data: [] };
    }

    const permitted = await loadUserPermittedMenus(user);
    if (
      !evaluateMenuAccess(
        permitted,
        INCOME_STATEMENT_READ_CODES,
        INCOME_STATEMENT_READ_PATHS
      )
    ) {
      return { success: false, error: RBAC_FORBIDDEN_MENU_MESSAGE, data: [] };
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

    const permitted = await loadUserPermittedMenus(user);
    if (
      !evaluateMenuAccess(
        permitted,
        INCOME_STATEMENT_READ_CODES,
        INCOME_STATEMENT_READ_PATHS
      )
    ) {
      return { success: false, error: RBAC_FORBIDDEN_MENU_MESSAGE, data: [] };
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
