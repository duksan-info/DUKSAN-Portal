export type AiProviderType = "portal_assistant" | "gemini" | "openai" | "anthropic";

export type AiChatMode = "free" | "writing" | "coding" | "portal";

export type AiCreativityLevel = "precise" | "balanced" | "creative";

export const AI_CHAT_MODE_INFO: Record<
  AiChatMode,
  { label: string; shortDesc: string; placeholder: string; quickPrompts: string[] }
> = {
  free: {
    label: "자유 대화",
    shortDesc: "주제·분량 제약 없이 일반 Gemini처럼 자유로운 질의응답·기획·창작",
    placeholder: "무엇이든 자유롭게 물어보세요 (메일 초안, 아이디어, 일반 지식, 화면 찾기...)",
    quickPrompts: [
      "해외 거래처 영문 문의 메일에 대한 정중한 답장 초안 작성해줘",
      "회의 메모를 핵심 요약 + 실행 과제(Action Item) 표로 정리하는 예시 보여줘",
      "제조·화학 기업에서 반복 업무를 자동화할 수 있는 아이디어 5가지 추천해줘",
      "내가 접근 가능한 포털 업무 화면 알려줘",
    ],
  },
  writing: {
    label: "메일·문서·번역",
    shortDesc: "국/영문 비즈니스 메일 답장, 보고서·기안문 다듬기, 자연스러운 번역",
    placeholder: "작성·다듬을 메일/보고서 내용이나 번역할 원문을 붙여넣으세요 (Shift+Enter 줄바꿈)",
    quickPrompts: [
      "거래처 납기 일정 확인 및 회신 메일 초안(국문·영문 병기) 작성해줘",
      "다음 문장을 임원 보고서 톤으로 명확하고 설득력 있게 다듬어줘",
      "영문 견적/기술 문의 메일이 왔을 때 정중히 검토 후 회신하겠다는 영문 답장 써줘",
      "공지사항 안내문을 깔끔하고 읽기 쉽게 작성해줘",
    ],
  },
  coding: {
    label: "엑셀·SQL·코딩",
    shortDesc: "엑셀 함수·VBA, MS SQL 쿼리, Python·스크립트 작성 및 디버깅",
    placeholder: "원하는 엑셀 수식 조건, SQL 테이블/집계 조건, 코드 문제를 입력하세요",
    quickPrompts: [
      "엑셀에서 부서·품목 다중 조건 합계와 평균을 구하는 수식(SUMIFS/XLOOKUP) 알려줘",
      "MS SQL Server에서 그룹별 최신 1건만 추출하는 ROW_NUMBER 쿼리 예제 짜줘",
      "여러 개의 CSV/엑셀 파일을 하나로 병합하는 Python 스크립트 작성해줘",
      "정규표현식으로 이메일과 전화번호만 추출하는 패턴 알려줘",
    ],
  },
  portal: {
    label: "포털 가이드",
    shortDesc: "내 권한 범위 내 DUKSAN Portal 화면 찾기·바로 열기 및 시트 사용법",
    placeholder: "찾을 포털 화면명이나 시트 기능(소계, 붙여넣기, 분할 등)을 입력하세요",
    quickPrompts: [
      "내가 접근 가능한 메뉴 알려줘",
      "현재 화면 기능 안내해줘",
      "소계·집계 화면 설정 방법",
      "행추가 및 엑셀 여러 행 붙여넣기 방법",
    ],
  },
};

export const AI_CREATIVITY_INFO: Record<
  AiCreativityLevel,
  { label: string; temperature: number; desc: string }
> = {
  precise: { label: "정확", temperature: 0.2, desc: "수치·수식·코드 중심의 일관된 답변" },
  balanced: { label: "균형", temperature: 0.7, desc: "자연스럽고 풍부한 범용 대화 (권장)" },
  creative: { label: "창의", temperature: 1.0, desc: "유연한 아이디어 발상과 다채로운 표현" },
};

export const LEGACY_RESTRICTIVE_SYSTEM_PROMPT =
  "당신은 덕산(DUKSAN Portal)의 사내 업무 지원 AI 어시스턴트입니다. 한국어로 정확하고 간결하게 답변하세요.";

export const DEFAULT_OPEN_SYSTEM_PROMPT =
  "당신은 DUKSAN Portal에 탑재된 범용 AI 파트너입니다. 포털 기능 안내에 국한되지 않고 비즈니스 메일·보고서 작성, 다국어 번역, 엑셀 수식·SQL·프로그래밍, 데이터 분석, 아이디어 브레인스토밍, 일반 상식 및 전문 지식 등 사용자의 모든 요청에 일반 Gemini AI처럼 자유롭고 깊이 있게 답변하세요. 기본적으로 한국어로 자연스럽게 소통하되, 사용자가 원하는 언어·분량·문체·형식이 있으면 그에 맞춰 유연하게 응답하세요.";

export function upgradeLegacySystemPrompt(rawPrompt: string | null | undefined): string {
  const trimmed = String(rawPrompt ?? "").trim();
  if (!trimmed || trimmed === LEGACY_RESTRICTIVE_SYSTEM_PROMPT) {
    return DEFAULT_OPEN_SYSTEM_PROMPT;
  }
  return trimmed;
}

export function isPortalRelatedQuery(message: string): boolean {
  const q = String(message ?? "").toLowerCase();
  return /(포털|포탈|화면|메뉴|프로그램|시트|탭|열어|찾아|이동|바로가기|현재\s*화면|이\s*화면|소계|집계|행\s*추가|화면\s*분할|4분할|감사\s*컬럼|시트\s*초기화|표준원가|생산\s*실적|수입\s*원가|실제\s*원가|손익계산서|재무상태표|라이선스|전산|시스템\s*코드|권한\s*그룹|stdcost|it_00)/.test(
    q
  );
}

export function buildDynamicSystemPrompt(params: {
  baseSystemPrompt?: string | null;
  mode?: AiChatMode;
  customUserInstruction?: string;
  userName: string;
  userMessage: string;
  activeScreenCode?: string;
  activeScreenTitle?: string;
  permittedScreens: PermittedScreenSummary[];
}): string {
  const mode: AiChatMode = params.mode || "free";
  const base = upgradeLegacySystemPrompt(params.baseSystemPrompt);

  const modeDirective =
    mode === "writing"
      ? "\n\n[현재 대화 모드: 메일·문서·번역]\n비즈니스 이메일(국문·영문 등), 보고서, 기안문 작성·교정 및 다국어 번역 요청에 대해 바로 복사하여 실무에 사용할 수 있는 완성도 높은 결과물을 작성하세요. 필요 시 제목 추천이나 톤앤매너 대안(정중한 표현/간결한 표현)도 함께 제안하세요."
      : mode === "coding"
        ? "\n\n[현재 대화 모드: 엑셀·SQL·코딩]\n엑셀 수식/VBA, MS SQL Server(T-SQL), Python, TypeScript 등 기술 질의에 대해 즉시 복사해 실행할 수 있는 정확한 마크다운 코드블록(```sql, ```python, ```excel 등)과 핵심 원리·주의사항을 명확히 설명하세요."
        : mode === "portal"
          ? "\n\n[현재 대화 모드: DUKSAN Portal 업무 가이드]\n사용자의 허용된 포털 화면 목록과 시트 기능을 바탕으로 최적의 화면 이동과 사용법을 친절히 안내하세요."
          : "\n\n[현재 대화 모드: 자유 대화 (범용 AI)]\n주제·분야·답변 분량에 제약을 두지 마세요. 일반 질문, 메일/문서 작성, 번역, 엑셀/코딩, 아이디어 발상, 일상 및 전문 지식 등 어떤 질문이든 포털 기능으로 억지로 연결하지 말고 질문 의도에 맞춰 풍부하고 친절하게 답변하세요. 코드나 초안은 복사하기 좋게 마크다운 형식으로 정리해 주세요.";

  const customNote = params.customUserInstruction?.trim()
    ? `\n\n[사용자(${params.userName}) 개인 선호 지침]\n${params.customUserInstruction.trim().slice(0, 600)}`
    : "";

  const attachPortalContext = mode === "portal" || isPortalRelatedQuery(params.userMessage);
  if (!attachPortalContext) {
    return `${base}${modeDirective}${customNote}`;
  }

  const activeContext = params.activeScreenTitle
    ? `\n\n[참고 - 현재 사용자가 보고 있는 포털 화면]: ${params.activeScreenTitle} (${params.activeScreenCode || "HOME"})`
    : "";

  const sheetContext =
    `\n[참고 - DUKSAN Portal 시트 공통 기능]: 좌상단 톱니바퀴(⚙) 메뉴에서 항목검색(Ctrl+F), 필터·정렬, 화면분할(좌/우·상/하·4분할), 소계·집계 화면설정(최대 3단계 그룹·프리셋 저장), 행추가 및 엑셀 다중행 Ctrl+V 붙여넣기, 감사컬럼(최초/최종 입력·수정) 표시, CSV 다운로드, 시트초기화를 지원합니다. 필수 입력 컬럼 헤더는 빨간색입니다.`;

  const permittedContext =
    params.permittedScreens.length > 0
      ? `\n[참고 - 사용자(${params.userName})가 접근 가능한 포털 화면 목록]\n` +
        params.permittedScreens.map((s) => `- ${s.name} (코드: ${s.code})`).join("\n") +
        `\n사용자가 포털 화면 찾기·이동을 원할 때만 위 목록의 코드로 [[OPEN:화면코드:화면명]] 토큰을 포함하세요. 목록에 없는 코드는 생성하지 마세요.`
      : "";

  return `${base}${modeDirective}${customNote}${activeContext}${sheetContext}${permittedContext}`;
}

export type PermittedScreenSummary = {
  code: string;
  name: string;
  category?: string;
};

export type AiChatActionLink = {
  code: string;
  title: string;
};

export type AiChatMessageDto = {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: AiChatActionLink[];
  provider?: string;
  createdAt: string;
};

export const AI_PROVIDER_LABELS: Record<AiProviderType, string> = {
  portal_assistant: "포털 스마트 가이드 (내장)",
  gemini: "Google Gemini",
  openai: "OpenAI / 사내 호환 AI (Ollama·vLLM)",
  anthropic: "Anthropic Claude",
};

export function maskApiKey(rawKey: string | null | undefined): string {
  const k = String(rawKey ?? "").trim();
  if (!k) return "";
  if (k.length <= 8) return "••••••••";
  return `${k.slice(0, 4)}••••••••${k.slice(-4)}`;
}

const DEFAULT_MODELS: Record<AiProviderType, string> = {
  portal_assistant: "duksan-smart-guide-v1",
  gemini: "gemini-3.5-flash-lite",
  openai: "gpt-4o-mini",
  anthropic: "claude-sonnet-4-20250514",
};

/**
 * 브라우저 비밀번호 자동완성 등으로 모델명 칸에 키 이름(예: aiadmin-api-key)이나
 * 공급자와 맞지 않는 값이 들어간 경우 기본 모델명으로 안전하게 보정합니다.
 */
export function sanitizeModelName(
  provider: AiProviderType,
  rawModel: string | null | undefined
): string {
  const m = String(rawModel ?? "").trim();
  const fallback = DEFAULT_MODELS[provider] || "duksan-smart-guide-v1";
  if (!m) return fallback;
  if (/api[-_]?key/i.test(m) || /^sk-[a-z0-9]/i.test(m) || /\s/.test(m)) {
    return fallback;
  }
  if (provider === "anthropic" && !/^claude-/i.test(m)) {
    return fallback;
  }
  if (provider === "gemini" && !/^gemini-/i.test(m)) {
    return fallback;
  }
  return m;
}

/**
 * 외부 LLM 공급자(Anthropic / Gemini / OpenAI)의 JSON 오류 응답을 파싱하여
 * 관리자와 사용자가 원인을 즉시 파악할 수 있는 한국어 메시지로 변환합니다.
 */
export function formatLlmApiError(
  provider: AiProviderType,
  status: number,
  rawBody: string,
  modelName?: string
): string {
  let extracted = String(rawBody ?? "").trim();
  try {
    const parsed = JSON.parse(extracted);
    const msg =
      parsed?.error?.message ||
      parsed?.message ||
      (typeof parsed?.error === "string" ? parsed.error : "");
    if (msg) extracted = String(msg).trim();
  } catch {
    // JSON이 아니면 원문 일부 사용
  }

  const lower = extracted.toLowerCase();
  const label =
    provider === "anthropic"
      ? "Anthropic Claude"
      : provider === "gemini"
        ? "Google Gemini"
        : "OpenAI 호환";

  if (lower.includes("credit balance is too low")) {
    return (
      `Anthropic API 선불 크레딧 잔액이 부족합니다 ($0). ` +
      `Claude 유료 웹 구독(Pro/Max)과는 별개로 Anthropic Console(console.anthropic.com → Settings → Billing)에서 API 크레딧이 충전되어야 호출됩니다. ` +
      `(무료 티어로 바로 테스트하려면 Google AI Studio의 Gemini API 키 또는 사내 로컬 Ollama를 선택하실 수 있습니다.)`
    );
  }

  if (lower.includes("insufficient_quota") || lower.includes("exceeded your current quota")) {
    return `${label} API 사용 한도(Quota) 초과 또는 결제 크레딧이 부족합니다. 해당 AI 콘솔의 Billing/Quota 설정을 확인해 주세요.`;
  }

  if (
    status === 401 ||
    lower.includes("invalid x-api-key") ||
    lower.includes("authentication_error") ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("incorrect api key")
  ) {
    return `${label} API Key 인증에 실패했습니다 (${status}). 발급받은 API Key가 정확한지 다시 확인해 주세요.`;
  }

  if (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    lower.includes("experiencing high demand") ||
    lower.includes("overloaded")
  ) {
    return `현재 ${label} 서버에 일시적으로 사용량이 집중되어 지연이 발생했습니다 (${status}). 아래 [다시 시도]를 누르면 즉시 재요청됩니다.`;
  }

  if (status === 404 || lower.includes("not_found_error") || (lower.includes("model") && lower.includes("not found"))) {
    const detail = extracted ? ` (상세: ${extracted.slice(0, 180)})` : "";
    return `${label} 모델(${modelName || "지정 모델"})을 찾을 수 없거나 지원 종료된 모델입니다. [🔍 사용 가능 모델 자동 찾기] 버튼을 눌러 현재 키에서 지원되는 모델을 선택해 주세요.${detail}`;
  }

  return `${label} API 오류 (${status}): ${extracted.slice(0, 260)}`;
}

/**
 * 관리자 설정의 커스텀 API Base URL을 검증 및 정규화합니다.
 * - 빈 문자열이면 공식 클라우드 기본 엔드포인트를 사용하도록 "" 반환
 * - 브라우저 자동완성 등으로 키 이름(예: "aiadmin-api-key")이 잘못 들어간 경우 valid: false 반환
 * - 실수로 전체 경로(/messages, /chat/completions)까지 붙여넣은 경우 끝 경로를 자동 제거
 */
export function validateApiBaseUrl(rawUrl: string | null | undefined): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) {
    return { valid: true, normalized: "" };
  }
  if (!/^https?:\/\//i.test(trimmed) || /\s/.test(trimmed)) {
    return {
      valid: false,
      normalized: "",
      error:
        "API Base URL은 비워두거나 http:// 또는 https://로 시작하는 주소여야 합니다. (일반 Anthropic·Gemini·OpenAI 클라우드 사용 시 비워두세요)",
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        valid: false,
        normalized: "",
        error: "API Base URL은 http:// 또는 https:// 프로토콜만 허용됩니다.",
      };
    }
    if (!parsed.hostname) {
      return {
        valid: false,
        normalized: "",
        error: "올바른 호스트명을 포함한 URL을 입력해 주세요.",
      };
    }
    const cleaned = trimmed
      .replace(/\/+$/, "")
      .replace(/\/chat\/completions$/i, "")
      .replace(/\/messages$/i, "")
      .replace(/\/+$/, "");
    return { valid: true, normalized: cleaned };
  } catch {
    return {
      valid: false,
      normalized: "",
      error:
        "유효하지 않은 API Base URL 형식입니다. 기본 클라우드 API를 사용하려면 해당 칸을 비워두세요.",
    };
  }
}

/**
 * Anthropic Claude / Google Gemini 등 멀티턴 교대(user <-> assistant) 규칙을 엄격히 요구하는
 * 외부 LLM 호출을 위해 이전 대화 히스토리를 안전하게 정규화합니다.
 */
export function normalizeChatHistory(
  history: Array<{ role: "user" | "assistant"; content: string }>
): Array<{ role: "user" | "assistant"; content: string }> {
  const out: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const item of history) {
    const text = String(item.content ?? "").trim();
    if (!text) continue;
    if (out.length === 0 && item.role !== "user") {
      // 첫 메시지는 반드시 user여야 함
      continue;
    }
    const last = out[out.length - 1];
    if (last && last.role === item.role) {
      last.content = `${last.content}\n\n${text}`;
    } else {
      out.push({ role: item.role, content: text });
    }
  }
  // 곧바로 새 userMessage가 뒤에 추가되므로 마지막 히스토리가 user로 끝나면 제거하여 연속 user 방지
  if (out.length > 0 && out[out.length - 1].role === "user") {
    out.pop();
  }
  return out;
}

/**
 * AI 응답 본문에 포함된 [[OPEN:화면코드]] 또는 [[OPEN:화면코드:화면명]] 토큰을 추출하고,
 * 반드시 현재 사용자의 허용된 메뉴(permittedScreens)에 존재하는 코드만 액션 버튼으로 반환합니다.
 */
export function parseAiResponseActions(
  rawText: string,
  permittedScreens: PermittedScreenSummary[]
): { cleanText: string; actions: AiChatActionLink[] } {
  const permittedMap = new Map<string, { code: string; name: string }>();
  for (const s of permittedScreens) {
    if (s.code) {
      permittedMap.set(s.code.trim().toUpperCase(), {
        code: s.code.trim(),
        name: s.name.trim(),
      });
    }
  }

  const actions: AiChatActionLink[] = [];
  const seen = new Set<string>();

  const cleanText = String(rawText ?? "")
    .replace(/\[\[OPEN:([^\]|:]+)(?::([^\]]+))?\]\]/gi, (_full, rawCode: string, rawTitle?: string) => {
      const upperKey = String(rawCode || "").trim().toUpperCase();
      const permittedEntry = permittedMap.get(upperKey);
      if (permittedEntry && !seen.has(upperKey)) {
        seen.add(upperKey);
        actions.push({
          code: permittedEntry.code,
          title: (rawTitle || permittedEntry.name).trim(),
        });
      }
      return permittedEntry ? `[${(rawTitle || permittedEntry.name).trim()}]` : "";
    })
    .trim();

  return { cleanText, actions };
}

/**
 * 외부 LLM API 키가 아직 설정되지 않은 환경에서도 즉시 사용할 수 있는
 * DUKSAN Portal 내장 스마트 어시스턴트 (사용자별 권한 화면 검색 + 시트/ERP 기능 안내)
 */
export function buildLocalPortalAssistantReply(params: {
  message: string;
  userName: string;
  activeScreenCode?: string;
  activeScreenTitle?: string;
  permittedScreens: PermittedScreenSummary[];
}): { content: string; actions: AiChatActionLink[] } {
  const q = params.message.trim();
  const lower = q.toLowerCase();
  const screens = params.permittedScreens;

  // 1) 인사 / 도움말
  if (/^(안녕|하이|hello|hi|도움말|help|기능|\?)$/i.test(lower)) {
    return {
      content:
        `안녕하세요, **${params.userName}**님! DUKSAN Portal AI 어시스턴트입니다.\n\n` +
        `현재 **${screens.length}개**의 허용된 업무 화면과 연결되어 있으며 다음 기능을 도와드릴 수 있습니다:\n` +
        `• **업무 화면 찾기·바로 열기** (예: "생산실적 화면 찾아줘", "라이선스 대장 열어줘")\n` +
        `• **시트 고급 기능 안내** (예: "소계/집계 설정 방법", "엑셀 여러 행 붙여넣기", "화면 분할", "필터·검색")\n` +
        `• **내 접근 권한 화면 목록 확인** (예: "내가 볼 수 있는 메뉴 알려줘")\n\n` +
        `*(관리자가 [AI 엔진 설정]에서 Gemini / OpenAI / Claude / 사내 LLM 키를 연결하면 자유 대화·문서 초안 작성·데이터 분석 질의까지 확장됩니다.)*`,
      actions: [],
    };
  }

  // 2) 시트 기능 가이드 (소계/집계, 엑셀 붙여넣기/행추가, 화면분할, 검색/필터/초기화)
  if (/(소계|집계|그룹|부서별|워크센터별|피벗)/.test(lower)) {
    const std0008 = screens.find((s) => s.code.toUpperCase().includes("STDCOST_0008") || s.name.includes("생산 실적"));
    return {
      content:
        `**시트 소계 · 집계(화면 설정) 사용 방법**\n\n` +
        `1. 모든 시트 좌측 상단 순번 헤더의 **톱니바퀴(⚙)** 버튼 → **[소계 · 집계 화면설정]** 클릭\n` +
        `2. **보기 방식**에서 \`상세 + 그룹 소계\` 또는 \`그룹 집계 요약\`을 선택하고, 그룹 기준 컬럼(최대 3단계, 예: \`생산부서 → 워크센터\`)을 클릭합니다.\n` +
        `3. 자주 쓰는 구성은 이름을 입력해 **나만의 프리셋**으로 저장할 수 있습니다.\n` +
        (std0008
          ? `\n특히 **${std0008.name}** 화면 상단에는 [부서별 소계], [워크센터별 집계] 원클릭 전환 바가 기본 제공됩니다.`
          : ""),
      actions: std0008 ? [{ code: std0008.code, title: std0008.name }] : [],
    };
  }

  if (/(행추가|행 추가|붙여넣기|복사|엑셀|ctrl\+v|일괄\s*입력|일괄\s*등록)/.test(lower)) {
    return {
      content:
        `**행추가 및 엑셀 다중 행 붙여넣기(Ctrl+V) 방법**\n\n` +
        `1. 입력 가능한 시트에서 상단 **[+ 행추가]** 버튼 또는 좌상단 **⚙ → [행추가]**를 클릭하면 \`A\` 신규 입력 행이 생성됩니다.\n` +
        `2. 엑셀에서 여러 행·열 범위를 복사(\`Ctrl+C\`)한 뒤 시트의 첫 입력 셀에 커서를 두고 **\`Ctrl+V\`**를 누르세요.\n` +
        `3. 복사한 행 수만큼 자동으로 행이 늘어나며 값이 채워집니다. (엑셀 헤더 행을 함께 복사해도 자동 제외됩니다)\n` +
        `4. 빨간색 헤더로 표시된 **필수 입력 항목**을 확인한 뒤 **[일괄 저장]**(또는 **[저장]**)을 누르면 DB에 한 번에 반영됩니다.`,
      actions: [],
    };
  }

  if (/(분할|나누기|가로|세로|4분할)/.test(lower)) {
    return {
      content:
        `**시트 화면 분할(좌/우 · 상/하 · 4분할) 사용 방법**\n\n` +
        `• 시트 좌상단 **⚙ 버튼** → **화면분할(\`좌/우\`, \`상/하\`, \`4분할\`)**을 선택하세요.\n` +
        `• 분할선을 마우스로 드래그해 비율을 조절하더라도 컬럼 너비는 줄어들지 않고 독립 가로/세로 스크롤이 유지됩니다.\n` +
        `• 상단 바의 **[분할 해제]** 또는 **⚙ → [시트초기화]**로 원래 화면으로 돌아갑니다.`,
      actions: [],
    };
  }

  if (/(필터|정렬|검색|ctrl\+f|초기화|감사\s*컬럼|최초입력|최종수정)/.test(lower)) {
    return {
      content:
        `**시트 검색 · 필터 · 정렬 · 감사 컬럼 안내**\n\n` +
        `• **항목 검색**: \`Ctrl+F\` 또는 **⚙ → [검색]**으로 전체/특정 컬럼 내 일치 셀을 하이라이트 및 이동(\`Enter\`)합니다.\n` +
        `• **정렬 / 필터**: 컬럼 헤더 클릭 시 오름차순/내림차순 정렬, 헤더 우측 깔때기 아이콘 또는 **⚙ → [필터 · 정렬]**에서 엑셀식 다중 값 체크·조건 필터를 적용합니다.\n` +
        `• **감사 컬럼**: **⚙ → [감사컬럼 표시]**를 누르면 \`최초입력시간\`, \`최초 입력자\`, \`최종수정시간\`, \`최종수정자\` 4개 컬럼이 표시되며 엑셀(CSV) 다운로드 시 기본 포함됩니다.\n` +
        `• **시트초기화**: **⚙ → [시트초기화]** 클릭 시 컬럼 너비·순서·숨김·필터·정렬·분할이 모두 초기 상태로 복원됩니다.`,
      actions: [],
    };
  }

  // 3) 내 권한 전체 메뉴 조회
  if (/(내\s*권한|전체\s*메뉴|접근\s*가능|볼\s*수\s*있는|목록|메뉴\s*알려)/.test(lower)) {
    if (screens.length === 0) {
      return {
        content: `현재 **${params.userName}**님에게 할당된 업무 화면 정보를 찾지 못했습니다. 관리자에게 메뉴 권한을 확인해 주세요.`,
        actions: [],
      };
    }
    const preview = screens.slice(0, 12);
    const listText = preview.map((s) => `• **${s.name}** (\`${s.code}\`)`).join("\n");
    return {
      content:
        `**${params.userName}**님이 접근 가능한 화면은 총 **${screens.length}개**입니다:\n\n` +
        `${listText}` +
        (screens.length > 12 ? `\n\n*(외 ${screens.length - 12}개 화면 — 찾으시는 업무 키워드를 입력하시면 바로 연결해 드립니다.)*` : ""),
      actions: preview.slice(0, 4).map((s) => ({ code: s.code, title: s.name })),
    };
  }

  // 4) 현재 화면 안내
  if (/(현재\s*화면|이\s*화면|지금\s*화면)/.test(lower) && params.activeScreenTitle) {
    return {
      content:
        `현재 열려 있는 화면은 **${params.activeScreenTitle}** (\`${params.activeScreenCode || "HOME"}\`)입니다.\n\n` +
        `• 시트 좌상단 **⚙ 버튼**에서 검색(\`Ctrl+F\`), 필터·정렬, 화면분할, 소계·집계, 엑셀(CSV) 다운로드를 바로 사용할 수 있습니다.\n` +
        `• 다른 화면으로 이동하려면 업무 키워드(예: \`원가\`, \`라이선스\`, \`코드\`, \`권한\`)를 입력해 보세요.`,
      actions: [],
    };
  }

  // 5) 키워드 기반 사용자 허용 화면 매칭
  const tokens = lower
    .replace(/(화면|메뉴|프로그램|어디|열어줘|열어|찾아줘|찾아|보여줘|이동|가자|알려줘|\?)/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (tokens.length > 0 && screens.length > 0) {
    const scored = screens
      .map((s) => {
        const hay = `${s.name} ${s.code} ${s.category || ""}`.toLowerCase();
        let score = 0;
        for (const tk of tokens) {
          if (hay.includes(tk)) score += s.name.toLowerCase().includes(tk) ? 3 : 1;
        }
        return { screen: s, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    if (scored.length > 0) {
      const lines = scored.map((x) => `• **${x.screen.name}** (\`${x.screen.code}\`)`).join("\n");
      return {
        content:
          `"${q}" 관련하여 **${params.userName}**님의 권한 내에서 **${scored.length}개** 화면을 찾았습니다. 아래 버튼을 누르면 새 탭으로 바로 열립니다:\n\n` +
          lines,
        actions: scored.map((x) => ({ code: x.screen.code, title: x.screen.name })),
      };
    }
  }

  return {
    content:
      `현재 **포털 스마트 가이드(내장 모드)**로 동작 중입니다.\n\n` +
      `• 찾으시는 **화면명/업무 키워드**(예: \`생산실적\`, \`원가\`, \`라이선스\`, \`IP\`, \`시스템 코드\`)를 입력하시면 권한 내 화면을 바로 찾아드립니다.\n` +
      `• 시트 기능(\`소계/집계\`, \`엑셀 다중 붙여넣기\`, \`화면분할\`, \`필터/검색\`)도 질문해 보세요.\n` +
      `• 자유로운 생성형 AI 답변이 필요하면 관리자가 **[⚙ AI 엔진 설정]**에서 Gemini / OpenAI / Claude / 사내 Ollama API를 연결할 수 있습니다.`,
    actions: [],
  };
}
