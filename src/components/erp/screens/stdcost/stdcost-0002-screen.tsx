"use client";

import { useEffect, useState, useTransition, useMemo } from "react";
import {
  FileSpreadsheet,
  RefreshCw,
  Plus,
  Edit2,
  Trash2,
  FolderTree,
  ChevronRight,
  Factory,
  Truck,
  CheckCircle2,
  X,
  Layers,
  Percent,
} from "lucide-react";
import {
  getStdCost0002Data,
  saveStdBomRouting,
  deleteStdBomRouting,
  syncStdBomFromErpActuals,
  type StdBomRoutingDto,
} from "@/app/actions/stdcost/stdcost-0002";
import type {
  StdCostVersionDto,
  StdMaterialPriceDto,
  StdCostCenterRateDto,
} from "@/app/actions/stdcost/stdcost-0001";

const TYPE_BADGE: Record<string, string> = {
  FIN: "bg-purple-50 text-purple-700 border-purple-200",
  HALF: "bg-amber-50 text-amber-700 border-amber-200",
  RAW: "bg-blue-50 text-blue-700 border-blue-200",
  SUB: "bg-teal-50 text-teal-700 border-teal-200",
};

export function Stdcost0002Screen() {
  const [versions, setVersions] = useState<StdCostVersionDto[]>([]);
  const [activeVersion, setActiveVersion] = useState<StdCostVersionDto | null>(null);
  const [items, setItems] = useState<StdMaterialPriceDto[]>([]);
  const [workCenters, setWorkCenters] = useState<StdCostCenterRateDto[]>([]);
  const [bomRows, setBomRows] = useState<StdBomRoutingDto[]>([]);
  const [selectedParentCode, setSelectedParentCode] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // 등록/수정 모달 상태
  const [isBomModalOpen, setIsBomModalOpen] = useState(false);
  const [bomForm, setBomForm] = useState({
    id: "",
    parentItemCode: "",
    childItemCode: "",
    seqNo: 1,
    netQty: 1,
    lossRate: 0,
    yieldRate: 92,
    workCenterCode: "",
    stdWorkHours: 1.5,
    isOutsourced: false,
    outsourceVendor: "",
    outsourceUnitCost: 0,
    remark: "",
  });

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const loadData = (versionCode?: string) => {
    startTransition(async () => {
      try {
        const res = await getStdCost0002Data(versionCode);
        setVersions(res.versions);
        setActiveVersion(res.activeVersion);
        setItems(res.items);
        setWorkCenters(res.workCenters);
        setBomRows(res.bomRows);
      } finally {
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    loadData();
  }, []);

  const isConfirmed = activeVersion?.status === "CONFIRMED";

  // 모품목 후보 (완제품 FIN 및 반제품 HALF)
  const parentCandidates = useMemo(
    () => items.filter((i) => i.itemType === "FIN" || i.itemType === "HALF"),
    [items]
  );

  // 선택된 모품목 기준 필터링
  const filteredBoms = useMemo(() => {
    if (selectedParentCode === "ALL") return bomRows;
    return bomRows.filter((b) => b.parentItemCode === selectedParentCode);
  }, [bomRows, selectedParentCode]);

  // 모달 내 실시간 계산 미리보기
  const previewCalc = useMemo(() => {
    const net = Number(bomForm.netQty) || 0;
    const loss = Number(bomForm.lossRate) || 0;
    const yld = Number(bomForm.yieldRate) > 0 ? Number(bomForm.yieldRate) : 100;
    const stdInputQty = Number(((net * (1 + loss / 100)) / (yld / 100)).toFixed(6));

    const childItem = items.find((i) => i.itemCode === bomForm.childItemCode);
    const estMatCost = Math.round(stdInputQty * (childItem?.stdUnitPriceKrw || 0));

    const wc = workCenters.find((w) => w.workCenterCode === bomForm.workCenterCode);
    const wcRateSum = wc
      ? wc.directLaborRate + wc.varOverheadRate + wc.fixOverheadRate
      : 0;
    const estProcCost = Math.round((Number(bomForm.stdWorkHours) || 0) * wcRateSum);

    return { stdInputQty, estMatCost, estProcCost };
  }, [bomForm, items, workCenters]);

  const openCreateModal = () => {
    const defaultParent =
      selectedParentCode !== "ALL"
        ? selectedParentCode
        : parentCandidates[0]?.itemCode || "";
    const defaultChild =
      items.find((i) => i.itemCode !== defaultParent && i.itemType !== "FIN")
        ?.itemCode || "";
    setBomForm({
      id: "",
      parentItemCode: defaultParent,
      childItemCode: defaultChild,
      seqNo: filteredBoms.length + 1,
      netQty: 1,
      lossRate: 1.5,
      yieldRate: 90,
      workCenterCode: workCenters[0]?.workCenterCode || "",
      stdWorkHours: 1.5,
      isOutsourced: false,
      outsourceVendor: "",
      outsourceUnitCost: 0,
      remark: "",
    });
    setIsBomModalOpen(true);
  };

  const openEditModal = (b: StdBomRoutingDto) => {
    setBomForm({
      id: b.id,
      parentItemCode: b.parentItemCode,
      childItemCode: b.childItemCode,
      seqNo: b.seqNo,
      netQty: b.netQty,
      lossRate: b.lossRate,
      yieldRate: b.yieldRate,
      workCenterCode: b.workCenterCode || "",
      stdWorkHours: b.stdWorkHours,
      isOutsourced: b.isOutsourced,
      outsourceVendor: b.outsourceVendor || "",
      outsourceUnitCost: b.outsourceUnitCost,
      remark: b.remark || "",
    });
    setIsBomModalOpen(true);
  };

  const handleSaveBom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVersion) return;
    const res = await saveStdBomRouting({
      ...bomForm,
      versionCode: activeVersion.versionCode,
    });
    if (!res.success) {
      alert(res.error || "BOM 저장 실패");
      return;
    }
    setIsBomModalOpen(false);
    showToast(`✅ '${bomForm.parentItemCode} -> ${bomForm.childItemCode}' 표준 BOM/공정 기준이 저장되었습니다.`);
    loadData(activeVersion.versionCode);
  };

  const handleDeleteBom = async (b: StdBomRoutingDto) => {
    if (!confirm(`'${b.parentItemName} -> ${b.childItemName}' BOM 항목을 삭제하시겠습니까?`)) return;
    const res = await deleteStdBomRouting(b.id);
    if (!res.success) {
      alert(res.error || "삭제 실패");
      return;
    }
    showToast("🗑️ BOM 항목이 삭제되었습니다.");
    if (activeVersion) loadData(activeVersion.versionCode);
  };

  const handleSyncFromErpActuals = () => {
    if (!activeVersion) return;
    startTransition(async () => {
      const res = await syncStdBomFromErpActuals(activeVersion.versionCode);
      if (!res.success) {
        alert(res.error || "ERP BOM 동기화 실패");
        return;
      }
      showToast(
        `✅ ERP 생산·자재투입실적(${res.baseCostYM}) 기준 BOM ${res.syncedBomCount}건(품목 ${res.syncedItemCount}건) 동기화 및 원가적상이 완료되었습니다.`
      );
      loadData(activeVersion.versionCode);
    });
  };

  if (loading && !activeVersion) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-gray-500 space-y-3">
        <div className="size-8 rounded-full border-2 border-[#7c4dff] border-t-transparent animate-spin" />
        <p className="text-xs font-semibold">표준 BOM 및 공정/외주 라우팅 정보를 불러오는 중입니다...</p>
      </div>
    );
  }

  const avgYield =
    bomRows.length > 0
      ? (bomRows.reduce((s, r) => s + r.yieldRate, 0) / bomRows.length).toFixed(1)
      : "100.0";

  return (
    <div className="w-full max-w-none h-full flex flex-col overflow-hidden p-2 gap-1.5 text-[11px]">
      {/* 1. 상단 헤더 & 인라인 KPI & 버전 선택 바 */}
      <div className="bg-white rounded-lg border border-gray-200 px-3 py-1.5 shadow-2xs shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600 border border-amber-200 shrink-0">
            <FileSpreadsheet className="size-4" />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-mono text-[10px] font-bold">
              STDCOST_0002
            </span>
            <h1 className="text-sm font-extrabold text-gray-900">
              표준 BOM 및 공정/외주 기준 관리
            </h1>
          </div>
        </div>

        {/* 인라인 KPI 요약 */}
        <div className="hidden xl:flex items-center gap-2 text-[10px]">
          <div className="px-2 py-0.5 rounded bg-gray-50 border border-gray-200">
            <span className="text-gray-500">모품목:</span>{" "}
            <span className="font-mono font-bold text-gray-900">{parentCandidates.length}종</span>
          </div>
          <div className="px-2 py-0.5 rounded bg-blue-50/70 border border-blue-200">
            <span className="text-blue-700">BOM 라인:</span>{" "}
            <span className="font-mono font-bold text-blue-800">{bomRows.length}건</span>
          </div>
          <div className="px-2 py-0.5 rounded bg-emerald-50/70 border border-emerald-200">
            <span className="text-emerald-700">평균수율:</span>{" "}
            <span className="font-mono font-bold text-emerald-800">{avgYield}%</span>
          </div>
          <div className="px-2 py-0.5 rounded bg-amber-50/70 border border-amber-200">
            <span className="text-amber-700">외주공정:</span>{" "}
            <span className="font-mono font-bold text-amber-800">
              {bomRows.filter((b) => b.isOutsourced).length}건
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 bg-gray-50 border border-gray-200 rounded-md px-2 py-0.5">
            <span className="font-bold text-gray-600 text-[10px]">적용 버전:</span>
            <select
              value={activeVersion?.versionCode || ""}
              onChange={(e) => loadData(e.target.value)}
              className="bg-white border border-gray-300 rounded px-1.5 py-0.5 font-bold text-gray-900 text-[11px] focus:outline-none focus:border-[#7c4dff]"
            >
              {versions.map((v) => (
                <option key={v.versionCode} value={v.versionCode}>
                  [{v.versionCode}] {v.versionName}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={handleSyncFromErpActuals}
            disabled={isConfirmed || isPending}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-40 cursor-pointer"
          >
            <Factory className="size-3" /> ERP 생산·자재투입 BOM 자동동기화
          </button>

          <button
            onClick={openCreateModal}
            disabled={isConfirmed}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-[#7c4dff] hover:bg-[#6a3de8] text-white font-bold disabled:opacity-40 cursor-pointer"
          >
            <Plus className="size-3" /> 표준 BOM / 공정 추가
          </button>

          <button
            onClick={() => loadData(activeVersion?.versionCode)}
            disabled={isPending}
            className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-semibold cursor-pointer"
          >
            <RefreshCw className={`size-3 ${isPending ? "animate-spin text-[#7c4dff]" : ""}`} />
            새로고침
          </button>
        </div>
      </div>

      {/* 2. 좌측 다단계 BOM 트리 + 우측 BOM/공정/외주 상세 그리드 */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2 overflow-hidden">
        {/* 좌측: 모품목 선택 및 다단계 BOM 트리 탐색기 */}
        <div className="lg:col-span-4 bg-white rounded-lg border border-gray-200 shadow-2xs overflow-hidden flex flex-col h-full min-h-0">
          <div className="px-3 py-1.5 border-b border-gray-200 bg-gray-50 shrink-0 flex items-center justify-between">
            <span className="font-bold text-gray-900 flex items-center gap-1.5">
              <FolderTree className="size-3.5 text-[#7c4dff]" />
              모품목 및 다단계 BOM 트리
            </span>
            <button
              onClick={() => setSelectedParentCode("ALL")}
              className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                selectedParentCode === "ALL"
                  ? "bg-[#7c4dff] text-white"
                  : "bg-gray-200 text-gray-700 hover:bg-gray-300"
              }`}
            >
              전체 보기 ({bomRows.length})
            </button>
          </div>

          <div className="p-2 space-y-1.5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            {parentCandidates.map((parent) => {
              const children = bomRows.filter(
                (b) => b.parentItemCode === parent.itemCode
              );
              const isSelected = selectedParentCode === parent.itemCode;
              return (
                <div
                  key={parent.itemCode}
                  className={`rounded-lg border transition-all ${
                    isSelected
                      ? "border-[#7c4dff] bg-purple-50/40 shadow-2xs"
                      : "border-gray-200 bg-white hover:border-gray-300"
                  }`}
                >
                  <button
                    onClick={() =>
                      setSelectedParentCode(
                        isSelected ? "ALL" : parent.itemCode
                      )
                    }
                    className="w-full p-2 text-left flex items-center justify-between cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${
                            TYPE_BADGE[parent.itemType] || TYPE_BADGE.FIN
                          }`}
                        >
                          {parent.itemType === "FIN" ? "Level 0 완제품" : "Level 1 반제품"}
                        </span>
                        <span className="font-mono font-bold text-gray-900">
                          {parent.itemCode}
                        </span>
                      </div>
                      <div className="font-bold text-gray-800 mt-0.5 truncate">
                        {parent.itemName}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-gray-100 font-mono text-[10px] font-bold text-gray-600 shrink-0">
                      자품목 {children.length}건
                    </span>
                  </button>

                  {children.length > 0 && (
                    <div className="px-2 pb-2 pt-1 border-t border-gray-100 space-y-1">
                      {children.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between text-[10px] py-0.5 px-1.5 rounded bg-gray-50/80 text-gray-700"
                        >
                          <div className="flex items-center gap-1 truncate">
                            <ChevronRight className="size-3 text-gray-400 shrink-0" />
                            <span
                              className={`px-1 rounded text-[8px] font-bold border ${
                                TYPE_BADGE[c.childItemType] || TYPE_BADGE.RAW
                              }`}
                            >
                              {c.childItemType}
                            </span>
                            <span className="font-mono text-[10px] font-semibold">
                              {c.childItemCode}
                            </span>
                            <span className="truncate text-gray-600">
                              {c.childItemName}
                            </span>
                          </div>
                          <span className="font-mono text-[10px] font-bold text-[#7c4dff] shrink-0 ml-1">
                            {c.stdInputQty.toFixed(3)} {c.childUnit}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 우측: 표준 BOM 소요량 · 수율 · 공정시간 · 외주가공 상세 테이블 */}
        <div className="lg:col-span-8 bg-white rounded-lg border border-gray-200 shadow-2xs overflow-hidden flex flex-col h-full min-h-0">
          <div className="px-3 py-1.5 border-b border-gray-200 bg-gray-50 shrink-0 flex items-center justify-between">
            <div className="font-bold text-gray-900">
              표준 BOM 소요량 및 공정/외주 라우팅 명세{" "}
              <span className="text-[#7c4dff]">
                ({selectedParentCode === "ALL" ? "전체 모품목" : selectedParentCode})
              </span>
            </div>
            <span className="text-[10px] text-gray-500">
              총 {filteredBoms.length}개 공정/투입 라인
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-bold text-[10px] sticky top-0 z-10">
                <tr>
                  <th className="px-2 py-1.5 w-[13%] text-red-600 font-extrabold">모품목</th>
                  <th className="px-2 py-1.5 w-[21%] text-red-600 font-extrabold">자품목 (투입원료/반제품)</th>
                  <th className="px-1.5 py-1.5 text-right w-[9%] text-red-600 font-extrabold">정미량</th>
                  <th className="px-1.5 py-1.5 text-right w-[10%]">Loss / 수율</th>
                  <th className="px-2 py-1.5 text-right bg-purple-50/60 text-purple-900 w-[13%]">
                    표준투입량
                  </th>
                  <th className="px-2 py-1.5 w-[18%]">작업공정 / 표준시간</th>
                  <th className="px-1.5 py-1.5 text-right w-[10%]">외주가공단가</th>
                  <th className="px-1.5 py-1.5 text-right w-[6%]">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredBoms.map((b) => {
                  const estMatCost = Math.round(b.stdInputQty * b.childUnitPriceKrw);
                  const wcHourlyRate =
                    b.directLaborRate + b.varOverheadRate + b.fixOverheadRate;
                  const estProcCost = Math.round(b.stdWorkHours * wcHourlyRate);

                  return (
                    <tr key={b.id} className="hover:bg-gray-50/80">
                      <td className="px-2 py-1.5 truncate" title={`${b.parentItemCode} ${b.parentItemName}`}>
                        <div className="font-mono font-bold text-gray-900 truncate">
                          {b.parentItemCode}
                        </div>
                        <div className="text-[10px] text-gray-500 truncate">
                          {b.parentItemName}
                        </div>
                      </td>

                      <td className="px-2 py-1.5 truncate" title={`${b.childItemCode} ${b.childItemName}`}>
                        <div className="flex items-center gap-1">
                          <span
                            className={`px-1 py-0.2 rounded border text-[8px] font-bold shrink-0 ${
                              TYPE_BADGE[b.childItemType] || TYPE_BADGE.RAW
                            }`}
                          >
                            {b.childItemType}
                          </span>
                          <span className="font-mono font-bold text-gray-900 truncate">
                            {b.childItemCode}
                          </span>
                        </div>
                        <div className="text-gray-700 font-semibold truncate">
                          {b.childItemName}
                        </div>
                      </td>

                      <td className="px-1.5 py-1.5 text-right font-mono text-gray-700">
                        {b.netQty} {b.childUnit}
                      </td>

                      <td className="px-1.5 py-1.5 text-right font-mono text-[10px]">
                        <div className="text-rose-600">L {b.lossRate}%</div>
                        <div className="text-emerald-700 font-bold">Y {b.yieldRate}%</div>
                      </td>

                      <td className="px-2 py-1.5 text-right font-mono bg-purple-50/30">
                        <div className="font-extrabold text-[#7c4dff]">
                          {b.stdInputQty.toFixed(4)} {b.childUnit}
                        </div>
                        <div className="text-[9px] text-gray-500">
                          ≈ ₩{estMatCost.toLocaleString()}
                        </div>
                      </td>

                      <td className="px-2 py-1.5 truncate">
                        {b.workCenterCode ? (
                          <div>
                            <div className="font-bold text-gray-800 flex items-center gap-1 truncate">
                              <Factory className="size-3 text-emerald-600 shrink-0" />
                              <span className="truncate">{b.workCenterName || b.workCenterCode}</span>
                            </div>
                            <div className="font-mono text-[9px] text-gray-500 truncate">
                              {b.stdWorkHours} {b.timeUnit || "Hr"} (₩
                              {estProcCost.toLocaleString()})
                            </div>
                          </div>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>

                      <td className="px-1.5 py-1.5 text-right truncate">
                        {b.isOutsourced ? (
                          <div>
                            <span className="font-mono font-bold text-amber-700">
                              ₩{b.outsourceUnitCost.toLocaleString()}
                            </span>
                            <div className="text-[9px] text-gray-500 truncate">
                              {b.outsourceVendor || "외주처"}
                            </div>
                          </div>
                        ) : (
                          <span className="text-gray-300">-</span>
                        )}
                      </td>

                      <td className="px-1.5 py-1.5 text-right">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            onClick={() => openEditModal(b)}
                            disabled={isConfirmed}
                            className="p-1 rounded hover:bg-gray-100 text-gray-500 hover:text-[#7c4dff] disabled:opacity-30 cursor-pointer"
                          >
                            <Edit2 className="size-3" />
                          </button>
                          <button
                            onClick={() => handleDeleteBom(b)}
                            disabled={isConfirmed}
                            className="p-1 rounded hover:bg-red-50 text-gray-500 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 표준 BOM / 공정 등록 및 수정 모달 */}
      {isBomModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="font-bold text-sm text-gray-900 flex items-center gap-2">
                <FileSpreadsheet className="size-4 text-[#7c4dff]" />
                표준 BOM 소요량 및 공정/외주가공 기준 {bomForm.id ? "수정" : "추가"}
              </h3>
              <button onClick={() => setIsBomModalOpen(false)} className="text-gray-400 hover:text-gray-700">
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBom} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-red-600 mb-1">모품목 (완제품/반제품) *</label>
                  <select
                    required
                    value={bomForm.parentItemCode}
                    onChange={(e) => setBomForm({ ...bomForm, parentItemCode: e.target.value })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2 font-bold"
                  >
                    <option value="">모품목 선택</option>
                    {parentCandidates.map((p) => (
                      <option key={p.itemCode} value={p.itemCode}>
                        [{p.itemType}] {p.itemCode} - {p.itemName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-red-600 mb-1">자품목 (투입 원부재료/반제품) *</label>
                  <select
                    required
                    value={bomForm.childItemCode}
                    onChange={(e) => setBomForm({ ...bomForm, childItemCode: e.target.value })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2 font-bold"
                  >
                    <option value="">자품목 선택</option>
                    {items
                      .filter((i) => i.itemCode !== bomForm.parentItemCode)
                      .map((c) => (
                        <option key={c.itemCode} value={c.itemCode}>
                          [{c.itemType}] {c.itemCode} - {c.itemName}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">공정순번</label>
                  <input
                    type="number"
                    value={bomForm.seqNo}
                    onChange={(e) => setBomForm({ ...bomForm, seqNo: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono text-right"
                  />
                </div>
                <div>
                  <label className="block font-bold text-red-600 mb-1">정미소요량 *</label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    value={bomForm.netQty}
                    onChange={(e) => setBomForm({ ...bomForm, netQty: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono text-right"
                  />
                </div>
                <div>
                  <label className="block font-bold text-rose-700 mb-1">Loss율 (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={bomForm.lossRate}
                    onChange={(e) => setBomForm({ ...bomForm, lossRate: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono text-right"
                  />
                </div>
                <div>
                  <label className="block font-bold text-emerald-700 mb-1">표준수율 (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={bomForm.yieldRate}
                    onChange={(e) => setBomForm({ ...bomForm, yieldRate: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono text-right"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">투입 작업공정 (코스트센터)</label>
                  <select
                    value={bomForm.workCenterCode}
                    onChange={(e) => setBomForm({ ...bomForm, workCenterCode: e.target.value })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2"
                  >
                    <option value="">공정 미지정</option>
                    {workCenters.map((w) => (
                      <option key={w.workCenterCode} value={w.workCenterCode}>
                        [{w.workCenterCode}] {w.workCenterName} ({w.timeUnit})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">단위당 표준작업시간 (Hr)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={bomForm.stdWorkHours}
                    onChange={(e) => setBomForm({ ...bomForm, stdWorkHours: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono text-right"
                  />
                </div>
              </div>

              {/* 외주가공 설정 */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2.5">
                <label className="flex items-center gap-2 font-bold text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bomForm.isOutsourced}
                    onChange={(e) => setBomForm({ ...bomForm, isOutsourced: e.target.checked })}
                    className="rounded border-amber-400"
                  />
                  <span>외주가공비 발생 공정 여부 (정밀여과·공인시험 등 외주단가 반영)</span>
                </label>

                {bomForm.isOutsourced && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">외주 거래처명</label>
                      <input
                        type="text"
                        value={bomForm.outsourceVendor}
                        onChange={(e) => setBomForm({ ...bomForm, outsourceVendor: e.target.value })}
                        placeholder="예: (주)코어분석테크"
                        className="w-full h-8 rounded-lg border border-gray-300 bg-white px-2.5"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-amber-800 mb-1">단위당 외주가공단가 (원)</label>
                      <input
                        type="number"
                        value={bomForm.outsourceUnitCost}
                        onChange={(e) => setBomForm({ ...bomForm, outsourceUnitCost: Number(e.target.value) })}
                        className="w-full h-8 rounded-lg border border-gray-300 bg-white px-2.5 font-mono text-right"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 실시간 계산 미리보기 */}
              <div className="rounded-xl bg-purple-50 border border-purple-200 p-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-[10px] text-purple-700 font-bold">표준투입소요량</div>
                  <div className="font-mono font-black text-sm text-[#7c4dff]">
                    {previewCalc.stdInputQty}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-purple-700 font-bold">예상 재료비</div>
                  <div className="font-mono font-black text-sm text-gray-900">
                    ₩{previewCalc.estMatCost.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-purple-700 font-bold">예상 공정가공비</div>
                  <div className="font-mono font-black text-sm text-emerald-700">
                    ₩{previewCalc.estProcCost.toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsBomModalOpen(false)}
                  className="h-8 px-4 rounded-lg border border-gray-300 font-bold text-gray-600"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="h-8 px-4 rounded-lg bg-[#7c4dff] text-white font-bold cursor-pointer"
                >
                  BOM 및 공정기준 저장
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-gray-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold">
          <CheckCircle2 className="size-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}

