"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export type SysCodeMajorDTO = {
  majorCode: string;
  majorName: string;
  sortOrder: number;
  remark: string | null;
  isActive: boolean;
  minorCount: number;
};

export type SysCodeMinorDTO = {
  id: string;
  majorCode: string;
  minorCode: string;
  minorName: string;
  sortOrder: number;
  remark: string | null;
  dictName: string | null;
  isActive: boolean;
};

export type DynamicModuleCategoryDTO = {
  code: string;
  minorCode: string;
  name: string;
  label: string;
  badgeClass: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
};

const BADGE_PALETTE: Record<string, string> = {
  sale: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30",
  product: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30",
  finance: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  purchase: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30",
  budget: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30",
  cost: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30",
  stdcost: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30",
  hr: "bg-pink-500/10 text-pink-600 dark:text-pink-400 border-pink-500/30",
  lab: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/30",
  system: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30",
  common: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/30",
};

const FALLBACK_ROTATING_BADGES = [
  "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/30",
  "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30",
  "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/30",
  "bg-lime-500/10 text-lime-700 dark:text-lime-400 border-lime-500/30",
  "bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400 border-fuchsia-500/30",
];

function resolveBadgeClass(moduleKey: string, idx: number): string {
  const lower = moduleKey.toLowerCase();
  if (BADGE_PALETTE[lower]) return BADGE_PALETTE[lower];
  return FALLBACK_ROTATING_BADGES[idx % FALLBACK_ROTATING_BADGES.length];
}

const initializedDbs = new Set<string>();
const initializingMap = new Map<string, Promise<void>>();
const SYSCODE_VERSION = "v20261119_syscode_init";

export async function ensureSystemCodeInfrastructure(dbKey: string = "default") {
  const cacheKey = `${dbKey}:${SYSCODE_VERSION}`;
  if (initializedDbs.has(cacheKey)) return;

  const inflight = initializingMap.get(cacheKey);
  if (inflight) {
    await inflight;
    return;
  }

  const runPromise = (async () => {
    const db = getPrisma(dbKey);
    try {
      await db.$executeRawUnsafe(`
        IF OBJECT_ID(N'dbo.DuksanBI_SysCodeMajor', N'U') IS NULL
        BEGIN
          CREATE TABLE dbo.DuksanBI_SysCodeMajor (
            [majorCode] NVARCHAR(30)   NOT NULL PRIMARY KEY,
            [majorName] NVARCHAR(200)  NOT NULL,
            [sortOrder] INT            NOT NULL DEFAULT 0,
            [remark]    NVARCHAR(500)  NULL,
            [isActive]  BIT            NOT NULL DEFAULT 1,
            [createdAt] DATETIME2(7)   NOT NULL DEFAULT GETDATE(),
            [updatedAt] DATETIME2(7)   NOT NULL DEFAULT GETDATE()
          );
        END

        IF OBJECT_ID(N'dbo.DuksanBI_SysCodeMinor', N'U') IS NULL
        BEGIN
          CREATE TABLE dbo.DuksanBI_SysCodeMinor (
            [id]        NVARCHAR(100)  NOT NULL PRIMARY KEY,
            [majorCode] NVARCHAR(30)   NOT NULL,
            [minorCode] NVARCHAR(50)   NOT NULL,
            [minorName] NVARCHAR(200)  NOT NULL,
            [sortOrder] INT            NOT NULL DEFAULT 1,
            [remark]    NVARCHAR(500)  NULL,
            [dictName]  NVARCHAR(200)  NULL,
            [isActive]  BIT            NOT NULL DEFAULT 1,
            [createdAt] DATETIME2(7)   NOT NULL DEFAULT GETDATE(),
            [updatedAt] DATETIME2(7)   NOT NULL DEFAULT GETDATE(),
            CONSTRAINT UQ_SysCodeMinor_Major_Minor UNIQUE ([majorCode], [minorCode]),
            CONSTRAINT FK_SysCodeMinor_Major FOREIGN KEY ([majorCode])
              REFERENCES dbo.DuksanBI_SysCodeMajor ([majorCode]) ON DELETE CASCADE
          );
          CREATE NONCLUSTERED INDEX IX_SysCodeMinor_Major_Sort
            ON dbo.DuksanBI_SysCodeMinor ([majorCode] ASC, [sortOrder] ASC);
        END
      `);

      const countRes = await db.sysCodeMajor.count();
      if (countRes === 0) {
        const seedMajors = [
          { majorCode: "1001", majorName: "업무구분", sortOrder: 1, remark: "프로그램 등록 관리의 전체 업무 구분(모듈) 정의" },
          { majorCode: "1002", majorName: "국가", sortOrder: 2, remark: "수출입 및 거래처 국가 코드" },
          { majorCode: "1003", majorName: "단위사용구분", sortOrder: 3, remark: "업무 도메인별 기준단위 사용 구분" },
          { majorCode: "1004", majorName: "거래처종류", sortOrder: 4, remark: "국내/해외 매입·매출·외주 거래처 구분" },
          { majorCode: "1100", majorName: "메뉴세트", sortOrder: 5, remark: "포털 메뉴 구성 세트 구분" },
          { majorCode: "2001", majorName: "품목자산구분", sortOrder: 6, remark: "완제품·반제품·원부재료 자산 분류" },
          { majorCode: "2002", majorName: "표준원가 버전상태", sortOrder: 7, remark: "표준원가 버전 진행/확정 상태" },
          { majorCode: "2003", majorName: "통화구분", sortOrder: 8, remark: "원화 및 외화 기준환율 통화 코드" },
          { majorCode: "2004", majorName: "공정시간단위", sortOrder: 9, remark: "워크센터 인시(MH) / 기계시(MCH) 구분" },
          { majorCode: "2005", majorName: "원가차이유형", sortOrder: 10, remark: "표준 대 실제원가 3대 차이 유형" },
        ];

        for (const mj of seedMajors) {
          await db.sysCodeMajor.create({ data: mj });
        }

        const seedMinors: Array<{
          majorCode: string;
          minorCode: string;
          minorName: string;
          sortOrder: number;
          remark: string;
          dictName: string;
          isActive?: boolean;
        }> = [
          // 1001: 업무구분 (프로그램 등록 관리 '전체 업무 구분'과 실시간 연동! 사전명 = 영문 모듈 키)
          { majorCode: "1001", minorCode: "1001001", minorName: "영업", sortOrder: 1, remark: "영업 실적, 수주/매출 현황, 거래처 관리", dictName: "sale" },
          { majorCode: "1001", minorCode: "1001002", minorName: "생산", sortOrder: 2, remark: "생산 계획, 제조 실적, 공정 및 설비 가동", dictName: "product" },
          { majorCode: "1001", minorCode: "1001003", minorName: "재무", sortOrder: 3, remark: "재무상태표, 손익계산서, 회계 결산 및 자금", dictName: "finance" },
          { majorCode: "1001", minorCode: "1001004", minorName: "구매", sortOrder: 4, remark: "발주 관리, 원부자재 입고 및 매입정산", dictName: "purchase" },
          { majorCode: "1001", minorCode: "1001005", minorName: "예산", sortOrder: 5, remark: "부서별 예산 편성 및 예실 대비 분석", dictName: "budget" },
          { majorCode: "1001", minorCode: "1001006", minorName: "실제원가(재무)", sortOrder: 6, remark: "제품별 실제제조원가 및 재무 원가결산", dictName: "cost" },
          { majorCode: "1001", minorCode: "1001007", minorName: "표준원가", sortOrder: 7, remark: "다단계 표준원가 적상, 차이분석 및 ERP 원가자료 조회", dictName: "stdcost" },
          { majorCode: "1001", minorCode: "1001008", minorName: "인사", sortOrder: 8, remark: "인사 정보, 근태 현황 및 급여 관리", dictName: "hr" },
          { majorCode: "1001", minorCode: "1001009", minorName: "실험실", sortOrder: 9, remark: "다차원 OLAP 피벗 큐브 및 분석 실험실", dictName: "lab" },
          { majorCode: "1001", minorCode: "1001010", minorName: "시스템", sortOrder: 10, remark: "시스템 정의 코드, 프로그램명 수정 및 환경설정", dictName: "system" },
          { majorCode: "1001", minorCode: "1001011", minorName: "공통", sortOrder: 11, remark: "공지사항 및 전사 공통 화면", dictName: "common" },

          // 1002: 국가
          { majorCode: "1002", minorCode: "1002001", minorName: "대한민국", sortOrder: 1, remark: "KR / 원화(KRW)", dictName: "KR" },
          { majorCode: "1002", minorCode: "1002002", minorName: "미국", sortOrder: 2, remark: "US / 달러(USD)", dictName: "US" },
          { majorCode: "1002", minorCode: "1002003", minorName: "일본", sortOrder: 3, remark: "JP / 엔화(JPY)", dictName: "JP" },
          { majorCode: "1002", minorCode: "1002004", minorName: "중국", sortOrder: 4, remark: "CN / 위안화(CNY)", dictName: "CN" },
          { majorCode: "1002", minorCode: "1002005", minorName: "유럽연합", sortOrder: 5, remark: "EU / 유로화(EUR)", dictName: "EU" },

          // 1003: 단위사용구분 (K-System 참조 화면 동일 예시)
          { majorCode: "1003", minorCode: "1003001", minorName: "구매", sortOrder: 1, remark: "구매", dictName: "구매" },
          { majorCode: "1003", minorCode: "1003002", minorName: "영업", sortOrder: 2, remark: "영업", dictName: "영업" },
          { majorCode: "1003", minorCode: "1003003", minorName: "생산", sortOrder: 3, remark: "생산", dictName: "생산" },
          { majorCode: "1003", minorCode: "1003004", minorName: "BOM", sortOrder: 4, remark: "BOM", dictName: "BOM" },
          { majorCode: "1003", minorCode: "1003008", minorName: "물류", sortOrder: 5, remark: "물류", dictName: "물류" },
          { majorCode: "1003", minorCode: "1003009", minorName: "프로젝트", sortOrder: 9, remark: "프로젝트", dictName: "프로젝트" },
          { majorCode: "1003", minorCode: "1003010", minorName: "원가용 제품", sortOrder: 10, remark: "원가용 제품", dictName: "원가용 제품" },
          { majorCode: "1003", minorCode: "1003011", minorName: "원가용 재공품", sortOrder: 11, remark: "원가용 재공품", dictName: "원가용 재공품" },

          // 1004: 거래처종류
          { majorCode: "1004", minorCode: "1004001", minorName: "국내매입처", sortOrder: 1, remark: "국내 원부자재 공급사", dictName: "DOM_VENDOR" },
          { majorCode: "1004", minorCode: "1004002", minorName: "해외수출자(수입처)", sortOrder: 2, remark: "수입원가 해외 공급사", dictName: "IMP_VENDOR" },
          { majorCode: "1004", minorCode: "1004003", minorName: "외주가공처", sortOrder: 3, remark: "외주 정제·분석·임가공처", dictName: "OUTSOURCE" },
          { majorCode: "1004", minorCode: "1004004", minorName: "매출처", sortOrder: 4, remark: "국내외 고객사", dictName: "CUSTOMER" },

          // 1100: 메뉴세트
          { majorCode: "1100", minorCode: "1100001", minorName: "사용자 ERP 포털", sortOrder: 1, remark: "기본 사용자 포털 (:3000)", dictName: "USER_PORTAL" },
          { majorCode: "1100", minorCode: "1100002", minorName: "관리자 콘솔", sortOrder: 2, remark: "시스템 관리자 포털 (:3001)", dictName: "ADMIN_PORTAL" },

          // 2001: 품목자산구분
          { majorCode: "2001", minorCode: "2001001", minorName: "완제품", sortOrder: 1, remark: "제품 (FIN)", dictName: "FIN" },
          { majorCode: "2001", minorCode: "2001002", minorName: "반제품", sortOrder: 2, remark: "반제품/중간체 (HALF)", dictName: "HALF" },
          { majorCode: "2001", minorCode: "2001003", minorName: "원재료", sortOrder: 3, remark: "주원료/용매 (RAW)", dictName: "RAW" },
          { majorCode: "2001", minorCode: "2001004", minorName: "부재료/용기", sortOrder: 4, remark: "포장재/용기 (SUB)", dictName: "SUB" },
          { majorCode: "2001", minorCode: "2001005", minorName: "상품", sortOrder: 5, remark: "외부 매입 상품 (GOODS)", dictName: "GOODS" },

          // 2002: 표준원가 버전상태
          { majorCode: "2002", minorCode: "2002001", minorName: "작성중", sortOrder: 1, remark: "기준정보 편집 가능 상태", dictName: "DRAFT" },
          { majorCode: "2002", minorCode: "2002002", minorName: "적상완료", sortOrder: 2, remark: "다단계 BOM 적상 배치 완료", dictName: "CALCULATED" },
          { majorCode: "2002", minorCode: "2002003", minorName: "확정마감", sortOrder: 3, remark: "수정 잠금 및 차이분석 기준 확정", dictName: "CONFIRMED" },

          // 2003: 통화구분
          { majorCode: "2003", minorCode: "2003001", minorName: "원화 (KRW)", sortOrder: 1, remark: "대한민국 원", dictName: "KRW" },
          { majorCode: "2003", minorCode: "2003002", minorName: "미국 달러 (USD)", sortOrder: 2, remark: "US Dollar", dictName: "USD" },
          { majorCode: "2003", minorCode: "2003003", minorName: "유럽 유로 (EUR)", sortOrder: 3, remark: "Euro", dictName: "EUR" },
          { majorCode: "2003", minorCode: "2003004", minorName: "일본 엔 (JPY)", sortOrder: 4, remark: "Japanese Yen", dictName: "JPY" },
          { majorCode: "2003", minorCode: "2003005", minorName: "중국 위안 (CNY)", sortOrder: 5, remark: "Chinese Yuan", dictName: "CNY" },

          // 2004: 공정시간단위
          { majorCode: "2004", minorCode: "2004001", minorName: "인시 (MH)", sortOrder: 1, remark: "작업자 직접투입 인시 (Man-Hour)", dictName: "MH" },
          { majorCode: "2004", minorCode: "2004002", minorName: "기계시 (MCH)", sortOrder: 2, remark: "설비/반응기 가동시간 (Machine-Hour)", dictName: "MCH" },

          // 2005: 원가차이유형
          { majorCode: "2005", minorCode: "2005001", minorName: "가격/임율차이", sortOrder: 1, remark: "(실제단가 - 표준단가) × 실제투입량", dictName: "PRICE" },
          { majorCode: "2005", minorCode: "2005002", minorName: "수량/수율차이", sortOrder: 2, remark: "(실제투입량 - 표준소요량) × 표준단가", dictName: "USAGE" },
          { majorCode: "2005", minorCode: "2005003", minorName: "조업도/능률차이", sortOrder: 3, remark: "고정제조경비 조업도 및 작업능률 차이", dictName: "VOLUME" },
        ];

        for (const mn of seedMinors) {
          await db.sysCodeMinor.create({
            data: {
              majorCode: mn.majorCode,
              minorCode: mn.minorCode,
              minorName: mn.minorName,
              sortOrder: mn.sortOrder,
              remark: mn.remark,
              dictName: mn.dictName,
              isActive: mn.isActive ?? true,
            },
          });
        }
      }

      // 프로그램 카탈로그(DuksanBI_Program / DuksanBI_Menu)에 '시스템 정의 코드' 등록 보장
      await db.program.upsert({
        where: { programCode: "SYS_CODE_001" },
        update: {
          programName: "시스템 정의 코드",
          category: "system",
          path: "/user-dashboard/system/system-codes",
          icon: "Settings",
          isActive: true,
        },
        create: {
          programId: "PGM_SYS_CODE_001",
          programCode: "SYS_CODE_001",
          programName: "시스템 정의 코드",
          category: "system",
          path: "/user-dashboard/system/system-codes",
          icon: "Settings",
          isActive: true,
        },
      });

      const existingSysMenu = await db.menu.findUnique({
        where: { code: "SYS_CODE_001" },
      });
      if (!existingSysMenu) {
        const refSys = await db.menu.findFirst({
          where: { code: "PRG_SYS_001" },
        });
        const createdMenu = await db.menu.create({
          data: {
            code: "SYS_CODE_001",
            name: "시스템 정의 코드",
            type: refSys?.parentId || refSys?.processId ? "SIDE_SUB" : "PROGRAM",
            category: "system",
            parentId: refSys?.parentId || null,
            path: "/user-dashboard/system/system-codes",
            icon: "Settings",
            sortOrder: (refSys?.sortOrder ?? 1) + 1,
            functionId: refSys?.functionId || null,
            processId: refSys?.processId || null,
            programId: "PGM_SYS_CODE_001",
            isVisible: true,
          },
        });

        const adminGroups = await db.permissionGroup.findMany({
          where: { code: { in: ["GRP_SYSTEM", "GRP_ADMIN", "ADMIN"] } },
          select: { id: true },
        });
        for (const g of adminGroups) {
          await db.groupMenuPermission
            .upsert({
              where: { groupId_menuId: { groupId: g.id, menuId: createdMenu.id } },
              update: {},
              create: { groupId: g.id, menuId: createdMenu.id },
            })
            .catch(() => {});
        }
      }

      initializedDbs.add(cacheKey);
    } catch (err) {
      console.error("Failed to initialize system code infrastructure:", err);
    } finally {
      initializingMap.delete(cacheKey);
    }
  })();

  initializingMap.set(cacheKey, runPromise);
  await runPromise;
}

/**
 * 시스템 정의 코드 전체 조회 (대분류 + 소분류)
 */
export async function getSystemCodesData(): Promise<{
  majors: SysCodeMajorDTO[];
  minors: SysCodeMinorDTO[];
}> {
  const user =
    (await getCurrentUser("ADMIN")) ||
    (await getCurrentUser("USER")) ||
    (await getCurrentUser());
  if (!user) return { majors: [], minors: [] };

  const dbKey = user.database ?? "default";
  await ensureSystemCodeInfrastructure(dbKey);
  const db = getPrisma(dbKey);

  const [majors, minors] = await Promise.all([
    db.sysCodeMajor.findMany({
      orderBy: [{ sortOrder: "asc" }, { majorCode: "asc" }],
    }),
    db.sysCodeMinor.findMany({
      orderBy: [{ majorCode: "asc" }, { sortOrder: "asc" }, { minorCode: "asc" }],
    }),
  ]);

  const countByMajor = new Map<string, number>();
  for (const mn of minors) {
    countByMajor.set(mn.majorCode, (countByMajor.get(mn.majorCode) || 0) + 1);
  }

  return {
    majors: majors.map((m) => ({
      majorCode: m.majorCode,
      majorName: m.majorName,
      sortOrder: m.sortOrder,
      remark: m.remark,
      isActive: m.isActive,
      minorCount: countByMajor.get(m.majorCode) || 0,
    })),
    minors: minors.map((mn) => ({
      id: mn.id,
      majorCode: mn.majorCode,
      minorCode: mn.minorCode,
      minorName: mn.minorName,
      sortOrder: mn.sortOrder,
      remark: mn.remark,
      dictName: mn.dictName,
      isActive: mn.isActive,
    })),
  };
}

/**
 * [프로그램 등록 관리]의 '전체 업무 구분' 목록을 시스템 정의 코드(1001: 업무구분)에서 실시간 조회
 */
export async function getProgramModuleCategories(
  dbKeyOverride?: string
): Promise<DynamicModuleCategoryDTO[]> {
  const user =
    (await getCurrentUser("ADMIN")) ||
    (await getCurrentUser("USER")) ||
    (await getCurrentUser());
  const dbKey = dbKeyOverride || user?.database || "default";

  await ensureSystemCodeInfrastructure(dbKey);
  const db = getPrisma(dbKey);

  try {
    const minors = await db.sysCodeMinor.findMany({
      where: {
        majorCode: "1001",
        isActive: true,
      },
      orderBy: [{ sortOrder: "asc" }, { minorCode: "asc" }],
    });

    return minors.map((mn, idx) => {
      const dictTrimmed = (mn.dictName || "").trim();
      // 사전명(dictName)에 영문 모듈키(예: sale, finance, qc)가 있으면 우선 사용하고, 없으면 소분류코드 사용
      const moduleKey =
        dictTrimmed && /^[a-z0-9_-]+$/i.test(dictTrimmed)
          ? dictTrimmed.toLowerCase()
          : mn.minorCode.trim().toLowerCase();

      return {
        code: moduleKey,
        minorCode: mn.minorCode,
        name: mn.minorName,
        label: `${mn.minorName} (${moduleKey})`,
        badgeClass: resolveBadgeClass(moduleKey, idx),
        description: mn.remark || `${mn.minorName} 업무 모듈`,
        sortOrder: mn.sortOrder,
        isActive: mn.isActive,
      };
    });
  } catch (err) {
    console.error("Failed to load dynamic program module categories:", err);
    return [];
  }
}

/**
 * 시스템 정의 코드 시트 일괄 저장 (대분류 신규/수정 + 소분류 신규/수정)
 */
export async function saveSystemCodeSheetBatch(input: {
  upsertedMajors?: Array<{
    majorCode: string;
    majorName: string;
    sortOrder?: number;
    remark?: string | null;
    isActive?: boolean;
  }>;
  upsertedMinors?: Array<{
    id?: string;
    isNew?: boolean;
    majorCode: string;
    minorCode: string;
    minorName: string;
    sortOrder: number;
    remark?: string | null;
    dictName?: string | null;
    isActive: boolean;
  }>;
}) {
  const currentUser =
    (await getCurrentUser("ADMIN")) ||
    (await getCurrentUser("USER")) ||
    (await getCurrentUser());
  if (!currentUser) {
    return { success: false, error: "로그인이 필요합니다." };
  }

  const majors = input.upsertedMajors || [];
  const minors = input.upsertedMinors || [];

  for (const mj of majors) {
    if (!mj.majorCode.trim() || !mj.majorName.trim()) {
      return { success: false, error: "대분류코드와 대분류명을 모두 입력해주세요." };
    }
  }
  for (const mn of minors) {
    if (!mn.majorCode.trim() || !mn.minorCode.trim() || !mn.minorName.trim()) {
      return { success: false, error: "소분류코드와 소분류명을 모두 입력해주세요." };
    }
  }

  const dbKey = currentUser.database ?? "default";
  await ensureSystemCodeInfrastructure(dbKey);
  const db = getPrisma(dbKey);

  try {
    await db.$transaction(async (tx) => {
      for (const mj of majors) {
        const cleanMajor = mj.majorCode.trim();
        await tx.sysCodeMajor.upsert({
          where: { majorCode: cleanMajor },
          update: {
            majorName: mj.majorName.trim(),
            ...(mj.sortOrder !== undefined ? { sortOrder: mj.sortOrder } : {}),
            ...(mj.remark !== undefined ? { remark: mj.remark?.trim() || null } : {}),
            ...(mj.isActive !== undefined ? { isActive: mj.isActive } : {}),
          },
          create: {
            majorCode: cleanMajor,
            majorName: mj.majorName.trim(),
            sortOrder: mj.sortOrder ?? 0,
            remark: mj.remark?.trim() || null,
            isActive: mj.isActive ?? true,
          },
        });
      }

      for (const mn of minors) {
        const cleanMajor = mn.majorCode.trim();
        const cleanMinor = mn.minorCode.trim();

        if (mn.id && !mn.isNew) {
          await tx.sysCodeMinor.update({
            where: { id: mn.id },
            data: {
              minorCode: cleanMinor,
              minorName: mn.minorName.trim(),
              sortOrder: Number.isFinite(Number(mn.sortOrder))
                ? Number(mn.sortOrder)
                : 1,
              remark: mn.remark?.trim() || null,
              dictName: mn.dictName?.trim() || null,
              isActive: Boolean(mn.isActive),
            },
          });
        } else {
          await tx.sysCodeMinor.upsert({
            where: {
              majorCode_minorCode: {
                majorCode: cleanMajor,
                minorCode: cleanMinor,
              },
            },
            update: {
              minorName: mn.minorName.trim(),
              sortOrder: Number.isFinite(Number(mn.sortOrder))
                ? Number(mn.sortOrder)
                : 1,
              remark: mn.remark?.trim() || null,
              dictName: mn.dictName?.trim() || null,
              isActive: Boolean(mn.isActive),
            },
            create: {
              majorCode: cleanMajor,
              minorCode: cleanMinor,
              minorName: mn.minorName.trim(),
              sortOrder: Number.isFinite(Number(mn.sortOrder))
                ? Number(mn.sortOrder)
                : 1,
              remark: mn.remark?.trim() || null,
              dictName: mn.dictName?.trim() || null,
              isActive: Boolean(mn.isActive),
            },
          });
        }
      }

      await tx.auditEvent.create({
        data: {
          action: "시스템 정의 코드 저장",
          actorEmail: currentUser.email || currentUser.userId,
          target: `대분류 ${majors.length}건, 소분류 ${minors.length}건 저장`,
        },
      });
    });

    revalidatePath("/admin/system-codes");
    revalidatePath("/admin/programs");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err: any) {
    console.error("saveSystemCodeSheetBatch failed:", err);
    return {
      success: false,
      error: err?.message?.includes("Unique")
        ? "중복된 소분류코드가 존재합니다."
        : "시스템 정의 코드 저장 중 오류가 발생했습니다.",
    };
  }
}

/**
 * 시스템 정의 코드 행 삭제 (선택 소분류 또는 대분류 삭제)
 */
export async function deleteSystemCodeRows(input: {
  minorIds?: string[];
  majorCodeToDelete?: string;
}) {
  const currentUser =
    (await getCurrentUser("ADMIN")) ||
    (await getCurrentUser("USER")) ||
    (await getCurrentUser());
  if (!currentUser) {
    return { success: false, error: "로그인이 필요합니다." };
  }

  if (input.majorCodeToDelete === "1001") {
    return {
      success: false,
      error: "'1001 (업무구분)' 대분류는 시스템 핵심 코드이므로 대분류 자체는 삭제할 수 없습니다. 우측 소분류에서 사용여부를 조정하거나 항목을 관리해주세요.",
    };
  }

  const dbKey = currentUser.database ?? "default";
  const db = getPrisma(dbKey);

  try {
    await db.$transaction(async (tx) => {
      if (input.minorIds && input.minorIds.length > 0) {
        await tx.sysCodeMinor.deleteMany({
          where: { id: { in: input.minorIds } },
        });
      }

      if (input.majorCodeToDelete) {
        await tx.sysCodeMajor.delete({
          where: { majorCode: input.majorCodeToDelete },
        });
      }

      await tx.auditEvent.create({
        data: {
          action: "시스템 정의 코드 삭제",
          actorEmail: currentUser.email || currentUser.userId,
          target: input.majorCodeToDelete
            ? `대분류 삭제: ${input.majorCodeToDelete}`
            : `소분류 ${input.minorIds?.length || 0}건 삭제`,
        },
      });
    });

    revalidatePath("/admin/system-codes");
    revalidatePath("/admin/programs");
    revalidatePath("/user-dashboard");
    return { success: true };
  } catch (err) {
    console.error("deleteSystemCodeRows failed:", err);
    return { success: false, error: "삭제 처리 중 오류가 발생했습니다." };
  }
}

