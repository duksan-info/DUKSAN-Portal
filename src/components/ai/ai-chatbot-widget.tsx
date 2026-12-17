"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bot,
  Check,
  Code2,
  Compass,
  Copy,
  Loader2,
  Maximize2,
  Minimize2,
  PenLine,
  RotateCcw,
  Send,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import {
  clearMyAiChatbotHistory,
  getMyAiChatbotStatus,
  sendAiChatbotMessage,
} from "@/app/actions/ai-chatbot";
import {
  AI_CHAT_MODE_INFO,
  AI_CREATIVITY_INFO,
  type AiChatMessageDto,
  type AiChatMode,
  type AiCreativityLevel,
  type AiProviderType,
  type PermittedScreenSummary,
} from "@/lib/ai-chatbot-utils";
import { AiEngineConfigModal } from "./ai-engine-config-modal";

export const OPEN_AI_CHATBOT_EVENT = "duksan-open-ai-chatbot";

const STORAGE_MODE_KEY = "duksan_ai_chat_mode";
const STORAGE_CREATIVITY_KEY = "duksan_ai_creativity";
const STORAGE_CUSTOM_INSTRUCTION_KEY = "duksan_ai_user_instruction";

export function triggerOpenAiChatbot() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_AI_CHATBOT_EVENT));
}

function renderInlineSpans(line: string): React.ReactNode {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-bold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-200/75 font-mono text-[11px] text-indigo-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function CodeBlockSnippet({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div className="my-2 rounded-xl overflow-hidden border border-slate-700 bg-slate-900 text-slate-100 shadow-xs">
      <div className="px-3 py-1.5 bg-slate-800/90 border-b border-slate-700 flex items-center justify-between text-[10.5px]">
        <span className="font-mono font-semibold text-slate-300 uppercase">
          {lang || "code"}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-700/80 hover:bg-slate-600 text-slate-100 font-semibold cursor-pointer transition"
        >
          {copied ? (
            <>
              <Check className="size-3 text-emerald-400" />
              <span className="text-emerald-300">복사됨</span>
            </>
          ) : (
            <>
              <Copy className="size-3" />
              <span>코드 복사</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto font-mono text-[11.5px] leading-relaxed whitespace-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderRichMarkdown(text: string): React.ReactNode {
  const segments: Array<{ type: "text" | "code"; content: string; lang?: string }> = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ type: "text", content: text.slice(lastIdx, match.index) });
    }
    segments.push({
      type: "code",
      lang: (match[1] || "").trim(),
      content: (match[2] || "").replace(/\n$/, ""),
    });
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) {
    segments.push({ type: "text", content: text.slice(lastIdx) });
  }

  return segments.map((seg, sIdx) => {
    if (seg.type === "code") {
      return <CodeBlockSnippet key={sIdx} lang={seg.lang || ""} code={seg.content} />;
    }

    const lines = seg.content.split("\n");
    return (
      <React.Fragment key={sIdx}>
        {lines.map((line, lIdx) => {
          const trimmed = line.trim();
          if (/^---+$/.test(trimmed)) {
            return <hr key={lIdx} className="my-2 border-slate-200" />;
          }
          if (line.startsWith("### ")) {
            return (
              <div key={lIdx} className="font-extrabold text-slate-900 mt-2 mb-0.5 text-[12.5px]">
                {renderInlineSpans(line.slice(4))}
              </div>
            );
          }
          if (line.startsWith("## ") || line.startsWith("# ")) {
            const headingText = line.replace(/^#{1,2}\s+/, "");
            return (
              <div key={lIdx} className="font-extrabold text-slate-900 mt-2.5 mb-1 text-[13px]">
                {renderInlineSpans(headingText)}
              </div>
            );
          }
          if (line.startsWith("> ")) {
            return (
              <blockquote
                key={lIdx}
                className="my-1 pl-2.5 border-l-2 border-violet-400 text-slate-600 italic"
              >
                {renderInlineSpans(line.slice(2))}
              </blockquote>
            );
          }
          return (
            <React.Fragment key={lIdx}>
              {renderInlineSpans(line)}
              {lIdx < lines.length - 1 && <br />}
            </React.Fragment>
          );
        })}
      </React.Fragment>
    );
  });
}

const MODE_ICONS: Record<AiChatMode, React.ComponentType<{ className?: string }>> = {
  free: Sparkles,
  writing: PenLine,
  coding: Code2,
  portal: Compass,
};

export function AiChatbotWidget({
  initialAllowed = false,
  userName = "사용자",
  activeScreenCode,
  activeScreenTitle,
  permittedScreens = [],
  onOpenScreen,
  isMobile = false,
}: {
  initialAllowed?: boolean;
  userName?: string;
  activeScreenCode?: string;
  activeScreenTitle?: string;
  permittedScreens?: PermittedScreenSummary[];
  onOpenScreen?: (code: string, title: string) => void;
  isMobile?: boolean;
}) {
  const [allowed, setAllowed] = useState<boolean>(initialAllowed);
  const [isManager, setIsManager] = useState<boolean>(false);
  const [open, setOpen] = useState<boolean>(false);
  const [expanded, setExpanded] = useState<boolean>(false);
  const [provider, setProvider] = useState<AiProviderType>("portal_assistant");
  const [providerLabel, setProviderLabel] = useState<string>("AI 어시스턴트");
  const [modelName, setModelName] = useState<string>("");
  const [dailyLimit, setDailyLimit] = useState<number>(100);
  const [usedToday, setUsedToday] = useState<number>(0);
  const [messages, setMessages] = useState<AiChatMessageDto[]>([]);
  const [input, setInput] = useState<string>("");
  const [sending, setSending] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [configModalOpen, setConfigModalOpen] = useState<boolean>(false);

  // 사용자 자유도 옵션: 대화 모드 · 창의성(Temperature) · 나만의 개인 지침
  const [chatMode, setChatMode] = useState<AiChatMode>("free");
  const [creativity, setCreativity] = useState<AiCreativityLevel>("balanced");
  const [customInstruction, setCustomInstruction] = useState<string>("");
  const [showPersonaBox, setShowPersonaBox] = useState<boolean>(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const savedMode = localStorage.getItem(STORAGE_MODE_KEY) as AiChatMode | null;
      if (savedMode && ["free", "writing", "coding", "portal"].includes(savedMode)) {
        setChatMode(savedMode);
      }
      const savedCr = localStorage.getItem(STORAGE_CREATIVITY_KEY) as AiCreativityLevel | null;
      if (savedCr && ["precise", "balanced", "creative"].includes(savedCr)) {
        setCreativity(savedCr);
      }
      const savedInst = localStorage.getItem(STORAGE_CUSTOM_INSTRUCTION_KEY);
      if (savedInst) setCustomInstruction(savedInst);
    } catch {}
  }, []);

  const handleSelectMode = (nextMode: AiChatMode) => {
    setChatMode(nextMode);
    try {
      localStorage.setItem(STORAGE_MODE_KEY, nextMode);
    } catch {}
  };

  const handleSelectCreativity = (nextCr: AiCreativityLevel) => {
    setCreativity(nextCr);
    try {
      localStorage.setItem(STORAGE_CREATIVITY_KEY, nextCr);
    } catch {}
  };

  const handleChangeCustomInstruction = (val: string) => {
    const sliced = val.slice(0, 600);
    setCustomInstruction(sliced);
    try {
      localStorage.setItem(STORAGE_CUSTOM_INSTRUCTION_KEY, sliced);
    } catch {}
  };

  const syncStatus = useCallback(async () => {
    try {
      const res = await getMyAiChatbotStatus(permittedScreens);
      setAllowed(res.allowed);
      setIsManager(res.isManager);
      if (res.allowed) {
        setProvider(res.provider);
        setProviderLabel(res.providerLabel);
        setModelName(res.modelName);
        setDailyLimit(res.dailyLimit);
        setUsedToday(res.usedToday);
        setMessages(res.history);
      }
    } catch {
      // 권한 확인 실패 시 안전하게 미노출 유지
    }
  }, [permittedScreens]);

  useEffect(() => {
    syncStatus();
  }, [syncStatus]);

  useEffect(() => {
    const onOpenReq = () => {
      if (allowed) {
        setOpen(true);
        setTimeout(() => inputRef.current?.focus(), 60);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "a") {
        if (allowed) {
          e.preventDefault();
          setOpen((prev) => !prev);
        }
      }
    };
    window.addEventListener(OPEN_AI_CHATBOT_EVENT, onOpenReq);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener(OPEN_AI_CHATBOT_EVENT, onOpenReq);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [allowed]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [open, messages.length, sending]);

  // 권한이 없는 사용자에게는 위젯과 런처를 전혀 렌더링하지 않음
  if (!allowed) {
    return null;
  }

  const isExternalLlm = provider !== "portal_assistant";
  const effectiveMode: AiChatMode = isExternalLlm ? chatMode : "portal";
  const activeModeInfo = AI_CHAT_MODE_INFO[effectiveMode];

  const handleSend = async (presetText?: string, isRetry: boolean = false) => {
    const text = (presetText ?? input).trim();
    if (!text || sending) return;

    setErrorMsg(null);
    setLastFailedPrompt(null);
    if (!presetText && !isRetry) setInput("");

    if (!isRetry) {
      const optimisticUser: AiChatMessageDto = {
        id: `tmp-${Date.now()}`,
        role: "user",
        content: text,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);
    }
    setSending(true);

    try {
      const res = await sendAiChatbotMessage({
        message: text,
        mode: effectiveMode,
        creativity,
        customInstruction,
        activeScreenCode,
        activeScreenTitle,
        permittedScreens,
      });

      if (!res.success) {
        if (res.allowed === false) {
          setAllowed(false);
          setOpen(false);
          return;
        }
        setLastFailedPrompt(text);
        setErrorMsg(res.error || "응답을 불러오지 못했습니다.");
        return;
      }

      if (typeof res.usedToday === "number") {
        setUsedToday(res.usedToday);
      }
      if (res.reply) {
        setMessages((prev) => [...prev, res.reply!]);
      }
    } catch (err) {
      setLastFailedPrompt(text);
      setErrorMsg(err instanceof Error ? err.message : "네트워크 오류가 발생했습니다.");
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    await clearMyAiChatbotHistory();
    setMessages([]);
    setErrorMsg(null);
    setLastFailedPrompt(null);
  };

  const handleCopyReply = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(id);
      setTimeout(() => setCopiedMsgId((prev) => (prev === id ? null : prev)), 1800);
    } catch {}
  };

  return (
    <>
      {/* 우측 하단 플로팅 AI 챗봇 버튼 (권한 허용 사용자에게만 노출) */}
      {!open && (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setTimeout(() => inputRef.current?.focus(), 60);
          }}
          className={`fixed z-40 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-extrabold shadow-xl border border-white/25 transition-all hover:scale-[1.03] active:scale-95 cursor-pointer ${
            isMobile ? "bottom-16 right-3.5" : "bottom-7 right-5"
          }`}
          title="DUKSAN AI 챗봇 열기 (Ctrl+Shift+A)"
        >
          <Sparkles className="size-4 text-amber-300 shrink-0" />
          <span>AI 챗봇</span>
        </button>
      )}

      {/* AI 챗봇 드로어 / 플로팅 워크스페이스 */}
      {open && (
        <div
          data-ds-sheet-portal="true"
          className={`fixed z-50 bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden transition-all ${
            isMobile
              ? "inset-x-2 bottom-16 top-14 rounded-2xl"
              : expanded
                ? "right-5 bottom-6 w-[680px] max-w-[calc(100vw-2.5rem)] h-[84vh] max-h-[840px] rounded-2xl"
                : "right-5 bottom-6 w-[430px] max-w-[calc(100vw-2rem)] h-[610px] max-h-[82vh] rounded-2xl"
          }`}
        >
          {/* Header */}
          <div className="px-4 py-2.5 bg-gradient-to-r from-violet-600 to-indigo-600 text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="size-7 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <Bot className="size-4 text-amber-200" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-extrabold text-xs tracking-tight whitespace-nowrap shrink-0">
                    DUKSAN AI 챗봇
                  </span>
                  <span
                    className="px-1.5 py-0.2 rounded bg-white/15 text-[10px] font-semibold truncate max-w-[130px]"
                    title={modelName ? `${providerLabel} (${modelName})` : providerLabel}
                  >
                    {providerLabel}
                  </span>
                </div>
                <div className="text-[10px] text-indigo-100 truncate">
                  {userName}님 · 오늘 {usedToday}/{dailyLimit}회
                  {modelName && isExternalLlm ? ` · ${modelName}` : ""}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {isManager && (
                <button
                  type="button"
                  onClick={() => setConfigModalOpen(true)}
                  className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 hover:text-white cursor-pointer"
                  title="AI 엔진 및 한도 설정 (관리자)"
                >
                  <Settings2 className="size-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleClear}
                className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 hover:text-white cursor-pointer"
                title="새 대화 시작 (대화 내역 초기화)"
              >
                <RotateCcw className="size-3.5" />
              </button>
              {!isMobile && (
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 hover:text-white cursor-pointer"
                  title={expanded ? "기본 크기" : "넓게 보기"}
                >
                  {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 hover:text-white cursor-pointer"
                title="닫기"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          {/* 자유 대화 모드 · 창의성(Temperature) · 나만의 맞춤 지침 컨트롤 바 */}
          {isExternalLlm && (
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 space-y-1.5 shrink-0">
              {/* 4가지 대화 모드 전환 탭 */}
              <div className="grid grid-cols-4 gap-1">
                {(["free", "writing", "coding", "portal"] as AiChatMode[]).map((mKey) => {
                  const Icon = MODE_ICONS[mKey];
                  const active = chatMode === mKey;
                  return (
                    <button
                      key={mKey}
                      type="button"
                      onClick={() => handleSelectMode(mKey)}
                      title={AI_CHAT_MODE_INFO[mKey].shortDesc}
                      className={`inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded-lg text-[10.5px] font-bold border transition cursor-pointer ${
                        active
                          ? "bg-violet-600 text-white border-violet-600 shadow-2xs"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <Icon className="size-3 shrink-0" />
                      <span className="truncate">{AI_CHAT_MODE_INFO[mKey].label}</span>
                    </button>
                  );
                })}
              </div>

              {/* 창의성(Temperature) 선택 & 개인 지침 토글 */}
              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <div className="flex items-center gap-1">
                  <span className="text-slate-500 font-semibold mr-0.5">성향:</span>
                  {(["precise", "balanced", "creative"] as AiCreativityLevel[]).map((cr) => {
                    const info = AI_CREATIVITY_INFO[cr];
                    const active = creativity === cr;
                    return (
                      <button
                        key={cr}
                        type="button"
                        onClick={() => handleSelectCreativity(cr)}
                        title={`${info.desc} (Temperature ${info.temperature})`}
                        className={`px-2 py-0.5 rounded-md font-semibold border transition cursor-pointer ${
                          active
                            ? "bg-indigo-100 text-indigo-800 border-indigo-300 font-bold"
                            : "bg-white text-slate-500 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {info.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setShowPersonaBox((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-semibold transition cursor-pointer ${
                    showPersonaBox || customInstruction.trim()
                      ? "bg-violet-50 text-violet-800 border-violet-300"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                  title="내가 원하는 답변 스타일·역할·언어 지침을 상시 적용합니다"
                >
                  <SlidersHorizontal className="size-3" />
                  <span>개인 지침</span>
                  {customInstruction.trim() && (
                    <span className="size-1.5 rounded-full bg-violet-600" />
                  )}
                </button>
              </div>

              {/* 접이식 개인 맞춤 지침 입력란 */}
              {showPersonaBox && (
                <div className="pt-1">
                  <textarea
                    rows={2}
                    value={customInstruction}
                    onChange={(e) => handleChangeCustomInstruction(e.target.value)}
                    placeholder="나만의 맞춤 지침 입력 (예: 영문 메일은 정중한 제약/화학 비즈니스 톤으로 작성해줘 / 항상 핵심 3줄 요약 후 상세 설명해줘)"
                    className="w-full p-2 rounded-lg border border-violet-300 bg-white text-[11px] text-slate-800 focus:outline-none focus:ring-1 focus:ring-violet-500 resize-none"
                  />
                  <div className="flex items-center justify-between text-[10px] text-slate-400 mt-0.5">
                    <span>입력한 지침은 내 브라우저에 자동 저장되어 모든 대화에 반영됩니다.</span>
                    {customInstruction && (
                      <button
                        type="button"
                        onClick={() => handleChangeCustomInstruction("")}
                        className="text-rose-600 hover:underline font-semibold cursor-pointer"
                      >
                        비우기
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 bg-slate-50/70 text-xs">
            {messages.length === 0 && (
              <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2.5">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <Sparkles className="size-4 text-violet-600" />
                  <span>안녕하세요, {userName}님! 무엇이든 자유롭게 요청해 보세요.</span>
                </div>
                <p className="text-[11.5px] text-slate-600 leading-relaxed">
                  {activeModeInfo.shortDesc}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {activeModeInfo.quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => handleSend(qp)}
                      className="px-2.5 py-1.5 rounded-lg border border-violet-200 bg-violet-50/70 hover:bg-violet-100 text-violet-800 text-[11px] font-semibold text-left transition cursor-pointer"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => {
              const isUser = m.role === "user";
              const isCopied = copiedMsgId === m.id;
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[92%] px-3.5 py-2.5 rounded-2xl leading-relaxed shadow-2xs ${
                      isUser
                        ? "bg-indigo-600 text-white rounded-br-sm whitespace-pre-wrap break-words"
                        : "bg-white text-slate-800 border border-slate-200/90 rounded-bl-sm break-words"
                    }`}
                  >
                    {isUser ? m.content : renderRichMarkdown(m.content)}
                  </div>

                  {!isUser && (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 max-w-[92%]">
                      <button
                        type="button"
                        onClick={() => handleCopyReply(m.id, m.content)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-800 border border-slate-200 text-[10.5px] font-semibold cursor-pointer transition"
                        title="답변 전체 복사"
                      >
                        {isCopied ? (
                          <>
                            <Check className="size-3 text-emerald-600" />
                            <span className="text-emerald-700">복사됨</span>
                          </>
                        ) : (
                          <>
                            <Copy className="size-3" />
                            <span>답변 복사</span>
                          </>
                        )}
                      </button>

                      {m.actions &&
                        m.actions.length > 0 &&
                        onOpenScreen &&
                        m.actions.map((act) => (
                          <button
                            key={act.code}
                            type="button"
                            onClick={() => onOpenScreen(act.code, act.title)}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10.5px] font-bold shadow-2xs cursor-pointer"
                          >
                            <span>{act.title} 열기</span>
                            <ArrowUpRight className="size-3" />
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}

            {sending && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-white border border-slate-200 w-fit text-slate-500 text-[11px]">
                <Loader2 className="size-3.5 animate-spin text-violet-600" />
                <span>답변을 작성하고 있습니다...</span>
              </div>
            )}

            {errorMsg && (
              <div className="px-3 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center justify-between gap-2">
                <span className="leading-relaxed">{errorMsg}</span>
                {lastFailedPrompt && !sending && (
                  <button
                    type="button"
                    onClick={() => handleSend(lastFailedPrompt, true)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-bold cursor-pointer transition"
                  >
                    <RotateCcw className="size-3" />
                    <span>다시 시도</span>
                  </button>
                )}
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Input Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-2.5 bg-white border-t border-slate-200 flex items-end gap-2 shrink-0"
          >
            <textarea
              ref={inputRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={activeModeInfo.placeholder}
              className="flex-1 max-h-36 min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-xs focus:outline-none focus:border-violet-500 resize-y"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="size-[42px] rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              title="전송 (Enter / 줄바꿈은 Shift+Enter)"
            >
              <Send className="size-4" />
            </button>
          </form>
        </div>
      )}

      <AiEngineConfigModal
        open={configModalOpen}
        onClose={() => setConfigModalOpen(false)}
        onSaved={syncStatus}
      />
    </>
  );
}
