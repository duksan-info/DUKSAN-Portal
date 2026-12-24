import type { getPrisma } from "@/lib/db";

type Db = ReturnType<typeof getPrisma>;

/**
 * '글로벌 포털 접근 권한 관리' 화면의 '덕산 포탈' 허용 여부를 확인합니다.
 * - 직접 로그인과 글로벌 포털 자동 로그인(SSO)이 같은 기준을 사용합니다.
 * - 등록되지 않은 계정은 기본 허용입니다 (글로벌 포털과 같은 기본 정책).
 * - admin 은 실수로 꺼도 잠기지 않도록 항상 허용합니다.
 */
export async function isPortalAccessAllowed(db: Db, userId: string): Promise<boolean> {
  const uid = userId.trim();
  if (!uid) return false;
  if (uid.toLowerCase() === "admin") return true;

  // 권한 테이블이 아직 없는 DB에서는 기본 정책을 따릅니다.
  const table = await db.$queryRaw<Array<{ tableId: number | null }>>`
    SELECT OBJECT_ID(N'dbo.DuksanPortal_GlobalServiceAccess', N'U') AS tableId
  `;
  if (!table[0]?.tableId) return true;

  const rows = await db.$queryRaw<Array<{ canAccessPortal: boolean | number }>>`
    SELECT TOP 1 [canAccessPortal]
    FROM dbo.DuksanPortal_GlobalServiceAccess
    WHERE LOWER([userId]) = LOWER(${uid})
  `;
  return rows.length === 0 || Boolean(rows[0].canAccessPortal);
}
