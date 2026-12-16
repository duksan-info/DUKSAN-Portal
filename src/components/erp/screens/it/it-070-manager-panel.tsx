"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  Phone,
  Settings,
  Download,
  Lock,
  Unlock,
  Search,
  CheckCircle2,
  X,
  RefreshCw,
  Edit2,
} from "lucide-react";
import {
  getItNetworkAssignState,
  saveItPhoneRanges,
  manageItPhoneReservation,
  updatePerson070Numbers,
  generatePbxUploadCsv,
  type PhonePersonDto,
  type PhonePoolRowDto,
} from "@/app/actions/it/it-network-actions";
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
} from "@/components/ui/sheet-layout";

const PHONE_070_COLUMNS: ItGridColumnDef[] = [
  { id: "number", label: "070 번호", defaultWidth: 165, minWidth: 120 },
  { id: "status", label: "상태", defaultWidth: 115, minWidth: 80 },
  { id: "exts", label: "연결 내선", defaultWidth: 115, minWidth: 75 },
  { id: "detail", label: "사용자 / 보류 사유", defaultWidth: 360, minWidth: 130 },
  ...SHEET_AUDIT_COLUMN_DEFS,
];

export function It070ManagerPanel() {
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [phoneRows, setPhoneRows] = useState<PhonePoolRowDto[]>([]);
  const [people, setPeople] = useState<PhonePersonDto[]>([]);
  const [phoneRanges, setPhoneRanges] = useState<[string, string][]>([]);
  const [freeCount, setFreeCount] = useState(0);
  const [poolTotal, setPoolTotal] = useState(0);

  const [statusFilter, setStatusFilter] = useState<"ALL" | "빈 번호" | "사용 중" | "공유" | "보류">("ALL");
  const [search, setSearch] = useState("");
  const [selectedNumbers, setSelectedNumbers] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);

  // Range edit modal
  const [rangeModalOpen, setRangeModalOpen] = useState(false);
  const [rangeText, setRangeText] = useState("");

  // Edit person 070 modal
  const [editPerson, setEditPerson] = useState<PhonePersonDto | null>(null);
  const [editPhonesText, setEditPhonesText] = useState("");
  const gridLayout = useItGridLayout("phone_070", PHONE_070_COLUMNS, 34);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((p) => (p === msg ? null : p)), 3000);
  };

  const loadData = () => {
    setLoading(true);
    getItNetworkAssignState()
      .then((res) => {
        setPhoneRows(res.phoneRows);
        setPeople(res.people);
        setPhoneRanges(res.config.phoneRanges || []);
        setFreeCount(res.freePhoneCount);
        setPoolTotal(res.poolTotalCount);
        setSelectedNumbers(new Set());
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const baseFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return phoneRows.filter((r) => {
      if (statusFilter === "빈 번호" && r.status !== "빈 번호") return false;
      if (statusFilter === "사용 중" && r.status !== "사용 중") return false;
      if (statusFilter === "공유" && !r.isShared) return false;
      if (statusFilter === "보류" && !r.isReserved) return false;
      if (!q) return true;
      return (
        r.number.toLowerCase().includes(q) ||
        r.exts.toLowerCase().includes(q) ||
        r.detail.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
      );
    });
  }, [phoneRows, statusFilter, search]);

  const phoneColIds = useMemo(() => PHONE_070_COLUMNS.map((c) => c.id), []);
  const phoneFilter = useSheetFilter<PhonePoolRowDto>({
    items: baseFiltered,
    columnIds: phoneColIds,
    getCellValue: (r, colId) => {
      if (colId === "number") return r.number;
      if (colId === "status") return r.status;
      if (colId === "exts") return r.exts;
      if (colId === "detail") return r.detail;
      const audit = getAuditCellDisplayValue(colId, r);
      return audit ? audit.text : "";
    },
  });
  const filtered = phoneFilter.filteredItems;

  const toggleSelect = (num: string) => {
    setSelectedNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(num)) next.delete(num);
      else next.add(num);
      return next;
    });
  };

  const handleReserve = (action: "add" | "release") => {
    const nums = Array.from(selectedNumbers);
    if (nums.length === 0) {
      alert("번호를 먼저 선택하세요.");
      return;
    }
    let reason = "";
    if (action === "add") {
      reason = window.prompt("보류 사유를 입력하세요 (예: 퇴사자 번호 3개월 보류)", "재배정 방지 보류") || "";
      if (!reason) return;
    } else {
      if (!window.confirm(`선택한 ${nums.length}개 번호의 보류를 해제하시겠습니까?`)) return;
    }

    startTransition(async () => {
      const res = await manageItPhoneReservation({ action, numbers: nums, reason });
      if (res.success) {
        showToast(action === "add" ? `${nums.length}개 번호 보류 등록 완료` : `${nums.length}개 번호 보류 해제 완료`);
        loadData();
      } else {
        alert(res.error || "처리 실패");
      }
    });
  };

  const handleSaveRanges = () => {
    startTransition(async () => {
      const res = await saveItPhoneRanges(rangeText);
      if (res.success) {
        setRangeModalOpen(false);
        showToast("070 자동 배정 대역을 저장했습니다.");
        loadData();
      } else {
        alert(res.error || "저장 실패");
      }
    });
  };

  const handleSavePersonPhones = () => {
    if (!editPerson) return;
    startTransition(async () => {
      const res = await updatePerson070Numbers(editPerson.itemId, editPhonesText);
      if (res.success) {
        setEditPerson(null);
        showToast(`내선 ${editPerson.ext} (${editPerson.name}) 070 번호 수정 완료`);
        loadData();
      } else {
        alert(res.error || "수정 실패");
      }
    });
  };

  const downloadCsv = (filename: string, text: string) => {
    const blob = new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExport070List = () => {
    const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["070 번호", "상태", "내선", "이름 / 보류 사유", ...SHEET_AUDIT_CSV_HEADERS].map(esc).join(",")];
    for (const r of filtered) {
      lines.push([r.number, r.status, r.exts, r.detail, ...getAuditCsvValues(r)].map(esc).join(","));
    }
    downloadCsv(`DUKSAN_Portal_070번호목록_${new Date().toISOString().slice(0, 10)}.csv`, lines.join("\r\n"));
  };

  const handleExportPbxCsv = (onlyNew: boolean) => {
    startTransition(async () => {
      const res = await generatePbxUploadCsv(onlyNew);
      if (!res.success || !res.csvText) {
        alert(res.error || "내보낼 데이터가 없습니다.");
        return;
      }
      downloadCsv(
        `교환기업로드_${onlyNew ? "신규분" : "전체"}_${new Date().toISOString().slice(0, 10)}.csv`,
        res.csvText
      );
      showToast(`교환기 업로드 CSV (${res.count}명) 저장 완료`);
    });
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold shadow-lg flex items-center gap-2">
          <CheckCircle2 className="size-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Top Info & Actions */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-700">
            <span className="font-bold text-indigo-700 mr-1.5">자동 배정 순서:</span>
            <span className="font-mono font-semibold">
              {phoneRanges.map((r) => `${r[0]} ~ ${r[1]}`).join("  →  ") || "설정 안 됨"}
            </span>
            <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
              빈 번호 {freeCount} / {poolTotal}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => {
                setRangeText(phoneRanges.map((r) => `${r[0]} ~ ${r[1]}`).join("\n"));
                setRangeModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Settings className="size-3.5" /> 배정 대역 설정
            </button>
            <button
              onClick={() => handleReserve("add")}
              disabled={isPending || selectedNumbers.size === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800 disabled:opacity-40 cursor-pointer"
            >
              <Lock className="size-3.5" /> 보류 등록
            </button>
            <button
              onClick={() => handleReserve("release")}
              disabled={isPending || selectedNumbers.size === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-800 disabled:opacity-40 cursor-pointer"
            >
              <Unlock className="size-3.5" /> 보류 해제
            </button>
            <button
              onClick={handleExport070List}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="size-3.5" /> 070 목록 CSV
            </button>
            <button
              onClick={() => handleExportPbxCsv(true)}
              disabled={isPending}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
            >
              <Download className="size-3.5" /> 교환기 업로드 CSV (신규분)
            </button>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="px-4 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {(["ALL", "빈 번호", "사용 중", "공유", "보류"] as const).map((k) => (
            <button
              key={k}
              onClick={() => setStatusFilter(k)}
              className={`px-2.5 py-1 rounded-full border font-semibold cursor-pointer ${statusFilter === k
                ? "bg-indigo-600 text-white border-indigo-600"
                : "bg-white text-slate-700 border-slate-200"
                }`}
            >
              {k === "ALL" ? `전체 (${phoneRows.length})` : k}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <div className="relative w-60">
            <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="070 번호, 내선, 이름 검색..."
              className="w-full pl-8 pr-3 py-1 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <ItGridLayoutControls layout={gridLayout} filter={phoneFilter} />
          <button
            onClick={loadData}
            className="p-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <ItFilterBanner layout={gridLayout} filter={phoneFilter} />

      {/* 070 Table */}
      <div className="flex-1 min-h-0 overflow-auto">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-500">070 번호 목록 로딩 중...</div>
        ) : (
          <table
            data-sheet-managed="native"
            className="text-xs border-collapse table-fixed"
            style={{ width: `${gridLayout.totalVisibleWidth + 172}px` }}
          >
            <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-700">
              <tr>
                <ItCornerMenuTh layout={gridLayout} filter={phoneFilter} onExportCsv={handleExport070List} />
                <th className="w-10 px-2 py-2 text-center border-r border-slate-200/80">선택</th>
                {gridLayout.visibleColumns.map((col) => (
                  <ItResizableTh key={col.id} col={col} layout={gridLayout} filter={phoneFilter} />
                ))}
                <th className="w-24 px-3 py-2 text-right font-bold whitespace-nowrap">번호 수정</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r, rowIdx) => {
                const linkedPerson = r.exts
                  ? people.find((p) => String(p.ext) === r.exts.split(",")[0].trim())
                  : undefined;
                return (
                  <tr
                    key={r.number}
                    style={{ height: `${gridLayout.rowHeight}px` }}
                    className="hover:bg-slate-50"
                  >
                    <ItRowNumberTd num={rowIdx + 1} layout={gridLayout} />
                    <td className="relative px-2 py-1 text-center border-r border-slate-100">
                      <input
                        type="checkbox"
                        checked={selectedNumbers.has(r.number)}
                        onChange={() => toggleSelect(r.number)}
                        className="rounded border-slate-300 cursor-pointer"
                      />
                      <ItRowResizeHandle layout={gridLayout} />
                    </td>
                    {gridLayout.visibleColumns.map((col) => {
                      const w = gridLayout.widths[col.id] ?? col.defaultWidth;
                      const st = { width: `${w}px`, maxWidth: `${w}px` };
                      if (col.id === "number") {
                        return (
                          <td key={col.id} style={st} className="px-3 py-1 font-mono font-bold text-slate-900 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100">
                            <Phone className="size-3 inline mr-1.5 text-slate-400" />
                            {r.number}
                          </td>
                        );
                      }
                      if (col.id === "status") {
                        return (
                          <td key={col.id} style={st} className="px-3 py-1 whitespace-nowrap overflow-hidden border-r border-slate-100">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${r.status === "빈 번호"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : r.isShared || r.isReserved
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : "bg-slate-100 text-slate-700 border-slate-200"
                                }`}
                            >
                              {r.status}
                            </span>
                          </td>
                        );
                      }
                      if (col.id === "exts") {
                        return (
                          <td key={col.id} style={st} className="px-3 py-1 font-mono text-indigo-700 font-semibold overflow-hidden text-ellipsis whitespace-nowrap border-r border-slate-100">
                            {r.exts || "-"}
                          </td>
                        );
                      }
                      const auditCell = getAuditCellDisplayValue(col.id, r);
                      if (auditCell) {
                        return (
                          <td
                            key={col.id}
                            style={st}
                            className={`px-3 py-1 whitespace-nowrap overflow-hidden text-ellipsis text-[11px] border-r border-slate-100 ${auditCell.text
                                ? `text-slate-500 ${auditCell.isTimestamp ? "font-mono" : ""}`
                                : "text-slate-300"
                              }`}
                            title={auditCell.text || `${col.label} 정보 없음`}
                          >
                            {auditCell.text || "-"}
                          </td>
                        );
                      }
                      return (
                        <td key={col.id} style={st} className="px-3 py-1 text-slate-700 overflow-hidden text-ellipsis whitespace-nowrap border-r border-slate-100" title={r.detail}>
                          {r.detail || "-"}
                        </td>
                      );
                    })}
                    <td className="px-3 py-1 text-right whitespace-nowrap">
                      {linkedPerson && (
                        <button
                          onClick={() => {
                            setEditPerson(linkedPerson);
                            setEditPhonesText(linkedPerson.phones.join(", "));
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-700 text-[10px] font-semibold cursor-pointer"
                        >
                          <Edit2 className="size-3" /> 수정
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Range Edit Modal */}
      {rangeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">070 자동 배정 대역 설정</h3>
              <button onClick={() => setRangeModalOpen(false)} className="cursor-pointer">
                <X className="size-4 text-slate-500" />
              </button>
            </div>
            <div className="p-4 space-y-2 text-xs">
              <p className="text-slate-600">
                한 줄에 하나씩 <code>시작번호 ~ 끝번호</code> 형식으로 입력하세요. 위 대역부터 순차 배정됩니다.
              </p>
              <textarea
                rows={5}
                value={rangeText}
                onChange={(e) => setRangeText(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-lg font-mono text-xs"
              />
            </div>
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                onClick={() => setRangeModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                취소
              </button>
              <button
                disabled={isPending}
                onClick={handleSaveRanges}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                저장
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Person 070 Modal */}
      {editPerson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                내선 {editPerson.ext} ({editPerson.name}) 070 번호 수정
              </h3>
              <button onClick={() => setEditPerson(null)} className="cursor-pointer">
                <X className="size-4 text-slate-500" />
              </button>
            </div>
            <div className="p-4 space-y-2 text-xs">
              <p className="text-slate-600">
                전체 11자리 070 번호를 입력하세요. 여러 개는 쉼표(,)로 구분하며, 비우면 번호를 해제합니다.
              </p>
              <input
                type="text"
                value={editPhonesText}
                onChange={(e) => setEditPhonesText(e.target.value)}
                placeholder="070-8858-9112, 070-8856-1100"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                onClick={() => setEditPerson(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                취소
              </button>
              <button
                disabled={isPending}
                onClick={handleSavePersonPhones}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                저장
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
