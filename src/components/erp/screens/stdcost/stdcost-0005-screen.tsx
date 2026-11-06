"use client";

import React, { useCallback, useEffect, useState, useTransition } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileSearch,
  Filter,
  FlaskConical,
  Layers,
  Package,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  getStdCost0005Data,
  type ErpTdaItemDetailDTO,
  type StdCost0005DataResponse,
} from "@/app/actions/stdcost/stdcost-0005";
import { importErpTdaItemsToVersion } from "@/app/actions/stdcost/stdcost-0001";

const STD_TYPE_BADGE: Record<string, { label: string; className: string }> = {
  FIN: {
    label: "완제품(FIN)",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  HALF: {
    label: "반제품(HALF)",
    className: "bg-amber-50 text-amber-700 border-amber-200",
  },
  RAW: {
    label: "원재료(RAW)",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  SUB: {
    label: "부재료(SUB)",
    className: "bg-teal-50 text-teal-700 border-teal-200",
  },
};

export function Stdcost0005Screen() {
  const [data, setData] = useState<StdCost0005DataResponse | null>(null);
  const [versionCode, setVersionCode] = useState<string>("");
  const [keyword, setKeyword] = useState<string>("");
  const [smStatusFilter, setSmStatusFilter] = useState<"USE" | "DISCARD" | "ALL">("USE");
  const [assetFilter, setAssetFilter] = useState<string>("ALL");
  const [classLFilter, setClassLFilter] = useState<string>("ALL");
  const [hazardFilter, setHazardFilter] = useState<"ALL" | "TOXIC" | "DANGER" | "REGULATED">("ALL");
  const [stdCostRegFilter, setStdCostRegFilter] = useState<"ALL" | "REGISTERED" | "UNREGISTERED">("ALL");
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);

  const [selectedItem, setSelectedItem] = useState<ErpTdaItemDetailDTO | null>(null);
  const [checkedMap, setCheckedMap] = useState<Record<string, ErpTdaItemDetailDTO>>({});
  const [singlePriceInput, setSinglePriceInput] = useState<number>(0);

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

  const fetchItems = useCallback(
    async (override?: {
      versionCode?: string;
      keyword?: string;
      smStatusFilter?: "USE" | "DISCARD" | "ALL";
      assetFilter?: string;
      classLFilter?: string;
      hazardFilter?: "ALL" | "TOXIC" | "DANGER" | "REGULATED";
      stdCostRegFilter?: "ALL" | "REGISTERED" | "UNREGISTERED";
      page?: number;
      pageSize?: number;
    }) => {
      setHasSearched(true);
      setIsLoading(true);
      try {
        const res = await getStdCost0005Data({
          versionCode: override?.versionCode ?? (versionCode || undefined),
          keyword: override?.keyword ?? keyword,
          smStatusFilter: override?.smStatusFilter ?? smStatusFilter,
          assetFilter: override?.assetFilter ?? assetFilter,
          classLFilter: override?.classLFilter ?? classLFilter,
          hazardFilter: override?.hazardFilter ?? hazardFilter,
          stdCostRegFilter: override?.stdCostRegFilter ?? stdCostRegFilter,
          page: override?.page ?? page,
          pageSize: override?.pageSize ?? pageSize,
        });
        setData(res);
        if (res.activeVersion && !versionCode) {
          setVersionCode(res.activeVersion.versionCode);
        }
        if (res.items.length > 0) {
          setSelectedItem((prev) => {
            if (prev) {
              const updated = res.items.find((i) => i.itemSeq === prev.itemSeq);
              if (updated) return updated;
            }
            return res.items[0];
          });
        } else {
          setSelectedItem(null);
        }
      } catch (err) {
        console.error("Failed to load STDCOST_0005 data:", err);
      } finally {
        setIsLoading(false);
      }
    },
    [
      versionCode,
      keyword,
      smStatusFilter,
      assetFilter,
      classLFilter,
      hazardFilter,
      stdCostRegFilter,
      page,
      pageSize,
    ]
  );

  // 화면 오픈 시에는 ERP 품목 조회(duksan_TDAItem)를 실행하지 않고 표준원가 버전 목록만 가볍게 로드
  useEffect(() => {
    let mounted = true;
    getStdCost0005Data({ metaOnly: true })
      .then((res) => {
        if (!mounted) return;
        setData(res);
        if (res.activeVersion) {
          setVersionCode(res.activeVersion.versionCode);
        }
      })
      .catch((err) => console.error("Failed to load STDCOST_0005 meta:", err));
    return () => {
      mounted = false;
    };
  }, []);

  const handleSearchSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setPage(1);
    fetchItems({ page: 1 });
  };

  const toggleCheckItem = (item: ErpTdaItemDetailDTO) => {
    if (item.isRegisteredInStdCost) return;
    setCheckedMap((prev) => {
      const next = { ...prev };
      if (next[item.itemNo]) {
        delete next[item.itemNo];
      } else {
        next[item.itemNo] = item;
      }
      return next;
    });
  };

  const handleBulkRegisterToStdCost = () => {
    const activeVer = data?.activeVersion?.versionCode || versionCode;
    if (!activeVer) return;
    const list = Object.values(checkedMap);
    if (list.length === 0) {
      alert("표준원가 버전에 등록할 ERP 품목을 먼저 체크해 주세요.");
      return;
    }

    startTransition(async () => {
      const res = await importErpTdaItemsToVersion({
        versionCode: activeVer,
        items: list.map((it) => ({
          itemNo: it.itemNo,
          itemName: it.itemName,
          mappedItemType: it.mappedStdItemType,
          spec: it.spec,
          itemUnit: it.itemUnit,
          itemMaker: it.itemMaker,
          casNo: it.casNo,
          itemClassLName: it.itemClassLName,
          stdUnitPriceKrw: 0,
        })),
      });

      if (!res.success) {
        alert(res.error || "표준원가 버전 등록 실패");
        return;
      }

      setCheckedMap({});
      showToast(
        `✅ 선택한 ERP 품목 ${res.importedCount}건이 [${activeVer}] 표준원가 버전에 등록되었습니다.`
      );
      await fetchItems();
    });
  };

  const handleSingleRegisterToStdCost = (item: ErpTdaItemDetailDTO) => {
    const activeVer = data?.activeVersion?.versionCode || versionCode;
    if (!activeVer) return;

    startTransition(async () => {
      const res = await importErpTdaItemsToVersion({
        versionCode: activeVer,
        items: [
          {
            itemNo: item.itemNo,
            itemName: item.itemName,
            mappedItemType: item.mappedStdItemType,
            spec: item.spec,
            itemUnit: item.itemUnit,
            itemMaker: item.itemMaker,
            casNo: item.casNo,
            itemClassLName: item.itemClassLName,
            stdUnitPriceKrw: singlePriceInput || 0,
          },
        ],
      });

      if (!res.success) {
        alert(res.error || "등록 실패");
        return;
      }

      showToast(
        `✅ [${item.itemNo}] '${item.itemName}' 품목이 [${activeVer}] 표준원가 버전에 등록되었습니다.`
      );
      await fetchItems();
    });
  };

  const totalPages = Math.max(
    Math.ceil((data?.totalMatched || 0) / (data?.pageSize || pageSize)),
    1
  );

  return (
    <div className="flex flex-col gap-5 p-6 bg-slate-50/60 min-h-full text-xs">
      {/* 토스트 알림 */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 text-sm font-medium animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 1. 상단 헤더 및 표준원가 버전 연동 컨트롤 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 text-[11px] font-bold tracking-wider uppercase bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md">
              STDCOST_0005
            </span>
            <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md flex items-center gap-1">
              <Database className="w-3 h-3" />
              ERP View: dbo.duksan_TDAItem
            </span>
          </div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight mt-0.5">
            ERP 품목 마스터 조회 (duksan_TDAItem)
          </h1>
          <p className="text-xs text-slate-500">
            ERP 기간계의 품목 마스터 뷰(자산구분, 규격, 물성, 대표품목, MSDS/화학물질 규제정보)를 실시간 조회하고 표준원가 버전으로 연동합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* 연동할 표준원가 버전 선택 */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <span className="text-xs font-semibold text-slate-500">연동 표준원가 버전</span>
            <select
              value={versionCode}
              onChange={(e) => {
                const nextVer = e.target.value;
                setVersionCode(nextVer);
                if (hasSearched) {
                  fetchItems({ versionCode: nextVer, page: 1 });
                } else {
                  getStdCost0005Data({ versionCode: nextVer, metaOnly: true })
                    .then((res) => setData(res))
                    .catch((err) => console.error("Failed to refresh STDCOST_0005 meta:", err));
                }
              }}
              disabled={isLoading || isPending}
              className="bg-transparent text-xs font-bold text-slate-900 focus:outline-hidden cursor-pointer pr-1"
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
            onClick={() => fetchItems()}
            disabled={isLoading || isPending}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            새로고침
          </button>

          <button
            type="button"
            onClick={handleBulkRegisterToStdCost}
            disabled={isPending || Object.keys(checkedMap).length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            선택 품목 ({Object.keys(checkedMap).length}건) 표준원가 버전에 등록
          </button>
        </div>
      </div>

      {/* 2. 상단 5개 요약 KPI 카드 */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">ERP 사용중 전체 품목</div>
          <div className="text-lg font-extrabold text-slate-900 mt-1">
            {(data?.summaryCounts.totalActive ?? 0).toLocaleString()}
            <span className="text-xs font-normal text-slate-500 ml-1">건</span>
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">SMStatus = 2001001 기준</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">제품 (AssetSeq=2)</div>
          <div className="text-lg font-extrabold text-indigo-700 mt-1">
            {(data?.summaryCounts.finCount ?? 0).toLocaleString()}
            <span className="text-xs font-normal text-slate-500 ml-1">건</span>
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            상품 {(data?.summaryCounts.goodsCount ?? 0).toLocaleString()}건 별도
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">반제품 (AssetSeq=4)</div>
          <div className="text-lg font-extrabold text-amber-600 mt-1">
            {(data?.summaryCounts.halfCount ?? 0).toLocaleString()}
            <span className="text-xs font-normal text-slate-500 ml-1">건</span>
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">중간체 / 공정 반제품</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">원자재 / 부자재</div>
          <div className="text-lg font-extrabold text-emerald-700 mt-1">
            {(data?.summaryCounts.rawCount ?? 0).toLocaleString()}
            <span className="text-xs font-normal text-slate-500 ml-1">
              / {(data?.summaryCounts.subCount ?? 0).toLocaleString()}건
            </span>
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">원재료(RAW) 및 부자재(SUB)</div>
        </div>

        <div className="bg-white rounded-2xl border border-indigo-200 bg-indigo-50/30 p-3.5 shadow-xs">
          <div className="text-[11px] font-bold text-indigo-700">
            현재 표준원가 버전 등록 품목
          </div>
          <div className="text-lg font-extrabold text-indigo-900 mt-1">
            {(data?.summaryCounts.stdCostRegisteredCount ?? 0).toLocaleString()}
            <span className="text-xs font-normal text-indigo-600 ml-1">개 품목</span>
          </div>
          <div className="text-[10px] text-indigo-600/80 mt-0.5">
            버전: {data?.activeVersion?.versionCode || versionCode}
          </div>
        </div>
      </div>

      {/* 3. 다중 필터 및 검색 바 */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* 자산구분 탭 */}
          <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {[
              { code: "ALL", label: "전체 자산" },
              { code: "FIN", label: "제품 (FIN)" },
              { code: "HALF", label: "반제품 (HALF)" },
              { code: "RAW", label: "원자재 (RAW)" },
              { code: "SUB", label: "부자재/용기 (SUB)" },
              { code: "GOODS", label: "상품" },
            ].map((tab) => (
              <button
                key={tab.code}
                type="button"
                onClick={() => {
                  setAssetFilter(tab.code);
                  setPage(1);
                  if (hasSearched) {
                    fetchItems({ assetFilter: tab.code, page: 1 });
                  }
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  assetFilter === tab.code
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* 세부 셀렉트 필터들 */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={classLFilter}
              onChange={(e) => {
                const v = e.target.value;
                setClassLFilter(v);
                setPage(1);
                if (hasSearched) {
                  fetchItems({ classLFilter: v, page: 1 });
                }
              }}
              className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700"
            >
              <option value="ALL">대분류: 전체</option>
              {(data?.classLOptions ?? []).map((cls) => (
                <option key={cls} value={cls}>
                  대분류: {cls}
                </option>
              ))}
            </select>

            <select
              value={smStatusFilter}
              onChange={(e) => {
                const v = e.target.value as "USE" | "DISCARD" | "ALL";
                setSmStatusFilter(v);
                setPage(1);
                if (hasSearched) {
                  fetchItems({ smStatusFilter: v, page: 1 });
                }
              }}
              className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700"
            >
              <option value="USE">상태: 사용중만</option>
              <option value="DISCARD">상태: 폐기/임시</option>
              <option value="ALL">상태: 전체</option>
            </select>

            <select
              value={hazardFilter}
              onChange={(e) => {
                const v = e.target.value as "ALL" | "TOXIC" | "DANGER" | "REGULATED";
                setHazardFilter(v);
                setPage(1);
                if (hasSearched) {
                  fetchItems({ hazardFilter: v, page: 1 });
                }
              }}
              className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700"
            >
              <option value="ALL">화학물질 규제: 전체</option>
              <option value="REGULATED">규제물질 해당 (전체)</option>
              <option value="TOXIC">유독물질 (ItemToxicYN=Y)</option>
              <option value="DANGER">위험물 (ItemDangerYN=Y)</option>
            </select>

            <select
              value={stdCostRegFilter}
              onChange={(e) => {
                const v = e.target.value as "ALL" | "REGISTERED" | "UNREGISTERED";
                setStdCostRegFilter(v);
                setPage(1);
                if (hasSearched) {
                  fetchItems({ stdCostRegFilter: v, page: 1 });
                }
              }}
              className="h-8 rounded-lg border border-indigo-200 bg-indigo-50/50 px-2.5 text-xs font-bold text-indigo-700"
            >
              <option value="ALL">표준원가 등록여부: 전체</option>
              <option value="REGISTERED">표준원가 등록됨</option>
              <option value="UNREGISTERED">표준원가 미등록</option>
            </select>
          </div>
        </div>

        {/* 키워드 검색 바 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2 flex-1 min-w-[280px]">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="품목번호(ItemNo), 품목명(ItemName), 규격(Spec), CAS No, 제조사(ItemMaker), 대표품목번호 검색..."
                className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-300 text-xs focus:outline-hidden focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              className="h-8 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
            >
              검색 실행
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>
              검색 결과:{" "}
              <strong className="text-slate-900 font-extrabold">
                {(data?.totalMatched ?? 0).toLocaleString()}
              </strong>
              건
            </span>
            <select
              value={pageSize}
              onChange={(e) => {
                const nextSize = Number(e.target.value);
                setPageSize(nextSize);
                setPage(1);
                if (hasSearched) {
                  fetchItems({ pageSize: nextSize, page: 1 });
                }
              }}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700"
            >
              <option value={50}>50개씩 보기</option>
              <option value={100}>100개씩 보기</option>
              <option value={200}>200개씩 보기</option>
            </select>
          </div>
        </div>
      </form>

      {/* 4. 메인 영역: 좌측 ERP 품목 그리드 (7 cols) + 우측 선택 품목 상세 명세서 (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* 좌측: ERP 품목 목록 그리드 */}
        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Package className="w-4 h-4 text-indigo-600" />
              ERP 품목 목록 (dbo.duksan_TDAItem)
            </div>

            {/* 페이지네이션 컨트롤 */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1 || isLoading}
                onClick={() => {
                  const prev = Math.max(page - 1, 1);
                  setPage(prev);
                  fetchItems({ page: prev });
                }}
                className="p-1 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-bold text-slate-700 px-2">
                {page} / {totalPages} 페이지
              </span>
              <button
                type="button"
                disabled={page >= totalPages || isLoading}
                onClick={() => {
                  const next = Math.min(page + 1, totalPages);
                  setPage(next);
                  fetchItems({ page: next });
                }}
                className="p-1 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto flex-1 max-h-[640px]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3 text-center w-10">선택</th>
                  <th className="py-2.5 px-2.5">품목번호</th>
                  <th className="py-2.5 px-3">품목명 / 규격</th>
                  <th className="py-2.5 px-2.5 text-center">자산구분</th>
                  <th className="py-2.5 px-2 text-center">단위</th>
                  <th className="py-2.5 px-2.5">분류 / 제조사</th>
                  <th className="py-2.5 px-2.5 text-center">표준원가 연동</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((item) => {
                  const isSelected = selectedItem?.itemSeq === item.itemSeq;
                  const isChecked = Boolean(checkedMap[item.itemNo]);
                  const stdTypeMeta = STD_TYPE_BADGE[item.mappedStdItemType] ?? STD_TYPE_BADGE.RAW;

                  return (
                    <tr
                      key={item.itemSeq}
                      onClick={() => {
                        setSelectedItem(item);
                        setSinglePriceInput(item.stdUnitPriceKrw ?? 0);
                      }}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? "bg-indigo-50/80 hover:bg-indigo-50"
                          : "hover:bg-slate-50/80"
                      }`}
                    >
                      <td
                        className="py-2.5 px-3 text-center"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCheckItem(item);
                        }}
                      >
                        <input
                          type="checkbox"
                          disabled={item.isRegisteredInStdCost}
                          checked={isChecked}
                          onChange={() => toggleCheckItem(item)}
                          className="size-3.5 accent-indigo-600 cursor-pointer disabled:opacity-30"
                        />
                      </td>
                      <td className="py-2.5 px-2.5 font-mono font-bold text-indigo-700">
                        <div>{item.itemNo}</div>
                        <div className="text-[10px] text-slate-400">#{item.itemSeq}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{item.itemName}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[230px]">
                          {item.spec || "-"}
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        <div className="font-bold text-slate-700 text-[11px]">{item.assetName}</div>
                        <span
                          className={`inline-block mt-0.5 px-1.5 py-0.5 rounded border text-[9px] font-bold ${stdTypeMeta.className}`}
                        >
                          {stdTypeMeta.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono font-semibold text-slate-700">
                        {item.itemUnit}
                      </td>
                      <td className="py-2.5 px-2.5 text-[11px] text-slate-600">
                        <div className="font-semibold">{item.itemClassLName || "-"}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[110px]">
                          {item.itemMaker || item.casNo || "-"}
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        {item.isRegisteredInStdCost ? (
                          <div>
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              등록됨
                            </span>
                            {item.stdUnitPriceKrw !== null && (
                              <div className="text-[10px] font-mono font-bold text-slate-700 mt-0.5">
                                ₩{item.stdUnitPriceKrw.toLocaleString()}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold">
                            미등록
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!isLoading && (data?.items ?? []).length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      {hasSearched
                        ? "검색 조건에 해당하는 ERP 품목이 없습니다."
                        : "상단 검색 조건을 설정한 후 [검색 실행] 버튼을 클릭하면 ERP 품목 마스터(duksan_TDAItem)를 조회합니다."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 우측: 선택된 ERP 품목 상세 명세서 (duksan_TDAItem 전 컬럼 상세) */}
        <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <FileSearch className="w-4 h-4 text-emerald-600" />
              ERP 품목 상세 명세서 (duksan_TDAItem)
            </div>
            {selectedItem && (
              <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-xs font-extrabold">
                {selectedItem.itemNo}
              </span>
            )}
          </div>

          {selectedItem ? (
            <div className="p-4 flex flex-col gap-4 overflow-y-auto flex-1">
              {/* 상단 다크 요약 배너 */}
              <div className="bg-slate-900 text-white p-4 rounded-xl flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 text-[10px] font-bold">
                      {selectedItem.assetName} (AssetSeq: {selectedItem.assetSeq})
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/30 text-emerald-200 text-[10px] font-bold">
                      {selectedItem.smStatusName}
                    </span>
                  </div>
                  <div className="text-base font-extrabold mt-1.5">
                    {selectedItem.itemName}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    규격: {selectedItem.spec || "-"} | 기준단위: {selectedItem.itemUnit}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] text-slate-400">품목내부코드(ItemSeq)</div>
                  <div className="text-sm font-mono font-bold text-amber-300">
                    #{selectedItem.itemSeq}
                  </div>
                </div>
              </div>

              {/* 섹션 1: 분류 및 제조/조달 정보 */}
              <div className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-indigo-600" />
                  1. 품목 분류 및 제조·조달 기준정보
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="bg-slate-50 p-2 rounded-lg">
                    <div className="text-slate-400">대 / 중 / 소분류</div>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {[
                        selectedItem.itemClassLName,
                        selectedItem.itemClassMName,
                        selectedItem.itemClassSName,
                      ]
                        .filter(Boolean)
                        .join(" > ") || "-"}
                    </div>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-lg">
                    <div className="text-slate-400">등급(Grade) / 제조사(Maker)</div>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {selectedItem.itemGrade || "-"} / {selectedItem.itemMaker || "-"}
                    </div>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-lg">
                    <div className="text-slate-400">대표품목 (Major Item)</div>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {selectedItem.itemMajorItemNo
                        ? `[${selectedItem.itemMajorItemNo}] ${selectedItem.itemMajorItemName || ""}`
                        : "-"}
                    </div>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-lg">
                    <div className="text-slate-400">재고관리 구분</div>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {selectedItem.itemStockKind || "일반 재고관리"}
                    </div>
                  </div>
                </div>
              </div>

              {/* 섹션 2: 물성 · 용량 · 포장 사양 */}
              <div className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <FlaskConical className="w-3.5 h-3.5 text-emerald-600" />
                  2. 물성 · 중량 · 포장 사양
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div className="bg-slate-50 p-2 rounded-lg">
                    <div className="text-slate-400">성상 / 비중</div>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {selectedItem.itemStateOfMatter || "-"} /{" "}
                      {selectedItem.itemSpecificGravity || "-"}
                    </div>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-lg">
                    <div className="text-slate-400">중량(KG) / 부피(L)</div>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {selectedItem.itemWeightKg} kg / {selectedItem.itemVolumeL} L
                    </div>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-lg">
                    <div className="text-slate-400">포장단위 / 형태</div>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {selectedItem.itemPackUnit || "-"} / {selectedItem.itemPackKind || "-"}
                    </div>
                  </div>
                </div>
              </div>

              {/* 섹션 3: MSDS 및 화학물질 규제 정보 */}
              <div className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-800 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                    3. CAS No · MSDS 및 화학물질 규제 정보
                  </span>
                  <span className="font-mono text-[11px] font-bold text-indigo-700">
                    CAS: {selectedItem.casNo || "미등록"}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded-lg">
                  <strong>MSDS 위험물 분류:</strong> {selectedItem.msdsDangerClass || "해당없음"}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    { label: "유독물질", yn: selectedItem.itemToxicYN },
                    { label: "위험물", yn: selectedItem.itemDangerYN },
                    { label: "제한물질", yn: selectedItem.itemRestrictYN },
                    { label: "금지물질", yn: selectedItem.itemBanYN },
                    { label: "허가물질", yn: selectedItem.itemPermissonYN },
                    { label: "사고대비물질", yn: selectedItem.itemAccidentYN },
                    { label: "마약류", yn: selectedItem.itemDrug1YN },
                    { label: "전략물자", yn: selectedItem.itemStrategyYN },
                    { label: "특별관리물질", yn: selectedItem.itemSpecialYN },
                  ].map((reg) => (
                    <span
                      key={reg.label}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                        reg.yn === "Y"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-slate-50 text-slate-400 border-slate-200"
                      }`}
                    >
                      {reg.label}: {reg.yn}
                    </span>
                  ))}
                </div>
              </div>

              {/* 섹션 4: 표준원가 버전 즉시 연동 액션 카드 */}
              <div className="border border-indigo-200 bg-indigo-50/50 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                    표준원가 버전 ({data?.activeVersion?.versionCode || versionCode}) 연동 상태
                  </span>
                  {selectedItem.isRegisteredInStdCost ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                      등록 완료 (₩{(selectedItem.stdUnitPriceKrw ?? 0).toLocaleString()})
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                      미등록 품목
                    </span>
                  )}
                </div>

                {!selectedItem.isRegisteredInStdCost && (
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5 flex-1 bg-white border border-indigo-200 rounded-lg px-2.5 py-1">
                      <span className="text-[11px] font-semibold text-slate-500">
                        초기 표준단가(원):
                      </span>
                      <input
                        type="number"
                        min="0"
                        value={singlePriceInput}
                        onChange={(e) => setSinglePriceInput(Number(e.target.value))}
                        className="w-full text-right font-mono font-bold text-xs focus:outline-hidden"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleSingleRegisterToStdCost(selectedItem)}
                      className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer shrink-0"
                    >
                      현재 버전에 즉시 등록
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-10 text-center text-slate-400">
              좌측 목록에서 ERP 품목을 선택하면 상세 정보가 표시됩니다.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

