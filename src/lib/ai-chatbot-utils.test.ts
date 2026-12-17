import { describe, expect, it } from "vitest";
import {
  buildDynamicSystemPrompt,
  buildLocalPortalAssistantReply,
  DEFAULT_OPEN_SYSTEM_PROMPT,
  formatLlmApiError,
  isPortalRelatedQuery,
  LEGACY_RESTRICTIVE_SYSTEM_PROMPT,
  maskApiKey,
  normalizeChatHistory,
  parseAiResponseActions,
  sanitizeModelName,
  upgradeLegacySystemPrompt,
  validateApiBaseUrl,
  type PermittedScreenSummary,
} from "./ai-chatbot-utils";

const SAMPLE_SCREENS: PermittedScreenSummary[] = [
  { code: "STDCOST_0008", name: "ERP 생산 실적 조회", category: "표준원가 > 실적관리" },
  { code: "IT_0003", name: "SW 라이선스 · 구매 · 계정 관리", category: "전산관리 > 자산대장" },
  { code: "P_NOTICE_01", name: "공지사항_duksan", category: "공통" },
];

describe("ai-chatbot-utils", () => {
  describe("maskApiKey", () => {
    it("빈 키는 빈 문자열을 반환하고 짧은 키와 긴 키를 안전하게 마스킹한다", () => {
      expect(maskApiKey("")).toBe("");
      expect(maskApiKey(null)).toBe("");
      expect(maskApiKey("short12")).toBe("••••••••");
      expect(maskApiKey("sk-proj-1234567890abcd")).toBe("sk-p••••••••abcd");
    });
  });

  describe("validateApiBaseUrl", () => {
    it("빈 값은 공식 기본 URL 사용을 위해 valid: true 및 빈 문자열을 반환한다", () => {
      expect(validateApiBaseUrl("")).toEqual({ valid: true, normalized: "" });
      expect(validateApiBaseUrl("   ")).toEqual({ valid: true, normalized: "" });
    });

    it("키 이름이나 잘못된 문자열(예: aiadmin-api-key)은 valid: false로 차단한다", () => {
      const res = validateApiBaseUrl("aiadmin-api-key");
      expect(res.valid).toBe(false);
      expect(res.normalized).toBe("");
    });

    it("정상 http/https URL은 허용하고 끝의 /messages 및 /chat/completions 경로를 자동 정규화한다", () => {
      expect(validateApiBaseUrl("https://api.anthropic.com/v1/messages/")).toEqual({
        valid: true,
        normalized: "https://api.anthropic.com/v1",
      });
      expect(validateApiBaseUrl("http://192.168.0.10:11434/v1/chat/completions")).toEqual({
        valid: true,
        normalized: "http://192.168.0.10:11434/v1",
      });
    });
  });

  describe("normalizeChatHistory", () => {
    it("선행 assistant를 제거하고 연속된 동일 role을 병합하며 마지막 미응답 user를 제거한다", () => {
      const normalized = normalizeChatHistory([
        { role: "assistant", content: "이전 안내" },
        { role: "user", content: "첫 질문" },
        { role: "user", content: "추가 질문" },
        { role: "assistant", content: "답변 1" },
        { role: "user", content: "응답 전 실패했던 질문" },
      ]);
      expect(normalized).toEqual([
        { role: "user", content: "첫 질문\n\n추가 질문" },
        { role: "assistant", content: "답변 1" },
      ]);
    });
  });

  describe("sanitizeModelName & formatLlmApiError", () => {
    it("브라우저 자동완성으로 들어간 키 이름(aiadmin-api-key)을 공급자 기본 모델명으로 자동 복구한다", () => {
      expect(sanitizeModelName("anthropic", "aiadmin-api-key")).toBe(
        "claude-sonnet-4-20250514"
      );
      expect(sanitizeModelName("gemini", "aiadmin-api-key")).toBe("gemini-3.5-flash-lite");
      expect(sanitizeModelName("anthropic", "claude-3-5-haiku-latest")).toBe(
        "claude-3-5-haiku-latest"
      );
    });

    it("Anthropic 크레딧 잔액 부족 오류를 친절한 한국어 안내로 변환한다", () => {
      const msg = formatLlmApiError(
        "anthropic",
        400,
        JSON.stringify({
          type: "error",
          error: {
            type: "invalid_request_error",
            message:
              "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.",
          },
        })
      );
      expect(msg).toContain("선불 크레딧 잔액이 부족");
      expect(msg).toContain("console.anthropic.com");
    });
  });

  describe("parseAiResponseActions (사용자별 허용 메뉴 RBAC 검증)", () => {
    it("허용된 화면 코드만 액션 링크로 추출하고 권한이 없는 화면 코드는 제거한다", () => {
      const raw =
        "생산 실적은 [[OPEN:stdcost_0008:ERP 생산 실적 조회]]에서 확인하세요. " +
        "관리자 전용 [[OPEN:ADM_USERS:사용자 계정 관리]]는 권한이 없습니다.";

      const { cleanText, actions } = parseAiResponseActions(raw, SAMPLE_SCREENS);

      expect(actions).toEqual([
        { code: "STDCOST_0008", title: "ERP 생산 실적 조회" },
      ]);
      expect(cleanText).toContain("[ERP 생산 실적 조회]");
      expect(cleanText).not.toContain("ADM_USERS");
      expect(cleanText).not.toContain("[사용자 계정 관리]");
    });

    it("동일 화면 코드가 여러 번 등장해도 중복 없이 1개 액션만 반환한다", () => {
      const raw = "[[OPEN:IT_0003]] 및 [[OPEN:IT_0003:라이선스 관리]] 참고";
      const { actions } = parseAiResponseActions(raw, SAMPLE_SCREENS);
      expect(actions).toHaveLength(1);
      expect(actions[0].code).toBe("IT_0003");
    });
  });

  describe("buildLocalPortalAssistantReply", () => {
    it("사용자가 권한을 가진 화면 범위 내에서만 키워드 검색 결과와 바로 열기 액션을 반환한다", () => {
      const res = buildLocalPortalAssistantReply({
        message: "라이선스 화면 찾아줘",
        userName: "홍길동",
        permittedScreens: SAMPLE_SCREENS,
      });

      expect(res.content).toContain("SW 라이선스");
      expect(res.actions).toEqual([
        { code: "IT_0003", title: "SW 라이선스 · 구매 · 계정 관리" },
      ]);
    });

    it("시트 소계·집계 질문 시 가이드와 허용된 STDCOST_0008 바로가기 액션을 함께 안내한다", () => {
      const res = buildLocalPortalAssistantReply({
        message: "부서별 소계 집계 설정 방법 알려줘",
        userName: "홍길동",
        permittedScreens: SAMPLE_SCREENS,
      });

      expect(res.content).toContain("소계 · 집계");
      expect(res.actions).toEqual([
        { code: "STDCOST_0008", title: "ERP 생산 실적 조회" },
      ]);
    });

    it("STDCOST_0008 권한이 없는 사용자에게는 소계 안내 시 해당 화면 바로가기 버튼을 노출하지 않는다", () => {
      const res = buildLocalPortalAssistantReply({
        message: "소계 설정 방법",
        userName: "김사원",
        permittedScreens: [{ code: "P_NOTICE_01", name: "공지사항_duksan" }],
      });

      expect(res.content).toContain("소계 · 집계");
      expect(res.actions).toEqual([]);
    });
  });

  describe("범용 자유 대화 모드 동적 시스템 프롬프트 (buildDynamicSystemPrompt)", () => {
    it("기존의 제한적인 기본 프롬프트를 범용 자유 AI 프롬프트로 자동 업그레이드한다", () => {
      expect(upgradeLegacySystemPrompt(LEGACY_RESTRICTIVE_SYSTEM_PROMPT)).toBe(
        DEFAULT_OPEN_SYSTEM_PROMPT
      );
      expect(upgradeLegacySystemPrompt("관리자 커스텀 지침")).toBe("관리자 커스텀 지침");
    });

    it("일반 메일 작성·코딩·지식 질의 시에는 불필요한 포털 메뉴 목록을 주입하지 않고 자유 모드로 응답하게 한다", () => {
      expect(isPortalRelatedQuery("영문 거래처 문의 메일 답장 초안 작성해줘")).toBe(false);

      const prompt = buildDynamicSystemPrompt({
        baseSystemPrompt: LEGACY_RESTRICTIVE_SYSTEM_PROMPT,
        mode: "writing",
        customUserInstruction: "항상 정중한 제약/화학 비즈니스 톤을 유지해줘",
        userName: "박용현",
        userMessage: "영문 거래처 문의 메일 답장 초안 작성해줘",
        permittedScreens: SAMPLE_SCREENS,
      });

      expect(prompt).toContain("범용 AI 파트너");
      expect(prompt).toContain("메일·문서·번역");
      expect(prompt).toContain("정중한 제약/화학 비즈니스 톤");
      expect(prompt).not.toContain("STDCOST_0008");
    });

    it("자유 대화 모드에서도 포털 화면이나 시트 기능을 물어보면 허용 메뉴 컨텍스트를 자동 연결한다", () => {
      expect(isPortalRelatedQuery("생산 실적 화면 열어줘")).toBe(true);

      const prompt = buildDynamicSystemPrompt({
        baseSystemPrompt: DEFAULT_OPEN_SYSTEM_PROMPT,
        mode: "free",
        userName: "박용현",
        userMessage: "생산 실적 화면 열어줘",
        permittedScreens: SAMPLE_SCREENS,
      });

      expect(prompt).toContain("STDCOST_0008");
      expect(prompt).toContain("[[OPEN:화면코드:화면명]]");
    });
  });
});

