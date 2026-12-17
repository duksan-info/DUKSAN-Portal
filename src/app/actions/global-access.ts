"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser, type AuthUser } from "@/lib/auth";
import { normalizeDatabaseKey } from "@/lib/db-config";
import { invalidateRbacCache } from "@/lib/rbac-server";

export type GlobalServiceAccessRow = {
  userId: string;
  userName: string;
  empSeq: number;
  groups: string[];
  canAccessPortal: boolean;
  canAccessBi: boolean;
  canAccessWms: boolean;
  canAccessAi: boolean;
  configured: boolean;
  remark: string;
  createdAt: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
};

export type GlobalServiceAccessSummary = {
  totalUsers: number;
  configuredCount: number;
  portalAllowedCount: number;
  biAllowedCount: number;
  wmsAllowedCount: number;
  aiAllowedCount: number;
};

const initializedGlobalDbs = new Set<string>();
const inflightGlobalPromises = new Map<string, Promise<void>>();
const GLOBAL_SETUP_VERSION = "v20261217_global_access_ai_v2";

async function resolveActiveUser(): Promise<AuthUser | null> {
  try {
    const primary = await getCurrentUser();
    if (primary) return primary;
  } catch {}
  try {
    const admin = await getCurrentUser("ADMIN");
    if (admin) return admin;
  } catch {}
  try {
    const user = await getCurrentUser("USER");
    if (user) return user;
  } catch {}
  return null;
}

async function requireGlobalAccessManager(): Promise<AuthUser> {
  const user = await resolveActiveUser();
  if (!user) {
    throw new Error("인증되지 않은 사용자입니다. 다시 로그인해 주세요.");
  }

  const uid = (user.userId || user.id || "").trim();
  const isSuperOrAdminConsole =
    user.role === "ADMIN" ||
    user.role === "OPERATOR" ||
    uid.toLowerCase() === "admin";

  if (isSuperOrAdminConsole) return user;

  const db = getPrisma(normalizeDatabaseKey(user.database ?? "default"));
  const allowedGroup = await db.userGroupAssignment.findFirst({
    where: {
      userId: uid,
      group: {
        OR: [
          { code: "GRP_SYSTEM" },
          { code: "GRP_ADMIN" },
          { code: "ADMIN" },
          { code: "GRP_IT" },
          { code: { startsWith: "GRP_ADMIN_" } },
          { name: "시스템/운영 관리 그룹" },
          { name: "시스템 관리자" },
        ],
      },
    },
    select: { id: true },
  });

  if (!allowedGroup) {
    throw new Error("글로벌 포털 접근 권한 관리는 시스템 관리자 또는 IT팀 권한이 필요합니다.");
  }

  return user;
}

export async function ensureGlobalAccessInfrastructure(
  dbKey: string = "default",
  force: boolean = false
) {
  const normDb = normalizeDatabaseKey(dbKey);
  const cacheKey = `${normDb}:${GLOBAL_SETUP_VERSION}`;
  if (!force && initializedGlobalDbs.has(cacheKey)) return;

  const existingPromise = inflightGlobalPromises.get(cacheKey);
  if (!force && existingPromise) {
    await existingPromise;
    return;
  }

  const runPromise = (async () => {
    const db = getPrisma(normDb);
    try {
      // 1. 테이블 DDL 보장 (+ AI 챗봇 권한 컬럼 canAccessAi 자동 확장)
      await db.$executeRawUnsafe(`
        IF OBJECT_ID(N'dbo.DuksanPortal_GlobalServiceAccess', N'U') IS NULL
        BEGIN
          CREATE TABLE dbo.DuksanPortal_GlobalServiceAccess (
            [userId]          NVARCHAR(100)  NOT NULL,
            [canAccessPortal] BIT            NOT NULL CONSTRAINT DF_DuksanPortal_GlobalServiceAccess_Portal    DEFAULT (1),
            [canAccessBi]     BIT            NOT NULL CONSTRAINT DF_DuksanPortal_GlobalServiceAccess_Bi        DEFAULT (0),
            [canAccessWms]    BIT            NOT NULL CONSTRAINT DF_DuksanPortal_GlobalServiceAccess_Wms       DEFAULT (0),
            [canAccessAi]     BIT            NOT NULL CONSTRAINT DF_DuksanPortal_GlobalServiceAccess_Ai        DEFAULT (0),
            [remark]          NVARCHAR(500)  NULL,
            [updatedBy]       NVARCHAR(100)  NULL,
            [createdAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_GlobalServiceAccess_CreatedAt DEFAULT (GETDATE()),
            [updatedAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_GlobalServiceAccess_UpdatedAt DEFAULT (GETDATE()),
            CONSTRAINT PK_DuksanPortal_GlobalServiceAccess PRIMARY KEY CLUSTERED ([userId] ASC)
          );
          CREATE NONCLUSTERED INDEX IX_DuksanPortal_GlobalServiceAccess_Flags
            ON dbo.DuksanPortal_GlobalServiceAccess ([canAccessPortal], [canAccessBi], [canAccessWms], [canAccessAi]);
        END
        ELSE IF COL_LENGTH(N'dbo.DuksanPortal_GlobalServiceAccess', N'canAccessAi') IS NULL
        BEGIN
          ALTER TABLE dbo.DuksanPortal_GlobalServiceAccess
            ADD [canAccessAi] BIT NOT NULL CONSTRAINT DF_DuksanPortal_GlobalServiceAccess_Ai DEFAULT (0);
        END
      `);

      // 2. admin 기본 전체 권한 시드
      await db.$executeRawUnsafe(`
        IF NOT EXISTS (SELECT 1 FROM dbo.DuksanPortal_GlobalServiceAccess WHERE [userId] = N'admin')
        BEGIN
          INSERT INTO dbo.DuksanPortal_GlobalServiceAccess ([userId], [canAccessPortal], [canAccessBi], [canAccessWms], [canAccessAi], [remark], [updatedBy])
          VALUES (N'admin', 1, 1, 1, 1, N'슈퍼 관리자 기본 전체 권한', N'SYSTEM');
        END
        ELSE
        BEGIN
          UPDATE dbo.DuksanPortal_GlobalServiceAccess
          SET [canAccessAi] = 1
          WHERE [userId] = N'admin' AND [updatedBy] = N'SYSTEM';
        END
      `);

      // 3. 사용자 포탈 시스템 메뉴 등록 (PGM_SYS_GLOBAL_ACCESS / SYS_GLOBAL_ACCESS)
      const programUpdateData = {
        programName: "글로벌 포털 접근 권한 관리",
        path: "/user-dashboard/system/global-access",
        category: "system",
        isActive: true,
      };
      try {
        await db.program.upsert({
          where: { programCode: "SYS_GLOBAL_ACCESS" },
          update: programUpdateData,
          create: {
            programId: "PGM_SYS_GLOBAL_ACCESS",
            programCode: "SYS_GLOBAL_ACCESS",
            ...programUpdateData,
          },
        });
      } catch {
        const existingProgram = await db.program.findFirst({
          where: {
            OR: [{ programCode: "SYS_GLOBAL_ACCESS" }, { programId: "PGM_SYS_GLOBAL_ACCESS" }],
          },
          select: { programId: true },
        });
        if (existingProgram) {
          await db.program.update({
            where: { programId: existingProgram.programId },
            data: programUpdateData,
          });
        }
      }

      const sysFunc = await db.menuFunction.findFirst({
        where: {
          OR: [{ functionCode: "FN_SYS" }, { functionName: { contains: "시스템" } }],
        },
        select: { functionId: true },
      });

      let sysProcId: string | null = null;
      if (sysFunc) {
        const existingProc = await db.menuProcess.findFirst({
          where: { functionId: sysFunc.functionId },
          orderBy: { processId: "asc" },
          select: { processId: true },
        });
        sysProcId = existingProc?.processId ?? null;
      }

      const menuUpdateData = {
        name: "글로벌 포털 접근 권한 관리",
        path: "/user-dashboard/system/global-access",
        category: "system",
        programId: "PGM_SYS_GLOBAL_ACCESS",
        functionId: sysFunc?.functionId ?? undefined,
        processId: sysProcId ?? undefined,
        isVisible: true,
      };

      let menuRecord = await db.menu.findFirst({
        where: {
          OR: [{ code: "SYS_GLOBAL_ACCESS" }, { id: "MENU_SYS_GLOBAL_ACCESS" }],
        },
      });

      if (menuRecord) {
        menuRecord = await db.menu.update({
          where: { id: menuRecord.id },
          data: menuUpdateData,
        });
      } else {
        try {
          menuRecord = await db.menu.create({
            data: {
              id: "MENU_SYS_GLOBAL_ACCESS",
              code: "SYS_GLOBAL_ACCESS",
              name: "글로벌 포털 접근 권한 관리",
              type: "PROGRAM",
              category: "system",
              path: "/user-dashboard/system/global-access",
              icon: "Globe",
              sortOrder: 95,
              isVisible: true,
              programId: "PGM_SYS_GLOBAL_ACCESS",
              functionId: sysFunc?.functionId ?? null,
              processId: sysProcId,
            },
          });
        } catch {
          const raced = await db.menu.findFirst({
            where: {
              OR: [{ code: "SYS_GLOBAL_ACCESS" }, { id: "MENU_SYS_GLOBAL_ACCESS" }],
            },
          });
          if (!raced) throw new Error("Failed to ensure SYS_GLOBAL_ACCESS menu");
          menuRecord = await db.menu.update({
            where: { id: raced.id },
            data: menuUpdateData,
          });
        }
      }

      // 4. 관리자/IT팀 그룹에 해당 메뉴 권한 자동 부여
      const managerGroups = await db.permissionGroup.findMany({
        where: {
          OR: [
            { code: "GRP_SYSTEM" },
            { code: "GRP_ADMIN" },
            { code: "ADMIN" },
            { code: "GRP_IT" },
            { code: { startsWith: "GRP_ADMIN_" } },
          ],
        },
        select: { id: true },
      });

      for (const grp of managerGroups) {
        await db.groupMenuPermission
          .upsert({
            where: { groupId_menuId: { groupId: grp.id, menuId: menuRecord.id } },
            update: {},
            create: {
              groupId: grp.id,
              menuId: menuRecord.id,
            },
          })
          .catch(() => {});
      }

      invalidateRbacCache(normDb);
      initializedGlobalDbs.add(cacheKey);
    } catch (err) {
      console.error("ensureGlobalAccessInfrastructure failed:", err);
    }
  })();

  inflightGlobalPromises.set(cacheKey, runPromise);
  try {
    await runPromise;
  } finally {
    inflightGlobalPromises.delete(cacheKey);
  }
}

export async function getGlobalServiceAccessData(): Promise<{
  success: boolean;
  error?: string;
  dbName?: string;
  rows: GlobalServiceAccessRow[];
  summary: GlobalServiceAccessSummary;
}> {
  try {
    const user = await requireGlobalAccessManager();
    const dbKey = normalizeDatabaseKey(user.database ?? "default");
    await ensureGlobalAccessInfrastructure(dbKey);
    const db = getPrisma(dbKey);

    const [erpUsers, accessRows, assignments] = await Promise.all([
      db.user.findMany({
        select: { userId: true, userName: true, empSeq: true },
        orderBy: [{ userName: "asc" }, { userId: "asc" }],
      }),
      db.$queryRaw<
        Array<{
          userId: string;
          canAccessPortal: boolean | number;
          canAccessBi: boolean | number;
          canAccessWms: boolean | number;
          canAccessAi: boolean | number;
          remark: string | null;
          createdAt: Date | null;
          updatedBy: string | null;
          updatedAt: Date | null;
        }>
      >`SELECT [userId], [canAccessPortal], [canAccessBi], [canAccessWms], [canAccessAi], [remark], [createdAt], [updatedBy], [updatedAt] FROM dbo.DuksanPortal_GlobalServiceAccess`,
      db.userGroupAssignment.findMany({
        select: {
          userId: true,
          group: { select: { name: true, code: true } },
        },
      }),
    ]);

    const accessMap = new Map<string, (typeof accessRows)[number]>();
    for (const r of accessRows) {
      accessMap.set(r.userId.trim().toLowerCase(), r);
    }

    const groupMap = new Map<string, string[]>();
    for (const a of assignments) {
      const key = a.userId.trim().toLowerCase();
      const list = groupMap.get(key) || [];
      if (a.group?.name && !list.includes(a.group.name)) {
        list.push(a.group.name);
      }
      groupMap.set(key, list);
    }

    const seen = new Set<string>();
    const rows: GlobalServiceAccessRow[] = [];

    for (const u of erpUsers) {
      const uid = u.userId.trim();
      if (!uid) continue;
      const lower = uid.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);

      const rec = accessMap.get(lower);
      const isSuperAdmin = lower === "admin";
      rows.push({
        userId: uid,
        userName: (u.userName || uid).trim(),
        empSeq: Number(u.empSeq || 0),
        groups: groupMap.get(lower) || [],
        canAccessPortal: rec ? Boolean(rec.canAccessPortal) : true,
        canAccessBi: rec ? Boolean(rec.canAccessBi) : isSuperAdmin,
        canAccessWms: rec ? Boolean(rec.canAccessWms) : isSuperAdmin,
        canAccessAi: rec ? Boolean(rec.canAccessAi) : isSuperAdmin,
        configured: Boolean(rec),
        remark: rec?.remark || "",
        createdAt: rec?.createdAt ? new Date(rec.createdAt).toISOString() : null,
        updatedBy: rec?.updatedBy || null,
        updatedAt: rec?.updatedAt ? new Date(rec.updatedAt).toISOString() : null,
      });
    }

    // _TCAUser에 없지만 테이블에 직접 등록된 계정(예: admin 등)도 포함
    for (const r of accessRows) {
      const uid = r.userId.trim();
      const lower = uid.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      rows.unshift({
        userId: uid,
        userName: uid === "admin" ? "시스템 관리자 (admin)" : uid,
        empSeq: 0,
        groups: groupMap.get(lower) || [],
        canAccessPortal: Boolean(r.canAccessPortal),
        canAccessBi: Boolean(r.canAccessBi),
        canAccessWms: Boolean(r.canAccessWms),
        canAccessAi: Boolean(r.canAccessAi),
        configured: true,
        remark: r.remark || "",
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
        updatedBy: r.updatedBy || null,
        updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : null,
      });
    }

    // admin 최상단 정렬, 이후 개별 설정된 계정 우선, 이름순
    rows.sort((a, b) => {
      if (a.userId.toLowerCase() === "admin") return -1;
      if (b.userId.toLowerCase() === "admin") return 1;
      if (a.configured !== b.configured) return a.configured ? -1 : 1;
      return a.userName.localeCompare(b.userName, "ko");
    });

    const summary: GlobalServiceAccessSummary = {
      totalUsers: rows.length,
      configuredCount: rows.filter((r) => r.configured).length,
      portalAllowedCount: rows.filter((r) => r.canAccessPortal).length,
      biAllowedCount: rows.filter((r) => r.canAccessBi).length,
      wmsAllowedCount: rows.filter((r) => r.canAccessWms).length,
      aiAllowedCount: rows.filter((r) => r.canAccessAi).length,
    };

    return {
      success: true,
      dbName: user.databaseName || dbKey,
      rows,
      summary,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "글로벌 포털 권한 목록 조회 실패",
      rows: [],
      summary: {
        totalUsers: 0,
        configuredCount: 0,
        portalAllowedCount: 0,
        biAllowedCount: 0,
        wmsAllowedCount: 0,
        aiAllowedCount: 0,
      },
    };
  }
}

export async function saveGlobalServiceAccess(input: {
  userId: string;
  canAccessPortal: boolean;
  canAccessBi: boolean;
  canAccessWms: boolean;
  canAccessAi?: boolean;
  remark?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await requireGlobalAccessManager();
    const dbKey = normalizeDatabaseKey(actor.database ?? "default");
    await ensureGlobalAccessInfrastructure(dbKey);
    const db = getPrisma(dbKey);

    const targetId = String(input.userId || "").trim();
    if (!targetId) return { success: false, error: "사용자 ID가 필요합니다." };

    const portalBit = input.canAccessPortal ? 1 : 0;
    const biBit = input.canAccessBi ? 1 : 0;
    const wmsBit = input.canAccessWms ? 1 : 0;
    const aiBit = input.canAccessAi ? 1 : 0;
    const remark = (input.remark ?? "").trim().slice(0, 500);
    const updatedBy = (actor.name ? `${actor.name}(${actor.userId})` : actor.userId).slice(0, 100);

    await db.$executeRaw`
      IF EXISTS (SELECT 1 FROM dbo.DuksanPortal_GlobalServiceAccess WHERE [userId] = ${targetId})
      BEGIN
        UPDATE dbo.DuksanPortal_GlobalServiceAccess
        SET [canAccessPortal] = ${portalBit},
            [canAccessBi]     = ${biBit},
            [canAccessWms]    = ${wmsBit},
            [canAccessAi]     = ${aiBit},
            [remark]          = ${remark || null},
            [updatedBy]       = ${updatedBy},
            [updatedAt]       = GETDATE()
        WHERE [userId] = ${targetId};
      END
      ELSE
      BEGIN
        INSERT INTO dbo.DuksanPortal_GlobalServiceAccess
          ([userId], [canAccessPortal], [canAccessBi], [canAccessWms], [canAccessAi], [remark], [updatedBy])
        VALUES
          (${targetId}, ${portalBit}, ${biBit}, ${wmsBit}, ${aiBit}, ${remark || null}, ${updatedBy});
      END
    `;

    await db.auditEvent
      .create({
        data: {
          action: "글로벌 포털 접근 권한 변경",
          actorEmail: actor.userId || actor.email,
          target: `${targetId} [Portal:${portalBit ? "O" : "X"}, BI:${biBit ? "O" : "X"}, WMS:${wmsBit ? "O" : "X"}, AI:${aiBit ? "O" : "X"}]`,
        },
      })
      .catch(() => {});

    revalidatePath("/admin/global-access");
    revalidatePath("/user-dashboard/system/global-access");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "권한 저장 중 오류가 발생했습니다.",
    };
  }
}

export async function bulkUpdateGlobalServiceAccess(input: {
  userIds: string[];
  service: "portal" | "bi" | "wms" | "ai";
  allowed: boolean;
}): Promise<{ success: boolean; updatedCount?: number; error?: string }> {
  try {
    const actor = await requireGlobalAccessManager();
    const dbKey = normalizeDatabaseKey(actor.database ?? "default");
    await ensureGlobalAccessInfrastructure(dbKey);
    const db = getPrisma(dbKey);

    const uniqueIds = Array.from(
      new Set((input.userIds || []).map((id) => id.trim()).filter(Boolean))
    );
    if (uniqueIds.length === 0) {
      return { success: false, error: "변경할 사용자를 1명 이상 선택해 주세요." };
    }

    const valBit = input.allowed ? 1 : 0;
    const updatedBy = (actor.name ? `${actor.name}(${actor.userId})` : actor.userId).slice(0, 100);

    for (const uid of uniqueIds) {
      const isSuperAdmin = uid.toLowerCase() === "admin";
      const defPortal = input.service === "portal" ? valBit : 1;
      const defBi = input.service === "bi" ? valBit : isSuperAdmin ? 1 : 0;
      const defWms = input.service === "wms" ? valBit : isSuperAdmin ? 1 : 0;
      const defAi = input.service === "ai" ? valBit : isSuperAdmin ? 1 : 0;

      if (input.service === "portal") {
        await db.$executeRaw`
          IF EXISTS (SELECT 1 FROM dbo.DuksanPortal_GlobalServiceAccess WHERE [userId] = ${uid})
            UPDATE dbo.DuksanPortal_GlobalServiceAccess SET [canAccessPortal] = ${valBit}, [updatedBy] = ${updatedBy}, [updatedAt] = GETDATE() WHERE [userId] = ${uid}
          ELSE
            INSERT INTO dbo.DuksanPortal_GlobalServiceAccess ([userId], [canAccessPortal], [canAccessBi], [canAccessWms], [canAccessAi], [updatedBy])
            VALUES (${uid}, ${defPortal}, ${defBi}, ${defWms}, ${defAi}, ${updatedBy})
        `;
      } else if (input.service === "bi") {
        await db.$executeRaw`
          IF EXISTS (SELECT 1 FROM dbo.DuksanPortal_GlobalServiceAccess WHERE [userId] = ${uid})
            UPDATE dbo.DuksanPortal_GlobalServiceAccess SET [canAccessBi] = ${valBit}, [updatedBy] = ${updatedBy}, [updatedAt] = GETDATE() WHERE [userId] = ${uid}
          ELSE
            INSERT INTO dbo.DuksanPortal_GlobalServiceAccess ([userId], [canAccessPortal], [canAccessBi], [canAccessWms], [canAccessAi], [updatedBy])
            VALUES (${uid}, ${defPortal}, ${defBi}, ${defWms}, ${defAi}, ${updatedBy})
        `;
      } else if (input.service === "wms") {
        await db.$executeRaw`
          IF EXISTS (SELECT 1 FROM dbo.DuksanPortal_GlobalServiceAccess WHERE [userId] = ${uid})
            UPDATE dbo.DuksanPortal_GlobalServiceAccess SET [canAccessWms] = ${valBit}, [updatedBy] = ${updatedBy}, [updatedAt] = GETDATE() WHERE [userId] = ${uid}
          ELSE
            INSERT INTO dbo.DuksanPortal_GlobalServiceAccess ([userId], [canAccessPortal], [canAccessBi], [canAccessWms], [canAccessAi], [updatedBy])
            VALUES (${uid}, ${defPortal}, ${defBi}, ${defWms}, ${defAi}, ${updatedBy})
        `;
      } else {
        await db.$executeRaw`
          IF EXISTS (SELECT 1 FROM dbo.DuksanPortal_GlobalServiceAccess WHERE [userId] = ${uid})
            UPDATE dbo.DuksanPortal_GlobalServiceAccess SET [canAccessAi] = ${valBit}, [updatedBy] = ${updatedBy}, [updatedAt] = GETDATE() WHERE [userId] = ${uid}
          ELSE
            INSERT INTO dbo.DuksanPortal_GlobalServiceAccess ([userId], [canAccessPortal], [canAccessBi], [canAccessWms], [canAccessAi], [updatedBy])
            VALUES (${uid}, ${defPortal}, ${defBi}, ${defWms}, ${defAi}, ${updatedBy})
        `;
      }
    }

    await db.auditEvent
      .create({
        data: {
          action: "글로벌 포털 접근 권한 일괄 변경",
          actorEmail: actor.userId || actor.email,
          target: `${uniqueIds.length}명 · ${input.service.toUpperCase()} => ${input.allowed ? "허용" : "차단"}`,
        },
      })
      .catch(() => {});

    revalidatePath("/admin/global-access");
    revalidatePath("/user-dashboard/system/global-access");
    return { success: true, updatedCount: uniqueIds.length };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "일괄 권한 변경에 실패했습니다.",
    };
  }
}

export async function resetGlobalServiceAccess(
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await requireGlobalAccessManager();
    const dbKey = normalizeDatabaseKey(actor.database ?? "default");
    const db = getPrisma(dbKey);
    const targetId = String(userId || "").trim();
    if (!targetId) return { success: false, error: "사용자 ID가 필요합니다." };

    await db.$executeRaw`
      DELETE FROM dbo.DuksanPortal_GlobalServiceAccess WHERE [userId] = ${targetId}
    `;

    revalidatePath("/admin/global-access");
    revalidatePath("/user-dashboard/system/global-access");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "기본값 초기화에 실패했습니다.",
    };
  }
}

/**
 * 특정 로그인 사용자의 AI 챗봇 사용 권한 여부를 DB 기준으로 엄격히 판별합니다.
 * - 일반 사용자 기본값: false (차단, 관리자가 허용해야만 사용 가능)
 * - 슈퍼 관리자(admin / role=ADMIN) 기본값: true
 */
export async function checkUserCanAccessAi(user: AuthUser | null): Promise<boolean> {
  if (!user) return false;
  const uid = String(user.userId || user.id || "").trim();
  if (!uid) return false;
  const isSuper = uid.toLowerCase() === "admin" || user.role === "ADMIN";
  const dbKey = normalizeDatabaseKey(user.database ?? "default");
  try {
    await ensureGlobalAccessInfrastructure(dbKey);
    const db = getPrisma(dbKey);
    const rows = await db.$queryRaw<Array<{ canAccessAi: boolean | number }>>`
      SELECT TOP 1 [canAccessAi]
      FROM dbo.DuksanPortal_GlobalServiceAccess
      WHERE LOWER([userId]) = LOWER(${uid})
    `;
    if (rows.length > 0) {
      return Boolean(rows[0].canAccessAi);
    }
    return isSuper;
  } catch {
    return isSuper;
  }
}

export async function getSingleUserAiAccess(targetUserId: string): Promise<{
  success: boolean;
  canAccessAi: boolean;
}> {
  try {
    const actor = await requireGlobalAccessManager();
    const dbKey = normalizeDatabaseKey(actor.database ?? "default");
    await ensureGlobalAccessInfrastructure(dbKey);
    const db = getPrisma(dbKey);
    const uid = String(targetUserId || "").trim();
    if (!uid) return { success: false, canAccessAi: false };
    const rows = await db.$queryRaw<Array<{ canAccessAi: boolean | number }>>`
      SELECT TOP 1 [canAccessAi]
      FROM dbo.DuksanPortal_GlobalServiceAccess
      WHERE LOWER([userId]) = LOWER(${uid})
    `;
    if (rows.length > 0) {
      return { success: true, canAccessAi: Boolean(rows[0].canAccessAi) };
    }
    return { success: true, canAccessAi: uid.toLowerCase() === "admin" };
  } catch {
    return { success: false, canAccessAi: false };
  }
}

export async function setSingleUserAiAccess(
  targetUserId: string,
  canAccessAi: boolean
): Promise<{ success: boolean; error?: string }> {
  return bulkUpdateGlobalServiceAccess({
    userIds: [targetUserId],
    service: "ai",
    allowed: canAccessAi,
  });
}
