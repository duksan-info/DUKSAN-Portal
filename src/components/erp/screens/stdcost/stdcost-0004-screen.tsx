"use client";

import React, { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Database,
  Play,
  RefreshCw,
  Scale,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  getStdCost0004Data,
  runStdCostVarianceBatch,
  syncErpActualProductsToVariance,
  type StdCost0004DataResponse,
} from "@/app/actions/stdcost/stdcost-0004";
import {
  useAdaptiveViewport,
  AdaptiveFilterBar,
  AdaptiveDataTable,
  type AdaptiveColumn,
} from "@/components/erp/adaptive";

function formatVarianceBadge(val: number) {
  if (Math.abs(val) < 0.01) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
        보합
      </span>
    );
  }
  // 실제원가 - 표준원가: 음수(<0)이면 실제원가가 낮으므로 유리(Favorable), 양수(>0)이면 불리(Unfavorable)
  if (val < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <ArrowDownRight className="w-3 h-3" />
        [F] 유리
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
      <ArrowUpRight className="w-3 h-3" />
      [U] 불리
    </span>
  );
}

function formatKrwMillion(val: number) {
  const abs = Math.abs(val);
  if (abs >= 100_000_000) {
    return `${(val / 100_000_000).toFixed(2)}억`;
  }
  if (abs >= 10_000) {
    return `${Math.round(val / 10_000).toLocaleString()}만`;
  }
  return `${Math.round(val).toLocaleString()}원`;
}

export function Stdcost0004Screen() {
  const { isMobile } = useAdaptiveViewport();
  const [data, setData] = useState<StdCost0004DataResponse | null>(null);
  const [selectedVersionCode, setSelectedVersionCode] = useState<string>("");
  const [selectedYearMonth, setSelectedYearMonth] = useState<string>("2026-09");
  const [breakdownMode, setBreakdownMode] = useState<"CAUSE" | "ELEMENT">("CAUSE");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [searchKeyword, setSearchKeyword] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPending, startTransition] = useTransition();
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadData = useCallback(async (versionCode?: string, yearMonth?: string) => {
    setIsLoading(true);
    try {
      const res = await getStdCost0004Data(versionCode, yearMonth);
      setData(res);
      if (res.activeVersion) {
        setSelectedVersionCode(res.activeVersion.versionCode);
      }
      if (res.yearMonth) {
        setSelectedYearMonth(res.yearMonth);
      }
    } catch (err) {
      console.error("Failed to load STDCOST_0004 data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeVersion = data?.activeVersion ?? null;

  const handleVersionChange = (nextVersion: string) => {
    setSelectedVersionCode(nextVersion);
    loadData(nextVersion, selectedYearMonth);
  };

  const handleYearMonthChange = (nextYm: string) => {
    setSelectedYearMonth(nextYm);
    loadData(selectedVersionCode, nextYm);
  };

  const handleRunVarianceSp = () => {
    if (!activeVersion) return;
    startTransition(async () => {
      try {
        await runStdCostVarianceBatch(activeVersion.versionCode, selectedYearMonth);
        await loadData(activeVersion.versionCode, selectedYearMonth);
        showToast(
          `[${activeVersion.versionCode} / ${selectedYearMonth}] SP(DuksanPortal_SP_STDCOST_VARIANCE_BATCH) 표준 대 실제원가 차이분석이 완료되었습니다.`
        );
      } catch (err) {
        alert(err instanceof Error ? err.message : "차이분석 배치 실행 중 오류가 발생했습니다.");
      }
    });
  };

  const handleSyncErpActualProducts = () => {
    if (!activeVersion) return;
    startTransition(async () => {
      try {
        const res = await syncErpActualProductsToVariance(
          activeVersion.versionCode,
          selectedYearMonth
        );
        await loadData(activeVersion.versionCode, res.targetCostYM);
        showToast(
          `✅ ERP 실제원가(${res.targetCostYM}) 상위 ${res.syncedCount}개 제품 기준 연동 및 표준 대 실제원가 차이분석이 완료되었습니다.`
        );
      } catch (err) {
        alert(
          err instanceof Error
            ? err.message
            : "ERP 실제원가 품목 동기화 중 오류가 발생했습니다."
        );
      }
    });
  };

  const filteredVariances = useMemo(() => {
    const list = data?.variances ?? [];
    const kw = searchKeyword.trim().toLowerCase();
    return list.filter((row) => {
      if (typeFilter !== "ALL" && row.itemType !== typeFilter) return false;
      if (!kw) return true;
      return (
        row.itemCode.toLowerCase().includes(kw) ||
        row.itemName.toLowerCase().includes(kw)
      );
    });
  }, [data?.variances, typeFilter, searchKeyword]);

  // 전체 요약 합계
  const summaryTotals = useMemo(() => {
    const list = filteredVariances;
    const stdTotal = list.reduce((acc, r) => acc + r.stdTotalCost, 0);
    const actualTotal = list.reduce((acc, r) => acc + r.actualTotalCost, 0);
    const totalVariance = list.reduce((acc, r) => acc + r.totalVariance, 0);
    const priceVariance = list.reduce((acc, r) => acc + r.priceVariance, 0);
    const usageVariance = list.reduce((acc, r) => acc + r.usageVariance, 0);
    const volumeVariance = list.reduce((acc, r) => acc + r.volumeVariance, 0);
    const matVariance = list.reduce((acc, r) => acc + r.matVariance, 0);
    const laborVariance = list.reduce((acc, r) => acc + r.laborVariance, 0);
    const overheadVariance = list.reduce((acc, r) => acc + r.overheadVariance, 0);
    const outsourceVariance = list.reduce((acc, r) => acc + r.outsourceVariance, 0);

    const totalVarianceRate = stdTotal > 0 ? (totalVariance / stdTotal) * 100 : 0;

    return {
      stdTotal,
      actualTotal,
      totalVariance,
      totalVarianceRate,
      priceVariance,
      usageVariance,
      volumeVariance,
      matVariance,
      laborVariance,
      overheadVariance,
      outsourceVariance,
    };
  }, [filteredVariances]);

  type VarianceItem = StdCost0004DataResponse["variances"][number];

  const renderDiffValue = (val: number) => (
    <span
      className={`font-mono font-semibold ${
        val > 0 ? "text-rose-600" : val < 0 ? "text-emerald-600" : "text-slate-600"
      }`}
    >
      {val > 0 ? "+" : ""}₩{Math.round(val).toLocaleString()}
    </span>
  );

  const mobileColumns: AdaptiveColumn<VarianceItem>[] = [
    {
      key: "item",
      header: "품목명",
      mobileRole: "title",
      render: (row) => (
        <span>
          {row.itemName} <span className="font-mono text-[10px] text-indigo-700">({row.itemCode})</span>
        </span>
      ),
    },
    {
      key: "type",
      header: "품목구분",
      mobileRole: "subtitle",
      render: (row) => (
        <span>
          {row.itemType === "FIN" ? "완제품" : "반제품"} · 생산량 {row.actualProdQty.toLocaleString()}
        </span>
      ),
    },
    {
      key: "rateBadge",
      header: "차이율 판정",
      mobileRole: "badge",
      render: (row) => (
        <span
          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border font-mono ${
            row.varianceRate > 0
              ? "bg-rose-50 text-rose-700 border-rose-200"
              : "bg-emerald-50 text-emerald-700 border-emerald-200"
          }`}
        >
          {row.varianceRate > 0 ? "+" : ""}
          {row.varianceRate.toFixed(1)}%
        </span>
      ),
    },
    {
      key: "stdUnit",
      header: "표준단가",
      mobileRole: "secondary",
      render: (row) => <span className="font-mono">₩{Math.round(row.stdUnitCost).toLocaleString()}</span>,
    },
    {
      key: "actUnit",
      header: "실제단가",
      mobileRole: "primary",
      render: (row) => <span className="font-mono">₩{Math.round(row.actualUnitCost).toLocaleString()}</span>,
    },
    {
      key: "totalVar",
      header: "총원가차이",
      mobileRole: "primary",
      render: (row) => renderDiffValue(row.totalVariance),
    },
    {
      key: "actTotal",
      header: "실제원가 총액",
      mobileRole: "secondary",
      render: (row) => <span className="font-mono">{formatKrwMillion(row.actualTotalCost)}</span>,
    },
    {
      key: "stdTotal",
      header: "표준원가 총액",
      mobileRole: "detail",
      render: (row) => <span className="font-mono">₩{Math.round(row.stdTotalCost).toLocaleString()}</span>,
    },
    {
      key: "priceVar",
      header: "① 가격/임율 차이",
      mobileRole: "detail",
      render: (row) => renderDiffValue(row.priceVariance),
    },
    {
      key: "usageVar",
      header: "② 수량/수율 차이",
      mobileRole: "detail",
      render: (row) => renderDiffValue(row.usageVariance),
    },
    {
      key: "volVar",
      header: "③ 조업도/능률 차이",
      mobileRole: "detail",
      render: (row) => renderDiffValue(row.volumeVariance),
    },
    {
      key: "matVar",
      header: "원부재료비 차이",
      mobileRole: "detail",
      render: (row) => renderDiffValue(row.matVariance),
    },
    {
      key: "laborVar",
      header: "직접노무비 차이",
      mobileRole: "detail",
      render: (row) => renderDiffValue(row.laborVariance),
    },
    {
      key: "ohVar",
      header: "제조경비/외주 차이",
      mobileRole: "detail",
      render: (row) => renderDiffValue(row.overheadVariance + row.outsourceVariance),
    },
  ];

  return (
    <div
      className={`w-full max-w-none ${
        isMobile ? "min-h-full" : "h-full overflow-hidden"
      } flex flex-col p-2 gap-1.5 text-[11px] bg-slate-50/60`}
    >
      {/* 알림 토스트 */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 text-sm font-medium animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 상단 헤더 및 SP 배치 실행 컨트롤 바 (능동형 AdaptiveFilterBar 적용) */}
      <AdaptiveFilterBar
        codeBadge="STDCOST_0004"
        title="표준 대 실제원가 차이분석"
        summaryChips={[selectedVersionCode || "기본버전", `결산: ${selectedYearMonth}`]}
      >
        <div className="bg-white px-3 py-1.5 rounded-lg border border-slate-200/80 shadow-2xs shrink-0 flex flex-wrap items-center justify-between gap-2">
          <div className="hidden md:flex items-center gap-2 min-w-0">
            <span className="px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase bg-indigo-50 text-indigo-700 border border-indigo-200 rounded">
              STDCOST_0004
            </span>
            <h1 className="text-sm font-bold text-slate-900 tracking-tight">
              표준원가 대 실제원가 차이분석 (Variance Analysis)
            </h1>
            <span className="hidden sm:inline-flex px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded items-center gap-1">
              <Database className="w-3 h-3" />
              DuksanPortal_SP_STDCOST_VARIANCE_BATCH
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* 버전 선택 */}
            <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md px-2 py-0.5">
              <span className="text-[10px] font-semibold text-slate-500">기준 버전:</span>
              <select
                value={selectedVersionCode}
                onChange={(e) => handleVersionChange(e.target.value)}
                disabled={isLoading || isPending}
                className="bg-transparent text-[11px] font-bold text-slate-900 focus:outline-hidden cursor-pointer pr-1"
              >
                {(data?.versions ?? []).map((v) => (
                  <option key={v.versionCode} value={v.versionCode}>
                    {v.versionCode} ({v.versionName})
                  </option>
                ))}
              </select>
            </div>

            {/* 결산 년월 선택 */}
            <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md px-2 py-0.5">
              <Calendar className="w-3 h-3 text-slate-500" />
              <span className="text-[10px] font-semibold text-slate-500">결산년월:</span>
              <select
                value={selectedYearMonth}
                onChange={(e) => handleYearMonthChange(e.target.value)}
                disabled={isLoading || isPending}
                className="bg-transparent text-[11px] font-bold text-indigo-700 focus:outline-hidden cursor-pointer pr-1"
              >
                {(data?.availableYearMonths ?? ["2026-04"]).map((ym) => (
                  <option key={ym} value={ym}>
                    {ym}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => loadData(selectedVersionCode, selectedYearMonth)}
              disabled={isLoading || isPending}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 transition cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${isLoading ? "animate-spin" : ""}`} />
              새로고침
            </button>

            <button
              type="button"
              onClick={handleSyncErpActualProducts}
              disabled={isPending || !activeVersion}
              className="hidden md:inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-2xs transition cursor-pointer disabled:opacity-50"
            >
              <Database className="w-3 h-3" />
              ERP 실제원가 상위품목 동기화
            </button>

            <button
              type="button"
              onClick={handleRunVarianceSp}
              disabled={isPending || !activeVersion}
              className="hidden md:inline-flex items-center gap-1.5 h-7 px-3 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shadow-2xs transition cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3 h-3 fill-white" />
              {isPending ? "차이분석 중..." : "SP 차이분석 실행"}
            </button>
          </div>
        </div>
      </AdaptiveFilterBar>

      {/* 상단 4대 원가차이 컴팩트 스트립 */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2 shrink-0">
        {/* 1. 총원가차이 */}
        <div className="bg-white rounded-lg border border-slate-200/80 px-3 py-1.5 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold text-slate-500">총원가차이 (실제 - 표준)</div>
            <div
              className={`text-sm font-extrabold font-mono ${
                summaryTotals.totalVariance > 0
                  ? "text-rose-600"
                  : summaryTotals.totalVariance < 0
                    ? "text-emerald-600"
                    : "text-slate-900"
              }`}
            >
              {summaryTotals.totalVariance > 0 ? "+" : ""}
              ₩{Math.round(summaryTotals.totalVariance).toLocaleString()}
              <span className="text-[10px] font-semibold text-slate-500 ml-1">
                ({summaryTotals.totalVarianceRate > 0 ? "+" : ""}
                {summaryTotals.totalVarianceRate.toFixed(2)}%)
              </span>
            </div>
          </div>
          {formatVarianceBadge(summaryTotals.totalVariance)}
        </div>

        {/* 2. 가격/임율 차이 */}
        <div className="bg-white rounded-lg border border-slate-200/80 px-3 py-1.5 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold text-slate-500">① 가격/임율 차이 (Price)</div>
            <div
              className={`text-sm font-extrabold font-mono ${
                summaryTotals.priceVariance > 0
                  ? "text-rose-600"
                  : summaryTotals.priceVariance < 0
                    ? "text-emerald-600"
                    : "text-slate-900"
              }`}
            >
              {summaryTotals.priceVariance > 0 ? "+" : ""}
              ₩{Math.round(summaryTotals.priceVariance).toLocaleString()}
            </div>
          </div>
          {formatVarianceBadge(summaryTotals.priceVariance)}
        </div>

        {/* 3. 수량/수율 차이 */}
        <div className="bg-white rounded-lg border border-slate-200/80 px-3 py-1.5 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold text-slate-500">② 수량/수율 차이 (Usage)</div>
            <div
              className={`text-sm font-extrabold font-mono ${
                summaryTotals.usageVariance > 0
                  ? "text-rose-600"
                  : summaryTotals.usageVariance < 0
                    ? "text-emerald-600"
                    : "text-slate-900"
              }`}
            >
              {summaryTotals.usageVariance > 0 ? "+" : ""}
              ₩{Math.round(summaryTotals.usageVariance).toLocaleString()}
            </div>
          </div>
          {formatVarianceBadge(summaryTotals.usageVariance)}
        </div>

        {/* 4. 조업도/능률 차이 */}
        <div className="bg-white rounded-lg border border-slate-200/80 px-3 py-1.5 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold text-slate-500">③ 조업도/능률 차이 (Volume)</div>
            <div
              className={`text-sm font-extrabold font-mono ${
                summaryTotals.volumeVariance > 0
                  ? "text-rose-600"
                  : summaryTotals.volumeVariance < 0
                    ? "text-emerald-600"
                    : "text-slate-900"
              }`}
            >
              {summaryTotals.volumeVariance > 0 ? "+" : ""}
              ₩{Math.round(summaryTotals.volumeVariance).toLocaleString()}
            </div>
          </div>
          {formatVarianceBadge(summaryTotals.volumeVariance)}
        </div>
      </div>

      {/* 메인 영역: 좌측 품목별 상세 원가차이 명세표 (8 cols) + 우측 원가요소 요약 & 단가 비교 시각화 (4 cols) */}
      <div
        className={`flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-2 ${
          isMobile ? "" : "overflow-hidden"
        }`}
      >
        {/* 좌측: 품목별 상세 원가차이 명세 그리드 (8 cols) */}
        <div
          className={`xl:col-span-8 bg-white rounded-lg border border-slate-200/80 shadow-2xs flex flex-col ${
            isMobile ? "" : "h-full min-h-0 overflow-hidden"
          }`}
        >
          <div className="px-3 py-1.5 border-b border-slate-100 bg-slate-50/70 shrink-0 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-indigo-600" />
                품목별 표준 대 실제원가 차이 명세표 ({selectedYearMonth})
              </h2>

              <div className="flex items-center gap-1">
                {[
                  { key: "ALL", label: "전체" },
                  { key: "FIN", label: "완제품" },
                  { key: "HALF", label: "반제품" },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setTypeFilter(tab.key)}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold transition cursor-pointer ${
                      typeFilter === tab.key
                        ? "bg-indigo-600 text-white"
                        : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {/* 분석 관점 전환 토글 */}
              <div className="inline-flex rounded-md bg-slate-200/70 p-0.5">
                <button
                  type="button"
                  onClick={() => setBreakdownMode("CAUSE")}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer flex items-center gap-1 ${
                    breakdownMode === "CAUSE"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <SlidersHorizontal className="w-2.5 h-2.5" />
                  원인별(가격/수량/조업)
                </button>
                <button
                  type="button"
                  onClick={() => setBreakdownMode("ELEMENT")}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                    breakdownMode === "ELEMENT"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  요소별(재료/노무/경비)
                </button>
              </div>

              <div className="relative w-36">
                <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  placeholder="품목코드/품목명..."
                  className="w-full h-6 pl-6 pr-2 text-[11px] bg-white border border-slate-200 rounded focus:outline-hidden focus:border-indigo-500"
                />
              </div>
            </div>
          </div>

          {isMobile ? (
            <AdaptiveDataTable
              data={filteredVariances}
              columns={mobileColumns}
              rowKey={(r) => r.id}
              detailSheetTitle={(r) => `${r.itemName} (${r.itemCode})`}
            />
          ) : (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed text-[11px] text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold text-[10px]">
                  <th className="py-1.5 px-2 w-[17%]">품목코드 / 품목명</th>
                  <th className="py-1.5 px-1 text-center w-[5%]">구분</th>
                  <th className="py-1.5 px-1.5 text-right w-[7%]">생산량</th>
                  <th className="py-1.5 px-1.5 text-right w-[7%]">표준단가</th>
                  <th className="py-1.5 px-1.5 text-right w-[7%]">실제단가</th>
                  <th className="py-1.5 px-1.5 text-right w-[9%]">표준총액</th>
                  <th className="py-1.5 px-1.5 text-right w-[9%]">실제총액</th>
                  {breakdownMode === "CAUSE" ? (
                    <>
                      <th className="py-1.5 px-1.5 text-right bg-amber-50/40 w-[8%]">① 가격차이</th>
                      <th className="py-1.5 px-1.5 text-right bg-amber-50/40 w-[8%]">② 수량차이</th>
                      <th className="py-1.5 px-1.5 text-right bg-amber-50/40 w-[8%]">③ 조업차이</th>
                    </>
                  ) : (
                    <>
                      <th className="py-1.5 px-1.5 text-right bg-blue-50/40 w-[8%]">재료비차이</th>
                      <th className="py-1.5 px-1.5 text-right bg-blue-50/40 w-[8%]">노무비차이</th>
                      <th className="py-1.5 px-1.5 text-right bg-blue-50/40 w-[8%]">경비/외주</th>
                    </>
                  )}
                  <th className="py-1.5 px-1.5 text-right bg-indigo-50/50 text-indigo-900 w-[8%]">
                    총원가차이
                  </th>
                  <th className="py-1.5 px-1 text-center w-[7%]">차이율</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVariances.map((row) => {
                  const renderDiffCell = (val: number) => (
                    <span
                      className={`font-mono font-semibold ${
                        val > 0 ? "text-rose-600" : val < 0 ? "text-emerald-600" : "text-slate-600"
                      }`}
                    >
                      {val > 0 ? "+" : ""}
                      {Math.round(val).toLocaleString()}
                    </span>
                  );

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-1.5 px-2 truncate" title={`${row.itemCode} ${row.itemName}`}>
                        <div className="font-bold text-slate-900 truncate">{row.itemCode}</div>
                        <div className="text-[10px] text-slate-500 truncate">{row.itemName}</div>
                      </td>
                      <td className="py-1.5 px-1 text-center">
                        <span
                          className={`px-1 py-0.5 rounded text-[9px] font-bold border ${
                            row.itemType === "FIN"
                              ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                              : "bg-amber-50 text-amber-700 border-amber-200"
                          }`}
                        >
                          {row.itemType === "FIN" ? "완제품" : "반제품"}
                        </span>
                      </td>
                      <td className="py-1.5 px-1.5 text-right font-mono font-semibold text-slate-700">
                        {row.actualProdQty.toLocaleString()}
                      </td>
                      <td className="py-1.5 px-1.5 text-right font-mono text-slate-700">
                        {Math.round(row.stdUnitCost).toLocaleString()}
                      </td>
                      <td className="py-1.5 px-1.5 text-right font-mono font-bold text-slate-900">
                        {Math.round(row.actualUnitCost).toLocaleString()}
                      </td>
                      <td className="py-1.5 px-1.5 text-right font-mono text-slate-600">
                        {Math.round(row.stdTotalCost).toLocaleString()}
                      </td>
                      <td className="py-1.5 px-1.5 text-right font-mono font-semibold text-slate-800">
                        {Math.round(row.actualTotalCost).toLocaleString()}
                      </td>
                      {breakdownMode === "CAUSE" ? (
                        <>
                          <td className="py-1.5 px-1.5 text-right bg-amber-50/20">
                            {renderDiffCell(row.priceVariance)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right bg-amber-50/20">
                            {renderDiffCell(row.usageVariance)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right bg-amber-50/20">
                            {renderDiffCell(row.volumeVariance)}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-1.5 px-1.5 text-right bg-blue-50/20">
                            {renderDiffCell(row.matVariance)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right bg-blue-50/20">
                            {renderDiffCell(row.laborVariance)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right bg-blue-50/20">
                            {renderDiffCell(row.overheadVariance + row.outsourceVariance)}
                          </td>
                        </>
                      )}
                      <td className="py-1.5 px-1.5 text-right font-extrabold bg-indigo-50/30">
                        {renderDiffCell(row.totalVariance)}
                      </td>
                      <td className="py-1.5 px-1 text-center font-mono">
                        <span
                          className={`font-bold text-[10px] ${
                            row.varianceRate > 0 ? "text-rose-600" : "text-emerald-600"
                          }`}
                        >
                          {row.varianceRate > 0 ? "+" : ""}
                          {row.varianceRate.toFixed(1)}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}
        </div>

        {/* 우측: 당월 총원가 대조 요약 + 품목별 단가 비교 시각화 (4 cols) */}
        <div
          className={`xl:col-span-4 bg-white rounded-lg border border-slate-200/80 shadow-2xs flex flex-col ${
            isMobile ? "" : "h-full min-h-0 overflow-hidden"
          }`}
        >
          <div className="px-3 py-1.5 border-b border-slate-100 bg-slate-50/70 shrink-0 flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5 text-emerald-600" />
              원가요소별 요약 및 단가 대조
            </h2>
            <span className="text-[10px] text-slate-500">실제 - 표준 (+불리 / -유리)</span>
          </div>

          <div className="p-2.5 flex flex-col gap-2.5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            {/* 당월 표준 vs 실제 총액 */}
            <div className="grid grid-cols-2 gap-2 shrink-0">
              <div className="p-2 rounded-lg bg-indigo-50/60 border border-indigo-100">
                <div className="text-[10px] font-semibold text-indigo-700">당월 표준원가 총액</div>
                <div className="text-xs font-extrabold font-mono text-slate-900 mt-0.5">
                  ₩{Math.round(summaryTotals.stdTotal).toLocaleString()}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-slate-100/80 border border-slate-200">
                <div className="text-[10px] font-semibold text-slate-700">당월 실제 결산원가 총액</div>
                <div className="text-xs font-extrabold font-mono text-slate-900 mt-0.5">
                  ₩{Math.round(summaryTotals.actualTotal).toLocaleString()}
                </div>
              </div>
            </div>

            {/* 4대 원가요소별 차이 요약 테이블 */}
            <div className="border border-slate-200 rounded-lg overflow-hidden shrink-0">
              <table className="w-full table-fixed text-[11px] border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold text-[10px]">
                    <th className="py-1 px-2 text-left w-[42%]">원가요소 구분</th>
                    <th className="py-1 px-2 text-right w-[38%]">차이 금액</th>
                    <th className="py-1 px-2 text-center w-[20%]">판정</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    { label: "원부재료비 차이", val: summaryTotals.matVariance },
                    { label: "직접노무비 차이", val: summaryTotals.laborVariance },
                    { label: "제조경비(변동+고정)", val: summaryTotals.overheadVariance },
                    { label: "외주가공비 차이", val: summaryTotals.outsourceVariance },
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="py-1 px-2 font-semibold text-slate-700 truncate">{row.label}</td>
                      <td
                        className={`py-1 px-2 text-right font-mono font-bold ${
                          row.val > 0
                            ? "text-rose-600"
                            : row.val < 0
                              ? "text-emerald-600"
                              : "text-slate-700"
                        }`}
                      >
                        {row.val > 0 ? "+" : ""}₩{Math.round(row.val).toLocaleString()}
                      </td>
                      <td className="py-1 px-2 text-center">{formatVarianceBadge(row.val)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-200 font-extrabold text-slate-900">
                    <td className="py-1.5 px-2">총원가차이 합계</td>
                    <td
                      className={`py-1.5 px-2 text-right font-mono ${
                        summaryTotals.totalVariance > 0 ? "text-rose-600" : "text-emerald-600"
                      }`}
                    >
                      {summaryTotals.totalVariance > 0 ? "+" : ""}₩
                      {Math.round(summaryTotals.totalVariance).toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      {formatVarianceBadge(summaryTotals.totalVariance)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* 품목별 표준 vs 실제 단가 비교 바 그래프 */}
            <div className="flex flex-col gap-1.5">
              <div className="text-[10px] font-bold text-slate-700 flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <BarChart3 className="w-3 h-3 text-indigo-600" />
                  품목별 단위당 표준 vs 실제단가 비교
                </span>
                <span className="text-[9px] text-slate-400">남색: 표준 / 적·녹: 실제</span>
              </div>
              {filteredVariances.map((item) => {
                const maxUnit = Math.max(
                  ...filteredVariances.map((v) => Math.max(v.stdUnitCost, v.actualUnitCost)),
                  1
                );
                const stdPct = Math.min((item.stdUnitCost / maxUnit) * 100, 100);
                const actPct = Math.min((item.actualUnitCost / maxUnit) * 100, 100);
                const isUnfavorable = item.actualUnitCost > item.stdUnitCost;

                return (
                  <div key={item.id} className="p-2 rounded-lg bg-slate-50/70 border border-slate-100">
                    <div className="flex items-center justify-between text-[10px] mb-1 gap-1">
                      <div className="font-bold text-slate-800 truncate">
                        {item.itemCode} <span className="text-slate-500 font-normal">{item.itemName}</span>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <span className="text-slate-500 mr-1.5">
                          표준 ₩{Math.round(item.stdUnitCost).toLocaleString()}
                        </span>
                        <span className={isUnfavorable ? "text-rose-600 font-bold" : "text-emerald-600 font-bold"}>
                          실제 ₩{Math.round(item.actualUnitCost).toLocaleString()}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <div className="h-1.5 w-full bg-slate-200/70 rounded-full overflow-hidden">
                        <div
                          style={{ width: `${stdPct}%` }}
                          className="h-full bg-indigo-500 rounded-full"
                        />
                      </div>
                      <div className="h-1.5 w-full bg-slate-200/70 rounded-full overflow-hidden">
                        <div
                          style={{ width: `${actPct}%` }}
                          className={`h-full rounded-full ${
                            isUnfavorable ? "bg-rose-500" : "bg-emerald-500"
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

