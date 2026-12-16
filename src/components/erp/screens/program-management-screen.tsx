"use client";

import { useCallback, useState, useMemo, useRef, useTransition } from "react";
import { 
  FilePlus2, 
  Search, 
  Save, 
  Scissors, 
  BookOpen, 
  Download, 
  RotateCcw, 
  GripVertical,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  X,
  Loader2
} from "lucide-react";
import { ProgramGridRow, SearchConditions, AccessibleMenu } from "../types";
import { saveProgramGridRows } from "@/app/actions/user-menus";
import {
  SHEET_AUDIT_CSV_HEADERS,
  resetGlobalSheetFilters,
  parseExcelClipboardText,
  isMultiCellExcelPaste,
  stripMatchingHeaderRow,
  parseExcelBoolean,
  useSheetAddRowEvent,
} from "@/components/ui/sheet-layout";

const INITIAL_ROWS: ProgramGridRow[] = [
  {
    id: "row-1",
    rowCode: "A",
    internalCode: "PRG_SYS_001",
    screenName: "프로그램명 수정(사이트)-법인별",
    screenId: "P_SITE_CORP_01",
    functionGroup: "시스템관리",
    processName: "화면관리",
    site: "DUKSAN_MAIN",
    url: "/user-dashboard",
    isActive: true,
    remarks: "사이트별 화면 명칭 매핑"
  },
  {
    id: "row-2",
    rowCode: "A",
    internalCode: "PRG_SYS_002",
    screenName: "공지사항_duksan",
    screenId: "P_NOTICE_01",
    functionGroup: "공통관리",
    processName: "게시판관리",
    site: "DUKSAN_MAIN",
    url: "/user-dashboard",
    isActive: true,
    remarks: "전사 공지사항 게시판"
  },
  {
    id: "row-3",
    rowCode: "A",
    internalCode: "PRG_FIN_001",
    screenName: "월별 손익계산서 조회",
    screenId: "P_FIN_INC_01",
    functionGroup: "재무회계",
    processName: "결산조회",
    site: "DUKSAN_MAIN",
    url: "/user-dashboard/settlement/income-statement",
    isActive: true,
    remarks: "YoY 증감 및 실적 차트"
  },
  {
    id: "row-4",
    rowCode: "A",
    internalCode: "PRG_FIN_002",
    screenName: "월별 손익계산서 등록",
    screenId: "P_FIN_INC_02",
    functionGroup: "재무회계",
    processName: "결산입력",
    site: "DUKSAN_MAIN",
    url: "/user-dashboard/settlement/income-statement-input",
    isActive: true,
    remarks: "월별 실적 수동 등록"
  },
  {
    id: "row-5",
    rowCode: "A",
    internalCode: "PRG_FIN_003",
    screenName: "월별 재무상태표 조회",
    screenId: "P_FIN_POS_01",
    functionGroup: "재무회계",
    processName: "결산조회",
    site: "DUKSAN_MAIN",
    url: "/user-dashboard/settlement/financial-position",
    isActive: true,
    remarks: "수평식 대차대조표"
  },
  {
    id: "row-6",
    rowCode: "A",
    internalCode: "PRG_FIN_004",
    screenName: "월별 재무상태표 등록",
    screenId: "P_FIN_POS_02",
    functionGroup: "재무회계",
    processName: "결산입력",
    site: "DUKSAN_MAIN",
    url: "/user-dashboard/settlement/financial-position-input",
    isActive: true,
    remarks: "자산/부채/자본 등록"
  },
  {
    id: "row-7",
    rowCode: "A",
    internalCode: "PRG_SAL_001",
    screenName: "매출 실적 분석 대시보드",
    screenId: "P_SALES_PERF_01",
    functionGroup: "영업관리",
    processName: "매출분석",
    site: "DUKSAN_MAIN",
    url: "/user-dashboard",
    isActive: true,
    remarks: "실시간 채널별 실적"
  },
  {
    id: "row-8",
    rowCode: "A",
    internalCode: "PRG_SYS_003",
    screenName: "사용자 및 권한 관리",
    screenId: "P_USER_MGT_01",
    functionGroup: "시스템관리",
    processName: "보안통제",
    site: "DUKSAN_MAIN",
    url: "/admin/users",
    isActive: true,
    remarks: "RBAC 메뉴 권한 부여"
  },
  // Extra blank/template rows with rowCode "A" to match screenshot visual
  ...Array.from({ length: 12 }, (_, i) => ({
    id: `blank-${i + 1}`,
    rowCode: "A",
    internalCode: "",
    screenName: "",
    screenId: "",
    functionGroup: "",
    processName: "",
    site: "",
    url: "",
    isActive: false,
    remarks: ""
  }))
];

export function ProgramManagementScreen({ menus }: { menus?: AccessibleMenu[] }) {
  const initialData = useMemo<ProgramGridRow[]>(() => {
    if (menus && menus.length > 0) {
      const mapped: ProgramGridRow[] = menus.map((m, idx) => ({
        id: m.id || `menu-${idx}`,
        rowCode: "A",
        internalCode: `PRG_${m.code}`,
        screenName: m.name,
        screenId: m.code,
        functionGroup: m.type.includes("TOP") ? "경영성과" : (m.code.includes("SYS") ? "시스템관리" : "재무회계"),
        processName: m.parentId || "공통",
        site: "DUKSAN_MAIN",
        url: m.path || "/user-dashboard",
        isActive: true,
        remarks: m.type
      }));
      const blanks: ProgramGridRow[] = Array.from({ length: Math.max(10, 16 - mapped.length) }, (_, i) => ({
        id: `blank-${i + 1}`,
        rowCode: "A",
        internalCode: "",
        screenName: "",
        screenId: "",
        functionGroup: "",
        processName: "",
        site: "",
        url: "",
        isActive: false,
        remarks: ""
      }));
      return [...mapped, ...blanks];
    }
    return INITIAL_ROWS;
  }, [menus]);

  const [rows, setRows] = useState<ProgramGridRow[]>(initialData);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [conditions, setConditions] = useState<SearchConditions>({
    functionGroup: "",
    processName: "",
    screenId: "",
    screenName: "",
    site: "",
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // 조회 (Search/Filter)
  const handleSearch = () => {
    let filtered = initialData;
    if (conditions.functionGroup && conditions.functionGroup !== "전체") {
      filtered = filtered.filter(r => r.functionGroup === conditions.functionGroup);
    }
    if (conditions.processName.trim()) {
      filtered = filtered.filter(r => r.processName.includes(conditions.processName.trim()));
    }
    if (conditions.screenId.trim()) {
      filtered = filtered.filter(r => r.screenId.toLowerCase().includes(conditions.screenId.toLowerCase().trim()));
    }
    if (conditions.screenName.trim()) {
      filtered = filtered.filter(r => r.screenName.includes(conditions.screenName.trim()));
    }
    if (conditions.site.trim()) {
      filtered = filtered.filter(r => r.site.includes(conditions.site.trim()));
    }
    setRows(filtered);
    showToast(`조회가 완료되었습니다. (총 ${filtered.filter(r => r.internalCode).length}건)`);
  };

  const tableRef = useRef<HTMLTableElement>(null);

  // 신규 (Add Row)
  const handleAddNew = useCallback(() => {
    setRows((prev) => {
      const newRow: ProgramGridRow = {
        id: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        rowCode: "A",
        internalCode: `PRG_${String(prev.length + 1).padStart(3, "0")}`,
        screenName: "",
        screenId: "",
        functionGroup: conditions.functionGroup || "시스템관리",
        processName: conditions.processName || "신규프로세스",
        site: conditions.site || "DUKSAN_MAIN",
        url: "",
        isActive: true,
        remarks: ""
      };
      return [newRow, ...prev];
    });
    showToast("새로운 행이 추가되었습니다. 화면명을 입력하거나 엑셀에서 Ctrl+V로 붙여넣으세요.");
  }, [conditions.functionGroup, conditions.processName, conditions.site]);

  useSheetAddRowEvent(tableRef, handleAddNew);

  const PROGRAM_PASTE_FIELDS: Array<{ field: keyof ProgramGridRow; label: string }> = [
    { field: "internalCode", label: "화면내부코드" },
    { field: "screenName", label: "화면명" },
    { field: "screenId", label: "화면ID" },
    { field: "functionGroup", label: "업무기능" },
    { field: "processName", label: "업무프로세스" },
    { field: "url", label: "프로그램경로" },
    { field: "isActive", label: "사용여부" },
    { field: "remarks", label: "비고" },
  ];

  // 엑셀 다중 행 붙여넣기
  const handleGridPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    rowIdx: number,
    startField: keyof ProgramGridRow
  ) => {
    const rawText = e.clipboardData.getData("text");
    if (!isMultiCellExcelPaste(rawText)) return;
    const startColIdx = PROGRAM_PASTE_FIELDS.findIndex((f) => f.field === startField);
    if (startColIdx < 0) return;

    const parsed = parseExcelClipboardText(rawText);
    if (parsed.length === 0) return;

    e.preventDefault();
    const { rows: pastedRows, skippedHeader } = stripMatchingHeaderRow(
      parsed,
      PROGRAM_PASTE_FIELDS.slice(startColIdx).map((f) => f.label)
    );
    if (pastedRows.length === 0) return;

    setRows((prev) => {
      const next = [...prev];
      while (next.length < rowIdx + pastedRows.length) {
        next.push({
          id: `paste-${Date.now()}-${next.length}-${Math.random().toString(36).slice(2, 6)}`,
          rowCode: "A",
          internalCode: `PRG_${String(next.length + 1).padStart(3, "0")}`,
          screenName: "",
          screenId: "",
          functionGroup: conditions.functionGroup || "시스템관리",
          processName: conditions.processName || "신규프로세스",
          site: conditions.site || "DUKSAN_MAIN",
          url: "",
          isActive: true,
          remarks: "",
        });
      }

      for (let r = 0; r < pastedRows.length; r++) {
        const target = { ...next[rowIdx + r] };
        const cells = pastedRows[r];
        for (let c = 0; c < cells.length; c++) {
          const spec = PROGRAM_PASTE_FIELDS[startColIdx + c];
          if (!spec) break;
          const val = cells[c];
          if (spec.field === "isActive") {
            target.isActive = parseExcelBoolean(val, true);
          } else {
            (target as Record<string, unknown>)[spec.field] = val;
          }
        }
        if (!target.internalCode && target.screenName) {
          target.internalCode = `PRG_${String(rowIdx + r + 1).padStart(3, "0")}`;
        }
        next[rowIdx + r] = target;
      }
      return next;
    });

    showToast(
      `엑셀 ${pastedRows.length}개 행을 붙여넣었습니다${skippedHeader ? " (헤더 제외)" : ""}. 확인 후 [저장]을 눌러주세요.`
    );
  };

  const [isPending, startTransition] = useTransition();

  // 저장 (Save to Database)
  const handleSave = () => {
    startTransition(async () => {
      try {
        const res = await saveProgramGridRows(rows);
        if (res.success) {
          showToast(`데이터베이스에 성공적으로 저장되었습니다. (반영: ${res.count}건)`);
        } else {
          showToast(res.error || "데이터베이스 저장에 실패했습니다.");
        }
      } catch (err) {
        console.error("Save error:", err);
        showToast("저장 중 서버 통신 오류가 발생했습니다.");
      }
    });
  };

  // 시트삭제 (Delete Sheet / Selected Rows)
  const handleDeleteSelected = () => {
    if (selectedIds.size === 0) {
      showToast("삭제할 행을 먼저 선택해 주세요.");
      return;
    }
    const remaining = rows.filter(r => !selectedIds.has(r.id));
    setRows(remaining);
    setSelectedIds(new Set());
    showToast(`${selectedIds.size}개 행이 삭제되었습니다.`);
  };

  // 체크박스 선택 토글
  const toggleSelectRow = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  // 전체 선택 토글
  const toggleSelectAll = () => {
    if (selectedIds.size === rows.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(rows.map(r => r.id)));
    }
  };

  // 필드 인라인 편집
  const handleCellChange = (id: string, field: keyof ProgramGridRow, value: any) => {
    setRows(prev => prev.map(row => {
      if (row.id === id) {
        return { ...row, [field]: value };
      }
      return row;
    }));
  };

  // 엑셀 다운로드 (CSV)
  const handleExportCsv = () => {
    const header = [
      "화면내부코드",
      "화면명",
      "화면ID",
      "업무기능",
      "업무프로세스",
      "사이트",
      "경로",
      "사용여부",
      "비고",
      ...SHEET_AUDIT_CSV_HEADERS,
    ];
    const validRows = rows.filter(r => r.internalCode || r.screenName);
    const body = validRows.map(r => [
      r.internalCode,
      `"${r.screenName}"`,
      r.screenId,
      r.functionGroup,
      r.processName,
      r.site,
      r.url,
      r.isActive ? "Y" : "N",
      `"${r.remarks || ""}"`,
      "",
      "",
      "",
      "",
    ].join(","));

    const csvContent = "\uFEFF" + [header.join(","), ...body].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `프로그램목록_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("CSV 파일이 다운로드되었습니다.");
  };

  return (
    <div className="flex flex-col h-full bg-[#f9fafb] text-[#1e293b] select-none text-[13px] font-sans">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-4 right-8 z-50 flex items-center gap-2 bg-[#1e293b] text-white px-4 py-2.5 rounded-lg shadow-xl text-xs animate-in fade-in slide-in-from-top-3">
          <CheckCircle2 className="size-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 1. Action Toolbar (기능 툴바) */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-white border-b border-[#e2e8f0] shadow-sm">
        <div className="flex items-center gap-1">
          {/* Gripper */}
          <div className="text-gray-300 pr-1 flex items-center cursor-move" title="도구 모음">
            <GripVertical className="size-4" />
          </div>

          {/* 신규 */}
          <button
            onClick={handleAddNew}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold text-[#1e293b] hover:bg-emerald-50 hover:text-emerald-700 transition-colors border border-transparent hover:border-emerald-200"
          >
            <div className="relative">
              <FilePlus2 className="size-4 text-emerald-600" />
              <span className="absolute -top-1 -right-1 size-1.5 bg-emerald-500 rounded-full" />
            </div>
            <span>신규</span>
          </button>

          {/* 조회 */}
          <button
            onClick={handleSearch}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold text-[#1e293b] hover:bg-sky-50 hover:text-sky-700 transition-colors border border-transparent hover:border-sky-200"
          >
            <Search className="size-4 text-sky-600" />
            <span>조회</span>
          </button>

          {/* 저장 */}
          <button
            onClick={handleSave}
            disabled={isPending}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold text-[#1e293b] hover:bg-emerald-50 hover:text-emerald-700 transition-colors border border-transparent hover:border-emerald-200 disabled:opacity-50"
          >
            {isPending ? (
              <Loader2 className="size-4 animate-spin text-emerald-600" />
            ) : (
              <Save className="size-4 text-emerald-600" />
            )}
            <span>{isPending ? "저장 중..." : "저장"}</span>
          </button>

          {/* 시트삭제 */}
          <button
            onClick={handleDeleteSelected}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold text-[#1e293b] hover:bg-amber-50 hover:text-amber-700 transition-colors border border-transparent hover:border-amber-200"
          >
            <Scissors className="size-4 text-amber-600" />
            <span>시트삭제</span>
          </button>

          {/* 구분선 */}
          <div className="h-4 w-[1px] bg-[#e2e8f0] mx-1" />

          {/* 화면매뉴얼입력 */}
          <button
            onClick={() => setIsManualModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold text-[#1e293b] hover:bg-indigo-50 hover:text-indigo-700 transition-colors border border-transparent hover:border-indigo-200"
          >
            <BookOpen className="size-4 text-indigo-600" />
            <span>화면매뉴얼입력</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          {/* 엑셀 다운로드 */}
          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs text-gray-600 hover:bg-gray-100 hover:text-gray-900 border border-gray-200"
            title="엑셀(CSV) 다운로드"
          >
            <Download className="size-3.5 text-emerald-600" />
            <span>엑셀</span>
          </button>

          {/* 초기화 */}
          <button
            onClick={() => {
              setConditions({ functionGroup: "", processName: "", screenId: "", screenName: "", site: "" });
              setRows(INITIAL_ROWS);
              resetGlobalSheetFilters();
              showToast("조회 조건과 시트 필터가 초기화되었습니다.");
            }}
            className="p-1 rounded text-gray-500 hover:bg-gray-100 hover:text-gray-800"
            title="조건 초기화"
          >
            <RotateCcw className="size-3.5" />
          </button>
        </div>
      </div>

      {/* 2. 조회조건 (Search Filter Section) */}
      <div className="p-3">
        <div className="bg-white border border-[#d8dce2] rounded-md p-3 shadow-xs">
          {/* 조회조건 타이틀 헤더 */}
          <div className="flex items-center gap-1.5 mb-2.5">
            <span className="size-2 rounded-full bg-[#7c4dff]" />
            <h3 className="text-xs font-bold text-[#475569]">조회조건</h3>
          </div>

          {/* 검색 폼 필드 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 items-center">
            {/* 업무기능 */}
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-gray-600 whitespace-nowrap min-w-[55px] text-right">
                업무기능
              </label>
              <select
                value={conditions.functionGroup}
                onChange={e => setConditions({ ...conditions, functionGroup: e.target.value })}
                className="flex-1 h-7 text-xs px-2 bg-white border border-[#cbd5e1] rounded focus:outline-none focus:border-[#7c4dff] text-gray-700"
              >
                <option value="">(전체)</option>
                <option value="시스템관리">시스템관리</option>
                <option value="재무회계">재무회계</option>
                <option value="영업관리">영업관리</option>
                <option value="공통관리">공통관리</option>
                <option value="구매자재">구매자재</option>
                <option value="인사급여">인사급여</option>
              </select>
            </div>

            {/* 업무프로세스 (스카이블루 인풋) */}
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-gray-600 whitespace-nowrap min-w-[70px] text-right">
                업무프로세스
              </label>
              <input
                type="text"
                placeholder=""
                value={conditions.processName}
                onChange={e => setConditions({ ...conditions, processName: e.target.value })}
                onKeyDown={e => e.key === "Enter" && handleSearch()}
                className="flex-1 h-7 text-xs px-2 bg-[#eaf3fa] border border-[#b8d8ec] rounded focus:outline-none focus:bg-white focus:border-[#7c4dff] text-gray-800"
              />
            </div>

            {/* 화면ID */}
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-gray-600 whitespace-nowrap min-w-[50px] text-right">
                화면ID
              </label>
              <input
                type="text"
                placeholder=""
                value={conditions.screenId}
                onChange={e => setConditions({ ...conditions, screenId: e.target.value })}
                onKeyDown={e => e.key === "Enter" && handleSearch()}
                className="flex-1 h-7 text-xs px-2 bg-white border border-[#cbd5e1] rounded focus:outline-none focus:border-[#7c4dff] text-gray-800"
              />
            </div>

            {/* 화면명 */}
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-gray-600 whitespace-nowrap min-w-[50px] text-right">
                화면명
              </label>
              <input
                type="text"
                placeholder=""
                value={conditions.screenName}
                onChange={e => setConditions({ ...conditions, screenName: e.target.value })}
                onKeyDown={e => e.key === "Enter" && handleSearch()}
                className="flex-1 h-7 text-xs px-2 bg-white border border-[#cbd5e1] rounded focus:outline-none focus:border-[#7c4dff] text-gray-800"
              />
            </div>

            {/* 사이트 */}
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-gray-600 whitespace-nowrap min-w-[45px] text-right">
                사이트
              </label>
              <input
                type="text"
                placeholder=""
                value={conditions.site}
                onChange={e => setConditions({ ...conditions, site: e.target.value })}
                onKeyDown={e => e.key === "Enter" && handleSearch()}
                className="flex-1 h-7 text-xs px-2 bg-white border border-[#cbd5e1] rounded focus:outline-none focus:border-[#7c4dff] text-gray-800"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3. Data Grid / Spreadsheet Sheet */}
      <div className="flex-1 px-3 pb-3 overflow-hidden flex flex-col">
        <div className="flex-1 bg-white border border-[#cbd5e1] rounded shadow-xs overflow-auto">
          <table
            ref={tableRef}
            data-sheet-can-add-row="true"
            className="w-full border-collapse text-left text-xs min-w-[900px]"
          >
            {/* Header Row */}
            <thead className="sticky top-0 z-10 bg-[#f1f3f5] text-[#334155] border-b border-[#cbd5e1]">
              <tr className="h-8 divide-x divide-[#cbd5e1]">
                {/* Row Header Indicator Corner */}
                <th className="w-10 px-1 text-center bg-[#e5e7eb] font-semibold text-gray-600">
                  <input
                    type="checkbox"
                    checked={rows.length > 0 && selectedIds.size === rows.length}
                    onChange={toggleSelectAll}
                    className="rounded border-gray-300 text-[#7c4dff] focus:ring-0 cursor-pointer"
                  />
                </th>

                {/* 화면내부코드 */}
                <th className="w-36 px-3 py-1 font-semibold text-center text-gray-700">
                  화면내부코드
                </th>

                {/* 화면명 (붉은색 헤더 텍스트!) */}
                <th className="w-64 px-3 py-1 font-bold text-center text-red-600">
                  화면명
                </th>

                {/* 화면ID */}
                <th className="w-40 px-3 py-1 font-semibold text-center text-gray-700">
                  화면ID
                </th>

                {/* 업무기능 */}
                <th className="w-28 px-3 py-1 font-semibold text-center text-gray-700">
                  업무기능
                </th>

                {/* 업무프로세스 */}
                <th className="w-28 px-3 py-1 font-semibold text-center text-gray-700">
                  업무프로세스
                </th>

                {/* 프로그램 경로 / URL */}
                <th className="w-64 px-3 py-1 font-semibold text-center text-gray-700">
                  프로그램경로
                </th>

                {/* 사용여부 */}
                <th className="w-20 px-2 py-1 font-semibold text-center text-gray-700">
                  사용여부
                </th>

                {/* 비고 */}
                <th className="px-3 py-1 font-semibold text-center text-gray-700">
                  비고
                </th>
              </tr>
            </thead>

            {/* Grid Body */}
            <tbody className="divide-y divide-[#e2e8f0]">
              {rows.map((row, index) => {
                const isSelected = selectedIds.has(row.id);
                const hasData = Boolean(row.internalCode || row.screenName);

                return (
                  <tr
                    key={row.id}
                    onClick={() => hasData && toggleSelectRow(row.id)}
                    className={`h-7 divide-x divide-[#cbd5e1] transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#e0e7ff]/40"
                        : index % 2 === 1
                        ? "bg-[#fafafa]"
                        : "bg-white"
                    } hover:bg-[#f1f5f9]`}
                  >
                    {/* Row Selector (A Column like in ERP) */}
                    <td className="w-10 text-center font-mono font-medium text-gray-500 bg-[#f8fafc] text-[11px]">
                      {hasData ? (
                        <div className="flex items-center justify-center gap-1">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              e.stopPropagation();
                              toggleSelectRow(row.id);
                            }}
                            className="size-3 rounded border-gray-300 text-[#7c4dff] focus:ring-0 cursor-pointer"
                          />
                          <span>{row.rowCode}</span>
                        </div>
                      ) : (
                        <span>{row.rowCode}</span>
                      )}
                    </td>

                    {/* 화면내부코드 */}
                    <td className="px-1.5 font-mono text-gray-700 text-center">
                      <input
                        type="text"
                        value={row.internalCode}
                        onChange={(e) => handleCellChange(row.id, "internalCode", e.target.value)}
                        onPaste={(e) => handleGridPaste(e, index, "internalCode")}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full bg-transparent border-none text-center font-mono focus:outline-none focus:ring-1 focus:ring-sky-400 rounded px-1 text-xs text-gray-700"
                      />
                    </td>

                    {/* 화면명 (스카이블루 열 배경 #e4f2fb) */}
                    <td className="px-1.5 bg-[#e4f2fb] text-gray-900 font-medium">
                      <input
                        type="text"
                        value={row.screenName}
                        onChange={(e) => handleCellChange(row.id, "screenName", e.target.value)}
                        onPaste={(e) => handleGridPaste(e, index, "screenName")}
                        onClick={(e) => e.stopPropagation()}
                        placeholder={index === 0 && !hasData ? "입력 또는 엑셀 Ctrl+V" : ""}
                        className="w-full bg-transparent border-none focus:outline-none focus:ring-1 focus:ring-sky-400 rounded px-1 text-xs font-semibold text-gray-900"
                      />
                    </td>

                    {/* 화면ID */}
                    <td className="px-1.5 font-mono text-gray-600">
                      <input
                        type="text"
                        value={row.screenId}
                        onChange={(e) => handleCellChange(row.id, "screenId", e.target.value)}
                        onPaste={(e) => handleGridPaste(e, index, "screenId")}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full bg-transparent border-none focus:outline-none focus:ring-1 focus:ring-purple-400 rounded px-1 text-xs"
                      />
                    </td>

                    {/* 업무기능 */}
                    <td className="px-1.5 text-center text-gray-700">
                      <input
                        type="text"
                        value={row.functionGroup}
                        onChange={(e) => handleCellChange(row.id, "functionGroup", e.target.value)}
                        onPaste={(e) => handleGridPaste(e, index, "functionGroup")}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full bg-transparent border-none text-center focus:outline-none focus:ring-1 focus:ring-sky-400 rounded px-1 text-xs"
                      />
                    </td>

                    {/* 업무프로세스 */}
                    <td className="px-1.5 text-center text-gray-700">
                      <input
                        type="text"
                        value={row.processName}
                        onChange={(e) => handleCellChange(row.id, "processName", e.target.value)}
                        onPaste={(e) => handleGridPaste(e, index, "processName")}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full bg-transparent border-none text-center focus:outline-none focus:ring-1 focus:ring-sky-400 rounded px-1 text-xs"
                      />
                    </td>

                    {/* 프로그램경로 */}
                    <td className="px-1.5 font-mono text-[11px] text-gray-500 max-w-[200px]" title={row.url}>
                      <input
                        type="text"
                        value={row.url}
                        onChange={(e) => handleCellChange(row.id, "url", e.target.value)}
                        onPaste={(e) => handleGridPaste(e, index, "url")}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full bg-transparent border-none font-mono focus:outline-none focus:ring-1 focus:ring-sky-400 rounded px-1 text-[11px] text-gray-600"
                      />
                    </td>

                    {/* 사용여부 */}
                    <td className="px-2 text-center">
                      {hasData && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCellChange(row.id, "isActive", !row.isActive);
                          }}
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                            row.isActive ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-500"
                          }`}
                        >
                          {row.isActive ? "사용" : "미사용"}
                        </button>
                      )}
                    </td>

                    {/* 비고 */}
                    <td className="px-1.5 text-gray-500 text-xs">
                      <input
                        type="text"
                        value={row.remarks}
                        onChange={(e) => handleCellChange(row.id, "remarks", e.target.value)}
                        onPaste={(e) => handleGridPaste(e, index, "remarks")}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full bg-transparent border-none focus:outline-none focus:ring-1 focus:ring-sky-400 rounded px-1 text-xs text-gray-600"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* 하단 상태바 */}
        <div className="h-6 flex items-center justify-between px-2 bg-[#f1f3f5] border-t border-[#cbd5e1] text-[11px] text-gray-600">
          <div className="flex items-center gap-4">
            <span>총 등록 건수: <strong>{rows.filter(r => r.internalCode).length}</strong> 건</span>
            <span>선택: <strong>{selectedIds.size}</strong> 건</span>
          </div>
          <div className="flex items-center gap-2 text-gray-400">
            <span>DUKSAN Portal Sheet Engine v2.0</span>
          </div>
        </div>
      </div>

      {/* Manual Modal */}
      {isManualModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-lg shadow-2xl border border-gray-200 w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 bg-[#7c4dff] text-white">
              <div className="flex items-center gap-2">
                <BookOpen className="size-4" />
                <h4 className="font-bold text-sm">프로그램 매뉴얼 입력 및 도움말</h4>
              </div>
              <button
                onClick={() => setIsManualModalOpen(false)}
                className="text-white/80 hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="font-semibold text-gray-700">화면 명칭</label>
                <p className="text-gray-900 font-bold mt-0.5">프로그램명 수정(사이트)-법인별 (P_SITE_CORP_01)</p>
              </div>
              <div>
                <label className="font-semibold text-gray-700">기능 설명</label>
                <textarea
                  defaultValue="각 사이트별, 법인별로 사용하는 ERP 화면의 타이틀 및 접근 URL, 프로세스 분류를 매핑하고 유지보수하는 관리 화면입니다."
                  className="w-full h-24 p-2 mt-1 border border-gray-300 rounded text-xs focus:outline-none focus:border-[#7c4dff]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setIsManualModalOpen(false)}
                  className="px-3 py-1.5 rounded border border-gray-300 text-gray-700 hover:bg-gray-50"
                >
                  닫기
                </button>
                <button
                  onClick={() => {
                    setIsManualModalOpen(false);
                    showToast("매뉴얼 내용이 저장되었습니다.");
                  }}
                  className="px-3 py-1.5 rounded bg-[#7c4dff] text-white font-semibold hover:bg-[#6a3ba2]"
                >
                  매뉴얼 저장
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
