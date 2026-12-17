"use client";

import React, { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import {
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Search,
  Settings2,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import {
  discoverAvailableGeminiModels,
  getAiEngineAdminConfig,
  saveAiEngineAdminConfig,
  testAiEngineAdminConfig,
  type AiEngineAdminConfigDto,
} from "@/app/actions/ai-chatbot";
import {
  AI_PROVIDER_LABELS,
  DEFAULT_OPEN_SYSTEM_PROMPT,
  validateApiBaseUrl,
  type AiProviderType,
} from "@/lib/ai-chatbot-utils";

const PROVIDER_DEFAULTS: Record<
  AiProviderType,
  { model: string; presets: string[]; baseUrlPlaceholder: string; keyHint: string }
> = {
  portal_assistant: {
    model: "duksan-smart-guide-v1",
    presets: ["duksan-smart-guide-v1"],
    baseUrlPlaceholder: "내장 모드는 별도 API URL이 필요 없습니다",
    keyHint: "외부 API 키 없이도 사용자별 허용 화면 안내 및 시트 기능 가이드가 즉시 동작합니다.",
  },
  gemini: {
    model: "gemini-3.5-flash-lite",
    presets: [
      "gemini-3.5-flash-lite",
      "gemini-flash-lite-latest",
      "gemini-3-flash-preview",
      "gemini-3.1-flash-lite",
    ],
    baseUrlPlaceholder: "https://generativelanguage.googleapis.com/v1beta (기본값)",
    keyHint: "Google AI Studio Gemini API Key 입력 (추천 모델: gemini-3.5-flash-lite, 약 1.2초 응답)",
  },
  openai: {
    model: "gpt-4o-mini",
    presets: ["gpt-4o-mini", "gpt-4o", "llama3.1:8b", "qwen2.5:7b"],
    baseUrlPlaceholder: "https://api.openai.com/v1 또는 사내 http://192.168.x.x:11434/v1",
    keyHint: "OpenAI API Key 입력 (사내 로컬 Ollama / vLLM 사용 시 API Key 없이 URL만 입력 가능)",
  },
  anthropic: {
    model: "claude-sonnet-4-20250514",
    presets: ["claude-sonnet-4-20250514", "claude-3-7-sonnet-latest", "claude-3-5-haiku-latest"],
    baseUrlPlaceholder: "https://api.anthropic.com/v1 (기본값)",
    keyHint: "Anthropic Console(console.anthropic.com) 선불 크레딧 충전 계정의 API Key (sk-ant-...)",
  },
};

export function AiEngineConfigModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [showCustomUrl, setShowCustomUrl] = useState(false);
  const [showKeyPlain, setShowKeyPlain] = useState(false);
  const [discoveringModels, setDiscoveringModels] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);

  const [provider, setProvider] = useState<AiProviderType>("portal_assistant");
  const [savedProvider, setSavedProvider] = useState<AiProviderType>("portal_assistant");
  const [modelName, setModelName] = useState("duksan-smart-guide-v1");
  const [apiBaseUrl, setApiBaseUrl] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [clearApiKey, setClearApiKey] = useState(false);
  const [maskedKey, setMaskedKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [dailyLimit, setDailyLimit] = useState(100);
  const [isEnabled, setIsEnabled] = useState(true);
  const [metaInfo, setMetaInfo] = useState<{ updatedBy: string | null; updatedAt: string | null }>({
    updatedBy: null,
    updatedAt: null,
  });

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    setSavedNotice(null);
    setApiKeyInput("");
    setClearApiKey(false);
    setDiscoveredModels([]);
    getAiEngineAdminConfig()
      .then((res) => {
        if (!res.success || !res.config) {
          setError(res.error || "설정을 불러오지 못했습니다.");
          return;
        }
        const c: AiEngineAdminConfigDto = res.config;
        setProvider(c.provider);
        setSavedProvider(c.provider);
        setModelName(c.modelName);
        setApiBaseUrl(c.apiBaseUrl);
        setShowCustomUrl(Boolean(c.apiBaseUrl) || c.provider === "openai");
        setHasKey(c.hasApiKey);
        setMaskedKey(c.maskedApiKey);
        setSystemPrompt(c.systemPrompt);
        setDailyLimit(c.dailyLimitPerUser);
        setIsEnabled(c.isEnabled);
        setMetaInfo({ updatedBy: c.updatedBy, updatedAt: c.updatedAt });
      })
      .finally(() => setLoading(false));
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const handleProviderChange = (next: AiProviderType) => {
    setProvider(next);
    setModelName(PROVIDER_DEFAULTS[next].model);
    if (next === "openai") {
      setShowCustomUrl(true);
    } else if (!apiBaseUrl.trim()) {
      setShowCustomUrl(false);
    }
  };

  const handleDiscoverGeminiModels = async () => {
    setError(null);
    setSavedNotice(null);
    setDiscoveringModels(true);
    try {
      const res = await discoverAvailableGeminiModels({
        apiKey: apiKeyInput,
        apiBaseUrl,
        clearApiKey,
      });
      if (!res.success) {
        setError(res.error || "사용 가능한 모델 조회에 실패했습니다.");
        return;
      }
      setDiscoveredModels(res.models);
      if (res.recommendedModel) {
        setModelName(res.recommendedModel);
        setSavedNotice(
          `현재 키에서 사용 가능한 모델 ${res.models.length}개를 찾았습니다! (${res.recommendedModel} 자동 선택됨)`
        );
      }
    } finally {
      setDiscoveringModels(false);
    }
  };

  const handleTestConnection = async () => {
    setError(null);
    setSavedNotice(null);
    if (provider !== "portal_assistant") {
      const urlCheck = validateApiBaseUrl(apiBaseUrl);
      if (!urlCheck.valid) {
        setError(urlCheck.error || "API Base URL 형식을 확인해 주세요.");
        setShowCustomUrl(true);
        return;
      }
    }
    setTesting(true);
    try {
      const res = await testAiEngineAdminConfig({
        provider,
        modelName,
        apiBaseUrl,
        apiKey: apiKeyInput,
        clearApiKey,
      });
      if (!res.success) {
        setError(res.error || "연결 테스트 실패");
      } else {
        setSavedNotice(`연결 테스트 성공: ${res.preview}`);
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);
    if (provider !== "portal_assistant") {
      const urlCheck = validateApiBaseUrl(apiBaseUrl);
      if (!urlCheck.valid) {
        setError(urlCheck.error || "API Base URL 형식을 확인해 주세요.");
        setShowCustomUrl(true);
        return;
      }
    }
    startTransition(async () => {
      const res = await saveAiEngineAdminConfig({
        provider,
        modelName,
        apiBaseUrl,
        apiKey: apiKeyInput,
        clearApiKey,
        systemPrompt,
        dailyLimitPerUser: dailyLimit,
        isEnabled,
      });
      if (!res.success) {
        setError(res.error || "저장 실패");
        return;
      }
      setSavedNotice("AI 챗봇 엔진 설정이 저장되었습니다.");
      onSaved?.();
      setTimeout(() => {
        onClose();
      }, 650);
    });
  };

  const hint = PROVIDER_DEFAULTS[provider];

  return createPortal(
    <div
      data-ds-sheet-portal="true"
      className="fixed inset-0 z-[10020] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden text-xs text-slate-800 flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="size-8 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center">
              <Settings2 className="size-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">AI 챗봇 엔진 · 한도 설정 (관리자)</h3>
              <p className="text-[11px] text-slate-500">
                권한이 허용된 사용자에게 제공할 AI 모델 및 일일 호출 한도를 관리합니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500">
            <Loader2 className="size-6 animate-spin text-violet-600" />
            <span>AI 엔진 설정을 불러오는 중...</span>
          </div>
        ) : (
          <form
            onSubmit={handleSave}
            autoComplete="off"
            className="flex-1 overflow-y-auto p-5 space-y-4"
          >
            {error && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                {error}
              </div>
            )}
            {savedNotice && (
              <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold flex items-center gap-1.5">
                <Check className="size-4" /> {savedNotice}
              </div>
            )}

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <div className="font-bold text-slate-900">AI 챗봇 서비스 활성화</div>
                <div className="text-[11px] text-slate-500">
                  비활성화하면 권한이 있는 사용자도 일시적으로 챗봇 응답이 중단됩니다.
                </div>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer font-bold">
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) => setIsEnabled(e.target.checked)}
                  className="size-4 accent-violet-600 cursor-pointer"
                />
                <span className={isEnabled ? "text-violet-700" : "text-slate-400"}>
                  {isEnabled ? "운영 중" : "중지됨"}
                </span>
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="block font-bold text-slate-700">AI 공급자 (Provider)</label>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(AI_PROVIDER_LABELS) as AiProviderType[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleProviderChange(p)}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${provider === p
                        ? "bg-violet-50 border-violet-600 ring-1 ring-violet-600 text-violet-950 font-bold"
                        : "bg-white border-slate-200 hover:border-slate-300 text-slate-700 font-semibold"
                      }`}
                  >
                    <div className="flex items-center gap-1.5">
                      {p === "portal_assistant" ? (
                        <Bot className="size-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Sparkles className="size-3.5 text-violet-600 shrink-0" />
                      )}
                      <span className="truncate">{AI_PROVIDER_LABELS[p]}</span>
                    </div>
                  </button>
                ))}
              </div>
              <p className="text-[10.5px] text-slate-500">{hint.keyHint}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1 gap-2">
                  <label className="block font-bold text-slate-700">모델명 (Model)</label>
                  {provider === "gemini" && (
                    <button
                      type="button"
                      disabled={discoveringModels || testing || isPending}
                      onClick={handleDiscoverGeminiModels}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10.5px] font-bold cursor-pointer disabled:opacity-50"
                      title="저장된 키(또는 입력한 키)로 실제 호출 가능한 Gemini 모델을 자동 검색합니다"
                    >
                      {discoveringModels ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Search className="size-3" />
                      )}
                      사용 가능 모델 자동 찾기
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  name="duksan_ai_model_identifier"
                  autoComplete="off"
                  data-1p-ignore="true"
                  data-lpignore="true"
                  spellCheck={false}
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  disabled={provider === "portal_assistant"}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-xs disabled:bg-slate-100"
                />
                {provider === "gemini" && discoveredModels.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1 mt-1.5">
                    <span className="text-[10px] font-bold text-emerald-700 mr-0.5">
                      검증된 모델:
                    </span>
                    {discoveredModels.map((dm) => (
                      <button
                        key={dm}
                        type="button"
                        onClick={() => setModelName(dm)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition ${
                          modelName === dm
                            ? "bg-emerald-600 text-white border-emerald-600 font-bold"
                            : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                        }`}
                      >
                        ✓ {dm}
                      </button>
                    ))}
                  </div>
                ) : (
                  provider !== "portal_assistant" &&
                  hint.presets.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                      <span className="text-[10px] text-slate-400 mr-0.5">추천 모델:</span>
                      {hint.presets.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setModelName(preset)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition ${
                            modelName === preset
                              ? "bg-violet-100 text-violet-800 border-violet-300 font-bold"
                              : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  )
                )}
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">1인당 일일 한도(회)</label>
                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(Number(e.target.value))}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-right"
                />
              </div>
            </div>

            {provider !== "portal_assistant" && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700 inline-flex items-center gap-1">
                      <KeyRound className="size-3.5 text-violet-600" />
                      API Key
                    </label>
                    {hasKey && !clearApiKey && (
                      <span
                        className={`text-[10.5px] font-mono px-2 py-0.5 rounded border ${
                          provider === savedProvider
                            ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                            : "text-amber-800 bg-amber-50 border-amber-200"
                        }`}
                      >
                        {provider === savedProvider
                          ? `저장됨: ${maskedKey}`
                          : `기존(${AI_PROVIDER_LABELS[savedProvider].split(" ")[0]}) 키: ${maskedKey} → 새 키 입력 필요`}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        name="duksan_ai_token_value"
                        autoComplete="off"
                        data-1p-ignore="true"
                        data-lpignore="true"
                        spellCheck={false}
                        value={apiKeyInput}
                        onChange={(e) => {
                          setApiKeyInput(e.target.value);
                          if (e.target.value) setClearApiKey(false);
                        }}
                        style={
                          !showKeyPlain && apiKeyInput
                            ? ({ WebkitTextSecurity: "disc" } as React.CSSProperties)
                            : undefined
                        }
                        placeholder={
                          hasKey && provider === savedProvider
                            ? "변경할 때만 새 API Key 입력 (비워두면 기존 키 유지)"
                            : "API Key 붙여넣기 (예: AQ.... / AIza... / sk-...)"
                        }
                        className="w-full h-8 pl-2.5 pr-8 rounded-lg border border-slate-300 font-mono text-xs"
                      />
                      {apiKeyInput && (
                        <button
                          type="button"
                          onClick={() => setShowKeyPlain((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                          title={showKeyPlain ? "키 숨기기" : "키 표시"}
                        >
                          {showKeyPlain ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                        </button>
                      )}
                    </div>
                    {hasKey && (
                      <button
                        type="button"
                        onClick={() => {
                          setClearApiKey((v) => !v);
                          setApiKeyInput("");
                        }}
                        className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer shrink-0 ${
                          clearApiKey
                            ? "bg-rose-600 text-white border-rose-600"
                            : "bg-white text-rose-600 border-rose-200 hover:bg-rose-50"
                        }`}
                      >
                        {clearApiKey ? "삭제 예약됨" : "키 삭제"}
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCustomUrl((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-left cursor-pointer hover:text-violet-700"
                    >
                      {showCustomUrl ? (
                        <ChevronDown className="size-3.5 shrink-0 text-slate-500" />
                      ) : (
                        <ChevronRight className="size-3.5 shrink-0 text-slate-500" />
                      )}
                      <span className="font-bold text-slate-700 whitespace-nowrap">
                        커스텀 API Base URL
                      </span>
                      <span className="font-normal text-[11px] text-slate-500">
                        (사내 Ollama·프록시 전용 — 클라우드는 비워두세요)
                      </span>
                    </button>
                    {apiBaseUrl.trim() && (
                      <button
                        type="button"
                        onClick={() => setApiBaseUrl("")}
                        className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer shrink-0"
                      >
                        비우기
                      </button>
                    )}
                  </div>

                  {showCustomUrl && (
                    <div className="mt-2">
                      <input
                        type="text"
                        name="duksan_ai_custom_endpoint_url"
                        autoComplete="off"
                        spellCheck={false}
                        value={apiBaseUrl}
                        onChange={(e) => setApiBaseUrl(e.target.value)}
                        placeholder={hint.baseUrlPlaceholder}
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                      />
                      <p className="text-[10.5px] text-slate-500 mt-1">
                        ※ 키 이름(예: <code>my-api-key</code>)이 아니라 <code>https://...</code> 형태의 서버 주소만 입력해야 합니다. 일반 클라우드 API는 비워두면 공식 주소로 자동 연결됩니다.
                      </p>
                    </div>
                  )}
                </div>
              </>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-bold text-slate-700">시스템 지침 (System Prompt)</label>
                <button
                  type="button"
                  onClick={() => setSystemPrompt(DEFAULT_OPEN_SYSTEM_PROMPT)}
                  className="text-[10.5px] font-semibold text-violet-700 hover:underline cursor-pointer"
                >
                  범용 자유 AI 기본 지침 불러오기
                </button>
              </div>
              <textarea
                rows={4}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                className="w-full p-2.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-violet-500"
              />
            </div>

            {metaInfo.updatedAt && (
              <div className="text-[10.5px] text-slate-400">
                최근 수정: {metaInfo.updatedAt.slice(0, 19).replace("T", " ")} ({metaInfo.updatedBy || "-"})
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={testing || isPending}
                onClick={handleTestConnection}
                className="h-8 px-3 rounded-lg border border-violet-300 bg-violet-50 hover:bg-violet-100 disabled:opacity-50 font-bold text-violet-800 cursor-pointer inline-flex items-center gap-1.5"
              >
                {testing ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Zap className="size-3.5 text-violet-600" />
                )}
                연결 테스트
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-700 cursor-pointer"
                >
                  닫기
                </button>
                <button
                  type="submit"
                  disabled={isPending || testing}
                  className="h-8 px-4 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
                >
                  {isPending && <Loader2 className="size-3.5 animate-spin" />}
                  저장하기
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}

