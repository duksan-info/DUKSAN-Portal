"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  Download,
  Factory,
  Filter,
  FlaskConical,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  getStdCost0016Data,
  syncErpOperationRateToStdCost,
  type ErpOperationRateRowDto,
  type StdCost0016Payload,
} from "@/app/actions/stdcost/stdcost-0016";

type ViewMode =
  | "INTEGRATED"
  | "OPER_TIME"
  | "PHARM_STATUS"
  | "WORKCENTER_SUMMARY";

export function Stdcost0016Screen() {
  const [isPending, startTransition] = useTransition();
  const [payload, setPayload] = useState<StdCost0016Payload | null>(null);
  const [selectedVersionCode, setSelectedVersionCode] =
    useState<string>("2026-H1-STD");
  const [viewMode, setViewMode] = useState<ViewMode>("INTEGRATED");
  const [selectedRowSeqs, setSelectedRowSeqs] = useState<Set<number>>(
    new Set()
  );
  const [activeRow, setActiveRow] = useState<ErpOperationRateRowDto | null>(
    null
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Filter states matching ERP 생산 가동율 현황_duksan screenshot
  const [factUnit, setFactUnit] = useState("1");
  const [deptName, setDeptName] = useState("");
  const [empName, setEmpName] = useState("");
  const [workDateFr, setWorkDateFr] = useState("2026-11-01");
  const [workDateTo, setWorkDateTo] = useState("2026-11-06");
  const [workType, setWorkType] = useState("");
  const [workOrderNo, setWorkOrderNo] = useState("");
  const [isJobOrderEnd, setIsJobOrderEnd] = useState("");
  const [goodItemName, setGoodItemName] = useState("");
  const [goodItemNo, setGoodItemNo] = useState("");
  const [realLotNo, setRealLotNo] = useState("");
  const [goodItemSClassName, setGoodItemSClassName] = useState("");
  const [assyItemName, setAssyItemName] = useState("");
  const [assyItemNo, setAssyItemNo] = useState("");
  const [procName, setProcName] = useState("");
  const [workCenterName, setWorkCenterName] = useState("");

  const loadData = (overrideParams?: Record<string, any>) => {
    startTransition(async () => {
      try {
        const res = await getStdCost0016Data({
          versionCode: selectedVersionCode,
          factUnit,
          deptName,
          empName,
          workDateFr,
          workDateTo,
          workType,
          workOrderNo,
          isJobOrderEnd,
          goodItemName,
          goodItemNo,
          realLotNo,
          goodItemSClassName,
          assyItemName,
          assyItemNo,
          procName,
          workCenterName,
          ...overrideParams,
        });
        setPayload(res);
        if (res.selectedVersionCode) {
          setSelectedVersionCode(res.selectedVersionCode);
        }
        if (res.rows.length > 0) {
          setActiveRow(res.rows[0]);
        } else {
          setActiveRow(null);
        }
        setSelectedRowSeqs(new Set());
      } catch (err: any) {
        setToastMsg(err?.message || "ERP 생산 가동율 조회 중 오류가 발생했습니다.");
      }
    });
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = useMemo(() => payload?.rows ?? [], [payload]);
  const wcSummaries = useMemo(
    () => payload?.workCenterSummaries ?? [],
    [payload]
  );
  const totalSummary = payload?.totalSummary;

  const toggleAllRows = () => {
    if (selectedRowSeqs.size === rows.length && rows.length > 0) {
      setSelectedRowSeqs(new Set());
    } else {
      setSelectedRowSeqs(new Set(rows.map((r) => r.workReportSeq)));
    }
  };

  const toggleOneRow = (seq: number) => {
    const next = new Set(selectedRowSeqs);
    if (next.has(seq)) next.delete(seq);
    else next.add(seq);
    setSelectedRowSeqs(next);
  };

  const handleSyncToStdCost = () => {
    if (!selectedVersionCode) {
      setToastMsg("연동할 표준원가 버전을 선택해주세요.");
      return;
    }
    const targetRows =
      selectedRowSeqs.size > 0
        ? rows.filter((r) => selectedRowSeqs.has(r.workReportSeq))
        : rows;

    if (targetRows.length === 0) {
      setToastMsg("표준원가 라우팅에 반영할 실적 행이 없습니다.");
      return;
    }

    startTransition(async () => {
      try {
        const res = await syncErpOperationRateToStdCost({
          versionCode: selectedVersionCode,
          items: targetRows.map((r) => ({
            goodItemSeq: r.goodItemSeq,
            goodItemNo: r.goodItemNo,
            goodItemName: r.goodItemName,
            goodItemSpec: r.goodItemSpec,
            prodUnitName: r.prodUnitName,
            procName: r.procName,
            workCenterSeq: r.workCenterSeq,
            workCenterName: r.workCenterName,
            okQty: r.okQty,
            workHour: r.workHour,
            procHour: r.procHour,
            workerQty: r.workerQty,
          })),
        });
        setToastMsg(res.message);
      } catch (err: any) {
        setToastMsg(err?.message || "표준원가 반영 중 오류가 발생했습니다.");
      }
    });
  };

  const handleExportCsv = () => {
    if (rows.length === 0) return;
    const headers = [
      "No",
      "생산사업장",
      "작업지시번호",
      "작업일",
      "생산부서",
      "완성품명",
      "완성품번",
      "완성품규격",
      "제조번호(Lot)",
      "제품소분류",
      "공정품명",
      "공정품번",
      "공정",
      "워크센터",
      "단위",
      "지시수량",
      "생산수량",
      "양품수량",
      "불량수량",
      "작업시간(H)",
      "투입공수(MH)",
      "투입인원",
      "일가동율(%)",
      "지시달성율(%)",
      "시간당생산량",
      "작업자",
      "작업구분",
      "시험상태",
      "시험번호(QCNo)",
      "시험의뢰번호",
      "작업완료",
      "자재투입",
      "입고여부",
      "비고",
    ];
    const csvLines = [
      headers.join(","),
      ...rows.map((r) =>
        [
          r.idxNo,
          `"${r.factUnitName}"`,
          `"${r.workOrderNo}"`,
          r.workDate,
          `"${r.deptName}"`,
          `"${r.goodItemName.replace(/"/g, '""')}"`,
          `"${r.goodItemNo}"`,
          `"${r.goodItemSpec.replace(/"/g, '""')}"`,
          `"${r.realLotNo}"`,
          `"${r.goodItemSClassName}"`,
          `"${r.assyItemName.replace(/"/g, '""')}"`,
          `"${r.assyItemNo}"`,
          `"${r.procName}"`,
          `"${r.workCenterName.replace(/"/g, '""')}"`,
          r.prodUnitName,
          r.orderQty,
          r.prodQty,
          r.okQty,
          r.badQty,
          r.workHour.toFixed(2),
          r.procHour.toFixed(2),
          r.workerQty,
          r.shiftOperRate.toFixed(1),
          r.orderAchieveRate.toFixed(1),
          r.qtyPerWorkHour.toFixed(1),
          `"${r.empName}"`,
          `"${r.workTypeName}"`,
          `"${r.testStatusName}"`,
          `"${r.qcNo}"`,
          `"${r.testReqNo}"`,
          r.isJobOrderEnd ? "완료" : "진행",
          r.isMatInput ? "Y" : "N",
          r.isGoodIn ? "Y" : "N",
          `"${r.remark.replace(/"/g, '""')}"`,
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + csvLines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ERP_생산가동율현황_${workDateFr}_${workDateTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full max-w-none h-full flex flex-col overflow-hidden p-2 gap-1.5 text-[11px] bg-slate-50/60">
      {/* 1. Compact Header Bar */}
      <div className="flex items-center justify-between bg-white border border-slate-200 rounded-md px-2.5 py-1.5 shrink-0 shadow-2xs">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Activity className="w-3.5 h-3.5" />
          </div>
          <h1 className="font-bold text-slate-800 text-[13px] truncate">
            ERP 생산 가동율 조회 (생산 가동율 현황_duksan)
          </h1>
          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono text-[10px] border border-indigo-200 shrink-0">
            EXEC duksan_SPDSFCWorkReportQuery + _SPDSFCWorkReportPharmQueryStatus2
          </span>
          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px] shrink-0">
            ServiceSeq: 6283 / PgmSeq: 93520042
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-slate-500 font-medium">연동 표준원가 버전:</span>
          <select
            value={selectedVersionCode}
            onChange={(e) => setSelectedVersionCode(e.target.value)}
            className="h-6 px-2 rounded border border-slate-300 bg-white text-[11px] font-medium text-slate-700"
          >
            {payload?.versions.map((v) => (
              <option key={v.versionCode} value={v.versionCode}>
                {v.versionCode} ({v.versionName}) [{v.status}]
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleSyncToStdCost}
            disabled={isPending || rows.length === 0}
            className="h-6 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold flex items-center gap-1 shadow-2xs transition-colors cursor-pointer"
          >
            <Sparkles className="w-3 h-3" />
            <span>
              {selectedRowSeqs.size > 0
                ? `선택(${selectedRowSeqs.size}건)`
                : `전체(${rows.length}건)`}{" "}
              작업시간·공수 표준원가 반영 & 롤업
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={rows.length === 0}
            className="h-6 px-2 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>CSV 다운로드</span>
          </button>
        </div>
      </div>

      {/* Toast message if any */}
      {toastMsg && (
        <div className="flex items-center justify-between bg-indigo-950 text-white px-3 py-1 rounded text-[11px] shrink-0">
          <span>{toastMsg}</span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-indigo-200 hover:text-white font-bold ml-4 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* 2. Compact 2-Row ERP Search Condition Bar (Matching 생산 가동율 현황_duksan) */}
      <div className="bg-white border border-slate-200 rounded-md px-2.5 py-1.5 shrink-0 flex flex-col gap-1 shadow-2xs">
        {/* Row 1 */}
        <div className="grid grid-cols-12 gap-1.5 items-center">
          <div className="col-span-2 flex items-center gap-1">
            <label className="w-14 shrink-0 text-slate-600 font-semibold text-right">
              생산사업장
            </label>
            <select
              value={factUnit}
              onChange={(e) => setFactUnit(e.target.value)}
              className="flex-1 h-6 px-1.5 rounded border border-slate-300 bg-white text-[11px]"
            >
              {(
                payload?.factUnitOptions ?? [
                  { value: "1", label: "안산공장" },
                  { value: "2", label: "진천공장" },
                  { value: "", label: "전체 사업장" },
                ]
              ).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="col-span-3 flex items-center gap-1">
            <label className="w-10 shrink-0 text-rose-600 font-semibold text-right">
              작업일
            </label>
            <input
              type="date"
              value={workDateFr}
              onChange={(e) => setWorkDateFr(e.target.value)}
              className="flex-1 h-6 px-1.5 rounded border border-slate-300 text-[11px]"
            />
            <span className="text-slate-400">~</span>
            <input
              type="date"
              value={workDateTo}
              onChange={(e) => setWorkDateTo(e.target.value)}
              className="flex-1 h-6 px-1.5 rounded border border-slate-300 text-[11px]"
            />
          </div>

          <div className="col-span-2 flex items-center gap-1">
            <label className="w-12 shrink-0 text-slate-600 font-semibold text-right">
              생산부서
            </label>
            <input
              type="text"
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              placeholder="예: 안산생산"
              className="flex-1 h-6 px-1.5 rounded border border-slate-300 bg-sky-50/40 text-[11px]"
            />
          </div>

          <div className="col-span-1 flex items-center gap-1">
            <label className="w-9 shrink-0 text-slate-600 font-semibold text-right">
              작업자
            </label>
            <input
              type="text"
              value={empName}
              onChange={(e) => setEmpName(e.target.value)}
              placeholder="성명"
              className="w-full h-6 px-1.5 rounded border border-slate-300 text-[11px]"
            />
          </div>

          <div className="col-span-2 flex items-center gap-1">
            <label className="w-12 shrink-0 text-slate-600 font-semibold text-right">
              작업구분
            </label>
            <select
              value={workType}
              onChange={(e) => setWorkType(e.target.value)}
              className="flex-1 h-6 px-1.5 rounded border border-slate-300 bg-white text-[11px]"
            >
              {(
                payload?.workTypeOptions ?? [
                  { value: "", label: "전체 작업구분" },
                ]
              ).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="col-span-2 flex items-center gap-1">
            <label className="w-15 shrink-0 text-slate-600 font-semibold text-right">
              작업지시번호
            </label>
            <input
              type="text"
              value={workOrderNo}
              onChange={(e) => setWorkOrderNo(e.target.value)}
              placeholder="예: M261102"
              className="flex-1 h-6 px-1.5 rounded border border-slate-300 text-[11px]"
            />
          </div>
        </div>

        {/* Row 2 */}
        <div className="grid grid-cols-12 gap-1.5 items-center">
          <div className="col-span-2 flex items-center gap-1">
            <label className="w-14 shrink-0 text-slate-600 font-semibold text-right">
              완성품명
            </label>
            <input
              type="text"
              value={goodItemName}
              onChange={(e) => setGoodItemName(e.target.value)}
              placeholder="예: Ethyl Alcohol"
              className="flex-1 h-6 px-1.5 rounded border border-slate-300 text-[11px]"
            />
          </div>

          <div className="col-span-1 flex items-center gap-1">
            <label className="w-10 shrink-0 text-slate-600 font-semibold text-right">
              완성품번
            </label>
            <input
              type="text"
              value={goodItemNo}
              onChange={(e) => setGoodItemNo(e.target.value)}
              placeholder="품번"
              className="w-full h-6 px-1.5 rounded border border-slate-300 text-[11px]"
            />
          </div>

          <div className="col-span-1 flex items-center gap-1">
            <label className="w-10 shrink-0 text-slate-600 font-semibold text-right">
              제조번호
            </label>
            <input
              type="text"
              value={realLotNo}
              onChange={(e) => setRealLotNo(e.target.value)}
              placeholder="LotNo"
              className="w-full h-6 px-1.5 rounded border border-slate-300 text-[11px]"
            />
          </div>

          <div className="col-span-2 flex items-center gap-1">
            <label className="w-13 shrink-0 text-slate-600 font-semibold text-right">
              제품소분류
            </label>
            <select
              value={goodItemSClassName}
              onChange={(e) => setGoodItemSClassName(e.target.value)}
              className="flex-1 h-6 px-1.5 rounded border border-slate-300 bg-white text-[11px]"
            >
              <option value="">전체 소분류</option>
              {(payload?.sClassOptions ?? []).map((sc) => (
                <option key={sc} value={sc}>
                  {sc}
                </option>
              ))}
            </select>
          </div>

          <div className="col-span-1 flex items-center gap-1">
            <label className="w-10 shrink-0 text-slate-600 font-semibold text-right">
              공정품명
            </label>
            <input
              type="text"
              value={assyItemName}
              onChange={(e) => setAssyItemName(e.target.value)}
              placeholder="공정품"
              className="w-full h-6 px-1.5 rounded border border-slate-300 text-[11px]"
            />
          </div>

          <div className="col-span-1 flex items-center gap-1">
            <label className="w-8 shrink-0 text-slate-600 font-semibold text-right">
              공정
            </label>
            <input
              type="text"
              value={procName}
              onChange={(e) => setProcName(e.target.value)}
              placeholder="포장"
              className="w-full h-6 px-1.5 rounded border border-slate-300 text-[11px]"
            />
          </div>

          <div className="col-span-2 flex items-center gap-1">
            <label className="w-11 shrink-0 text-slate-600 font-semibold text-right">
              워크센터
            </label>
            <input
              type="text"
              value={workCenterName}
              onChange={(e) => setWorkCenterName(e.target.value)}
              placeholder="예: 고순도 포장"
              className="flex-1 h-6 px-1.5 rounded border border-slate-300 bg-sky-50/40 text-[11px]"
            />
          </div>

          <div className="col-span-1 flex items-center gap-1">
            <label className="w-10 shrink-0 text-slate-600 font-semibold text-right">
              작업완료
            </label>
            <select
              value={isJobOrderEnd}
              onChange={(e) => setIsJobOrderEnd(e.target.value)}
              className="w-full h-6 px-1 rounded border border-slate-300 bg-white text-[11px]"
            >
              <option value="">전체</option>
              <option value="1">완료</option>
              <option value="0">진행중</option>
            </select>
          </div>

          <div className="col-span-1 flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => loadData()}
              disabled={isPending}
              className="w-full h-6 px-2 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center justify-center gap-1 shadow-2xs cursor-pointer"
            >
              {isPending ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Search className="w-3 h-3" />
              )}
              <span>조회</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3. KPI Summary Strip + View Mode Tabs */}
      <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-2.5 py-1 shrink-0 shadow-2xs">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="flex items-center gap-1">
            <span className="text-slate-500">실적건수</span>
            <span className="font-bold text-slate-900">
              {(totalSummary?.totalRows ?? 0).toLocaleString()}건
            </span>
            <span className="text-slate-400 text-[10px]">
              (지시 {totalSummary?.distinctWorkOrders ?? 0} / 품목{" "}
              {totalSummary?.distinctItems ?? 0} / WC{" "}
              {totalSummary?.distinctWorkCenters ?? 0})
            </span>
          </div>
          <div className="h-3 w-px bg-slate-200" />
          <div className="flex items-center gap-1">
            <span className="text-slate-500">총 양품/지시수량</span>
            <span className="font-bold text-indigo-700">
              {(totalSummary?.sumOkQty ?? 0).toLocaleString()}
            </span>
            <span className="text-slate-400">
              / {(totalSummary?.sumOrderQty ?? 0).toLocaleString()}
            </span>
            <span className="px-1 py-0.2 rounded bg-indigo-50 text-indigo-700 font-semibold text-[10px]">
              달성 {(totalSummary?.avgOrderAchieveRate ?? 0).toFixed(1)}%
            </span>
          </div>
          <div className="h-3 w-px bg-slate-200" />
          <div className="flex items-center gap-1">
            <span className="text-slate-500">총 작업시간 / 공수(MH)</span>
            <span className="font-bold text-emerald-700">
              {(totalSummary?.sumWorkHour ?? 0).toFixed(1)}h
            </span>
            <span className="text-slate-400">/</span>
            <span className="font-bold text-teal-700">
              {(totalSummary?.sumProcHour ?? 0).toFixed(1)}MH
            </span>
            <span className="text-slate-400 text-[10px]">
              ({totalSummary?.sumWorkerQty ?? 0}명)
            </span>
          </div>
          <div className="h-3 w-px bg-slate-200" />
          <div className="flex items-center gap-1">
            <span className="text-slate-500">평균 일가동율(8h기준)</span>
            <span className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">
              {(totalSummary?.avgShiftOperRate ?? 0).toFixed(1)}%
            </span>
          </div>
          <div className="h-3 w-px bg-slate-200" />
          <div className="flex items-center gap-1">
            <span className="text-slate-500">시험합격 / 입고완료</span>
            <span className="font-bold text-emerald-700">
              {totalSummary?.qcPassCount ?? 0}건
            </span>
            <span className="text-slate-400">/</span>
            <span className="font-bold text-sky-700">
              {totalSummary?.goodInCount ?? 0}건
            </span>
          </div>
        </div>

        {/* View Mode Selector Tabs */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode("INTEGRATED")}
            className={`h-6 px-2 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              viewMode === "INTEGRATED"
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Layers className="w-3 h-3" />
            <span>가동율+생산실적 통합 ({rows.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("OPER_TIME")}
            className={`h-6 px-2 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              viewMode === "OPER_TIME"
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>작업시간·가동율 상세</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("PHARM_STATUS")}
            className={`h-6 px-2 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              viewMode === "PHARM_STATUS"
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <FlaskConical className="w-3 h-3" />
            <span>시험·입고승인 상태 (Status2)</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("WORKCENTER_SUMMARY")}
            className={`h-6 px-2 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              viewMode === "WORKCENTER_SUMMARY"
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Factory className="w-3 h-3" />
            <span>워크센터별 가동율 집계 ({wcSummaries.length})</span>
          </button>
        </div>
      </div>

      {/* 4. Single-Screen Full-Width Table Container (No Horizontal Scrollbar) */}
      <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-md flex flex-col overflow-hidden shadow-2xs">
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
          {viewMode === "WORKCENTER_SUMMARY" ? (
            <table className="w-full table-fixed border-collapse text-[11px]">
              <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 border-b border-slate-300">
                <tr>
                  <th className="w-[4%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    No
                  </th>
                  <th className="w-[8%] py-1.5 px-1.5 text-left font-semibold border-r border-slate-200">
                    생산부서
                  </th>
                  <th className="w-[18%] py-1.5 px-1.5 text-left font-semibold border-r border-slate-200">
                    워크센터 (WorkCenter)
                  </th>
                  <th className="w-[14%] py-1.5 px-1.5 text-left font-semibold border-r border-slate-200">
                    코스트센터 (CCtr)
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    공정
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    작업건수
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    품목수
                  </th>
                  <th className="w-[7%] py-1.5 px-1.5 text-right font-semibold border-r border-slate-200">
                    지시수량합
                  </th>
                  <th className="w-[7%] py-1.5 px-1.5 text-right font-semibold border-r border-slate-200">
                    양품수량합
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    작업시간(H)
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    투입공수(MH)
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    투입인원
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    일가동율
                  </th>
                  <th className="w-[4%] py-1.5 px-1 text-right font-semibold">
                    시간당생산
                  </th>
                </tr>
                {/* TOTAL Row */}
                <tr className="bg-emerald-100/90 text-emerald-950 font-bold border-b border-emerald-300">
                  <td className="py-1 px-1 text-center border-r border-emerald-200">
                    -
                  </td>
                  <td
                    colSpan={4}
                    className="py-1 px-1.5 text-left border-r border-emerald-200"
                  >
                    TOTAL (전체 {wcSummaries.length}개 워크센터·공정 집계)
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.totalRows ?? 0).toLocaleString()}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.distinctItems ?? 0).toLocaleString()}
                  </td>
                  <td className="py-1 px-1.5 text-right border-r border-emerald-200">
                    {(totalSummary?.sumOrderQty ?? 0).toLocaleString()}
                  </td>
                  <td className="py-1 px-1.5 text-right border-r border-emerald-200">
                    {(totalSummary?.sumOkQty ?? 0).toLocaleString()}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.sumWorkHour ?? 0).toFixed(1)}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.sumProcHour ?? 0).toFixed(1)}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.sumWorkerQty ?? 0).toLocaleString()}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.avgShiftOperRate ?? 0).toFixed(1)}%
                  </td>
                  <td className="py-1 px-1 text-right">
                    {(totalSummary?.avgQtyPerWorkHour ?? 0).toFixed(1)}
                  </td>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {wcSummaries.map((wc, idx) => (
                  <tr
                    key={`${wc.workCenterSeq}_${wc.procName}_${idx}`}
                    className="hover:bg-indigo-50/50 transition-colors"
                  >
                    <td className="py-1 px-1 text-center text-slate-500 border-r border-slate-100">
                      {idx + 1}
                    </td>
                    <td className="py-1 px-1.5 truncate border-r border-slate-100">
                      {wc.deptName}
                    </td>
                    <td
                      className="py-1 px-1.5 font-semibold text-slate-800 truncate border-r border-slate-100"
                      title={wc.workCenterName}
                    >
                      {wc.workCenterName}
                    </td>
                    <td
                      className="py-1 px-1.5 text-slate-600 truncate border-r border-slate-100"
                      title={wc.cctrName}
                    >
                      {wc.cctrName}
                    </td>
                    <td className="py-1 px-1 text-center border-r border-slate-100">
                      <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 font-medium">
                        {wc.procName}
                      </span>
                    </td>
                    <td className="py-1 px-1 text-right font-medium border-r border-slate-100">
                      {wc.reportCount.toLocaleString()}
                    </td>
                    <td className="py-1 px-1 text-right text-slate-600 border-r border-slate-100">
                      {wc.distinctItemCount.toLocaleString()}
                    </td>
                    <td className="py-1 px-1.5 text-right text-slate-700 border-r border-slate-100">
                      {wc.sumOrderQty.toLocaleString()}
                    </td>
                    <td className="py-1 px-1.5 text-right font-bold text-indigo-700 border-r border-slate-100">
                      {wc.sumOkQty.toLocaleString()}
                    </td>
                    <td className="py-1 px-1 text-right font-bold text-emerald-700 border-r border-slate-100">
                      {wc.sumWorkHour.toFixed(1)}
                    </td>
                    <td className="py-1 px-1 text-right font-semibold text-teal-700 border-r border-slate-100">
                      {wc.sumProcHour.toFixed(1)}
                    </td>
                    <td className="py-1 px-1 text-right text-slate-700 border-r border-slate-100">
                      {wc.sumWorkerQty}
                    </td>
                    <td className="py-1 px-1 text-right font-bold border-r border-slate-100">
                      <span
                        className={
                          wc.avgShiftOperRate >= 80
                            ? "text-emerald-700"
                            : wc.avgShiftOperRate >= 50
                              ? "text-amber-700"
                              : "text-slate-600"
                        }
                      >
                        {wc.avgShiftOperRate.toFixed(1)}%
                      </span>
                    </td>
                    <td className="py-1 px-1 text-right font-mono text-slate-700">
                      {wc.avgQtyPerWorkHour.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : viewMode === "OPER_TIME" ? (
            <table className="w-full table-fixed border-collapse text-[11px]">
              <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 border-b border-slate-300">
                <tr>
                  <th className="w-[3%] py-1.5 px-1 text-center border-r border-slate-200">
                    <input
                      type="checkbox"
                      checked={
                        rows.length > 0 && selectedRowSeqs.size === rows.length
                      }
                      onChange={toggleAllRows}
                    />
                  </th>
                  <th className="w-[3%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    No
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    작업일
                  </th>
                  <th className="w-[8%] py-1.5 px-1 text-left font-semibold border-r border-slate-200">
                    작업지시번호
                  </th>
                  <th className="w-[14%] py-1.5 px-1.5 text-left font-semibold border-r border-slate-200">
                    완성품명
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-left font-semibold border-r border-slate-200">
                    완성품번
                  </th>
                  <th className="w-[13%] py-1.5 px-1.5 text-left font-semibold border-r border-slate-200">
                    워크센터
                  </th>
                  <th className="w-[4%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    공정
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    지시수량
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    양품수량
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    시작~종료
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    작업시간(H)
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    공수(MH)
                  </th>
                  <th className="w-[4%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    인원
                  </th>
                  <th className="w-[4%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    일가동율
                  </th>
                  <th className="w-[4%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    시간당생산
                  </th>
                  <th className="w-[4%] py-1.5 px-1 text-right font-semibold">
                    단위당공수
                  </th>
                </tr>
                {/* TOTAL Row */}
                <tr className="bg-emerald-100/90 text-emerald-950 font-bold border-b border-emerald-300">
                  <td className="py-1 px-1 text-center border-r border-emerald-200">
                    -
                  </td>
                  <td className="py-1 px-1 text-center border-r border-emerald-200">
                    1
                  </td>
                  <td
                    colSpan={6}
                    className="py-1 px-1.5 text-center border-r border-emerald-200"
                  >
                    TOTAL ({rows.length}건)
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.sumOrderQty ?? 0).toLocaleString()}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.sumOkQty ?? 0).toLocaleString()}
                  </td>
                  <td className="py-1 px-1 text-center border-r border-emerald-200">
                    -
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.sumWorkHour ?? 0).toFixed(1)}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.sumProcHour ?? 0).toFixed(1)}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.sumWorkerQty ?? 0).toLocaleString()}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.avgShiftOperRate ?? 0).toFixed(1)}%
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.avgQtyPerWorkHour ?? 0).toFixed(1)}
                  </td>
                  <td className="py-1 px-1 text-right">
                    {totalSummary && totalSummary.sumOkQty > 0
                      ? (
                          totalSummary.sumProcHour / totalSummary.sumOkQty
                        ).toFixed(4)
                      : "0.0000"}
                  </td>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((r) => {
                  const isSelected = selectedRowSeqs.has(r.workReportSeq);
                  const isActive =
                    activeRow?.workReportSeq === r.workReportSeq;
                  return (
                    <tr
                      key={r.workReportSeq}
                      onClick={() => setActiveRow(r)}
                      className={`cursor-pointer transition-colors ${
                        isActive
                          ? "bg-indigo-50/90"
                          : isSelected
                            ? "bg-emerald-50/50"
                            : "hover:bg-slate-50"
                      }`}
                    >
                      <td
                        className="py-1 px-1 text-center border-r border-slate-100"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleOneRow(r.workReportSeq)}
                        />
                      </td>
                      <td className="py-1 px-1 text-center text-slate-500 border-r border-slate-100">
                        {r.idxNo + 1}
                      </td>
                      <td className="py-1 px-1 text-center text-slate-700 border-r border-slate-100">
                        {r.workDate}
                      </td>
                      <td className="py-1 px-1 font-mono text-slate-800 truncate border-r border-slate-100">
                        {r.workOrderNo}
                      </td>
                      <td
                        className="py-1 px-1.5 font-semibold text-slate-900 truncate border-r border-slate-100"
                        title={r.goodItemName}
                      >
                        {r.goodItemName}
                      </td>
                      <td className="py-1 px-1 font-mono text-indigo-700 truncate border-r border-slate-100">
                        {r.goodItemNo}
                      </td>
                      <td
                        className="py-1 px-1.5 text-slate-700 truncate border-r border-slate-100"
                        title={r.workCenterName}
                      >
                        {r.workCenterName}
                      </td>
                      <td className="py-1 px-1 text-center text-slate-700 border-r border-slate-100">
                        {r.procName}
                      </td>
                      <td className="py-1 px-1 text-right text-slate-600 border-r border-slate-100">
                        {r.orderQty.toLocaleString()}
                      </td>
                      <td className="py-1 px-1 text-right font-bold text-indigo-700 border-r border-slate-100">
                        {r.okQty.toLocaleString()}
                      </td>
                      <td className="py-1 px-1 text-center font-mono text-[10px] text-slate-500 border-r border-slate-100">
                        {r.workStartTime || r.workEndTime
                          ? `${r.workStartTime || "--:--"}~${r.workEndTime || "--:--"}`
                          : "-"}
                      </td>
                      <td className="py-1 px-1 text-right font-bold text-emerald-700 bg-emerald-50/40 border-r border-slate-100">
                        {r.workHour.toFixed(2)}
                      </td>
                      <td className="py-1 px-1 text-right font-semibold text-teal-700 bg-teal-50/40 border-r border-slate-100">
                        {r.procHour.toFixed(2)}
                      </td>
                      <td className="py-1 px-1 text-right text-slate-700 border-r border-slate-100">
                        {r.workerQty}
                      </td>
                      <td className="py-1 px-1 text-right font-bold border-r border-slate-100">
                        <span
                          className={
                            r.shiftOperRate >= 80
                              ? "text-emerald-700"
                              : r.shiftOperRate >= 50
                                ? "text-amber-700"
                                : "text-slate-600"
                          }
                        >
                          {r.shiftOperRate.toFixed(1)}%
                        </span>
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-700 border-r border-slate-100">
                        {r.qtyPerWorkHour.toFixed(1)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-600">
                        {r.procHourPerUnit.toFixed(4)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : viewMode === "PHARM_STATUS" ? (
            <table className="w-full table-fixed border-collapse text-[11px]">
              <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 border-b border-slate-300">
                <tr>
                  <th className="w-[3%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    No
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    실적번호
                  </th>
                  <th className="w-[8%] py-1.5 px-1 text-left font-semibold border-r border-slate-200">
                    작업지시번호
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    작업일
                  </th>
                  <th className="w-[15%] py-1.5 px-1.5 text-left font-semibold border-r border-slate-200">
                    완성품명
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-left font-semibold border-r border-slate-200">
                    완성품번
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-left font-semibold border-r border-slate-200">
                    제조번호
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    양품수량
                  </th>
                  <th className="w-[6%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    시험상태
                  </th>
                  <th className="w-[8%] py-1.5 px-1 text-left font-semibold border-r border-slate-200">
                    시험의뢰번호
                  </th>
                  <th className="w-[8%] py-1.5 px-1 text-left font-semibold border-r border-slate-200">
                    시험번호(QCNo)
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    샘플수량
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    자재투입
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    미투입자재
                  </th>
                  <th className="w-[4%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    입고여부
                  </th>
                  <th className="w-[4%] py-1.5 px-1 text-center font-semibold">
                    작업완료
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((r) => {
                  const isActive =
                    activeRow?.workReportSeq === r.workReportSeq;
                  return (
                    <tr
                      key={r.workReportSeq}
                      onClick={() => setActiveRow(r)}
                      className={`cursor-pointer transition-colors ${
                        isActive ? "bg-indigo-50/90" : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="py-1 px-1 text-center text-slate-500 border-r border-slate-100">
                        {r.idxNo + 1}
                      </td>
                      <td className="py-1 px-1 text-center font-mono text-slate-500 border-r border-slate-100">
                        {r.workReportSeq}
                      </td>
                      <td className="py-1 px-1 font-mono text-slate-800 truncate border-r border-slate-100">
                        {r.workOrderNo}
                      </td>
                      <td className="py-1 px-1 text-center text-slate-700 border-r border-slate-100">
                        {r.workDate}
                      </td>
                      <td
                        className="py-1 px-1.5 font-semibold text-slate-900 truncate border-r border-slate-100"
                        title={r.goodItemName}
                      >
                        {r.goodItemName}
                      </td>
                      <td className="py-1 px-1 font-mono text-indigo-700 truncate border-r border-slate-100">
                        {r.goodItemNo}
                      </td>
                      <td className="py-1 px-1 font-mono text-slate-700 truncate border-r border-slate-100">
                        {r.realLotNo}
                      </td>
                      <td className="py-1 px-1 text-right font-bold text-indigo-700 border-r border-slate-100">
                        {r.okQty.toLocaleString()}
                      </td>
                      <td className="py-1 px-1 text-center border-r border-slate-100">
                        <span
                          className={`px-1.5 py-0.2 rounded font-semibold text-[10px] ${
                            r.testStatusName === "합격"
                              ? "bg-emerald-100 text-emerald-800"
                              : r.testStatusName === "시험의뢰"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {r.testStatusName}
                        </span>
                      </td>
                      <td className="py-1 px-1 font-mono text-slate-700 truncate border-r border-slate-100">
                        {r.testReqNo || "-"}
                      </td>
                      <td className="py-1 px-1 font-mono text-indigo-700 truncate border-r border-slate-100">
                        {r.qcNo || "-"}
                      </td>
                      <td className="py-1 px-1 text-right text-slate-600 border-r border-slate-100">
                        {r.sampleQty > 0
                          ? `${r.sampleQty} ${r.sampleUnitName}`
                          : "0"}
                      </td>
                      <td className="py-1 px-1 text-center border-r border-slate-100">
                        <span
                          className={
                            r.isMatInput
                              ? "text-emerald-700 font-bold"
                              : "text-rose-600"
                          }
                        >
                          {r.isMatInput ? "투입완료" : "미투입"}
                        </span>
                      </td>
                      <td className="py-1 px-1 text-center border-r border-slate-100">
                        <span
                          className={
                            r.isExistNotInput
                              ? "text-rose-600 font-bold"
                              : "text-slate-500"
                          }
                        >
                          {r.isExistNotInput ? "존재" : "없음"}
                        </span>
                      </td>
                      <td className="py-1 px-1 text-center border-r border-slate-100">
                        <span
                          className={
                            r.isGoodIn
                              ? "text-sky-700 font-bold"
                              : "text-slate-400"
                          }
                        >
                          {r.isGoodIn ? "입고" : "미입고"}
                        </span>
                      </td>
                      <td className="py-1 px-1 text-center">
                        <span
                          className={
                            r.isJobOrderEnd
                              ? "text-emerald-700 font-bold"
                              : "text-amber-700"
                          }
                        >
                          {r.isJobOrderEnd ? "완료" : "진행"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            /* Default View: INTEGRATED (Matches ERP 생산 가동율 현황_duksan + Key Operation Rate Columns on Single Screen) */
            <table className="w-full table-fixed border-collapse text-[11px]">
              <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 border-b border-slate-300">
                <tr>
                  <th className="w-[2.5%] py-1.5 px-1 text-center border-r border-slate-200">
                    <input
                      type="checkbox"
                      checked={
                        rows.length > 0 && selectedRowSeqs.size === rows.length
                      }
                      onChange={toggleAllRows}
                    />
                  </th>
                  <th className="w-[2.5%] py-1.5 px-0.5 text-center font-semibold border-r border-slate-200">
                    No
                  </th>
                  <th className="w-[4.5%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    생산사업장
                  </th>
                  <th className="w-[7.5%] py-1.5 px-1 text-left font-semibold border-r border-slate-200">
                    작업지시번호
                  </th>
                  <th className="w-[5.5%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    작업일
                  </th>
                  <th className="w-[4.5%] py-1.5 px-1 text-center font-semibold border-r border-slate-200">
                    생산부서
                  </th>
                  <th className="w-[13%] py-1.5 px-1.5 text-left font-semibold border-r border-slate-200">
                    완성품명
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-left font-semibold border-r border-slate-200">
                    완성품번
                  </th>
                  <th className="w-[9%] py-1.5 px-1 text-left font-semibold border-r border-slate-200">
                    완성품규격
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-left font-semibold border-r border-slate-200">
                    제조번호
                  </th>
                  <th className="w-[10%] py-1.5 px-1 text-left font-semibold border-r border-slate-200">
                    워크센터
                  </th>
                  <th className="w-[3.5%] py-1.5 px-0.5 text-center font-semibold border-r border-slate-200">
                    공정
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    지시수량
                  </th>
                  <th className="w-[5%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    양품수량
                  </th>
                  <th className="w-[4.5%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    작업(H)
                  </th>
                  <th className="w-[4.5%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    공수(MH)
                  </th>
                  <th className="w-[4.5%] py-1.5 px-1 text-right font-semibold border-r border-slate-200">
                    가동율
                  </th>
                  <th className="w-[4%] py-1.5 px-1 text-center font-semibold">
                    시험상태
                  </th>
                </tr>
                {/* Sticky Green TOTAL Row matching ERP screenshot Row 1 */}
                <tr className="bg-emerald-100/90 text-emerald-950 font-bold border-b border-emerald-300">
                  <td className="py-1 px-1 text-center border-r border-emerald-200">
                    -
                  </td>
                  <td className="py-1 px-0.5 text-center border-r border-emerald-200">
                    1
                  </td>
                  <td
                    colSpan={4}
                    className="py-1 px-1.5 text-center border-r border-emerald-200"
                  >
                    TOTAL
                  </td>
                  <td
                    colSpan={6}
                    className="py-1 px-1.5 text-left text-[10px] text-emerald-900 border-r border-emerald-200 truncate"
                  >
                    조회건수: {rows.length}건 / 품목:{" "}
                    {totalSummary?.distinctItems ?? 0}종 / 워크센터:{" "}
                    {totalSummary?.distinctWorkCenters ?? 0}곳 / 투입인원:{" "}
                    {totalSummary?.sumWorkerQty ?? 0}명
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.sumOrderQty ?? 0).toLocaleString()}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.sumOkQty ?? 0).toLocaleString()}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.sumWorkHour ?? 0).toFixed(1)}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.sumProcHour ?? 0).toFixed(1)}
                  </td>
                  <td className="py-1 px-1 text-right border-r border-emerald-200">
                    {(totalSummary?.avgShiftOperRate ?? 0).toFixed(1)}%
                  </td>
                  <td className="py-1 px-1 text-center">
                    합격 {totalSummary?.qcPassCount ?? 0}
                  </td>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={18}
                      className="py-12 text-center text-slate-400"
                    >
                      {isPending
                        ? "ERP 생산 가동율 데이터를 조회 중입니다..."
                        : "조회된 생산 가동율 실적이 없습니다."}
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => {
                    const isSelected = selectedRowSeqs.has(r.workReportSeq);
                    const isActive =
                      activeRow?.workReportSeq === r.workReportSeq;
                    return (
                      <tr
                        key={r.workReportSeq}
                        onClick={() => setActiveRow(r)}
                        className={`cursor-pointer transition-colors ${
                          isActive
                            ? "bg-indigo-50/90"
                            : isSelected
                              ? "bg-emerald-50/50"
                              : "hover:bg-slate-50"
                        }`}
                      >
                        <td
                          className="py-1 px-1 text-center border-r border-slate-100"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleOneRow(r.workReportSeq)}
                          />
                        </td>
                        <td className="py-1 px-0.5 text-center text-slate-500 border-r border-slate-100">
                          {r.idxNo + 1}
                        </td>
                        <td className="py-1 px-1 text-center text-slate-700 truncate border-r border-slate-100">
                          {r.factUnitName}
                        </td>
                        <td className="py-1 px-1 font-mono text-slate-800 truncate border-r border-slate-100">
                          {r.workOrderNo}
                        </td>
                        <td className="py-1 px-1 text-center text-slate-700 border-r border-slate-100">
                          {r.workDate}
                        </td>
                        <td className="py-1 px-1 text-center text-slate-700 truncate border-r border-slate-100">
                          {r.deptName}
                        </td>
                        <td
                          className="py-1 px-1.5 font-semibold text-slate-900 truncate border-r border-slate-100"
                          title={r.goodItemName}
                        >
                          {r.goodItemName}
                        </td>
                        <td
                          className="py-1 px-1 font-mono text-indigo-700 truncate border-r border-slate-100"
                          title={r.goodItemNo}
                        >
                          {r.goodItemNo}
                        </td>
                        <td
                          className="py-1 px-1 text-slate-600 truncate border-r border-slate-100"
                          title={r.goodItemSpec}
                        >
                          {r.goodItemSpec}
                        </td>
                        <td className="py-1 px-1 font-mono text-slate-700 truncate border-r border-slate-100">
                          {r.realLotNo}
                        </td>
                        <td
                          className="py-1 px-1 text-slate-700 truncate border-r border-slate-100"
                          title={r.workCenterName}
                        >
                          {r.workCenterName}
                        </td>
                        <td className="py-1 px-0.5 text-center text-slate-700 border-r border-slate-100">
                          {r.procName}
                        </td>
                        <td className="py-1 px-1 text-right text-slate-600 border-r border-slate-100">
                          {r.orderQty.toLocaleString()}
                        </td>
                        <td className="py-1 px-1 text-right font-bold text-indigo-700 border-r border-slate-100">
                          {r.okQty.toLocaleString()}
                        </td>
                        <td className="py-1 px-1 text-right font-bold text-emerald-700 bg-emerald-50/30 border-r border-slate-100">
                          {r.workHour.toFixed(1)}
                        </td>
                        <td className="py-1 px-1 text-right font-semibold text-teal-700 bg-teal-50/30 border-r border-slate-100">
                          {r.procHour.toFixed(1)}
                        </td>
                        <td className="py-1 px-1 text-right font-bold border-r border-slate-100">
                          <span
                            className={
                              r.shiftOperRate >= 80
                                ? "text-emerald-700"
                                : r.shiftOperRate >= 50
                                  ? "text-amber-700"
                                  : "text-slate-600"
                            }
                          >
                            {r.shiftOperRate.toFixed(0)}%
                          </span>
                        </td>
                        <td className="py-1 px-1 text-center">
                          <span
                            className={`px-1 py-0.2 rounded font-semibold text-[10px] ${
                              r.testStatusName === "합격"
                                ? "bg-emerald-100 text-emerald-800"
                                : r.testStatusName === "시험의뢰"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {r.testStatusName}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* 5. Compact 1-Line Bottom Inspector Bar */}
        {activeRow && (
          <div className="bg-slate-900 text-slate-100 px-3 py-1.5 shrink-0 flex items-center justify-between gap-2 text-[11px] border-t border-slate-800">
            <div className="flex items-center gap-2 min-w-0 truncate">
              <span className="px-1.5 py-0.5 rounded bg-indigo-500/30 text-indigo-200 font-mono text-[10px]">
                #{activeRow.workReportSeq} / {activeRow.workOrderNo}
              </span>
              <span className="font-bold text-white truncate">
                {activeRow.goodItemName} ({activeRow.goodItemNo})
              </span>
              <span className="text-slate-400 truncate">
                [{activeRow.goodItemSpec}]
              </span>
              <span className="text-amber-300 font-mono">
                Lot: {activeRow.realLotNo}
              </span>
              <span className="text-slate-400">|</span>
              <span className="text-sky-300 truncate">
                WC: {activeRow.workCenterName} ({activeRow.procName} / 작업자:{" "}
                {activeRow.empName || "-"})
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0 font-mono text-[10px]">
              <span>
                양품:{" "}
                <strong className="text-white">
                  {activeRow.okQty.toLocaleString()} {activeRow.prodUnitName}
                </strong>
              </span>
              <span>
                작업시간:{" "}
                <strong className="text-emerald-300">
                  {activeRow.workHour.toFixed(2)}H
                </strong>{" "}
                / 공수:{" "}
                <strong className="text-teal-300">
                  {activeRow.procHour.toFixed(2)}MH
                </strong>{" "}
                ({activeRow.workerQty}명)
              </span>
              <span>
                단위당공수:{" "}
                <strong className="text-amber-300">
                  {activeRow.procHourPerUnit.toFixed(4)}MH/EA
                </strong>
              </span>
              <span>
                QC:{" "}
                <strong className="text-indigo-300">
                  {activeRow.testStatusName} ({activeRow.qcNo || activeRow.testReqNo || "-"})
                </strong>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
