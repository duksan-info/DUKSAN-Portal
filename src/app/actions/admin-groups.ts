"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { invalidateRbacCache } from "@/lib/rbac-server";

export type ErpUserSummaryItem = {
  userId: string;
  userName: string;
  deptName: string;
  remark: string;
  mailAddr: string;
  retireDate: string;
  isRetired: boolean;
};

export type PermissionGroupUserItem = {
  id: string;
  name: string;
  email: string;
  role: string;
  deptName: string;
  remark: string;
  retireDate: string;
  isRetired: boolean;
};

export type PermissionGroupItem = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isAdminGroup: boolean;
  createdAt: Date;
  updatedAt: Date;
  menuCount: number;
  userCount: number;
  menus: {
    id: string;
    code: string;
    name: string;
    type: string;
    functionName?: string | null;
    processName?: string | null;
  }[];
  users: PermissionGroupUserItem[];
};

function formatErpDate(raw?: string | null): string {
  const s = (raw || "").trim();
  if (s.length === 8 && /^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return s;
}

function checkIsAdminGroupMeta(g: {
  code: string;
  name: string;
  description?: string | null;
}): boolean {
  return (
    g.code === "GRP_SYSTEM" ||
    g.code === "GRP_ADMIN" ||
    g.code === "ADMIN" ||
    g.code.startsWith("GRP_ADMIN_") ||
    g.name === "시스템/운영 관리 그룹" ||
    g.name === "시스템 관리자" ||
    Boolean(g.description && g.description.includes("관리자 콘솔"))
  );
}

function composeGroupDescription(
  rawDesc: string | undefined | null,
  isAdminGroup: boolean,
  isSystemLockedCode: boolean
): string | null {
  const cleaned = (rawDesc || "")
    .replace(/\s*\[관리자 콘솔 접근 권한\]\s*/g, " ")
    .trim();

  if (isAdminGroup && !isSystemLockedCode) {
    return cleaned ? `${cleaned} [관리자 콘솔 접근 권한]` : "[관리자 콘솔 접근 권한]";
  }
  return cleaned || null;
}

/**
 * 영림원 ERP(_TCAUser, _TDAEmp, _TDADept) 기반 전체 사용자 요약 목록 조회
 * (K-System 사용자그룹등록 시트의 부서·사번·성명·비고·퇴사일자 표시 및 사원 검색용)
 */
export async function getErpUsersForGroupManagement(): Promise<ErpUserSummaryItem[]> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser) return [];

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const todayYmd = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const rows = await db.$queryRaw<
      Array<{
        userId: string;
        userName: string | null;
        deptName: string | null;
        remark: string | null;
        mailAddr: string | null;
        retireDate: string | null;
      }>
    >`
      SELECT
        RTRIM(U.UserId) AS userId,
        RTRIM(U.UserName) AS userName,
        RTRIM(D.DeptName) AS deptName,
        RTRIM(U.Remark) AS remark,
        RTRIM(U.PwdMailAdder) AS mailAddr,
        RTRIM(E.RetireDate) AS retireDate
      FROM dbo._TCAUser U WITH (NOLOCK)
      LEFT JOIN dbo._TDAEmp E WITH (NOLOCK)
        ON E.CompanySeq = ISNULL(U.CompanySeq, 1)
       AND E.EmpSeq = U.EmpSeq
       AND ISNULL(U.EmpSeq, 0) > 0
      LEFT JOIN dbo._TDADept D WITH (NOLOCK)
        ON D.CompanySeq = ISNULL(U.CompanySeq, 1)
       AND D.DeptSeq = COALESCE(NULLIF(U.DeptSeq, 0), NULLIF(E.DeptSeq, 0))
      WHERE ISNULL(RTRIM(U.UserId), N'') <> N''
      ORDER BY
        CASE WHEN D.DeptName IS NULL OR RTRIM(D.DeptName) = N'' THEN 1 ELSE 0 END ASC,
        D.DeptName ASC,
        U.UserName ASC,
        U.UserId ASC
    `;

    return rows.map((r) => {
      const rawRetire = (r.retireDate || "").trim();
      const nameStr = (r.userName || r.userId || "").trim();
      const isRetiredByDate =
        rawRetire.length === 8 &&
        /^\d{8}$/.test(rawRetire) &&
        rawRetire !== "99991231" &&
        rawRetire < todayYmd;

      return {
        userId: (r.userId || "").trim(),
        userName: nameStr || (r.userId || "").trim(),
        deptName: (r.deptName || "").trim(),
        remark: (r.remark || "").trim(),
        mailAddr: (r.mailAddr || "").trim(),
        retireDate: formatErpDate(rawRetire),
        isRetired: isRetiredByDate || nameStr.includes("퇴사"),
      };
    });
  } catch (error) {
    console.error("Failed to fetch ERP users for group management:", error);
    return [];
  }
}

/**
 * 모든 권한 그룹 목록 및 각 그룹에 포함된 메뉴/사용자(부서·퇴사일 포함) 조회
 */
export async function getPermissionGroups(): Promise<PermissionGroupItem[]> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser) return [];

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const [groups, erpUsers] = await Promise.all([
      db.permissionGroup.findMany({
        include: {
          menus: {
            include: {
              menu: {
                include: {
                  function: true,
                  process: true,
                },
              },
            },
          },
          users: {
            include: {
              user: {
                select: {
                  userId: true,
                  userName: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
      getErpUsersForGroupManagement(),
    ]);

    const erpMap = new Map<string, ErpUserSummaryItem>();
    for (const u of erpUsers) {
      erpMap.set(u.userId.toLowerCase(), u);
    }

    return groups.map((g) => {
      const validMenus = g.menus.filter(
        (m) => m.menu && !m.menu.type.includes("MAIN") && m.menu.isVisible !== false
      );
      const isAdminGroup = checkIsAdminGroupMeta(g);

      const mappedUsers: PermissionGroupUserItem[] = g.users
        .filter((u) => u.user || u.userId)
        .map((u) => {
          const uid = (u.user?.userId || u.userId || "").trim();
          const erp = erpMap.get(uid.toLowerCase());
          return {
            id: uid,
            name: erp?.userName || u.user?.userName || uid,
            email: erp?.mailAddr || uid,
            role: uid.toLowerCase() === "admin" || isAdminGroup ? "ADMIN" : "USER",
            deptName: erp?.deptName || "",
            remark: erp?.remark || "",
            retireDate: erp?.retireDate || "",
            isRetired: Boolean(erp?.isRetired),
          };
        })
        .sort((a, b) => {
          if (a.deptName !== b.deptName) {
            if (!a.deptName) return 1;
            if (!b.deptName) return -1;
            return a.deptName.localeCompare(b.deptName, "ko");
          }
          return a.id.localeCompare(b.id, "ko");
        });

      return {
        id: g.id,
        code: g.code,
        name: g.name,
        description: g.description,
        isAdminGroup,
        createdAt: g.createdAt,
        updatedAt: g.updatedAt,
        menuCount: validMenus.length,
        userCount: mappedUsers.length,
        menus: validMenus.map((m) => ({
          id: m.menu.id,
          code: m.menu.code,
          name: m.menu.name,
          type: m.menu.type,
          functionName: m.menu.function?.functionName || null,
          processName: m.menu.process?.processName || null,
        })),
        users: mappedUsers,
      };
    });
  } catch (error) {
    console.error("Failed to fetch permission groups:", error);
    return [];
  }
}

/**
 * K-System [사용자그룹등록] 시트 일괄 저장
 * - 신규 추가된 그룹 행 생성
 * - 수정된 그룹(그룹명, 그룹유형, 비고) 반영
 * - 그룹별 소속 사용자 추가/제외 내역 일괄 동기화
 */
export async function saveUserGroupSheetBatch(input: {
  newGroups?: Array<{
    tempId?: string;
    code: string;
    name: string;
    isAdminGroup: boolean;
    description?: string;
    userIds?: string[];
  }>;
  updatedGroups?: Array<{
    id: string;
    code: string;
    name: string;
    isAdminGroup: boolean;
    description?: string;
  }>;
  groupUserUpdates?: Array<{
    groupId: string;
    userIds: string[];
  }>;
}) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const newGroups = input.newGroups || [];
  const updatedGroups = input.updatedGroups || [];
  const groupUserUpdates = input.groupUserUpdates || [];

  for (const ng of newGroups) {
    if (!ng.code.trim() || !ng.name.trim()) {
      return { success: false, error: "신규 그룹의 그룹코드와 그룹명을 모두 입력해주세요." };
    }
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    for (const ng of newGroups) {
      const exists = await db.permissionGroup.findUnique({
        where: { code: ng.code.trim() },
      });
      if (exists) {
        return {
          success: false,
          error: `이미 존재하는 그룹 코드입니다: ${ng.code.trim()}`,
        };
      }
    }

    await db.$transaction(async (tx) => {
      // 1. 신규 그룹 생성 및 초기 배정 인원 등록
      for (const ng of newGroups) {
        const cleanCode = ng.code.trim();
        const isLockedCode =
          cleanCode === "GRP_SYSTEM" || cleanCode === "GRP_ADMIN" || cleanCode === "ADMIN";
        const created = await tx.permissionGroup.create({
          data: {
            code: cleanCode,
            name: ng.name.trim(),
            description: composeGroupDescription(
              ng.description,
              ng.isAdminGroup,
              isLockedCode
            ),
          },
        });

        const uniqueUsers = Array.from(new Set((ng.userIds || []).filter(Boolean)));
        for (const uid of uniqueUsers) {
          await tx.userGroupAssignment.create({
            data: {
              groupId: created.id,
              userId: uid,
            },
          });
        }
      }

      // 2. 기존 그룹 메타(이름, 유형, 비고) 수정
      for (const ug of updatedGroups) {
        const isLockedCode =
          ug.code === "GRP_SYSTEM" || ug.code === "GRP_ADMIN" || ug.code === "ADMIN";
        await tx.permissionGroup.update({
          where: { id: ug.id },
          data: {
            name: ug.name.trim(),
            description: composeGroupDescription(
              ug.description,
              isLockedCode ? true : ug.isAdminGroup,
              isLockedCode
            ),
          },
        });
      }

      // 3. 그룹별 소속 사용자 명단 동기화
      for (const gu of groupUserUpdates) {
        await tx.userGroupAssignment.deleteMany({
          where: { groupId: gu.groupId },
        });
        const uniqueUsers = Array.from(new Set(gu.userIds.filter(Boolean)));
        for (const uid of uniqueUsers) {
          await tx.userGroupAssignment.create({
            data: {
              groupId: gu.groupId,
              userId: uid,
            },
          });
        }
      }

      await tx.auditEvent.create({
        data: {
          action: "사용자그룹 시트 일괄 저장",
          actorEmail: currentUser.email || currentUser.userId,
          target: `신규 그룹 ${newGroups.length}건, 수정 그룹 ${updatedGroups.length}건, 인원배정 변경 ${groupUserUpdates.length}개 그룹`,
        },
      });
    });

    invalidateRbacCache(currentUser.database ?? "default");
    revalidatePath("/admin/permission-groups");
    revalidatePath("/admin/users");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to save user group sheet batch:", error);
    return { success: false, error: "사용자그룹 시트 저장 중 오류가 발생했습니다." };
  }
}

/**
 * K-System [그룹별권한등록] 화면×그룹 매트릭스 일괄 저장
 */
export async function saveGroupMenuMatrixBatch(input: {
  updates: Array<{
    groupId: string;
    menuIds: string[];
  }>;
}) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const updates = input.updates || [];
  if (updates.length === 0) {
    return { success: true };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    await db.$transaction(async (tx) => {
      for (const item of updates) {
        await tx.groupMenuPermission.deleteMany({
          where: { groupId: item.groupId },
        });

        const uniqueMenuIds = Array.from(new Set(item.menuIds.filter(Boolean)));
        for (const menuId of uniqueMenuIds) {
          await tx.groupMenuPermission.create({
            data: {
              groupId: item.groupId,
              menuId,
            },
          });
        }
      }

      await tx.auditEvent.create({
        data: {
          action: "그룹별 프로그램 권한 매트릭스 저장",
          actorEmail: currentUser.email || currentUser.userId,
          target: `${updates.length}개 권한 그룹의 메뉴 인가 매트릭스 일괄 갱신`,
        },
      });
    });

    invalidateRbacCache(currentUser.database ?? "default");
    revalidatePath("/admin/permission-groups");
    revalidatePath("/admin/users");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to save group menu matrix batch:", error);
    return { success: false, error: "그룹별 권한 매트릭스 저장에 실패했습니다." };
  }
}

/**
 * 신규 권한 그룹 생성 (단건 호환용)
 */
export async function createPermissionGroup(data: {
  code: string;
  name: string;
  description?: string;
  menuIds?: string[];
}) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const { code, name, description, menuIds = [] } = data;
  if (!code.trim() || !name.trim()) {
    return { success: false, error: "그룹 코드와 그룹명을 입력해주세요." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const existing = await db.permissionGroup.findUnique({
      where: { code: code.trim() },
    });
    if (existing) {
      return { success: false, error: "이미 존재하는 그룹 코드입니다." };
    }

    await db.$transaction(async (tx) => {
      const group = await tx.permissionGroup.create({
        data: {
          code: code.trim(),
          name: name.trim(),
          description: description?.trim() || null,
        },
      });

      for (const menuId of menuIds) {
        await tx.groupMenuPermission.create({
          data: {
            groupId: group.id,
            menuId,
          },
        });
      }

      await tx.auditEvent.create({
        data: {
          action: "권한 그룹 생성",
          actorEmail: currentUser.email || currentUser.userId,
          target: `그룹: ${name} (${code})`,
        },
      });
    });

    invalidateRbacCache(currentUser.database ?? "default");
    revalidatePath("/admin/permission-groups");
    revalidatePath("/admin/users");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to create permission group:", error);
    return { success: false, error: "권한 그룹 생성에 실패했습니다." };
  }
}

/**
 * 기존 권한 그룹 정보 수정 (단건 호환용)
 */
export async function updatePermissionGroup(
  id: string,
  data: {
    name?: string;
    description?: string;
    menuIds?: string[];
  }
) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    await db.$transaction(async (tx) => {
      await tx.permissionGroup.update({
        where: { id },
        data: {
          ...(data.name ? { name: data.name.trim() } : {}),
          ...(data.description !== undefined
            ? { description: data.description.trim() || null }
            : {}),
        },
      });

      if (data.menuIds !== undefined) {
        await tx.groupMenuPermission.deleteMany({
          where: { groupId: id },
        });

        for (const menuId of data.menuIds) {
          await tx.groupMenuPermission.create({
            data: {
              groupId: id,
              menuId,
            },
          });
        }
      }

      await tx.auditEvent.create({
        data: {
          action: "권한 그룹 수정",
          actorEmail: currentUser.email || currentUser.userId,
          target: `그룹 ID: ${id} (메뉴 ${data.menuIds?.length ?? 0}개)`,
        },
      });
    });

    invalidateRbacCache(currentUser.database ?? "default");
    revalidatePath("/admin/permission-groups");
    revalidatePath("/admin/users");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to update permission group:", error);
    return { success: false, error: "권한 그룹 수정에 실패했습니다." };
  }
}

/**
 * 권한 그룹 삭제
 */
export async function deletePermissionGroup(id: string) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const group = await db.permissionGroup.findUnique({ where: { id } });
    if (!group) {
      return { success: false, error: "존재하지 않는 권한 그룹입니다." };
    }
    if (group.code === "GRP_SYSTEM") {
      return { success: false, error: "기본 시스템 관리 그룹(GRP_SYSTEM)은 삭제할 수 없습니다." };
    }

    await db.$transaction(async (tx) => {
      await tx.permissionGroup.delete({
        where: { id },
      });

      await tx.auditEvent.create({
        data: {
          action: "권한 그룹 삭제",
          actorEmail: currentUser.email || currentUser.userId,
          target: `그룹: ${group.name} (${group.code})`,
        },
      });
    });

    invalidateRbacCache(currentUser.database ?? "default");
    revalidatePath("/admin/permission-groups");
    revalidatePath("/admin/users");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to delete permission group:", error);
    return { success: false, error: "권한 그룹 삭제에 실패했습니다." };
  }
}

/**
 * 특정 사용자의 소속 권한 그룹 목록 조회
 */
export async function getUserAssignedGroups(userId: string): Promise<string[]> {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser) return [];

  const db = getPrisma(currentUser.database ?? "default");

  try {
    const assignments = await db.userGroupAssignment.findMany({
      where: { userId },
      select: { groupId: true },
    });
    return assignments.map((a) => a.groupId);
  } catch (error) {
    console.error("Failed to get user groups:", error);
    return [];
  }
}

/**
 * 특정 사용자에게 권한 그룹들 일괄 배정
 */
export async function assignUserToGroups(userId: string, groupIds: string[]) {
  const currentUser = await getCurrentUser("ADMIN");
  if (!currentUser || currentUser.role === "USER") {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  const db = getPrisma(currentUser.database ?? "default");

  try {
    await db.$transaction(async (tx) => {
      await tx.userGroupAssignment.deleteMany({
        where: { userId },
      });

      for (const groupId of groupIds) {
        await tx.userGroupAssignment.create({
          data: {
            userId,
            groupId,
          },
        });
      }

      const targetUser = await tx.user.findUnique({ where: { userId } });
      await tx.auditEvent.create({
        data: {
          action: "사용자 그룹 권한 변경",
          actorEmail: currentUser.email || currentUser.userId,
          target: `${targetUser?.userName || userId}에게 ${groupIds.length}개 그룹 배정`,
        },
      });
    });

    revalidatePath("/admin/users");
    invalidateRbacCache(currentUser.database ?? "default");
    revalidatePath("/admin/permission-groups");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to assign groups to user:", error);
    return { success: false, error: "사용자 그룹 배정에 실패했습니다." };
  }
}
