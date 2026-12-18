import { NextResponse, type NextRequest } from "next/server";
import {
  getAiMailWorkspaceData,
  syncMailAccountsNow,
  seedRealisticDemoMails,
  regenerateMailDraftAction,
  saveMailDraftEditsAction,
  approveAndSendMailAction,
  saveDraftToDaouOfficeAction,
  updateMailStatusAction,
  assignMailOwnerAction,
  getMailActionLogsAction,
  testDaouMailConnection,
  saveMailAccountConfig,
  deleteMailAccountConfig,
  saveMailKnowledgeAction,
  deleteMailKnowledgeAction,
  previewErpCatalogSearchAction,
} from "@/app/actions/common/ai-mail";

export const dynamic = "force-dynamic";

/**
 * POST /api/mail/actions
 * Next.js RSC Server Action(Next-Action 해시 / middleware-build-manifest 경합) 대신
 * 표준 JSON API로 모든 메일 승인·보류·답장불필요·발송·동기화 요청을 안정적으로 처리합니다.
 * (개발 환경 HMR 재컴파일 및 운영 Blue-Green 무중단 슬롯 전환 시에도 Stale 액션 오류가 발생하지 않음)
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const action = String(body?.action || "").trim();
    const payload = body?.payload ?? {};

    switch (action) {
      case "getWorkspace":
        return NextResponse.json(await getAiMailWorkspaceData());

      case "syncNow":
        return NextResponse.json(
          await syncMailAccountsNow(payload?.targetAccountId || undefined)
        );

      case "seedDemo":
        return NextResponse.json(await seedRealisticDemoMails());

      case "regenerateDraft":
        return NextResponse.json(await regenerateMailDraftAction(payload));

      case "saveEdits":
        return NextResponse.json(await saveMailDraftEditsAction(payload));

      case "approveAndSend":
        return NextResponse.json(await approveAndSendMailAction(payload));

      case "saveDaouDraft":
        return NextResponse.json(await saveDraftToDaouOfficeAction(payload));

      case "updateStatus":
        return NextResponse.json(await updateMailStatusAction(payload));

      case "assignOwner":
        return NextResponse.json(await assignMailOwnerAction(payload));

      case "getLogs":
        return NextResponse.json(
          await getMailActionLogsAction(String(payload?.mailId || ""))
        );

      case "testConnection":
        return NextResponse.json(await testDaouMailConnection(payload));

      case "saveAccount":
        return NextResponse.json(await saveMailAccountConfig(payload));

      case "deleteAccount":
        return NextResponse.json(
          await deleteMailAccountConfig(String(payload?.accountId || ""))
        );

      case "saveKnowledge":
        return NextResponse.json(await saveMailKnowledgeAction(payload));

      case "deleteKnowledge":
        return NextResponse.json(
          await deleteMailKnowledgeAction(String(payload?.kbId || ""))
        );

      case "previewErp":
        return NextResponse.json(
          await previewErpCatalogSearchAction(String(payload?.keyword || ""))
        );

      default:
        return NextResponse.json(
          { success: false, error: `알 수 없는 요청 액션입니다: ${action}` },
          { status: 400 }
        );
    }
  } catch (err: any) {
    console.error("[/api/mail/actions] Unhandled error:", err);
    return NextResponse.json(
      {
        success: false,
        error: err?.message || "서버 요청 처리 중 일시적인 오류가 발생했습니다.",
        message: err?.message || "서버 요청 처리 중 일시적인 오류가 발생했습니다.",
      },
      { status: 500 }
    );
  }
}

