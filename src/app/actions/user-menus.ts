"use server";

import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export type AccessibleMenu = {
  id: string;
  code: string;
  name: string;
  type: string;
  parentId: string | null;
  path: string | null;
  icon: string | null;
  sortOrder: number;
};

export async function getAccessibleMenus(): Promise<AccessibleMenu[]> {
  try {
    const currentUser = (await getCurrentUser("USER")) || (await getCurrentUser("ADMIN")) || (await getCurrentUser());
    if (!currentUser) return [];

    const db = getPrisma(currentUser.database ?? "default");

    // 관리자(ADMIN)는 전체 메뉴 자동 허용
    if (currentUser.role === "ADMIN") {
      const allMenus = await db.menu.findMany({
        orderBy: [{ type: "asc" }, { sortOrder: "asc" }],
      });
      return allMenus;
    }

    // 1. 사용자가 속한 권한 그룹들의 메뉴 조회
    const userGroups = await db.userGroupAssignment.findMany({
      where: { userId: currentUser.id },
      select: { groupId: true },
    });
    const groupIds = userGroups.map((g) => g.groupId);

    const groupPermissions = groupIds.length > 0
      ? await db.groupMenuPermission.findMany({
          where: { groupId: { in: groupIds } },
          include: { menu: true },
        })
      : [];

    // 2. 사용자 개별 직접 부여 권한 조회
    const individualPermissions = await db.userMenuPermission.findMany({
      where: { userId: currentUser.id },
      include: {
        menu: true,
      },
    });

    // 3. 그룹 권한과 개별 권한 병합 (중복 제거)
    const menuMap = new Map<string, AccessibleMenu>();
    for (const p of groupPermissions) {
      menuMap.set(p.menu.id, p.menu);
    }
    for (const p of individualPermissions) {
      menuMap.set(p.menu.id, p.menu);
    }

    const menus = Array.from(menuMap.values());

    // Sort them
    return menus.sort((a, b) => {
      if (a.type !== b.type) return a.type.localeCompare(b.type);
      return a.sortOrder - b.sortOrder;
    });
  } catch (error) {
    console.warn("[UserMenus] Database unavailable, returning empty list:", error instanceof Error ? error.message : error);
    return [];
  }
}

/**
 * 프로그램명 수정 화면에서 편집된 그리드 행들을 데이터베이스(Menu 테이블)에 영구 저장
 */
export async function saveProgramGridRows(rows: any[]) {
  try {
    const currentUser = (await getCurrentUser("USER")) || (await getCurrentUser("ADMIN")) || (await getCurrentUser());
    if (!currentUser) {
      return { success: false, error: "로그인이 필요합니다." };
    }

    const db = getPrisma(currentUser.database ?? "default");

    const validRows = rows.filter(
      (r) => (r.internalCode?.trim() || r.screenId?.trim()) && r.screenName?.trim()
    );

    if (validRows.length === 0) {
      return { success: false, error: "저장할 유효한 프로그램 데이터가 없습니다." };
    }

    await db.$transaction(async (tx) => {
      for (const row of validRows) {
        const menuCode = (row.screenId || row.internalCode).trim();
        await tx.menu.upsert({
          where: { code: menuCode },
          update: {
            name: row.screenName.trim(),
            path: row.url?.trim() || null,
          },
          create: {
            code: menuCode,
            name: row.screenName.trim(),
            type: "SIDE_SUB",
            path: row.url?.trim() || null,
            parentId: row.processName?.trim() || "SIDE_SYSTEM",
          },
        });
      }
    });

    const { revalidatePath } = await import("next/cache");
    revalidatePath("/user-dashboard");
    revalidatePath("/admin/menus");
    return { success: true, count: validRows.length };
  } catch (error) {
    console.error("Failed to save program grid rows to database:", error);
    return { success: false, error: "데이터베이스 저장 중 오류가 발생했습니다." };
  }
}

