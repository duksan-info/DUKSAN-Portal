"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Mail,
  RefreshCw,
  Send,
  PauseCircle,
  Ban,
  Sparkles,
  BookOpen,
  Settings,
  UserCheck,
  Search,
  CheckCircle2,
  AlertTriangle,
  Paperclip,
  Inbox,
  FolderInput,
  Plus,
  Trash2,
  FlaskConical,
  Clock,
  ShieldCheck,
  Building2,
  User,
  RotateCcw,
  Save,
  History,
  Database,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { useAdaptiveViewport } from "@/components/erp/adaptive";
import { showConfirm, showAlert } from "@/components/ui/confirm-modal";
import type {
  MailAccountDto,
  MailQueueItemDto,
  MailWorkflowStatus,
  ErpAssigneeOptionDto,
  MailActionLogDto,
} from "@/app/actions/common/ai-mail";
import type { MailKnowledgeRecord, MatchedErpProductItem } from "@/lib/mail-triage-rag";
import type { MailDraftTone } from "@/lib/ai-mail-llm";

async function callMailApi<T = any>(action: string, payload?: unknown): Promise<T> {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, 400));
      }
      const res = await fetch("/api/mail/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, payload }),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`서버 응답 지연 또는 재컴파일 중입니다 (HTTP ${res.status}). 잠시 후 다시 시도해 주세요.`);
      }
      const data = await res.json();
      return data as T;
    } catch (err: any) {
      lastErr = err instanceof Error ? err : new Error(String(err || "요청 오류"));
    }
  }
  throw lastErr || new Error("서버와 통신할 수 없습니다.");
}

type WorkspaceTab = "queue" | "rag" | "settings";
type StatusFilter = "PENDING" | "HOLD" | "SENT" | "DRAFT_SAVED" | "IGNORED" | "ALL";

const TONE_OPTIONS: Array<{ key: MailDraftTone; label: string; desc: string }> = [
  { key: "polite", label: "정중·표준", desc: "대외/타부서 표준 비즈니스 문체" },
  { key: "concise", label: "간결·실무", desc: "핵심 결론 위주 사내 협업 문체" },
  { key: "reviewing", label: "검토 후 회신", desc: "수신 확인 및 확인 후 회신 안내" },
  { key: "english", label: "영문 비즈니스", desc: "글로벌 파트너 응대 영문 초안" },
];

const KB_CATEGORIES = [
  "제품/규격",
  "품질/COA",
  "납기/발주",
  "회계/자산",
  "공용대표(duksan_info)",
  "IT/그룹웨어",
  "기타FAQ",
];

function formatDateTimeShort(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${d.toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })}`;
}

function getStatusBadge(status: MailWorkflowStatus) {
  switch (status) {
    case "PENDING":
      return { label: "승인대기", cls: "bg-amber-100 text-amber-800 border-amber-300" };
    case "HOLD":
      return { label: "보류", cls: "bg-purple-100 text-purple-800 border-purple-300" };
    case "SENT":
      return { label: "발송완료", cls: "bg-emerald-100 text-emerald-800 border-emerald-300" };
    case "DRAFT_SAVED":
      return { label: "다우임시저장", cls: "bg-sky-100 text-sky-800 border-sky-300" };
    case "IGNORED":
      return { label: "답장불필요", cls: "bg-slate-100 text-slate-600 border-slate-300" };
  }
}

function getAiCategoryBadge(cat: string, priority: string) {
  if (cat === "URGENT_INQUIRY" || priority === "HIGH") {
    return { label: "긴급 회신필요", cls: "bg-rose-50 text-rose-700 border-rose-200" };
  }
  if (cat === "AUTO_FILTERED") {
    return { label: "자동 필터링", cls: "bg-slate-100 text-slate-600 border-slate-200" };
  }
  if (cat === "FYI_CC") {
    return { label: "참조/공유(CC)", cls: "bg-blue-50 text-blue-700 border-blue-200" };
  }
  return { label: "회신 필요", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" };
}

export function AiMailApprovalScreen() {
  const { isMobile } = useAdaptiveViewport();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("queue");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [autoPollEnabled, setAutoPollEnabled] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    type: "info" | "success" | "error";
    text: string;
  } | null>(null);

  // 서버 데이터 상태
  const [currentUserId, setCurrentUserId] = useState("");
  const [currentUserName, setCurrentUserName] = useState("");
  const [isManager, setIsManager] = useState(false);
  const [accounts, setAccounts] = useState<MailAccountDto[]>([]);
  const [mails, setMails] = useState<MailQueueItemDto[]>([]);
  const [knowledgeList, setKnowledgeList] = useState<MailKnowledgeRecord[]>([]);
  const [assignees, setAssignees] = useState<ErpAssigneeOptionDto[]>([]);

  // 큐 필터 상태
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("PENDING");
  const [accountFilter, setAccountFilter] = useState<string>("ALL");
  const [onlyMyAssigned, setOnlyMyAssigned] = useState(false);
  const [onlyToday, setOnlyToday] = useState(false);
  const [hideSupersededThreads, setHideSupersededThreads] = useState(true);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [selectedMailId, setSelectedMailId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  // 선택된 메일 편집 상태
  const [editTo, setEditTo] = useState("");
  const [editCc, setEditCc] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editNote, setEditNote] = useState("");
  const [selectedTone, setSelectedTone] = useState<MailDraftTone>("polite");
  const [customAiPrompt, setCustomAiPrompt] = useState("");
  const [showOriginalHtml, setShowOriginalHtml] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [mailLogs, setMailLogs] = useState<MailActionLogDto[]>([]);
  const [showLogs, setShowLogs] = useState(false);

  // 지식베이스(RAG) 편집 상태
  const [kbSearch, setKbSearch] = useState("");
  const [editingKb, setEditingKb] = useState<{
    kbId?: string;
    category: string;
    title: string;
    keywords: string;
    questionPattern: string;
    answerGuide: string;
    isActive: boolean;
  }>({
    category: "제품/규격",
    title: "",
    keywords: "",
    questionPattern: "",
    answerGuide: "",
    isActive: true,
  });
  const [erpSearchQuery, setErpSearchQuery] = useState("");
  const [erpPreviewItems, setErpPreviewItems] = useState<MatchedErpProductItem[]>([]);
  const [erpSearching, setErpSearching] = useState(false);

  // 다우오피스 계정 설정 폼 상태
  const [accForm, setAccForm] = useState({
    accountId: "",
    accountName: "내 다우오피스 메일",
    emailAddress: "",
    accountType: "PERSONAL" as "PERSONAL" | "SHARED",
    allowedGroupCodes: "*",
    imapHost: "dsoffice.duksan.kr",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "dsoffice.duksan.kr",
    smtpPort: 25,
    smtpSecure: false,
    authUser: "",
    password: "",
    targetMailbox: "INBOX",
    draftsMailbox: "",
    sentMailbox: "",
    signatureText: "",
    syncLookbackDays: 3,
    autoGenerateDraft: true,
    isActive: true,
  });
  const [detectedFolders, setDetectedFolders] = useState<string[]>([]);
  const [testingConn, setTestingConn] = useState(false);

  const loadWorkspace = useCallback(async (preserveSelection = true) => {
    setLoading(true);
    try {
      const res = await callMailApi<{
        success: boolean;
        error?: string;
        currentUserId: string;
        currentUserName: string;
        isManager: boolean;
        accounts: MailAccountDto[];
        mails: MailQueueItemDto[];
        knowledgeList: MailKnowledgeRecord[];
        assignees: ErpAssigneeOptionDto[];
      }>("getWorkspace");
      if (res.success) {
        setCurrentUserId(res.currentUserId);
        setCurrentUserName(res.currentUserName);
        setIsManager(res.isManager);
        setAccounts(res.accounts);
        setMails(res.mails);
        setKnowledgeList(res.knowledgeList);
        setAssignees(res.assignees);

        if (!preserveSelection || !selectedMailId) {
          const firstPending =
            res.mails.find((m) => m.status === "PENDING" && m.isLatestInThread) ||
            res.mails[0] ||
            null;
          setSelectedMailId(firstPending ? firstPending.mailId : null);
        }
      } else if (res.error) {
        setBannerMessage({ type: "error", text: res.error });
      }
    } catch (err: any) {
      setBannerMessage({
        type: "error",
        text: err?.message || "메일 워크스페이스 데이터를 불러오지 못했습니다.",
      });
    } finally {
      setLoading(false);
    }
  }, [selectedMailId]);

  useEffect(() => {
    loadWorkspace(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 5분 주기 자동 동기화 폴링
  useEffect(() => {
    if (!autoPollEnabled) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/mail/auto-sync", { method: "POST" });
        if (res.ok) {
          await loadWorkspace(true);
        }
      } catch {}
    }, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [autoPollEnabled, loadWorkspace]);

  // 상태별 건수 집계
  const statusCounts = useMemo(() => {
    const base = mails.filter((m) => {
      if (accountFilter === "PERSONAL_ONLY" && m.accountType !== "PERSONAL") return false;
      if (accountFilter === "SHARED_ONLY" && m.accountType !== "SHARED") return false;
      if (
        accountFilter !== "ALL" &&
        accountFilter !== "PERSONAL_ONLY" &&
        accountFilter !== "SHARED_ONLY" &&
        m.accountId !== accountFilter
      ) {
        return false;
      }
      if (
        onlyMyAssigned &&
        (!m.assigneeUserId || m.assigneeUserId.toLowerCase() !== currentUserId.toLowerCase())
      ) {
        return false;
      }
      if (onlyToday) {
        const d = new Date(m.receivedAt);
        const now = new Date();
        if (
          d.getFullYear() !== now.getFullYear() ||
          d.getMonth() !== now.getMonth() ||
          d.getDate() !== now.getDate()
        ) {
          return false;
        }
      }
      return true;
    });

    return {
      PENDING: base.filter((m) => m.status === "PENDING" && (!hideSupersededThreads || m.isLatestInThread)).length,
      HOLD: base.filter((m) => m.status === "HOLD").length,
      SENT: base.filter((m) => m.status === "SENT").length,
      DRAFT_SAVED: base.filter((m) => m.status === "DRAFT_SAVED").length,
      IGNORED: base.filter((m) => m.status === "IGNORED").length,
      ALL: base.length,
    };
  }, [mails, accountFilter, onlyMyAssigned, onlyToday, currentUserId, hideSupersededThreads]);

  // 필터링된 메일 목록
  const filteredMails = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return mails.filter((m) => {
      if (statusFilter !== "ALL" && m.status !== statusFilter) return false;
      if (statusFilter === "PENDING" && hideSupersededThreads && !m.isLatestInThread) {
        return false;
      }
      if (accountFilter === "PERSONAL_ONLY" && m.accountType !== "PERSONAL") return false;
      if (accountFilter === "SHARED_ONLY" && m.accountType !== "SHARED") return false;
      if (
        accountFilter !== "ALL" &&
        accountFilter !== "PERSONAL_ONLY" &&
        accountFilter !== "SHARED_ONLY" &&
        m.accountId !== accountFilter
      ) {
        return false;
      }
      if (
        onlyMyAssigned &&
        (!m.assigneeUserId || m.assigneeUserId.toLowerCase() !== currentUserId.toLowerCase())
      ) {
        return false;
      }
      if (onlyToday) {
        const d = new Date(m.receivedAt);
        const now = new Date();
        if (
          d.getFullYear() !== now.getFullYear() ||
          d.getMonth() !== now.getMonth() ||
          d.getDate() !== now.getDate()
        ) {
          return false;
        }
      }
      if (kw) {
        const hay = `${m.subject} ${m.fromName} ${m.fromAddress} ${m.aiSummary} ${m.assigneeName || ""}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [
    mails,
    statusFilter,
    hideSupersededThreads,
    accountFilter,
    onlyMyAssigned,
    onlyToday,
    currentUserId,
    searchKeyword,
  ]);

  const selectedMail = useMemo(
    () => mails.find((m) => m.mailId === selectedMailId) || null,
    [mails, selectedMailId]
  );

  // 선택 메일 변경 시 우측 에디터 동기화
  useEffect(() => {
    if (!selectedMail) return;
    setEditTo(selectedMail.draftTo || selectedMail.fromAddress);
    setEditCc(selectedMail.draftCc || "");
    setEditSubject(selectedMail.draftSubject || `Re: ${selectedMail.subject}`);
    setEditBody(selectedMail.draftBody || "");
    setEditNote(selectedMail.reviewNote || "");
    setSelectedTone(selectedMail.draftTone || "polite");
    setCustomAiPrompt("");
    setShowOriginalHtml(false);
    setShowLogs(false);
    setMailLogs([]);
  }, [selectedMail]);

  // 본문 내 [확인 필요...] 미확정 태그 개수 감지
  const unresolvedPlaceholderCount = useMemo(() => {
    const matches = editBody.match(/\[확인\s*필요[^\]]*\]/g);
    return matches ? matches.length : 0;
  }, [editBody]);

  /* ==========================================================================
   * 액션 핸들러
   * ======================================================================== */

  const handleSyncNow = async () => {
    setSyncing(true);
    setBannerMessage(null);
    try {
      const res = await callMailApi<{ success: boolean; message: string }>("syncNow", {
        targetAccountId:
          accountFilter !== "ALL" &&
          accountFilter !== "PERSONAL_ONLY" &&
          accountFilter !== "SHARED_ONLY"
            ? accountFilter
            : undefined,
      });
      setBannerMessage({
        type: res.success ? "success" : "error",
        text: res.message,
      });
      if (res.success) {
        await loadWorkspace(true);
      }
    } catch (err: any) {
      setBannerMessage({
        type: "error",
        text: err?.message || "메일 동기화 요청 중 오류가 발생했습니다.",
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleLoadDemo = async () => {
    setSyncing(true);
    try {
      const res = await callMailApi<{ success: boolean; message: string }>("seedDemo");
      setBannerMessage({
        type: res.success ? "success" : "error",
        text: res.message,
      });
      if (res.success) {
        setStatusFilter("PENDING");
        await loadWorkspace(false);
      }
    } catch (err: any) {
      setBannerMessage({
        type: "error",
        text: err?.message || "데모 메일 생성 중 오류가 발생했습니다.",
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleRegenerateDraft = async (toneOverride?: MailDraftTone) => {
    if (!selectedMail) return;
    const targetTone = toneOverride || selectedTone;
    if (toneOverride) setSelectedTone(toneOverride);
    setRegenerating(true);
    try {
      const res = await callMailApi<{
        success: boolean;
        error?: string;
        draftBody?: string;
        aiSummary?: string;
        matchedRag?: any;
        providerUsed?: string;
      }>("regenerateDraft", {
        mailId: selectedMail.mailId,
        tone: targetTone,
        customInstruction: customAiPrompt.trim() || undefined,
      });

      if (res.success && res.draftBody !== undefined) {
        setEditBody(res.draftBody);
        setMails((prev) =>
          prev.map((m) =>
            m.mailId === selectedMail.mailId
              ? {
                  ...m,
                  draftBody: res.draftBody || "",
                  draftTone: targetTone,
                  aiSummary: res.aiSummary || m.aiSummary,
                  matchedRag: res.matchedRag || m.matchedRag,
                }
              : m
          )
        );
        setBannerMessage({
          type: "success",
          text: `AI 답장 초안을 '${TONE_OPTIONS.find((t) => t.key === targetTone)?.label}' 톤으로 재생성했습니다. (${res.providerUsed})`,
        });
      } else {
        await showAlert(res.error || "초안 재생성에 실패했습니다.", {
          title: "AI 초안 생성 오류",
          variant: "danger",
        });
      }
    } catch (err: any) {
      await showAlert(err?.message || "초안 재생성 중 통신 오류가 발생했습니다.", {
        title: "AI 초안 생성 오류",
        variant: "danger",
      });
    } finally {
      setRegenerating(false);
    }
  };

  const handleSaveEditsOnly = async () => {
    if (!selectedMail) return;
    setActionBusy(true);
    try {
      const res = await callMailApi<{ success: boolean; error?: string }>("saveEdits", {
        mailId: selectedMail.mailId,
        draftTo: editTo,
        draftCc: editCc,
        draftSubject: editSubject,
        draftBody: editBody,
        reviewNote: editNote,
      });
      if (res.success) {
        setMails((prev) =>
          prev.map((m) =>
            m.mailId === selectedMail.mailId
              ? {
                  ...m,
                  draftTo: editTo,
                  draftCc: editCc,
                  draftSubject: editSubject,
                  draftBody: editBody,
                  reviewNote: editNote,
                }
              : m
          )
        );
        setBannerMessage({ type: "success", text: "수정 중인 답장 초안과 메모를 포털에 저장했습니다." });
      } else {
        await showAlert(res.error || "저장 실패", { variant: "danger" });
      }
    } catch (err: any) {
      await showAlert(err?.message || "임시저장 중 오류가 발생했습니다.", { variant: "danger" });
    } finally {
      setActionBusy(false);
    }
  };

  const handleApproveAndSend = async () => {
    if (!selectedMail) return;

    if (unresolvedPlaceholderCount > 0) {
      const proceedWithPlaceholders = await showConfirm({
        title: "미확정 '[확인 필요]' 항목이 남아 있습니다",
        message: `답장 본문에 '[확인 필요: ...]' 표시가 ${unresolvedPlaceholderCount}곳 남아 있습니다.\n정말 이대로 발송하시겠습니까? (취소 후 본문을 수정하는 것을 권장합니다)`,
        confirmText: "그대로 발송",
        cancelText: "돌아가서 수정",
        variant: "warning",
      });
      if (!proceedWithPlaceholders) return;
    } else {
      const ok = await showConfirm({
        title: "답장 최종 확인 및 발송 (SMTP)",
        message: `받는사람: ${editTo}${editCc ? `\n참조(CC): ${editCc}` : ""}\n제목: ${editSubject}\n\n검토하신 내용으로 답장을 즉시 발송하시겠습니까?`,
        confirmText: "승인 및 발송",
        cancelText: "취소",
        variant: "primary",
      });
      if (!ok) return;
    }

    setActionBusy(true);
    try {
      const res = await callMailApi<{ success: boolean; message: string }>("approveAndSend", {
        mailId: selectedMail.mailId,
        draftTo: editTo,
        draftCc: editCc,
        draftSubject: editSubject,
        draftBody: editBody,
        reviewNote: editNote,
      });

      if (res.success) {
        setBannerMessage({ type: "success", text: res.message });
        await loadWorkspace(false);
        if (isMobile) setMobileDetailOpen(false);
      } else {
        await showAlert(res.message, { title: "메일 발송 실패", variant: "danger" });
      }
    } catch (err: any) {
      await showAlert(err?.message || "메일 발송 요청 중 오류가 발생했습니다.", {
        title: "메일 발송 실패",
        variant: "danger",
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveToDaouDrafts = async () => {
    if (!selectedMail) return;
    setActionBusy(true);
    try {
      const res = await callMailApi<{ success: boolean; message: string }>("saveDaouDraft", {
        mailId: selectedMail.mailId,
        draftTo: editTo,
        draftCc: editCc,
        draftSubject: editSubject,
        draftBody: editBody,
        reviewNote: editNote,
      });

      if (res.success) {
        setBannerMessage({ type: "success", text: res.message });
        await loadWorkspace(true);
      } else {
        await showAlert(res.message, { title: "임시보관함 저장 실패", variant: "danger" });
      }
    } catch (err: any) {
      await showAlert(err?.message || "다우오피스 임시보관함 저장 중 오류가 발생했습니다.", {
        title: "임시보관함 저장 실패",
        variant: "danger",
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleStatusChange = async (nextStatus: "PENDING" | "HOLD" | "IGNORED") => {
    if (!selectedMail) return;
    setActionBusy(true);
    try {
      const res = await callMailApi<{ success: boolean; error?: string }>("updateStatus", {
        mailId: selectedMail.mailId,
        status: nextStatus,
        reviewNote: editNote,
      });

      if (res.success) {
        const label =
          nextStatus === "HOLD"
            ? "보류(HOLD)"
            : nextStatus === "IGNORED"
            ? "답장 불필요(제외)"
            : "승인대기";
        setBannerMessage({ type: "info", text: `'${selectedMail.subject}' 메일을 [${label}] 상태로 전환했습니다.` });
        await loadWorkspace(false);
        if (isMobile) setMobileDetailOpen(false);
      } else {
        await showAlert(res.error || "상태 변경 실패", { variant: "danger" });
      }
    } catch (err: any) {
      await showAlert(err?.message || "상태 변경 요청 중 오류가 발생했습니다.", {
        title: "상태 변경 오류",
        variant: "danger",
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleAssignOwner = async (uid: string) => {
    if (!selectedMail) return;
    const found = assignees.find((a) => a.userId === uid);
    try {
      const res = await callMailApi<{ success: boolean; error?: string }>("assignOwner", {
        mailId: selectedMail.mailId,
        assigneeUserId: uid || null,
        assigneeName: found ? found.userName : uid || null,
      });
      if (res.success) {
        setMails((prev) =>
          prev.map((m) =>
            m.mailId === selectedMail.mailId
              ? {
                  ...m,
                  assigneeUserId: uid || null,
                  assigneeName: found ? found.userName : uid || null,
                }
              : m
          )
        );
        setBannerMessage({
          type: "info",
          text: uid ? `담당자를 '${found?.userName || uid}'님으로 지정했습니다.` : "담당자 지정을 해제했습니다.",
        });
      }
    } catch (err: any) {
      setBannerMessage({ type: "error", text: err?.message || "담당자 지정 중 오류가 발생했습니다." });
    }
  };

  const handleToggleLogs = async () => {
    if (!selectedMail) return;
    if (!showLogs) {
      try {
        const res = await callMailApi<{ success: boolean; logs: MailActionLogDto[] }>("getLogs", {
          mailId: selectedMail.mailId,
        });
        if (res.success) setMailLogs(res.logs);
      } catch {}
    }
    setShowLogs((v) => !v);
  };

  /* ==========================================================================
   * RAG 지식베이스 & 계정 설정 핸들러
   * ======================================================================== */

  const handleSaveKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await callMailApi<{ success: boolean; error?: string }>("saveKnowledge", editingKb);
      if (res.success) {
        setBannerMessage({ type: "success", text: "사내 FAQ · 표준 답변 가이드(RAG)가 저장되었습니다." });
        setEditingKb({
          category: "제품/규격",
          title: "",
          keywords: "",
          questionPattern: "",
          answerGuide: "",
          isActive: true,
        });
        await loadWorkspace(true);
      } else {
        await showAlert(res.error || "저장 실패", { variant: "danger" });
      }
    } catch (err: any) {
      await showAlert(err?.message || "저장 요청 중 오류가 발생했습니다.", { variant: "danger" });
    }
  };

  const handleDeleteKnowledge = async (kbId: string, title: string) => {
    const ok = await showConfirm({
      title: "FAQ 지식 항목 삭제",
      message: `'${title}' 항목을 삭제하시겠습니까?`,
      confirmText: "삭제",
      variant: "danger",
    });
    if (!ok) return;
    try {
      const res = await callMailApi<{ success: boolean; error?: string }>("deleteKnowledge", { kbId });
      if (res.success) {
        await loadWorkspace(true);
      } else {
        await showAlert(res.error || "삭제 권한이 없습니다.", { variant: "danger" });
      }
    } catch (err: any) {
      await showAlert(err?.message || "삭제 중 오류가 발생했습니다.", { variant: "danger" });
    }
  };

  const handleErpCatalogSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (erpSearchQuery.trim().length < 2) return;
    setErpSearching(true);
    try {
      const res = await callMailApi<{ success: boolean; items: MatchedErpProductItem[] }>(
        "previewErp",
        { keyword: erpSearchQuery }
      );
      setErpPreviewItems(res.items || []);
    } catch {
      setErpPreviewItems([]);
    } finally {
      setErpSearching(false);
    }
  };

  const handleTestAccountConnection = async () => {
    setTestingConn(true);
    try {
      const res = await callMailApi<{
        success: boolean;
        message: string;
        folders?: string[];
        detectedDrafts?: string | null;
        detectedSent?: string | null;
      }>("testConnection", {
        accountId: accForm.accountId || undefined,
        imapHost: accForm.imapHost,
        imapPort: accForm.imapPort,
        imapSecure: accForm.imapSecure,
        authUser: accForm.authUser || accForm.emailAddress,
        password: accForm.password || undefined,
      });

      if (res.success) {
        if (res.folders) setDetectedFolders(res.folders);
        setAccForm((prev) => ({
          ...prev,
          draftsMailbox: prev.draftsMailbox || res.detectedDrafts || "",
          sentMailbox: prev.sentMailbox || res.detectedSent || "",
        }));
        await showAlert(res.message, { title: "다우오피스 연결 성공", variant: "primary" });
      } else {
        await showAlert(res.message, { title: "연결 테스트 실패", variant: "danger" });
      }
    } catch (err: any) {
      await showAlert(err?.message || "연결 테스트 요청 중 오류가 발생했습니다.", {
        title: "연결 테스트 실패",
        variant: "danger",
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await callMailApi<{ success: boolean; accountId?: string; error?: string }>(
        "saveAccount",
        {
          ...accForm,
          accountId: accForm.accountId || undefined,
          authUser: accForm.authUser || accForm.emailAddress,
        }
      );
      if (res.success) {
        setBannerMessage({
          type: "success",
          text: "다우오피스 메일 계정이 암호화되어 저장되었습니다. 이제 [새 메일 동기화]를 실행할 수 있습니다.",
        });
        setAccForm((prev) => ({ ...prev, password: "" }));
        await loadWorkspace(true);
      } else {
        await showAlert(res.error || "계정 저장 오류", { variant: "danger" });
      }
    } catch (err: any) {
      await showAlert(err?.message || "계정 저장 중 오류가 발생했습니다.", { variant: "danger" });
    }
  };

  const handleEditExistingAccount = (acc: MailAccountDto) => {
    setAccForm({
      accountId: acc.accountId,
      accountName: acc.accountName,
      emailAddress: acc.emailAddress,
      accountType: acc.accountType,
      allowedGroupCodes: acc.allowedGroupCodes,
      imapHost: acc.imapHost,
      imapPort: acc.imapPort,
      imapSecure: acc.imapSecure,
      smtpHost: acc.smtpHost,
      smtpPort: acc.smtpPort,
      smtpSecure: acc.smtpSecure,
      authUser: acc.authUser,
      password: "",
      targetMailbox: acc.targetMailbox,
      draftsMailbox: acc.draftsMailbox,
      sentMailbox: acc.sentMailbox,
      signatureText: acc.signatureText,
      syncLookbackDays: acc.syncLookbackDays,
      autoGenerateDraft: acc.autoGenerateDraft,
      isActive: acc.isActive,
    });
  };

  const handleDeleteAccount = async (acc: MailAccountDto) => {
    const ok = await showConfirm({
      title: "메일 연동 계정 삭제",
      message: `'${acc.accountName} (${acc.emailAddress})' 연동 설정과 수집된 큐 데이터를 삭제하시겠습니까? (다우오피스 원본 메일은 삭제되지 않습니다)`,
      confirmText: "연동 해제",
      variant: "danger",
    });
    if (!ok) return;
    try {
      const res = await callMailApi<{ success: boolean; error?: string }>("deleteAccount", {
        accountId: acc.accountId,
      });
      if (res.success) {
        await loadWorkspace(false);
      } else {
        await showAlert(res.error || "삭제 실패", { variant: "danger" });
      }
    } catch (err: any) {
      await showAlert(err?.message || "연동 해제 중 오류가 발생했습니다.", { variant: "danger" });
    }
  };

  /* ==========================================================================
   * 렌더링
   * ======================================================================== */

  return (
    <div className="h-full flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {/* 1. 상단 헤더 & 모드 탭 바 */}
      <div className="bg-white border-b border-slate-200 px-3 md:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-mono text-[11px] font-bold">
              MAIL_0001
            </span>
            <h1 className="text-sm md:text-base font-extrabold text-slate-900 flex items-center gap-1.5">
              <Mail className="size-4 text-indigo-600" />
              <span>AI 메일 승인 · 자동 답장</span>
            </h1>
          </div>

          {/* 상단 서브 탭 */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab("queue")}
              className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === "queue"
                  ? "bg-white text-indigo-700 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Inbox className="size-3.5" />
              <span>승인 · 답장 큐</span>
              {statusCounts.PENDING > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px] font-extrabold">
                  {statusCounts.PENDING}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("rag")}
              className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === "rag"
                  ? "bg-white text-indigo-700 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <BookOpen className="size-3.5" />
              <span>FAQ · 제품 RAG ({knowledgeList.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === "settings"
                  ? "bg-white text-indigo-700 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Settings className="size-3.5" />
              <span>메일함 연동 ({accounts.length})</span>
            </button>
          </div>
        </div>

        {/* 우측 동기화 & 데모 버튼 */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoPollEnabled}
              onChange={(e) => setAutoPollEnabled(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <Clock className="size-3 text-indigo-600" />
            <span>자동수집(5분)</span>
          </label>

          {accounts.length === 0 && (
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={syncing}
              className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              title="다우오피스 비밀번호 입력 전이라도 실전 업무 시나리오 5건으로 전체 승인 프로세스를 즉시 체험합니다"
            >
              <FlaskConical className="size-3.5" />
              <span>데모 메일 체험</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${syncing ? "animate-spin" : ""}`} />
            <span>{syncing ? "동기화·AI 분석 중..." : "새 메일 동기화"}</span>
          </button>
        </div>
      </div>

      {/* 알림 배너 */}
      {bannerMessage && (
        <div
          className={`px-4 py-2 text-xs font-semibold flex items-center justify-between gap-2 border-b shrink-0 ${
            bannerMessage.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : bannerMessage.type === "error"
              ? "bg-rose-50 text-rose-800 border-rose-200"
              : "bg-indigo-50 text-indigo-800 border-indigo-200"
          }`}
        >
          <span>{bannerMessage.text}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-[11px] underline opacity-80 hover:opacity-100 cursor-pointer"
          >
            닫기
          </button>
        </div>
      )}

      {/* =====================================================================
       * 탭 1: Human-in-the-Loop 메일 승인 · 답장 큐
       * =================================================================== */}
      {activeTab === "queue" && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* 상태 필터 · 메일함 · 담당자 · 검색 바 */}
          <div className="bg-white border-b border-slate-200 px-3 md:px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  { key: "PENDING", label: "승인대기", count: statusCounts.PENDING },
                  { key: "HOLD", label: "보류", count: statusCounts.HOLD },
                  { key: "SENT", label: "발송완료", count: statusCounts.SENT },
                  { key: "DRAFT_SAVED", label: "다우임시저장", count: statusCounts.DRAFT_SAVED },
                  { key: "IGNORED", label: "답장불필요/자동제외", count: statusCounts.IGNORED },
                  { key: "ALL", label: "전체", count: statusCounts.ALL },
                ] as Array<{ key: StatusFilter; label: string; count: number }>
              ).map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setStatusFilter(st.key)}
                  className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                    statusFilter === st.key
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {st.label}{" "}
                  <span className="opacity-80 font-mono text-[11px]">({st.count})</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
              >
                <option value="ALL">전체 메일함 (개인 + 공용)</option>
                <option value="PERSONAL_ONLY">개인 메일함만</option>
                <option value="SHARED_ONLY">공용 메일함(duksan_info 등)만</option>
                {accounts.map((acc) => (
                  <option key={acc.accountId} value={acc.accountId}>
                    {acc.accountType === "SHARED" ? "[공용] " : "[개인] "}
                    {acc.accountName} ({acc.emailAddress})
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyToday}
                  onChange={(e) => setOnlyToday(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>오늘 온 메일만</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyMyAssigned}
                  onChange={(e) => setOnlyMyAssigned(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>내 담당만</span>
              </label>

              {statusFilter === "PENDING" && (
                <label
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer select-none"
                  title="Re: Re: Re: 연속 스레드에서 이전 메일은 숨기고 가장 최신 메일 1건만 승인대기에 표시합니다"
                >
                  <input
                    type="checkbox"
                    checked={hideSupersededThreads}
                    onChange={(e) => setHideSupersededThreads(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>스레드 최신본만</span>
                </label>
              )}

              <div className="relative">
                <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  placeholder="제목·발신자·담당자 검색"
                  className="pl-8 pr-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs w-44 md:w-52"
                />
              </div>
            </div>
          </div>

          {/* 메인 3단 Human-in-the-Loop 본문:
              [1열: 메일 큐 리스트] | [2열(좌): 원본 메일 + AI 요약/분류/RAG] | [3열(우): 수정 가능한 AI 답장 초안 에디터 + 승인 버튼] */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* [1열] 메일 큐 목록 */}
            {(!isMobile || !mobileDetailOpen) && (
              <div className="lg:col-span-3 border-r border-slate-200 bg-white flex flex-col min-h-0 overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-500 shrink-0">
                  <span>수신 메일 목록 ({filteredMails.length}건)</span>
                  <span>BODY.PEEK 비파괴 조회</span>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {loading ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      메일 큐를 불러오는 중...
                    </div>
                  ) : filteredMails.length === 0 ? (
                    <div className="p-6 text-center space-y-3">
                      <p className="text-xs text-slate-500 leading-relaxed">
                        현재 조건에 해당하는 메일이 없습니다.
                      </p>
                      {accounts.length === 0 && (
                        <div className="space-y-2">
                          <button
                            type="button"
                            onClick={handleLoadDemo}
                            className="w-full py-2 px-3 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer"
                          >
                            실전 데모 메일 5건으로 즉시 체험하기
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab("settings")}
                            className="w-full py-2 px-3 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            다우오피스(dsoffice.duksan.kr) 연동하기
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    filteredMails.map((m) => {
                      const isSelected = m.mailId === selectedMailId;
                      const stBadge = getStatusBadge(m.status);
                      const catBadge = getAiCategoryBadge(m.aiCategory, m.aiPriority);
                      return (
                        <div
                          key={m.mailId}
                          onClick={() => {
                            setSelectedMailId(m.mailId);
                            if (isMobile) setMobileDetailOpen(true);
                          }}
                          className={`p-3 cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-indigo-50/80 border-l-4 border-l-indigo-600"
                              : "hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <div className="flex items-center gap-1 flex-wrap">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                  m.accountType === "SHARED"
                                    ? "bg-teal-50 text-teal-700 border-teal-200"
                                    : "bg-slate-100 text-slate-700 border-slate-200"
                                }`}
                              >
                                {m.accountType === "SHARED" ? "공용" : "개인"}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${catBadge.cls}`}
                              >
                                {catBadge.label}
                              </span>
                              {m.isDemo && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-violet-100 text-violet-700">
                                  DEMO
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-400 font-mono shrink-0">
                              {formatDateTimeShort(m.receivedAt)}
                            </span>
                          </div>

                          <div className="text-xs font-bold text-slate-900 line-clamp-2 leading-snug">
                            {m.subject}
                          </div>

                          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="truncate font-medium">
                              {m.fromName || m.fromAddress}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {m.attachmentSummary && (
                                <span title={m.attachmentSummary}>
                                  <Paperclip className="size-3 text-slate-400" />
                                </span>
                              )}
                              {m.assigneeName && (
                                <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 font-semibold text-[10px]">
                                  @{m.assigneeName}
                                </span>
                              )}
                              <span
                                className={`px-1.5 py-0.2 rounded border text-[10px] font-bold ${stBadge.cls}`}
                              >
                                {stBadge.label}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* [2열 & 3열] 선택된 메일 상세: 좌측(원본+AI요약/분류/RAG) + 우측(초안 에디터+하단 액션 버튼) */}
            {(!isMobile || mobileDetailOpen) && (
              <div className="lg:col-span-9 min-h-0 flex flex-col overflow-hidden bg-slate-50">
                {isMobile && mobileDetailOpen && (
                  <div className="px-3 py-2 bg-slate-900 text-white flex items-center justify-between shrink-0">
                    <button
                      type="button"
                      onClick={() => setMobileDetailOpen(false)}
                      className="inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
                    >
                      <ArrowLeft className="size-4" />
                      <span>메일 목록으로</span>
                    </button>
                    <span className="text-[11px] text-slate-300 truncate max-w-[65%]">
                      {selectedMail?.subject}
                    </span>
                  </div>
                )}

                {!selectedMail ? (
                  <div className="flex-1 flex items-center justify-center p-8 text-center text-slate-400 text-sm">
                    좌측 목록에서 확인할 메일을 선택하세요.
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 overflow-y-auto xl:overflow-hidden">
                    {/* =========================================================
                     * [좌측 패널] 원본 메일 + AI 요약/분류 + 연결된 RAG(FAQ·ERP 품목)
                     * ======================================================= */}
                    <div className="xl:col-span-6 border-r border-slate-200 bg-white flex flex-col min-h-0 xl:overflow-y-auto p-4 space-y-3.5">
                      {/* 메일 헤더 메타 */}
                      <div className="space-y-1.5 pb-3 border-b border-slate-200">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                              getStatusBadge(selectedMail.status).cls
                            }`}
                          >
                            {getStatusBadge(selectedMail.status).label}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                              getAiCategoryBadge(
                                selectedMail.aiCategory,
                                selectedMail.aiPriority
                              ).cls
                            }`}
                          >
                            {
                              getAiCategoryBadge(
                                selectedMail.aiCategory,
                                selectedMail.aiPriority
                              ).label
                            }
                          </span>
                          <span className="text-[11px] text-slate-500 font-medium">
                            수신함: <b>{selectedMail.accountName}</b>
                          </span>
                          {!selectedMail.isLatestInThread && (
                            <span className="px-2 py-0.5 rounded bg-orange-100 text-orange-800 text-[10px] font-bold">
                              동일 스레드에 최신 후속 메일 있음
                            </span>
                          )}
                        </div>

                        <h2 className="text-base font-extrabold text-slate-900 leading-snug">
                          {selectedMail.subject}
                        </h2>

                        <div className="text-xs text-slate-600 space-y-0.5 bg-slate-50 rounded-lg p-2.5 border border-slate-200/80">
                          <div>
                            <span className="font-bold text-slate-500 inline-block w-14">
                              보낸사람:
                            </span>{" "}
                            <span className="font-semibold text-slate-900">
                              {selectedMail.fromName}
                            </span>{" "}
                            <span className="text-slate-500 font-mono">
                              &lt;{selectedMail.fromAddress}&gt;
                            </span>
                          </div>
                          {selectedMail.toAddresses && (
                            <div>
                              <span className="font-bold text-slate-500 inline-block w-14">
                                받는사람:
                              </span>{" "}
                              <span>{selectedMail.toAddresses}</span>
                            </div>
                          )}
                          {selectedMail.ccAddresses && (
                            <div>
                              <span className="font-bold text-slate-500 inline-block w-14">
                                참조(CC):
                              </span>{" "}
                              <span>{selectedMail.ccAddresses}</span>
                            </div>
                          )}
                          <div>
                            <span className="font-bold text-slate-500 inline-block w-14">
                              수신일시:
                            </span>{" "}
                            <span>
                              {new Date(selectedMail.receivedAt).toLocaleString("ko-KR")}
                            </span>
                          </div>
                          {selectedMail.attachmentSummary && (
                            <div className="pt-1 flex items-center gap-1.5 text-indigo-700 font-semibold">
                              <Paperclip className="size-3.5 shrink-0" />
                              <span>첨부: {selectedMail.attachmentSummary}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* AI 핵심 요약 & 분류 박스 */}
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-indigo-900 flex items-center gap-1.5">
                            <Sparkles className="size-3.5 text-indigo-600" />
                            <span>AI 메일 분석 · 핵심 요약</span>
                          </span>
                          {selectedMail.filterReason && (
                            <span className="text-[11px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded">
                              {selectedMail.filterReason}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                          {selectedMail.aiSummary || "AI 요약 정보가 없습니다."}
                        </div>
                      </div>

                      {/* RAG 매칭 결과 (사내 FAQ + 영림원 ERP 품목 카탈로그) */}
                      {(selectedMail.matchedRag.faqs.length > 0 ||
                        selectedMail.matchedRag.erpProducts.length > 0) && (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2">
                          <div className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
                            <Database className="size-3.5 text-emerald-600" />
                            <span>
                              초안 작성에 연결된 사내 지식 · 제품 카탈로그 (RAG)
                            </span>
                          </div>

                          {selectedMail.matchedRag.faqs.map((faq) => (
                            <div
                              key={faq.kbId}
                              className="bg-white rounded-lg border border-emerald-200/80 p-2.5 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-emerald-800">
                                  [{faq.category}] {faq.title}
                                </span>
                                <span className="text-[10px] text-emerald-600 font-mono">
                                  매칭: {faq.matchedTerms.join(", ")}
                                </span>
                              </div>
                              <p className="text-slate-600 leading-relaxed text-[11px]">
                                {faq.answerGuide}
                              </p>
                            </div>
                          ))}

                          {selectedMail.matchedRag.erpProducts.length > 0 && (
                            <div className="bg-white rounded-lg border border-emerald-200/80 p-2.5 text-xs space-y-1">
                              <div className="font-bold text-slate-800">
                                영림원 ERP 품목 마스터(`duksan_TDAItem`) 매칭 품목
                              </div>
                              <div className="divide-y divide-slate-100">
                                {selectedMail.matchedRag.erpProducts.map((p) => (
                                  <div
                                    key={p.itemNo}
                                    className="py-1 flex flex-wrap items-center justify-between gap-1 text-[11px]"
                                  >
                                    <span className="font-semibold text-slate-900">
                                      {p.itemName}{" "}
                                      <span className="text-slate-500 font-mono">
                                        ({p.itemNo})
                                      </span>
                                    </span>
                                    <span className="text-slate-600">
                                      {[
                                        p.spec && `규격: ${p.spec}`,
                                        p.maker && `브랜드: ${p.maker}`,
                                        p.casNo && `CAS: ${p.casNo}`,
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* 원본 메일 본문 */}
                      <div className="flex-1 flex flex-col space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-700">
                            원본 메일 본문
                          </span>
                          {selectedMail.bodyHtml && (
                            <button
                              type="button"
                              onClick={() => setShowOriginalHtml((v) => !v)}
                              className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                            >
                              {showOriginalHtml ? "텍스트로 보기" : "HTML 서식 보기"}
                            </button>
                          )}
                        </div>

                        {showOriginalHtml && selectedMail.bodyHtml ? (
                          <div
                            className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs overflow-x-auto leading-relaxed"
                            dangerouslySetInnerHTML={{ __html: selectedMail.bodyHtml }}
                          />
                        ) : (
                          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed font-sans min-h-[180px]">
                            {selectedMail.bodyText || "(본문 텍스트가 없습니다)"}
                          </div>
                        )}
                      </div>

                      {/* 처리 감사 이력 토글 */}
                      <div className="pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={handleToggleLogs}
                          className="text-[11px] font-bold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <History className="size-3.5" />
                          <span>처리 및 승인 이력 보기</span>
                          {showLogs ? (
                            <ChevronUp className="size-3" />
                          ) : (
                            <ChevronDown className="size-3" />
                          )}
                        </button>
                        {showLogs && (
                          <div className="mt-2 space-y-1 bg-slate-50 rounded-lg p-2.5 border border-slate-200 text-[11px]">
                            {mailLogs.length === 0 ? (
                              <div className="text-slate-400">기록된 처리 이력이 없습니다.</div>
                            ) : (
                              mailLogs.map((lg) => (
                                <div
                                  key={lg.id}
                                  className="flex items-baseline justify-between gap-2 text-slate-600"
                                >
                                  <span>
                                    <b className="text-slate-800">
                                      [{lg.actorName || lg.actorId}]
                                    </b>{" "}
                                    {lg.detail || lg.actionType}
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                    {formatDateTimeShort(lg.createdAt)}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* =========================================================
                     * [우측 패널] 담당자 지정 + 수정 가능한 AI 답장 초안 에디터 + 하단 승인/발송 버튼
                     * ======================================================= */}
                    <div className="xl:col-span-6 bg-slate-50 flex flex-col min-h-0 xl:overflow-hidden">
                      <div className="flex-1 xl:overflow-y-auto p-4 space-y-3">
                        {/* 1) 공용메일 담당자 배정 & 처리 상태 바 */}
                        <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
                              <UserCheck className="size-3.5 text-indigo-600" />
                              <span>담당자 지정:</span>
                            </span>
                            <select
                              value={selectedMail.assigneeUserId || ""}
                              onChange={(e) => handleAssignOwner(e.target.value)}
                              className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                            >
                              <option value="">-- 미지정 --</option>
                              {assignees.map((a) => (
                                <option key={a.userId} value={a.userId}>
                                  {a.userName} ({a.userId})
                                </option>
                              ))}
                            </select>
                            {selectedMail.assigneeUserId !== currentUserId && (
                              <button
                                type="button"
                                onClick={() => handleAssignOwner(currentUserId)}
                                className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                              >
                                내게 배정
                              </button>
                            )}
                          </div>

                          {selectedMail.processedBy && (
                            <span className="text-[11px] text-slate-500">
                              최근 처리: <b>{selectedMail.processedBy}</b> (
                              {formatDateTimeShort(selectedMail.processedAt)})
                            </span>
                          )}
                        </div>

                        {/* 2) AI 답장 톤 변경 & 추가 지시어 재생성 바 */}
                        <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                              <Sparkles className="size-3.5 text-indigo-600" />
                              <span>AI 답장 초안 톤 선택 · 재작성</span>
                            </span>
                            <div className="flex items-center gap-1 flex-wrap">
                              {TONE_OPTIONS.map((t) => (
                                <button
                                  key={t.key}
                                  type="button"
                                  disabled={regenerating}
                                  onClick={() => handleRegenerateDraft(t.key)}
                                  title={t.desc}
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                                    selectedTone === t.key
                                      ? "bg-indigo-600 text-white border-indigo-600"
                                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                                  }`}
                                >
                                  {t.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={customAiPrompt}
                              onChange={(e) => setCustomAiPrompt(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleRegenerateDraft();
                                }
                              }}
                              placeholder="AI 추가 지시 (예: 배분율 6:4 동의하고 금주 금요일 반영 요청으로 써줘)"
                              className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => handleRegenerateDraft()}
                              disabled={regenerating}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`size-3.5 ${regenerating ? "animate-spin" : ""}`}
                              />
                              <span>{regenerating ? "작성 중..." : "초안 재생성"}</span>
                            </button>
                          </div>
                        </div>

                        {/* 3) 수정 가능한 답장 에디터 (To / CC / Subject / Body / 내부 메모) */}
                        <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-extrabold text-slate-900">
                              답장 내용 확인 및 편집
                            </span>
                            <button
                              type="button"
                              onClick={handleSaveEditsOnly}
                              disabled={actionBusy}
                              className="px-2.5 py-1 rounded-md border border-slate-300 hover:bg-slate-50 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Save className="size-3" />
                              <span>편집내용 임시저장</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-500 mb-0.5">
                                받는사람 (To)
                              </label>
                              <input
                                type="text"
                                value={editTo}
                                onChange={(e) => setEditTo(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-500 mb-0.5">
                                참조 (CC)
                              </label>
                              <input
                                type="text"
                                value={editCc}
                                onChange={(e) => setEditCc(e.target.value)}
                                placeholder="쉼표(,)로 여러 주소 구분"
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-0.5">
                              답장 제목
                            </label>
                            <input
                              type="text"
                              value={editSubject}
                              onChange={(e) => setEditSubject(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                            />
                          </div>

                          {unresolvedPlaceholderCount > 0 && (
                            <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-2">
                              <AlertTriangle className="size-4 text-amber-600 shrink-0" />
                              <span>
                                본문 내 담당자 확인이 필요한{" "}
                                <b>[확인 필요: ...]</b> 항목이{" "}
                                <b>{unresolvedPlaceholderCount}곳</b> 있습니다. 발송 전 실제 내용으로 수정해 주세요.
                              </span>
                            </div>
                          )}

                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-0.5">
                              답장 본문 (발송 시 하단 서명 및 원본 메일 인용구가 자동 첨부됩니다)
                            </label>
                            <textarea
                              rows={12}
                              value={editBody}
                              onChange={(e) => setEditBody(e.target.value)}
                              placeholder="AI 답장 초안이 이곳에 표시됩니다. 자유롭게 수정한 뒤 아래 버튼으로 발송하세요."
                              className="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed font-sans focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-0.5">
                              내부 검토 메모 / 보류·제외 사유 (메일에는 발송되지 않음)
                            </label>
                            <input
                              type="text"
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                              placeholder="예: 원가팀 배분율 최종 확인 후 금일 16시 발송 예정"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs"
                            />
                          </div>
                        </div>
                      </div>

                      {/* 4) 하단 고정 Human-in-the-Loop 승인 액션 바 (우측 하단 플로팅 AI 챗봇 버튼 겹침 방지 여백 포함) */}
                      <div className="bg-white border-t border-slate-200 px-4 xl:pr-32 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleStatusChange("HOLD")}
                            disabled={actionBusy}
                            className="px-3 py-2 rounded-lg border border-purple-300 bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <PauseCircle className="size-4" />
                            <span>보류</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleStatusChange("IGNORED")}
                            disabled={actionBusy}
                            className="px-3 py-2 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Ban className="size-4" />
                            <span>답장 불필요</span>
                          </button>

                          {selectedMail.status !== "PENDING" && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange("PENDING")}
                              disabled={actionBusy}
                              className="px-2.5 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="size-3.5" />
                              <span>승인대기로 복원</span>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={handleSaveToDaouDrafts}
                            disabled={actionBusy}
                            title="다우오피스 웹메일의 임시보관함(Drafts)에 이 답장 초안을 넣어둡니다 (대용량 첨부나 수신확인 설정이 필요할 때 유용)"
                            className="px-3 py-2 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <FolderInput className="size-4" />
                            <span>다우 임시보관함 저장</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleApproveAndSend}
                            disabled={actionBusy}
                            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                          >
                            <Send className="size-4" />
                            <span>수정 후 발송 (SMTP)</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
       * 탭 2: 사내 FAQ · 표준 답변 가이드 & 영림원 ERP 제품 카탈로그 RAG 관리
       * =================================================================== */}
      {activeTab === "rag" && (
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* 좌측: 등록된 FAQ 목록 + ERP 품목 카탈로그 실시간 조회 테스트 */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">
                      사내 FAQ · 표준 답변 지식베이스 (RAG)
                    </h2>
                    <p className="text-xs text-slate-500">
                      수신 메일에 키워드가 포함되면 해당 표준 답변 가이드가 AI 프롬프트에 자동 주입됩니다.
                    </p>
                  </div>
                  <input
                    type="text"
                    value={kbSearch}
                    onChange={(e) => setKbSearch(e.target.value)}
                    placeholder="키워드·제목 필터..."
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs w-48"
                  />
                </div>

                <div className="divide-y divide-slate-100">
                  {knowledgeList
                    .filter((k) => {
                      const q = kbSearch.trim().toLowerCase();
                      if (!q) return true;
                      return `${k.category} ${k.title} ${k.keywords} ${k.answerGuide}`
                        .toLowerCase()
                        .includes(q);
                    })
                    .map((kb) => (
                      <div key={kb.kbId} className="py-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px] font-bold">
                              {kb.category}
                            </span>
                            <span className="text-xs font-extrabold text-slate-900">
                              {kb.title}
                            </span>
                            {!kb.isActive && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-bold">
                                비활성
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingKb({
                                  kbId: kb.kbId,
                                  category: kb.category,
                                  title: kb.title,
                                  keywords: kb.keywords,
                                  questionPattern: kb.questionPattern || "",
                                  answerGuide: kb.answerGuide,
                                  isActive: kb.isActive,
                                })
                              }
                              className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold cursor-pointer"
                            >
                              수정
                            </button>
                            {isManager && (
                              <button
                                type="button"
                                onClick={() => handleDeleteKnowledge(kb.kbId, kb.title)}
                                className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="text-[11px] text-indigo-600 font-mono">
                          키워드: {kb.keywords}
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                          {kb.answerGuide}
                        </p>
                      </div>
                    ))}
                </div>
              </div>

              {/* 영림원 ERP 품목 카탈로그 RAG 연동 점검 */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Database className="size-4 text-emerald-600" />
                    <span>영림원 ERP 제품 카탈로그(`duksan_TDAItem`) 자동 RAG 연동 테스트</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    메일 본문에 CAS 번호(예: 67-64-1), 시약명, 품번, 브랜드(예: Avantor)가 등장하면 원가 정보를 제외한 안전 카탈로그 규격이 답장 초안에 자동 참조됩니다.
                  </p>
                </div>

                <form onSubmit={handleErpCatalogSearch} className="flex gap-2">
                  <input
                    type="text"
                    value={erpSearchQuery}
                    onChange={(e) => setErpSearchQuery(e.target.value)}
                    placeholder="CAS No.(67-64-1), 품명(Acetone), 브랜드(Avantor) 입력..."
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={erpSearching}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    {erpSearching ? "조회 중..." : "ERP 카탈로그 검색"}
                  </button>
                </form>

                {erpPreviewItems.length > 0 && (
                  <div className="border border-slate-200 rounded-lg overflow-hidden text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                        <tr>
                          <th className="px-2.5 py-1.5">품번</th>
                          <th className="px-2.5 py-1.5">품명</th>
                          <th className="px-2.5 py-1.5">규격</th>
                          <th className="px-2.5 py-1.5">브랜드</th>
                          <th className="px-2.5 py-1.5">CAS No.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {erpPreviewItems.map((item) => (
                          <tr key={item.itemNo}>
                            <td className="px-2.5 py-1.5 font-mono font-semibold">{item.itemNo}</td>
                            <td className="px-2.5 py-1.5 font-bold text-slate-900">{item.itemName}</td>
                            <td className="px-2.5 py-1.5">{item.spec || "-"}</td>
                            <td className="px-2.5 py-1.5">{item.maker || "-"}</td>
                            <td className="px-2.5 py-1.5 font-mono">{item.casNo || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* 우측: FAQ 지식 신규 등록 / 수정 폼 */}
            <div className="lg:col-span-5">
              <form
                onSubmit={handleSaveKnowledge}
                className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 sticky top-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Plus className="size-4 text-indigo-600" />
                    <span>
                      {editingKb.kbId ? "FAQ 표준 답변 가이드 수정" : "새 FAQ · 제품 답변 가이드 등록"}
                    </span>
                  </h3>
                  {editingKb.kbId && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingKb({
                          category: "제품/규격",
                          title: "",
                          keywords: "",
                          questionPattern: "",
                          answerGuide: "",
                          isActive: true,
                        })
                      }
                      className="text-xs text-slate-500 underline cursor-pointer"
                    >
                      신규 작성으로 전환
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      업무 카테고리
                    </label>
                    <select
                      value={editingKb.category}
                      onChange={(e) =>
                        setEditingKb((p) => ({ ...p, category: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      {KB_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingKb.isActive}
                        onChange={(e) =>
                          setEditingKb((p) => ({ ...p, isActive: e.target.checked }))
                        }
                      />
                      <span>AI RAG 매칭에 활성 사용</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    지식 제목
                  </label>
                  <input
                    type="text"
                    required
                    value={editingKb.title}
                    onChange={(e) => setEditingKb((p) => ({ ...p, title: e.target.value }))}
                    placeholder="예: 고순도 시약 샘플 무상 제공 및 운임 기준"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    자동 매칭 키워드 (쉼표로 구분)
                  </label>
                  <input
                    type="text"
                    required
                    value={editingKb.keywords}
                    onChange={(e) =>
                      setEditingKb((p) => ({ ...p, keywords: e.target.value }))
                    }
                    placeholder="예: 샘플, 견본, 테스트용, sample, 무상"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    주요 문의 예시 (선택)
                  </label>
                  <input
                    type="text"
                    value={editingKb.questionPattern}
                    onChange={(e) =>
                      setEditingKb((p) => ({ ...p, questionPattern: e.target.value }))
                    }
                    placeholder="예: 신규 원료 적용 전 소량 테스트 샘플 요청 시"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    AI가 답장 작성 시 준수할 표준 답변 가이드
                  </label>
                  <textarea
                    rows={6}
                    required
                    value={editingKb.answerGuide}
                    onChange={(e) =>
                      setEditingKb((p) => ({ ...p, answerGuide: e.target.value }))
                    }
                    placeholder="AI가 답장 초안을 생성할 때 반드시 포함하거나 지켜야 할 회신 원칙·절차·안내 문구를 적어 주세요."
                    className="w-full p-2.5 rounded-lg border border-slate-300 text-xs leading-relaxed"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  {editingKb.kbId ? "FAQ 변경사항 저장" : "FAQ 지식베이스에 추가"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
       * 탭 3: 다우오피스(dsoffice.duksan.kr) 개인 / 공용(duksan_info) 메일함 연동 설정
       * =================================================================== */}
      {activeTab === "settings" && (
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* 좌측: 등록된 메일함 목록 */}
            <div className="lg:col-span-5 space-y-3">
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-slate-900">
                    연동된 다우오피스 메일함 ({accounts.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      setAccForm({
                        accountId: "",
                        accountName: "내 다우오피스 메일",
                        emailAddress: "",
                        accountType: "PERSONAL",
                        allowedGroupCodes: "*",
                        imapHost: "dsoffice.duksan.kr",
                        imapPort: 993,
                        imapSecure: true,
                        smtpHost: "dsoffice.duksan.kr",
                        smtpPort: 25,
                        smtpSecure: false,
                        authUser: "",
                        password: "",
                        targetMailbox: "INBOX",
                        draftsMailbox: "",
                        sentMailbox: "",
                        signatureText: "",
                        syncLookbackDays: 3,
                        autoGenerateDraft: true,
                        isActive: true,
                      })
                    }
                    className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                  >
                    + 새 계정 등록
                  </button>
                </div>

                {accounts.length === 0 ? (
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500 leading-relaxed">
                    아직 등록된 다우오피스 메일 계정이 없습니다. 우측 폼에서 개인 메일 또는{" "}
                    <b>duksan_info</b> 공용 메일함을 등록해 주세요.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {accounts.map((acc) => (
                      <div
                        key={acc.accountId}
                        className="p-3 rounded-xl border border-slate-200 hover:border-indigo-300 transition-colors space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {acc.accountType === "SHARED" ? (
                              <Building2 className="size-4 text-teal-600" />
                            ) : (
                              <User className="size-4 text-indigo-600" />
                            )}
                            <span className="text-xs font-extrabold text-slate-900">
                              {acc.accountName}
                            </span>
                            <span
                              className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                acc.accountType === "SHARED"
                                  ? "bg-teal-100 text-teal-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {acc.accountType === "SHARED" ? "공용메일" : "개인메일"}
                            </span>
                          </div>
                          {acc.canEditConfig && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleEditExistingAccount(acc)}
                                className="px-2 py-0.5 rounded border border-slate-200 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer"
                              >
                                편집
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteAccount(acc)}
                                className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 font-mono">
                          {acc.emailAddress} · 폴더: {acc.targetMailbox}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          최근 동기화:{" "}
                          {acc.lastSyncedAt
                            ? `${formatDateTimeShort(acc.lastSyncedAt)} (${acc.lastSyncResult || "완료"})`
                            : "아직 동기화 전"}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 space-y-1">
                  <div className="font-extrabold flex items-center gap-1">
                    <ShieldCheck className="size-3.5 text-emerald-600" />
                    <span>보안 및 안전 설계 안내</span>
                  </div>
                  <p>• 비밀번호는 AES-256-GCM으로 암호화 저장되며 화면으로 절대 재전송되지 않습니다.</p>
                  <p>• 개인 메일함(PERSONAL)은 등록자 본인에게만 보이며 타인·관리자에게 노출되지 않습니다.</p>
                  <p>• IMAP EXAMINE + BODY.PEEK 모드로 읽어 다우오피스 원본 '안 읽음' 상태가 유지됩니다.</p>
                </div>
              </div>
            </div>

            {/* 우측: 계정 등록 / 편집 폼 */}
            <div className="lg:col-span-7">
              <form
                onSubmit={handleSaveAccount}
                className="bg-white rounded-xl border border-slate-200 p-4 space-y-3.5"
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {accForm.accountId
                      ? "다우오피스 메일함 연동 설정 수정"
                      : "새 다우오피스 메일함 연동 등록 (dsoffice.duksan.kr)"}
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setAccForm((p) => ({
                          ...p,
                          accountType: "PERSONAL",
                          accountName: "내 다우오피스 메일",
                          imapHost: "dsoffice.duksan.kr",
                          smtpHost: "dsoffice.duksan.kr",
                        }))
                      }
                      className="px-2 py-1 rounded border border-slate-200 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                      개인메일 프리셋
                    </button>
                    {isManager && (
                      <button
                        type="button"
                        onClick={() =>
                          setAccForm((p) => ({
                            ...p,
                            accountType: "SHARED",
                            accountName: "덕산 대표 공용메일 (duksan_info)",
                            emailAddress: p.emailAddress || "duksan_info@duksan.kr",
                            authUser: p.authUser || "duksan_info@duksan.kr",
                            imapHost: "dsoffice.duksan.kr",
                            smtpHost: "dsoffice.duksan.kr",
                          }))
                        }
                        className="px-2 py-1 rounded border border-teal-200 bg-teal-50 text-teal-800 text-[11px] font-bold hover:bg-teal-100 cursor-pointer"
                      >
                        duksan_info 공용메일 프리셋
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      메일함 구분
                    </label>
                    <select
                      value={accForm.accountType}
                      onChange={(e) =>
                        setAccForm((p) => ({
                          ...p,
                          accountType: e.target.value as "PERSONAL" | "SHARED",
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white font-semibold"
                    >
                      <option value="PERSONAL">개인 메일함 (본인 전용)</option>
                      {isManager && (
                        <option value="SHARED">공용 메일함 (담당자 협업)</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      표시 이름
                    </label>
                    <input
                      type="text"
                      required
                      value={accForm.accountName}
                      onChange={(e) =>
                        setAccForm((p) => ({ ...p, accountName: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      다우오피스 이메일 주소
                    </label>
                    <input
                      type="email"
                      required
                      value={accForm.emailAddress}
                      onChange={(e) =>
                        setAccForm((p) => ({
                          ...p,
                          emailAddress: e.target.value,
                          authUser: p.authUser || e.target.value,
                        }))
                      }
                      placeholder="user@duksan.kr"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>
                </div>

                {accForm.accountType === "SHARED" && (
                  <div>
                    <label className="block text-[11px] font-bold text-teal-700 mb-1">
                      공용 메일함 접근 허용 권한 그룹 코드 (`*` 입력 시 전체 허용, 쉼표 구분 예: `GRP_SALE,GRP_IT`)
                    </label>
                    <input
                      type="text"
                      value={accForm.allowedGroupCodes}
                      onChange={(e) =>
                        setAccForm((p) => ({ ...p, allowedGroupCodes: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-teal-300 bg-teal-50/30 text-xs font-mono"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      로그인 계정 ID (보통 전체 이메일 주소)
                    </label>
                    <input
                      type="text"
                      required
                      value={accForm.authUser}
                      onChange={(e) =>
                        setAccForm((p) => ({ ...p, authUser: e.target.value }))
                      }
                      placeholder="user@duksan.kr"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      다우오피스 비밀번호 {accForm.accountId && "(변경 시에만 입력)"}
                    </label>
                    <input
                      type="password"
                      value={accForm.password}
                      onChange={(e) =>
                        setAccForm((p) => ({ ...p, password: e.target.value }))
                      }
                      placeholder={
                        accForm.accountId ? "기존 암호화 비밀번호 유지" : "비밀번호 입력"
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <div className="col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      받는 메일 서버 (IMAP)
                    </label>
                    <input
                      type="text"
                      value={accForm.imapHost}
                      onChange={(e) =>
                        setAccForm((p) => ({ ...p, imapHost: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      IMAP 포트
                    </label>
                    <input
                      type="number"
                      value={accForm.imapPort}
                      onChange={(e) =>
                        setAccForm((p) => ({
                          ...p,
                          imapPort: Number(e.target.value || 993),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <input
                        type="checkbox"
                        checked={accForm.imapSecure}
                        onChange={(e) =>
                          setAccForm((p) => ({ ...p, imapSecure: e.target.checked }))
                        }
                      />
                      <span>IMAP SSL</span>
                    </label>
                  </div>

                  <div className="col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      보내는 메일 서버 (SMTP)
                    </label>
                    <input
                      type="text"
                      value={accForm.smtpHost}
                      onChange={(e) =>
                        setAccForm((p) => ({ ...p, smtpHost: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      SMTP 포트
                    </label>
                    <input
                      type="number"
                      value={accForm.smtpPort}
                      onChange={(e) => {
                        const nextPort = Number(e.target.value || 25);
                        setAccForm((p) => ({
                          ...p,
                          smtpPort: nextPort,
                          smtpSecure: nextPort === 465,
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <input
                        type="checkbox"
                        checked={accForm.smtpSecure}
                        onChange={(e) =>
                          setAccForm((p) => ({ ...p, smtpSecure: e.target.checked }))
                        }
                      />
                      <span>SMTP SSL</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      수집 대상 메일함
                    </label>
                    {detectedFolders.length > 0 ? (
                      <select
                        value={accForm.targetMailbox}
                        onChange={(e) =>
                          setAccForm((p) => ({ ...p, targetMailbox: e.target.value }))
                        }
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        {detectedFolders.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={accForm.targetMailbox}
                        onChange={(e) =>
                          setAccForm((p) => ({ ...p, targetMailbox: e.target.value }))
                        }
                        placeholder="INBOX 또는 duksan_info메일함"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      임시보관함 폴더 (자동감지)
                    </label>
                    <input
                      type="text"
                      value={accForm.draftsMailbox}
                      onChange={(e) =>
                        setAccForm((p) => ({ ...p, draftsMailbox: e.target.value }))
                      }
                      placeholder="비워두면 Drafts 자동매핑"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      보낸메일함 폴더 (자동감지)
                    </label>
                    <input
                      type="text"
                      value={accForm.sentMailbox}
                      onChange={(e) =>
                        setAccForm((p) => ({ ...p, sentMailbox: e.target.value }))
                      }
                      placeholder="비워두면 Sent 자동매핑"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      최근 조회 기간 (일)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={accForm.syncLookbackDays}
                      onChange={(e) =>
                        setAccForm((p) => ({
                          ...p,
                          syncLookbackDays: Number(e.target.value || 3),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    답장 하단 자동 서명 (선택)
                  </label>
                  <textarea
                    rows={3}
                    value={accForm.signatureText}
                    onChange={(e) =>
                      setAccForm((p) => ({ ...p, signatureText: e.target.value }))
                    }
                    placeholder={"덕산약품(주) / DUKSAN Pharmaceutical Co., Ltd.\nTel: 031-XXX-XXXX | Email: user@duksan.kr"}
                    className="w-full p-2.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 flex-wrap">
                  <button
                    type="button"
                    onClick={handleTestAccountConnection}
                    disabled={testingConn}
                    className="px-3.5 py-2 rounded-lg border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {testingConn
                      ? "다우오피스 연결 확인 중..."
                      : "1. 연결 테스트 및 메일함 폴더 자동감지"}
                  </button>

                  <button
                    type="submit"
                    className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    2. 메일함 연동 설정 저장
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

