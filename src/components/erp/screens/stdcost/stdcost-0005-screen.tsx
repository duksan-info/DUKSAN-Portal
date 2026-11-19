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
import {
  useAdaptiveViewport,
  AdaptiveFilterBar,
  AdaptiveSplitView,
  AdaptiveDataTable,
  type AdaptiveColumn,
} from "@/components/erp/adaptive";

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
  const { isMobile } = useAdaptiveViewport();
  const [mobileDetailOpen, setMobileDetailOpen] = useState<boolean>(false);
  const [data, setData] = useState<StdCost0005DataResponse | null>(null);
  const [versionCode, setVersionCode] = useState<string>("");
  const [keyword, setKeyword] = useState<string>("");
  const [smStatusFilter, setSmStatusFilter] = useState<"USE" | "DISCARD" | "ALL">("USE");
  const [assetFilter, setAssetFilter] = useState<string>("ALL");
  const [classLFilter, setClassLFilter] = useState<string>("ALL");
  const [hazardFilter, setHazardFilter] = useState<"ALL" | "TOXIC" | "DANGER" | "REGULATED">("ALL");
  const [stdCostRegFilter, setStdCostRegFilter] = useState<"ALL" | "REGISTERED" | "UNREGISTERED">("ALL");
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(100);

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

  const mobileItemColumns: AdaptiveColumn<ErpTdaItemDetailDTO>[] = [
    {
      key: "itemName",
      header: "품목명",
      mobileRole: "title",
      render: (item) => <span>{item.itemName}</span>,
    },
    {
      key: "itemNo",
      header: "품목번호 / 규격",
      mobileRole: "subtitle",
      render: (item) => (
        <span className="font-mono">
          {item.itemNo}
          {item.spec ? ` · ${item.spec}` : ""}
        </span>
      ),
    },
    {
      key: "assetBadge",
      header: "자산구분",
      mobileRole: "badge",
      render: (item) => {
        const stdTypeMeta = STD_TYPE_BADGE[item.mappedStdItemType] ?? STD_TYPE_BADGE.RAW;
        return (
          <span
            className={`inline-block px-1.5 py-0.5 rounded border text-[9px] font-bold ${stdTypeMeta.className}`}
          >
            {item.assetName}
          </span>
        );
      },
    },
    {
      key: "unit",
      header: "기준단위",
      mobileRole: "secondary",
      render: (item) => <span className="font-mono">{item.itemUnit}</span>,
    },
    {
      key: "stdReg",
      header: "표준원가 연동",
      mobileRole: "primary",
      render: (item) =>
        item.isRegisteredInStdCost ? (
          <span className="text-emerald-700 font-mono">
            등록{item.stdUnitPriceKrw !== null ? `(₩${item.stdUnitPriceKrw.toLocaleString()})` : ""}
          </span>
        ) : (
          <span className="text-slate-400">미등록</span>
        ),
    },
  ];

  return (
    <div
      className={`w-full max-w-none min-w-0 min-h-0 flex flex-col gap-1.5 p-2 bg-slate-50/60 ${
        isMobile ? "min-h-full" : "h-full overflow-hidden"
      } text-[11px]`}
    >
      {/* 토스트 알림 */}
      {toastMsg && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 bg-slate-900 text-white px-3.5 py-2 rounded-xl shadow-lg border border-slate-700 text-xs font-medium animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 1~3. 상단 헤더 및 검색 조건 (능동형 AdaptiveFilterBar) */}
      <AdaptiveFilterBar
        codeBadge="STDCOST_0005"
        title="ERP 품목 마스터 조회"
        summaryChips={[
          assetFilter === "ALL" ? "전체자산" : assetFilter,
          keyword ? `"${keyword}"` : "전체품목",
          `${(data?.totalMatched ?? 0).toLocaleString()}건`,
        ]}
        defaultMobileExpanded={!hasSearched}
        mobilePrimaryAction={
          <button
            type="button"
            onClick={() => handleSearchSubmit()}
            disabled={isLoading}
            className="h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            조회
          </button>
        }
        className="flex flex-col gap-1.5 shrink-0"
      >
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200/80 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase bg-indigo-50 text-indigo-700 border border-indigo-200 rounded">
            STDCOST_0005
          </span>
          <h1 className="text-[12px] font-bold text-slate-900 tracking-tight">
            ERP 품목 마스터 조회 (duksan_TDAItem)
          </h1>
          <div className="hidden xl:flex items-center gap-1.5 text-[10px] border-l border-slate-200 pl-2">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
              사용중 <strong>{(data?.summaryCounts.totalActive ?? 0).toLocaleString()}</strong>건
            </span>
            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700">
              제품 <strong>{(data?.summaryCounts.finCount ?? 0).toLocaleString()}</strong>
            </span>
            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">
              반제품 <strong>{(data?.summaryCounts.halfCount ?? 0).toLocaleString()}</strong>
            </span>
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">
              원/부자재 <strong>{(data?.summaryCounts.rawCount ?? 0).toLocaleString()}</strong> /{" "}
              <strong>{(data?.summaryCounts.subCount ?? 0).toLocaleString()}</strong>
            </span>
            <span className="rounded bg-indigo-100/80 px-1.5 py-0.5 text-indigo-900 font-semibold">
              표준원가 등록 <strong>{(data?.summaryCounts.stdCostRegisteredCount ?? 0).toLocaleString()}</strong>개
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* 연동할 표준원가 버전 선택 */}
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded px-2 py-0.5">
            <span className="text-[10px] font-semibold text-slate-500">연동 버전:</span>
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
              className="bg-transparent text-[11px] font-bold text-slate-900 focus:outline-hidden cursor-pointer pr-1"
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
            className="inline-flex h-6 items-center gap-1 px-2 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 transition cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? "animate-spin" : ""}`} />
            새로고침
          </button>

          <button
            type="button"
            onClick={handleBulkRegisterToStdCost}
            disabled={isPending || Object.keys(checkedMap).length === 0}
            className="inline-flex h-6 items-center gap-1 px-2.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shadow-2xs transition cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3 h-3" />
            선택 ({Object.keys(checkedMap).length}건) 표준원가 버전에 등록
          </button>
        </div>
      </div>

      {/* 3. 다중 필터 및 검색 바 (컴팩트 2행) */}
      <form
        onSubmit={handleSearchSubmit}
        className="shrink-0 bg-white rounded-xl border border-slate-200/80 px-3 py-2 shadow-2xs flex flex-col gap-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          {/* 자산구분 탭 */}
          <div className="inline-flex flex-wrap items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg">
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
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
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
          <div className="flex flex-wrap items-center gap-1.5">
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
              className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700"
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
              className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700"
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
              className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700"
            >
              <option value="ALL">화학규제: 전체</option>
              <option value="REGULATED">규제물질 해당</option>
              <option value="TOXIC">유독물질 (Y)</option>
              <option value="DANGER">위험물 (Y)</option>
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
              className="h-7 rounded-lg border border-indigo-200 bg-indigo-50/50 px-2 text-[11px] font-bold text-indigo-700"
            >
              <option value="ALL">표준원가 등록: 전체</option>
              <option value="REGISTERED">표준원가 등록됨</option>
              <option value="UNREGISTERED">표준원가 미등록</option>
            </select>
          </div>
        </div>

        {/* 키워드 검색 바 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
          <div className="flex items-center gap-1.5 flex-1 min-w-[260px]">
            <div className="relative flex-1">
              <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="품목번호(ItemNo), 품목명(ItemName), 규격(Spec), CAS No, 제조사(ItemMaker), 대표품목번호 검색..."
                className="w-full h-7 pl-7 pr-2.5 rounded-lg border border-slate-300 text-[11px] focus:outline-hidden focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              className="h-7 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] cursor-pointer"
            >
              검색 실행
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500">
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
              className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700"
            >
              <option value={50}>50개씩 보기</option>
              <option value={100}>100개씩 보기</option>
              <option value={200}>200개씩 보기</option>
            </select>
          </div>
        </div>
      </form>
      </AdaptiveFilterBar>

      {/* 4. 메인 영역: 능동형 AdaptiveSplitView (데스크톱 좌7:우5 분할 / 스마트폰 목록↔상세 전환) */}
      <AdaptiveSplitView
        hasActiveDetail={Boolean(isMobile && mobileDetailOpen && selectedItem)}
        onBackToMaster={() => setMobileDetailOpen(false)}
        detailTitle={
          selectedItem ? `${selectedItem.itemNo} · ${selectedItem.itemName}` : "품목 상세 명세"
        }
        desktopGridClassName="grid grid-cols-1 xl:grid-cols-12 gap-2.5 flex-1 min-h-0 min-w-0 overflow-hidden"
        masterDesktopClassName="xl:col-span-7 flex flex-col min-h-0 overflow-hidden"
        detailDesktopClassName="xl:col-span-5 flex flex-col min-h-0 overflow-hidden"
        master={
        <div className={`bg-white rounded-xl border border-slate-200/80 shadow-2xs flex flex-col ${isMobile ? "" : "h-full min-h-0 overflow-hidden"}`}>
          <div className="px-3 py-1.5 border-b border-slate-100 flex items-center justify-between">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-indigo-600" />
              ERP 품목 목록 (dbo.duksan_TDAItem)
            </div>

            {/* 페이지네이션 컨트롤 */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page <= 1 || isLoading}
                onClick={() => {
                  const prev = Math.max(page - 1, 1);
                  setPage(prev);
                  fetchItems({ page: prev });
                }}
                className="p-0.5 rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-bold text-slate-700 px-1.5">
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
                className="p-0.5 rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {isMobile ? (
            <AdaptiveDataTable
              data={data?.items ?? []}
              columns={mobileItemColumns}
              rowKey={(item) => String(item.itemSeq)}
              selectedKey={selectedItem ? String(selectedItem.itemSeq) : null}
              onRowClick={(item) => {
                setSelectedItem(item);
                setSinglePriceInput(item.stdUnitPriceKrw ?? 0);
                setMobileDetailOpen(true);
              }}
              emptyState={
                hasSearched
                  ? "검색 조건에 해당하는 ERP 품목이 없습니다."
                  : "상단 [조회] 버튼을 탭하면 ERP 품목 마스터(duksan_TDAItem)를 불러옵니다."
              }
            />
          ) : (
          <div className="overflow-y-auto overflow-x-hidden flex-1 min-h-0">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold sticky top-0 z-10">
                <tr>
                  <th className="py-1.5 px-1 text-center w-[32px]">선택</th>
                  <th className="py-1.5 px-2 w-[12%]">품목번호</th>
                  <th className="py-1.5 px-2 w-[26%]">품목명</th>
                  <th className="py-1.5 px-2 w-[18%]">규격</th>
                  <th className="py-1.5 px-1 text-center w-[9%]">자산구분</th>
                  <th className="py-1.5 px-1 text-center w-[6%]">단위</th>
                  <th className="py-1.5 px-2 w-[15%]">대분류 / 제조사</th>
                  <th className="py-1.5 px-2 text-center w-[11%]">표준원가 연동</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 leading-tight">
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
                        className="py-1 px-2 text-center"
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
                          className="size-3 accent-indigo-600 cursor-pointer disabled:opacity-30"
                        />
                      </td>
                      <td className="py-1 px-2 font-mono font-bold text-indigo-700">
                        {item.itemNo}
                      </td>
                      <td className="py-1 px-2 font-bold text-slate-900 max-w-[180px] truncate" title={item.itemName}>
                        {item.itemName}
                      </td>
                      <td className="py-1 px-2 text-slate-600 max-w-[140px] truncate" title={item.spec || undefined}>
                        {item.spec || "-"}
                      </td>
                      <td className="py-1 px-1.5 text-center">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded border text-[9px] font-bold ${stdTypeMeta.className}`}
                        >
                          {item.assetName}
                        </span>
                      </td>
                      <td className="py-1 px-1.5 text-center font-mono font-semibold text-slate-700">
                        {item.itemUnit}
                      </td>
                      <td className="py-1 px-2 text-[10px] text-slate-600 max-w-[130px] truncate">
                        <span className="font-semibold">{item.itemClassLName || "-"}</span>
                        {(item.itemMaker || item.casNo) && (
                          <span className="text-slate-400 ml-1">
                            ({item.itemMaker || item.casNo})
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-2 text-center">
                        {item.isRegisteredInStdCost ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold font-mono">
                            등록{item.stdUnitPriceKrw !== null ? `(₩${item.stdUnitPriceKrw.toLocaleString()})` : ""}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold">
                            미등록
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!isLoading && (data?.items ?? []).length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      {hasSearched
                        ? "검색 조건에 해당하는 ERP 품목이 없습니다."
                        : "상단 검색 조건을 설정한 후 [검색 실행] 버튼을 클릭하면 ERP 품목 마스터(duksan_TDAItem)를 조회합니다."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          )}
        </div>
        }
        detail={
        <div className={`bg-white rounded-xl border border-slate-200/80 shadow-2xs flex flex-col ${isMobile ? "" : "h-full min-h-0 overflow-hidden"}`}>
          <div className="px-3 py-1.5 border-b border-slate-100 flex items-center justify-between">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <FileSearch className="w-3.5 h-3.5 text-emerald-600" />
              ERP 품목 상세 명세서 (duksan_TDAItem)
            </div>
            {selectedItem && (
              <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[11px] font-extrabold">
                {selectedItem.itemNo}
              </span>
            )}
          </div>

          {selectedItem ? (
            <div className="p-3 flex flex-col gap-2.5 overflow-y-auto overflow-x-hidden flex-1 min-h-0">
              {/* 상단 다크 요약 배너 */}
              <div className="bg-slate-900 text-white p-3 rounded-xl flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 text-[10px] font-bold">
                      {selectedItem.assetName} (AssetSeq: {selectedItem.assetSeq})
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/30 text-emerald-200 text-[10px] font-bold">
                      {selectedItem.smStatusName}
                    </span>
                  </div>
                  <div className="text-sm font-extrabold mt-1">
                    {selectedItem.itemName}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    규격: {selectedItem.spec || "-"} | 기준단위: {selectedItem.itemUnit}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] text-slate-400">ItemSeq</div>
                  <div className="text-xs font-mono font-bold text-amber-300">
                    #{selectedItem.itemSeq}
                  </div>
                </div>
              </div>

              {/* 섹션 1: 분류 및 제조/조달 정보 */}
              <div className="border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
                  <Layers className="w-3 h-3 text-indigo-600" />
                  1. 품목 분류 및 제조·조달 기준정보
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="bg-slate-50 px-2 py-1.5 rounded-lg">
                    <div className="text-[10px] text-slate-400">대 / 중 / 소분류</div>
                    <div className="font-bold text-slate-800">
                      {[
                        selectedItem.itemClassLName,
                        selectedItem.itemClassMName,
                        selectedItem.itemClassSName,
                      ]
                        .filter(Boolean)
                        .join(" > ") || "-"}
                    </div>
                  </div>
                  <div className="bg-slate-50 px-2 py-1.5 rounded-lg">
                    <div className="text-[10px] text-slate-400">등급(Grade) / 제조사(Maker)</div>
                    <div className="font-bold text-slate-800">
                      {selectedItem.itemGrade || "-"} / {selectedItem.itemMaker || "-"}
                    </div>
                  </div>
                  <div className="bg-slate-50 px-2 py-1.5 rounded-lg">
                    <div className="text-[10px] text-slate-400">대표품목 (Major Item)</div>
                    <div className="font-bold text-slate-800">
                      {selectedItem.itemMajorItemNo
                        ? `[${selectedItem.itemMajorItemNo}] ${selectedItem.itemMajorItemName || ""}`
                        : "-"}
                    </div>
                  </div>
                  <div className="bg-slate-50 px-2 py-1.5 rounded-lg">
                    <div className="text-[10px] text-slate-400">재고관리 구분</div>
                    <div className="font-bold text-slate-800">
                      {selectedItem.itemStockKind || "일반 재고관리"}
                    </div>
                  </div>
                </div>
              </div>

              {/* 섹션 2: 물성 · 용량 · 포장 사양 */}
              <div className="border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
                  <FlaskConical className="w-3 h-3 text-emerald-600" />
                  2. 물성 · 중량 · 포장 사양
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  <div className="bg-slate-50 px-2 py-1.5 rounded-lg">
                    <div className="text-[10px] text-slate-400">성상 / 비중</div>
                    <div className="font-bold text-slate-800">
                      {selectedItem.itemStateOfMatter || "-"} /{" "}
                      {selectedItem.itemSpecificGravity || "-"}
                    </div>
                  </div>
                  <div className="bg-slate-50 px-2 py-1.5 rounded-lg">
                    <div className="text-[10px] text-slate-400">중량(KG) / 부피(L)</div>
                    <div className="font-bold text-slate-800">
                      {selectedItem.itemWeightKg} kg / {selectedItem.itemVolumeL} L
                    </div>
                  </div>
                  <div className="bg-slate-50 px-2 py-1.5 rounded-lg">
                    <div className="text-[10px] text-slate-400">포장단위 / 형태</div>
                    <div className="font-bold text-slate-800">
                      {selectedItem.itemPackUnit || "-"} / {selectedItem.itemPackKind || "-"}
                    </div>
                  </div>
                </div>
              </div>

              {/* 섹션 3: MSDS 및 화학물질 규제 정보 */}
              <div className="border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-800 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3 text-rose-600" />
                    3. CAS No · MSDS 및 화학물질 규제 정보
                  </span>
                  <span className="font-mono text-[10px] font-bold text-indigo-700">
                    CAS: {selectedItem.casNo || "미등록"}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 bg-slate-50 px-2 py-1 rounded-lg">
                  <strong>MSDS 위험물 분류:</strong> {selectedItem.msdsDangerClass || "해당없음"}
                </div>
                <div className="flex flex-wrap gap-1 pt-0.5">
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
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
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
              <div className="border border-indigo-200 bg-indigo-50/50 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-indigo-950 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-indigo-600" />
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
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center gap-1 flex-1 bg-white border border-indigo-200 rounded-lg px-2 py-1">
                      <span className="text-[10px] font-semibold text-slate-500">
                        초기 표준단가(원):
                      </span>
                      <input
                        type="number"
                        min="0"
                        value={singlePriceInput}
                        onChange={(e) => setSinglePriceInput(Number(e.target.value))}
                        className="w-full text-right font-mono font-bold text-[11px] focus:outline-hidden"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleSingleRegisterToStdCost(selectedItem)}
                      className="h-7 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] cursor-pointer shrink-0"
                    >
                      현재 버전에 즉시 등록
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-slate-400">
              좌측 목록에서 ERP 품목을 선택하면 상세 정보가 표시됩니다.
            </div>
          )}
        </div>
        }
      />
    </div>
  );
}

