"use client";

import React, { useState, useEffect, useTransition } from "react";
import {
  Search,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ArrowUpRight,
  FolderTree,
  Package,
  CircleDot,
  ChevronDown,
  ChevronRight,
  Layers,
} from "lucide-react";
import {
  getStdCost0012Data,
  applyReverseBomToStdCostVersion,
  type StdCost0012PageData,
  type ErpReverseBomRow,
} from "@/app/actions/stdcost/stdcost-0012";

function fmtInt(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return Math.round(Number(n)).toLocaleString("ko-KR");
}

function fmtQty(n: number | null | undefined, digits = 4): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return Number(n).toLocaleString("ko-KR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function Stdcost0012Screen() {
  const [data, setData] = useState<StdCost0012PageData | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [isPending, startTransition] = useTransition();

  // 조회조건 (ERP _SPDReversBOMQuery 파라미터와 1:1 매핑)
  const [versionCode, setVersionCode] = useState<string>("2026-H1-STD");
  const [itemSeq, setItemSeq] = useState<number>(34342);
  const [itemName, setItemName] = useState<string>("Boric acid");
  const [itemNo, setItemNo] = useState<string>("1835");
  const [itemBomRev, setItemBomRev] = useState<string>("00");
  const [stdQty, setStdQty] = useState<number>(0);
  const [hideDiscontinued, setHideDiscontinued] = useState<boolean>(false);

  // 트리 확대/축소 및 선택 상태
  const [isTreeExpanded, setIsTreeExpanded] = useState<boolean>(true);
  const [selectedRowKey, setSelectedRowKey] = useState<string>("");
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(new Set());

  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  // 초기 진입 시 메타 정보만 로드 (자동 조회 방지)
  useEffect(() => {
    let mounted = true;
    getStdCost0012Data({ metaOnly: true })
      .then((res) => {
        if (!mounted) return;
        setData(res);
        if (res.selectedVersionCode) setVersionCode(res.selectedVersionCode);
      })
      .catch((err) => {
        if (!mounted) return;
        showToast(
          "error",
          err instanceof Error
            ? err.message
            : "초기 설정 로드 중 오류가 발생했습니다."
        );
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSearch = (overrideParams?: {
    itemSeq?: number;
    itemNo?: string;
    itemName?: string;
  }) => {
    const targetSeq = overrideParams?.itemSeq ?? itemSeq;
    const targetNo = overrideParams?.itemNo ?? itemNo;
    const targetName = overrideParams?.itemName ?? itemName;

    startTransition(async () => {
      try {
        const res = await getStdCost0012Data({
          versionCode,
          itemSeq: targetSeq,
          itemNo: targetNo,
          itemName: targetName,
          itemBomRev,
          stdQty,
          hideDiscontinued,
          metaOnly: false,
        });
        setData(res);
        setHasSearched(true);
        setIsTreeExpanded(true);

        if (res.selectedMaterial) {
          setItemSeq(res.selectedMaterial.itemSeq);
          setItemNo(res.selectedMaterial.itemNo);
          setItemName(res.selectedMaterial.itemName);
        }

        // 폐기가 아닌 상위 제품(treeLevel > 1)을 기본 체크
        const defaultChecked = new Set<string>();
        for (const r of res.rows) {
          if (
            r.treeLevel > 1 &&
            !r.smStatusName.includes("폐기") &&
            !r.itemName.includes("◈폐기◈")
          ) {
            defaultChecked.add(r.rowKey);
          }
        }
        setCheckedKeys(defaultChecked);
        setSelectedRowKey(res.rows[0]?.rowKey ?? "");
      } catch (err) {
        showToast(
          "error",
          err instanceof Error
            ? err.message
            : "ERP BOM역전개 조회 중 오류가 발생했습니다."
        );
      }
    });
  };

  const rows = data?.rows ?? [];
  const parentRows = rows.filter((r) => r.treeLevel > 1);

  const toggleAllParents = (checked: boolean) => {
    if (!checked) {
      setCheckedKeys(new Set());
      return;
    }
    setCheckedKeys(new Set(parentRows.map((r) => r.rowKey)));
  };

  const toggleRow = (row: ErpReverseBomRow, e: React.MouseEvent) => {
    e.stopPropagation();
    if (row.treeLevel <= 1) return;
    const next = new Set(checkedKeys);
    if (next.has(row.rowKey)) next.delete(row.rowKey);
    else next.add(row.rowKey);
    setCheckedKeys(next);
  };

  const handleApplyToStdCost = () => {
    if (!data?.selectedMaterial) {
      showToast("error", "먼저 역전개할 자재를 조회해 주세요.");
      return;
    }
    const selectedParents = parentRows.filter((r) =>
      checkedKeys.has(r.rowKey)
    );
    if (selectedParents.length === 0) {
      showToast(
        "error",
        "표준원가 BOM으로 반영할 상위 제품(모품목)을 1건 이상 체크해 주세요."
      );
      return;
    }

    startTransition(async () => {
      try {
        const res = await applyReverseBomToStdCostVersion({
          versionCode,
          material: {
            itemNo: data.selectedMaterial!.itemNo,
            itemName: data.selectedMaterial!.itemName,
            spec: data.selectedMaterial!.spec,
            unitName: data.selectedMaterial!.unitName,
            assetName: data.selectedMaterial!.assetName,
            erpUnitPriceKrw: data.selectedMaterial!.erpUnitPriceKrw,
            erpPriceSource: data.selectedMaterial!.erpPriceSource,
          },
          parentProducts: selectedParents.map((p) => ({
            itemNo: p.itemNo,
            itemName: p.itemName,
            spec: p.spec,
            unitName: p.unitName,
            assetName: p.assetName,
            unitNeedQty: p.unitNeedQty,
            prodQtyPerMatUnit: p.prodQtyPerMatUnit,
            erpUnitPriceKrw: p.erpUnitPriceKrw,
          })),
        });
        showToast(
          "success",
          `[${versionCode}] 버전에 자재(${data.selectedMaterial!.itemNo}) 및 상위 모품목 ${res.syncedParentCount}건의 표준BOM·원가적상을 반영했습니다.`
        );
        handleSearch();
      } catch (err) {
        showToast(
          "error",
          err instanceof Error
            ? err.message
            : "표준원가 BOM 반영 중 오류가 발생했습니다."
        );
      }
    });
  };

  const visibleTreeRows = isTreeExpanded
    ? rows
    : rows.filter((r) => r.treeLevel <= 1);

  return (
    <div className="w-full max-w-none h-full flex flex-col overflow-hidden p-2.5 gap-1.5 text-[11px] bg-slate-50/40 text-slate-800">
      {/* 토스트 알림 */}
      {toast && (
        <div
          className={`fixed top-3 right-4 z-50 flex items-center gap-2 px-3.5 py-2 rounded-lg shadow-lg border text-xs font-medium ${
            toast.type === "success"
              ? "bg-emerald-950 text-emerald-100 border-emerald-700"
              : "bg-rose-950 text-rose-100 border-rose-700"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* 1. 상단 툴바 */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5 shadow-2xs">
        <div className="flex items-center gap-2">
          <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 font-mono font-bold text-[10px]">
            STDCOST_0012
          </span>
          <h1 className="text-xs font-bold text-slate-900">
            ERP BOM역전개 조회 (원부재료 기준 상위 모품목 생산량 및 원가 파급분석)
          </h1>
          <span className="hidden xl:inline-flex items-center gap-1 text-[10px] text-slate-500 font-mono bg-slate-100 px-1.5 py-0.5 rounded">
            SP: _SPDReversBOMQuery (@ServiceSeq=1730, @PgmSeq=963)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 text-[11px]">
            <span className="text-slate-500 font-medium">연동 표준원가 버전:</span>
            <select
              value={versionCode}
              onChange={(e) => setVersionCode(e.target.value)}
              className="h-6 rounded border border-slate-300 bg-slate-50 px-2 text-[11px] font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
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
            onClick={handleApplyToStdCost}
            disabled={isPending || checkedKeys.size === 0}
            className="inline-flex items-center gap-1 h-6 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-[11px] transition-colors cursor-pointer"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>선택 모품목 표준BOM·원가적상 일괄반영 ({checkedKeys.size}건)</span>
          </button>

          <button
            type="button"
            onClick={() => handleSearch()}
            disabled={isPending}
            className="inline-flex items-center gap-1 h-6 px-3 rounded bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-[11px] shadow-2xs transition-colors cursor-pointer"
          >
            {isPending ? (
              <RefreshCw className="w-3 h-3 animate-spin" />
            ) : (
              <Search className="w-3 h-3" />
            )}
            <span>조회</span>
          </button>
        </div>
      </div>

      {/* 2. 조회조건 바 (ERP BOM역전개조회 화면과 동일한 구성 + 다빈도 자재 빠른선택) */}
      <div className="shrink-0 bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-2xs flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <span className="font-bold text-indigo-900 flex items-center gap-1 text-[11px]">
              <CircleDot className="w-3 h-3 text-indigo-600" />
              조회조건
            </span>

            <div className="flex items-center gap-1 ml-2">
              <span className="text-[10px] text-slate-500 font-semibold">
                BOM 다빈도 투입자재 빠른선택:
              </span>
              <select
                value={String(itemSeq)}
                onChange={(e) => {
                  const seq = Number(e.target.value);
                  const found = (data?.materialCandidates ?? []).find(
                    (c) => c.itemSeq === seq
                  );
                  if (found) {
                    setItemSeq(found.itemSeq);
                    setItemNo(found.itemNo);
                    setItemName(found.itemName);
                  }
                }}
                className="h-6 max-w-[340px] rounded border border-indigo-200 bg-indigo-50/50 px-2 text-[11px] font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                {(data?.materialCandidates ?? []).map((c) => (
                  <option key={c.itemSeq} value={String(c.itemSeq)}>
                    [{c.itemNo}] {c.itemName} ({c.spec || c.unitName}) — 상위모품목{" "}
                    {c.usedParentCount}개
                    {c.latestBuyingPrice > 0
                      ? ` / 입고단가 ₩${fmtInt(c.latestBuyingPrice)}`
                      : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3 text-[10px]">
            <label className="inline-flex items-center gap-1 cursor-pointer text-slate-600 font-medium">
              <input
                type="checkbox"
                checked={hideDiscontinued}
                onChange={(e) => setHideDiscontinued(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>◈폐기◈ 품목 제외</span>
            </label>
            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
              역전개 사용중 제품:{" "}
              <strong className="font-mono text-slate-900">
                {fmtInt(data?.totals.activeProdCount ?? 0)}
              </strong>
              건 (폐기 {fmtInt(data?.totals.discontinuedCount ?? 0)}건)
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
              자재 최근단가:{" "}
              <strong className="font-mono">
                {data?.selectedMaterial?.erpUnitPriceKrw
                  ? `₩${fmtInt(data.selectedMaterial.erpUnitPriceKrw)} (${data.selectedMaterial.erpPriceSource})`
                  : "-"}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <div className="flex items-center gap-1.5">
            <label className="w-14 text-right text-rose-700 font-bold">
              자재명
            </label>
            <input
              type="text"
              value={itemName}
              onChange={(e) => {
                setItemName(e.target.value);
                setItemSeq(0);
              }}
              onKeyDown={(e) =>
                e.key === "Enter" &&
                handleSearch({ itemSeq: 0, itemNo, itemName })
              }
              placeholder="예: Boric acid"
              className="h-6 w-44 rounded border border-slate-300 bg-sky-100/60 px-2 font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <label className="w-14 text-right text-rose-700 font-bold">
              자재번호
            </label>
            <input
              type="text"
              value={itemNo}
              onChange={(e) => {
                setItemNo(e.target.value);
                setItemSeq(0);
              }}
              onKeyDown={(e) =>
                e.key === "Enter" &&
                handleSearch({ itemSeq: 0, itemNo, itemName })
              }
              placeholder="예: 1835"
              className="h-6 w-28 rounded border border-slate-300 bg-sky-100/60 px-2 font-mono font-bold text-indigo-800 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <label className="w-10 text-right text-slate-600 font-semibold">
              단위
            </label>
            <input
              type="text"
              readOnly
              value={data?.selectedMaterial?.unitName ?? "EA"}
              className="h-6 w-16 rounded border border-slate-200 bg-slate-100 px-2 font-mono text-slate-700"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <label className="w-14 text-right text-slate-600 font-semibold">
              BOM차수
            </label>
            <select
              value={itemBomRev}
              onChange={(e) => setItemBomRev(e.target.value)}
              className="h-6 w-16 rounded border border-slate-300 bg-white px-1.5 font-mono text-slate-800"
            >
              <option value="00">00</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label className="w-20 text-right text-slate-600 font-semibold">
              품목자산분류
            </label>
            <input
              type="text"
              readOnly
              value={data?.selectedMaterial?.assetName ?? "원자재"}
              className="h-6 w-24 rounded border border-slate-200 bg-slate-100 px-2 text-slate-700"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <label className="w-14 text-right text-slate-600 font-semibold">
              기준수량
            </label>
            <input
              type="number"
              value={stdQty}
              onChange={(e) => setStdQty(Number(e.target.value) || 0)}
              className="h-6 w-20 rounded border border-slate-300 bg-white px-2 text-right font-mono text-slate-800"
            />
          </div>
        </div>
      </div>

      {/* 3. 하단 좌·우 분할 영역 (좌측: 역전개 트리 뷰 / 우측: 역전개 시트 그리드) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2 overflow-hidden">
        {/* 좌측: 역전개 트리 뷰 (ERP 화면 좌측 트리와 동일) */}
        <div className="w-full lg:w-[38%] h-full bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
          <div className="shrink-0 flex items-center justify-between px-3 py-1 bg-slate-100/80 border-b border-slate-200">
            <div className="flex items-center gap-1.5">
              <FolderTree className="w-3.5 h-3.5 text-indigo-600" />
              <span className="font-bold text-slate-800">
                BOM 역전개 트리 (자재 ➔ 상위 생산품목)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setIsTreeExpanded(true)}
                className="w-5 h-5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center cursor-pointer"
                title="트리 전체 펼치기"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setIsTreeExpanded(false)}
                className="w-5 h-5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center cursor-pointer"
                title="트리 접기"
              >
                -
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-auto p-2.5">
            {!hasSearched ? (
              <div className="h-full flex items-center justify-center text-slate-400 text-center px-4">
                상단에서 자재번호(예: <strong>1835</strong> Boric acid)를 선택하거나 입력한 후{" "}
                <strong className="text-indigo-600">[조회]</strong> 버튼을 클릭하세요.
              </div>
            ) : visibleTreeRows.length === 0 ? (
              <div className="h-full flex items-center justify-center text-slate-400">
                역전개된 상위 품목이 없습니다.
              </div>
            ) : (
              <div className="space-y-0.5">
                {visibleTreeRows.map((node) => {
                  const isRoot = node.treeLevel === 1;
                  const indentPx = Math.max(0, (node.treeLevel - 1) * 20);
                  const isSelected = selectedRowKey === node.rowKey;
                  const isDiscontinued =
                    node.smStatusName.includes("폐기") ||
                    node.itemName.includes("◈폐기◈");

                  return (
                    <div
                      key={`tree-${node.rowKey}`}
                      onClick={() => setSelectedRowKey(node.rowKey)}
                      style={{ paddingLeft: `${indentPx + 6}px` }}
                      className={`flex items-center justify-between gap-2 py-1 pr-2 rounded cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-indigo-100/80 text-indigo-950 font-semibold"
                          : "hover:bg-slate-100/80"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isRoot ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsTreeExpanded((prev) => !prev);
                            }}
                            className="text-slate-500 hover:text-slate-800"
                          >
                            {isTreeExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </button>
                        ) : (
                          <span className="w-3.5 h-3.5 inline-flex items-center justify-center text-slate-300">
                            └
                          </span>
                        )}

                        {isRoot ? (
                          <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-300 shrink-0">
                            <CircleDot className="w-3 h-3" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-amber-100 text-amber-700 border border-amber-300 shrink-0">
                            <Package className="w-3 h-3" />
                          </span>
                        )}

                        <span
                          className={`truncate ${
                            isRoot
                              ? "font-bold text-slate-900"
                              : isDiscontinued
                              ? "text-slate-400 line-through"
                              : "text-slate-800"
                          }`}
                        >
                          {node.nodeName}
                        </span>
                      </div>

                      {!isRoot && (
                        <span className="shrink-0 text-[10px] font-mono text-slate-500">
                          소요:{fmtQty(node.unitNeedQty, 3)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 우측: 역전개 품목 시트 그리드 (ERP 화면 우측 그리드와 동일 + 원가 파급분석 컬럼) */}
        <div className="w-full lg:w-[62%] h-full bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
          <div className="shrink-0 flex items-center justify-between px-3 py-1 bg-slate-100/80 border-b border-slate-200">
            <div className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-emerald-600" />
              <span className="font-bold text-slate-800">
                역전개 품목 목록 및 자재원가 파급 명세 (1행: 기준 원부재료 / 2행~: 상위 모품목)
              </span>
            </div>
            <span className="text-[10px] text-slate-500">
              생산량 = 자재 1단위로 생산 가능한 상위 제품 수량
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed border-collapse text-[11px]">
              <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 border-b border-slate-300">
                <tr className="divide-x divide-slate-200">
                  <th className="w-[32px] px-1 py-1.5 text-center">
                    <input
                      type="checkbox"
                      checked={
                        parentRows.length > 0 &&
                        checkedKeys.size === parentRows.length
                      }
                      onChange={(e) => toggleAllParents(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                  </th>
                  <th className="w-[28px] px-1 py-1.5 text-center font-semibold">
                    No
                  </th>
                  <th className="w-[6.5%] px-1 py-1.5 text-center font-semibold">
                    자산분류
                  </th>
                  <th className="w-[16%] px-1.5 py-1.5 text-left font-semibold">
                    품목명
                  </th>
                  <th className="w-[8%] px-1.5 py-1.5 text-left font-semibold">
                    품목번호
                  </th>
                  <th className="w-[14%] px-1.5 py-1.5 text-left font-semibold">
                    규격
                  </th>
                  <th className="w-[4.5%] px-1 py-1.5 text-center font-semibold">
                    단위
                  </th>
                  <th className="w-[4.5%] px-1 py-1.5 text-center font-semibold">
                    차수
                  </th>
                  <th className="w-[8%] px-1.5 py-1.5 text-right font-bold bg-sky-100/70 text-sky-950">
                    생산량
                  </th>
                  <th className="w-[8%] px-1.5 py-1.5 text-right font-semibold">
                    1단위소요
                  </th>
                  <th className="w-[9.5%] px-1.5 py-1.5 text-right font-bold bg-amber-100/70 text-amber-950">
                    자재원가기여
                  </th>
                  <th className="w-[8.5%] px-1.5 py-1.5 text-right font-semibold bg-emerald-50 text-emerald-900">
                    ERP단가
                  </th>
                  <th className="w-[6.5%] px-1 py-1.5 text-center font-semibold">
                    표준BOM
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {!hasSearched ? (
                  <tr>
                    <td
                      colSpan={13}
                      className="py-12 text-center text-slate-400"
                    >
                      상단에서 자재를 선택하고 <strong>[조회]</strong>를 클릭하면 역전개 시트가 표시됩니다.
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={13}
                      className="py-12 text-center text-slate-400"
                    >
                      역전개 조회 결과가 없습니다.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, idx) => {
                    const isRoot = r.treeLevel === 1;
                    const isSelected = selectedRowKey === r.rowKey;
                    const isChecked = checkedKeys.has(r.rowKey);
                    const isDiscontinued =
                      r.smStatusName.includes("폐기") ||
                      r.itemName.includes("◈폐기◈");

                    return (
                      <tr
                        key={r.rowKey}
                        onClick={() => setSelectedRowKey(r.rowKey)}
                        className={`divide-x divide-slate-200/80 cursor-pointer transition-colors ${
                          isRoot
                            ? "bg-emerald-50/80 font-bold text-slate-900"
                            : isSelected
                            ? "bg-indigo-100/80 font-medium"
                            : isDiscontinued
                            ? "bg-slate-50 text-slate-400"
                            : idx % 2 === 0
                            ? "bg-white hover:bg-slate-50"
                            : "bg-slate-50/40 hover:bg-slate-100/60"
                        }`}
                      >
                        <td
                          className="px-1.5 py-1 text-center"
                          onClick={(e) => toggleRow(r, e)}
                        >
                          {isRoot ? (
                            <span className="text-[10px] text-emerald-700 font-bold">
                              자재
                            </span>
                          ) : (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {}}
                              className="rounded border-slate-300"
                            />
                          )}
                        </td>
                        <td className="px-1.5 py-1 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-2 py-1 text-center whitespace-nowrap">
                          <span
                            className={`px-1.5 py-0.2 rounded text-[10px] font-semibold ${
                              isRoot
                                ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                                : "bg-sky-50 text-sky-800 border border-sky-200"
                            }`}
                          >
                            {r.assetName}
                          </span>
                        </td>
                        <td className="px-2 py-1 truncate max-w-[160px]">
                          {r.itemName}
                        </td>
                        <td className="px-2 py-1 font-mono font-semibold text-indigo-700 whitespace-nowrap">
                          {r.itemNo}
                        </td>
                        <td className="px-2 py-1 truncate max-w-[150px] text-slate-600">
                          {r.spec || "-"}
                        </td>
                        <td className="px-1.5 py-1 text-center font-mono text-slate-600">
                          {r.unitName}
                        </td>
                        <td className="px-1.5 py-1 text-center font-mono text-slate-600">
                          {r.itemBomRev}
                        </td>
                        <td className="px-2 py-1 text-right font-mono font-bold bg-sky-50/60 text-sky-950">
                          {fmtQty(r.prodQtyPerMatUnit, 4)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-700">
                          {isRoot ? "-" : fmtQty(r.unitNeedQty, 4)}
                        </td>
                        <td className="px-2 py-1 text-right font-mono font-bold bg-amber-50/60 text-amber-950">
                          {isRoot
                            ? `₩${fmtInt(r.matCostContributionKrw)}`
                            : r.matCostContributionKrw > 0
                            ? `₩${fmtInt(r.matCostContributionKrw)}`
                            : "-"}
                        </td>
                        <td className="px-2 py-1 text-right font-mono bg-emerald-50/30 text-emerald-900">
                          {r.erpUnitPriceKrw > 0 ? (
                            <span title={r.erpPriceSource}>
                              ₩{fmtInt(r.erpUnitPriceKrw)}
                            </span>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>
                        <td className="px-1.5 py-1 text-center whitespace-nowrap">
                          {isRoot ? (
                            "-"
                          ) : r.isRegisteredInStdBom ? (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              등록됨
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[10px]">
                              미등록
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

