"use client";

import { useEffect, useState } from "react";
import {
  X,
  ExternalLink,
  FileText,
  Table2,
  Code2,
  Paperclip,
  Copy,
  Check,
  Loader2,
  Eye,
  Calendar,
  User,
  Tag,
  ShieldCheck,
} from "lucide-react";
import { getItDocumentDetail } from "@/app/actions/it/it-actions";
import { IT_STATUS_STYLE, type ItDocumentDetailDto } from "@/lib/it-asset-config";

type ItDocViewerModalProps = {
  docId: string | null;
  onClose: () => void;
  onEdit?: (doc: ItDocumentDetailDto) => void;
};

export function ItDocViewerModal({ docId, onClose, onEdit }: ItDocViewerModalProps) {
  const [doc, setDoc] = useState<ItDocumentDetailDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"BODY" | "TABLES" | "HTML" | "FILES">("BODY");
  const [htmlPreview, setHtmlPreview] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!docId) {
      setDoc(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    getItDocumentDetail(docId)
      .then((res) => {
        if (!active) return;
        setDoc(res);
        if (res) {
          if (res.htmlSource) setTab("HTML");
          else if (res.fullBody && res.fullBody.trim()) setTab("BODY");
          else if (res.rawTables.length > 0) setTab("TABLES");
          else if (res.attachments.length > 0) setTab("FILES");
          else setTab("BODY");
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "문서를 불러오지 못했습니다.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [docId]);

  if (!docId) return null;

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-2 md:p-6">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 md:px-6 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/80">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                {docId}
              </span>
              {doc?.category && (
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                  {doc.category}
                </span>
              )}
              {doc?.status && (
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                    IT_STATUS_STYLE[doc.status] || IT_STATUS_STYLE["미확인"]
                  }`}
                >
                  {doc.status}
                </span>
              )}
              {doc?.version && (
                <span className="text-[11px] text-slate-500 font-mono">{doc.version}</span>
              )}
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 truncate">
              {loading ? "문서 로딩 중..." : doc?.title || docId}
            </h3>
            {doc && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-[11px] text-slate-500">
                {doc.author && (
                  <span className="inline-flex items-center gap-1">
                    <User className="size-3" /> {doc.author}
                  </span>
                )}
                {doc.regDate && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="size-3" /> 등록일: {doc.regDate}
                  </span>
                )}
                {doc.retention && (
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="size-3" /> 보존: {doc.retention}
                  </span>
                )}
                {doc.officialDocNo && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Tag className="size-3" /> {doc.officialDocNo}
                  </span>
                )}
                {doc.ownerName && <span>담당: {doc.ownerName}</span>}
                {doc.checkedAt && <span>확인일: {doc.checkedAt}</span>}
                {doc.linkedItemCount > 0 && (
                  <span className="text-indigo-600 font-medium">
                    연결 대장 항목 {doc.linkedItemCount}건
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {doc?.webUrl && (
              <a
                href={doc.webUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
              >
                <ExternalLink className="size-3.5" />
                다우오피스 원문
              </a>
            )}
            {doc && onEdit && (
              <button
                onClick={() => onEdit(doc)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                문서 편집
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        {doc && !loading && (
          <div className="px-4 md:px-6 pt-2 border-b border-slate-200 flex items-center gap-1 bg-white overflow-x-auto">
            <button
              onClick={() => setTab("BODY")}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                tab === "BODY"
                  ? "border-indigo-600 text-indigo-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <FileText className="size-3.5" />
              원문 본문
            </button>
            <button
              onClick={() => setTab("TABLES")}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                tab === "TABLES"
                  ? "border-indigo-600 text-indigo-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Table2 className="size-3.5" />
              원문 표 ({doc.rawTables.length})
            </button>
            {doc.htmlSource && (
              <button
                onClick={() => setTab("HTML")}
                className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  tab === "HTML"
                    ? "border-indigo-600 text-indigo-700"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Code2 className="size-3.5" />
                HTML 소스 / 미리보기
              </button>
            )}
            <button
              onClick={() => setTab("FILES")}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                tab === "FILES"
                  ? "border-indigo-600 text-indigo-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Paperclip className="size-3.5" />
              첨부파일 ({doc.attachments.length})
            </button>
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 bg-slate-50/40">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Loader2 className="size-6 animate-spin text-indigo-600" />
              <span className="text-xs">문서 원문을 불러오는 중입니다...</span>
            </div>
          ) : error ? (
            <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {error}
            </div>
          ) : !doc ? (
            <div className="py-12 text-center text-xs text-slate-500">
              문서 정보를 찾을 수 없습니다.
            </div>
          ) : (
            <>
              {doc.summary && (
                <div className="mb-4 p-3 rounded-lg bg-indigo-50/60 border border-indigo-100 text-xs text-slate-700 leading-relaxed">
                  <span className="font-bold text-indigo-800 mr-1.5">문서 설명:</span>
                  {doc.summary}
                </div>
              )}

              {tab === "BODY" && (
                <div className="bg-white rounded-lg border border-slate-200 p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-700">원문 본문</span>
                    {doc.fullBody && (
                      <button
                        onClick={() => copyText("body", doc.fullBody || "")}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        {copiedKey === "body" ? (
                          <>
                            <Check className="size-3 text-emerald-600" /> 복사됨
                          </>
                        ) : (
                          <>
                            <Copy className="size-3" /> 본문 복사
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  {doc.fullBody && doc.fullBody.trim() ? (
                    <pre className="whitespace-pre-wrap break-words font-sans text-xs md:text-[13px] text-slate-800 leading-relaxed bg-slate-50/70 p-3.5 rounded-lg border border-slate-100">
                      {doc.fullBody}
                    </pre>
                  ) : (
                    <p className="text-xs text-slate-400 py-6 text-center">
                      등록된 텍스트 본문이 없습니다. 상단 [원문 표] 또는 [첨부파일] 탭을 확인하세요.
                    </p>
                  )}
                </div>
              )}

              {tab === "TABLES" && (
                <div className="space-y-4">
                  {doc.rawTables.length === 0 ? (
                    <div className="bg-white rounded-lg border border-slate-200 py-10 text-center text-xs text-slate-400">
                      수록된 원문 표가 없습니다.
                    </div>
                  ) : (
                    doc.rawTables.map((tbl, idx) => (
                      <div
                        key={idx}
                        className="bg-white rounded-lg border border-slate-200 overflow-hidden"
                      >
                        <div className="px-3.5 py-2 bg-slate-100/80 border-b border-slate-200 text-xs font-bold text-slate-700 flex items-center justify-between">
                          <span>{tbl.title || `표 ${idx + 1}`}</span>
                          <span className="text-[11px] font-normal text-slate-500">
                            {tbl.rows.length}행
                          </span>
                        </div>
                        <div className="overflow-x-auto max-h-[420px]">
                          <table className="w-full text-[11px] border-collapse">
                            <tbody>
                              {tbl.rows.slice(0, 300).map((row, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className={
                                    rIdx === 0
                                      ? "bg-slate-50 font-semibold text-slate-800 border-b border-slate-200"
                                      : "border-b border-slate-100 hover:bg-indigo-50/30"
                                  }
                                >
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="px-2.5 py-1.5 border-r border-slate-100 last:border-r-0 whitespace-pre-wrap align-top max-w-[320px]"
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {tbl.rows.length > 300 && (
                            <div className="p-2 text-center text-[11px] text-slate-500 bg-slate-50">
                              표시 성능을 위해 상위 300행만 표시합니다. 전체 데이터는 각 전용 관리 대장에서 검색·편집할 수 있습니다.
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === "HTML" && doc.htmlSource && (
                <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setHtmlPreview(true)}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                          htmlPreview
                            ? "bg-indigo-600 text-white"
                            : "bg-white text-slate-600 border border-slate-200"
                        }`}
                      >
                        <Eye className="size-3" /> 양식 미리보기
                      </button>
                      <button
                        onClick={() => setHtmlPreview(false)}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                          !htmlPreview
                            ? "bg-indigo-600 text-white"
                            : "bg-white text-slate-600 border border-slate-200"
                        }`}
                      >
                        <Code2 className="size-3" /> HTML 원문 코드
                      </button>
                    </div>
                    <button
                      onClick={() => copyText("html", doc.htmlSource || "")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {copiedKey === "html" ? (
                        <>
                          <Check className="size-3 text-emerald-600" /> HTML 복사됨
                        </>
                      ) : (
                        <>
                          <Copy className="size-3" /> HTML 코드 복사
                        </>
                      )}
                    </button>
                  </div>
                  {htmlPreview ? (
                    <div className="p-3 bg-white overflow-x-auto">
                      <iframe
                        title="HTML Preview"
                        sandbox=""
                        srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{margin:8px;font-family:"맑은 고딕",sans-serif;}</style></head><body>${doc.htmlSource}</body></html>`}
                        className="w-full h-[460px] border border-slate-200 rounded"
                      />
                    </div>
                  ) : (
                    <pre className="p-3.5 text-[11px] font-mono text-slate-800 bg-slate-950 text-emerald-300 overflow-auto max-h-[460px] whitespace-pre-wrap break-all">
                      {doc.htmlSource}
                    </pre>
                  )}
                </div>
              )}

              {tab === "FILES" && (
                <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                  {doc.attachments.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      연결된 첨부파일이 없습니다.
                    </div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="text-left px-3 py-2 font-semibold">자료ID</th>
                          <th className="text-left px-3 py-2 font-semibold">파일명</th>
                          <th className="text-left px-3 py-2 font-semibold">크기</th>
                          <th className="text-left px-3 py-2 font-semibold">유형</th>
                          <th className="text-right px-3 py-2 font-semibold">다운로드</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {doc.attachments.map((att) => (
                          <tr key={att.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                              {att.id}
                            </td>
                            <td className="px-3 py-2 font-medium text-slate-800">
                              {att.fields["파일명"] || att.title}
                            </td>
                            <td className="px-3 py-2 text-slate-500">
                              {att.fields["원문 크기"] || "-"}
                            </td>
                            <td className="px-3 py-2 text-slate-500">
                              {att.fields["유형"] || "첨부"}
                            </td>
                            <td className="px-3 py-2 text-right">
                              {att.sourceUrl ? (
                                <a
                                  href={att.sourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-semibold text-[11px]"
                                >
                                  <ExternalLink className="size-3" /> 열기
                                </a>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
