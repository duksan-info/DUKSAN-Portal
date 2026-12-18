import { getPrisma } from "@/lib/db";
import { normalizeDatabaseKey } from "@/lib/db-config";
import {
  formatLlmApiError,
  sanitizeModelName,
  validateApiBaseUrl,
  type AiProviderType,
} from "@/lib/ai-chatbot-utils";
import type { MailRagContextBundle } from "@/lib/mail-triage-rag";

export type MailDraftTone = "polite" | "concise" | "reviewing" | "english";

export const MAIL_DRAFT_TONE_LABELS: Record<
  MailDraftTone,
  { label: string; guide: string }
> = {
  polite: {
    label: "정중·표준",
    guide: "정중하고 신뢰감 있는 표준 한국어 비즈니스 서신 문체로 작성하세요.",
  },
  concise: {
    label: "간결·실무",
    guide: "사내 실무 협업에 적합하도록 핵심 결론과 확인 항목 위주로 간결하고 명확하게 작성하세요.",
  },
  reviewing: {
    label: "검토 후 회신",
    guide: "메일 수신 사실을 정중히 알리고, 유관 부서·데이터 확인 후 구체적인 일정 내에 회신하겠다는 중간 안내 초안으로 작성하세요.",
  },
  english: {
    label: "영문 비즈니스",
    guide: "글로벌 거래처/파트너 응대에 적합한 정중하고 자연스러운 비즈니스 영문(English) 이메일로 작성하세요.",
  },
};

export type AiMailAnalysisOutput = {
  category: "NEEDS_REPLY" | "URGENT_INQUIRY" | "FYI_CC";
  priority: "HIGH" | "NORMAL" | "LOW";
  summary: string;
  draftBody: string;
  providerUsed: string;
  usedFallback: boolean;
};

type EffectiveLlmConfig = {
  provider: AiProviderType;
  modelName: string;
  apiBaseUrl: string;
  apiKey: string;
  isEnabled: boolean;
};

async function loadPortalAiConfigForMail(dbKey: string): Promise<EffectiveLlmConfig> {
  const db = getPrisma(normalizeDatabaseKey(dbKey));
  try {
    const rows = await db.$queryRaw<
      Array<{
        provider: string;
        modelName: string;
        apiBaseUrl: string | null;
        apiKey: string | null;
        isEnabled: boolean | number;
      }>
    >`
      IF OBJECT_ID(N'dbo.DuksanPortal_AiConfig', N'U') IS NOT NULL
        SELECT TOP 1 [provider], [modelName], [apiBaseUrl], [apiKey], [isEnabled]
        FROM dbo.DuksanPortal_AiConfig
        WHERE [configId] = N'DEFAULT'
      ELSE
        SELECT TOP 0 N'' AS [provider], N'' AS [modelName], N'' AS [apiBaseUrl], N'' AS [apiKey], CAST(0 AS BIT) AS [isEnabled]
    `;

    if (rows.length > 0) {
      const r = rows[0];
      const p = (["portal_assistant", "gemini", "openai", "anthropic"].includes(r.provider)
        ? r.provider
        : "portal_assistant") as AiProviderType;
      const envKey =
        p === "gemini"
          ? process.env.GEMINI_API_KEY || ""
          : p === "openai"
          ? process.env.OPENAI_API_KEY || ""
          : p === "anthropic"
          ? process.env.ANTHROPIC_API_KEY || ""
          : "";
      const urlCheck = validateApiBaseUrl((r.apiBaseUrl || "").trim());
      return {
        provider: p,
        modelName: sanitizeModelName(p, (r.modelName || "").trim()),
        apiBaseUrl: urlCheck.valid ? urlCheck.normalized : "",
        apiKey: (r.apiKey || "").trim() || envKey,
        isEnabled: Boolean(r.isEnabled),
      };
    }
  } catch {}

  if (process.env.GEMINI_API_KEY) {
    return {
      provider: "gemini",
      modelName: "gemini-3.5-flash-lite",
      apiBaseUrl: "",
      apiKey: process.env.GEMINI_API_KEY,
      isEnabled: true,
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      provider: "openai",
      modelName: process.env.OPENAI_MODEL || "gpt-4o-mini",
      apiBaseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
      apiKey: process.env.OPENAI_API_KEY,
      isEnabled: true,
    };
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return {
      provider: "anthropic",
      modelName: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514",
      apiBaseUrl: "",
      apiKey: process.env.ANTHROPIC_API_KEY,
      isEnabled: true,
    };
  }

  return {
    provider: "portal_assistant",
    modelName: "duksan-mail-smart-composer-v1",
    apiBaseUrl: "",
    apiKey: "",
    isEnabled: true,
  };
}

async function invokeRawLlm(
  cfg: EffectiveLlmConfig,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const temperature = 0.35;

  if (cfg.provider === "gemini") {
    const encodedKey = encodeURIComponent(cfg.apiKey);
    const requestBody = JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: { temperature, maxOutputTokens: 4096 },
    });

    const failoverModels = Array.from(
      new Set([
        cfg.modelName,
        "gemini-3-flash-preview",
        "gemini-3.1-flash-lite",
        "gemini-3.5-flash-lite",
        "gemini-flash-lite-latest",
      ])
    );

    let lastStatus = 500;
    let lastErr = "";
    for (let i = 0; i < failoverModels.length; i++) {
      const m = encodeURIComponent(failoverModels[i]);
      if (i > 0) await new Promise((r) => setTimeout(r, 300));

      const url = cfg.apiBaseUrl
        ? `${cfg.apiBaseUrl.replace(/\/+$/, "")}/models/${m}:generateContent`
        : `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "x-goog-api-key": cfg.apiKey,
      };

      const res = await fetch(url, {
        method: "POST",
        headers,
        body: requestBody,
        signal: AbortSignal.timeout(35000),
      });

      if (res.ok) {
        const json = (await res.json()) as any;
        const parts: any[] = json?.candidates?.[0]?.content?.parts || [];
        const visible = parts.filter((p: any) => !p?.thought);
        const text = (visible.length > 0 ? visible : parts)
          .map((p: any) => p?.text || "")
          .join("")
          .trim();
        if (text) return text;
      } else {
        lastStatus = res.status;
        lastErr = await res.text().catch(() => "");
        if (![429, 502, 503, 504].includes(res.status)) break;
      }
    }
    throw new Error(formatLlmApiError("gemini", lastStatus, lastErr, cfg.modelName));
  }

  if (cfg.provider === "openai") {
    const base = (cfg.apiBaseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: cfg.modelName,
        temperature,
        max_tokens: 3000,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(35000),
    });
    if (!res.ok) {
      const err = await res.text().catch(() => "");
      throw new Error(formatLlmApiError("openai", res.status, err, cfg.modelName));
    }
    const json = (await res.json()) as any;
    return String(json?.choices?.[0]?.message?.content || "").trim();
  }

  if (cfg.provider === "anthropic") {
    const base = (cfg.apiBaseUrl || "https://api.anthropic.com/v1").replace(/\/+$/, "");
    const res = await fetch(`${base}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": cfg.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: cfg.modelName,
        max_tokens: 3000,
        temperature,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
      signal: AbortSignal.timeout(35000),
    });
    if (!res.ok) {
      const err = await res.text().catch(() => "");
      throw new Error(formatLlmApiError("anthropic", res.status, err, cfg.modelName));
    }
    const json = (await res.json()) as any;
    return (json?.content || [])
      .map((c: any) => (c?.type === "text" ? c.text : ""))
      .join("")
      .trim();
  }

  throw new Error("외부 LLM 미설정");
}

function buildSmartFallbackAnalysis(params: {
  fromName: string;
  fromAddress: string;
  subject: string;
  bodyText: string;
  recipientRole: "DIRECT_TO" | "CC_ONLY" | "GROUP_OR_BCC";
  rag: MailRagContextBundle;
  tone: MailDraftTone;
  senderDisplayName: string;
  customInstruction?: string;
}): AiMailAnalysisOutput {
  const cleanBody = (params.bodyText || "").trim();
  const firstLines = cleanBody
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 4 && !l.startsWith(">") && !l.startsWith("-----"))
    .slice(0, 3);

  const isUrgent = /(긴급|시급|오늘\s*중|금일|즉시|납기\s*지연|urgent|asap)/i.test(
    `${params.subject}\n${cleanBody.slice(0, 600)}`
  );

  const category: AiMailAnalysisOutput["category"] =
    params.recipientRole === "CC_ONLY" && !/(의견|검토|확인\s*부탁|회신)/i.test(cleanBody.slice(0, 500))
      ? "FYI_CC"
      : isUrgent
      ? "URGENT_INQUIRY"
      : "NEEDS_REPLY";

  const priority: AiMailAnalysisOutput["priority"] = isUrgent
    ? "HIGH"
    : category === "FYI_CC"
    ? "LOW"
    : "NORMAL";

  const summaryBullets = [
    `• 발신/주제: ${params.fromName || params.fromAddress}님의 '${params.subject}' 관련 메일입니다.`,
    firstLines.length > 0
      ? `• 핵심 내용: ${firstLines.join(" / ").slice(0, 220)}`
      : "• 핵심 내용: 본문 상세 확인 및 회신 검토가 필요합니다.",
    params.rag.faqs.length > 0 || params.rag.erpProducts.length > 0
      ? `• 연결된 사내 지식(RAG): FAQ ${params.rag.faqs.length}건, ERP 품목 카탈로그 ${params.rag.erpProducts.length}건 매칭됨`
      : "• 처리 권고: 수신/참조 구분 및 요청 항목 확인 후 초안을 검토하여 발송하세요.",
  ].join("\n");

  const recipientLabel = params.fromName || params.fromAddress.split("@")[0];
  const faqSnippet =
    params.rag.faqs.length > 0
      ? `\n\n${params.rag.faqs
          .map((f) => `[${f.title} 기준 안내]\n${f.answerGuide}`)
          .join("\n\n")}`
      : "";

  const productSnippet =
    params.rag.erpProducts.length > 0
      ? `\n\n[관련 제품·규격 확인 내역]\n${params.rag.erpProducts
          .map(
            (p) =>
              `- 품명: ${p.itemName} (품번: ${p.itemNo}${p.spec ? `, 규격: ${p.spec}` : ""}${
                p.maker ? `, 브랜드: ${p.maker}` : ""
              }${p.casNo ? `, CAS: ${p.casNo}` : ""})`
          )
          .join("\n")}`
      : "";

  let draftBody = "";
  if (params.tone === "english") {
    draftBody = [
      `Dear ${recipientLabel},`,
      "",
      `Thank you for reaching out regarding "${params.subject}".`,
      "We have reviewed your inquiry and checked our internal specifications.",
      productSnippet
        ? `Matched catalog reference:${productSnippet}`
        : "Please review our confirmation below: [확인 필요: 세부 답변 및 일정 입력]",
      "",
      "If you need any additional documents (such as COA or quotation details), please let us know.",
      "",
      "Best regards,",
      params.senderDisplayName || "DUKSAN Pharmaceutical",
    ].join("\n");
  } else if (params.tone === "reviewing") {
    draftBody = [
      `안녕하세요, ${recipientLabel}님.`,
      `덕산약품 ${params.senderDisplayName}입니다.`,
      "",
      `'${params.subject}' 건으로 보내주신 메일 잘 수신하였습니다.`,
      "문의하신 사항은 현재 유관 부서 및 기준 데이터를 확인 중에 있으며, [확인 필요: 회신 예정 일시, 예: 금일 오후 / 명일 오전]까지 검토 결과를 정리하여 다시 회신드리겠습니다.",
      "",
      "감사합니다.",
      `${params.senderDisplayName} 드림`,
    ].join("\n");
  } else if (params.tone === "concise") {
    draftBody = [
      `${recipientLabel}님, 안녕하세요. ${params.senderDisplayName}입니다.`,
      "",
      `보내주신 '${params.subject}' 관련 확인 사항 회신드립니다.${faqSnippet}${productSnippet}`,
      "",
      "• 검토 의견: [확인 필요: 확정 수치/일정 또는 승인 여부 입력]",
      params.customInstruction ? `• 반영 메모: ${params.customInstruction}` : "",
      "",
      "확인 부탁드립니다. 감사합니다.",
    ]
      .filter((line) => line !== "")
      .join("\n");
  } else {
    draftBody = [
      `안녕하세요, ${recipientLabel}님.`,
      `덕산약품 ${params.senderDisplayName}입니다.`,
      "",
      `보내주신 '${params.subject}' 관련 메일 잘 확인하였습니다.${faqSnippet}${productSnippet}`,
      "",
      "요청하신 사항에 대하여 아래와 같이 회신드립니다.",
      "- 검토 결과: [확인 필요: 세부 답변 내용 또는 확정 일정을 입력해 주세요]",
      params.customInstruction ? `- 추가 안내: ${params.customInstruction}` : "",
      "",
      "추가로 궁금하신 점이나 필요한 자료가 있으시면 언제든 말씀 부탁드립니다.",
      "감사합니다.",
      "",
      `${params.senderDisplayName} 드림`,
    ]
      .filter((line) => line !== "")
      .join("\n");
  }

  return {
    category,
    priority,
    summary: summaryBullets,
    draftBody,
    providerUsed: "내장 RAG 템플릿 엔진 (AI API 키 설정 시 LLM 자동 전환)",
    usedFallback: true,
  };
}

function parseJsonBlockFromLlm(rawText: string): Partial<AiMailAnalysisOutput> | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace <= firstBrace) return null;

  try {
    const obj = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    return {
      category: ["NEEDS_REPLY", "URGENT_INQUIRY", "FYI_CC"].includes(obj.category)
        ? obj.category
        : undefined,
      priority: ["HIGH", "NORMAL", "LOW"].includes(obj.priority)
        ? obj.priority
        : undefined,
      summary: typeof obj.summary === "string" ? obj.summary.trim() : undefined,
      draftBody: typeof obj.draftBody === "string" ? obj.draftBody.trim() : undefined,
    };
  } catch {
    return null;
  }
}

export async function analyzeAndDraftMailWithAi(params: {
  dbKey: string;
  fromName: string;
  fromAddress: string;
  toAddresses: string;
  ccAddresses: string;
  subject: string;
  bodyText: string;
  attachmentSummary?: string | null;
  recipientRole: "DIRECT_TO" | "CC_ONLY" | "GROUP_OR_BCC";
  rag: MailRagContextBundle;
  tone?: MailDraftTone;
  customInstruction?: string;
  senderDisplayName: string;
  accountLabel: string;
}): Promise<AiMailAnalysisOutput> {
  const tone: MailDraftTone = params.tone || "polite";
  const cfg = await loadPortalAiConfigForMail(params.dbKey);

  const canCallExternal =
    cfg.isEnabled &&
    cfg.provider !== "portal_assistant" &&
    (Boolean(cfg.apiKey) ||
      (cfg.provider === "openai" &&
        (cfg.apiBaseUrl.includes("localhost") ||
          cfg.apiBaseUrl.includes("127.0.0.1") ||
          cfg.apiBaseUrl.includes("192.168."))));

  if (!canCallExternal) {
    return buildSmartFallbackAnalysis({
      fromName: params.fromName,
      fromAddress: params.fromAddress,
      subject: params.subject,
      bodyText: params.bodyText,
      recipientRole: params.recipientRole,
      rag: params.rag,
      tone,
      senderDisplayName: params.senderDisplayName,
      customInstruction: params.customInstruction,
    });
  }

  const faqContextText =
    params.rag.faqs.length > 0
      ? params.rag.faqs
          .map(
            (f, i) =>
              `[FAQ #${i + 1}] 분류: ${f.category} | 제목: ${f.title}\n표준 답변 가이드: ${f.answerGuide}`
          )
          .join("\n\n")
      : "(매칭된 사내 FAQ 없음)";

  const erpCatalogText =
    params.rag.erpProducts.length > 0
      ? params.rag.erpProducts
          .map(
            (p) =>
              `- 품번: ${p.itemNo} | 품명: ${p.itemName} | 규격: ${p.spec || "-"} | 단위: ${
                p.unit || "-"
              } | 제조사/브랜드: ${p.maker || "-"} | CAS No: ${p.casNo || "-"}`
          )
          .join("\n")
      : "(매칭된 ERP 품목 카탈로그 없음)";

  const systemPrompt = [
    "당신은 덕산약품(DUKSAN) 통합 업무 포털의 'AI 메일 분석 및 답장 초안 작성 전문 비서'입니다.",
    "사용자가 눈으로 검토·수정한 뒤 발송할 수 있도록 정확하고 실무적인 요약과 답장 초안을 작성합니다.",
    "",
    "[핵심 작성 원칙]",
    "1. 제공된 [사내 FAQ 표준 답변 가이드]와 [ERP 품목 카탈로그(RAG)] 정보를 최우선 근거로 반영하세요.",
    "2. 확정되지 않은 납기일, 단가, 회계 수치, 내부 승인 여부는 절대 임의로 지어내지 말고 '[확인 필요: 구체적 항목]' 형태로 표시하여 발송 전 담당자가 수정할 수 있게 하세요.",
    `3. 답장 문체 지침: ${MAIL_DRAFT_TONE_LABELS[tone].guide}`,
    `4. 작성자(발신 측): 덕산약품 ${params.senderDisplayName} (메일함: ${params.accountLabel})`,
    "5. 반드시 아래 JSON 스키마 하나만 출력하세요 (코드블록 외 부연 설명 금지):",
    '{',
    '  "category": "NEEDS_REPLY" | "URGENT_INQUIRY" | "FYI_CC",',
    '  "priority": "HIGH" | "NORMAL" | "LOW",',
    '  "summary": "• 핵심 요지: ...\\n• 요청/확인 사항: ...\\n• 참고 사항: ...",',
    '  "draftBody": "인사말부터 맺음말까지 완성된 답장 본문 텍스트 (서명 블록 제외)"',
    '}',
  ].join("\n");

  const userPrompt = [
    `[수신 메일 메타데이터]`,
    `- 발신자: ${params.fromName} <${params.fromAddress}>`,
    `- 받는사람(To): ${params.toAddresses || "-"}`,
    `- 참조(CC): ${params.ccAddresses || "-"}`,
    `- 내 수신 위치: ${
      params.recipientRole === "DIRECT_TO"
        ? "주 수신자(To)"
        : params.recipientRole === "CC_ONLY"
        ? "참조(CC)"
        : "공용/그룹 수신"
    }`,
    `- 제목: ${params.subject}`,
    `- 첨부파일: ${params.attachmentSummary || "없음"}`,
    "",
    `[수신 메일 본문]`,
    (params.bodyText || "(본문 없음)").slice(0, 5500),
    "",
    `[사내 FAQ 표준 답변 가이드 (RAG)]`,
    faqContextText,
    "",
    `[영림원 ERP 품목 카탈로그 조회 결과 (RAG)]`,
    erpCatalogText,
    params.customInstruction
      ? `\n[담당자 추가 작성 지시사항]\n${params.customInstruction}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const rawReply = await invokeRawLlm(cfg, systemPrompt, userPrompt);
    const parsed = parseJsonBlockFromLlm(rawReply);
    if (parsed && parsed.draftBody) {
      return {
        category: parsed.category || (params.recipientRole === "CC_ONLY" ? "FYI_CC" : "NEEDS_REPLY"),
        priority: parsed.priority || "NORMAL",
        summary:
          parsed.summary ||
          `• ${params.fromName || params.fromAddress}님의 '${params.subject}' 관련 메일입니다.`,
        draftBody: parsed.draftBody,
        providerUsed: `${cfg.provider.toUpperCase()} (${cfg.modelName})`,
        usedFallback: false,
      };
    }
  } catch (err) {
    console.warn("[AiMailLlm] External LLM failed, using smart RAG fallback:", err);
  }

  return buildSmartFallbackAnalysis({
    fromName: params.fromName,
    fromAddress: params.fromAddress,
    subject: params.subject,
    bodyText: params.bodyText,
    recipientRole: params.recipientRole,
    rag: params.rag,
    tone,
    senderDisplayName: params.senderDisplayName,
    customInstruction: params.customInstruction,
  });
}

