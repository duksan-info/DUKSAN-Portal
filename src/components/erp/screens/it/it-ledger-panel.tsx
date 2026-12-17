"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  RefreshCw,
  Download,
  Copy,
  Check,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  X,
  AlertTriangle,
  ArrowRightCircle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  getItLedgerItems,
  saveItLedgerItem,
  bulkSaveItLedgerItems,
  deleteItLedgerItem,
  bulkUpdateItLedgerStatus,
  promoteCompareToLicense,
} from "@/app/actions/it/it-actions";
import {
  IT_SHEET_CONFIG,
  IT_STATUS_OPTIONS,
  IT_STATUS_STYLE,
  type ItLedgerItemDto,
  type ItSheetKey,
} from "@/lib/it-asset-config";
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
  SHEET_AUDIT_CSV_HEADERS,
  getAuditCellDisplayValue,
  getAuditCsvValues,
  useSheetFilter,
  parseExcelClipboardText,
  isMultiCellExcelPaste,
  stripMatchingHeaderRow,
} from "@/components/ui/sheet-layout";

type LedgerDraftRow = {
  tempId: string;
  id: string;
  status: string;
  ownerName: string;
  checkedAt: string;
  docId: string;
  fields: Record<string, string>;
};

const AUDIT_COL_IDS = new Set<string>(SHEET_AUDIT_COLUMN_DEFS.map((c) => c.id));

type ItLedgerPanelProps = {
  sheetKey: ItSheetKey;
  extraBanner?: React.ReactNode;
  customSummarySlot?: (items: ItLedgerItemDto[]) => React.ReactNode;
  externalFilterFn?: (item: ItLedgerItemDto) => boolean;
  onChanged?: () => void;
};

const PAGE_SIZE = 50;

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function ItLedgerPanel({
  sheetKey,
  extraBanner,
  customSummarySlot,
  externalFilterFn,
  onChanged,
}: ItLedgerPanelProps) {
  const meta = IT_SHEET_CONFIG[sheetKey];
  const [items, setItems] = useState<ItLedgerItemDto[]>([]);
  const [currentUserName, setCurrentUserName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Filters & Pagination
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);

  // Selection, Secrets, Copy, Toast
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [revealedSecrets, setRevealedSecrets] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Doc Viewer Modal
  const [viewerDocId, setViewerDocId] = useState<string | null>(null);

  // Inline 'A' Draft Rows (행추가 · 엑셀 다중 붙여넣기 일괄 입력)
  const [draftRows, setDraftRows] = useState<LedgerDraftRow[]>([]);

  // Create/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formFields, setFormFields] = useState<Record<string, string>>({});
  const [formStatus, setFormStatus] = useState("미확인");
  const [formOwner, setFormOwner] = useState("");
  const [formCheckedAt, setFormCheckedAt] = useState("");
  const [formDocId, setFormDocId] = useState("");
  const [formSourceUrl, setFormSourceUrl] = useState("");
  const [formReason, setFormReason] = useState("");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3000);
  };

  const loadItems = () => {
    setLoading(true);
    setError(null);
    getItLedgerItems(sheetKey)
      .then((res) => {
        setItems(res.items);
        setCurrentUserName(res.currentUserName);
        setSelectedIds(new Set());
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "데이터 조회 중 오류가 발생했습니다.");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setSearch("");
    setStatusFilter("ALL");
    setCategoryFilter("ALL");
    setPage(1);
    setSelectedIds(new Set());
    setDraftRows([]);
    loadItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetKey]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      if (it.category && it.category.trim()) set.add(it.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ko"));
  }, [items]);

  const statusCounts = useMemo(() => {
    const counts = { total: items.length, confirmed: 0, unconfirmed: 0, ended: 0 };
    for (const it of items) {
      if (it.status === "미확인") counts.unconfirmed++;
      else if (it.status === "종료") counts.ended++;
      else counts.confirmed++;
    }
    return counts;
  }, [items]);

  const baseFilteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (statusFilter !== "ALL") {
        if (statusFilter === "CONFIRMED_ANY") {
          if (it.status === "미확인" || it.status === "종료") return false;
        } else if (it.status !== statusFilter) {
          return false;
        }
      }
      if (categoryFilter !== "ALL" && (it.category || "") !== categoryFilter) {
        return false;
      }
      if (externalFilterFn && !externalFilterFn(it)) return false;
      if (!q) return true;
      if (
        it.id.toLowerCase().includes(q) ||
        (it.docId && it.docId.toLowerCase().includes(q)) ||
        (it.ownerName && it.ownerName.toLowerCase().includes(q)) ||
        (it.primaryKey && it.primaryKey.toLowerCase().includes(q)) ||
        (it.title && it.title.toLowerCase().includes(q))
      ) {
        return true;
      }
      return Object.values(it.fields).some((v) => v && v.toLowerCase().includes(q));
    });
  }, [items, search, statusFilter, categoryFilter, externalFilterFn]);

  const gridColumns = useMemo<ItGridColumnDef[]>(() => {
    const cols: ItGridColumnDef[] = [
      { id: "__id", label: "관리ID", defaultWidth: 105, minWidth: 80, defaultVisible: true },
    ];
    for (const f of meta.fields) {
      const defW = f.multiline ? 240 : f.secret ? 190 : f.isUrl ? 180 : 130;
      cols.push({
        id: `field:${f.key}`,
        label: f.label,
        defaultWidth: defW,
        minWidth: 64,
        defaultVisible: f.showInTable !== false,
        required: Boolean(f.required),
      });
    }
    cols.push(
      { id: "__status", label: "관리상태", defaultWidth: 96, minWidth: 76, defaultVisible: true },
      { id: "__owner", label: "담당/확인일", defaultWidth: 112, minWidth: 84, defaultVisible: true },
      { id: "__source", label: "원문", defaultWidth: 96, minWidth: 72, defaultVisible: true },
      ...SHEET_AUDIT_COLUMN_DEFS
    );
    return cols;
  }, [meta.fields]);

  const gridLayout = useItGridLayout(`ledger:${sheetKey}`, gridColumns, 36);

  const ledgerColumnIds = useMemo(() => gridColumns.map((c) => c.id), [gridColumns]);
  const sheetFilter = useSheetFilter<ItLedgerItemDto>({
    items: baseFilteredItems,
    columnIds: ledgerColumnIds,
    getCellValue: (it, colId) => {
      if (colId === "__id") return it.id;
      if (colId === "__status") return it.status || "";
      if (colId === "__owner") return [it.ownerName || "", it.checkedAt || ""].filter(Boolean).join(" ");
      if (colId === "__source") return it.docId || "";
      const audit = getAuditCellDisplayValue(colId, it);
      if (audit) return audit.text;
      if (colId.startsWith("field:")) {
        return it.fields[colId.slice(6)] ?? "";
      }
      return "";
    },
  });

  useEffect(() => {
    sheetFilter.clearAllFilters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetKey]);

  const filteredItems = sheetFilter.filteredItems;
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(
    () => filteredItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredItems, safePage]
  );

  const fieldMetaMap = useMemo(() => {
    const m = new Map<string, (typeof meta.fields)[number]>();
    for (const f of meta.fields) m.set(f.key, f);
    return m;
  }, [meta.fields]);

  const openCreateModal = () => {
    setEditingId(null);
    const blank: Record<string, string> = {};
    for (const f of meta.fields) blank[f.key] = "";
    setFormFields(blank);
    setFormStatus("확인완료");
    setFormOwner(currentUserName);
    setFormCheckedAt(todayIso());
    setFormDocId("");
    setFormSourceUrl("");
    setFormReason("신규 등록");
    setModalOpen(true);
  };

  const openEditModal = (item: ItLedgerItemDto) => {
    setEditingId(item.id);
    const copy: Record<string, string> = {};
    for (const f of meta.fields) copy[f.key] = item.fields[f.key] ?? "";
    setFormFields(copy);
    setFormStatus(item.status || "미확인");
    setFormOwner(item.ownerName || currentUserName);
    setFormCheckedAt(item.checkedAt || todayIso());
    setFormDocId(item.docId || "");
    setFormSourceUrl(item.sourceUrl || "");
    setFormReason("");
    setModalOpen(true);
  };

  const createBlankDraftRow = (): LedgerDraftRow => {
    const fields: Record<string, string> = {};
    for (const f of meta.fields) fields[f.key] = "";
    return {
      tempId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      id: "",
      status: "확인완료",
      ownerName: currentUserName || "",
      checkedAt: todayIso(),
      docId: "",
      fields,
    };
  };

  const handleAddDraftRow = () => {
    setDraftRows((prev) => [...prev, createBlankDraftRow()]);
  };

  const applyDraftColumnValue = (row: LedgerDraftRow, colId: string, value: string): LedgerDraftRow => {
    const trimmed = value.trim();
    if (colId === "__id") return { ...row, id: trimmed };
    if (colId === "__status") return { ...row, status: trimmed || "미확인" };
    if (colId === "__owner") return { ...row, ownerName: trimmed };
    if (colId === "__doc" || colId === "__source") return { ...row, docId: trimmed };
    if (AUDIT_COL_IDS.has(colId)) return row;
    const fieldKey = colId.startsWith("field:") ? colId.slice(6) : colId;
    return {
      ...row,
      fields: {
        ...row.fields,
        [fieldKey]: value,
      },
    };
  };

  const handleUpdateDraftCell = (tempId: string, colId: string, value: string) => {
    setDraftRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? applyDraftColumnValue(row, colId, value) : row))
    );
  };

  const handleDraftCellPaste = (
    e: React.ClipboardEvent<HTMLInputElement | HTMLSelectElement>,
    rowIdx: number,
    colId: string
  ) => {
    const rawText = e.clipboardData.getData("text");
    if (!isMultiCellExcelPaste(rawText)) return;

    const editableCols = gridLayout.visibleColumns.filter((c) => !AUDIT_COL_IDS.has(c.id));
    const startColIdx = editableCols.findIndex((c) => c.id === colId);
    if (startColIdx < 0) return;

    const parsed = parseExcelClipboardText(rawText);
    if (parsed.length === 0) return;

    e.preventDefault();
    const { rows: dataRows, skippedHeader } = stripMatchingHeaderRow(
      parsed,
      editableCols.slice(startColIdx).map((c) => c.label)
    );
    if (dataRows.length === 0) return;

    setDraftRows((prev) => {
      const next = [...prev];
      while (next.length < rowIdx + dataRows.length) {
        next.push(createBlankDraftRow());
      }
      for (let r = 0; r < dataRows.length; r++) {
        let updated = next[rowIdx + r];
        const pastedCells = dataRows[r];
        for (let c = 0; c < pastedCells.length; c++) {
          const targetCol = editableCols[startColIdx + c];
          if (!targetCol) break;
          updated = applyDraftColumnValue(updated, targetCol.id, pastedCells[c]);
        }
        next[rowIdx + r] = updated;
      }
      return next;
    });

    showToast(
      `엑셀 ${dataRows.length}개 행을 붙여넣었습니다${skippedHeader ? " (헤더 행 자동 제외)" : ""}. 확인 후 [일괄 저장]을 눌러주세요.`
    );
  };

  const handleRemoveDraftRow = (tempId: string) => {
    setDraftRows((prev) => prev.filter((r) => r.tempId !== tempId));
  };

  const requiredFields = useMemo(() => meta.fields.filter((f) => f.required), [meta.fields]);

  const handleSaveDraftRows = () => {
    if (draftRows.length === 0) return;
    const nonEmptyDrafts = draftRows.filter((d) =>
      Object.values(d.fields).some((v) => v.trim() !== "")
    );
    if (nonEmptyDrafts.length === 0) {
      alert("입력된 데이터가 있는 행이 없습니다.");
      return;
    }
    if (requiredFields.length > 0) {
      for (let i = 0; i < nonEmptyDrafts.length; i++) {
        const missing = requiredFields.filter((f) => !(nonEmptyDrafts[i].fields[f.key] || "").trim());
        if (missing.length > 0) {
          alert(
            `신규 입력 ${i + 1}번째 행의 필수 항목(${missing.map((m) => m.label).join(", ")})을 입력해 주세요.`
          );
          return;
        }
      }
    }
    startTransition(async () => {
      const res = await bulkSaveItLedgerItems({
        sheetKey,
        rows: nonEmptyDrafts.map((d) => ({
          id: d.id || undefined,
          status: d.status || "확인완료",
          ownerName: d.ownerName,
          checkedAt: d.checkedAt || todayIso(),
          docId: d.docId,
          fields: d.fields,
        })),
      });
      if (res.success) {
        setDraftRows([]);
        showToast(`${res.count ?? nonEmptyDrafts.length}개 행이 일괄 등록되었습니다.`);
        loadItems();
        onChanged?.();
      } else {
        alert(res.error || "일괄 저장에 실패했습니다.");
      }
    });
  };

  const handleSave = () => {
    if (requiredFields.length > 0) {
      const missing = requiredFields.filter((f) => !(formFields[f.key] || "").trim());
      if (missing.length > 0) {
        alert(`필수 입력 항목(${missing.map((m) => m.label).join(", ")})을 입력해 주세요.`);
        return;
      }
    }
    startTransition(async () => {
      const res = await saveItLedgerItem({
        id: editingId,
        sheetKey,
        status: formStatus,
        ownerName: formOwner,
        checkedAt: formCheckedAt,
        docId: formDocId,
        sourceUrl: formSourceUrl,
        fields: formFields,
        reason: formReason || (editingId ? "정보 수정" : "신규 등록"),
      });
      if (res.success) {
        setModalOpen(false);
        showToast(editingId ? `[${res.id}] 수정 및 변경이력 기록 완료` : `[${res.id}] 신규 등록 완료`);
        loadItems();
        onChanged?.();
      } else {
        alert(res.error || "저장에 실패했습니다.");
      }
    });
  };

  const handleDelete = (item: ItLedgerItemDto) => {
    if (!window.confirm(`[${item.id}] ${item.title || ""} 항목을 삭제하시겠습니까?\n(삭제 내역은 변경이력에 자동 기록됩니다)`)) {
      return;
    }
    startTransition(async () => {
      const res = await deleteItLedgerItem(item.id, sheetKey);
      if (res.success) {
        showToast(`[${item.id}] 삭제 완료`);
        loadItems();
        onChanged?.();
      } else {
        alert(res.error || "삭제 실패");
      }
    });
  };

  const handleBulkStatus = (newStatus: string) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    startTransition(async () => {
      const res = await bulkUpdateItLedgerStatus({
        ids,
        sheetKey,
        status: newStatus,
        ownerName: currentUserName,
      });
      if (res.success) {
        showToast(`${res.updatedCount}건의 상태를 [${newStatus}]로 일괄 갱신했습니다.`);
        loadItems();
        onChanged?.();
      } else {
        alert(res.error || "일괄 변경 실패");
      }
    });
  };

  const handlePromoteCompare = (item: ItLedgerItemDto) => {
    if (!window.confirm(`[${item.id}] 항목을 정식 [라이선스 통합 대장]으로 반영하시겠습니까?`)) {
      return;
    }
    startTransition(async () => {
      const res = await promoteCompareToLicense(item.id);
      if (res.success) {
        showToast(`정식 라이선스 대장 [${res.newLicenseId}]로 반영 완료`);
        loadItems();
        onChanged?.();
      } else {
        alert(res.error || "반영 실패");
      }
    });
  };

  const handleExportCsv = () => {
    const headers = [
      "관리ID",
      ...meta.fields.map((f) => f.label),
      "관리상태",
      "담당자",
      "확인일",
      "문서ID",
      ...SHEET_AUDIT_CSV_HEADERS,
    ];
    const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [headers.map(esc).join(",")];
    for (const it of filteredItems) {
      const row = [
        it.id,
        ...meta.fields.map((f) => it.fields[f.key] ?? ""),
        it.status,
        it.ownerName || "",
        it.checkedAt || "",
        it.docId || "",
        ...getAuditCsvValues(it),
      ];
      lines.push(row.map(esc).join(","));
    }
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DUKSAN_Portal_${meta.sheetName}_${todayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyValue = (key: string, val: string) => {
    navigator.clipboard.writeText(val).catch(() => {});
    setCopiedId(key);
    setTimeout(() => setCopiedId((p) => (p === key ? null : p)), 1500);
  };

  const toggleSecret = (key: string) => {
    setRevealedSecrets((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const allPagedSelected =
    pagedItems.length > 0 && pagedItems.every((it) => selectedIds.has(it.id));

  const toggleSelectAllPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPagedSelected) {
        for (const it of pagedItems) next.delete(it.id);
      } else {
        for (const it of pagedItems) next.add(it.id);
      }
      return next;
    });
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const calcContractDDay = (endDateStr?: string): { text: string; cls: string } | null => {
    if (!endDateStr) return null;
    const m = endDateStr.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    if (!m) return null;
    const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diff < 0) return { text: `만료(${Math.abs(diff)}일 경과)`, cls: "bg-rose-100 text-rose-700" };
    if (diff <= 30) return { text: `D-${diff}`, cls: "bg-amber-100 text-amber-800" };
    return { text: `D-${diff}`, cls: "bg-emerald-50 text-emerald-700" };
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold shadow-lg flex items-center gap-2">
          <CheckCircle2 className="size-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Description & Banner */}
      <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-600">{meta.description}</div>
        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            onClick={() => {
              setStatusFilter("ALL");
              setPage(1);
            }}
            className={`px-2 py-0.5 rounded-full border font-semibold cursor-pointer ${
              statusFilter === "ALL"
                ? "bg-slate-800 text-white border-slate-800"
                : "bg-white text-slate-600 border-slate-200"
            }`}
          >
            전체 {statusCounts.total}
          </button>
          <button
            onClick={() => {
              setStatusFilter("CONFIRMED_ANY");
              setPage(1);
            }}
            className={`px-2 py-0.5 rounded-full border font-semibold cursor-pointer ${
              statusFilter === "CONFIRMED_ANY"
                ? "bg-emerald-600 text-white border-emerald-600"
                : "bg-emerald-50 text-emerald-700 border-emerald-200"
            }`}
          >
            확인/사용 {statusCounts.confirmed}
          </button>
          <button
            onClick={() => {
              setStatusFilter("미확인");
              setPage(1);
            }}
            className={`px-2 py-0.5 rounded-full border font-semibold cursor-pointer ${
              statusFilter === "미확인"
                ? "bg-amber-600 text-white border-amber-600"
                : "bg-amber-50 text-amber-700 border-amber-200"
            }`}
          >
            미확인 {statusCounts.unconfirmed}
          </button>
          {statusCounts.ended > 0 && (
            <button
              onClick={() => {
                setStatusFilter("종료");
                setPage(1);
              }}
              className={`px-2 py-0.5 rounded-full border font-semibold cursor-pointer ${
                statusFilter === "종료"
                  ? "bg-rose-600 text-white border-rose-600"
                  : "bg-rose-50 text-rose-700 border-rose-200"
              }`}
            >
              종료 {statusCounts.ended}
            </button>
          )}
        </div>
      </div>

      {extraBanner}
      {customSummarySlot && customSummarySlot(items)}

      {/* Toolbar */}
      <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={`${meta.shortLabel} 검색 (ID, IP, 이름, 모델, 비고...)`}
              className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
            {search && (
              <button
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {categories.length > 1 && (
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-indigo-500 max-w-[200px]"
            >
              <option value="ALL">분류 전체 ({categories.length})</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}

          {selectedIds.size > 0 && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200">
              <span className="text-[11px] font-bold text-indigo-800">
                {selectedIds.size}건 선택
              </span>
              <button
                disabled={isPending}
                onClick={() => handleBulkStatus("확인완료")}
                className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 cursor-pointer"
              >
                확인완료
              </button>
              <button
                disabled={isPending}
                onClick={() => handleBulkStatus("사용중")}
                className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 cursor-pointer"
              >
                사용중
              </button>
              <button
                disabled={isPending}
                onClick={() => handleBulkStatus("종료")}
                className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700 cursor-pointer"
              >
                종료
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <ItGridLayoutControls layout={gridLayout} filter={sheetFilter} />
          <button
            onClick={loadItems}
            disabled={loading || isPending}
            className="p-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer"
            title="새로고침"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="size-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={handleAddDraftRow}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
            title="시트에 입력 행 추가 (엑셀에서 여러 행 복사 후 Ctrl+V 붙여넣기 가능)"
          >
            <Plus className="size-3.5" /> 행추가
          </button>
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shadow-xs cursor-pointer"
          >
            <Plus className="size-3.5" /> 신규 등록
          </button>
        </div>
      </div>

      <ItFilterBanner layout={gridLayout} filter={sheetFilter} />

      {draftRows.length > 0 && (
        <div className="px-3 py-2 bg-emerald-50/90 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-emerald-900">
            <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-[#009966] text-white font-mono text-[10.5px] font-bold">
              A · 신규 {draftRows.length}행
            </span>
            <span className="font-medium text-[11.5px]">
              엑셀에서 여러 행·열을 복사(Ctrl+C)해 아래 입력 셀에 붙여넣기(Ctrl+V)하면 행이 자동으로 늘어나며 채워집니다.
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleAddDraftRow}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100 text-[11px] font-semibold cursor-pointer"
            >
              <Plus className="size-3" /> 행추가
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={handleSaveDraftRows}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#009966] text-white hover:bg-[#008055] disabled:opacity-50 text-[11px] font-bold shadow-xs cursor-pointer"
            >
              <Check className="size-3.5" /> {isPending ? "저장 중..." : `신규 ${draftRows.length}행 일괄 저장`}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => setDraftRows([])}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-[11px] font-semibold cursor-pointer"
            >
              <X className="size-3" /> 취소
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="flex-1 min-h-0 overflow-auto bg-white">
        {error ? (
          <div className="p-8 text-center">
            <div className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              <AlertTriangle className="size-4" /> {error}
            </div>
          </div>
        ) : loading ? (
          <div className="p-12 text-center text-xs text-slate-500">
            데이터를 불러오는 중입니다...
          </div>
        ) : pagedItems.length === 0 && draftRows.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400">
            조건에 일치하는 항목이 없습니다.
          </div>
        ) : (
          <table
            data-sheet-managed="native"
            className="text-xs border-collapse table-fixed"
            style={{ width: `${gridLayout.totalVisibleWidth + 172}px` }}
          >
            <thead className="sticky top-0 z-10 bg-slate-100/95 backdrop-blur-xs border-b border-slate-200 text-slate-700">
              <tr>
                <ItCornerMenuTh
                  layout={gridLayout}
                  filter={sheetFilter}
                  onExportCsv={handleExportCsv}
                  onAddRow={handleAddDraftRow}
                />
                <th className="w-9 px-2 py-2 text-center border-r border-slate-200/80">
                  <input
                    type="checkbox"
                    checked={allPagedSelected}
                    onChange={toggleSelectAllPage}
                    className="rounded border-slate-300 cursor-pointer"
                  />
                </th>
                {gridLayout.visibleColumns.map((col) => (
                  <ItResizableTh key={col.id} col={col} layout={gridLayout} filter={sheetFilter} />
                ))}
                <th className="w-24 px-2.5 py-2 text-right font-bold whitespace-nowrap">작업</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {draftRows.map((draft, dIdx) => (
                <tr
                  key={draft.tempId}
                  style={{ height: `${Math.max(32, gridLayout.rowHeight)}px` }}
                  className="bg-emerald-50/55 hover:bg-emerald-50/90"
                >
                  <td
                    data-ds-rownum-col="true"
                    className="relative w-10 min-w-[40px] max-w-[40px] px-1 py-1 text-center font-mono text-[11px] font-bold text-[#009966] bg-emerald-100/75 border-r border-emerald-200 select-none"
                    title="신규 입력 행 (Ctrl+V로 엑셀 다중 행 붙여넣기)"
                  >
                    A
                  </td>
                  <td className="px-1 py-1 text-center border-r border-emerald-100">
                    <button
                      type="button"
                      onClick={() => handleRemoveDraftRow(draft.tempId)}
                      className="p-0.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="이 신규 행 제거"
                    >
                      <X className="size-3.5" />
                    </button>
                  </td>
                  {gridLayout.visibleColumns.map((col) => {
                    const colWidth = gridLayout.widths[col.id] ?? col.defaultWidth;
                    const cellStyle = { width: `${colWidth}px`, maxWidth: `${colWidth}px` };

                    if (AUDIT_COL_IDS.has(col.id)) {
                      return (
                        <td
                          key={col.id}
                          style={cellStyle}
                          className="px-2 py-1 text-[11px] text-slate-300 border-r border-emerald-100 whitespace-nowrap"
                        >
                          자동기록
                        </td>
                      );
                    }

                    if (col.id === "__status") {
                      return (
                        <td key={col.id} style={cellStyle} className="px-1.5 py-1 border-r border-emerald-100">
                          <select
                            value={draft.status}
                            onChange={(e) => handleUpdateDraftCell(draft.tempId, "__status", e.target.value)}
                            onPaste={(e) => handleDraftCellPaste(e, dIdx, "__status")}
                            className="w-full h-6 px-1 rounded border border-emerald-300 bg-white text-[11px] focus:outline-none focus:ring-1 focus:ring-[#009966]"
                          >
                            {IT_STATUS_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                      );
                    }

                    const fieldKey = col.id.startsWith("field:") ? col.id.slice(6) : col.id;
                    const val =
                      col.id === "__id"
                        ? draft.id
                        : col.id === "__owner"
                        ? draft.ownerName
                        : col.id === "__doc" || col.id === "__source"
                        ? draft.docId
                        : draft.fields[fieldKey] ?? "";
                    const placeholder =
                      col.id === "__id"
                        ? "자동부여"
                        : dIdx === 0 && fieldKey === meta.fields[0]?.key
                        ? `${col.label}${col.required ? " (필수)" : ""} / Ctrl+V`
                        : col.required
                        ? `${col.label} (필수)`
                        : col.label;

                    return (
                      <td key={col.id} style={cellStyle} className="px-1.5 py-1 border-r border-emerald-100">
                        <input
                          type="text"
                          value={val}
                          onChange={(e) => handleUpdateDraftCell(draft.tempId, col.id, e.target.value)}
                          onPaste={(e) => handleDraftCellPaste(e, dIdx, col.id)}
                          placeholder={placeholder}
                          className={`w-full h-6 px-1.5 rounded border bg-white text-[11px] text-slate-800 focus:outline-none focus:ring-1 ${
                            col.required && !val.trim()
                              ? "border-red-300 placeholder:text-red-400 focus:ring-red-500"
                              : "border-emerald-300/90 placeholder:text-slate-400 focus:ring-[#009966]"
                          }`}
                        />
                      </td>
                    );
                  })}
                  <td className="px-2 py-1 text-right whitespace-nowrap">
                    <span className="text-[10.5px] font-semibold text-[#009966]">신규대기</span>
                  </td>
                </tr>
              ))}
              {pagedItems.map((it, rowIdx) => {
                const isSelected = selectedIds.has(it.id);
                const contractDDay =
                  sheetKey === "CONTRACT" ? calcContractDDay(it.fields["종료일"]) : null;
                return (
                  <tr
                    key={it.id}
                    style={{ height: `${gridLayout.rowHeight}px` }}
                    className={`transition-colors ${
                      isSelected ? "bg-indigo-50/60" : "hover:bg-slate-50/90"
                    }`}
                  >
                    <ItRowNumberTd num={(safePage - 1) * PAGE_SIZE + rowIdx + 1} layout={gridLayout} />
                    <td className="relative px-2 py-1 text-center border-r border-slate-100">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(it.id)}
                        className="rounded border-slate-300 cursor-pointer"
                      />
                      <ItRowResizeHandle layout={gridLayout} />
                    </td>

                    {gridLayout.visibleColumns.map((col) => {
                      const colWidth = gridLayout.widths[col.id] ?? col.defaultWidth;
                      const cellStyle = {
                        width: `${colWidth}px`,
                        maxWidth: `${colWidth}px`,
                      };

                      if (col.id === "__id") {
                        return (
                          <td
                            key={col.id}
                            style={cellStyle}
                            className="relative px-2.5 py-1 font-mono text-[11px] font-semibold text-indigo-700 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100"
                          >
                            {it.id}
                            <ItRowResizeHandle layout={gridLayout} />
                          </td>
                        );
                      }

                      if (col.id === "__status") {
                        return (
                          <td
                            key={col.id}
                            style={cellStyle}
                            className="px-2.5 py-1 whitespace-nowrap overflow-hidden border-r border-slate-100"
                          >
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                IT_STATUS_STYLE[it.status] || IT_STATUS_STYLE["미확인"]
                              }`}
                            >
                              {it.status}
                            </span>
                          </td>
                        );
                      }

                      if (col.id === "__owner") {
                        return (
                          <td
                            key={col.id}
                            style={cellStyle}
                            className="px-2.5 py-1 whitespace-nowrap overflow-hidden text-[11px] text-slate-500 border-r border-slate-100"
                          >
                            <div className="truncate">{it.ownerName || "-"}</div>
                            {it.checkedAt && (
                              <div className="text-[10px] text-slate-400 font-mono truncate">
                                {it.checkedAt}
                              </div>
                            )}
                          </td>
                        );
                      }

                      if (col.id === "__source") {
                        return (
                          <td
                            key={col.id}
                            style={cellStyle}
                            className="px-2.5 py-1 whitespace-nowrap overflow-hidden border-r border-slate-100"
                          >
                            <div className="flex items-center gap-1">
                              {it.docId && (
                                <button
                                  onClick={() => setViewerDocId(it.docId)}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-700 text-[10px] font-mono font-semibold cursor-pointer"
                                  title={it.docTitle || it.docId}
                                >
                                  <FileText className="size-3" />
                                  {it.docId}
                                </button>
                              )}
                              {sheetKey === "ATTACHMENT" && it.sourceUrl && (
                                <a
                                  href={it.sourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-[10px] font-semibold"
                                  title="파일 다운로드"
                                >
                                  <ExternalLink className="size-3" /> 받기
                                </a>
                              )}
                            </div>
                          </td>
                        );
                      }

                      const auditCell = getAuditCellDisplayValue(col.id, it);
                      if (auditCell) {
                        return (
                          <td
                            key={col.id}
                            style={cellStyle}
                            className={`px-2.5 py-1 whitespace-nowrap overflow-hidden text-ellipsis text-[11px] border-r border-slate-100 ${
                              auditCell.text
                                ? `text-slate-500 ${auditCell.isTimestamp ? "font-mono" : ""}`
                                : "text-slate-300"
                            }`}
                            title={auditCell.text || `${col.label} 정보 없음`}
                          >
                            {auditCell.text || "-"}
                          </td>
                        );
                      }

                      const fieldKey = col.id.replace(/^field:/, "");
                      const f = fieldMetaMap.get(fieldKey);
                      const rawVal = it.fields[fieldKey] ?? "";
                      const cellKey = `${it.id}:${fieldKey}`;
                      const isRevealed = revealedSecrets.has(cellKey);

                      if (!rawVal) {
                        return (
                          <td
                            key={col.id}
                            style={cellStyle}
                            className="px-2.5 py-1 text-slate-300 border-r border-slate-100"
                          >
                            -
                          </td>
                        );
                      }

                      if (f?.secret) {
                        const masked =
                          rawVal.length <= 4
                            ? "••••"
                            : `${rawVal.slice(0, 4)}••••••${rawVal.slice(-2)}`;
                        return (
                          <td
                            key={col.id}
                            style={cellStyle}
                            className="px-2.5 py-1 whitespace-nowrap overflow-hidden border-r border-slate-100"
                          >
                            <div className="inline-flex items-center gap-1 font-mono text-[11px] bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200 max-w-full">
                              <span className="truncate" title={isRevealed ? rawVal : "마스킹됨"}>
                                {isRevealed ? rawVal : masked}
                              </span>
                              <button
                                onClick={() => toggleSecret(cellKey)}
                                className="text-slate-400 hover:text-indigo-600 shrink-0 cursor-pointer"
                                title={isRevealed ? "숨기기" : "보기"}
                              >
                                {isRevealed ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                              </button>
                              <button
                                onClick={() => copyValue(cellKey, rawVal)}
                                className="text-slate-400 hover:text-emerald-600 shrink-0 cursor-pointer"
                                title="복사"
                              >
                                {copiedId === cellKey ? (
                                  <Check className="size-3 text-emerald-600" />
                                ) : (
                                  <Copy className="size-3" />
                                )}
                              </button>
                            </div>
                          </td>
                        );
                      }

                      if (f?.isUrl && /^https?:\/\//i.test(rawVal)) {
                        return (
                          <td
                            key={col.id}
                            style={cellStyle}
                            className="px-2.5 py-1 overflow-hidden border-r border-slate-100"
                          >
                            <a
                              href={rawVal}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-indigo-600 hover:underline truncate max-w-full"
                              title={rawVal}
                            >
                              <ExternalLink className="size-3 shrink-0" />
                              <span className="truncate">{rawVal.replace(/^https?:\/\//i, "")}</span>
                            </a>
                          </td>
                        );
                      }

                      return (
                        <td
                          key={col.id}
                          style={cellStyle}
                          className="px-2.5 py-1 text-slate-800 overflow-hidden border-r border-slate-100"
                        >
                          <div className="flex items-center gap-1 min-w-0">
                            <span
                              className={
                                f?.multiline || gridLayout.rowHeight >= 48
                                  ? "line-clamp-3 whitespace-pre-wrap break-words"
                                  : "truncate"
                              }
                              title={rawVal}
                            >
                              {rawVal}
                            </span>
                            {fieldKey === "종료일" && contractDDay && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${contractDDay.cls}`}
                              >
                                {contractDDay.text}
                              </span>
                            )}
                            {f?.copyable && rawVal && (
                              <button
                                onClick={() => copyValue(cellKey, rawVal)}
                                className="text-slate-300 hover:text-indigo-600 shrink-0 cursor-pointer"
                                title="복사"
                              >
                                {copiedId === cellKey ? (
                                  <Check className="size-3 text-emerald-600" />
                                ) : (
                                  <Copy className="size-3" />
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      );
                    })}

                    <td className="px-2.5 py-1 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1">
                        {sheetKey === "LICENSE_COMPARE" && it.status !== "반영완료" && (
                          <button
                            disabled={isPending}
                            onClick={() => handlePromoteCompare(it)}
                            className="inline-flex items-center gap-0.5 px-2 py-1 rounded bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 text-[11px] font-semibold cursor-pointer"
                            title="정식 라이선스 통합 대장으로 반영"
                          >
                            <ArrowRightCircle className="size-3" /> 대장반영
                          </button>
                        )}
                        <button
                          onClick={() => openEditModal(it)}
                          className="p-1 rounded text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                          title="수정"
                        >
                          <Edit2 className="size-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(it)}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="삭제"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Footer */}
      <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
        <div>
          검색 결과 <strong className="text-slate-900">{filteredItems.length}</strong>건 (전체{" "}
          {items.length}건)
        </div>
        <div className="flex items-center gap-1.5">
          <button
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1 rounded border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="size-3.5" />
          </button>
          <span className="font-mono px-2">
            {safePage} / {totalPages}
          </span>
          <button
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="p-1 rounded border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 md:p-6">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingId ? `[${editingId}] ${meta.shortLabel} 수정` : `${meta.shortLabel} 신규 등록`}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  저장 시 변경 전/후 내역이 [변경이력]에 자동 기록됩니다.
                </p>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {meta.fields.map((f) => (
                  <div key={f.key} className={f.multiline ? "md:col-span-2" : ""}>
                    <label
                      className={`block text-[11px] font-bold mb-1 ${
                        f.required ? "text-red-600" : "text-slate-700"
                      }`}
                    >
                      {f.label}
                    </label>
                    {f.multiline ? (
                      <textarea
                        rows={3}
                        value={formFields[f.key] ?? ""}
                        onChange={(e) =>
                          setFormFields((prev) => ({ ...prev, [f.key]: e.target.value }))
                        }
                        placeholder={f.placeholder}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                      />
                    ) : (
                      <input
                        type="text"
                        value={formFields[f.key] ?? ""}
                        onChange={(e) =>
                          setFormFields((prev) => ({ ...prev, [f.key]: e.target.value }))
                        }
                        placeholder={f.placeholder}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                      />
                    )}
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    관리상태
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {IT_STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">담당자</label>
                  <input
                    type="text"
                    value={formOwner}
                    onChange={(e) => setFormOwner(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">확인일</label>
                  <input
                    type="date"
                    value={formCheckedAt}
                    onChange={(e) => setFormCheckedAt(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    연결 문서ID
                  </label>
                  <input
                    type="text"
                    value={formDocId}
                    onChange={(e) => setFormDocId(e.target.value)}
                    placeholder="예: DOC-001"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    변경 사유 (변경이력 자동 기록)
                  </label>
                  <input
                    type="text"
                    value={formReason}
                    onChange={(e) => setFormReason(e.target.value)}
                    placeholder="예: 신규 장비 도입 / IP 재배정 / 실사 확인"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                onClick={() => setModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-white cursor-pointer"
              >
                취소
              </button>
              <button
                disabled={isPending}
                onClick={handleSave}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {isPending ? "저장 중..." : "저장"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Linked Original Document Viewer */}
      <ItDocViewerModal docId={viewerDocId} onClose={() => setViewerDocId(null)} />
    </div>
  );
}
