"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  FileText,
  FileSignature,
  Paperclip,
  ShieldCheck,
  Search,
  Plus,
  RefreshCw,
  ExternalLink,
  Table2,
  Code2,
  Edit2,
  Trash2,
  X,
  CheckCircle2,
  Eye,
} from "lucide-react";
import {
  getItDocuments,
  saveItDocument,
  deleteItDocument,
} from "@/app/actions/it/it-actions";
import {
  IT_DOC_CATEGORIES,
  IT_STATUS_OPTIONS,
  IT_STATUS_STYLE,
  type ItDocumentDetailDto,
  type ItDocumentSummaryDto,
} from "@/lib/it-asset-config";
import { ItLedgerPanel } from "./it-ledger-panel";
import { ItDocViewerModal } from "./it-doc-viewer-modal";
import { useItGridLayout, type ItGridColumnDef } from "./use-it-grid-layout";
import {
  ItGridLayoutControls,
  ItResizableTh,
  ItRowResizeHandle,
  ItFilterBanner,
  ItCornerMenuTh,
  ItRowNumberTd,
} from "./it-grid-layout-controls";
import {
  SHEET_AUDIT_COLUMN_DEFS,
  getAuditCellDisplayValue,
  useSheetFilter,
} from "@/components/ui/sheet-layout";

const DOC_COLUMNS: ItGridColumnDef[] = [
  { id: "docId", label: "문서ID", defaultWidth: 96, minWidth: 76 },
  { id: "category", label: "문서함", defaultWidth: 125, minWidth: 85 },
  { id: "title", label: "제목 / 설명", defaultWidth: 360, minWidth: 160 },
  { id: "authorDate", label: "작성자 · 등록일", defaultWidth: 155, minWidth: 110 },
  { id: "composition", label: "구성", defaultWidth: 130, minWidth: 90, align: "center" },
  { id: "status", label: "관리상태", defaultWidth: 96, minWidth: 76 },
  { id: "owner", label: "담당/확인일", defaultWidth: 115, minWidth: 85, defaultVisible: false },
  { id: "officialDocNo", label: "문서번호", defaultWidth: 140, minWidth: 90, defaultVisible: false },
  ...SHEET_AUDIT_COLUMN_DEFS,
];

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function It0005Screen() {
  const [subTab, setSubTab] = useState<"DOCUMENTS" | "CONTRACT" | "ATTACHMENT">("DOCUMENTS");

  // Documents state
  const [docs, setDocs] = useState<ItDocumentSummaryDto[]>([]);
  const [currentUserName, setCurrentUserName] = useState("");
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docSearch, setDocSearch] = useState("");
  const [catFilter, setCatFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [viewerDocId, setViewerDocId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const docGridLayout = useItGridLayout("documents", DOC_COLUMNS, 44);

  // Document create/edit modal
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docForm, setDocForm] = useState({
    docId: "",
    category: "업무 메뉴얼",
    title: "",
    author: "",
    regDate: todayIso(),
    version: "VER 1",
    retention: "영구",
    officialDocNo: "",
    summary: "",
    fullBody: "",
    status: "확인완료",
    ownerName: "",
    checkedAt: todayIso(),
    webUrl: "",
    reason: "",
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((p) => (p === msg ? null : p)), 3000);
  };

  const loadDocs = () => {
    setLoadingDocs(true);
    getItDocuments()
      .then((res) => {
        setDocs(res.documents);
        setCurrentUserName(res.currentUserName);
      })
      .finally(() => setLoadingDocs(false));
  };

  useEffect(() => {
    loadDocs();
  }, []);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const d of docs) {
      map[d.category] = (map[d.category] || 0) + 1;
    }
    return map;
  }, [docs]);

  const baseFilteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return docs.filter((d) => {
      if (catFilter !== "ALL" && d.category !== catFilter) return false;
      if (statusFilter !== "ALL" && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.docId.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (d.author && d.author.toLowerCase().includes(q)) ||
        (d.summary && d.summary.toLowerCase().includes(q)) ||
        (d.officialDocNo && d.officialDocNo.toLowerCase().includes(q))
      );
    });
  }, [docs, docSearch, catFilter, statusFilter]);

  const docColumnIds = useMemo(() => DOC_COLUMNS.map((c) => c.id), []);
  const docSheetFilter = useSheetFilter<ItDocumentSummaryDto>({
    items: baseFilteredDocs,
    columnIds: docColumnIds,
    getCellValue: (d, colId) => {
      if (colId === "docId") return d.docId;
      if (colId === "category") return d.category;
      if (colId === "title") return [d.title, d.summary || ""].filter(Boolean).join(" ");
      if (colId === "authorDate") return [d.author || "", d.regDate || "", d.version || ""].filter(Boolean).join(" ");
      if (colId === "composition") return `표${d.tableCount} 첨부${d.attachmentCount}${d.hasHtmlSource ? " HTML" : ""}`;
      if (colId === "status") return d.status || "";
      if (colId === "owner") return [d.ownerName || "", d.checkedAt || ""].filter(Boolean).join(" ");
      if (colId === "officialDocNo") return d.officialDocNo || "";
      const audit = getAuditCellDisplayValue(colId, d);
      return audit ? audit.text : "";
    },
  });
  const filteredDocs = docSheetFilter.filteredItems;

  const openNewDocModal = () => {
    setDocForm({
      docId: "",
      category: "업무 메뉴얼",
      title: "",
      author: currentUserName,
      regDate: todayIso(),
      version: "VER 1",
      retention: "영구",
      officialDocNo: "",
      summary: "",
      fullBody: "",
      status: "확인완료",
      ownerName: currentUserName,
      checkedAt: todayIso(),
      webUrl: "",
      reason: "신규 문서 등록",
    });
    setDocModalOpen(true);
  };

  const openEditDocFromDetail = (detail: ItDocumentDetailDto) => {
    setViewerDocId(null);
    setDocForm({
      docId: detail.docId,
      category: detail.category || "업무 메뉴얼",
      title: detail.title || "",
      author: detail.author || "",
      regDate: detail.regDate || "",
      version: detail.version || "VER 1",
      retention: detail.retention || "영구",
      officialDocNo: detail.officialDocNo || "",
      summary: detail.summary || "",
      fullBody: detail.fullBody || "",
      status: detail.status || "미확인",
      ownerName: detail.ownerName || currentUserName,
      checkedAt: detail.checkedAt || todayIso(),
      webUrl: detail.webUrl || "",
      reason: "",
    });
    setDocModalOpen(true);
  };

  const handleSaveDoc = () => {
    if (!docForm.title.trim()) {
      alert("문서 제목을 입력해 주세요.");
      return;
    }
    startTransition(async () => {
      const res = await saveItDocument(docForm);
      if (res.success) {
        setDocModalOpen(false);
        showToast(`[${res.docId}] 문서 저장 및 변경이력 기록 완료`);
        loadDocs();
      } else {
        alert(res.error || "문서 저장 실패");
      }
    });
  };

  const handleDeleteDoc = (doc: ItDocumentSummaryDto) => {
    if (!window.confirm(`[${doc.docId}] ${doc.title} 문서를 삭제하시겠습니까?`)) return;
    startTransition(async () => {
      const res = await deleteItDocument(doc.docId);
      if (res.success) {
        showToast(`[${doc.docId}] 삭제 완료`);
        loadDocs();
      } else {
        alert(res.error || "삭제 실패");
      }
    });
  };

  return (
    <div className="h-full flex flex-col bg-white overflow-hidden">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold shadow-lg flex items-center gap-2">
          <CheckCircle2 className="size-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="px-4 md:px-6 pt-3 pb-0 bg-white border-b border-slate-200">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold">
              <ShieldCheck className="size-3" /> IT팀 전용
            </span>
            <h1 className="text-sm md:text-base font-bold text-slate-900">
              IT 문서 · 매뉴얼 · 계약 · 자료실
            </h1>
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            문서 60건 원문·표·HTML + 유지보수 계약 6건 + 첨부파일 115건 통합 관리
          </span>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            onClick={() => setSubTab("DOCUMENTS")}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              subTab === "DOCUMENTS"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <FileText className="size-3.5" />
            문서 · 매뉴얼 통합함 ({docs.length})
          </button>
          <button
            onClick={() => setSubTab("CONTRACT")}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              subTab === "CONTRACT"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <FileSignature className="size-3.5" />
            유지보수 계약관리
          </button>
          <button
            onClick={() => setSubTab("ATTACHMENT")}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              subTab === "ATTACHMENT"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Paperclip className="size-3.5" />
            첨부 자료목록 (115)
          </button>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0">
        {subTab === "DOCUMENTS" ? (
          <div className="flex flex-col h-full min-h-0">
            {/* Category Pills */}
            <div className="px-4 py-2 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => setCatFilter("ALL")}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                  catFilter === "ALL"
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                }`}
              >
                전체 ({docs.length})
              </button>
              {IT_DOC_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCatFilter(cat)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                    catFilter === cat
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                  }`}
                >
                  {cat} ({categoryCounts[cat] || 0})
                </button>
              ))}
            </div>

            {/* Search & Action Bar */}
            <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                <div className="relative flex-1 max-w-md">
                  <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={docSearch}
                    onChange={(e) => setDocSearch(e.target.value)}
                    placeholder="문서ID, 제목, 작성자, 요약, 문서번호 검색..."
                    className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                  {docSearch && (
                    <button
                      onClick={() => setDocSearch("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">상태 전체</option>
                  {IT_STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <ItGridLayoutControls layout={docGridLayout} filter={docSheetFilter} />
                <button
                  onClick={loadDocs}
                  disabled={loadingDocs}
                  className="p-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer"
                  title="새로고침"
                >
                  <RefreshCw className={`size-3.5 ${loadingDocs ? "animate-spin" : ""}`} />
                </button>
                <button
                  onClick={openNewDocModal}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
                >
                  <Plus className="size-3.5" /> 신규 문서 등록
                </button>
              </div>
            </div>

            <ItFilterBanner layout={docGridLayout} filter={docSheetFilter} />

            {/* Documents Table */}
            <div className="flex-1 min-h-0 overflow-auto">
              {loadingDocs ? (
                <div className="p-12 text-center text-xs text-slate-500">문서 목록 로딩 중...</div>
              ) : filteredDocs.length === 0 ? (
                <div className="p-12 text-center text-xs text-slate-400">
                  검색 조건에 맞는 문서가 없습니다.
                </div>
              ) : (
                <table
                  data-sheet-managed="native"
                  className="text-xs border-collapse table-fixed"
                  style={{ width: `${docGridLayout.totalVisibleWidth + 190}px` }}
                >
                  <thead className="sticky top-0 z-10 bg-slate-100/95 border-b border-slate-200 text-slate-700">
                    <tr>
                      <ItCornerMenuTh layout={docGridLayout} filter={docSheetFilter} />
                      {docGridLayout.visibleColumns.map((col) => (
                        <ItResizableTh key={col.id} col={col} layout={docGridLayout} filter={docSheetFilter} />
                      ))}
                      <th className="w-[150px] px-3 py-2 text-right font-bold whitespace-nowrap">
                        열람 · 작업
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDocs.map((d, rowIdx) => (
                      <tr
                        key={d.docId}
                        style={{ height: `${docGridLayout.rowHeight}px` }}
                        className="hover:bg-indigo-50/30 transition-colors"
                      >
                        <ItRowNumberTd num={rowIdx + 1} layout={docGridLayout} />
                        {docGridLayout.visibleColumns.map((col, cIdx) => {
                          const w = docGridLayout.widths[col.id] ?? col.defaultWidth;
                          const st = { width: `${w}px`, maxWidth: `${w}px` };
                          const resizeHandle =
                            cIdx === 0 ? <ItRowResizeHandle layout={docGridLayout} /> : null;

                          if (col.id === "docId") {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className="relative px-3 py-1 font-mono text-[11px] font-bold text-indigo-700 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                              >
                                {d.docId}
                                {resizeHandle}
                              </td>
                            );
                          }
                          if (col.id === "category") {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className="relative px-3 py-1 whitespace-nowrap overflow-hidden border-r border-slate-100"
                              >
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                                  {d.category}
                                </span>
                                {resizeHandle}
                              </td>
                            );
                          }
                          if (col.id === "title") {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className="relative px-3 py-1 overflow-hidden border-r border-slate-100"
                                title={d.title}
                              >
                                <button
                                  onClick={() => setViewerDocId(d.docId)}
                                  className="text-left font-bold text-slate-900 hover:text-indigo-700 cursor-pointer block truncate max-w-full"
                                >
                                  {d.title}
                                </button>
                                {d.summary && docGridLayout.rowHeight >= 36 && (
                                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                    {d.summary}
                                  </div>
                                )}
                                {resizeHandle}
                              </td>
                            );
                          }
                          if (col.id === "authorDate") {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className="relative px-3 py-1 whitespace-nowrap overflow-hidden text-[11px] text-slate-600 border-r border-slate-100"
                              >
                                <div className="truncate">{d.author || "-"}</div>
                                {docGridLayout.rowHeight >= 36 && (
                                  <div className="text-[10px] text-slate-400 font-mono truncate">
                                    {d.regDate || "-"} {d.version ? `· ${d.version}` : ""}
                                  </div>
                                )}
                                {resizeHandle}
                              </td>
                            );
                          }
                          if (col.id === "composition") {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className="relative px-3 py-1 whitespace-nowrap text-center overflow-hidden border-r border-slate-100"
                              >
                                <div className="inline-flex items-center gap-1 text-[10px]">
                                  {d.tableCount > 0 && (
                                    <span
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold"
                                      title="원문 표 수"
                                    >
                                      <Table2 className="size-3" /> {d.tableCount}
                                    </span>
                                  )}
                                  {d.attachmentCount > 0 && (
                                    <span
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold"
                                      title="첨부파일 수"
                                    >
                                      <Paperclip className="size-3" /> {d.attachmentCount}
                                    </span>
                                  )}
                                  {d.hasHtmlSource && (
                                    <span
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 font-semibold"
                                      title="HTML 소스 포함"
                                    >
                                      <Code2 className="size-3" /> HTML
                                    </span>
                                  )}
                                </div>
                                {resizeHandle}
                              </td>
                            );
                          }
                          if (col.id === "status") {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className="relative px-3 py-1 whitespace-nowrap overflow-hidden border-r border-slate-100"
                              >
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                    IT_STATUS_STYLE[d.status] || IT_STATUS_STYLE["미확인"]
                                  }`}
                                >
                                  {d.status}
                                </span>
                                {resizeHandle}
                              </td>
                            );
                          }
                          if (col.id === "owner") {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className="relative px-3 py-1 whitespace-nowrap overflow-hidden text-[11px] text-slate-600 border-r border-slate-100"
                              >
                                <div className="truncate">{d.ownerName || "-"}</div>
                                {docGridLayout.rowHeight >= 36 && d.checkedAt && (
                                  <div className="text-[10px] text-slate-400 font-mono truncate">
                                    {d.checkedAt}
                                  </div>
                                )}
                                {resizeHandle}
                              </td>
                            );
                          }
                          const auditCell = getAuditCellDisplayValue(col.id, d);
                          if (auditCell) {
                            return (
                              <td
                                key={col.id}
                                style={st}
                                className={`relative px-3 py-1 whitespace-nowrap overflow-hidden text-ellipsis text-[11px] border-r border-slate-100 ${
                                  auditCell.text
                                    ? `text-slate-500 ${auditCell.isTimestamp ? "font-mono" : ""}`
                                    : "text-slate-300"
                                }`}
                                title={auditCell.text || `${col.label} 정보 없음`}
                              >
                                {auditCell.text || "-"}
                                {resizeHandle}
                              </td>
                            );
                          }
                          return (
                            <td
                              key={col.id}
                              style={st}
                              className="relative px-3 py-1 font-mono text-[11px] text-slate-600 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                              title={d.officialDocNo || ""}
                            >
                              {d.officialDocNo || "-"}
                              {resizeHandle}
                            </td>
                          );
                        })}
                        <td className="px-3 py-1 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => setViewerDocId(d.docId)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-[11px] font-semibold cursor-pointer"
                            >
                              <Eye className="size-3" /> 전문보기
                            </button>
                            {d.webUrl && (
                              <a
                                href={d.webUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1 rounded text-slate-500 hover:text-indigo-600 hover:bg-slate-100"
                                title="다우오피스 원문 열기"
                              >
                                <ExternalLink className="size-3.5" />
                              </a>
                            )}
                            <button
                              onClick={() => handleDeleteDoc(d)}
                              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="삭제"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        ) : subTab === "CONTRACT" ? (
          <ItLedgerPanel
            sheetKey="CONTRACT"
            extraBanner={
              <div className="px-4 py-1.5 bg-indigo-50/70 border-b border-indigo-100 text-[11px] text-indigo-800">
                계약 종료일(`YYYY-MM-DD`)을 입력하면 자동으로 <strong>만료 D-Day 알림 배지</strong>가 표시됩니다. 각 계약의 원본 PDF는 우측 `DOC-053~058` 원문 보기에서 다운로드할 수 있습니다.
              </div>
            }
          />
        ) : (
          <ItLedgerPanel sheetKey="ATTACHMENT" />
        )}
      </div>

      {/* Document Viewer Modal */}
      <ItDocViewerModal
        docId={viewerDocId}
        onClose={() => setViewerDocId(null)}
        onEdit={openEditDocFromDetail}
      />

      {/* Create / Edit Document Modal */}
      {docModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 md:p-6">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <Edit2 className="size-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  {docForm.docId ? `[${docForm.docId}] 문서 편집` : "신규 IT 문서/매뉴얼 등록"}
                </h3>
              </div>
              <button
                onClick={() => setDocModalOpen(false)}
                className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">분류(문서함)</label>
                  <select
                    value={docForm.category}
                    onChange={(e) => setDocForm({ ...docForm, category: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {IT_DOC_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">문서 제목 *</label>
                  <input
                    type="text"
                    value={docForm.title}
                    onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">작성자</label>
                  <input
                    type="text"
                    value={docForm.author}
                    onChange={(e) => setDocForm({ ...docForm, author: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">등록일</label>
                  <input
                    type="text"
                    value={docForm.regDate}
                    onChange={(e) => setDocForm({ ...docForm, regDate: e.target.value })}
                    placeholder="YYYY-MM-DD"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">버전</label>
                  <input
                    type="text"
                    value={docForm.version}
                    onChange={(e) => setDocForm({ ...docForm, version: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">보존연한</label>
                  <input
                    type="text"
                    value={docForm.retention}
                    onChange={(e) => setDocForm({ ...docForm, retention: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">문서 설명 / 요약</label>
                <textarea
                  rows={2}
                  value={docForm.summary}
                  onChange={(e) => setDocForm({ ...docForm, summary: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">전체 본문 (매뉴얼/규칙/명령어)</label>
                <textarea
                  rows={8}
                  value={docForm.fullBody}
                  onChange={(e) => setDocForm({ ...docForm, fullBody: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono text-[11px]"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">관리상태</label>
                  <select
                    value={docForm.status}
                    onChange={(e) => setDocForm({ ...docForm, status: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {IT_STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">담당자</label>
                  <input
                    type="text"
                    value={docForm.ownerName}
                    onChange={(e) => setDocForm({ ...docForm, ownerName: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">확인일</label>
                  <input
                    type="date"
                    value={docForm.checkedAt}
                    onChange={(e) => setDocForm({ ...docForm, checkedAt: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">다우오피스 원문 URL</label>
                  <input
                    type="text"
                    value={docForm.webUrl}
                    onChange={(e) => setDocForm({ ...docForm, webUrl: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">변경 사유</label>
                  <input
                    type="text"
                    value={docForm.reason}
                    onChange={(e) => setDocForm({ ...docForm, reason: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                onClick={() => setDocModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                취소
              </button>
              <button
                disabled={isPending}
                onClick={handleSaveDoc}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {isPending ? "저장 중..." : "저장"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
