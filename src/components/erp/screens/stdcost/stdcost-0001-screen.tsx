"use client";

import { useCallback, useEffect, useRef, useState, useTransition, useMemo } from "react";
import {
  getAuditRowDataAttrs,
  parseExcelClipboardText,
  isMultiCellExcelPaste,
  stripMatchingHeaderRow,
  parseExcelNumber,
  useSheetAddRowEvent,
} from "@/components/ui/sheet-layout";
import {
  Calculator,
  RefreshCw,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  Lock,
  Unlock,
  Coins,
  Factory,
  Package,
  History,
  Search,
  Sparkles,
  X,
  AlertCircle,
  Copy,
  Database,
  Download,
} from "lucide-react";
import {
  getStdCost0001Data,
  createOrCopyStdCostVersion,
  updateStdCostVersionAndSyncRates,
  toggleStdCostVersionConfirm,
  saveStdMaterialPrice,
  deleteStdMaterialPrice,
  saveStdCostCenterRate,
  deleteStdCostCenterRate,
  searchErpTdaItems,
  importErpTdaItemsToVersion,
  syncVersionMasterFromErpActuals,
  type StdCostVersionDto,
  type StdMaterialPriceDto,
  type StdCostCenterRateDto,
  type StdBatchJobLogDto,
  type ErpTdaItemDto,
} from "@/app/actions/stdcost/stdcost-0001";

const ITEM_TYPE_MAP: Record<string, { label: string; badge: string }> = {
  RAW: { label: "원재료 (RAW)", badge: "bg-blue-50 text-blue-700 border-blue-200" },
  SUB: { label: "부재료 (SUB)", badge: "bg-teal-50 text-teal-700 border-teal-200" },
  HALF: { label: "반제품 (HALF)", badge: "bg-amber-50 text-amber-700 border-amber-200" },
  FIN: { label: "완제품 (FIN)", badge: "bg-purple-50 text-purple-700 border-purple-200" },
};

const STATUS_BADGE_MAP: Record<string, { label: string; badge: string }> = {
  DRAFT: { label: "작성중 (DRAFT)", badge: "bg-amber-50 text-amber-700 border-amber-200" },
  CALCULATED: { label: "적상완료 (CALCULATED)", badge: "bg-blue-50 text-blue-700 border-blue-200" },
  CONFIRMED: { label: "확정마감 (CONFIRMED)", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

type DraftMaterialRow = {
  tempId: string;
  itemType: string;
  itemCode: string;
  itemName: string;
  unit: string;
  currency: string;
  foreignUnitPrice: number;
  importDutyRate: number;
  vendorName: string;
  remark: string;
};

type DraftWcRow = {
  tempId: string;
  workCenterCode: string;
  workCenterName: string;
  timeUnit: string;
  directLaborRate: number;
  varOverheadRate: number;
  fixOverheadRate: number;
  stdMonthlyHours: number;
  remark: string;
};

export function Stdcost0001Screen() {
  const [versions, setVersions] = useState<StdCostVersionDto[]>([]);
  const [activeVersion, setActiveVersion] = useState<StdCostVersionDto | null>(null);
  const [materials, setMaterials] = useState<StdMaterialPriceDto[]>([]);
  const [workCenters, setWorkCenters] = useState<StdCostCenterRateDto[]>([]);
  const [jobLogs, setJobLogs] = useState<StdBatchJobLogDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  // 탭 & 필터
  const [activeSubTab, setActiveSubTab] = useState<"MATERIAL" | "WORKCENTER" | "LOGS">("MATERIAL");
  const [itemTypeFilter, setItemTypeFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // 환율 편집 폼
  const [rateForm, setRateForm] = useState({
    versionName: "",
    usdRate: 1380,
    eurRate: 1490,
    jpyRate: 9.2,
    cnyRate: 192,
    remark: "",
  });

  // 1) 신규/복제 버전 모달
  const [isVersionModalOpen, setIsVersionModalOpen] = useState(false);
  const [newVerForm, setNewVerForm] = useState({
    versionCode: "2026-H2-STD",
    versionName: "2026년 하반기 정기 표준원가",
    baseYear: "2026",
    baseHalf: "H2",
    usdRate: 1390,
    eurRate: 1500,
    jpyRate: 9.3,
    cnyRate: 193,
    sourceVersionCode: "2026-H1-STD",
    remark: "",
  });

  // 2) 품목 표준단가 모달
  const [isMaterialModalOpen, setIsMaterialModalOpen] = useState(false);
  const [matForm, setMatForm] = useState({
    id: "",
    itemCode: "",
    itemName: "",
    itemType: "RAW",
    spec: "",
    unit: "KG",
    currency: "KRW",
    foreignUnitPrice: 0,
    importDutyRate: 0,
    vendorName: "",
    remark: "",
  });

  // 3) 공정 임율 모달
  const [isWcModalOpen, setIsWcModalOpen] = useState(false);

  // 인라인 'A' 신규 행 (행추가 · 엑셀 다중 붙여넣기 일괄 등록)
  const [draftMaterials, setDraftMaterials] = useState<DraftMaterialRow[]>([]);
  const [draftWcs, setDraftWcs] = useState<DraftWcRow[]>([]);
  const matTableRef = useRef<HTMLTableElement>(null);
  const wcTableRef = useRef<HTMLTableElement>(null);
  const [wcForm, setWcForm] = useState({
    id: "",
    workCenterCode: "",
    workCenterName: "",
    timeUnit: "MCH",
    directLaborRate: 45000,
    varOverheadRate: 60000,
    fixOverheadRate: 80000,
    stdMonthlyHours: 1600,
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
        const res = await getStdCost0001Data(versionCode);
        setVersions(res.versions);
        setActiveVersion(res.activeVersion);
        setMaterials(res.materials);
        setWorkCenters(res.workCenters);
        setJobLogs(res.jobLogs);

        if (res.activeVersion) {
          setRateForm({
            versionName: res.activeVersion.versionName,
            usdRate: res.activeVersion.usdRate,
            eurRate: res.activeVersion.eurRate,
            jpyRate: res.activeVersion.jpyRate,
            cnyRate: res.activeVersion.cnyRate,
            remark: res.activeVersion.remark || "",
          });
        }
      } finally {
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    loadData();
  }, []);

  const isConfirmed = activeVersion?.status === "CONFIRMED";

  // 필터링된 품목 목록
  const filteredMaterials = useMemo(() => {
    return materials.filter((m) => {
      if (itemTypeFilter !== "ALL" && m.itemType !== itemTypeFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        m.itemCode.toLowerCase().includes(q) ||
        m.itemName.toLowerCase().includes(q) ||
        (m.spec && m.spec.toLowerCase().includes(q)) ||
        (m.vendorName && m.vendorName.toLowerCase().includes(q))
      );
    });
  }, [materials, itemTypeFilter, searchQuery]);

  // 품목 모달에서 실시간 원화 표준단가 미리보기
  const previewKrwPrice = useMemo(() => {
    if (!activeVersion) return 0;
    let exRate = 1;
    if (matForm.currency === "USD") exRate = activeVersion.usdRate;
    else if (matForm.currency === "EUR") exRate = activeVersion.eurRate;
    else if (matForm.currency === "JPY") exRate = activeVersion.jpyRate;
    else if (matForm.currency === "CNY") exRate = activeVersion.cnyRate;
    return Math.round(
      (Number(matForm.foreignUnitPrice) || 0) *
        exRate *
        (1 + (Number(matForm.importDutyRate) || 0) / 100) *
        100
    ) / 100;
  }, [activeVersion, matForm.currency, matForm.foreignUnitPrice, matForm.importDutyRate]);

  // 환율 저장 및 SP 일괄 동기화
  const handleSaveRatesAndSync = async () => {
    if (!activeVersion) return;
    const res = await updateStdCostVersionAndSyncRates({
      versionCode: activeVersion.versionCode,
      versionName: rateForm.versionName,
      usdRate: Number(rateForm.usdRate),
      eurRate: Number(rateForm.eurRate),
      jpyRate: Number(rateForm.jpyRate),
      cnyRate: Number(rateForm.cnyRate),
      remark: rateForm.remark,
    });
    if (!res.success) {
      alert(res.error || "환율 적용 실패");
      return;
    }
    showToast("✅ 기준환율 저장 및 SP(DuksanPortal_SP_STDCOST_SYNC_MASTER) 원화단가 일괄 재산출이 완료되었습니다.");
    loadData(activeVersion.versionCode);
  };

  // 버전 확정 / 해제
  const handleToggleConfirm = async () => {
    if (!activeVersion) return;
    const nextConfirm = activeVersion.status !== "CONFIRMED";
    const res = await toggleStdCostVersionConfirm(activeVersion.versionCode, nextConfirm);
    if (!res.success) {
      alert(res.error || "상태 변경 실패");
      return;
    }
    showToast(
      nextConfirm
        ? `🔒 '${activeVersion.versionCode}' 버전이 확정 마감되었습니다.`
        : `🔓 '${activeVersion.versionCode}' 버전의 확정 잠금이 해제되었습니다.`
    );
    loadData(activeVersion.versionCode);
  };

  // 신규/복제 버전 생성
  const handleCreateVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createOrCopyStdCostVersion(newVerForm);
    if (!res.success) {
      alert(res.error || "버전 생성 실패");
      return;
    }
    setIsVersionModalOpen(false);
    showToast(`✨ '${newVerForm.versionCode}' 버전이 생성(SP 복제)되었습니다.`);
    loadData(newVerForm.versionCode.trim().toUpperCase());
  };

  // 품목 단가 모달 열기
  const [singleErpKw, setSingleErpKw] = useState("");
  const [singleErpResults, setSingleErpResults] = useState<ErpTdaItemDto[]>([]);
  const [singleErpLoading, setSingleErpLoading] = useState(false);

  // 4) ERP 품목(duksan_TDAItem) 일괄 조회/가져오기 모달
  const [isErpModalOpen, setIsErpModalOpen] = useState(false);
  const [erpKeyword, setErpKeyword] = useState("");
  const [erpAssetFilter, setErpAssetFilter] = useState("ALL");
  const [erpItems, setErpItems] = useState<ErpTdaItemDto[]>([]);
  const [erpLoading, setErpLoading] = useState(false);
  const [selectedErpMap, setSelectedErpMap] = useState<Record<string, ErpTdaItemDto>>({});
  const [erpPriceInputMap, setErpPriceInputMap] = useState<Record<string, number>>({});

  const handleSearchSingleErp = async (kw?: string) => {
    if (!activeVersion) return;
    const query = (kw ?? singleErpKw).trim();
    setSingleErpLoading(true);
    try {
      const res = await searchErpTdaItems({
        versionCode: activeVersion.versionCode,
        keyword: query,
        assetFilter: "ALL",
        limit: 20,
      });
      if (res.success) {
        setSingleErpResults(res.items);
      }
    } finally {
      setSingleErpLoading(false);
    }
  };

  const handleApplyErpItemToForm = (erp: ErpTdaItemDto) => {
    const remarkParts: string[] = ["ERP(duksan_TDAItem)"];
    if (erp.itemClassLName) remarkParts.push(`분류:${erp.itemClassLName}`);
    if (erp.casNo) remarkParts.push(`CAS:${erp.casNo}`);

    setMatForm((prev) => ({
      ...prev,
      itemCode: erp.itemNo.toUpperCase(),
      itemName: erp.itemName,
      itemType: erp.mappedItemType,
      spec: erp.spec || "",
      unit: erp.itemUnit || "KG",
      vendorName: erp.itemMaker || prev.vendorName,
      remark: remarkParts.join(" | "),
    }));
    showToast(`✅ ERP 품목 [${erp.itemNo}] '${erp.itemName}' 정보를 불러왔습니다.`);
  };

  const [erpSyncing, setErpSyncing] = useState(false);

  const handleSyncFromErpActuals = async () => {
    if (!activeVersion) return;
    setErpSyncing(true);
    try {
      const res = await syncVersionMasterFromErpActuals(activeVersion.versionCode);
      if (!res.success) {
        alert(res.error || "ERP 실데이터 연동 실패");
        return;
      }
      showToast(
        `✅ ERP 실데이터(${res.baseCostYM}) 기준 품목단가 ${res.updatedPriceCount}건 갱신 및 작업장 공정임율 ${res.syncedWorkCenterCount}건 자동 산출 완료!`
      );
      loadData(activeVersion.versionCode);
    } finally {
      setErpSyncing(false);
    }
  };

  const openErpImportModal = () => {
    if (!activeVersion) return;
    setIsErpModalOpen(true);
    setSelectedErpMap({});
    setErpPriceInputMap({});
    setErpItems([]);
  };

  const runErpModalSearch = async (kw: string, assetFilter: string) => {
    if (!activeVersion) return;
    setErpLoading(true);
    try {
      const res = await searchErpTdaItems({
        versionCode: activeVersion.versionCode,
        keyword: kw,
        assetFilter,
        limit: 100,
      });
      if (res.success) {
        setErpItems(res.items);
        setErpPriceInputMap((prev) => {
          const next = { ...prev };
          for (const it of res.items) {
            if (next[it.itemNo] === undefined && it.erpSuggestedPriceKrw && it.erpSuggestedPriceKrw > 0) {
              next[it.itemNo] = it.erpSuggestedPriceKrw;
            }
          }
          return next;
        });
      } else {
        alert(res.error || "ERP 품목 조회 실패");
      }
    } finally {
      setErpLoading(false);
    }
  };

  const toggleSelectErpItem = (item: ErpTdaItemDto) => {
    if (item.alreadyRegistered) return;
    setSelectedErpMap((prev) => {
      const next = { ...prev };
      if (next[item.itemNo]) {
        delete next[item.itemNo];
      } else {
        next[item.itemNo] = item;
      }
      return next;
    });
  };

  const handleBulkImportErpItems = async () => {
    if (!activeVersion) return;
    const selectedList = Object.values(selectedErpMap);
    if (selectedList.length === 0) {
      alert("가져올 ERP 품목을 1개 이상 선택해 주세요.");
      return;
    }

    const res = await importErpTdaItemsToVersion({
      versionCode: activeVersion.versionCode,
      items: selectedList.map((it) => ({
        itemNo: it.itemNo,
        itemName: it.itemName,
        mappedItemType: it.mappedItemType,
        spec: it.spec,
        itemUnit: it.itemUnit,
        itemMaker: it.itemMaker,
        casNo: it.casNo,
        itemClassLName: it.itemClassLName,
        stdUnitPriceKrw: erpPriceInputMap[it.itemNo] || 0,
      })),
    });

    if (!res.success) {
      alert(res.error || "ERP 품목 일괄 등록 실패");
      return;
    }

    setIsErpModalOpen(false);
    showToast(`🎉 ERP 품목(duksan_TDAItem) ${res.importedCount}건이 현재 버전에 일괄 등록되었습니다.`);
    loadData(activeVersion.versionCode);
  };

  const openCreateMaterialModal = () => {
    setMatForm({
      id: "",
      itemCode: "",
      itemName: "",
      itemType: "RAW",
      spec: "",
      unit: "KG",
      currency: "KRW",
      foreignUnitPrice: 0,
      importDutyRate: 0,
      vendorName: "",
      remark: "",
    });
    setSingleErpKw("");
    setSingleErpResults([]);
    setIsMaterialModalOpen(true);
  };

  const openEditMaterialModal = (m: StdMaterialPriceDto) => {
    setMatForm({
      id: m.id,
      itemCode: m.itemCode,
      itemName: m.itemName,
      itemType: m.itemType,
      spec: m.spec || "",
      unit: m.unit,
      currency: m.currency,
      foreignUnitPrice: m.foreignUnitPrice,
      importDutyRate: m.importDutyRate,
      vendorName: m.vendorName || "",
      remark: m.remark || "",
    });
    setIsMaterialModalOpen(true);
  };

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVersion) return;
    const res = await saveStdMaterialPrice({
      ...matForm,
      versionCode: activeVersion.versionCode,
    });
    if (!res.success) {
      alert(res.error || "저장 실패");
      return;
    }
    setIsMaterialModalOpen(false);
    showToast(`📦 '${matForm.itemName} (${matForm.itemCode})' 표준단가가 저장되었습니다.`);
    loadData(activeVersion.versionCode);
  };

  const handleDeleteMaterial = async (m: StdMaterialPriceDto) => {
    if (!confirm(`'${m.itemName} (${m.itemCode})' 품목 단가를 삭제하시겠습니까?`)) return;
    const res = await deleteStdMaterialPrice(m.id);
    if (!res.success) {
      alert(res.error || "삭제 실패");
      return;
    }
    showToast(`🗑️ '${m.itemCode}' 품목이 삭제되었습니다.`);
    if (activeVersion) loadData(activeVersion.versionCode);
  };

  // 공정 임율 모달 열기
  const openCreateWcModal = () => {
    setWcForm({
      id: "",
      workCenterCode: "",
      workCenterName: "",
      timeUnit: "MCH",
      directLaborRate: 45000,
      varOverheadRate: 60000,
      fixOverheadRate: 80000,
      stdMonthlyHours: 1600,
      remark: "",
    });
    setIsWcModalOpen(true);
  };

  const openEditWcModal = (w: StdCostCenterRateDto) => {
    setWcForm({
      id: w.id,
      workCenterCode: w.workCenterCode,
      workCenterName: w.workCenterName,
      timeUnit: w.timeUnit,
      directLaborRate: w.directLaborRate,
      varOverheadRate: w.varOverheadRate,
      fixOverheadRate: w.fixOverheadRate,
      stdMonthlyHours: w.stdMonthlyHours,
      remark: w.remark || "",
    });
    setIsWcModalOpen(true);
  };

  const handleSaveWc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVersion) return;
    const res = await saveStdCostCenterRate({
      ...wcForm,
      versionCode: activeVersion.versionCode,
    });
    if (!res.success) {
      alert(res.error || "저장 실패");
      return;
    }
    setIsWcModalOpen(false);
    showToast(`🏭 '${wcForm.workCenterName} (${wcForm.workCenterCode})' 공정 임율이 저장되었습니다.`);
    loadData(activeVersion.versionCode);
  };

  const handleDeleteWc = async (w: StdCostCenterRateDto) => {
    if (!confirm(`'${w.workCenterName} (${w.workCenterCode})' 공정 임율을 삭제하시겠습니까?`)) return;
    const res = await deleteStdCostCenterRate(w.id);
    if (!res.success) {
      alert(res.error || "삭제 실패");
      return;
    }
    showToast(`🗑️ '${w.workCenterCode}' 공정이 삭제되었습니다.`);
    if (activeVersion) loadData(activeVersion.versionCode);
  };

  // --- 인라인 행추가 & 엑셀 다중 붙여넣기 (품목 표준단가) ---
  const createBlankDraftMaterial = (): DraftMaterialRow => ({
    tempId: `dmat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    itemType: itemTypeFilter !== "ALL" ? itemTypeFilter : "RAW",
    itemCode: "",
    itemName: "",
    unit: "KG",
    currency: "KRW",
    foreignUnitPrice: 0,
    importDutyRate: 0,
    vendorName: "",
    remark: "",
  });

  const handleAddDraftMaterial = useCallback(() => {
    if (activeVersion?.status === "CONFIRMED") return;
    setDraftMaterials((prev) => [...prev, createBlankDraftMaterial()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVersion?.status, itemTypeFilter]);

  useSheetAddRowEvent(matTableRef, handleAddDraftMaterial, activeSubTab === "MATERIAL");

  const normalizeItemType = (raw: string): string => {
    const u = raw.trim().toUpperCase();
    if (u.includes("SUB") || u.includes("부재")) return "SUB";
    if (u.includes("HALF") || u.includes("반제")) return "HALF";
    if (u.includes("FIN") || u.includes("완제")) return "FIN";
    return "RAW";
  };

  const normalizeCurrency = (raw: string): string => {
    const u = raw.trim().toUpperCase();
    if (["USD", "EUR", "JPY", "CNY", "KRW"].includes(u)) return u;
    return "KRW";
  };

  const getRateForCurrency = (cur: string): number => {
    if (cur === "USD") return activeVersion?.usdRate ?? 1380;
    if (cur === "EUR") return activeVersion?.eurRate ?? 1490;
    if (cur === "JPY") return activeVersion?.jpyRate ?? 9.2;
    if (cur === "CNY") return activeVersion?.cnyRate ?? 192;
    return 1;
  };

  const MAT_PASTE_COLS: Array<{ field: keyof DraftMaterialRow; label: string }> = [
    { field: "itemType", label: "구분" },
    { field: "itemCode", label: "품목코드" },
    { field: "itemName", label: "품목명" },
    { field: "unit", label: "단위" },
    { field: "currency", label: "통화" },
    { field: "foreignUnitPrice", label: "외화단가" },
    { field: "importDutyRate", label: "부대율" },
    { field: "vendorName", label: "조달처" },
  ];

  const handleDraftMatPaste = (
    e: React.ClipboardEvent<HTMLInputElement | HTMLSelectElement>,
    rowIdx: number,
    startField: keyof DraftMaterialRow
  ) => {
    const rawText = e.clipboardData.getData("text");
    if (!isMultiCellExcelPaste(rawText)) return;
    const startColIdx = MAT_PASTE_COLS.findIndex((c) => c.field === startField);
    if (startColIdx < 0) return;

    const parsed = parseExcelClipboardText(rawText);
    if (parsed.length === 0) return;

    e.preventDefault();
    const { rows: pastedRows, skippedHeader } = stripMatchingHeaderRow(
      parsed,
      MAT_PASTE_COLS.slice(startColIdx).map((c) => c.label)
    );
    if (pastedRows.length === 0) return;

    setDraftMaterials((prev) => {
      const next = [...prev];
      while (next.length < rowIdx + pastedRows.length) {
        next.push(createBlankDraftMaterial());
      }
      for (let r = 0; r < pastedRows.length; r++) {
        const target = { ...next[rowIdx + r] };
        const cells = pastedRows[r];
        for (let c = 0; c < cells.length; c++) {
          const spec = MAT_PASTE_COLS[startColIdx + c];
          if (!spec) break;
          const val = cells[c];
          if (spec.field === "itemType") target.itemType = normalizeItemType(val);
          else if (spec.field === "currency") target.currency = normalizeCurrency(val);
          else if (spec.field === "foreignUnitPrice") target.foreignUnitPrice = parseExcelNumber(val, 0);
          else if (spec.field === "importDutyRate") target.importDutyRate = parseExcelNumber(val, 0);
          else (target as Record<string, unknown>)[spec.field] = val;
        }
        next[rowIdx + r] = target;
      }
      return next;
    });
    showToast(
      `엑셀 ${pastedRows.length}개 품목 행을 붙여넣었습니다${skippedHeader ? " (헤더 제외)" : ""}. [일괄 저장]을 눌러주세요.`
    );
  };

  const handleSaveDraftMaterials = () => {
    if (!activeVersion || draftMaterials.length === 0) return;
    const valid = draftMaterials.filter((d) => d.itemCode.trim() && d.itemName.trim());
    if (valid.length === 0) {
      alert("품목코드와 품목명이 입력된 행이 없습니다.");
      return;
    }
    startTransition(async () => {
      let okCount = 0;
      let lastErr = "";
      for (const row of valid) {
        const res = await saveStdMaterialPrice({
          versionCode: activeVersion.versionCode,
          itemCode: row.itemCode.trim(),
          itemName: row.itemName.trim(),
          itemType: row.itemType,
          spec: "",
          unit: row.unit.trim() || "KG",
          currency: row.currency,
          foreignUnitPrice: Number(row.foreignUnitPrice) || 0,
          importDutyRate: Number(row.importDutyRate) || 0,
          vendorName: row.vendorName.trim(),
          remark: row.remark.trim(),
        });
        if (res.success) okCount++;
        else lastErr = res.error || "저장 오류";
      }
      if (okCount > 0) {
        setDraftMaterials([]);
        showToast(`✅ 신규 품목 표준단가 ${okCount}건이 일괄 저장되었습니다.`);
        loadData(activeVersion.versionCode);
      } else {
        alert(lastErr || "일괄 저장 실패");
      }
    });
  };

  // --- 인라인 행추가 & 엑셀 다중 붙여넣기 (공정 임율) ---
  const createBlankDraftWc = (): DraftWcRow => ({
    tempId: `dwc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    workCenterCode: "",
    workCenterName: "",
    timeUnit: "MCH",
    directLaborRate: 0,
    varOverheadRate: 0,
    fixOverheadRate: 0,
    stdMonthlyHours: 1600,
    remark: "",
  });

  const handleAddDraftWc = useCallback(() => {
    if (activeVersion?.status === "CONFIRMED") return;
    setDraftWcs((prev) => [...prev, createBlankDraftWc()]);
  }, [activeVersion?.status]);

  useSheetAddRowEvent(wcTableRef, handleAddDraftWc, activeSubTab === "WORKCENTER");

  const WC_PASTE_COLS: Array<{ field: keyof DraftWcRow; label: string }> = [
    { field: "workCenterCode", label: "공정코드" },
    { field: "workCenterName", label: "공정명" },
    { field: "timeUnit", label: "시간단위" },
    { field: "directLaborRate", label: "직접노무비율" },
    { field: "varOverheadRate", label: "변동제조경비율" },
    { field: "fixOverheadRate", label: "고정제조경비율" },
    { field: "stdMonthlyHours", label: "월기준시간" },
    { field: "remark", label: "비고" },
  ];

  const handleDraftWcPaste = (
    e: React.ClipboardEvent<HTMLInputElement | HTMLSelectElement>,
    rowIdx: number,
    startField: keyof DraftWcRow
  ) => {
    const rawText = e.clipboardData.getData("text");
    if (!isMultiCellExcelPaste(rawText)) return;
    const startColIdx = WC_PASTE_COLS.findIndex((c) => c.field === startField);
    if (startColIdx < 0) return;

    const parsed = parseExcelClipboardText(rawText);
    if (parsed.length === 0) return;

    e.preventDefault();
    const { rows: pastedRows, skippedHeader } = stripMatchingHeaderRow(
      parsed,
      WC_PASTE_COLS.slice(startColIdx).map((c) => c.label)
    );
    if (pastedRows.length === 0) return;

    setDraftWcs((prev) => {
      const next = [...prev];
      while (next.length < rowIdx + pastedRows.length) {
        next.push(createBlankDraftWc());
      }
      for (let r = 0; r < pastedRows.length; r++) {
        const target = { ...next[rowIdx + r] };
        const cells = pastedRows[r];
        for (let c = 0; c < cells.length; c++) {
          const spec = WC_PASTE_COLS[startColIdx + c];
          if (!spec) break;
          const val = cells[c];
          if (spec.field === "timeUnit") {
            target.timeUnit = val.toUpperCase().includes("MH") || val.includes("인시") ? "MH" : "MCH";
          } else if (
            spec.field === "directLaborRate" ||
            spec.field === "varOverheadRate" ||
            spec.field === "fixOverheadRate" ||
            spec.field === "stdMonthlyHours"
          ) {
            target[spec.field] = parseExcelNumber(val, 0);
          } else {
            (target as Record<string, unknown>)[spec.field] = val;
          }
        }
        next[rowIdx + r] = target;
      }
      return next;
    });
    showToast(
      `엑셀 ${pastedRows.length}개 공정 임율 행을 붙여넣었습니다${skippedHeader ? " (헤더 제외)" : ""}. [일괄 저장]을 눌러주세요.`
    );
  };

  const handleSaveDraftWcs = () => {
    if (!activeVersion || draftWcs.length === 0) return;
    const valid = draftWcs.filter((d) => d.workCenterCode.trim() && d.workCenterName.trim());
    if (valid.length === 0) {
      alert("공정코드와 공정명이 입력된 행이 없습니다.");
      return;
    }
    startTransition(async () => {
      let okCount = 0;
      let lastErr = "";
      for (const row of valid) {
        const res = await saveStdCostCenterRate({
          versionCode: activeVersion.versionCode,
          workCenterCode: row.workCenterCode.trim(),
          workCenterName: row.workCenterName.trim(),
          timeUnit: row.timeUnit,
          directLaborRate: Number(row.directLaborRate) || 0,
          varOverheadRate: Number(row.varOverheadRate) || 0,
          fixOverheadRate: Number(row.fixOverheadRate) || 0,
          stdMonthlyHours: Number(row.stdMonthlyHours) || 1600,
          remark: row.remark.trim(),
        });
        if (res.success) okCount++;
        else lastErr = res.error || "저장 오류";
      }
      if (okCount > 0) {
        setDraftWcs([]);
        showToast(`🏭 신규 공정 임율 ${okCount}건이 일괄 저장되었습니다.`);
        loadData(activeVersion.versionCode);
      } else {
        alert(lastErr || "일괄 저장 실패");
      }
    });
  };

  if (loading && !activeVersion) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-gray-500 space-y-3">
        <div className="size-8 rounded-full border-2 border-[#7c4dff] border-t-transparent animate-spin" />
        <p className="text-xs font-semibold">표준원가 버전 및 단가/임율 기준정보를 불러오는 중입니다...</p>
      </div>
    );
  }

  const statusInfo = activeVersion
    ? STATUS_BADGE_MAP[activeVersion.status] || STATUS_BADGE_MAP.DRAFT
    : STATUS_BADGE_MAP.DRAFT;

  return (
    <div className="w-full max-w-none h-full flex flex-col overflow-hidden p-2 gap-1.5 text-[11px]">
      {/* 1. 상단 타이틀 & 인라인 KPI & 버전 선택 바 */}
      <div className="bg-white rounded-lg border border-gray-200 px-3 py-1.5 shadow-2xs shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-orange-50 text-orange-600 border border-orange-200 shrink-0">
            <Calculator className="size-4" />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-200 font-mono text-[10px] font-bold">
              STDCOST_0001
            </span>
            <h1 className="text-sm font-extrabold text-gray-900">
              표준원가 버전 및 단가/임율 기준정보 관리
            </h1>
            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${statusInfo.badge}`}>
              {statusInfo.label}
            </span>
          </div>
        </div>

        {/* 인라인 KPI 요약 */}
        <div className="hidden xl:flex items-center gap-2 text-[10px]">
          <div className="px-2 py-0.5 rounded bg-gray-50 border border-gray-200">
            <span className="text-gray-500">품목 마스터:</span>{" "}
            <span className="font-mono font-bold text-gray-900">{materials.length}종</span>
          </div>
          <div className="px-2 py-0.5 rounded bg-amber-50/70 border border-amber-200">
            <span className="text-amber-700">외화 품목:</span>{" "}
            <span className="font-mono font-bold text-amber-800">
              {materials.filter((m) => m.currency !== "KRW").length}종
            </span>
          </div>
          <div className="px-2 py-0.5 rounded bg-emerald-50/70 border border-emerald-200">
            <span className="text-emerald-700">등록 공정:</span>{" "}
            <span className="font-mono font-bold text-emerald-800">{workCenters.length}개</span>
          </div>
        </div>

        {/* 버전 선택 및 주요 액션 버튼 */}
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
            onClick={() => {
              setNewVerForm((prev) => ({
                ...prev,
                sourceVersionCode: activeVersion?.versionCode || "2026-H1-STD",
              }));
              setIsVersionModalOpen(true);
            }}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-[#7c4dff] hover:bg-[#6a3de8] text-white font-bold shadow-2xs transition-colors cursor-pointer"
          >
            <Copy className="size-3" />
            신규/복제 버전 (SP)
          </button>

          <button
            onClick={handleToggleConfirm}
            disabled={isPending || !activeVersion}
            className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md border font-bold transition-colors cursor-pointer ${
              isConfirmed
                ? "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100"
                : "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
            }`}
          >
            {isConfirmed ? (
              <>
                <Unlock className="size-3" /> 잠금 해제
              </>
            ) : (
              <>
                <Lock className="size-3" /> 확정 마감
              </>
            )}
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

      {/* 2. 기준환율 설정 및 SP 원화단가 일괄 재산출 바 (1줄 컴팩트) */}
      {activeVersion && (
        <div className="bg-white rounded-lg border border-gray-200 px-3 py-1.5 shadow-2xs shrink-0 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="flex items-center gap-1 text-gray-800 font-bold shrink-0">
              <Coins className="size-3.5 text-[#7c4dff]" />
              <span>기준환율 ({activeVersion.versionCode})</span>
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-gray-500">버전명</span>
              <input
                type="text"
                disabled={isConfirmed}
                value={rateForm.versionName}
                onChange={(e) => setRateForm({ ...rateForm, versionName: e.target.value })}
                className="w-44 h-6 rounded border border-gray-300 px-2 text-[11px] font-semibold text-gray-900 disabled:bg-gray-100"
              />
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-blue-700">USD</span>
              <input
                type="number"
                step="0.1"
                disabled={isConfirmed}
                value={rateForm.usdRate}
                onChange={(e) => setRateForm({ ...rateForm, usdRate: Number(e.target.value) })}
                className="w-20 h-6 rounded border border-blue-200 bg-blue-50/40 px-1.5 font-mono text-[11px] font-bold text-blue-900 text-right disabled:opacity-60"
              />
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-emerald-700">EUR</span>
              <input
                type="number"
                step="0.1"
                disabled={isConfirmed}
                value={rateForm.eurRate}
                onChange={(e) => setRateForm({ ...rateForm, eurRate: Number(e.target.value) })}
                className="w-20 h-6 rounded border border-emerald-200 bg-emerald-50/40 px-1.5 font-mono text-[11px] font-bold text-emerald-900 text-right disabled:opacity-60"
              />
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-purple-700">JPY</span>
              <input
                type="number"
                step="0.01"
                disabled={isConfirmed}
                value={rateForm.jpyRate}
                onChange={(e) => setRateForm({ ...rateForm, jpyRate: Number(e.target.value) })}
                className="w-16 h-6 rounded border border-purple-200 bg-purple-50/40 px-1.5 font-mono text-[11px] font-bold text-purple-900 text-right disabled:opacity-60"
              />
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-rose-700">CNY</span>
              <input
                type="number"
                step="0.1"
                disabled={isConfirmed}
                value={rateForm.cnyRate}
                onChange={(e) => setRateForm({ ...rateForm, cnyRate: Number(e.target.value) })}
                className="w-16 h-6 rounded border border-rose-200 bg-rose-50/40 px-1.5 font-mono text-[11px] font-bold text-rose-900 text-right disabled:opacity-60"
              />
            </div>
          </div>

          <button
            onClick={handleSaveRatesAndSync}
            disabled={isPending || isConfirmed}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-gray-900 hover:bg-gray-800 text-white font-bold disabled:opacity-40 transition-colors cursor-pointer shrink-0"
          >
            <Sparkles className="size-3 text-amber-400" />
            환율 저장 & 원화단가 재산출 (SP)
          </button>
        </div>
      )}

      {/* 3. 서브 탭 네비게이션 및 데이터 그리드 */}
      <div className="bg-white rounded-lg border border-gray-200 shadow-2xs flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="border-b border-gray-200 px-3 py-1.5 bg-gray-50/70 shrink-0 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-md border border-gray-200 bg-white p-0.5">
            <button
              onClick={() => setActiveSubTab("MATERIAL")}
              className={`px-2.5 py-1 rounded font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                activeSubTab === "MATERIAL"
                  ? "bg-[#7c4dff] text-white shadow-2xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <Package className="size-3" />
              1. 원부재료 및 품목 표준단가 ({materials.length})
            </button>
            <button
              onClick={() => setActiveSubTab("WORKCENTER")}
              className={`px-2.5 py-1 rounded font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                activeSubTab === "WORKCENTER"
                  ? "bg-[#7c4dff] text-white shadow-2xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <Factory className="size-3" />
              2. 공정별 표준 임율 및 제조경비율 ({workCenters.length})
            </button>
            <button
              onClick={() => setActiveSubTab("LOGS")}
              className={`px-2.5 py-1 rounded font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                activeSubTab === "LOGS"
                  ? "bg-[#7c4dff] text-white shadow-2xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <History className="size-3" />
              3. SP 배치 실행 로그 ({jobLogs.length})
            </button>
          </div>

          {activeSubTab === "MATERIAL" && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex rounded-md border border-gray-200 bg-white p-0.5 text-[10px]">
                {[
                  { code: "ALL", label: "전체" },
                  { code: "RAW", label: "원재료" },
                  { code: "SUB", label: "부재료" },
                  { code: "HALF", label: "반제품" },
                  { code: "FIN", label: "완제품" },
                ].map((f) => (
                  <button
                    key={f.code}
                    onClick={() => setItemTypeFilter(f.code)}
                    className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                      itemTypeFilter === f.code
                        ? "bg-gray-900 text-white"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="size-3 absolute left-2 top-1.5 text-gray-400" />
                <input
                  type="text"
                  placeholder="품목코드, 품목명, 거래처..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-6 pl-6 pr-2 rounded border border-gray-300 bg-white text-[11px] focus:outline-none focus:border-[#7c4dff]"
                />
              </div>

              <button
                onClick={handleSyncFromErpActuals}
                disabled={isConfirmed || erpSyncing}
                className="inline-flex items-center gap-1 h-6 px-2 rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold disabled:opacity-40 cursor-pointer transition-colors"
                title="ERP 최근 구매입고단가(_TPUBuyingAcc) 및 계정별 실제원가(_TESMCProdFGoodCostResult)로 현재 버전 단가·공정임율을 일괄 갱신합니다."
              >
                <Sparkles className="size-3" />
                {erpSyncing ? "동기화중..." : "ERP 실단가·임율 동기화"}
              </button>

              <button
                onClick={openErpImportModal}
                disabled={isConfirmed}
                className="inline-flex items-center gap-1 h-6 px-2 rounded border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold disabled:opacity-40 cursor-pointer transition-colors"
              >
                <Database className="size-3" /> ERP 품목 불러오기
              </button>

              <button
                type="button"
                onClick={handleAddDraftMaterial}
                disabled={isConfirmed}
                className="inline-flex items-center gap-1 h-6 px-2 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold disabled:opacity-40 cursor-pointer"
                title="시트에 입력 행 추가 (엑셀 다중 행 Ctrl+V 지원)"
              >
                <Plus className="size-3" /> 행추가
              </button>

              <button
                onClick={openCreateMaterialModal}
                disabled={isConfirmed}
                className="inline-flex items-center gap-1 h-6 px-2.5 rounded bg-[#7c4dff] hover:bg-[#6a3de8] text-white font-bold disabled:opacity-40 cursor-pointer"
              >
                <Plus className="size-3" /> 품목 단가 등록
              </button>
            </div>
          )}

          {activeSubTab === "WORKCENTER" && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleSyncFromErpActuals}
                disabled={isConfirmed || erpSyncing}
                className="inline-flex items-center gap-1 h-6 px-2.5 rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold disabled:opacity-40 cursor-pointer transition-colors"
              >
                <Sparkles className="size-3" />
                {erpSyncing ? "산출중..." : "ERP 생산실적·원가 기반 공정임율 자동산출"}
              </button>
              <button
                type="button"
                onClick={handleAddDraftWc}
                disabled={isConfirmed}
                className="inline-flex items-center gap-1 h-6 px-2 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold disabled:opacity-40 cursor-pointer"
                title="시트에 공정 임율 입력 행 추가 (엑셀 다중 행 Ctrl+V 지원)"
              >
                <Plus className="size-3" /> 행추가
              </button>
              <button
                onClick={openCreateWcModal}
                disabled={isConfirmed}
                className="inline-flex items-center gap-1 h-6 px-2.5 rounded bg-[#7c4dff] hover:bg-[#6a3de8] text-white font-bold disabled:opacity-40 cursor-pointer"
              >
                <Plus className="size-3" /> 공정 임율 등록
              </button>
            </div>
          )}
        </div>

        {/* 신규 행 일괄 저장 배너 (품목 단가 / 공정 임율) */}
        {activeSubTab === "MATERIAL" && draftMaterials.length > 0 && (
          <div className="px-3 py-1.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
            <div className="flex items-center gap-2 text-emerald-900">
              <span className="px-1.5 py-0.5 rounded bg-[#009966] text-white font-mono text-[10px] font-bold">
                신규 {draftMaterials.length}행
              </span>
              <span>엑셀에서 여러 행 복사 후 아래 입력 셀에 Ctrl+V로 한 번에 붙여넣을 수 있습니다.</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleAddDraftMaterial}
                className="px-2 py-0.5 rounded border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100 font-semibold cursor-pointer"
              >
                + 행추가
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleSaveDraftMaterials}
                className="px-2.5 py-0.5 rounded bg-[#009966] text-white hover:bg-[#008055] font-bold disabled:opacity-50 cursor-pointer"
              >
                {isPending ? "저장 중..." : `신규 ${draftMaterials.length}행 일괄 저장`}
              </button>
              <button
                type="button"
                onClick={() => setDraftMaterials([])}
                className="px-2 py-0.5 rounded border border-gray-300 bg-white text-gray-600 hover:text-rose-600 cursor-pointer"
              >
                취소
              </button>
            </div>
          </div>
        )}

        {activeSubTab === "WORKCENTER" && draftWcs.length > 0 && (
          <div className="px-3 py-1.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
            <div className="flex items-center gap-2 text-emerald-900">
              <span className="px-1.5 py-0.5 rounded bg-[#009966] text-white font-mono text-[10px] font-bold">
                신규 {draftWcs.length}행
              </span>
              <span>엑셀에서 여러 행 복사 후 아래 입력 셀에 Ctrl+V로 한 번에 붙여넣을 수 있습니다.</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleAddDraftWc}
                className="px-2 py-0.5 rounded border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100 font-semibold cursor-pointer"
              >
                + 행추가
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleSaveDraftWcs}
                className="px-2.5 py-0.5 rounded bg-[#009966] text-white hover:bg-[#008055] font-bold disabled:opacity-50 cursor-pointer"
              >
                {isPending ? "저장 중..." : `신규 ${draftWcs.length}행 일괄 저장`}
              </button>
              <button
                type="button"
                onClick={() => setDraftWcs([])}
                className="px-2 py-0.5 rounded border border-gray-300 bg-white text-gray-600 hover:text-rose-600 cursor-pointer"
              >
                취소
              </button>
            </div>
          </div>
        )}

        {/* 탭 1: 원부재료 및 품목 표준단가 테이블 */}
        {activeSubTab === "MATERIAL" && (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table
              ref={matTableRef}
              data-sheet-can-add-row={isConfirmed ? undefined : "true"}
              className="w-full table-fixed border-collapse text-left text-[11px]"
            >
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-bold sticky top-0 z-10">
                <tr>
                  <th className="px-2 py-1.5 w-[7%] text-red-600 font-extrabold">구분</th>
                  <th className="px-2 py-1.5 w-[9%] text-red-600 font-extrabold">품목코드</th>
                  <th className="px-2 py-1.5 w-[22%] text-red-600 font-extrabold">품목명 / 규격</th>
                  <th className="px-1.5 py-1.5 text-center w-[5%] text-red-600 font-extrabold">단위</th>
                  <th className="px-1.5 py-1.5 text-center w-[5%]">통화</th>
                  <th className="px-2 py-1.5 text-right w-[9%]">외화(기준)단가</th>
                  <th className="px-2 py-1.5 text-right w-[7%]">적용환율</th>
                  <th className="px-1.5 py-1.5 text-right w-[6%]">부대율</th>
                  <th className="px-2 py-1.5 text-right bg-purple-50/60 text-purple-900 w-[11%]">
                    원화 표준단가
                  </th>
                  <th className="px-2 py-1.5 w-[13%]">조달처/생산공정</th>
                  <th className="px-2 py-1.5 text-right w-[6%]">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {draftMaterials.map((dm, dIdx) => {
                  const exRate = getRateForCurrency(dm.currency);
                  const krwPreview = Math.round(dm.foreignUnitPrice * exRate * (1 + dm.importDutyRate / 100));
                  return (
                    <tr key={dm.tempId} className="bg-emerald-50/60">
                      <td className="px-1 py-1">
                        <select
                          value={dm.itemType}
                          onChange={(e) =>
                            setDraftMaterials((prev) =>
                              prev.map((x) => (x.tempId === dm.tempId ? { ...x, itemType: e.target.value } : x))
                            )
                          }
                          onPaste={(e) => handleDraftMatPaste(e, dIdx, "itemType")}
                          className="w-full h-6 px-1 rounded border border-emerald-300 bg-white text-[10px]"
                        >
                          <option value="RAW">RAW</option>
                          <option value="SUB">SUB</option>
                          <option value="HALF">HALF</option>
                          <option value="FIN">FIN</option>
                        </select>
                      </td>
                      <td className="px-1 py-1">
                        <input
                          type="text"
                          value={dm.itemCode}
                          onChange={(e) =>
                            setDraftMaterials((prev) =>
                              prev.map((x) => (x.tempId === dm.tempId ? { ...x, itemCode: e.target.value } : x))
                            )
                          }
                          onPaste={(e) => handleDraftMatPaste(e, dIdx, "itemCode")}
                          placeholder="코드 / Ctrl+V"
                          className="w-full h-6 px-1 rounded border border-emerald-300 bg-white font-mono text-[10.5px]"
                        />
                      </td>
                      <td className="px-1 py-1">
                        <input
                          type="text"
                          value={dm.itemName}
                          onChange={(e) =>
                            setDraftMaterials((prev) =>
                              prev.map((x) => (x.tempId === dm.tempId ? { ...x, itemName: e.target.value } : x))
                            )
                          }
                          onPaste={(e) => handleDraftMatPaste(e, dIdx, "itemName")}
                          placeholder="품목명"
                          className="w-full h-6 px-1.5 rounded border border-emerald-300 bg-white text-[10.5px]"
                        />
                      </td>
                      <td className="px-1 py-1">
                        <input
                          type="text"
                          value={dm.unit}
                          onChange={(e) =>
                            setDraftMaterials((prev) =>
                              prev.map((x) => (x.tempId === dm.tempId ? { ...x, unit: e.target.value } : x))
                            )
                          }
                          onPaste={(e) => handleDraftMatPaste(e, dIdx, "unit")}
                          className="w-full h-6 px-1 text-center rounded border border-emerald-300 bg-white font-mono text-[10px]"
                        />
                      </td>
                      <td className="px-1 py-1">
                        <select
                          value={dm.currency}
                          onChange={(e) =>
                            setDraftMaterials((prev) =>
                              prev.map((x) => (x.tempId === dm.tempId ? { ...x, currency: e.target.value } : x))
                            )
                          }
                          onPaste={(e) => handleDraftMatPaste(e, dIdx, "currency")}
                          className="w-full h-6 px-0.5 rounded border border-emerald-300 bg-white font-mono text-[10px]"
                        >
                          <option value="KRW">KRW</option>
                          <option value="USD">USD</option>
                          <option value="EUR">EUR</option>
                          <option value="JPY">JPY</option>
                          <option value="CNY">CNY</option>
                        </select>
                      </td>
                      <td className="px-1 py-1">
                        <input
                          type="number"
                          value={dm.foreignUnitPrice}
                          onChange={(e) =>
                            setDraftMaterials((prev) =>
                              prev.map((x) =>
                                x.tempId === dm.tempId ? { ...x, foreignUnitPrice: Number(e.target.value) } : x
                              )
                            )
                          }
                          onPaste={(e) => handleDraftMatPaste(e, dIdx, "foreignUnitPrice")}
                          className="w-full h-6 px-1 text-right rounded border border-emerald-300 bg-white font-mono text-[10.5px]"
                        />
                      </td>
                      <td className="px-2 py-1 text-right font-mono text-gray-500">
                        {exRate.toLocaleString()}
                      </td>
                      <td className="px-1 py-1">
                        <input
                          type="number"
                          value={dm.importDutyRate}
                          onChange={(e) =>
                            setDraftMaterials((prev) =>
                              prev.map((x) =>
                                x.tempId === dm.tempId ? { ...x, importDutyRate: Number(e.target.value) } : x
                              )
                            )
                          }
                          onPaste={(e) => handleDraftMatPaste(e, dIdx, "importDutyRate")}
                          className="w-full h-6 px-1 text-right rounded border border-emerald-300 bg-white font-mono text-[10.5px]"
                        />
                      </td>
                      <td className="px-2 py-1 text-right font-mono font-bold text-[#7c4dff] bg-purple-50/40">
                        ₩{krwPreview.toLocaleString()}
                      </td>
                      <td className="px-1 py-1">
                        <input
                          type="text"
                          value={dm.vendorName}
                          onChange={(e) =>
                            setDraftMaterials((prev) =>
                              prev.map((x) => (x.tempId === dm.tempId ? { ...x, vendorName: e.target.value } : x))
                            )
                          }
                          onPaste={(e) => handleDraftMatPaste(e, dIdx, "vendorName")}
                          placeholder="조달처"
                          className="w-full h-6 px-1.5 rounded border border-emerald-300 bg-white text-[10.5px]"
                        />
                      </td>
                      <td className="px-1 py-1 text-right">
                        <button
                          type="button"
                          onClick={() => setDraftMaterials((prev) => prev.filter((x) => x.tempId !== dm.tempId))}
                          className="p-1 rounded text-gray-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="행 제거"
                        >
                          <X className="size-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredMaterials.map((m) => {
                  const typeInfo = ITEM_TYPE_MAP[m.itemType] || ITEM_TYPE_MAP.RAW;
                  return (
                    <tr key={m.id} {...getAuditRowDataAttrs({ updatedAt: m.updatedAt })} className="hover:bg-gray-50/80">
                      <td className="px-2 py-1.5">
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${typeInfo.badge}`}>
                          {typeInfo.label}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 font-mono font-bold text-gray-900 truncate" title={m.itemCode}>
                        {m.itemCode}
                      </td>
                      <td className="px-2 py-1.5 truncate" title={`${m.itemName} ${m.spec || ""}`}>
                        <span className="font-bold text-gray-900">{m.itemName}</span>
                        {m.spec && <span className="text-[10px] text-gray-400 ml-1.5">({m.spec})</span>}
                      </td>
                      <td className="px-1.5 py-1.5 text-center font-mono font-semibold text-gray-600">
                        {m.unit}
                      </td>
                      <td className="px-1.5 py-1.5 text-center">
                        <span className="px-1 py-0.5 rounded bg-gray-100 font-mono text-[9px] font-bold text-gray-700">
                          {m.currency}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-gray-800">
                        {m.foreignUnitPrice.toLocaleString()}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-gray-500">
                        {m.exchangeRate.toLocaleString()}
                      </td>
                      <td className="px-1.5 py-1.5 text-right font-mono text-gray-500">
                        {m.importDutyRate}%
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono font-extrabold text-[#7c4dff] bg-purple-50/30">
                        ₩{Math.round(m.stdUnitPriceKrw).toLocaleString()}
                      </td>
                      <td className="px-2 py-1.5 text-gray-600 truncate" title={`${m.vendorName || ""} ${m.remark || ""}`}>
                        <span>{m.vendorName || "-"}</span>
                        {m.remark && <span className="text-[10px] text-gray-400 ml-1">({m.remark})</span>}
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            onClick={() => openEditMaterialModal(m)}
                            disabled={isConfirmed}
                            className="p-1 rounded hover:bg-gray-100 text-gray-500 hover:text-[#7c4dff] disabled:opacity-30 cursor-pointer"
                            title="수정"
                          >
                            <Edit2 className="size-3" />
                          </button>
                          <button
                            onClick={() => handleDeleteMaterial(m)}
                            disabled={isConfirmed}
                            className="p-1 rounded hover:bg-red-50 text-gray-500 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                            title="삭제"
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
        )}

        {/* 탭 2: 공정(작업장)별 표준 임율 테이블 */}
        {activeSubTab === "WORKCENTER" && (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table
              ref={wcTableRef}
              data-sheet-can-add-row={isConfirmed ? undefined : "true"}
              className="w-full table-fixed border-collapse text-left text-[11px]"
            >
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-bold sticky top-0 z-10">
                <tr>
                  <th className="px-2.5 py-1.5 w-[9%] text-red-600 font-extrabold">공정코드</th>
                  <th className="px-2.5 py-1.5 w-[16%] text-red-600 font-extrabold">공정명 (작업장)</th>
                  <th className="px-2 py-1.5 text-center w-[8%]">시간단위</th>
                  <th className="px-2.5 py-1.5 text-right w-[11%]">직접노무비율</th>
                  <th className="px-2.5 py-1.5 text-right w-[11%]">변동제조경비율</th>
                  <th className="px-2.5 py-1.5 text-right w-[11%]">고정제조경비율</th>
                  <th className="px-2.5 py-1.5 text-right bg-emerald-50/60 text-emerald-900 w-[12%]">
                    시간당 총가공비율
                  </th>
                  <th className="px-2 py-1.5 text-right w-[8%]">월기준시간</th>
                  <th className="px-2.5 py-1.5 w-[8%]">비고</th>
                  <th className="px-2 py-1.5 text-right w-[6%]">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {draftWcs.map((dw, dIdx) => {
                  const totalRate = dw.directLaborRate + dw.varOverheadRate + dw.fixOverheadRate;
                  return (
                    <tr key={dw.tempId} className="bg-emerald-50/60">
                      <td className="px-1 py-1">
                        <input
                          type="text"
                          value={dw.workCenterCode}
                          onChange={(e) =>
                            setDraftWcs((prev) =>
                              prev.map((x) =>
                                x.tempId === dw.tempId ? { ...x, workCenterCode: e.target.value } : x
                              )
                            )
                          }
                          onPaste={(e) => handleDraftWcPaste(e, dIdx, "workCenterCode")}
                          placeholder="공정코드 / Ctrl+V"
                          className="w-full h-6 px-1.5 rounded border border-emerald-300 bg-white font-mono text-[10.5px]"
                        />
                      </td>
                      <td className="px-1 py-1">
                        <input
                          type="text"
                          value={dw.workCenterName}
                          onChange={(e) =>
                            setDraftWcs((prev) =>
                              prev.map((x) =>
                                x.tempId === dw.tempId ? { ...x, workCenterName: e.target.value } : x
                              )
                            )
                          }
                          onPaste={(e) => handleDraftWcPaste(e, dIdx, "workCenterName")}
                          placeholder="공정명"
                          className="w-full h-6 px-1.5 rounded border border-emerald-300 bg-white text-[10.5px]"
                        />
                      </td>
                      <td className="px-1 py-1">
                        <select
                          value={dw.timeUnit}
                          onChange={(e) =>
                            setDraftWcs((prev) =>
                              prev.map((x) => (x.tempId === dw.tempId ? { ...x, timeUnit: e.target.value } : x))
                            )
                          }
                          onPaste={(e) => handleDraftWcPaste(e, dIdx, "timeUnit")}
                          className="w-full h-6 px-1 rounded border border-emerald-300 bg-white font-mono text-[10px]"
                        >
                          <option value="MCH">MCH</option>
                          <option value="MH">MH</option>
                        </select>
                      </td>
                      <td className="px-1 py-1">
                        <input
                          type="number"
                          value={dw.directLaborRate}
                          onChange={(e) =>
                            setDraftWcs((prev) =>
                              prev.map((x) =>
                                x.tempId === dw.tempId ? { ...x, directLaborRate: Number(e.target.value) } : x
                              )
                            )
                          }
                          onPaste={(e) => handleDraftWcPaste(e, dIdx, "directLaborRate")}
                          className="w-full h-6 px-1 text-right rounded border border-emerald-300 bg-white font-mono text-[10.5px]"
                        />
                      </td>
                      <td className="px-1 py-1">
                        <input
                          type="number"
                          value={dw.varOverheadRate}
                          onChange={(e) =>
                            setDraftWcs((prev) =>
                              prev.map((x) =>
                                x.tempId === dw.tempId ? { ...x, varOverheadRate: Number(e.target.value) } : x
                              )
                            )
                          }
                          onPaste={(e) => handleDraftWcPaste(e, dIdx, "varOverheadRate")}
                          className="w-full h-6 px-1 text-right rounded border border-emerald-300 bg-white font-mono text-[10.5px]"
                        />
                      </td>
                      <td className="px-1 py-1">
                        <input
                          type="number"
                          value={dw.fixOverheadRate}
                          onChange={(e) =>
                            setDraftWcs((prev) =>
                              prev.map((x) =>
                                x.tempId === dw.tempId ? { ...x, fixOverheadRate: Number(e.target.value) } : x
                              )
                            )
                          }
                          onPaste={(e) => handleDraftWcPaste(e, dIdx, "fixOverheadRate")}
                          className="w-full h-6 px-1 text-right rounded border border-emerald-300 bg-white font-mono text-[10.5px]"
                        />
                      </td>
                      <td className="px-2 py-1 text-right font-mono font-bold text-emerald-700 bg-emerald-50/40">
                        ₩{totalRate.toLocaleString()}
                      </td>
                      <td className="px-1 py-1">
                        <input
                          type="number"
                          value={dw.stdMonthlyHours}
                          onChange={(e) =>
                            setDraftWcs((prev) =>
                              prev.map((x) =>
                                x.tempId === dw.tempId ? { ...x, stdMonthlyHours: Number(e.target.value) } : x
                              )
                            )
                          }
                          onPaste={(e) => handleDraftWcPaste(e, dIdx, "stdMonthlyHours")}
                          className="w-full h-6 px-1 text-right rounded border border-emerald-300 bg-white font-mono text-[10.5px]"
                        />
                      </td>
                      <td className="px-1 py-1">
                        <input
                          type="text"
                          value={dw.remark}
                          onChange={(e) =>
                            setDraftWcs((prev) =>
                              prev.map((x) => (x.tempId === dw.tempId ? { ...x, remark: e.target.value } : x))
                            )
                          }
                          onPaste={(e) => handleDraftWcPaste(e, dIdx, "remark")}
                          placeholder="비고"
                          className="w-full h-6 px-1 rounded border border-emerald-300 bg-white text-[10.5px]"
                        />
                      </td>
                      <td className="px-1 py-1 text-right">
                        <button
                          type="button"
                          onClick={() => setDraftWcs((prev) => prev.filter((x) => x.tempId !== dw.tempId))}
                          className="p-1 rounded text-gray-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="행 제거"
                        >
                          <X className="size-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {workCenters.map((w) => {
                  const totalRate =
                    w.directLaborRate + w.varOverheadRate + w.fixOverheadRate;
                  return (
                    <tr key={w.id} {...getAuditRowDataAttrs({ updatedAt: w.updatedAt })} className="hover:bg-gray-50/80">
                      <td className="px-2.5 py-1.5 font-mono font-bold text-gray-900 truncate">
                        {w.workCenterCode}
                      </td>
                      <td className="px-2.5 py-1.5 font-bold text-gray-900 truncate" title={w.workCenterName}>
                        {w.workCenterName}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <span className="px-1.5 py-0.5 rounded bg-gray-100 font-mono text-[9px] font-bold">
                          {w.timeUnit === "MCH" ? "MCH(기계)" : "MH(인시)"}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-semibold text-blue-700">
                        ₩{w.directLaborRate.toLocaleString()}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-semibold text-teal-700">
                        ₩{w.varOverheadRate.toLocaleString()}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-semibold text-amber-700">
                        ₩{w.fixOverheadRate.toLocaleString()}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-extrabold text-emerald-700 bg-emerald-50/40">
                        ₩{totalRate.toLocaleString()}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-gray-600">
                        {w.stdMonthlyHours.toLocaleString()} Hr
                      </td>
                      <td className="px-2.5 py-1.5 text-gray-500 truncate" title={w.remark || ""}>
                        {w.remark || "-"}
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            onClick={() => openEditWcModal(w)}
                            disabled={isConfirmed}
                            className="p-1 rounded hover:bg-gray-100 text-gray-500 hover:text-[#7c4dff] disabled:opacity-30 cursor-pointer"
                          >
                            <Edit2 className="size-3" />
                          </button>
                          <button
                            onClick={() => handleDeleteWc(w)}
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
        )}

        {/* 탭 3: SP 배치 실행 로그 */}
        {activeSubTab === "LOGS" && (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-bold sticky top-0 z-10">
                <tr>
                  <th className="px-2.5 py-1.5 w-[14%]">실행일시</th>
                  <th className="px-2.5 py-1.5 w-[20%]">저장 프로시저 (SP)</th>
                  <th className="px-2 py-1.5 w-[8%]">상태</th>
                  <th className="px-2 py-1.5 text-right w-[8%]">처리건수</th>
                  <th className="px-2 py-1.5 text-right w-[8%]">소요시간</th>
                  <th className="px-2.5 py-1.5 w-[34%]">실행 결과 메시지</th>
                  <th className="px-2 py-1.5 w-[8%]">실행자</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {jobLogs.map((l) => (
                  <tr
                    key={l.id}
                    {...getAuditRowDataAttrs({
                      createdAt: l.executedAt,
                      createdBy: l.executedBy,
                      updatedAt: l.executedAt,
                      updatedBy: l.executedBy,
                    })}
                    className="hover:bg-gray-50"
                  >
                    <td className="px-2.5 py-1.5 font-mono text-gray-600 truncate">{l.executedAt}</td>
                    <td className="px-2.5 py-1.5 font-mono font-bold text-[#7c4dff] truncate">
                      {l.procName}
                    </td>
                    <td className="px-2 py-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                          l.status === "SUCCESS"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-red-50 text-red-700 border border-red-200"
                        }`}
                      >
                        {l.status}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono font-bold">
                      {l.processedCount}건
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-gray-600">
                      {l.durationMs} ms
                    </td>
                    <td className="px-2.5 py-1.5 text-gray-800 truncate" title={l.message || ""}>
                      {l.message}
                    </td>
                    <td className="px-2 py-1.5 font-mono text-gray-500 truncate">{l.executedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 모달 1: 신규/복제 버전 생성 모달 */}
      {isVersionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="font-bold text-sm text-gray-900 flex items-center gap-2">
                <Copy className="size-4 text-[#7c4dff]" />
                신규 표준원가 버전 생성 및 SP 기준정보 복제
              </h3>
              <button onClick={() => setIsVersionModalOpen(false)} className="text-gray-400 hover:text-gray-700">
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleCreateVersion} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-red-600 mb-1">버전 코드 *</label>
                  <input
                    type="text"
                    required
                    value={newVerForm.versionCode}
                    onChange={(e) => setNewVerForm({ ...newVerForm, versionCode: e.target.value.toUpperCase() })}
                    placeholder="예: 2026-H2-STD"
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">복제할 원본 버전 (SP)</label>
                  <select
                    value={newVerForm.sourceVersionCode}
                    onChange={(e) => setNewVerForm({ ...newVerForm, sourceVersionCode: e.target.value })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2"
                  >
                    <option value="">복제 안 함 (빈 버전 생성)</option>
                    {versions.map((v) => (
                      <option key={v.versionCode} value={v.versionCode}>
                        {v.versionCode} ({v.versionName})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-red-600 mb-1">버전 명칭 *</label>
                <input
                  type="text"
                  required
                  value={newVerForm.versionName}
                  onChange={(e) => setNewVerForm({ ...newVerForm, versionName: e.target.value })}
                  className="w-full h-8 rounded-lg border border-gray-300 px-2.5"
                />
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block font-bold text-gray-600 mb-1">USD 환율</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newVerForm.usdRate}
                    onChange={(e) => setNewVerForm({ ...newVerForm, usdRate: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2 font-mono text-right"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 mb-1">EUR 환율</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newVerForm.eurRate}
                    onChange={(e) => setNewVerForm({ ...newVerForm, eurRate: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2 font-mono text-right"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 mb-1">JPY 환율</label>
                  <input
                    type="number"
                    step="0.01"
                    value={newVerForm.jpyRate}
                    onChange={(e) => setNewVerForm({ ...newVerForm, jpyRate: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2 font-mono text-right"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 mb-1">CNY 환율</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newVerForm.cnyRate}
                    onChange={(e) => setNewVerForm({ ...newVerForm, cnyRate: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2 font-mono text-right"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsVersionModalOpen(false)}
                  className="h-8 px-4 rounded-lg border border-gray-300 font-bold text-gray-600"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="h-8 px-4 rounded-lg bg-[#7c4dff] text-white font-bold cursor-pointer"
                >
                  버전 생성 및 SP 복제 실행
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 모달 2: 품목 표준단가 등록/수정 모달 */}
      {isMaterialModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="font-bold text-sm text-gray-900 flex items-center gap-2">
                <Package className="size-4 text-[#7c4dff]" />
                품목 및 원부재료 표준단가 {matForm.id ? "수정" : "등록"}
              </h3>
              <button onClick={() => setIsMaterialModalOpen(false)} className="text-gray-400 hover:text-gray-700">
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMaterial} className="space-y-3">
              {/* ERP 품목(duksan_TDAItem) 빠른 검색 자동완성 패널 */}
              {!matForm.id && (
                <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-indigo-900 flex items-center gap-1.5">
                      <Database className="size-3.5 text-indigo-600" />
                      ERP 품목 뷰 (dbo.duksan_TDAItem) 검색하여 자동 채우기
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMaterialModalOpen(false);
                        openErpImportModal();
                      }}
                      className="text-[11px] font-bold text-indigo-700 underline hover:text-indigo-900 cursor-pointer"
                    >
                      다중 선택 일괄 불러오기 창 열기 →
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={singleErpKw}
                      onChange={(e) => setSingleErpKw(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSearchSingleErp();
                        }
                      }}
                      placeholder="ERP 품목번호(ItemNo), 품목명, 규격, CAS No 입력 후 검색..."
                      className="flex-1 h-8 rounded-lg border border-indigo-200 bg-white px-2.5 text-xs focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleSearchSingleErp()}
                      disabled={singleErpLoading}
                      className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer"
                    >
                      {singleErpLoading ? "조회중..." : "ERP 조회"}
                    </button>
                  </div>

                  {singleErpResults.length > 0 && (
                    <div className="max-h-36 overflow-y-auto rounded-lg border border-indigo-200 bg-white divide-y divide-gray-100">
                      {singleErpResults.map((erp) => (
                        <div
                          key={erp.itemSeq}
                          onClick={() => handleApplyErpItemToForm(erp)}
                          className="px-2.5 py-1.5 hover:bg-indigo-50 cursor-pointer flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="truncate">
                            <span className="font-mono font-bold text-indigo-700 mr-1.5">
                              [{erp.itemNo}]
                            </span>
                            <span className="font-bold text-gray-900 mr-1.5">{erp.itemName}</span>
                            <span className="text-gray-500">{erp.spec || ""}</span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 font-semibold text-[10px]">
                              {erp.assetName} → {erp.mappedItemType}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-bold text-[10px]">
                              선택
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-red-600 mb-1">품목코드 *</label>
                  <input
                    type="text"
                    required
                    value={matForm.itemCode}
                    onChange={(e) => setMatForm({ ...matForm, itemCode: e.target.value.toUpperCase() })}
                    placeholder="예: RM-PD-005"
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-red-600 mb-1">품목구분 *</label>
                  <select
                    value={matForm.itemType}
                    onChange={(e) => setMatForm({ ...matForm, itemType: e.target.value })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2 font-bold"
                  >
                    <option value="RAW">원재료 (RAW)</option>
                    <option value="SUB">부재료 (SUB)</option>
                    <option value="HALF">반제품 (HALF)</option>
                    <option value="FIN">완제품 (FIN)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-bold text-red-600 mb-1">품목명 *</label>
                  <input
                    type="text"
                    required
                    value={matForm.itemName}
                    onChange={(e) => setMatForm({ ...matForm, itemName: e.target.value })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-red-600 mb-1">단위 *</label>
                  <input
                    type="text"
                    required
                    value={matForm.unit}
                    onChange={(e) => setMatForm({ ...matForm, unit: e.target.value.toUpperCase() })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">통화</label>
                  <select
                    value={matForm.currency}
                    onChange={(e) => setMatForm({ ...matForm, currency: e.target.value })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2 font-mono font-bold"
                  >
                    <option value="KRW">KRW (원화)</option>
                    <option value="USD">USD (달러)</option>
                    <option value="EUR">EUR (유로)</option>
                    <option value="JPY">JPY (엔화)</option>
                    <option value="CNY">CNY (위안)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">외화(기준)단가</label>
                  <input
                    type="number"
                    step="0.01"
                    value={matForm.foreignUnitPrice}
                    onChange={(e) => setMatForm({ ...matForm, foreignUnitPrice: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono text-right"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">부대비용률 (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={matForm.importDutyRate}
                    onChange={(e) => setMatForm({ ...matForm, importDutyRate: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono text-right"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-purple-50 border border-purple-200 p-3 flex items-center justify-between">
                <span className="font-bold text-purple-900">환산 원화 표준단가 (자동계산):</span>
                <span className="text-base font-black font-mono text-[#7c4dff]">
                  ₩{previewKrwPrice.toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">규격 (Spec)</label>
                  <input
                    type="text"
                    value={matForm.spec}
                    onChange={(e) => setMatForm({ ...matForm, spec: e.target.value })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">조달 거래처명</label>
                  <input
                    type="text"
                    value={matForm.vendorName}
                    onChange={(e) => setMatForm({ ...matForm, vendorName: e.target.value })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsMaterialModalOpen(false)}
                  className="h-8 px-4 rounded-lg border border-gray-300 font-bold text-gray-600"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="h-8 px-4 rounded-lg bg-[#7c4dff] text-white font-bold cursor-pointer"
                >
                  저장하기
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 모달 3: 공정 임율 등록/수정 모달 */}
      {isWcModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="font-bold text-sm text-gray-900 flex items-center gap-2">
                <Factory className="size-4 text-[#7c4dff]" />
                공정(작업장) 표준 임율 및 제조경비 배부율 {wcForm.id ? "수정" : "등록"}
              </h3>
              <button onClick={() => setIsWcModalOpen(false)} className="text-gray-400 hover:text-gray-700">
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleSaveWc} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-red-600 mb-1">공정코드 *</label>
                  <input
                    type="text"
                    required
                    value={wcForm.workCenterCode}
                    onChange={(e) => setWcForm({ ...wcForm, workCenterCode: e.target.value.toUpperCase() })}
                    placeholder="예: WC_SYN_02"
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">기준 시간단위</label>
                  <select
                    value={wcForm.timeUnit}
                    onChange={(e) => setWcForm({ ...wcForm, timeUnit: e.target.value })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2 font-bold"
                  >
                    <option value="MCH">MCH (기계시간 기준)</option>
                    <option value="MH">MH (작업자 인시 기준)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-red-600 mb-1">공정명 (작업장명) *</label>
                <input
                  type="text"
                  required
                  value={wcForm.workCenterName}
                  onChange={(e) => setWcForm({ ...wcForm, workCenterName: e.target.value })}
                  className="w-full h-8 rounded-lg border border-gray-300 px-2.5"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-blue-700 mb-1">직접노무비율(원/Hr)</label>
                  <input
                    type="number"
                    value={wcForm.directLaborRate}
                    onChange={(e) => setWcForm({ ...wcForm, directLaborRate: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono text-right"
                  />
                </div>
                <div>
                  <label className="block font-bold text-teal-700 mb-1">변동경비율(원/Hr)</label>
                  <input
                    type="number"
                    value={wcForm.varOverheadRate}
                    onChange={(e) => setWcForm({ ...wcForm, varOverheadRate: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono text-right"
                  />
                </div>
                <div>
                  <label className="block font-bold text-amber-700 mb-1">고정경비율(원/Hr)</label>
                  <input
                    type="number"
                    value={wcForm.fixOverheadRate}
                    onChange={(e) => setWcForm({ ...wcForm, fixOverheadRate: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono text-right"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-center justify-between">
                <span className="font-bold text-emerald-900">시간당 합계 가공비율:</span>
                <span className="text-base font-black font-mono text-emerald-700">
                  ₩
                  {(
                    Number(wcForm.directLaborRate) +
                    Number(wcForm.varOverheadRate) +
                    Number(wcForm.fixOverheadRate)
                  ).toLocaleString()}{" "}
                  / Hr
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">월 기준 표준조업시간 (Hr)</label>
                  <input
                    type="number"
                    value={wcForm.stdMonthlyHours}
                    onChange={(e) => setWcForm({ ...wcForm, stdMonthlyHours: Number(e.target.value) })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5 font-mono text-right"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">비고</label>
                  <input
                    type="text"
                    value={wcForm.remark}
                    onChange={(e) => setWcForm({ ...wcForm, remark: e.target.value })}
                    className="w-full h-8 rounded-lg border border-gray-300 px-2.5"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsWcModalOpen(false)}
                  className="h-8 px-4 rounded-lg border border-gray-300 font-bold text-gray-600"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="h-8 px-4 rounded-lg bg-[#7c4dff] text-white font-bold cursor-pointer"
                >
                  저장하기
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 모달 4: ERP 품목 마스터(dbo.duksan_TDAItem) 조회 및 일괄 가져오기 모달 */}
      {isErpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-7xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* 헤더 */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 bg-gray-50/70">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[10px] font-bold">
                    dbo.duksan_TDAItem
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-700">
                    ERP 사용중(SMStatus=2001001) 품목 실시간 연동
                  </span>
                </div>
                <h3 className="font-extrabold text-sm text-gray-900 mt-1 flex items-center gap-2">
                  <Database className="size-4 text-indigo-600" />
                  ERP 품목 마스터 조회 및 표준원가 버전({activeVersion?.versionCode}) 일괄 가져오기
                </h3>
              </div>
              <button
                onClick={() => setIsErpModalOpen(false)}
                className="text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X className="size-5" />
              </button>
            </div>

            {/* 검색 및 자산구분 필터 바 */}
            <div className="px-5 py-3 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2 bg-white">
              <div className="inline-flex flex-wrap rounded-lg border border-gray-200 bg-gray-50 p-0.5 text-[11px]">
                {[
                  { code: "ALL", label: "전체 품목" },
                  { code: "RAW", label: "원자재 → 원재료(RAW)" },
                  { code: "SUB", label: "부자재/용기 → 부재료(SUB)" },
                  { code: "HALF", label: "반제품 → 반제품(HALF)" },
                  { code: "FIN", label: "제품 → 완제품(FIN)" },
                  { code: "GOODS", label: "상품 → 완제품(FIN)" },
                ].map((tab) => (
                  <button
                    key={tab.code}
                    type="button"
                    onClick={() => {
                      setErpAssetFilter(tab.code);
                      runErpModalSearch(erpKeyword, tab.code);
                    }}
                    className={`px-2.5 py-1 rounded font-bold cursor-pointer transition ${
                      erpAssetFilter === tab.code
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-72">
                  <Search className="size-3.5 absolute left-2.5 top-2.5 text-gray-400" />
                  <input
                    type="text"
                    value={erpKeyword}
                    onChange={(e) => setErpKeyword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        runErpModalSearch(erpKeyword, erpAssetFilter);
                      }
                    }}
                    placeholder="품목번호(ItemNo), 품목명, 규격, CAS No, 제조사 검색..."
                    className="w-full h-8 pl-8 pr-3 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => runErpModalSearch(erpKeyword, erpAssetFilter)}
                  disabled={erpLoading}
                  className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer"
                >
                  {erpLoading ? "검색중..." : "조회"}
                </button>
              </div>
            </div>

            {/* 결과 그리드 */}
            <div className="flex-1 overflow-y-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-bold sticky top-0 z-10">
                  <tr>
                    <th className="py-2.5 px-3 text-center w-10">선택</th>
                    <th className="py-2.5 px-3">ERP 자산구분 → 원가구분</th>
                    <th className="py-2.5 px-3">품목번호 (ItemNo)</th>
                    <th className="py-2.5 px-3">품목명 (ItemName)</th>
                    <th className="py-2.5 px-3">규격 (Spec) / CAS No</th>
                    <th className="py-2.5 px-2 text-center">단위</th>
                    <th className="py-2.5 px-3">대분류 / 제조사</th>
                    <th className="py-2.5 px-3 text-right w-36">초기 기준단가(원, 선택)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {erpItems.map((it) => {
                    const isChecked = Boolean(selectedErpMap[it.itemNo]);
                    const typeInfo = ITEM_TYPE_MAP[it.mappedItemType] || ITEM_TYPE_MAP.RAW;

                    return (
                      <tr
                        key={it.itemSeq}
                        onClick={() => toggleSelectErpItem(it)}
                        className={`transition ${
                          it.alreadyRegistered
                            ? "bg-gray-50/80 opacity-60 cursor-not-allowed"
                            : isChecked
                              ? "bg-indigo-50/70 hover:bg-indigo-50 cursor-pointer"
                              : "hover:bg-gray-50 cursor-pointer"
                        }`}
                      >
                        <td className="py-2 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                          {it.alreadyRegistered ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              등록됨
                            </span>
                          ) : (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSelectErpItem(it)}
                              className="size-4 accent-indigo-600 cursor-pointer"
                            />
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 text-[10px] font-semibold">
                              {it.assetName}
                            </span>
                            <span className="text-gray-400">→</span>
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${typeInfo.badge}`}>
                              {it.mappedItemType}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-indigo-700">
                          {it.itemNo}
                        </td>
                        <td className="py-2 px-3 font-bold text-gray-900">
                          {it.itemName}
                        </td>
                        <td className="py-2 px-3 text-gray-600">
                          <div>{it.spec || "-"}</div>
                          {it.casNo && (
                            <div className="text-[10px] text-gray-400 font-mono">CAS: {it.casNo}</div>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center font-mono font-semibold text-gray-700">
                          {it.itemUnit}
                        </td>
                        <td className="py-2 px-3 text-gray-600 text-[11px]">
                          <div>{it.itemClassLName || "-"}</div>
                          {it.itemMaker && <div className="text-[10px] text-gray-400">{it.itemMaker}</div>}
                        </td>
                        <td className="py-2 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                          {!it.alreadyRegistered && (
                            <div className="flex flex-col items-end gap-0.5">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                placeholder="0"
                                value={erpPriceInputMap[it.itemNo] ?? it.erpSuggestedPriceKrw ?? ""}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  setErpPriceInputMap((prev) => ({
                                    ...prev,
                                    [it.itemNo]: val,
                                  }));
                                  if (!selectedErpMap[it.itemNo]) {
                                    setSelectedErpMap((prev) => ({
                                      ...prev,
                                      [it.itemNo]: it,
                                    }));
                                  }
                                }}
                                className="w-28 h-7 rounded border border-gray-300 px-2 text-right font-mono text-xs focus:outline-none focus:border-indigo-500 bg-white"
                              />
                              {it.erpPriceSource && (
                                <span className="text-[10px] font-semibold text-emerald-600">
                                  {it.erpPriceSource}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {!erpLoading && erpItems.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-gray-400">
                        조건에 해당하는 ERP 품목(dbo.duksan_TDAItem)이 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* 하단 액션 바 */}
            <div className="px-5 py-3.5 border-t border-gray-200 bg-gray-50 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-gray-600">
                선택된 ERP 품목:{" "}
                <strong className="text-indigo-700 font-extrabold">
                  {Object.keys(selectedErpMap).length}건
                </strong>{" "}
                <span className="text-[11px] text-gray-400 ml-2">
                  (가져온 후에도 그리드에서 외화단가·부대비용률 등을 자유롭게 수정할 수 있습니다)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsErpModalOpen(false)}
                  className="h-8 px-4 rounded-lg border border-gray-300 bg-white font-bold text-gray-600 cursor-pointer"
                >
                  닫기
                </button>
                <button
                  type="button"
                  onClick={handleBulkImportErpItems}
                  disabled={Object.keys(selectedErpMap).length === 0}
                  className="inline-flex items-center gap-1.5 h-8 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-40 cursor-pointer"
                >
                  <Download className="size-3.5" />
                  선택 품목 ({Object.keys(selectedErpMap).length}건) 현재 버전에 일괄 등록
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 토스트 알림 */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-gray-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold">
          <CheckCircle2 className="size-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}

