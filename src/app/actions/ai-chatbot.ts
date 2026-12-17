"use server";

import { getPrisma } from "@/lib/db";
import { getCurrentUser, type AuthUser } from "@/lib/auth";
import { normalizeDatabaseKey } from "@/lib/db-config";
import {
  checkUserCanAccessAi,
  ensureGlobalAccessInfrastructure,
} from "@/app/actions/global-access";
import {
  AI_CREATIVITY_INFO,
  AI_PROVIDER_LABELS,
  buildDynamicSystemPrompt,
  buildLocalPortalAssistantReply,
  DEFAULT_OPEN_SYSTEM_PROMPT,
  formatLlmApiError,
  LEGACY_RESTRICTIVE_SYSTEM_PROMPT,
  maskApiKey,
  normalizeChatHistory,
  parseAiResponseActions,
  sanitizeModelName,
  upgradeLegacySystemPrompt,
  validateApiBaseUrl,
  type AiChatMessageDto,
  type AiChatMode,
  type AiCreativityLevel,
  type AiProviderType,
  type PermittedScreenSummary,
} from "@/lib/ai-chatbot-utils";

export type AiEngineAdminConfigDto = {
  provider: AiProviderType;
  modelName: string;
  apiBaseUrl: string;
  hasApiKey: boolean;
  maskedApiKey: string;
  systemPrompt: string;
  dailyLimitPerUser: number;
  isEnabled: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
};

const initializedAiDbs = new Set<string>();
const AI_SETUP_VERSION = "v20261217_ai_chatbot_v1";

async function resolveSessionUser(): Promise<AuthUser | null> {
  try {
    const u = await getCurrentUser();
    if (u) return u;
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

async function isAiManagerUser(user: AuthUser): Promise<boolean> {
  const uid = String(user.userId || user.id || "").trim();
  if (
    user.role === "ADMIN" ||
    user.role === "OPERATOR" ||
    uid.toLowerCase() === "admin"
  ) {
    return true;
  }
  const dbKey = normalizeDatabaseKey(user.database ?? "default");
  const db = getPrisma(dbKey);
  const grp = await db.userGroupAssignment.findFirst({
    where: {
      userId: uid,
      group: {
        OR: [
          { code: "GRP_SYSTEM" },
          { code: "GRP_ADMIN" },
          { code: "ADMIN" },
          { code: "GRP_IT" },
          { code: { startsWith: "GRP_ADMIN_" } },
        ],
      },
    },
    select: { id: true },
  });
  return Boolean(grp);
}

export async function ensureAiChatbotInfrastructure(dbKey: string = "default") {
  const normDb = normalizeDatabaseKey(dbKey);
  const cacheKey = `${normDb}:${AI_SETUP_VERSION}`;
  if (initializedAiDbs.has(cacheKey)) return;

  await ensureGlobalAccessInfrastructure(normDb);
  const db = getPrisma(normDb);

  await db.$executeRawUnsafe(`
    IF OBJECT_ID(N'dbo.DuksanPortal_AiConfig', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.DuksanPortal_AiConfig (
        [configId]          NVARCHAR(40)   NOT NULL,
        [provider]          NVARCHAR(40)   NOT NULL CONSTRAINT DF_DuksanPortal_AiConfig_Provider DEFAULT (N'portal_assistant'),
        [modelName]         NVARCHAR(120)  NOT NULL CONSTRAINT DF_DuksanPortal_AiConfig_Model    DEFAULT (N'gemini-2.5-flash'),
        [apiBaseUrl]        NVARCHAR(300)  NULL,
        [apiKey]            NVARCHAR(500)  NULL,
        [systemPrompt]      NVARCHAR(2000) NULL,
        [dailyLimitPerUser] INT            NOT NULL CONSTRAINT DF_DuksanPortal_AiConfig_Limit    DEFAULT (100),
        [isEnabled]         BIT            NOT NULL CONSTRAINT DF_DuksanPortal_AiConfig_Enabled  DEFAULT (1),
        [updatedBy]         NVARCHAR(100)  NULL,
        [updatedAt]         DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_AiConfig_Updated  DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_AiConfig PRIMARY KEY CLUSTERED ([configId] ASC)
      );
    END

    IF OBJECT_ID(N'dbo.DuksanPortal_AiChatLog', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.DuksanPortal_AiChatLog (
        [id]         BIGINT IDENTITY(1,1) NOT NULL,
        [userId]     NVARCHAR(100)        NOT NULL,
        [userName]   NVARCHAR(100)        NULL,
        [role]       NVARCHAR(20)         NOT NULL,
        [message]    NVARCHAR(MAX)        NOT NULL,
        [screenCode] NVARCHAR(80)         NULL,
        [provider]   NVARCHAR(40)         NULL,
        [createdAt]  DATETIME2(7)         NOT NULL CONSTRAINT DF_DuksanPortal_AiChatLog_Created DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_AiChatLog PRIMARY KEY CLUSTERED ([id] ASC)
      );
      CREATE NONCLUSTERED INDEX IX_DuksanPortal_AiChatLog_UserDate
        ON dbo.DuksanPortal_AiChatLog ([userId] ASC, [createdAt] DESC);
    END
  `);

  initializedAiDbs.add(cacheKey);
}

type RawAiConfig = {
  provider: AiProviderType;
  modelName: string;
  apiBaseUrl: string;
  apiKey: string;
  systemPrompt: string;
  dailyLimitPerUser: number;
  isEnabled: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
};

async function loadEffectiveAiConfig(dbKey: string): Promise<RawAiConfig> {
  await ensureAiChatbotInfrastructure(dbKey);
  const db = getPrisma(normalizeDatabaseKey(dbKey));
  const rows = await db.$queryRaw<
    Array<{
      provider: string;
      modelName: string;
      apiBaseUrl: string | null;
      apiKey: string | null;
      systemPrompt: string | null;
      dailyLimitPerUser: number;
      isEnabled: boolean | number;
      updatedBy: string | null;
      updatedAt: Date | null;
    }>
  >`SELECT TOP 1 [provider], [modelName], [apiBaseUrl], [apiKey], [systemPrompt], [dailyLimitPerUser], [isEnabled], [updatedBy], [updatedAt] FROM dbo.DuksanPortal_AiConfig WHERE [configId] = N'DEFAULT'`;

  if (rows.length > 0) {
    const r = rows[0];
    const p = (["portal_assistant", "gemini", "openai", "anthropic"].includes(r.provider)
      ? r.provider
      : "portal_assistant") as AiProviderType;
    const envFallbackKey =
      p === "gemini"
        ? process.env.GEMINI_API_KEY || ""
        : p === "openai"
        ? process.env.OPENAI_API_KEY || ""
        : p === "anthropic"
        ? process.env.ANTHROPIC_API_KEY || ""
        : "";
    const rawBaseUrl = (r.apiBaseUrl || "").trim();
    const urlCheck = validateApiBaseUrl(rawBaseUrl);
    const rawModel = (r.modelName || "").trim();
    const cleanModel = sanitizeModelName(p, rawModel);
    const rawPrompt = (r.systemPrompt || "").trim();
    const cleanPrompt = upgradeLegacySystemPrompt(rawPrompt);
    const hadLegacyPrompt = rawPrompt === LEGACY_RESTRICTIVE_SYSTEM_PROMPT;
    if ((!urlCheck.valid && rawBaseUrl) || (rawModel && cleanModel !== rawModel) || hadLegacyPrompt) {
      const nextUrl = urlCheck.valid ? urlCheck.normalized || null : null;
      await db.$executeRaw`
        UPDATE dbo.DuksanPortal_AiConfig
        SET [apiBaseUrl]   = ${nextUrl},
            [modelName]    = ${cleanModel},
            [systemPrompt] = ${cleanPrompt}
        WHERE [configId] = N'DEFAULT'
      `.catch(() => {});
    }
    return {
      provider: p,
      modelName: cleanModel,
      apiBaseUrl: urlCheck.valid ? urlCheck.normalized : "",
      apiKey: (r.apiKey || "").trim() || envFallbackKey,
      systemPrompt: cleanPrompt,
      dailyLimitPerUser: Math.max(1, Number(r.dailyLimitPerUser || 100)),
      isEnabled: Boolean(r.isEnabled),
      updatedBy: r.updatedBy || null,
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : null,
    };
  }

  // DB 설정이 아직 없을 때 환경변수 키가 있으면 자동 감지, 없으면 내장 포털 어시스턴트
  if (process.env.GEMINI_API_KEY) {
    return {
      provider: "gemini",
      modelName: "gemini-3.5-flash-lite",
      apiBaseUrl: "",
      apiKey: process.env.GEMINI_API_KEY,
      systemPrompt: DEFAULT_OPEN_SYSTEM_PROMPT,
      dailyLimitPerUser: 100,
      isEnabled: true,
      updatedBy: null,
      updatedAt: null,
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      provider: "openai",
      modelName: process.env.OPENAI_MODEL || "gpt-4o-mini",
      apiBaseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
      apiKey: process.env.OPENAI_API_KEY,
      systemPrompt: DEFAULT_OPEN_SYSTEM_PROMPT,
      dailyLimitPerUser: 100,
      isEnabled: true,
      updatedBy: null,
      updatedAt: null,
    };
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return {
      provider: "anthropic",
      modelName: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514",
      apiBaseUrl: "",
      apiKey: process.env.ANTHROPIC_API_KEY,
      systemPrompt: DEFAULT_OPEN_SYSTEM_PROMPT,
      dailyLimitPerUser: 100,
      isEnabled: true,
      updatedBy: null,
      updatedAt: null,
    };
  }

  return {
    provider: "portal_assistant",
    modelName: "duksan-smart-guide-v1",
    apiBaseUrl: "",
    apiKey: "",
    systemPrompt: DEFAULT_OPEN_SYSTEM_PROMPT,
    dailyLimitPerUser: 100,
    isEnabled: true,
    updatedBy: null,
    updatedAt: null,
  };
}

function defaultModelForProvider(p: AiProviderType): string {
  if (p === "gemini") return "gemini-3.5-flash-lite";
  if (p === "openai") return "gpt-4o-mini";
  if (p === "anthropic") return "claude-sonnet-4-20250514";
  return "duksan-smart-guide-v1";
}

async function callExternalLlm(params: {
  cfg: RawAiConfig;
  fullSystemPrompt: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  userMessage: string;
  temperature?: number;
}): Promise<string> {
  const { cfg, fullSystemPrompt, history, userMessage } = params;
  const temperature =
    typeof params.temperature === "number"
      ? Math.max(0, Math.min(1.5, params.temperature))
      : 0.7;
  const safeHistory = normalizeChatHistory(history.slice(-24));
  const checkedUrl = validateApiBaseUrl(cfg.apiBaseUrl);
  const customBaseUrl = checkedUrl.valid ? checkedUrl.normalized : "";

  if (cfg.provider === "gemini") {
    if (!cfg.apiKey) {
      throw new Error("Gemini API Key가 설정되지 않았습니다. [AI 엔진 설정]에서 API 키를 입력해 주세요.");
    }
    const contents = [
      ...safeHistory.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      { role: "user", parts: [{ text: userMessage }] },
    ];
    const requestBody = JSON.stringify({
      systemInstruction: { parts: [{ text: fullSystemPrompt }] },
      contents,
      generationConfig: { temperature, maxOutputTokens: 8192 },
    });

    const encodedKey = encodeURIComponent(cfg.apiKey);

    const invokeGeminiModel = async (
      targetModel: string
    ): Promise<{ ok: true; text: string } | { ok: false; status: number; errTxt: string }> => {
      const encodedModel = encodeURIComponent(targetModel);
      type GeminiAttempt = {
        url: string;
        headers: Record<string, string>;
        onlyOnAuthFail?: boolean;
      };
      const attempts: GeminiAttempt[] = [];

      if (customBaseUrl) {
        const base = customBaseUrl.replace(/\/+$/, "");
        if (base.includes("aiplatform.googleapis.com")) {
          const hasPublisherPath = base.includes("/publishers/google");
          const url = hasPublisherPath
            ? `${base}/models/${encodedModel}:generateContent?key=${encodedKey}`
            : `${base}/publishers/google/models/${encodedModel}:generateContent?key=${encodedKey}`;
          attempts.push({ url, headers: { "Content-Type": "application/json" } });
        } else {
          attempts.push({
            url: `${base}/models/${encodedModel}:generateContent`,
            headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.apiKey },
          });
        }
      } else {
        attempts.push(
          {
            url: `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`,
            headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.apiKey },
          },
          {
            url: `https://aiplatform.googleapis.com/v1beta1/publishers/google/models/${encodedModel}:generateContent?key=${encodedKey}`,
            headers: { "Content-Type": "application/json" },
            onlyOnAuthFail: true,
          }
        );
      }

      let status = 500;
      let errTxt = "";
      for (const attempt of attempts) {
        if (attempt.onlyOnAuthFail && status !== 401 && status !== 403) {
          break;
        }
        const res = await fetch(attempt.url, {
          method: "POST",
          headers: attempt.headers,
          body: requestBody,
          signal: AbortSignal.timeout(40000),
        });
        if (res.ok) {
          const json = (await res.json()) as any;
          const parts: any[] = json?.candidates?.[0]?.content?.parts || [];
          const visibleParts = parts.filter((p: any) => !p?.thought);
          const text = (visibleParts.length > 0 ? visibleParts : parts)
            .map((p: any) => p?.text || "")
            .join("")
            .trim();
          if (!text) {
            return { ok: false, status: 502, errTxt: "Gemini 응답 본문이 비어 있습니다." };
          }
          return { ok: true, text };
        }
        status = res.status;
        errTxt = await res.text().catch(() => "");
      }
      return { ok: false, status, errTxt };
    };

    // 기본 모델이 일시적 트래픽 과부하(503/502/504) 또는 모델별 버스트 한도(429)를 겪을 때
    // 동일 계정의 검증된 고속 백업 모델 풀로 자동 페일오버하여 끊김 없이 답변을 반환
    const failoverQueue = Array.from(
      new Set([
        cfg.modelName,
        "gemini-3-flash-preview",
        "gemini-3.1-flash-lite",
        "gemini-3.5-flash-lite",
        "gemini-flash-lite-latest",
      ])
    );

    let lastStatus = 500;
    let lastErrTxt = "";
    for (let i = 0; i < failoverQueue.length; i++) {
      const candidateModel = failoverQueue[i];
      if (i > 0) {
        await new Promise((r) => setTimeout(r, 350));
      }
      const outcome = await invokeGeminiModel(candidateModel);
      if (outcome.ok) {
        return outcome.text;
      }
      lastStatus = outcome.status;
      lastErrTxt = outcome.errTxt;

      const isTransientOverload =
        outcome.status === 503 ||
        outcome.status === 502 ||
        outcome.status === 504 ||
        outcome.status === 429;
      if (!isTransientOverload) {
        // 인증 실패(401)나 잘못된 요청(400) 등은 즉시 중단
        break;
      }
    }

    throw new Error(formatLlmApiError("gemini", lastStatus, lastErrTxt, cfg.modelName));
  }

  if (cfg.provider === "openai") {
    const base = (customBaseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
    const isLocalOllamaOrInternal =
      base.includes("localhost") || base.includes("127.0.0.1") || base.includes("192.168.") || base.includes("10.");
    if (!cfg.apiKey && !isLocalOllamaOrInternal) {
      throw new Error("OpenAI 호환 API Key가 설정되지 않았습니다.");
    }
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;

    const messages = [
      { role: "system", content: fullSystemPrompt },
      ...safeHistory.map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: userMessage },
    ];
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: cfg.modelName,
        messages,
        temperature,
        max_tokens: 4096,
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      throw new Error(formatLlmApiError("openai", res.status, errTxt, cfg.modelName));
    }
    const json = (await res.json()) as any;
    const text = String(json?.choices?.[0]?.message?.content ?? "").trim();
    if (!text) throw new Error("AI 응답 본문이 비어 있습니다.");
    return text;
  }

  if (cfg.provider === "anthropic") {
    if (!cfg.apiKey) {
      throw new Error("Anthropic API Key가 설정되지 않았습니다.");
    }
    const base = (customBaseUrl || "https://api.anthropic.com/v1").replace(/\/+$/, "");
    const messages = [
      ...safeHistory.map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: userMessage },
    ];
    const res = await fetch(`${base}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": cfg.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: cfg.modelName,
        max_tokens: 4096,
        temperature: Math.min(1, temperature),
        system: fullSystemPrompt,
        messages,
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      throw new Error(formatLlmApiError("anthropic", res.status, errTxt, cfg.modelName));
    }
    const json = (await res.json()) as any;
    const text = (json?.content || [])
      .map((c: any) => (c?.type === "text" ? c.text : ""))
      .join("")
      .trim();
    if (!text) throw new Error("Claude 응답 본문이 비어 있습니다.");
    return text;
  }

  throw new Error("지원하지 않는 AI 공급자입니다.");
}

// ============================================================================
// 사용자용 AI 챗봇 상태 조회 · 메시지 전송 · 대화 초기화 (엄격한 사용자별 권한 검증)
// ============================================================================

export async function getMyAiChatbotStatus(permittedScreens: PermittedScreenSummary[] = []): Promise<{
  allowed: boolean;
  isManager: boolean;
  isEnabled: boolean;
  provider: AiProviderType;
  providerLabel: string;
  modelName: string;
  dailyLimit: number;
  usedToday: number;
  history: AiChatMessageDto[];
}> {
  const user = await resolveSessionUser();
  if (!user) {
    return {
      allowed: false,
      isManager: false,
      isEnabled: false,
      provider: "portal_assistant",
      providerLabel: AI_PROVIDER_LABELS.portal_assistant,
      modelName: "",
      dailyLimit: 0,
      usedToday: 0,
      history: [],
    };
  }

  const [allowed, isManager] = await Promise.all([
    checkUserCanAccessAi(user),
    isAiManagerUser(user),
  ]);

  if (!allowed) {
    return {
      allowed: false,
      isManager,
      isEnabled: false,
      provider: "portal_assistant",
      providerLabel: AI_PROVIDER_LABELS.portal_assistant,
      modelName: "",
      dailyLimit: 0,
      usedToday: 0,
      history: [],
    };
  }

  const dbKey = normalizeDatabaseKey(user.database ?? "default");
  const cfg = await loadEffectiveAiConfig(dbKey);
  const db = getPrisma(dbKey);
  const uid = String(user.userId || user.id || "").trim();

  const [usageRows, logRows] = await Promise.all([
    db.$queryRaw<Array<{ cnt: number }>>`
      SELECT COUNT(*) AS cnt
      FROM dbo.DuksanPortal_AiChatLog
      WHERE [userId] = ${uid}
        AND [role] = N'user'
        AND CAST([createdAt] AS DATE) = CAST(GETDATE() AS DATE)
    `,
    db.$queryRaw<
      Array<{
        id: bigint | number;
        role: string;
        message: string;
        provider: string | null;
        createdAt: Date;
      }>
    >`
      SELECT TOP 30 [id], [role], [message], [provider], [createdAt]
      FROM dbo.DuksanPortal_AiChatLog
      WHERE [userId] = ${uid}
      ORDER BY [id] DESC
    `,
  ]);

  const history: AiChatMessageDto[] = [...logRows].reverse().map((r) => {
    const role = r.role === "user" ? "user" : "assistant";
    if (role === "assistant") {
      const parsed = parseAiResponseActions(r.message, permittedScreens);
      return {
        id: String(r.id),
        role,
        content: parsed.cleanText,
        actions: parsed.actions,
        provider: r.provider || undefined,
        createdAt: new Date(r.createdAt).toISOString(),
      };
    }
    return {
      id: String(r.id),
      role,
      content: r.message,
      createdAt: new Date(r.createdAt).toISOString(),
    };
  });

  return {
    allowed: true,
    isManager,
    isEnabled: cfg.isEnabled,
    provider: cfg.provider,
    providerLabel: AI_PROVIDER_LABELS[cfg.provider],
    modelName: cfg.modelName,
    dailyLimit: cfg.dailyLimitPerUser,
    usedToday: Number(usageRows[0]?.cnt || 0),
    history,
  };
}

export async function sendAiChatbotMessage(input: {
  message: string;
  mode?: AiChatMode;
  creativity?: AiCreativityLevel;
  customInstruction?: string;
  activeScreenCode?: string;
  activeScreenTitle?: string;
  permittedScreens?: PermittedScreenSummary[];
}): Promise<{
  success: boolean;
  allowed?: boolean;
  error?: string;
  reply?: AiChatMessageDto;
  usedToday?: number;
}> {
  const user = await resolveSessionUser();
  if (!user) {
    return { success: false, allowed: false, error: "로그인이 필요합니다." };
  }

  // 1) 서버 측 사용자별 AI 챗봇 사용 권한 엄격 검증
  const allowed = await checkUserCanAccessAi(user);
  if (!allowed) {
    return {
      success: false,
      allowed: false,
      error: "AI 챗봇 사용 권한이 부여되지 않은 계정입니다. 관리자에게 권한을 요청해 주세요.",
    };
  }

  const userMessage = String(input.message ?? "").trim().slice(0, 12000);
  if (!userMessage) {
    return { success: false, allowed: true, error: "메시지를 입력해 주세요." };
  }

  const dbKey = normalizeDatabaseKey(user.database ?? "default");
  const cfg = await loadEffectiveAiConfig(dbKey);
  if (!cfg.isEnabled) {
    return {
      success: false,
      allowed: true,
      error: "현재 관리자에 의해 AI 챗봇 서비스가 일시 비활성화되어 있습니다.",
    };
  }

  const db = getPrisma(dbKey);
  const uid = String(user.userId || user.id || "").trim();
  const userName = String(user.name || uid);
  const permittedScreens = (input.permittedScreens || []).slice(0, 120);

  // 2) 사용자별 일일 호출 한도 검증
  const usageRows = await db.$queryRaw<Array<{ cnt: number }>>`
    SELECT COUNT(*) AS cnt
    FROM dbo.DuksanPortal_AiChatLog
    WHERE [userId] = ${uid}
      AND [role] = N'user'
      AND CAST([createdAt] AS DATE) = CAST(GETDATE() AS DATE)
  `;
  const usedBefore = Number(usageRows[0]?.cnt || 0);
  if (usedBefore >= cfg.dailyLimitPerUser) {
    return {
      success: false,
      allowed: true,
      error: `일일 AI 챗봇 사용 한도(${cfg.dailyLimitPerUser}회)를 초과했습니다.`,
    };
  }

  try {
    let rawReplyText = "";
    let replyActions = [] as AiChatMessageDto["actions"];

    if (cfg.provider === "portal_assistant") {
      const local = buildLocalPortalAssistantReply({
        message: userMessage,
        userName,
        activeScreenCode: input.activeScreenCode,
        activeScreenTitle: input.activeScreenTitle,
        permittedScreens,
      });
      rawReplyText = local.content;
      replyActions = local.actions;
    } else {
      const recentRows = await db.$queryRaw<Array<{ role: string; message: string }>>`
        SELECT TOP 24 [role], [message]
        FROM dbo.DuksanPortal_AiChatLog
        WHERE [userId] = ${uid}
        ORDER BY [id] DESC
      `;
      const prevHistory = [...recentRows].reverse().map((r) => ({
        role: (r.role === "user" ? "user" : "assistant") as "user" | "assistant",
        content: r.message,
      }));

      const mode: AiChatMode =
        input.mode && ["free", "writing", "coding", "portal"].includes(input.mode)
          ? input.mode
          : "free";
      const creativity: AiCreativityLevel =
        input.creativity && ["precise", "balanced", "creative"].includes(input.creativity)
          ? input.creativity
          : "balanced";
      const temperature = AI_CREATIVITY_INFO[creativity].temperature;

      const fullSystemPrompt = buildDynamicSystemPrompt({
        baseSystemPrompt: cfg.systemPrompt,
        mode,
        customUserInstruction: input.customInstruction,
        userName,
        userMessage,
        activeScreenCode: input.activeScreenCode,
        activeScreenTitle: input.activeScreenTitle,
        permittedScreens,
      });

      const llmText = await callExternalLlm({
        cfg,
        fullSystemPrompt,
        history: prevHistory,
        userMessage,
        temperature,
      });

      const parsed = parseAiResponseActions(llmText, permittedScreens);
      rawReplyText = parsed.cleanText;
      replyActions = parsed.actions;
    }

    const screenCode = (input.activeScreenCode || "").slice(0, 80) || null;

    await db.$executeRaw`
      INSERT INTO dbo.DuksanPortal_AiChatLog ([userId], [userName], [role], [message], [screenCode], [provider])
      VALUES (${uid}, ${userName}, N'user', ${userMessage}, ${screenCode}, ${cfg.provider})
    `;

    const storedAssistantMsg =
      replyActions && replyActions.length > 0
        ? `${rawReplyText}\n\n${replyActions.map((a) => `[[OPEN:${a.code}:${a.title}]]`).join(" ")}`
        : rawReplyText;

    const inserted = await db.$queryRaw<Array<{ id: bigint | number; createdAt: Date }>>`
      INSERT INTO dbo.DuksanPortal_AiChatLog ([userId], [userName], [role], [message], [screenCode], [provider])
      OUTPUT INSERTED.[id], INSERTED.[createdAt]
      VALUES (${uid}, ${userName}, N'assistant', ${storedAssistantMsg}, ${screenCode}, ${cfg.provider})
    `;

    return {
      success: true,
      allowed: true,
      usedToday: usedBefore + 1,
      reply: {
        id: String(inserted[0]?.id ?? Date.now()),
        role: "assistant",
        content: rawReplyText,
        actions: replyActions,
        provider: cfg.provider,
        createdAt: inserted[0]?.createdAt
          ? new Date(inserted[0].createdAt).toISOString()
          : new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      success: false,
      allowed: true,
      error: err instanceof Error ? err.message : "AI 응답 생성 중 오류가 발생했습니다.",
    };
  }
}

export async function clearMyAiChatbotHistory(): Promise<{ success: boolean }> {
  const user = await resolveSessionUser();
  if (!user) return { success: false };
  const allowed = await checkUserCanAccessAi(user);
  if (!allowed) return { success: false };

  const dbKey = normalizeDatabaseKey(user.database ?? "default");
  await ensureAiChatbotInfrastructure(dbKey);
  const db = getPrisma(dbKey);
  const uid = String(user.userId || user.id || "").trim();
  await db.$executeRaw`DELETE FROM dbo.DuksanPortal_AiChatLog WHERE [userId] = ${uid}`;
  return { success: true };
}

// ============================================================================
// 관리자용 AI 엔진 설정 조회 · 저장 · 연결 테스트
// ============================================================================

export async function getAiEngineAdminConfig(): Promise<{
  success: boolean;
  error?: string;
  config?: AiEngineAdminConfigDto;
}> {
  const user = await resolveSessionUser();
  if (!user || !(await isAiManagerUser(user))) {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }
  const dbKey = normalizeDatabaseKey(user.database ?? "default");
  const cfg = await loadEffectiveAiConfig(dbKey);
  return {
    success: true,
    config: {
      provider: cfg.provider,
      modelName: cfg.modelName,
      apiBaseUrl: cfg.apiBaseUrl,
      hasApiKey: Boolean(cfg.apiKey),
      maskedApiKey: maskApiKey(cfg.apiKey),
      systemPrompt: cfg.systemPrompt,
      dailyLimitPerUser: cfg.dailyLimitPerUser,
      isEnabled: cfg.isEnabled,
      updatedBy: cfg.updatedBy,
      updatedAt: cfg.updatedAt,
    },
  };
}

export async function saveAiEngineAdminConfig(input: {
  provider: AiProviderType;
  modelName: string;
  apiBaseUrl?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  systemPrompt?: string;
  dailyLimitPerUser?: number;
  isEnabled: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const user = await resolveSessionUser();
  if (!user || !(await isAiManagerUser(user))) {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  try {
    const dbKey = normalizeDatabaseKey(user.database ?? "default");
    const prev = await loadEffectiveAiConfig(dbKey);
    const db = getPrisma(dbKey);

    const provider: AiProviderType = ["portal_assistant", "gemini", "openai", "anthropic"].includes(
      input.provider
    )
      ? input.provider
      : "portal_assistant";
    const modelName = sanitizeModelName(provider, input.modelName);
    const urlCheck = validateApiBaseUrl(input.apiBaseUrl);
    if (provider !== "portal_assistant" && !urlCheck.valid) {
      return {
        success: false,
        error: urlCheck.error || "유효하지 않은 API Base URL입니다.",
      };
    }
    const apiBaseUrl =
      provider === "portal_assistant" ? null : urlCheck.normalized.slice(0, 300) || null;
    const nextApiKey = input.clearApiKey
      ? null
      : (input.apiKey || "").trim()
      ? (input.apiKey || "").trim().slice(0, 500)
      : prev.apiKey || null;
    const systemPrompt =
      (input.systemPrompt || "").trim().slice(0, 2000) || DEFAULT_OPEN_SYSTEM_PROMPT;
    const dailyLimit = Math.max(1, Math.min(5000, Math.round(Number(input.dailyLimitPerUser || 100))));
    const enabledBit = input.isEnabled ? 1 : 0;
    const actor = (user.name ? `${user.name}(${user.userId})` : user.userId || "ADMIN").slice(0, 100);

    await db.$executeRaw`
      IF EXISTS (SELECT 1 FROM dbo.DuksanPortal_AiConfig WHERE [configId] = N'DEFAULT')
      BEGIN
        UPDATE dbo.DuksanPortal_AiConfig
        SET [provider]          = ${provider},
            [modelName]         = ${modelName},
            [apiBaseUrl]        = ${apiBaseUrl},
            [apiKey]            = ${nextApiKey},
            [systemPrompt]      = ${systemPrompt},
            [dailyLimitPerUser] = ${dailyLimit},
            [isEnabled]         = ${enabledBit},
            [updatedBy]         = ${actor},
            [updatedAt]         = GETDATE()
        WHERE [configId] = N'DEFAULT';
      END
      ELSE
      BEGIN
        INSERT INTO dbo.DuksanPortal_AiConfig
          ([configId], [provider], [modelName], [apiBaseUrl], [apiKey], [systemPrompt], [dailyLimitPerUser], [isEnabled], [updatedBy])
        VALUES
          (N'DEFAULT', ${provider}, ${modelName}, ${apiBaseUrl}, ${nextApiKey}, ${systemPrompt}, ${dailyLimit}, ${enabledBit}, ${actor});
      END
    `;

    await db.auditEvent
      .create({
        data: {
          action: "AI 챗봇 엔진 설정 변경",
          actorEmail: user.userId || user.email,
          target: `Provider=${provider}, Model=${modelName}, Limit=${dailyLimit}, Enabled=${input.isEnabled ? "Y" : "N"}`,
        },
      })
      .catch(() => {});

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "AI 엔진 설정 저장 실패",
    };
  }
}

export async function testAiEngineAdminConfig(input: {
  provider: AiProviderType;
  modelName: string;
  apiBaseUrl?: string;
  apiKey?: string;
  clearApiKey?: boolean;
}): Promise<{ success: boolean; preview?: string; error?: string }> {
  const user = await resolveSessionUser();
  if (!user || !(await isAiManagerUser(user))) {
    return { success: false, error: "관리자 권한이 필요합니다." };
  }

  if (input.provider === "portal_assistant") {
    return {
      success: true,
      preview: "포털 스마트 가이드(내장 모드)가 정상 동작합니다. (외부 API 키 불필요)",
    };
  }

  const urlCheck = validateApiBaseUrl(input.apiBaseUrl);
  if (!urlCheck.valid) {
    return {
      success: false,
      error: urlCheck.error || "유효하지 않은 API Base URL입니다.",
    };
  }

  try {
    const dbKey = normalizeDatabaseKey(user.database ?? "default");
    const prev = await loadEffectiveAiConfig(dbKey);
    const effectiveKey = input.clearApiKey
      ? ""
      : (input.apiKey || "").trim() || prev.apiKey || "";

    const reply = await callExternalLlm({
      cfg: {
        provider: input.provider,
        modelName: sanitizeModelName(input.provider, input.modelName),
        apiBaseUrl: urlCheck.normalized,
        apiKey: effectiveKey,
        systemPrompt: "한국어로 한 문장 이내로 답하세요.",
        dailyLimitPerUser: 100,
        isEnabled: true,
        updatedBy: null,
        updatedAt: null,
      },
      fullSystemPrompt: "당신은 DUKSAN Portal AI 연결 테스트 도우미입니다. 한국어로 짧게 응답하세요.",
      history: [],
      userMessage: "연결 테스트입니다. 'DUKSAN AI 연결 성공!'이라고 한 줄로 답해주세요.",
    });

    return {
      success: true,
      preview: reply.slice(0, 160),
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "AI 엔진 연결 테스트 실패",
    };
  }
}

/**
 * 입력(또는 저장)된 Gemini API Key로 실제 호출 가능한 Gemini 모델 ID 목록을 자동 탐색합니다.
 * - AIza... 키: generativelanguage /v1beta/models 목록 조회 + 후보 검증
 * - AQ.... 키(Vertex AI Express Mode 포함): 주요 활성 모델 후보를 병렬 프로빙하여 즉시 사용 가능한 모델 반환
 */
export async function discoverAvailableGeminiModels(input: {
  apiKey?: string;
  apiBaseUrl?: string;
  clearApiKey?: boolean;
}): Promise<{
  success: boolean;
  models: string[];
  recommendedModel?: string;
  error?: string;
}> {
  const user = await resolveSessionUser();
  if (!user || !(await isAiManagerUser(user))) {
    return { success: false, models: [], error: "관리자 권한이 필요합니다." };
  }

  const urlCheck = validateApiBaseUrl(input.apiBaseUrl);
  if (!urlCheck.valid) {
    return { success: false, models: [], error: urlCheck.error };
  }

  const dbKey = normalizeDatabaseKey(user.database ?? "default");
  const prev = await loadEffectiveAiConfig(dbKey);
  const effectiveKey = input.clearApiKey
    ? ""
    : (input.apiKey || "").trim() || prev.apiKey || process.env.GEMINI_API_KEY || "";

  if (!effectiveKey) {
    return {
      success: false,
      models: [],
      error: "먼저 Gemini API Key를 입력해 주세요.",
    };
  }

  const candidates = [
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3-flash-preview",
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash",
    "gemini-2.5-flash",
  ];

  const probeBody = JSON.stringify({
    contents: [{ role: "user", parts: [{ text: "ok" }] }],
    generationConfig: { maxOutputTokens: 32 },
  });
  const encodedKey = encodeURIComponent(effectiveKey);

  const probeOne = async (modelId: string): Promise<{ modelId: string; ms: number } | null> => {
    const encModel = encodeURIComponent(modelId);
    const urls = urlCheck.normalized
      ? [
          urlCheck.normalized.includes("aiplatform.googleapis.com")
            ? `${urlCheck.normalized.replace(/\/+$/, "")}/publishers/google/models/${encModel}:generateContent?key=${encodedKey}`
            : `${urlCheck.normalized.replace(/\/+$/, "")}/models/${encModel}:generateContent`,
        ]
      : [
          `https://generativelanguage.googleapis.com/v1beta/models/${encModel}:generateContent`,
          `https://aiplatform.googleapis.com/v1beta1/publishers/google/models/${encModel}:generateContent?key=${encodedKey}`,
        ];

    for (const u of urls) {
      const t0 = Date.now();
      try {
        const headers: Record<string, string> = u.includes("generativelanguage.googleapis.com")
          ? { "Content-Type": "application/json", "x-goog-api-key": effectiveKey }
          : { "Content-Type": "application/json" };
        const r = await fetch(u, {
          method: "POST",
          headers,
          body: probeBody,
          signal: AbortSignal.timeout(6500),
        });
        if (r.ok) return { modelId, ms: Date.now() - t0 };
        // generativelanguage에서 404(지원 종료 모델)면 aiplatform 재시도 불필요
        if (r.status === 404) break;
      } catch {
        break;
      }
    }
    return null;
  };

  const results = await Promise.all(candidates.map((c) => probeOne(c)));
  const verified = results
    .filter((x): x is { modelId: string; ms: number } => Boolean(x))
    .sort((a, b) => a.ms - b.ms);
  const discovered = verified.map((v) => v.modelId);

  if (discovered.length === 0) {
    return {
      success: false,
      models: [],
      error:
        "해당 API Key로 호출 가능한 Gemini 모델을 찾지 못했습니다. Google Cloud 프로젝트에서 Vertex AI / Generative Language API 활성화 여부 또는 키 권한을 확인해 주세요.",
    };
  }

  return {
    success: true,
    models: discovered.slice(0, 10),
    recommendedModel: discovered[0],
  };
}

