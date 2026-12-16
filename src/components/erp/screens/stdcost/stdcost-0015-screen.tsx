"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  CheckSquare,
  Download,
  Factory,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  Square,
} from "lucide-react";
import {
  getStdCost0015Data,
  syncErpProcCostToStdCost,
  type ErpProdProcCostRow,
  type StdCost0015PageData,
} from "@/app/actions/stdcost/stdcost-0015";

function fmtYmInput(ym: string): string {
  const c = (ym || "").replace(/[^0-9]/g, "");
  if (c.length === 6) return `${c.slice(0, 4)}-${c.slice(4, 6)}`;
  return "2026-09";
}

function toYmParam(val: string): string {
  return (val || "").replace(/[^0-9]/g, "").slice(0, 6);
}

function fmtQty(n: number | null | undefined, digits = 3): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "0.000";
  return Number(n).toLocaleString("ko-KR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtAmt(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "0";
  return Math.round(Number(n)).toLocaleString("ko-KR");
}

function fmtUnitCost(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "0.00";
  return Number(n).toLocaleString("ko-KR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

type GridViewMode = "INTEGRATED" | "QTY_DETAIL" | "COST_DETAIL" | "PROC_SUMMARY";

export function Stdcost0015Screen() {
  const [data, setData] = useState<StdCost0015PageData | null>(null);
  const [hasQueried, setHasQueried] = useState(false);
  const [isPending, startTransition] = useTransition();

  // 조회조건 상태 (ERP 제품별공정별제조원가조회 화면 동일 구성)
  const [versionCode, setVersionCode] = useState("2026-H1-STD");
  const [costUnit, setCostUnit] = useState("ALL");
  const [costYMFr, setCostYMFr] = useState("2026-09");
  const [costYMTo, setCostYMTo] = useState("2026-09");
  const [assetSeq, setAssetSeq] = useState("ALL");
  const [procSeq, setProcSeq] = useState("ALL");
  const [itemName, setItemName] = useState("");
  const [itemNo, setItemNo] = useState("");
  const [assyItemName, setAssyItemName] = useState("");
  const [assyItemNo, setAssyItemNo] = useState("");
  const [procName, setProcName] = useState("");
  const [classKeyword, setClassKeyword] = useState("");

  // 화면 보기 모드 & 선택 행 상태
  const [viewMode, setViewMode] = useState<GridViewMode>("INTEGRATED");
  const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(new Set());
  const [actionMessage, setActionMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // 초기 진입 시 메타(버전/년월/공정 목록) 및 기본 조회(2026-09) 자동 실행
  useEffect(() => {
    startTransition(async () => {
      const res = await getStdCost0015Data({
        versionCode: "2026-H1-STD",
        costYMFr: "202609",
        costYMTo: "202609",
      });
      setData(res);
      setVersionCode(res.selectedVersionCode);
      if (res.latestCostYM) {
        const formatted = fmtYmInput(res.latestCostYM);
        setCostYMFr(formatted);
        setCostYMTo(formatted);
      }
      setHasQueried(true);
      if (res.rows.length > 0) {
        setSelectedRowKey(res.rows[0].rowKey);
      }
    });
  }, []);

  const handleSearch = (overrideVersion?: string) => {
    setActionMessage(null);
    const targetVer = overrideVersion ?? versionCode;
    startTransition(async () => {
      const res = await getStdCost0015Data({
        versionCode: targetVer,
        costYMFr: toYmParam(costYMFr),
        costYMTo: toYmParam(costYMTo),
        costUnit,
        assetSeq,
        procSeq,
        itemNo,
        itemName,
        assyItemNo,
        assyItemName,
        procName,
        classKeyword,
      });
      setData(res);
      setHasQueried(true);
      setCheckedKeys(new Set());
      if (res.rows.length > 0) {
        setSelectedRowKey(res.rows[0].rowKey);
      } else {
        setSelectedRowKey(null);
      }
    });
  };

  const rows = useMemo(() => data?.rows ?? [], [data]);
  const procSummaries = useMemo(() => data?.procSummaries ?? [], [data]);

  const selectedRow: ErpProdProcCostRow | null = useMemo(() => {
    if (!rows.length) return null;
    if (!selectedRowKey) return rows[0];
    return rows.find((r) => r.rowKey === selectedRowKey) ?? rows[0];
  }, [rows, selectedRowKey]);

  const toggleAllChecks = () => {
    if (checkedKeys.size === rows.length && rows.length > 0) {
      setCheckedKeys(new Set());
    } else {
      setCheckedKeys(new Set(rows.map((r) => r.rowKey)));
    }
  };

  const toggleOneCheck = (rowKey: string) => {
    const next = new Set(checkedKeys);
    if (next.has(rowKey)) next.delete(rowKey);
    else next.add(rowKey);
    setCheckedKeys(next);
  };

  const handleSyncToStdCost = () => {
    if (!data) return;
    const targets =
      checkedKeys.size > 0
        ? rows.filter((r) => checkedKeys.has(r.rowKey))
        : selectedRow
          ? [selectedRow]
          : [];

    if (!targets.length) {
      setActionMessage({
        ok: false,
        text: "표준원가에 반영할 제품·공정 행을 체크하거나 선택해 주세요.",
      });
      return;
    }

    startTransition(async () => {
      const res = await syncErpProcCostToStdCost({
        versionCode,
        costYMFr: toYmParam(costYMFr),
        costYMTo: toYmParam(costYMTo),
        items: targets.map((t) => ({
          itemNo: t.itemNo,
          itemName: t.itemName,
          spec: t.spec,
          assetName: t.assetName,
          procName: t.procName,
          inQty: t.inQty,
          prodAmtUnit: t.prodAmtUnit,
          unitMatCost: t.unitMatCost,
          unitLaborCost: t.unitLaborCost,
          unitExpCost: t.unitExpCost,
        })),
      });
      setActionMessage({ ok: res.ok, text: res.message });
      if (res.ok) {
        const refreshed = await getStdCost0015Data({
          versionCode,
          costYMFr: toYmParam(costYMFr),
          costYMTo: toYmParam(costYMTo),
          costUnit,
          assetSeq,
          procSeq,
          itemNo,
          itemName,
          assyItemNo,
          assyItemName,
          procName,
          classKeyword,
        });
        setData(refreshed);
      }
    });
  };

  const handleExportCsv = () => {
    if (!rows.length) return;
    const headers = [
      "제품명",
      "제품번호",
      "규격",
      "공정명",
      "공정품명",
      "공정품번호",
      "전월재공수량",
      "생산수량",
      "입고수량",
      "출고수량",
      "입고수량+출고수량",
      "재공조정수량",
      "기말재공수량",
      "전월재공금액",
      "당월투입금액",
      "당월투입재료비",
      "당월투입노무비",
      "당월투입경비",
      "당월반제품투입비",
      "전공정투입금액",
      "당월제품제조원가",
      "제품재료비",
      "제품노무비",
      "제품경비",
      "단위당제조원가",
      "기말재공금액",
      "표준원가단가",
      "단가차이",
      "최초입력시간",
      "최초 입력자",
      "최종수정시간",
      "최종수정자",
    ];
    const csvLines = [
      headers.join(","),
      ...rows.map((r) =>
        [
          `"${(r.itemName || "").replace(/"/g, '""')}"`,
          `"${r.itemNo}"`,
          `"${(r.spec || "").replace(/"/g, '""')}"`,
          `"${r.procName}"`,
          `"${(r.assyItemName || "").replace(/"/g, '""')}"`,
          `"${r.assyItemNo}"`,
          r.preQty,
          r.prodQty,
          r.inQty,
          r.outQty,
          r.sumOutQty,
          r.updateQty,
          r.procQty,
          Math.round(r.preCost),
          Math.round(r.totalAmt),
          Math.round(r.inputMat),
          Math.round(r.inputLabor),
          Math.round(r.inputExp),
          Math.round(r.subFGoodCost),
          Math.round(r.inPutProcAmt),
          Math.round(r.prodAmt),
          Math.round(r.prodMat),
          Math.round(r.prodLabor),
          Math.round(r.prodExp),
          r.prodAmtUnit.toFixed(2),
          Math.round(r.procAmt),
          r.stdTotalUnitCost !== null ? r.stdTotalUnitCost.toFixed(2) : "",
          r.unitCostDiff !== null ? r.unitCostDiff.toFixed(2) : "",
          "",
          "",
          "",
          "",
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + csvLines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ERP_제품별공정별제조원가_${toYmParam(costYMFr)}_${toYmParam(costYMTo)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totals = data?.totals;

  return (
    <div className="w-full max-w-none h-full flex flex-col overflow-hidden p-2 gap-1.5 text-[11px] bg-slate-50">
      {/* 1. 상단 타이틀 + 인라인 KPI 요약 + 표준원가 연동 바 */}
      <div className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 shadow-2xs shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
            <Factory className="size-4" />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[10px] font-bold">
              STDCOST_0015
            </span>
            <h1 className="text-sm font-extrabold text-slate-900">
              ERP 실제원가(제품별 공정별) 조회
            </h1>
            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px]">
              EXEC _SESMCProdFGoodCostForProcMngQuery (ServiceSeq: 3135 / PgmSeq: 5896)
            </span>
          </div>
        </div>

        {/* 인라인 KPI 배지 */}
        {totals && hasQueried && (
          <div className="hidden 2xl:flex items-center gap-1.5 text-[10px]">
            <div className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200">
              <span className="text-slate-500">조회건수:</span>{" "}
              <span className="font-mono font-bold text-slate-900">
                {totals.rowCount.toLocaleString()}건
              </span>{" "}
              <span className="text-slate-400">
                ({totals.uniqueItemCount}품목 / {totals.uniqueProcCount}공정)
              </span>
            </div>
            <div className="px-2 py-0.5 rounded bg-emerald-50/70 border border-emerald-200">
              <span className="text-emerald-700">생산/입출고수량:</span>{" "}
              <span className="font-mono font-bold text-emerald-900">
                {fmtQty(totals.sumProdQty, 0)} / {fmtQty(totals.sumSumOutQty, 0)}
              </span>
            </div>
            <div className="px-2 py-0.5 rounded bg-blue-50/70 border border-blue-200">
              <span className="text-blue-700">당월투입금액:</span>{" "}
              <span className="font-mono font-bold text-blue-900">
                ₩{fmtAmt(totals.sumTotalAmt)}
              </span>
            </div>
            <div className="px-2 py-0.5 rounded bg-orange-50/80 border border-orange-200">
              <span className="text-orange-800">당월제품제조원가:</span>{" "}
              <span className="font-mono font-extrabold text-orange-950">
                ₩{fmtAmt(totals.sumProdAmt)}
              </span>
            </div>
          </div>
        )}

        {/* 표준원가 버전 연동 & CSV 버튼 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded px-2 py-0.5">
            <span className="text-[10px] font-bold text-slate-600">연동 표준원가 버전:</span>
            <select
              value={versionCode}
              onChange={(e) => {
                setVersionCode(e.target.value);
                handleSearch(e.target.value);
              }}
              className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-900 focus:outline-hidden focus:border-indigo-500"
            >
              {(data?.versions ?? []).map((v) => (
                <option key={v.versionCode} value={v.versionCode}>
                  {v.versionCode} ({v.versionName}) [{v.status}]
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleSyncToStdCost}
            disabled={isPending || !rows.length}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-2xs disabled:opacity-40 cursor-pointer transition-colors"
            title="체크된 행(또는 현재 선택 행)의 제품별·공정별 실제 제조단가를 표준원가 마스터에 반영하고 다단계 롤업을 실행합니다."
          >
            <Sparkles className="size-3" />
            선택 공정원가({checkedKeys.size > 0 ? `${checkedKeys.size}건` : "현재행"}) ➔ 표준원가 반영 & 롤업
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!rows.length}
            className="inline-flex items-center gap-1 h-7 px-2 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer"
          >
            <Download className="size-3" />
            CSV 다운로드
          </button>
        </div>
      </div>

      {/* 알림 메시지 */}
      {actionMessage && (
        <div
          className={`px-3 py-1 rounded border text-[11px] font-semibold shrink-0 flex items-center justify-between ${
            actionMessage.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{actionMessage.text}</span>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-[10px] underline ml-4 cursor-pointer"
          >
            닫기
          </button>
        </div>
      )}

      {/* 2. 조회조건 바 (ERP 제품별공정별제조원가조회 화면 동일 조건 + 화면 뷰모드 전환) */}
      <div className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 shadow-2xs shrink-0 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* 회계단위 */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-slate-600">회계단위</span>
              <select
                value={costUnit}
                onChange={(e) => setCostUnit(e.target.value)}
                className="h-6 rounded border border-slate-300 bg-white px-1.5 text-[11px] font-semibold text-slate-800"
              >
                <option value="ALL">전체</option>
                <option value="1">덕산약품공업</option>
              </select>
            </div>

            {/* 조회기간 (CostYMFr ~ CostYMTo) */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-rose-600">조회기간</span>
              <input
                type="month"
                value={costYMFr}
                onChange={(e) => setCostYMFr(e.target.value)}
                className="h-6 rounded border border-amber-300 bg-amber-50/40 px-1.5 font-mono text-[11px] font-bold text-slate-900"
              />
              <span className="text-slate-400">~</span>
              <input
                type="month"
                value={costYMTo}
                onChange={(e) => setCostYMTo(e.target.value)}
                className="h-6 rounded border border-amber-300 bg-amber-50/40 px-1.5 font-mono text-[11px] font-bold text-slate-900"
              />
            </div>

            {/* 재고자산구분 */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-slate-600">재고자산구분</span>
              <select
                value={assetSeq}
                onChange={(e) => setAssetSeq(e.target.value)}
                className="h-6 rounded border border-slate-300 bg-white px-1.5 text-[11px] font-semibold text-slate-800"
              >
                <option value="ALL">전체</option>
                {(data?.assetOptions ?? []).map((a) => (
                  <option key={a.assetSeq} value={String(a.assetSeq)}>
                    {a.assetName}
                  </option>
                ))}
              </select>
            </div>

            {/* 공정선택 */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-slate-600">공정선택</span>
              <select
                value={procSeq}
                onChange={(e) => setProcSeq(e.target.value)}
                className="h-6 rounded border border-slate-300 bg-white px-1.5 text-[11px] font-semibold text-slate-800"
              >
                <option value="ALL">전체 공정</option>
                {(data?.procOptions ?? []).map((p) => (
                  <option key={p.procSeq} value={String(p.procSeq)}>
                    {p.procName} ({p.procSeq})
                  </option>
                ))}
              </select>
            </div>

            {/* 제품명 / 제품번호 */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-slate-600">제품명</span>
              <input
                type="text"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                placeholder="예: Boric acid"
                className="w-28 h-6 rounded border border-slate-300 bg-sky-50/30 px-1.5 text-[11px]"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-slate-600">제품번호</span>
              <input
                type="text"
                value={itemNo}
                onChange={(e) => setItemNo(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                placeholder="예: 1003"
                className="w-20 h-6 rounded border border-slate-300 bg-white px-1.5 font-mono text-[11px]"
              />
            </div>

            {/* 공정품명 / 공정품번호 / 공정명 */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-slate-600">공정품명</span>
              <input
                type="text"
                value={assyItemName}
                onChange={(e) => setAssyItemName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                placeholder="공정품명..."
                className="w-24 h-6 rounded border border-slate-300 bg-sky-50/30 px-1.5 text-[11px]"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-slate-600">공정품번</span>
              <input
                type="text"
                value={assyItemNo}
                onChange={(e) => setAssyItemNo(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                placeholder="예: 1003"
                className="w-16 h-6 rounded border border-slate-300 bg-white px-1.5 font-mono text-[11px]"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-slate-600">품목소분류</span>
              <input
                type="text"
                value={classKeyword}
                onChange={(e) => setClassKeyword(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                placeholder="시약 / 고순도"
                className="w-20 h-6 rounded border border-slate-300 bg-white px-1.5 text-[11px]"
              />
            </div>
          </div>

          {/* 우측: 화면 보기 모드 탭 & 조회 버튼 */}
          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded border border-slate-200 bg-slate-100 p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setViewMode("INTEGRATED")}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                  viewMode === "INTEGRATED"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                수량+원가 통합 ({rows.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode("QTY_DETAIL")}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                  viewMode === "QTY_DETAIL"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                수량 수불 상세
              </button>
              <button
                type="button"
                onClick={() => setViewMode("COST_DETAIL")}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                  viewMode === "COST_DETAIL"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                원가요소 상세(재·노·경)
              </button>
              <button
                type="button"
                onClick={() => setViewMode("PROC_SUMMARY")}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                  viewMode === "PROC_SUMMARY"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                공정별 집계 ({procSummaries.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleSearch()}
              disabled={isPending}
              className="inline-flex items-center gap-1 h-6 px-3 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-2xs cursor-pointer disabled:opacity-50"
            >
              {isPending ? (
                <RefreshCw className="size-3 animate-spin" />
              ) : (
                <Search className="size-3" />
              )}
              조회
            </button>
          </div>
        </div>
      </div>

      {/* 3. 메인 데이터 그리드 (w-full table-fixed, 수평 스크롤 0%) */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* 모드 1: 수량+원가 통합 (한 화면에 수량 수불 + 당월투입/제품제조원가 + 표준원가 비교 표시) */}
        {viewMode === "INTEGRATED" && (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="sticky top-0 z-20 bg-slate-100 border-b border-slate-300 text-slate-700 font-bold text-[10px]">
                <tr>
                  <th className="py-1.5 px-1 text-center border-r border-slate-200 w-[2.5%]">
                    <button
                      type="button"
                      onClick={toggleAllChecks}
                      className="inline-flex items-center justify-center cursor-pointer"
                    >
                      {checkedKeys.size === rows.length && rows.length > 0 ? (
                        <CheckSquare className="size-3.5 text-indigo-600" />
                      ) : (
                        <Square className="size-3.5 text-slate-400" />
                      )}
                    </button>
                  </th>
                  <th className="py-1.5 px-1 text-center border-r border-slate-200 w-[3%]">No</th>
                  <th className="py-1.5 px-1.5 border-r border-slate-200 w-[12%]">제품명 / 규격</th>
                  <th className="py-1.5 px-1 border-r border-slate-200 w-[5%]">제품번호</th>
                  <th className="py-1.5 px-1 text-center border-r border-slate-200 bg-sky-50/70 text-sky-900 w-[4.5%]">
                    공정명
                  </th>
                  <th className="py-1.5 px-1.5 border-r border-slate-200 w-[10%]">
                    공정품명 / 품번
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[5.5%]">
                    전월재공량
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[5.5%]">
                    생산수량
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[5.5%]">
                    입고+출고량
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[5%]">
                    기말재공량
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[6.5%]">
                    당월투입금액
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[6%]">
                    투입재료비
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[6%]">
                    투입노무비
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[6%]">
                    투입경비
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 bg-orange-100/80 text-orange-950 w-[6.5%]">
                    당월제조원가
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 bg-amber-50/80 text-amber-950 w-[5.5%]">
                    단위당원가
                  </th>
                  <th className="py-1.5 px-1 text-right bg-indigo-50/70 text-indigo-900 w-[5%]">
                    표준단가
                  </th>
                </tr>
                {/* ERP 스타일 상단 TOTAL 요약 행 */}
                {totals && (
                  <tr className="bg-[#dcfce7] border-b border-emerald-300 text-emerald-950 font-mono font-bold text-[10px]">
                    <td className="py-1 px-1 text-center border-r border-emerald-200">-</td>
                    <td className="py-1 px-1 text-center border-r border-emerald-200">1</td>
                    <td
                      colSpan={4}
                      className="py-1 px-2 border-r border-emerald-200 font-sans font-extrabold text-emerald-900"
                    >
                      TOTAL (조회: {totals.rowCount.toLocaleString()}건 / 품목: {totals.uniqueItemCount}종 / 공정: {totals.uniqueProcCount}개)
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtQty(totals.sumPreQty, 1)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtQty(totals.sumProdQty, 1)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtQty(totals.sumSumOutQty, 1)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtQty(totals.sumProcQty, 1)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtAmt(totals.sumTotalAmt)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtAmt(totals.sumInputMat)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtAmt(totals.sumInputLabor)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtAmt(totals.sumInputExp)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200 bg-orange-200/70 text-orange-950 font-extrabold">
                      {fmtAmt(totals.sumProdAmt)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {totals.sumInQty > 0
                        ? fmtUnitCost(totals.sumProdAmt / totals.sumInQty, 1)
                        : "0.0"}
                    </td>
                    <td className="py-1 px-1 text-right font-sans text-[9px] text-indigo-800">
                      표준 {totals.registeredInStdCount}건
                    </td>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, i) => {
                  const isSelected = selectedRow?.rowKey === r.rowKey;
                  const isChecked = checkedKeys.has(r.rowKey);
                  return (
                    <tr
                      key={r.rowKey}
                      onClick={() => setSelectedRowKey(r.rowKey)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-indigo-50/80 hover:bg-indigo-100/70"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <td
                        className="py-1 px-1 text-center border-r border-slate-100"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleOneCheck(r.rowKey);
                        }}
                      >
                        {isChecked ? (
                          <CheckSquare className="size-3.5 text-indigo-600 mx-auto" />
                        ) : (
                          <Square className="size-3.5 text-slate-300 mx-auto" />
                        )}
                      </td>
                      <td className="py-1 px-1 text-center font-mono text-[10px] text-slate-400 border-r border-slate-100">
                        {i + 2}
                      </td>
                      <td
                        className="py-1 px-1.5 border-r border-slate-100 truncate"
                        title={`${r.itemName} (${r.spec})`}
                      >
                        <div className="font-bold text-slate-900 truncate">{r.itemName}</div>
                        <div className="text-[9px] text-slate-500 truncate">{r.spec || "-"}</div>
                      </td>
                      <td
                        className="py-1 px-1 font-mono font-bold text-slate-800 border-r border-slate-100 truncate"
                        title={r.itemNo}
                      >
                        {r.itemNo}
                      </td>
                      <td className="py-1 px-1 text-center border-r border-slate-100 bg-sky-50/30">
                        <span
                          className={`px-1 py-0.5 rounded text-[9px] font-bold ${
                            r.procName.includes("외주")
                              ? "bg-amber-100 text-amber-800"
                              : r.procName.includes("합성") || r.procName.includes("증류")
                                ? "bg-purple-100 text-purple-800"
                                : "bg-sky-100 text-sky-800"
                          }`}
                        >
                          {r.procName}
                        </span>
                      </td>
                      <td
                        className="py-1 px-1.5 border-r border-slate-100 truncate"
                        title={`${r.assyItemName} (${r.assyItemNo})`}
                      >
                        <div className="text-slate-800 truncate">{r.assyItemName}</div>
                        <div className="font-mono text-[9px] text-slate-400 truncate">
                          {r.assyItemNo}
                        </div>
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-500 border-r border-slate-100">
                        {fmtQty(r.preQty, 1)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono font-semibold text-slate-800 border-r border-slate-100">
                        {fmtQty(r.prodQty, 1)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono font-bold text-emerald-700 border-r border-slate-100">
                        {fmtQty(r.sumOutQty, 1)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-500 border-r border-slate-100">
                        {fmtQty(r.procQty, 1)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono font-semibold text-slate-800 border-r border-slate-100">
                        {fmtAmt(r.totalAmt)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-700 border-r border-slate-100">
                        {fmtAmt(r.inputMat)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-700 border-r border-slate-100">
                        {fmtAmt(r.inputLabor)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-700 border-r border-slate-100">
                        {fmtAmt(r.inputExp)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono font-extrabold bg-orange-100/50 text-orange-950 border-r border-slate-100">
                        {fmtAmt(r.prodAmt)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono font-bold bg-amber-50/40 text-amber-950 border-r border-slate-100">
                        {fmtUnitCost(r.prodAmtUnit, 1)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono bg-indigo-50/20">
                        {r.stdTotalUnitCost !== null ? (
                          <div title={`차이: ${r.unitCostDiff ? fmtAmt(r.unitCostDiff) : 0}`}>
                            <div className="font-bold text-indigo-700">
                              {fmtAmt(r.stdTotalUnitCost)}
                            </div>
                            {r.diffRatePct !== null && (
                              <div
                                className={`text-[9px] font-semibold ${
                                  r.diffRatePct > 0 ? "text-rose-600" : "text-emerald-600"
                                }`}
                              >
                                {r.diffRatePct > 0 ? "+" : ""}
                                {r.diffRatePct.toFixed(1)}%
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* 모드 2: 수량 수불 상세 (ERP 제품별공정별제조원가조회 스크린샷 좌측 컬럼 100% 일치) */}
        {viewMode === "QTY_DETAIL" && (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="sticky top-0 z-20 bg-slate-100 border-b border-slate-300 text-slate-700 font-bold text-[10px]">
                <tr>
                  <th className="py-1.5 px-1 text-center border-r border-slate-200 w-[3%]">No</th>
                  <th className="py-1.5 px-2 border-r border-slate-200 w-[13%]">제품명</th>
                  <th className="py-1.5 px-1.5 border-r border-slate-200 w-[6%]">제품번호</th>
                  <th className="py-1.5 px-2 border-r border-slate-200 w-[11%]">규격</th>
                  <th className="py-1.5 px-1.5 text-center border-r border-slate-200 bg-sky-50/70 text-sky-900 w-[5%]">
                    공정명
                  </th>
                  <th className="py-1.5 px-2 border-r border-slate-200 w-[12%]">공정품명</th>
                  <th className="py-1.5 px-1.5 border-r border-slate-200 w-[6%]">공정품번호</th>
                  <th className="py-1.5 px-1.5 text-right border-r border-slate-200 w-[6.5%]">
                    전월재공수량
                  </th>
                  <th className="py-1.5 px-1.5 text-right border-r border-slate-200 w-[6.5%]">
                    생산수량
                  </th>
                  <th className="py-1.5 px-1.5 text-right border-r border-slate-200 w-[6.5%]">
                    입고수량
                  </th>
                  <th className="py-1.5 px-1.5 text-right border-r border-slate-200 w-[5.5%]">
                    출고수량
                  </th>
                  <th className="py-1.5 px-1.5 text-right border-r border-slate-200 bg-emerald-50/60 text-emerald-900 w-[7%]">
                    입고수량+출고수량
                  </th>
                  <th className="py-1.5 px-1.5 text-right border-r border-slate-200 w-[5.5%]">
                    재공조정수량
                  </th>
                  <th className="py-1.5 px-1.5 text-right bg-orange-100/70 text-orange-950 w-[6%]">
                    기말재공수량
                  </th>
                </tr>
                {totals && (
                  <tr className="bg-[#dcfce7] border-b border-emerald-300 text-emerald-950 font-mono font-bold text-[10px]">
                    <td className="py-1 px-1 text-center border-r border-emerald-200">1</td>
                    <td
                      colSpan={6}
                      className="py-1 px-2 border-r border-emerald-200 font-sans font-extrabold text-emerald-900"
                    >
                      TOTAL
                    </td>
                    <td className="py-1 px-1.5 text-right border-r border-emerald-200">
                      {fmtQty(totals.sumPreQty, 3)}
                    </td>
                    <td className="py-1 px-1.5 text-right border-r border-emerald-200">
                      {fmtQty(totals.sumProdQty, 3)}
                    </td>
                    <td className="py-1 px-1.5 text-right border-r border-emerald-200">
                      {fmtQty(totals.sumInQty, 3)}
                    </td>
                    <td className="py-1 px-1.5 text-right border-r border-emerald-200">
                      {fmtQty(totals.sumOutQty, 3)}
                    </td>
                    <td className="py-1 px-1.5 text-right border-r border-emerald-200 font-extrabold">
                      {fmtQty(totals.sumSumOutQty, 3)}
                    </td>
                    <td className="py-1 px-1.5 text-right border-r border-emerald-200">
                      {fmtQty(totals.sumUpdateQty, 3)}
                    </td>
                    <td className="py-1 px-1.5 text-right">
                      {fmtQty(totals.sumProcQty, 3)}
                    </td>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, i) => {
                  const isSelected = selectedRow?.rowKey === r.rowKey;
                  return (
                    <tr
                      key={r.rowKey}
                      onClick={() => setSelectedRowKey(r.rowKey)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-indigo-50/80 hover:bg-indigo-100/70"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="py-1 px-1 text-center font-mono text-[10px] text-slate-400 border-r border-slate-100">
                        {i + 2}
                      </td>
                      <td
                        className="py-1 px-2 font-semibold text-slate-900 border-r border-slate-100 truncate"
                        title={r.itemName}
                      >
                        {r.itemName}
                      </td>
                      <td className="py-1 px-1.5 font-mono font-bold text-slate-800 border-r border-slate-100 truncate">
                        {r.itemNo}
                      </td>
                      <td
                        className="py-1 px-2 text-slate-600 border-r border-slate-100 truncate"
                        title={r.spec}
                      >
                        {r.spec}
                      </td>
                      <td className="py-1 px-1.5 text-center font-semibold text-sky-900 bg-sky-50/30 border-r border-slate-100 truncate">
                        {r.procName}
                      </td>
                      <td
                        className="py-1 px-2 text-slate-800 border-r border-slate-100 truncate"
                        title={r.assyItemName}
                      >
                        {r.assyItemName}
                      </td>
                      <td className="py-1 px-1.5 font-mono text-slate-700 border-r border-slate-100 truncate">
                        {r.assyItemNo}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono text-slate-600 border-r border-slate-100">
                        {fmtQty(r.preQty, 3)}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono font-semibold text-slate-900 border-r border-slate-100">
                        {fmtQty(r.prodQty, 3)}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono font-semibold text-slate-900 border-r border-slate-100">
                        {fmtQty(r.inQty, 3)}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono text-slate-600 border-r border-slate-100">
                        {fmtQty(r.outQty, 3)}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono font-bold text-emerald-800 bg-emerald-50/20 border-r border-slate-100">
                        {fmtQty(r.sumOutQty, 3)}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono text-slate-600 border-r border-slate-100">
                        {fmtQty(r.updateQty, 3)}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono text-slate-700 bg-orange-50/30">
                        {fmtQty(r.procQty, 3)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* 모드 3: 원가요소별 상세 (전월재공 / 당월투입(재·노·경) / 반제품·전공정 / 당월제품제조원가(재·노·경) / 기말재공) */}
        {viewMode === "COST_DETAIL" && (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="sticky top-0 z-20 bg-slate-100 border-b border-slate-300 text-slate-700 font-bold text-[10px]">
                <tr>
                  <th className="py-1.5 px-1 text-center border-r border-slate-200 w-[3%]">No</th>
                  <th className="py-1.5 px-1.5 border-r border-slate-200 w-[13%]">
                    제품명 / 품번
                  </th>
                  <th className="py-1.5 px-1 text-center border-r border-slate-200 bg-sky-50/70 text-sky-900 w-[4.5%]">
                    공정명
                  </th>
                  <th className="py-1.5 px-1.5 border-r border-slate-200 w-[10%]">
                    공정품명 / 품번
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[5.5%]">
                    입고수량
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[6%]">
                    전월재공금액
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 bg-blue-50/60 text-blue-950 w-[6.5%]">
                    당월투입합계
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[6%]">
                    투입재료비
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[6%]">
                    투입노무비
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[6%]">
                    투입경비
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[6%]">
                    반제품·전공정
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 bg-orange-100/80 text-orange-950 w-[7%]">
                    당월제품제조원가
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[6%]">
                    제품재료비
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 w-[6%]">
                    제품가공비(노+경)
                  </th>
                  <th className="py-1.5 px-1 text-right border-r border-slate-200 bg-amber-50/80 text-amber-950 w-[5.5%]">
                    단위당원가
                  </th>
                  <th className="py-1.5 px-1 text-right w-[5%]">기말재공액</th>
                </tr>
                {totals && (
                  <tr className="bg-[#dcfce7] border-b border-emerald-300 text-emerald-950 font-mono font-bold text-[10px]">
                    <td className="py-1 px-1 text-center border-r border-emerald-200">1</td>
                    <td
                      colSpan={3}
                      className="py-1 px-2 border-r border-emerald-200 font-sans font-extrabold text-emerald-900"
                    >
                      TOTAL (원가요소 합계)
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtQty(totals.sumInQty, 1)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtAmt(totals.sumPreCost)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtAmt(totals.sumTotalAmt)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtAmt(totals.sumInputMat)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtAmt(totals.sumInputLabor)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtAmt(totals.sumInputExp)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtAmt(totals.sumSubFGoodCost + totals.sumInPutProcAmt)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200 bg-orange-200/70 text-orange-950 font-extrabold">
                      {fmtAmt(totals.sumProdAmt)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtAmt(totals.sumProdMat)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {fmtAmt(totals.sumProdLabor + totals.sumProdExp)}
                    </td>
                    <td className="py-1 px-1 text-right border-r border-emerald-200">
                      {totals.sumInQty > 0
                        ? fmtUnitCost(totals.sumProdAmt / totals.sumInQty, 1)
                        : "0.0"}
                    </td>
                    <td className="py-1 px-1 text-right">{fmtAmt(totals.sumProcAmt)}</td>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, i) => {
                  const isSelected = selectedRow?.rowKey === r.rowKey;
                  return (
                    <tr
                      key={r.rowKey}
                      onClick={() => setSelectedRowKey(r.rowKey)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-indigo-50/80 hover:bg-indigo-100/70"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="py-1 px-1 text-center font-mono text-[10px] text-slate-400 border-r border-slate-100">
                        {i + 2}
                      </td>
                      <td
                        className="py-1 px-1.5 border-r border-slate-100 truncate"
                        title={`${r.itemName} (${r.itemNo})`}
                      >
                        <div className="font-bold text-slate-900 truncate">{r.itemName}</div>
                        <div className="font-mono text-[9px] text-slate-500 truncate">
                          {r.itemNo} · {r.spec}
                        </div>
                      </td>
                      <td className="py-1 px-1 text-center font-semibold text-sky-900 bg-sky-50/30 border-r border-slate-100 truncate">
                        {r.procName}
                      </td>
                      <td
                        className="py-1 px-1.5 border-r border-slate-100 truncate"
                        title={`${r.assyItemName} (${r.assyItemNo})`}
                      >
                        <div className="text-slate-800 truncate">{r.assyItemName}</div>
                        <div className="font-mono text-[9px] text-slate-400 truncate">
                          {r.assyItemNo}
                        </div>
                      </td>
                      <td className="py-1 px-1 text-right font-mono font-semibold text-slate-800 border-r border-slate-100">
                        {fmtQty(r.inQty, 1)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-500 border-r border-slate-100">
                        {fmtAmt(r.preCost)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono font-bold text-blue-900 bg-blue-50/20 border-r border-slate-100">
                        {fmtAmt(r.totalAmt)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-700 border-r border-slate-100">
                        {fmtAmt(r.inputMat)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-700 border-r border-slate-100">
                        {fmtAmt(r.inputLabor)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-700 border-r border-slate-100">
                        {fmtAmt(r.inputExp)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-600 border-r border-slate-100">
                        {fmtAmt(r.subFGoodCost + r.inPutProcAmt)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono font-extrabold bg-orange-100/50 text-orange-950 border-r border-slate-100">
                        {fmtAmt(r.prodAmt)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-emerald-800 border-r border-slate-100">
                        {fmtAmt(r.prodMat)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-indigo-800 border-r border-slate-100">
                        {fmtAmt(r.prodLabor + r.prodExp)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono font-bold bg-amber-50/40 text-amber-950 border-r border-slate-100">
                        {fmtUnitCost(r.prodAmtUnit, 1)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono text-slate-500">
                        {fmtAmt(r.procAmt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* 모드 4: 공정별 원가 집계 (Process Summary) */}
        {viewMode === "PROC_SUMMARY" && (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="sticky top-0 z-20 bg-slate-100 border-b border-slate-300 text-slate-700 font-bold text-[10px]">
                <tr>
                  <th className="py-1.5 px-2 text-center border-r border-slate-200 w-[4%]">No</th>
                  <th className="py-1.5 px-2 border-r border-slate-200 w-[10%]">
                    공정명 (코드)
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-slate-200 w-[6%]">
                    품목 / 건수
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-slate-200 w-[7%]">
                    생산수량 합계
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-slate-200 w-[7%]">
                    입고수량 합계
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-slate-200 w-[8%]">
                    전월재공금액
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-slate-200 bg-blue-50/60 text-blue-950 w-[8%]">
                    당월투입금액
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-slate-200 w-[8%]">
                    투입 재료비
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-slate-200 w-[8%]">
                    투입 노무비
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-slate-200 w-[8%]">
                    투입 경비
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-slate-200 bg-orange-100/80 text-orange-950 w-[9%]">
                    당월제품제조원가
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-slate-200 w-[8%]">
                    단위당 평균가공비
                  </th>
                  <th className="py-1.5 px-2 text-center w-[9%]">
                    원가구성비 (재/노/경)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {procSummaries.map((p, idx) => (
                  <tr
                    key={p.procSeq}
                    onClick={() => {
                      setProcSeq(String(p.procSeq));
                      setViewMode("INTEGRATED");
                      handleSearch();
                    }}
                    className="hover:bg-indigo-50/50 cursor-pointer transition-colors"
                    title="클릭하면 해당 공정 상세 내역으로 필터링합니다"
                  >
                    <td className="py-2 px-2 text-center font-mono text-slate-400 border-r border-slate-100">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-2 font-bold text-slate-900 border-r border-slate-100">
                      <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] mr-1">
                        {p.procName}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        (#{p.procSeq})
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right font-mono border-r border-slate-100">
                      <span className="font-bold text-slate-900">{p.itemCount}종</span>{" "}
                      <span className="text-[10px] text-slate-400">({p.rowCount}건)</span>
                    </td>
                    <td className="py-2 px-2 text-right font-mono font-semibold text-slate-800 border-r border-slate-100">
                      {fmtQty(p.sumProdQty, 1)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono font-semibold text-emerald-700 border-r border-slate-100">
                      {fmtQty(p.sumInQty, 1)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-slate-600 border-r border-slate-100">
                      ₩{fmtAmt(p.sumPreCost)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono font-bold text-blue-900 bg-blue-50/20 border-r border-slate-100">
                      ₩{fmtAmt(p.sumTotalAmt)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-slate-700 border-r border-slate-100">
                      ₩{fmtAmt(p.sumInputMat)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-slate-700 border-r border-slate-100">
                      ₩{fmtAmt(p.sumInputLabor)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-slate-700 border-r border-slate-100">
                      ₩{fmtAmt(p.sumInputExp)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono font-extrabold bg-orange-100/50 text-orange-950 border-r border-slate-100">
                      ₩{fmtAmt(p.sumProdAmt)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono font-bold text-indigo-700 border-r border-slate-100">
                      ₩{fmtUnitCost(p.avgUnitConversionCost, 1)}
                    </td>
                    <td className="py-2 px-2 text-center font-mono text-[10px]">
                      <span className="text-emerald-700 font-bold">
                        {p.matSharePct.toFixed(0)}%
                      </span>
                      {" / "}
                      <span className="text-blue-700 font-bold">
                        {p.laborSharePct.toFixed(0)}%
                      </span>
                      {" / "}
                      <span className="text-amber-700 font-bold">
                        {p.expSharePct.toFixed(0)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 4. 하단 선택 행 상세 원가 수불 인스펙터 바 (한 화면 내 컴팩트 1줄 요약) */}
        {selectedRow && (
          <div className="border-t border-slate-200 bg-slate-900 text-white px-3 py-1.5 shrink-0 flex flex-wrap items-center justify-between gap-2 text-[10px]">
            <div className="flex items-center gap-2 min-w-0">
              <Layers className="size-3.5 text-emerald-400 shrink-0" />
              <span className="px-1.5 py-0.5 rounded bg-indigo-500/30 border border-indigo-400/40 font-mono font-bold text-indigo-200">
                {selectedRow.procName}
              </span>
              <span className="font-bold text-white truncate">
                {selectedRow.itemName} ({selectedRow.itemNo})
              </span>
              <span className="text-slate-400 truncate">{selectedRow.spec}</span>
              <span className="text-slate-400">
                | 공정품: <strong className="text-slate-200">{selectedRow.assyItemName} ({selectedRow.assyItemNo})</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 font-mono">
              <div>
                <span className="text-slate-400">전월재공:</span>{" "}
                <span className="text-slate-200">₩{fmtAmt(selectedRow.preCost)}</span>
              </div>
              <div>
                <span className="text-slate-400">당월투입(재/노/경):</span>{" "}
                <span className="text-emerald-300">₩{fmtAmt(selectedRow.inputMat)}</span>
                {" / "}
                <span className="text-sky-300">₩{fmtAmt(selectedRow.inputLabor)}</span>
                {" / "}
                <span className="text-amber-300">₩{fmtAmt(selectedRow.inputExp)}</span>
              </div>
              {(selectedRow.subFGoodCost > 0 || selectedRow.inPutProcAmt > 0) && (
                <div>
                  <span className="text-slate-400">반제품·전공정:</span>{" "}
                  <span className="text-purple-300">
                    ₩{fmtAmt(selectedRow.subFGoodCost + selectedRow.inPutProcAmt)}
                  </span>
                </div>
              )}
              <div className="px-2 py-0.5 rounded bg-orange-500/20 border border-orange-400/30">
                <span className="text-orange-200">당월제조원가:</span>{" "}
                <span className="font-extrabold text-orange-300">
                  ₩{fmtAmt(selectedRow.prodAmt)}
                </span>{" "}
                <span className="text-amber-200">
                  (단가 ₩{fmtUnitCost(selectedRow.prodAmtUnit, 2)})
                </span>
              </div>
              <div>
                <span className="text-slate-400">기말재공:</span>{" "}
                <span className="text-slate-200">₩{fmtAmt(selectedRow.procAmt)}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

