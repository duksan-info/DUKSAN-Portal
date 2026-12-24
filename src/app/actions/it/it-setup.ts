"use server";

import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { normalizeDatabaseKey } from "@/lib/db-config";
import { invalidateRbacCache } from "@/lib/rbac-server";
import { IT_TEAM_GROUP_CODE } from "@/lib/it-asset-auth";
import { ensureWorkLogTables } from "@/lib/worklog-schema";

const initializedDbs = new Set<string>();
const inflightPromises = new Map<string, Promise<void>>();
const IT_SETUP_VERSION = "v20261224_long_term";

/**
 * 기본 IT팀 초기 사용자 ID 목록 (최초 GRP_IT 생성 시 1회 자동 배정, 이후 관리자 콘솔 :3001에서 자유 편집 가능)
 * - 000303: 박용현 수석
 * - 000368: 김연수 대리
 * - 000557: 김휘수 사원
 * - redpyh: 박용현 테스트 계정
 * - admin: 슈퍼 관리자
 */
const DEFAULT_IT_TEAM_USER_IDS = ["000303", "000368", "000557", "redpyh", "admin"];

export async function ensureItAssetInfrastructure(
  dbKey: string = "default",
  force: boolean = false
) {
  const normDb = normalizeDatabaseKey(dbKey);
  const cacheKey = `${normDb}:${IT_SETUP_VERSION}`;
  if (!force && initializedDbs.has(cacheKey)) return;

  const existing = inflightPromises.get(cacheKey);
  if (!force && existing) {
    await existing;
    return;
  }

  const runPromise = (async () => {
    // 인증된 세션이 있는 경우 세션 DB 일치 확인
    const sessionUser =
      (await getCurrentUser().catch(() => null)) ||
      (await getCurrentUser("USER").catch(() => null)) ||
      (await getCurrentUser("ADMIN").catch(() => null));
    if (
      sessionUser &&
      normalizeDatabaseKey(sessionUser.database ?? "default") !== normDb
    ) {
      return;
    }

    const db = getPrisma(normDb);

    try {
      // 1. 3개 IT 관리 테이블 DDL 보장
      await db.$executeRawUnsafe(`
        IF OBJECT_ID(N'dbo.DuksanPortal_IT_Document', N'U') IS NULL
        BEGIN
          CREATE TABLE dbo.DuksanPortal_IT_Document (
            [docId]           NVARCHAR(30)   NOT NULL PRIMARY KEY,
            [docNo]           INT            NOT NULL DEFAULT (0),
            [category]        NVARCHAR(100)  NOT NULL,
            [title]           NVARCHAR(500)  NOT NULL,
            [author]          NVARCHAR(100)  NULL,
            [regDate]         NVARCHAR(30)   NULL,
            [version]         NVARCHAR(30)   NULL,
            [retention]       NVARCHAR(50)   NULL,
            [officialDocNo]   NVARCHAR(100)  NULL,
            [summary]         NVARCHAR(MAX)  NULL,
            [fullBody]        NVARCHAR(MAX)  NULL,
            [rawTablesJson]   NVARCHAR(MAX)  NULL,
            [htmlSource]      NVARCHAR(MAX)  NULL,
            [tableCount]      INT            NOT NULL DEFAULT (0),
            [attachmentCount] INT            NOT NULL DEFAULT (0),
            [status]          NVARCHAR(50)   NOT NULL DEFAULT (N'미확인'),
            [ownerName]       NVARCHAR(100)  NULL,
            [checkedAt]       NVARCHAR(30)   NULL,
            [webUrl]          NVARCHAR(1000) NULL,
            [sheetName]       NVARCHAR(200)  NULL,
            [createdBy]       NVARCHAR(100)  NULL,
            [updatedBy]       NVARCHAR(100)  NULL,
            [createdAt]       DATETIME2(7)   NOT NULL DEFAULT (GETDATE()),
            [updatedAt]       DATETIME2(7)   NOT NULL DEFAULT (GETDATE())
          );
          CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_Document_Category ON dbo.DuksanPortal_IT_Document ([category] ASC, [docNo] ASC);
          CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_Document_Status ON dbo.DuksanPortal_IT_Document ([status] ASC);
        END
      `);

      await db.$executeRawUnsafe(`
        IF OBJECT_ID(N'dbo.DuksanPortal_IT_LedgerItem', N'U') IS NULL
        BEGIN
          CREATE TABLE dbo.DuksanPortal_IT_LedgerItem (
            [id]             NVARCHAR(50)   NOT NULL PRIMARY KEY,
            [sheetKey]       NVARCHAR(40)   NOT NULL,
            [sortOrder]      INT            NOT NULL DEFAULT (0),
            [category]       NVARCHAR(200)  NULL,
            [subCategory]    NVARCHAR(200)  NULL,
            [primaryKey]     NVARCHAR(300)  NULL,
            [title]          NVARCHAR(500)  NULL,
            [status]         NVARCHAR(50)   NOT NULL DEFAULT (N'미확인'),
            [ownerName]      NVARCHAR(100)  NULL,
            [checkedAt]      NVARCHAR(30)   NULL,
            [docId]          NVARCHAR(30)   NULL,
            [sourceLocation] NVARCHAR(200)  NULL,
            [sourceUrl]      NVARCHAR(1000) NULL,
            [fieldsJson]     NVARCHAR(MAX)  NOT NULL DEFAULT (N'{}'),
            [searchText]     NVARCHAR(MAX)  NULL,
            [remark]         NVARCHAR(1000) NULL,
            [createdBy]      NVARCHAR(100)  NULL,
            [updatedBy]      NVARCHAR(100)  NULL,
            [createdAt]      DATETIME2(7)   NOT NULL DEFAULT (GETDATE()),
            [updatedAt]      DATETIME2(7)   NOT NULL DEFAULT (GETDATE())
          );
          CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_LedgerItem_Sheet_Sort ON dbo.DuksanPortal_IT_LedgerItem ([sheetKey] ASC, [sortOrder] ASC);
          CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_LedgerItem_Sheet_Status ON dbo.DuksanPortal_IT_LedgerItem ([sheetKey] ASC, [status] ASC);
          CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_LedgerItem_DocId ON dbo.DuksanPortal_IT_LedgerItem ([docId] ASC);
        END
      `);

      await db.$executeRawUnsafe(`
        IF OBJECT_ID(N'dbo.DuksanPortal_IT_ChangeLog', N'U') IS NULL
        BEGIN
          CREATE TABLE dbo.DuksanPortal_IT_ChangeLog (
            [id]          NVARCHAR(50)   NOT NULL PRIMARY KEY,
            [changedDate] NVARCHAR(30)   NOT NULL,
            [targetSheet] NVARCHAR(60)   NOT NULL,
            [targetId]    NVARCHAR(50)   NOT NULL,
            [fieldName]   NVARCHAR(200)  NOT NULL,
            [beforeValue] NVARCHAR(MAX)  NULL,
            [afterValue]  NVARCHAR(MAX)  NULL,
            [changedBy]   NVARCHAR(100)  NOT NULL,
            [reason]      NVARCHAR(500)  NULL,
            [isAuto]      BIT            NOT NULL DEFAULT (1),
            [createdAt]   DATETIME2(7)   NOT NULL DEFAULT (GETDATE())
          );
          CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_ChangeLog_Created ON dbo.DuksanPortal_IT_ChangeLog ([createdAt] DESC);
          CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_ChangeLog_Target ON dbo.DuksanPortal_IT_ChangeLog ([targetSheet] ASC, [targetId] ASC);
        END
      `);

      // 1-2. 업무일지(IT_0006) 테이블 3종 + 업무 구분 코드 보장 (실패해도 기존 IT 화면은 계속 동작)
      await ensureWorkLogTables(db).catch((err) => {
        console.error("[IT Setup] ensureWorkLogTables error:", err);
      });

      // 2. 시스템 정의 코드 1001(업무구분)에 IT관리 추가 보장
      await db.$executeRawUnsafe(`
        IF OBJECT_ID(N'dbo.DuksanPortal_SysCodeMinor', N'U') IS NOT NULL
          AND EXISTS (SELECT 1 FROM dbo.DuksanPortal_SysCodeMajor WHERE majorCode = '1001')
          AND NOT EXISTS (SELECT 1 FROM dbo.DuksanPortal_SysCodeMinor WHERE majorCode = '1001' AND minorCode = '1001012')
        BEGIN
          INSERT INTO dbo.DuksanPortal_SysCodeMinor (id, majorCode, minorCode, minorName, sortOrder, remark, dictName, isActive)
          VALUES ('syscode_1001_1001012', '1001', '1001012', N'IT관리', 12, N'IT팀 전용 인프라·라이선스·자산·문서 통합 관리', 'it', 1);
        END
      `).catch(() => {});

      // 3. 3-Tier 메뉴 구조 (FN_IT -> 4 Processes -> IT_0001 ~ IT_0006)
      await db.menuFunction.upsert({
        where: { functionId: "FN_IT" },
        update: {
          functionName: "IT관리",
          wordName: "IT관리",
          isVisible: true,
        },
        create: {
          functionId: "FN_IT",
          functionCode: "FN_IT",
          functionName: "IT관리",
          wordName: "IT관리",
          sortOrder: 12,
          isVisible: true,
          appType: "Web",
          remark: "IT팀 전용 인프라·IP·라이선스·자산·문서 통합 관리",
        },
      });

      const procDefs = [
        { processId: "PROC_IT_OVERVIEW", processName: "IT 통합 현황", processSort: 1 },
        { processId: "PROC_IT_INFRA", processName: "인프라 · 라이선스 · 자산", processSort: 2 },
        { processId: "PROC_IT_DOCS", processName: "계약 · 문서 · 매뉴얼", processSort: 3 },
        { processId: "PROC_IT_WORKLOG", processName: "업무일지", processSort: 4 },
      ];

      for (const p of procDefs) {
        await db.menuProcess.upsert({
          where: { processId: p.processId },
          update: {
            functionId: "FN_IT",
            processName: p.processName,
            wordName: p.processName,
            processSort: p.processSort,
          },
          create: {
            processId: p.processId,
            functionId: "FN_IT",
            processName: p.processName,
            wordName: p.processName,
            processSort: p.processSort,
          },
        });
      }

      // 4. IT팀 전용 권한 그룹(GRP_IT) 생성 및 최초 1회 IT팀원 배정
      const itGroup = await db.permissionGroup.upsert({
        where: { code: IT_TEAM_GROUP_CODE },
        update: {
          name: "IT팀 전용 관리 그룹",
          description: "IT 인프라·IP·라이선스·장비·문서 통합 관리 (IT팀 전용 접근 제한)",
        },
        create: {
          code: IT_TEAM_GROUP_CODE,
          name: "IT팀 전용 관리 그룹",
          description: "IT 인프라·IP·라이선스·장비·문서 통합 관리 (IT팀 전용 접근 제한)",
        },
      });

      const existingItMemberCount = await db.userGroupAssignment.count({
        where: { groupId: itGroup.id },
      });

      if (existingItMemberCount === 0) {
        for (const uid of DEFAULT_IT_TEAM_USER_IDS) {
          await db.userGroupAssignment
            .upsert({
              where: { userId_groupId: { userId: uid, groupId: itGroup.id } },
              update: {},
              create: { userId: uid, groupId: itGroup.id },
            })
            .catch(() => {});
        }
      }

      // 5. 6개 IT 프로그램 & 메뉴 등록 + GRP_IT 전용 권한 부여
      const programDefs = [
        {
          code: "IT_0001",
          programId: "PGM_IT_0001",
          name: "IT 통합 현황 및 변경이력",
          path: "/user-dashboard/it/it-0001",
          icon: "LayoutDashboard",
          processId: "PROC_IT_OVERVIEW",
          sortOrder: 1,
        },
        {
          code: "IT_0002",
          programId: "PGM_IT_0002",
          name: "IP · 서버 · 내선 통합 관리",
          path: "/user-dashboard/it/it-0002",
          icon: "Network",
          processId: "PROC_IT_INFRA",
          sortOrder: 1,
        },
        {
          code: "IT_0003",
          programId: "PGM_IT_0003",
          name: "SW 라이선스 · 구매 · 계정 관리",
          path: "/user-dashboard/it/it-0003",
          icon: "KeyRound",
          processId: "PROC_IT_INFRA",
          sortOrder: 2,
        },
        {
          code: "IT_0004",
          programId: "PGM_IT_0004",
          name: "IT 장비 · PC · 프린터 · 모바일 관리",
          path: "/user-dashboard/it/it-0004",
          icon: "Monitor",
          processId: "PROC_IT_INFRA",
          sortOrder: 3,
        },
        {
          code: "IT_0005",
          programId: "PGM_IT_0005",
          name: "IT 문서 · 매뉴얼 · 계약 · 자료실",
          path: "/user-dashboard/it/it-0005",
          icon: "FileText",
          processId: "PROC_IT_DOCS",
          sortOrder: 1,
        },
        {
          code: "IT_0006",
          programId: "PGM_IT_0006",
          name: "업무일지",
          path: "/user-dashboard/it/it-0006",
          icon: "FileText",
          processId: "PROC_IT_WORKLOG",
          sortOrder: 1,
        },
      ];

      for (const def of programDefs) {
        await db.program.upsert({
          where: { programCode: def.code },
          update: {
            programName: def.name,
            category: "it",
            path: def.path,
            icon: def.icon,
            isActive: true,
          },
          create: {
            programId: def.programId,
            programCode: def.code,
            programName: def.name,
            category: "it",
            path: def.path,
            icon: def.icon,
            isActive: true,
          },
        });

        const existingMenu = await db.menu.findUnique({
          where: { code: def.code },
        });

        let menuId: string;
        if (!existingMenu) {
          const created = await db.menu.create({
            data: {
              code: def.code,
              name: def.name,
              type: "SIDE_SUB",
              category: "it",
              path: def.path,
              icon: def.icon,
              sortOrder: def.sortOrder,
              functionId: "FN_IT",
              processId: def.processId,
              programId: def.programId,
              isVisible: true,
            },
          });
          menuId = created.id;
        } else {
          menuId = existingMenu.id;
          // 직무조사표가 인사관리 메뉴로 옮겨 가면서 바뀐 이름. 관리자가 따로 고친 이름은 그대로 둡니다.
          if (def.code === "IT_0006" && existingMenu.name === "업무일지 · 직무조사표") {
            await db.menu.update({ where: { id: menuId }, data: { name: def.name } });
          }
          if (!existingMenu.functionId || !existingMenu.processId) {
            await db.menu.update({
              where: { id: menuId },
              data: {
                functionId: existingMenu.functionId || "FN_IT",
                processId: existingMenu.processId || def.processId,
                programId: existingMenu.programId || def.programId,
              },
            });
          }
        }

        // 오직 GRP_IT(IT팀 전용 그룹)에만 권한 부여!
        await db.groupMenuPermission
          .upsert({
            where: { groupId_menuId: { groupId: itGroup.id, menuId } },
            update: {},
            create: { groupId: itGroup.id, menuId },
          })
          .catch(() => {});
      }

      invalidateRbacCache(normDb);
      initializedDbs.add(cacheKey);
    } catch (err) {
      console.error("[IT Setup] ensureItAssetInfrastructure error:", err);
    }
  })();

  inflightPromises.set(cacheKey, runPromise);
  try {
    await runPromise;
  } finally {
    inflightPromises.delete(cacheKey);
  }
}
