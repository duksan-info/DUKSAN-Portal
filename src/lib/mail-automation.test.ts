import { describe, it, expect } from "vitest";
import { encryptMailSecret, decryptMailSecret } from "./mail-crypto";
import {
  encodeImapUtf7,
  decodeImapUtf7,
  parseRawMimeMessage,
  formatReplyHtmlAndText,
} from "./mail-protocol";
import {
  evaluateMailNoiseFilter,
  normalizeSubjectForThread,
  computeMailThreadKey,
  buildReplySubject,
  scoreKnowledgeMatches,
  extractErpProductSearchTokens,
} from "./mail-triage-rag";

describe("AI Mail Automation - Vault, Protocol, Triage & RAG", () => {
  it("encrypts and decrypts mail credentials with AES-256-GCM", () => {
    const secret = "Duksan!2026#MailPass";
    const enc = encryptMailSecret(secret);
    expect(enc).not.toContain(secret);
    expect(enc.startsWith("v1:")).toBe(true);
    expect(decryptMailSecret(enc)).toBe(secret);
  });

  it("round-trips Korean DaouOffice mailbox names via Modified UTF-7", () => {
    const folders = ["INBOX", "임시보관함", "임시 보관함", "보낸메일함", "duksan_info메일함", "R&D & QC"];
    for (const f of folders) {
      const encoded = encodeImapUtf7(f);
      expect(decodeImapUtf7(encoded)).toBe(f);
    }
  });

  it("decodes RFC-2047 UTF-8 Base64 headers and parses multipart MIME emails", () => {
    const subjUtf8B64 = Buffer.from("Re: 고정자산별 감가상각 사용 비율 배분 관련 사항", "utf8").toString(
      "base64"
    );
    const rawMime = [
      `From: "=?UTF-8?B?${Buffer.from("한규영", "utf8").toString("base64")}?=" <gyhan@duksan.kr>`,
      `To: user@duksan.kr`,
      `Cc: cost@duksan.kr`,
      `Subject: =?UTF-8?B?${subjUtf8B64}?=`,
      `Message-ID: <msg-101@dsoffice.duksan.kr>`,
      `MIME-Version: 1.0`,
      `Content-Type: multipart/mixed; boundary="BOUND_123"`,
      ``,
      `--BOUND_123`,
      `Content-Type: text/plain; charset="UTF-8"`,
      ``,
      `첨부된 배분율 시트 검토 후 금일 회신 부탁드립니다.`,
      `--BOUND_123`,
      `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet; name="배분율.xlsx"`,
      `Content-Disposition: attachment; filename="배분율.xlsx"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      Buffer.from("dummy-excel-bytes").toString("base64"),
      `--BOUND_123--`,
    ].join("\r\n");

    const parsed = parseRawMimeMessage(rawMime);
    expect(parsed.from.name).toBe("한규영");
    expect(parsed.from.address).toBe("gyhan@duksan.kr");
    expect(parsed.subject).toBe("Re: 고정자산별 감가상각 사용 비율 배분 관련 사항");
    expect(parsed.bodyText).toContain("배분율 시트 검토");
    expect(parsed.attachments).toHaveLength(1);
    expect(parsed.attachments[0].filename).toBe("배분율.xlsx");
  });

  it("filters AUTOREPLY, SSH security alerts, and marketing notices while keeping real work mail", () => {
    expect(
      evaluateMailNoiseFilter({
        subject: "AUTOREPLY: Re: Re: Re: Avanotor 규격 브랜드 설정변경",
        fromAddress: "yejin4811@duksan.kr",
      })
    ).toMatchObject({ isFiltered: true, reasonCode: "AUTOREPLY" });

    expect(
      evaluateMailNoiseFilter({
        subject:
          "[192.168.100.20] SSH을(를) 통해 DuksanBkupSvr2_에서 IP 주소 [103.214.74.137]이(가) 차단됨",
        fromAddress: "it@duksan.kr",
      })
    ).toMatchObject({ isFiltered: true, reasonCode: "SYSTEM_ALERT" });

    expect(
      evaluateMailNoiseFilter({
        subject: "Add credits to start building on the Claude Platform",
        fromAddress: "no-reply@anthropic.com",
      })
    ).toMatchObject({ isFiltered: true, reasonCode: "NO_REPLY_NOTICE" });

    expect(
      evaluateMailNoiseFilter({
        subject: "Google Play의 개인 정보 보호 설정 작동 방식 관련 업데이트",
        fromAddress: "google-noreply@google.com",
      })
    ).toMatchObject({ isFiltered: true, reasonCode: "NO_REPLY_NOTICE" });

    expect(
      evaluateMailNoiseFilter({
        subject:
          "[참조자 등록] '김보람 선임'이(가) 작성한 '매출채권 특채 승인 요청의 건'의 참조자로 등록되었습니다.",
        fromAddress: "borami@duksan.kr",
      })
    ).toMatchObject({ isFiltered: true, reasonCode: "GROUPWARE_APPROVAL_NOTICE" });

    expect(
      evaluateMailNoiseFilter({
        subject: "Re: 고정자산별 감가상각 사용 비율 배분 관련 사항",
        fromAddress: "gyhan@duksan.kr",
        bodyText: "검토 후 회신 부탁드립니다.",
      }).isFiltered
    ).toBe(false);
  });

  it("normalizes chained Re:/Fw: threads and prevents Re: Re: accumulation", () => {
    const t1 = computeMailThreadKey({
      subject: "Re: Re: Re: Re: Avanotor 규격 브랜드 설정변경",
    });
    const t2 = computeMailThreadKey({
      subject: "Fw: Re: Avanotor 규격 브랜드 설정변경",
    });
    expect(t1).toBe(t2);
    expect(normalizeSubjectForThread("Re: Re: [외부] 견적 문의")).toBe("견적 문의");
    expect(buildReplySubject("Re: Re: Re: Avanotor 규격 브랜드 설정변경")).toBe(
      "Re: Avanotor 규격 브랜드 설정변경"
    );
  });

  it("matches FAQ knowledge base items and extracts CAS / brand tokens for ERP RAG", () => {
    const matches = scoreKnowledgeMatches(
      {
        subject: "[견적/COA 요청] HPLC 등급 Acetone (CAS 67-64-1) 및 Avanotor 규격 문의",
        bodyText: "Lot별 시험성적서(COA)와 납기 일정 확인 부탁드립니다.",
      },
      [
        {
          kbId: "KB_1",
          category: "품질/COA",
          title: "시험성적서(COA) 발급 기준",
          keywords: "coa, 시험성적서, lot",
          questionPattern: null,
          answerGuide: "Lot 번호 확인 후 당일 발급",
          isActive: true,
        },
        {
          kbId: "KB_2",
          category: "회계",
          title: "감가상각 배분",
          keywords: "감가상각, 고정자산",
          questionPattern: null,
          answerGuide: "가동시간 기준",
          isActive: true,
        },
      ]
    );

    expect(matches.length).toBe(1);
    expect(matches[0].kbId).toBe("KB_1");

    const tokens = extractErpProductSearchTokens({
      subject: "Re: Avanotor 규격 Acetone 67-64-1 문의",
      bodyText: "",
    });
    expect(tokens).toContain("67-64-1");
    expect(tokens).toContain("Avantor");
  });

  it("formats reply HTML and text with signature and quoted original message", () => {
    const formatted = formatReplyHtmlAndText({
      fromName: "홍길동",
      fromAddress: "gdhong@duksan.kr",
      to: "gyhan@duksan.kr",
      subject: "Re: 테스트",
      draftBodyText: "안녕하세요.\n검토 완료하였습니다.",
      signatureText: "덕산약품 홍길동 드림",
      originalFrom: "한규영 <gyhan@duksan.kr>",
      originalSubject: "테스트",
      originalBodyText: "원본 메일 내용입니다.",
    });
    expect(formatted.text).toContain("검토 완료하였습니다.");
    expect(formatted.text).toContain("----- Original Message -----");
    expect(formatted.html).toContain("덕산약품 홍길동 드림");
  });
});
