"use client";

import React, { useCallback, useEffect, useState, useTransition } from "react";
import {
  Calendar,
  CheckCircle2,
  Coins,
  Database,
  Download,
  FileSpreadsheet,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  applyErpPurchasePricesToStdCostVersion,
  getStdCost0006Data,
  type ErpDelvInBuyingRowDTO,
  type ErpItemPurchasePriceSummaryDTO,
  type StdCost0006DataResponse,
} from "@/app/actions/stdcost/stdcost-0006";

export function Stdcost0006Screen() {
  const [data, setData] = useState<StdCost0006DataResponse | null>(null);
  const [versionCode, setVersionCode] = useState<string>("");
  const [dateFr, setDateFr] = useState<string>("2026-11-01");
  const [dateTo, setDateTo] = useState<string>("2026-11-06");
  const [factUnitFilter, setFactUnitFilter] = useState<string>("ALL");
  const [assetFilter, setAssetFilter] = useState<string>("ALL");
  const [accFilter, setAccFilter] = useState<string>("ALL");
  const [keyword, setKeyword] = useState<string>("");

  const [activeTab, setActiveTab] = useState<"DETAIL" | "SUMMARY">("DETAIL");
  const [priceBasis, setPriceBasis] = useState<"WEIGHTED_AVG" | "LATEST">("LATEST");
  const [selectedItemNos, setSelectedItemNos] = useState<Set<string>>(new Set());

  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadData = useCallback(
    async (override?: {
      versionCode?: string;
      dateFr?: string;
      dateTo?: string;
      factUnitFilter?: string;
      assetFilter?: string;
      accFilter?: string;
      keyword?: string;
    }) => {
      setHasSearched(true);
      setIsLoading(true);
      try {
        const res = await getStdCost0006Data({
          versionCode: override?.versionCode ?? (versionCode || undefined),
          dateFr: override?.dateFr ?? dateFr,
          dateTo: override?.dateTo ?? dateTo,
          factUnitFilter: override?.factUnitFilter ?? factUnitFilter,
          assetFilter: override?.assetFilter ?? assetFilter,
          accFilter: override?.accFilter ?? accFilter,
          keyword: override?.keyword ?? keyword,
        });
        setData(res);
        if (res.activeVersion && !versionCode) {
          setVersionCode(res.activeVersion.versionCode);
        }
      } catch (err) {
        console.error("Failed to load STDCOST_0006 data:", err);
      } finally {
        setIsLoading(false);
      }
    },
    [versionCode, dateFr, dateTo, factUnitFilter, assetFilter, accFilter, keyword]
  );

  // 화면 오픈 시에는 ERP SP(_SPUDelvInBuyingAccQuery)를 실행하지 않고 표준원가 버전 목록만 가볍게 로드
  useEffect(() => {
    let mounted = true;
    getStdCost0006Data({ metaOnly: true })
      .then((res) => {
        if (!mounted) return;
        setData(res);
        if (res.activeVersion) {
          setVersionCode(res.activeVersion.versionCode);
        }
      })
      .catch((err) => console.error("Failed to load STDCOST_0006 meta:", err));
    return () => {
      mounted = false;
    };
  }, []);

  const handleSearchSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    loadData();
  };

  const toggleItemNoSelection = (itemNo: string) => {
    if (!itemNo) return;
    setSelectedItemNos((prev) => {
      const next = new Set(prev);
      if (next.has(itemNo)) {
        next.delete(itemNo);
      } else {
        next.add(itemNo);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    const allNos = (data?.itemSummaries ?? []).map((s) => s.itemNo).filter(Boolean);
    if (selectedItemNos.size === allNos.length && allNos.length > 0) {
      setSelectedItemNos(new Set());
    } else {
      setSelectedItemNos(new Set(allNos));
    }
  };

  // 선택된 품목들의 합계 계산 (선택이 없으면 전체 조회 합계 표시)
  const selectedTotals = React.useMemo(() => {
    const rows = data?.rows ?? [];
    const targetRows =
      selectedItemNos.size > 0
        ? rows.filter((r) => selectedItemNos.has(r.itemNo))
        : rows;

    return {
      isFilteredBySelection: selectedItemNos.size > 0,
      count: targetRows.length,
      sumDomAmt: targetRows.reduce((acc, r) => acc + r.domAmt, 0),
      sumDomVat: targetRows.reduce((acc, r) => acc + r.domVat, 0),
      sumTotDomAmt: targetRows.reduce((acc, r) => acc + r.totDomAmt, 0),
    };
  }, [data?.rows, selectedItemNos]);

  const handleApplyToStdCost = () => {
    const targetVer = data?.activeVersion?.versionCode || versionCode;
    if (!targetVer) return;
    if (selectedItemNos.size === 0) {
      alert("표준원가 버전에 단가를 반영할 품목을 먼저 선택(체크)해 주세요.");
      return;
    }

    const summaries = (data?.itemSummaries ?? []).filter((s) =>
      selectedItemNos.has(s.itemNo)
    );
    if (summaries.length === 0) return;

    startTransition(async () => {
      const res = await applyErpPurchasePricesToStdCostVersion({
        versionCode: targetVer,
        items: summaries.map((s) => {
          const chosenKrw =
            priceBasis === "WEIGHTED_AVG" ? s.weightedAvgPriceKrw : s.latestPriceKrw;
          const isKrw = s.latestCurrName.toUpperCase() === "KRW";
          return {
            itemNo: s.itemNo,
            itemName: s.itemName,
            mappedStdItemType: s.mappedStdItemType,
            spec: s.spec,
            unitName: s.unitName,
            currName: isKrw ? "KRW" : s.latestCurrName,
            foreignUnitPrice:
              priceBasis === "LATEST" && !isKrw ? s.latestForeignPrice : chosenKrw,
            exchangeRate: priceBasis === "LATEST" && !isKrw ? s.latestExRate : 1,
            stdUnitPriceKrw: chosenKrw,
            vendorName: s.latestCustName,
            remark: `ERP 입고정산(${s.latestDelvInDate}) ${
              priceBasis === "WEIGHTED_AVG" ? "가중평균단가" : "최근입고단가"
            } 반영`,
          };
        }),
      });

      if (!res.success) {
        alert(res.error || "표준원가 단가 반영 실패");
        return;
      }

      showToast(
        `✅ 선택된 ${res.appliedCount}개 품목의 구매단가가 [${targetVer}] 표준원가 버전에 반영되었습니다.`
      );
      setSelectedItemNos(new Set());
      await loadData();
    });
  };

  return (
    <div className="flex flex-col gap-4 p-6 bg-slate-50/60 min-h-full text-xs">
      {/* 토스트 알림 */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 text-sm font-medium animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 1. 상단 타이틀 및 표준원가 단가 연동 바 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 text-[11px] font-bold tracking-wider uppercase bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md">
              STDCOST_0006
            </span>
            <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md flex items-center gap-1">
              <Database className="w-3 h-3" />
              ERP SP: dbo._SPUDelvInBuyingAccQuery
            </span>
          </div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight mt-0.5">
            ERP 구매외주 입고정산 실적 및 구매단가 조회
          </h1>
          <p className="text-xs text-slate-500">
            ERP 기간계의 구매외주입고정산실적(_SPUDelvInBuyingAccQuery)을 실시간 조회하고, 실제 구매단가를 표준원가 버전에 즉시 반영합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 연동할 표준원가 버전 선택 */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <span className="text-[11px] font-semibold text-slate-500">반영 대상 버전:</span>
            <select
              value={versionCode}
              onChange={(e) => {
                const v = e.target.value;
                setVersionCode(v);
                if (hasSearched) {
                  loadData({ versionCode: v });
                }
              }}
              className="bg-transparent text-xs font-bold text-slate-900 focus:outline-hidden cursor-pointer"
            >
              {(data?.versions ?? []).map((v) => (
                <option key={v.versionCode} value={v.versionCode}>
                  {v.versionCode} ({v.versionName})
                </option>
              ))}
            </select>
          </div>

          {/* 단가 적용 기준 선택 */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <span className="text-[11px] font-semibold text-slate-500">단가 기준:</span>
            <select
              value={priceBasis}
              onChange={(e) =>
                setPriceBasis(e.target.value as "WEIGHTED_AVG" | "LATEST")
              }
              className="bg-transparent text-xs font-bold text-indigo-700 focus:outline-hidden cursor-pointer"
            >
              <option value="LATEST">최근 입고단가 기준</option>
              <option value="WEIGHTED_AVG">기간 가중평균단가 기준</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleApplyToStdCost}
            disabled={isPending || selectedItemNos.size === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            선택 품목 ({selectedItemNos.size}건) 표준원가 단가 반영
          </button>
        </div>
      </div>

      {/* 2. ERP 스타일 조회조건 및 원화금액계 / 부가세계 / 총액 요약 패널 */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          {/* 입고일 기간 */}
          <div className="xl:col-span-2 flex flex-wrap items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <Calendar className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="font-bold text-slate-700 mr-1">입고일:</span>
            <input
              type="date"
              value={dateFr}
              onChange={(e) => setDateFr(e.target.value)}
              className="bg-white border border-slate-300 rounded px-2 py-1 font-mono text-xs font-semibold"
            />
            <span className="text-slate-400">~</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="bg-white border border-slate-300 rounded px-2 py-1 font-mono text-xs font-semibold"
            />
            <button
              type="button"
              onClick={() => {
                setDateFr("2026-11-01");
                setDateTo("2026-11-30");
              }}
              className="px-2 py-1 rounded bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-600 cursor-pointer"
            >
              11월 전체
            </button>
            <button
              type="button"
              onClick={() => {
                setDateFr("2026-10-01");
                setDateTo("2026-11-06");
              }}
              className="px-2 py-1 rounded bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-600 cursor-pointer"
            >
              최근 2개월
            </button>
          </div>

          {/* 생산사업장 */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <span className="font-bold text-slate-600 shrink-0">생산사업장:</span>
            <select
              value={factUnitFilter}
              onChange={(e) => {
                const v = e.target.value;
                setFactUnitFilter(v);
                if (hasSearched) {
                  loadData({ factUnitFilter: v });
                }
              }}
              className="w-full bg-transparent font-semibold text-slate-900 focus:outline-hidden"
            >
              <option value="ALL">전체 사업장</option>
              {(data?.factUnitOptions ?? []).map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          {/* 품목자산분류 */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <span className="font-bold text-slate-600 shrink-0">자산분류:</span>
            <select
              value={assetFilter}
              onChange={(e) => {
                const v = e.target.value;
                setAssetFilter(v);
                if (hasSearched) {
                  loadData({ assetFilter: v });
                }
              }}
              className="w-full bg-transparent font-semibold text-slate-900 focus:outline-hidden"
            >
              <option value="ALL">전체 자산분류</option>
              {(data?.assetOptions ?? []).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          {/* 계정구분 */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <span className="font-bold text-slate-600 shrink-0">회계계정:</span>
            <select
              value={accFilter}
              onChange={(e) => {
                const v = e.target.value;
                setAccFilter(v);
                if (hasSearched) {
                  loadData({ accFilter: v });
                }
              }}
              className="w-full bg-transparent font-semibold text-slate-900 focus:outline-hidden"
            >
              <option value="ALL">전체 계정</option>
              {(data?.accOptions ?? []).map((acc) => (
                <option key={acc} value={acc}>
                  {acc}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 2행: 검색어 + ERP 합계 표시줄 (전체선택 / 원화금액계 / 원화부가세계 / 총액) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2 flex-1 min-w-[280px]">
            <button
              type="button"
              onClick={handleToggleSelectAll}
              className="h-8 px-3 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold text-slate-700 cursor-pointer shrink-0"
            >
              {selectedItemNos.size > 0 &&
              selectedItemNos.size === (data?.itemSummaries.length ?? 0)
                ? "전체해제"
                : "전체선택"}
            </button>

            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="품명, 품번(ItemNo), 규격, 거래처명, 거래처번호, 입고번호, 발주번호, 담당자 검색..."
                className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-300 text-xs focus:outline-hidden focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 h-8 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
              SP 조회
            </button>
          </div>

          {/* ERP 화면 상단과 동일한 원화금액계 / 원화부가세계 / 총액 박스 */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
              <span className="text-[11px] font-semibold text-slate-500">
                {selectedTotals.isFilteredBySelection ? "선택 원화금액계" : "원화금액계"}
              </span>
              <span className="font-mono font-extrabold text-slate-900">
                ₩{Math.round(selectedTotals.sumDomAmt).toLocaleString()}
              </span>
            </div>

            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
              <span className="text-[11px] font-semibold text-slate-500">
                {selectedTotals.isFilteredBySelection ? "선택 원화부가세계" : "원화부가세계"}
              </span>
              <span className="font-mono font-bold text-slate-700">
                ₩{Math.round(selectedTotals.sumDomVat).toLocaleString()}
              </span>
            </div>

            <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-1.5">
              <span className="text-[11px] font-bold text-indigo-700">
                {selectedTotals.isFilteredBySelection ? "선택 총액" : "총액"}
              </span>
              <span className="font-mono font-extrabold text-indigo-900">
                ₩{Math.round(selectedTotals.sumTotDomAmt).toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      </form>

      {/* 3. 서브 탭 전환 및 데이터 그리드 */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col flex-1">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveTab("DETAIL")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === "DETAIL"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              1. 구매외주 입고정산 건별 실적 ({data?.totals.rowCount ?? 0}건)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("SUMMARY")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === "SUMMARY"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Coins className="w-3.5 h-3.5" />
              2. 품목별 구매단가 집계 및 표준단가 비교 ({data?.totals.uniqueItemCount ?? 0}개 품목)
            </button>
          </div>

          <div className="text-[11px] text-slate-500">
            체크박스로 품목을 선택한 후 우측 상단{" "}
            <strong className="text-indigo-700">[선택 품목 표준원가 단가 반영]</strong>을 클릭하면{" "}
            <code>STDCOST_0001</code> 단가 마스터에 즉시 반영됩니다.
          </div>
        </div>

        {/* 탭 1: 건별 입고정산 실적 그리드 (ERP 화면과 동일한 컬럼 구조) */}
        {activeTab === "DETAIL" && (
          <div className="overflow-x-auto max-h-[620px]">
            <table className="w-full border-collapse text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-2.5 text-center">선택</th>
                  <th className="py-2.5 px-2.5 text-center">사업부문</th>
                  <th className="py-2.5 px-2.5">생산사업장</th>
                  <th className="py-2.5 px-3">거래처</th>
                  <th className="py-2.5 px-2.5">거래처번호</th>
                  <th className="py-2.5 px-2.5 text-center">입고일</th>
                  <th className="py-2.5 px-2.5">입고번호</th>
                  <th className="py-2.5 px-2.5 text-center">품목자산분류</th>
                  <th className="py-2.5 px-2.5">대분류</th>
                  <th className="py-2.5 px-2.5">중분류</th>
                  <th className="py-2.5 px-2.5">소분류</th>
                  <th className="py-2.5 px-2.5">계정</th>
                  <th className="py-2.5 px-3">품명</th>
                  <th className="py-2.5 px-2.5">품번</th>
                  <th className="py-2.5 px-3">규격</th>
                  <th className="py-2.5 px-2 text-center">단위</th>
                  <th className="py-2.5 px-2 text-center">통화</th>
                  <th className="py-2.5 px-3 text-right bg-amber-50/60 text-amber-900">
                    입고 원화단가
                  </th>
                  <th className="py-2.5 px-3 text-right">입고수량</th>
                  <th className="py-2.5 px-3 text-right">원화공급가액</th>
                  <th className="py-2.5 px-3 text-right">원화부가세</th>
                  <th className="py-2.5 px-3 text-right font-extrabold">합계총액</th>
                  <th className="py-2.5 px-3 text-right bg-indigo-50/60 text-indigo-900">
                    현행 표준단가
                  </th>
                  <th className="py-2.5 px-2.5">창고 / 담당자</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.rows ?? []).map((row) => {
                  const isChecked = selectedItemNos.has(row.itemNo);
                  return (
                    <tr
                      key={row.rowKey}
                      onClick={() => toggleItemNoSelection(row.itemNo)}
                      className={`cursor-pointer transition ${
                        isChecked
                          ? "bg-indigo-50/70 hover:bg-indigo-50"
                          : "hover:bg-slate-50/80"
                      }`}
                    >
                      <td
                        className="py-2 px-2.5 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleItemNoSelection(row.itemNo)}
                          className="size-3.5 accent-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-center text-slate-600">
                        {row.bizUnitName || "덕산"}
                      </td>
                      <td className="py-2 px-2.5 font-semibold text-slate-700">
                        {row.factUnitName}
                      </td>
                      <td className="py-2 px-3 font-bold text-slate-800">{row.custName}</td>
                      <td className="py-2 px-2.5 font-mono text-slate-500">{row.custNo}</td>
                      <td className="py-2 px-2.5 text-center font-mono text-slate-700">
                        {row.delvInDate}
                      </td>
                      <td className="py-2 px-2.5 font-mono text-slate-600">{row.delvInNo}</td>
                      <td className="py-2 px-2.5 text-center">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                          {row.assetName}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-slate-600">{row.itemLClassName}</td>
                      <td className="py-2 px-2.5 text-slate-600">{row.itemMClassName}</td>
                      <td className="py-2 px-2.5 text-slate-500">{row.itemSClassName}</td>
                      <td className="py-2 px-2.5 font-semibold text-slate-700">{row.accName}</td>
                      <td className="py-2 px-3 font-bold text-slate-900">{row.itemName}</td>
                      <td className="py-2 px-2.5 font-mono font-bold text-indigo-700">
                        {row.itemNo}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{row.spec}</td>
                      <td className="py-2 px-2 text-center font-mono text-slate-700">
                        {row.unitName}
                      </td>
                      <td className="py-2 px-2 text-center font-mono text-slate-600">
                        {row.currName}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-extrabold text-amber-800 bg-amber-50/30">
                        ₩{row.domPrice.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-slate-800">
                        {row.qty.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-800">
                        ₩{Math.round(row.domAmt).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-500">
                        ₩{Math.round(row.domVat).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                        ₩{Math.round(row.totDomAmt).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-mono bg-indigo-50/30">
                        {row.stdUnitPriceKrw !== null ? (
                          <span className="font-bold text-indigo-700">
                            ₩{row.stdUnitPriceKrw.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">미등록</span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-[11px] text-slate-500">
                        {row.whName} ({row.empName})
                      </td>
                    </tr>
                  );
                })}
                {!isLoading && (data?.rows ?? []).length === 0 && (
                  <tr>
                    <td colSpan={24} className="py-12 text-center text-slate-400">
                      {hasSearched
                        ? "해당 입고일 기간에 조회된 구매외주 입고정산 실적이 없습니다."
                        : "상단 입고일 기간 및 조회 조건을 설정한 후 [SP 조회] 버튼을 클릭하면 ERP 구매외주 입고정산 실적을 조회합니다."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* 탭 2: 품목별 구매단가 집계 및 표준원가 비교 그리드 */}
        {activeTab === "SUMMARY" && (
          <div className="overflow-x-auto max-h-[620px]">
            <table className="w-full border-collapse text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3 text-center">선택</th>
                  <th className="py-2.5 px-3">품번 (ItemNo)</th>
                  <th className="py-2.5 px-3">품명 / 규격</th>
                  <th className="py-2.5 px-2.5 text-center">자산 / 계정</th>
                  <th className="py-2.5 px-2 text-center">단위</th>
                  <th className="py-2.5 px-2.5 text-right">입고건수</th>
                  <th className="py-2.5 px-3 text-right">총 입고수량</th>
                  <th className="py-2.5 px-3 text-right">총 원화공급가액</th>
                  <th className="py-2.5 px-3 text-right bg-amber-50/60 text-amber-900">
                    가중평균 단가
                  </th>
                  <th className="py-2.5 px-3 text-right bg-emerald-50/60 text-emerald-900">
                    최근 입고단가
                  </th>
                  <th className="py-2.5 px-3 text-right">최저 ~ 최고단가</th>
                  <th className="py-2.5 px-3">최근 입고처 (입고일)</th>
                  <th className="py-2.5 px-3 text-right bg-indigo-50/60 text-indigo-900">
                    현행 표준단가
                  </th>
                  <th className="py-2.5 px-3 text-right">단가 차이 (실제 - 표준)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.itemSummaries ?? []).map((s) => {
                  const isChecked = selectedItemNos.has(s.itemNo);
                  const comparePrice =
                    priceBasis === "WEIGHTED_AVG" ? s.weightedAvgPriceKrw : s.latestPriceKrw;
                  const diff =
                    s.stdUnitPriceKrw !== null ? comparePrice - s.stdUnitPriceKrw : null;

                  return (
                    <tr
                      key={s.itemNo}
                      onClick={() => toggleItemNoSelection(s.itemNo)}
                      className={`cursor-pointer transition ${
                        isChecked
                          ? "bg-indigo-50/70 hover:bg-indigo-50"
                          : "hover:bg-slate-50/80"
                      }`}
                    >
                      <td
                        className="py-2.5 px-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleItemNoSelection(s.itemNo)}
                          className="size-3.5 accent-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-indigo-700">
                        {s.itemNo}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{s.itemName}</div>
                        <div className="text-[11px] text-slate-500">{s.spec || "-"}</div>
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                          {s.assetName} / {s.accName}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                        {s.unitName}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-slate-600">
                        {s.receiptCount}건
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800">
                        {s.totalQty.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                        ₩{Math.round(s.totalDomAmt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-extrabold text-amber-800 bg-amber-50/30">
                        ₩{s.weightedAvgPriceKrw.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-extrabold text-emerald-800 bg-emerald-50/30">
                        ₩{s.latestPriceKrw.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[11px] text-slate-500">
                        ₩{s.minPriceKrw.toLocaleString()} ~ ₩{s.maxPriceKrw.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-600">
                        <div className="font-semibold text-slate-800">{s.latestCustName}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {s.latestDelvInDate}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono bg-indigo-50/30">
                        {s.stdUnitPriceKrw !== null ? (
                          <span className="font-bold text-indigo-700">
                            ₩{s.stdUnitPriceKrw.toLocaleString()}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px]">
                            미등록
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {diff !== null ? (
                          <span
                            className={`font-bold ${
                              diff > 0
                                ? "text-rose-600"
                                : diff < 0
                                  ? "text-emerald-600"
                                  : "text-slate-600"
                            }`}
                          >
                            {diff > 0 ? "+" : ""}₩{Math.round(diff).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-[10px] text-indigo-600 font-semibold">
                            신규 등록 대상
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!isLoading && (data?.itemSummaries ?? []).length === 0 && (
                  <tr>
                    <td colSpan={14} className="py-12 text-center text-slate-400">
                      {hasSearched
                        ? "해당 입고일 기간에 집계된 품목별 구매단가 내역이 없습니다."
                        : "상단 입고일 기간 및 조회 조건을 설정한 후 [SP 조회] 버튼을 클릭하면 품목별 구매단가를 집계합니다."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

