import type { ParsedEmailAddress } from "./mail-protocol";

/* ============================================================================
 * 1. 수신 메일 1차 노이즈 필터 (무한 루프 차단 · 시스템 알림 · 외부 마케팅 자동 분리)
 * ========================================================================== */

export type NoiseFilterResult = {
  isFiltered: boolean;
  reasonCode: string | null;
  reasonLabel: string | null;
};

export function evaluateMailNoiseFilter(input: {
  subject: string;
  fromAddress: string;
  fromName?: string;
  bodyText?: string;
  headers?: Record<string, string>;
}): NoiseFilterResult {
  const subj = String(input.subject || "").trim();
  const subjLower = subj.toLowerCase();
  const fromAddr = String(input.fromAddress || "").trim().toLowerCase();
  const body = String(input.bodyText || "").slice(0, 1500);
  const headers = input.headers || {};

  // 1) 부재중 자동응답(AUTOREPLY) - 자동 답장 무한 루프 방지를 위해 최우선 차단
  const autoSubmitted = (headers["auto-submitted"] || "").trim().toLowerCase();
  const xAutoSuppress = (headers["x-auto-response-suppress"] || "").trim().toLowerCase();
  if (
    (autoSubmitted && autoSubmitted !== "no") ||
    xAutoSuppress.includes("all") ||
    /^(?:\[[^\]]+\]\s*)?(?:autoreply|auto-reply|자동\s*응답|부재중\s*자동|out\s+of\s+office)\b/i.test(subj) ||
    subjLower.includes("autoreply:")
  ) {
    return {
      isFiltered: true,
      reasonCode: "AUTOREPLY",
      reasonLabel: "부재중 자동응답(AUTOREPLY) - 루프 방지 자동 제외",
    };
  }

  // 2) 메일 서버 반송(Bounce) / 데몬 통지
  if (
    fromAddr.startsWith("mailer-daemon@") ||
    fromAddr.startsWith("postmaster@") ||
    /undelivered\s+mail|delivery\s+status\s+notification|발송\s*실패\s*알림/i.test(subj)
  ) {
    return {
      isFiltered: true,
      reasonCode: "BOUNCE_DAEMON",
      reasonLabel: "메일 서버 전송 통지(Mailer-Daemon)",
    };
  }

  // 3) 서버·NAS·방화벽·백업 자동 보안 알림 (예: SSH을(를) 통해 DuksanBkupSvr2_에서 IP 주소 차단됨)
  if (
    /ssh을\(를\)\s*통해|ip\s*주소\s*\[?[0-9.]+\]?이\(가\)\s*차단|\[자동\s*발송\]|\[시스템\s*알림\]/i.test(subj) ||
    (/^\[\d{1,3}(?:\.\d{1,3}){3}\]/.test(subj) && /(차단|경고|백업|alert|blocked|disk|nas)/i.test(subj))
  ) {
    return {
      isFiltered: true,
      reasonCode: "SYSTEM_ALERT",
      reasonLabel: "사내 서버·보안 자동 알림 메일",
    };
  }

  // 3-B) 다우오피스 전자결재 시스템 자동 통지 메일 ([참조자 등록], [결재 완료], [결재 요청] 등)
  if (
    /^\[(?:참조자|열람자|수신자|회람)\s*등록\]/.test(subj) ||
    /^\[결재\s*(?:완료|요청|반려|취소|도착|보류)\]/.test(subj)
  ) {
    return {
      isFiltered: true,
      reasonCode: "GROUPWARE_APPROVAL_NOTICE",
      reasonLabel: "다우오피스 전자결재 시스템 자동 알림",
    };
  }

  // 4) 발신전용(no-reply, google-noreply 등) 및 외부 플랫폼 약관/결제/마케팅 공지
  const isNoReplySender =
    /(?:^|[._+-])(?:no-?reply|do-?not-?reply)@|^(?:notification|notifications|newsletter|marketing|billing|updates?)@/i.test(
      fromAddr
    );
  const hasListUnsubscribe = Boolean(headers["list-unsubscribe"]);
  const precedence = (headers["precedence"] || "").toLowerCase();

  if (
    isNoReplySender ||
    ((hasListUnsubscribe || precedence === "bulk" || precedence === "list") &&
      /(개인\s*정보\s*보호|약관|업데이트|add\s+credits|newsletter|프로모션|수신\s*거부|unsubscribe)/i.test(
        `${subj}\n${body}`
      ))
  ) {
    return {
      isFiltered: true,
      reasonCode: "NO_REPLY_NOTICE",
      reasonLabel: "발신전용·외부 플랫폼 공지/마케팅 메일",
    };
  }

  return {
    isFiltered: false,
    reasonCode: null,
    reasonLabel: null,
  };
}

/* ============================================================================
 * 2. 스레드 정규화 (Re: Re: Re: 연속 회신 스레드의 중복 답장 초안 방지)
 * ========================================================================== */

export function normalizeSubjectForThread(subject: string): string {
  let s = String(subject || "").trim();
  let prev = "";
  while (s !== prev) {
    prev = s;
    s = s
      .replace(
        /^\s*(?:(?:re|fw|fwd|답장|회신|전달|autoreply|auto-reply)\s*[:：]\s*|\[(?:외부|사외|공지|긴급|중요|external)\]\s*)+/i,
        ""
      )
      .trim();
  }
  return s.toLowerCase().replace(/\s+/g, " ").trim() || "(no-subject)";
}

export function computeMailThreadKey(input: {
  subject: string;
  references?: string | null;
  inReplyTo?: string | null;
  messageId?: string | null;
}): string {
  const normSubj = normalizeSubjectForThread(input.subject);
  const refs = String(input.references || "")
    .match(/<[^<>]+>/g);
  if (refs && refs.length > 0) {
    return `ref:${refs[0].toLowerCase().slice(0, 180)}`;
  }
  const inReply = String(input.inReplyTo || "").match(/<[^<>]+>/);
  if (inReply && inReply[0]) {
    return `ref:${inReply[0].toLowerCase().slice(0, 180)}`;
  }
  return `subj:${normSubj.slice(0, 220)}`;
}

export function buildReplySubject(originalSubject: string): string {
  const trimmed = String(originalSubject || "").trim();
  if (!trimmed) return "Re: 문의하신 내용 회신드립니다";
  if (/^re\s*[:：]/i.test(trimmed)) {
    // Re: Re: Re: 중복 누적 정리
    const cleanCore = trimmed.replace(/^(?:re\s*[:：]\s*)+/i, "").trim();
    return `Re: ${cleanCore}`;
  }
  return `Re: ${trimmed}`;
}

export function detectRecipientRole(params: {
  accountEmail: string;
  toList: ParsedEmailAddress[];
  ccList: ParsedEmailAddress[];
}): "DIRECT_TO" | "CC_ONLY" | "GROUP_OR_BCC" {
  const target = String(params.accountEmail || "").trim().toLowerCase();
  if (!target) return "DIRECT_TO";
  if (params.toList.some((a) => a.address.toLowerCase() === target)) {
    return "DIRECT_TO";
  }
  if (params.ccList.some((a) => a.address.toLowerCase() === target)) {
    return "CC_ONLY";
  }
  return "GROUP_OR_BCC";
}

/* ============================================================================
 * 3. 사내 FAQ 지식베이스 & ERP 품목 카탈로그(duksan_TDAItem) 하이브리드 RAG 매칭기
 * ========================================================================== */

export type MailKnowledgeRecord = {
  kbId: string;
  category: string;
  title: string;
  keywords: string;
  questionPattern: string | null;
  answerGuide: string;
  isActive: boolean;
};

export type MatchedFaqItem = {
  kbId: string;
  category: string;
  title: string;
  matchedTerms: string[];
  answerGuide: string;
  score: number;
};

export type MatchedErpProductItem = {
  itemNo: string;
  itemName: string;
  spec: string | null;
  unit: string | null;
  maker: string | null;
  casNo: string | null;
  className: string | null;
};

export type MailRagContextBundle = {
  faqs: MatchedFaqItem[];
  erpProducts: MatchedErpProductItem[];
};

const STOPWORDS = new Set([
  "안녕하세요",
  "감사합니다",
  "수고하십니다",
  "관련",
  "사항",
  "문의",
  "확인",
  "요청",
  "부탁드립니다",
  "회신",
  "드립니다",
  "메일",
  "보내드립니다",
  "첨부",
  "파일",
  "대해",
  "대한",
  "있습니다",
  "바랍니다",
  "참조자",
  "열람자",
  "수신자",
  "등록",
  "결재",
  "전자결재",
  "승인",
  "완료",
  "기안자",
  "기안일",
  "바로가기",
  "거래처상호",
  "매출채권",
  "특채",
  "영업지원",
  "선임",
  "책임",
  "대리",
  "과장",
  "차장",
  "부장",
  "팀장",
  "고정자산",
  "감가상각",
  "비율",
  "배분",
  "사용",
  "duksan",
  "덕산",
  "덕산약품",
  "asia",
  "seoul",
  "kst",
  "utc",
  "gmt",
  "please",
  "thank",
  "thanks",
  "regards",
  "hello",
  "dear",
  "subject",
  "from",
  "sent",
]);

export function scoreKnowledgeMatches(
  mailText: { subject: string; bodyText: string },
  knowledgeList: MailKnowledgeRecord[],
  topK = 3
): MatchedFaqItem[] {
  const haystack = `${mailText.subject || ""}\n${mailText.bodyText || ""}`.toLowerCase();
  const subjLower = (mailText.subject || "").toLowerCase();

  const scored: MatchedFaqItem[] = [];

  for (const kb of knowledgeList) {
    if (!kb.isActive) continue;
    const rawKeywords = kb.keywords
      .split(/[,;/|]+/)
      .map((k) => k.trim().toLowerCase())
      .filter((k) => k.length >= 2);

    const titleTokens = kb.title
      .toLowerCase()
      .split(/[^a-z0-9가-힣-]+/)
      .filter((t) => t.length >= 2 && !STOPWORDS.has(t));

    let score = 0;
    const matchedTerms = new Set<string>();

    for (const kw of rawKeywords) {
      if (subjLower.includes(kw)) {
        score += 5;
        matchedTerms.add(kw);
      } else if (haystack.includes(kw)) {
        score += 3;
        matchedTerms.add(kw);
      }
    }

    for (const tk of titleTokens) {
      if (matchedTerms.has(tk)) continue;
      if (subjLower.includes(tk)) {
        score += 2.5;
        matchedTerms.add(tk);
      } else if (haystack.includes(tk)) {
        score += 1;
        matchedTerms.add(tk);
      }
    }

    if (score >= 2.5) {
      scored.push({
        kbId: kb.kbId,
        category: kb.category,
        title: kb.title,
        matchedTerms: Array.from(matchedTerms).slice(0, 6),
        answerGuide: kb.answerGuide,
        score,
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}

/**
 * 메일 제목·본문에서 영림원 ERP 품목 뷰(dbo.duksan_TDAItem) 조회용 핵심 토큰(CAS 번호, 품번, 브랜드, 화학물질명)을 추출합니다.
 */
export function extractErpProductSearchTokens(mailText: {
  subject: string;
  bodyText: string;
}): string[] {
  const combined = `${mailText.subject || ""}\n${(mailText.bodyText || "").slice(0, 2000)}`;
  const tokens: string[] = [];
  const seen = new Set<string>();

  const pushToken = (raw: string) => {
    const clean = raw.trim();
    const key = clean.toLowerCase();
    if (clean.length < 2 || STOPWORDS.has(key) || seen.has(key)) return;
    seen.add(key);
    tokens.push(clean);
  };

  // 1) CAS 번호 패턴 (예: 67-64-1, 67-56-1, 7732-18-5) - 시약/화학품 정확도 최상
  const casMatches = combined.match(/\b\d{2,7}-\d{2}-\d\b/g) || [];
  for (const cas of casMatches) pushToken(cas);

  // 2) 영문 시약명·브랜드·품번 후보 (3글자 이상 영문/숫자 조합)
  const engMatches = combined.match(/\b[A-Za-z][A-Za-z0-9-]{2,24}\b/g) || [];
  for (const w of engMatches) {
    const lw = w.toLowerCase();
    if (
      /^(http|https|html|mailto|original|message|duksan|kr|com|net|org|autoreply|play|google|claude|platform|credits)$/i.test(
        lw
      )
    ) {
      continue;
    }
    // 오타 보정: 스크린샷의 "Avanotor" -> "Avantor"도 함께 검색 후보에 추가
    if (lw === "avanotor") pushToken("Avantor");
    pushToken(w);
  }

  // 3) 제목의 한글 주요 명사 토큰 (예: 아세톤, 에탄올, 메탄올, 염산, 황산 등)
  const korMatches = (mailText.subject || "").match(/[가-힣]{2,12}/g) || [];
  for (const kw of korMatches) {
    const stripped = kw.replace(/(에서|으로|관련|변경|설정|요청|문의|확인|배분|사항)$/, "");
    if (stripped.length >= 2) pushToken(stripped);
  }

  return tokens.slice(0, 6);
}
