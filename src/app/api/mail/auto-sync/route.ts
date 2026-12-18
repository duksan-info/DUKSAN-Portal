import { NextResponse, type NextRequest } from "next/server";
import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { normalizeDatabaseKey } from "@/lib/db-config";
import {
  ensureAiMailInfrastructure,
  executeAccountMailSyncInternal,
} from "@/app/actions/common/ai-mail";

/**
 * POST /api/mail/auto-sync
 * - 포털 화면 내 주기적 자동 동기화(폴링) 또는
 * - Windows 작업 스케줄러 / 사내 Cron의 백그라운드 무인 수집 호출 지원
 *   (헤더: Authorization: Bearer <AUTH_SECRET>)
 */
export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const expectedSecret = process.env.AUTH_SECRET || "";
    const isCronAuthorized =
      Boolean(expectedSecret) &&
      expectedSecret.length >= 12 &&
      authHeader === `Bearer ${expectedSecret}`;

    let dbKey = "default";
    let actorId = "SYSTEM_SCHEDULER";
    let actorName = "자동 스케줄러";
    let ownerFilterUserId: string | null = null;

    if (!isCronAuthorized) {
      const user = (await getCurrentUser().catch(() => null)) ||
        (await getCurrentUser("USER").catch(() => null)) ||
        (await getCurrentUser("ADMIN").catch(() => null));
      if (!user) {
        return NextResponse.json(
          { success: false, error: "인증되지 않은 요청입니다." },
          { status: 401 }
        );
      }
      dbKey = normalizeDatabaseKey(user.database ?? "default");
      actorId = String(user.userId || user.id || "USER").trim();
      actorName = String(user.name || actorId);
      ownerFilterUserId = actorId;
    }

    await ensureAiMailInfrastructure(dbKey);
    const db = getPrisma(dbKey);

    const activeAccounts = await db.$queryRaw<any[]>`
      SELECT * FROM dbo.DuksanPortal_MailAccount WHERE [isActive] = 1
    `;

    const targets = ownerFilterUserId
      ? activeAccounts.filter(
          (a) =>
            String(a.ownerUserId || "").toLowerCase() ===
              ownerFilterUserId!.toLowerCase() ||
            String(a.accountType || "").toUpperCase() === "SHARED"
        )
      : activeAccounts;

    const results = [];
    for (const acc of targets) {
      try {
        const syncRes = await executeAccountMailSyncInternal({
          dbKey,
          accountRow: acc,
          actorId,
          actorName,
        });
        results.push({
          accountId: acc.accountId,
          accountName: acc.accountName,
          ok: true,
          ...syncRes,
        });
      } catch (err: any) {
        results.push({
          accountId: acc.accountId,
          accountName: acc.accountName,
          ok: false,
          error: err?.message || "동기화 오류",
        });
      }
    }

    return NextResponse.json({
      success: true,
      syncedAccounts: results.length,
      results,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "백그라운드 동기화 실패" },
      { status: 500 }
    );
  }
}

