"use client";

import React, { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  Calculator,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  FileSpreadsheet,
  Layers,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  getStdCost0003Data,
  runStdCostRollupBatch,
  type StdCost0003DataResponse,
  type StdCostRollupResultDTO,
} from "@/app/actions/stdcost/stdcost-0003";

const ITEM_TYPE_MAP: Record<string, { label: string; badgeClass: string }> = {
  FIN: {
    label: "완제품",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  HALF: {
    label: "반제품",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  RAW: {
    label: "원재료",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  SUB: {
    label: "부재료",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

export function Stdcost0003Screen() {
  const [data, setData] = useState<StdCost0003DataResponse | null>(null);
  const [selectedVersionCode, setSelectedVersionCode] = useState<string>("");
  const [viewMode, setViewMode] = useState<"MULTI" | "SINGLE">("MULTI");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [searchKeyword, setSearchKeyword] = useState<string>("");
  const [selectedItemCode, setSelectedItemCode] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPending, startTransition] = useTransition();
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadData = useCallback(async (versionCode?: string) => {
    setIsLoading(true);
    try {
      const res = await getStdCost0003Data(versionCode);
      setData(res);
      if (res.activeVersion) {
        setSelectedVersionCode(res.activeVersion.versionCode);
      }
      if (res.rollupResults.length > 0) {
        setSelectedItemCode((prev) => {
          if (prev && res.rollupResults.some((r) => r.itemCode === prev)) {
            return prev;
          }
          const firstFin = res.rollupResults.find((r) => r.itemType === "FIN");
          return firstFin ? firstFin.itemCode : res.rollupResults[0].itemCode;
        });
      }
    } catch (err) {
      console.error("Failed to load STDCOST_0003 data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeVersion = data?.activeVersion ?? null;

  const handleVersionChange = (nextCode: string) => {
    setSelectedVersionCode(nextCode);
    loadData(nextCode);
  };

  const handleRunRollupSp = () => {
    if (!activeVersion) return;
    startTransition(async () => {
      try {
        await runStdCostRollupBatch(activeVersion.versionCode);
        await loadData(activeVersion.versionCode);
        showToast(
          `[${activeVersion.versionCode}] SP(USP_STDCOST_ROLLUP_BATCH) 다단계 표준원가 일괄 적상이 완료되었습니다.`
        );
      } catch (err) {
        alert(err instanceof Error ? err.message : "표준원가 적상 배치 실행 중 오류가 발생했습니다.");
      }
    });
  };

  const filteredRollupResults = useMemo(() => {
    const list = data?.rollupResults ?? [];
    const kw = searchKeyword.trim().toLowerCase();
    return list.filter((item) => {
      if (typeFilter !== "ALL" && item.itemType !== typeFilter) return false;
      if (!kw) return true;
      return (
        item.itemCode.toLowerCase().includes(kw) ||
        item.itemName.toLowerCase().includes(kw) ||
        (item.spec ?? "").toLowerCase().includes(kw)
      );
    });
  }, [data?.rollupResults, typeFilter, searchKeyword]);

  const selectedItem: StdCostRollupResultDTO | null = useMemo(() => {
    const list = data?.rollupResults ?? [];
    if (list.length === 0) return null;
    return list.find((r) => r.itemCode === selectedItemCode) ?? list[0];
  }, [data?.rollupResults, selectedItemCode]);

  const selectedItemBomDetails = useMemo(() => {
    if (!selectedItem || !data?.bomCostDetails) return [];
    return data.bomCostDetails.filter((b) => b.parentItemCode === selectedItem.itemCode);
  }, [data?.bomCostDetails, selectedItem]);

  // 요약 KPI 계산
  const kpiStats = useMemo(() => {
    const list = data?.rollupResults ?? [];
    const finItems = list.filter((i) => i.itemType === "FIN");
    const halfItems = list.filter((i) => i.itemType === "HALF");

    const avgFinCost =
      finItems.length > 0
        ? finItems.reduce((acc, cur) => acc + cur.totalStdUnitCost, 0) / finItems.length
        : 0;
    const avgHalfCost =
      halfItems.length > 0
        ? halfItems.reduce((acc, cur) => acc + cur.totalStdUnitCost, 0) / halfItems.length
        : 0;

    const totalFinCostSum = finItems.reduce((acc, cur) => acc + cur.totalStdUnitCost, 0);
    const totalFinMatSum = finItems.reduce((acc, cur) => acc + cur.mlMaterialCost, 0);
    const totalFinConversionSum = finItems.reduce(
      (acc, cur) =>
        acc +
        cur.mlLaborCost +
        cur.mlVarOverheadCost +
        cur.mlFixOverheadCost +
        cur.mlOutsourceCost,
      0
    );

    const matSharePct =
      totalFinCostSum > 0 ? (totalFinMatSum / totalFinCostSum) * 100 : 0;
    const conversionSharePct =
      totalFinCostSum > 0 ? (totalFinConversionSum / totalFinCostSum) * 100 : 0;

    return {
      finCount: finItems.length,
      halfCount: halfItems.length,
      avgFinCost,
      avgHalfCost,
      matSharePct,
      conversionSharePct,
    };
  }, [data?.rollupResults]);

  const latestRollupLog = useMemo(() => {
    return (data?.jobLogs ?? []).find((l) => l.procName === "USP_STDCOST_ROLLUP_BATCH") ?? null;
  }, [data?.jobLogs]);

  return (
    <div className="flex flex-col gap-5 p-6 bg-slate-50/60 min-h-full">
      {/* 상단 알림 토스트 */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 text-sm font-medium animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 상단 헤더 및 SP 배치 실행 컨트롤 바 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 text-[11px] font-bold tracking-wider uppercase bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md">
              STDCOST_0003
            </span>
            <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md flex items-center gap-1">
              <Database className="w-3 h-3" />
              SP: dbo.USP_STDCOST_ROLLUP_BATCH
            </span>
          </div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight mt-0.5">
            표준원가 적상(배치) 및 원가명세서 조회
          </h1>
          <p className="text-xs text-slate-500">
            저단계 코드(Low-Level Code) 기반 다단계 BOM Bottom-Up 원가 적상 SP를 실행하고 품목별 표준원가 명세서를 분석합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* 버전 선택 드롭다운 */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <span className="text-xs font-semibold text-slate-500">적상 버전</span>
            <select
              value={selectedVersionCode}
              onChange={(e) => handleVersionChange(e.target.value)}
              disabled={isLoading || isPending}
              className="bg-transparent text-sm font-bold text-slate-900 focus:outline-hidden cursor-pointer pr-2"
            >
              {(data?.versions ?? []).map((v) => (
                <option key={v.versionCode} value={v.versionCode}>
                  {v.versionCode} ({v.versionName})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => loadData(selectedVersionCode)}
            disabled={isLoading || isPending}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            새로고침
          </button>

          <button
            type="button"
            onClick={handleRunRollupSp}
            disabled={isPending || !activeVersion}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            {isPending ? "SP 적상 계산 중..." : "SP 다단계 표준원가 일괄 적상 실행"}
          </button>
        </div>
      </div>

      {/* 상단 4개 요약 KPI 카드 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">완제품(FIN) 평균 표준단가</p>
            <p className="text-xl font-extrabold text-slate-900 mt-1">
              ₩{Math.round(kpiStats.avgFinCost).toLocaleString()}
              <span className="text-xs font-normal text-slate-500 ml-1">/ KG</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              완제품 {kpiStats.finCount}개 품목 산술평균
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Calculator className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">반제품(HALF) 평균 표준단가</p>
            <p className="text-xl font-extrabold text-slate-900 mt-1">
              ₩{Math.round(kpiStats.avgHalfCost).toLocaleString()}
              <span className="text-xs font-normal text-slate-500 ml-1">/ KG</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              반제품 {kpiStats.halfCount}개 품목 산술평균
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Layers className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">원부재료비 구성 비중 (누적)</p>
            <p className="text-xl font-extrabold text-emerald-700 mt-1">
              {kpiStats.matSharePct.toFixed(1)}%
              <span className="text-xs font-medium text-slate-500 ml-1.5">
                (가공/외주 {kpiStats.conversionSharePct.toFixed(1)}%)
              </span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              완제품 누적 원가요소 합계 기준
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">최근 SP 적상 배치 상태</p>
            <p className="text-sm font-bold text-slate-900 mt-1">
              {latestRollupLog ? (
                <span className="text-emerald-600">
                  {latestRollupLog.status} ({latestRollupLog.processedCount}건 / {latestRollupLog.durationMs}ms)
                </span>
              ) : (
                <span className="text-slate-400">실행 이력 없음</span>
              )}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              {activeVersion?.lastCalculatedAt
                ? `최종 적상: ${new Date(activeVersion.lastCalculatedAt).toLocaleString("ko-KR")}`
                : "상단 적상 실행 버튼을 클릭하세요"}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
            <Cpu className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 메인 영역: 좌측 품목별 적상 결과 그리드 + 우측 선택 품목 표준원가 명세서 */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* 좌측: 품목별 다단계 원가 적상(Roll-up) 결과 테이블 (7 cols) */}
        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                품목별 다단계 원가 적상(Roll-up) 결과 목록
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                행을 클릭하면 우측에 해당 품목의 상세 표준원가 명세서(Cost Sheet)가 표시됩니다.
              </p>
            </div>

            {/* 누적(Multi-Level) vs 당단계(Single-Level) 전환 토글 */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setViewMode("MULTI")}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  viewMode === "MULTI"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                누적 원가 (Multi-Level)
              </button>
              <button
                type="button"
                onClick={() => setViewMode("SINGLE")}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  viewMode === "SINGLE"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                당단계 원가 (Single-Level)
              </button>
            </div>
          </div>

          {/* 필터 및 검색바 */}
          <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {[
                { key: "ALL", label: "전체" },
                { key: "FIN", label: "완제품" },
                { key: "HALF", label: "반제품" },
                { key: "RAW", label: "원재료" },
                { key: "SUB", label: "부재료" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTypeFilter(tab.key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    typeFilter === tab.key
                      ? "bg-indigo-600 text-white"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                placeholder="품목코드 / 품목명 검색..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <th className="py-2.5 px-3 text-center">LLC</th>
                  <th className="py-2.5 px-3">품목코드 / 품목명</th>
                  <th className="py-2.5 px-2 text-center">구분</th>
                  <th className="py-2.5 px-2 text-right">수율</th>
                  <th className="py-2.5 px-3 text-right">원부재료비</th>
                  <th className="py-2.5 px-3 text-right">직접노무비</th>
                  <th className="py-2.5 px-3 text-right">제조경비(변동+고정)</th>
                  <th className="py-2.5 px-3 text-right">외주가공비</th>
                  <th className="py-2.5 px-3 text-right bg-indigo-50/50 text-indigo-900">
                    최종 표준단가
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRollupResults.map((row) => {
                  const isSelected = selectedItem?.itemCode === row.itemCode;
                  const typeMeta = ITEM_TYPE_MAP[row.itemType] ?? {
                    label: row.itemType,
                    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                  };

                  const matCost =
                    viewMode === "MULTI" ? row.mlMaterialCost : row.slMaterialCost;
                  const labCost =
                    viewMode === "MULTI" ? row.mlLaborCost : row.slLaborCost;
                  const ohCost =
                    viewMode === "MULTI"
                      ? row.mlVarOverheadCost + row.mlFixOverheadCost
                      : row.slVarOverheadCost + row.slFixOverheadCost;
                  const outCost =
                    viewMode === "MULTI" ? row.mlOutsourceCost : row.slOutsourceCost;

                  return (
                    <tr
                      key={row.id}
                      onClick={() => setSelectedItemCode(row.itemCode)}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? "bg-indigo-50/70 hover:bg-indigo-50"
                          : "hover:bg-slate-50/80"
                      }`}
                    >
                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700">
                          L{row.lowLevelCode}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{row.itemCode}</div>
                        <div className="text-[11px] text-slate-500">{row.itemName}</div>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 text-[10px] font-bold rounded-md border ${typeMeta.badgeClass}`}
                        >
                          {typeMeta.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-medium text-slate-600">
                        {row.yieldRate.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-800">
                        {matCost.toLocaleString(undefined, {
                          minimumFractionDigits: 0,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-slate-700">
                        {labCost.toLocaleString(undefined, {
                          minimumFractionDigits: 0,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-slate-700">
                        {ohCost.toLocaleString(undefined, {
                          minimumFractionDigits: 0,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-slate-700">
                        {outCost.toLocaleString(undefined, {
                          minimumFractionDigits: 0,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="py-2.5 px-3 text-right font-extrabold text-indigo-700 bg-indigo-50/30">
                        ₩
                        {row.totalStdUnitCost.toLocaleString(undefined, {
                          minimumFractionDigits: 0,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                    </tr>
                  );
                })}
                {filteredRollupResults.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-400">
                      조회된 원가 적상 결과가 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 우측: 선택 품목 표준원가 명세서 (Cost Sheet Breakdown) (5 cols) */}
        <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                품목별 표준원가 명세서 (Standard Cost Sheet)
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                5대 원가요소 구성비 및 하위 BOM 투입원가 상세 내역
              </p>
            </div>
            {selectedItem && (
              <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-extrabold border border-indigo-200">
                {selectedItem.itemCode}
              </span>
            )}
          </div>

          {selectedItem ? (
            <div className="p-4 flex flex-col gap-4 flex-1">
              {/* 선택 품목 헤더 카드 */}
              <div className="bg-slate-900 text-white p-4 rounded-xl flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
                      Level {selectedItem.lowLevelCode}
                    </span>
                    <span className="text-xs text-slate-300">{selectedItem.spec || "-"}</span>
                  </div>
                  <div className="text-base font-extrabold mt-1">
                    {selectedItem.itemName} ({selectedItem.itemCode})
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    기준단위: 1 {selectedItem.unit} | 적용 공정수율: {selectedItem.yieldRate.toFixed(1)}%
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-400">단위당 최종 표준원가</div>
                  <div className="text-2xl font-black text-emerald-400">
                    ₩
                    {selectedItem.totalStdUnitCost.toLocaleString(undefined, {
                      minimumFractionDigits: 0,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>
              </div>

              {/* 5대 원가요소 비중 바 & 비교표 */}
              <div className="border border-slate-200 rounded-xl p-3.5">
                <div className="text-xs font-bold text-slate-800 mb-2.5 flex items-center justify-between">
                  <span>5대 원가요소별 단가 및 구성비 (누적 vs 당단계)</span>
                  <span className="text-[11px] font-normal text-slate-500">단위: 원 / {selectedItem.unit}</span>
                </div>

                {/* 누적 비중 프로그레스 바 */}
                {selectedItem.totalStdUnitCost > 0 && (
                  <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 mb-3">
                    <div
                      style={{
                        width: `${(selectedItem.mlMaterialCost / selectedItem.totalStdUnitCost) * 100}%`,
                      }}
                      className="bg-emerald-500"
                      title="원부재료비"
                    />
                    <div
                      style={{
                        width: `${(selectedItem.mlLaborCost / selectedItem.totalStdUnitCost) * 100}%`,
                      }}
                      className="bg-blue-500"
                      title="직접노무비"
                    />
                    <div
                      style={{
                        width: `${(selectedItem.mlVarOverheadCost / selectedItem.totalStdUnitCost) * 100}%`,
                      }}
                      className="bg-amber-500"
                      title="변동제조경비"
                    />
                    <div
                      style={{
                        width: `${(selectedItem.mlFixOverheadCost / selectedItem.totalStdUnitCost) * 100}%`,
                      }}
                      className="bg-purple-500"
                      title="고정제조경비"
                    />
                    <div
                      style={{
                        width: `${(selectedItem.mlOutsourceCost / selectedItem.totalStdUnitCost) * 100}%`,
                      }}
                      className="bg-rose-500"
                      title="외주가공비"
                    />
                  </div>
                )}

                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-1.5 text-left">원가요소</th>
                      <th className="py-1.5 text-right">당단계(Single)</th>
                      <th className="py-1.5 text-right">누적(Multi)</th>
                      <th className="py-1.5 text-right">구성비(%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[
                      {
                        label: "1. 원부재료비",
                        dot: "bg-emerald-500",
                        sl: selectedItem.slMaterialCost,
                        ml: selectedItem.mlMaterialCost,
                      },
                      {
                        label: "2. 직접노무비",
                        dot: "bg-blue-500",
                        sl: selectedItem.slLaborCost,
                        ml: selectedItem.mlLaborCost,
                      },
                      {
                        label: "3. 변동제조경비",
                        dot: "bg-amber-500",
                        sl: selectedItem.slVarOverheadCost,
                        ml: selectedItem.mlVarOverheadCost,
                      },
                      {
                        label: "4. 고정제조경비",
                        dot: "bg-purple-500",
                        sl: selectedItem.slFixOverheadCost,
                        ml: selectedItem.mlFixOverheadCost,
                      },
                      {
                        label: "5. 외주가공비",
                        dot: "bg-rose-500",
                        sl: selectedItem.slOutsourceCost,
                        ml: selectedItem.mlOutsourceCost,
                      },
                    ].map((el) => {
                      const share =
                        selectedItem.totalStdUnitCost > 0
                          ? (el.ml / selectedItem.totalStdUnitCost) * 100
                          : 0;
                      return (
                        <tr key={el.label}>
                          <td className="py-1.5 font-semibold text-slate-700 flex items-center gap-1.5">
                            <span className={`w-2 h-2 rounded-full ${el.dot}`} />
                            {el.label}
                          </td>
                          <td className="py-1.5 text-right text-slate-600">
                            {el.sl.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </td>
                          <td className="py-1.5 text-right font-bold text-slate-900">
                            {el.ml.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </td>
                          <td className="py-1.5 text-right font-semibold text-indigo-600">
                            {share.toFixed(1)}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 font-extrabold text-slate-900 bg-slate-50">
                      <td className="py-2 pl-1">합계 (단위당 표준원가)</td>
                      <td className="py-2 text-right">
                        {(
                          selectedItem.slMaterialCost +
                          selectedItem.slLaborCost +
                          selectedItem.slVarOverheadCost +
                          selectedItem.slFixOverheadCost +
                          selectedItem.slOutsourceCost
                        ).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 text-right text-indigo-700">
                        ₩
                        {selectedItem.totalStdUnitCost.toLocaleString(undefined, {
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="py-2 text-right">100.0%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* 하위 BOM 투입 자품목 및 공정원가 산출 내역 */}
              <div className="border border-slate-200 rounded-xl p-3.5 flex-1 flex flex-col">
                <div className="text-xs font-bold text-slate-800 mb-2 flex items-center justify-between">
                  <span>하위 BOM 투입 자품목 및 공정 원가 기여 내역</span>
                  <span className="text-[11px] font-medium text-slate-500">
                    투입 {selectedItemBomDetails.length}건
                  </span>
                </div>

                {selectedItemBomDetails.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                          <th className="py-1.5 px-2 text-left">투입 자품목 / 작업공정</th>
                          <th className="py-1.5 px-2 text-right">표준투입량</th>
                          <th className="py-1.5 px-2 text-right">자품목단가</th>
                          <th className="py-1.5 px-2 text-right">재료비기여</th>
                          <th className="py-1.5 px-2 text-right">가공/외주비</th>
                          <th className="py-1.5 px-2 text-right">합계</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedItemBomDetails.map((b) => {
                          const convCost =
                            b.laborCostContribution +
                            b.varOverheadCostContribution +
                            b.fixOverheadCostContribution +
                            b.outsourceCostContribution;
                          return (
                            <tr key={b.id} className="hover:bg-slate-50">
                              <td className="py-2 px-2">
                                <div className="font-bold text-slate-800">
                                  {b.childItemCode} ({b.childItemName})
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {b.isOutsourced
                                    ? `외주: ${b.outsourceVendor || "외주처"}`
                                    : b.workCenterCode
                                      ? `공정: ${b.workCenterName || b.workCenterCode} (${b.stdWorkHours}MH)`
                                      : "공정 없음"}
                                </div>
                              </td>
                              <td className="py-2 px-2 text-right font-medium text-slate-700">
                                {b.stdInputQty.toFixed(4)} {b.childUnit}
                              </td>
                              <td className="py-2 px-2 text-right text-slate-600">
                                {b.childUnitStdCost.toLocaleString(undefined, {
                                  maximumFractionDigits: 1,
                                })}
                              </td>
                              <td className="py-2 px-2 text-right font-semibold text-emerald-700">
                                {b.childMaterialCostContribution.toLocaleString(undefined, {
                                  maximumFractionDigits: 1,
                                })}
                              </td>
                              <td className="py-2 px-2 text-right font-semibold text-blue-700">
                                {convCost.toLocaleString(undefined, {
                                  maximumFractionDigits: 1,
                                })}
                              </td>
                              <td className="py-2 px-2 text-right font-extrabold text-slate-900">
                                {b.rowTotalCost.toLocaleString(undefined, {
                                  maximumFractionDigits: 1,
                                })}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs text-slate-400 bg-slate-50/60 rounded-lg">
                    원부재료(최하위 레벨 품목)이므로 하위 BOM 투입 내역이 없으며, 구매 표준단가가 원부재료비로 직접 반영됩니다.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400">
              품목을 선택해 주세요.
            </div>
          )}
        </div>
      </div>

      {/* 하단 SP 배치 실행 로그 */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            최근 MSSQL 저장 프로시저(SP) 배치 실행 로그
          </h3>
          <span className="text-[11px] text-slate-400">dbo.DuksanBI_StdBatchJobLog</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="py-2 px-3">실행 일시</th>
                <th className="py-2 px-3">프로시저명</th>
                <th className="py-2 px-3">버전</th>
                <th className="py-2 px-3 text-center">상태</th>
                <th className="py-2 px-3 text-right">처리 건수</th>
                <th className="py-2 px-3 text-right">소요시간</th>
                <th className="py-2 px-3">결과 메시지</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.jobLogs ?? []).slice(0, 5).map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="py-2 px-3 text-slate-500">
                    {new Date(log.executedAt).toLocaleString("ko-KR")}
                  </td>
                  <td className="py-2 px-3 font-mono font-semibold text-indigo-700">
                    {log.procName}
                  </td>
                  <td className="py-2 px-3 font-semibold text-slate-700">{log.versionCode}</td>
                  <td className="py-2 px-3 text-center">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        log.status === "SUCCESS"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {log.status}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right font-semibold text-slate-700">
                    {log.processedCount}건
                  </td>
                  <td className="py-2 px-3 text-right text-slate-500">{log.durationMs}ms</td>
                  <td className="py-2 px-3 text-slate-600">{log.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

