"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  RefreshCw,
  Save,
  Trash2,
  Plus,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Info,
} from "lucide-react";
import {
  getSystemCodesData,
  saveSystemCodeSheetBatch,
  deleteSystemCodeRows,
  type SysCodeMajorDTO,
  type SysCodeMinorDTO,
} from "@/app/actions/system-codes";
import { showConfirm } from "@/components/ui/confirm-modal";
import {
  getAuditRowDataAttrs,
  parseExcelClipboardText,
  isMultiCellExcelPaste,
  stripMatchingHeaderRow,
  parseExcelNumber,
  parseExcelBoolean,
  useSheetAddRowEvent,
} from "@/components/ui/sheet-layout";

type DraftMajor = SysCodeMajorDTO & { isNew?: boolean };
type DraftMinor = SysCodeMinorDTO & { isNew?: boolean };

function suggestNextMinorCode(majorCode: string, existingMinors: DraftMinor[]): string {
  if (!majorCode) return "";
  const numericSuffixes: number[] = [];
  for (const m of existingMinors) {
    if (m.minorCode.startsWith(majorCode)) {
      const rest = m.minorCode.slice(majorCode.length);
      if (/^\d+$/.test(rest)) {
        numericSuffixes.push(parseInt(rest, 10));
      }
    }
  }
  const nextNum = numericSuffixes.length > 0 ? Math.max(...numericSuffixes) + 1 : 1;
  return `${majorCode}${String(nextNum).padStart(3, "0")}`;
}

export function SystemCodesScreen({ refreshKey }: { refreshKey?: number }) {
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const [origMajors, setOrigMajors] = useState<SysCodeMajorDTO[]>([]);
  const [origMinors, setOrigMinors] = useState<SysCodeMinorDTO[]>([]);

  const [draftMajors, setDraftMajors] = useState<DraftMajor[]>([]);
  const [draftMinors, setDraftMinors] = useState<DraftMinor[]>([]);

  const [selectedMajorCode, setSelectedMajorCode] = useState<string>("1001");
  const [majorSearchQuery, setMajorSearchQuery] = useState<string>("");
  const [includeInactive, setIncludeInactive] = useState<boolean>(true);
  const [checkedMinorIds, setCheckedMinorIds] = useState<Set<string>>(new Set());

  // 좌측 대분류 하단 'A' 신규 입력 행
  const [newMajorName, setNewMajorName] = useState("");
  const [newMajorCode, setNewMajorCode] = useState("");

  // 우측 소분류 하단 'A' 신규 입력 행
  const [newMinorCode, setNewMinorCode] = useState("");
  const [newMinorName, setNewMinorName] = useState("");
  const [newMinorSort, setNewMinorSort] = useState<string>("");
  const [newMinorRemark, setNewMinorRemark] = useState("");
  const [newMinorDict, setNewMinorDict] = useState("");
  const [newMinorActive, setNewMinorActive] = useState(true);

  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );
  const showToast = useCallback((text: string, type: "success" | "error" = "success") => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadData = useCallback(() => {
    startTransition(async () => {
      try {
        const res = await getSystemCodesData();
        setOrigMajors(res.majors);
        setOrigMinors(res.minors);
        setDraftMajors(res.majors.map((m) => ({ ...m, isNew: false })));
        setDraftMinors(res.minors.map((mn) => ({ ...mn, isNew: false })));
        setSelectedMajorCode((prev) => {
          if (prev && res.majors.some((m) => m.majorCode === prev)) return prev;
          return res.majors[0]?.majorCode || "1001";
        });
        setCheckedMinorIds(new Set());
      } catch (err) {
        console.error("Failed to load system codes:", err);
      } finally {
        setLoading(false);
      }
    });
  }, []);

  useEffect(() => {
    loadData();
  }, [refreshKey, loadData]);

  // 선택된 대분류 변경 시 체크 해제 및 다음 소분류코드 자동 제안
  const minorsOfSelectedMajorAll = useMemo(
    () => draftMinors.filter((m) => m.majorCode === selectedMajorCode),
    [draftMinors, selectedMajorCode]
  );

  useEffect(() => {
    setCheckedMinorIds(new Set());
    const suggested = suggestNextMinorCode(selectedMajorCode, minorsOfSelectedMajorAll);
    setNewMinorCode(suggested);
    const maxSort = minorsOfSelectedMajorAll.reduce(
      (mx, cur) => Math.max(mx, cur.sortOrder || 0),
      0
    );
    setNewMinorSort(String(maxSort + 1));
    setNewMinorName("");
    setNewMinorRemark("");
    setNewMinorDict("");
    setNewMinorActive(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMajorCode]);

  // 좌측 대분류 필터링
  const filteredMajors = useMemo(() => {
    if (!majorSearchQuery.trim()) return draftMajors;
    const q = majorSearchQuery.trim().toLowerCase();
    return draftMajors.filter(
      (m) =>
        m.majorName.toLowerCase().includes(q) ||
        m.majorCode.toLowerCase().includes(q)
    );
  }, [draftMajors, majorSearchQuery]);

  const activeMajor = useMemo(
    () =>
      draftMajors.find((m) => m.majorCode === selectedMajorCode) ||
      filteredMajors[0] ||
      null,
    [draftMajors, selectedMajorCode, filteredMajors]
  );

  // 우측 소분류 필터링 ('미사용내역포함' 체크박스 연동)
  const visibleMinors = useMemo(() => {
    if (!activeMajor) return [];
    return draftMinors
      .filter((mn) => {
        if (mn.majorCode !== activeMajor.majorCode) return false;
        if (!includeInactive && !mn.isActive) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.minorCode.localeCompare(b.minorCode, "ko");
      });
  }, [draftMinors, activeMajor, includeInactive]);

  // 변경사항(Dirty) 감지
  const dirtySummary = useMemo(() => {
    const origMajorMap = new Map(origMajors.map((m) => [m.majorCode, m]));
    const origMinorMap = new Map(origMinors.map((m) => [m.id, m]));

    const changedMajors = draftMajors.filter((d) => {
      if (d.isNew) return true;
      const o = origMajorMap.get(d.majorCode);
      if (!o) return true;
      return (
        d.majorName.trim() !== o.majorName ||
        (d.remark || "") !== (o.remark || "") ||
        d.isActive !== o.isActive
      );
    });

    const changedMinors = draftMinors.filter((d) => {
      if (d.isNew) return true;
      const o = origMinorMap.get(d.id);
      if (!o) return true;
      return (
        d.minorCode.trim() !== o.minorCode ||
        d.minorName.trim() !== o.minorName ||
        Number(d.sortOrder) !== Number(o.sortOrder) ||
        (d.remark || "") !== (o.remark || "") ||
        (d.dictName || "") !== (o.dictName || "") ||
        Boolean(d.isActive) !== Boolean(o.isActive)
      );
    });

    return {
      changedMajors,
      changedMinors,
      totalDirty: changedMajors.length + changedMinors.length,
    };
  }, [draftMajors, draftMinors, origMajors, origMinors]);

  const majorTableRef = useRef<HTMLTableElement>(null);
  const minorTableRef = useRef<HTMLTableElement>(null);
  const newMajorNameRef = useRef<HTMLInputElement>(null);
  const newMinorCodeRef = useRef<HTMLInputElement>(null);

  const focusAddMajorRow = useCallback(() => {
    newMajorNameRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    newMajorNameRef.current?.focus();
  }, []);

  const focusAddMinorRow = useCallback(() => {
    newMinorCodeRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    newMinorCodeRef.current?.focus();
  }, []);

  useSheetAddRowEvent(majorTableRef, focusAddMajorRow);
  useSheetAddRowEvent(minorTableRef, focusAddMinorRow);

  // 엑셀 다중 행 붙여넣기 (대분류 'A' 행: 대분류명, 대분류코드)
  const handleMajorPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    startColIdx: 0 | 1
  ) => {
    const rawText = e.clipboardData.getData("text");
    if (!isMultiCellExcelPaste(rawText)) return;
    const parsed = parseExcelClipboardText(rawText);
    if (parsed.length === 0) return;

    e.preventDefault();
    const { rows, skippedHeader } = stripMatchingHeaderRow(parsed, ["대분류명", "대분류코드"]);
    if (rows.length === 0) return;

    const existingCodes = new Set(draftMajors.map((m) => m.majorCode.toUpperCase()));
    const added: DraftMajor[] = [];
    let nextNum = draftMajors.length + 1;

    for (const r of rows) {
      const name = (startColIdx === 0 ? r[0] : r[1] || r[0] || "").trim();
      let code = (startColIdx === 0 ? r[1] || "" : r[0] || "").trim().toUpperCase();
      if (!name && !code) continue;
      if (!code) {
        do {
          code = String(1000 + nextNum++);
        } while (existingCodes.has(code));
      }
      if (existingCodes.has(code)) continue;
      existingCodes.add(code);
      added.push({
        majorCode: code,
        majorName: name || code,
        sortOrder: draftMajors.length + added.length + 1,
        remark: null,
        isActive: true,
        minorCount: 0,
        isNew: true,
      });
    }

    if (added.length > 0) {
      setDraftMajors((prev) => [...prev, ...added]);
      setSelectedMajorCode(added[0].majorCode);
      setNewMajorName("");
      setNewMajorCode("");
      showToast(
        `엑셀 ${added.length}개 대분류 행을 추가했습니다${skippedHeader ? " (헤더 제외)" : ""}. [저장]을 눌러 반영하세요.`
      );
    } else {
      showToast("중복 코드이거나 유효한 데이터가 없어 추가되지 않았습니다.", "error");
    }
  };

  // 엑셀 다중 행 붙여넣기 (소분류 'A' 행: 소분류코드, 소분류명, 순서, 비고, 사전명, 사용여부)
  const handleMinorPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    startColIdx: number
  ) => {
    if (!activeMajor) return;
    const rawText = e.clipboardData.getData("text");
    if (!isMultiCellExcelPaste(rawText)) return;
    const parsed = parseExcelClipboardText(rawText);
    if (parsed.length === 0) return;

    e.preventDefault();
    const minorLabels = ["소분류코드", "소분류명", "순서", "비고", "사전명", "사용여부"];
    const { rows, skippedHeader } = stripMatchingHeaderRow(parsed, minorLabels.slice(startColIdx));
    if (rows.length === 0) return;

    const currentForMajor = draftMinors.filter((m) => m.majorCode === activeMajor.majorCode);
    const existingMinorCodes = new Set(currentForMajor.map((m) => m.minorCode.toLowerCase()));
    const workingList: DraftMinor[] = [...currentForMajor];
    const added: DraftMinor[] = [];
    let nextSort =
      currentForMajor.length > 0
        ? Math.max(...currentForMajor.map((m) => Number(m.sortOrder) || 0)) + 1
        : 1;

    for (let i = 0; i < rows.length; i++) {
      const cells = rows[i];
      const getCol = (colIdx: number) => {
        const offset = colIdx - startColIdx;
        return offset >= 0 && offset < cells.length ? (cells[offset] ?? "").trim() : "";
      };

      let minorCode = getCol(0);
      const minorName = getCol(1);
      const sortRaw = getCol(2);
      const remark = getCol(3);
      const dictName = getCol(4);
      const activeRaw = getCol(5);

      if (!minorCode && !minorName) continue;
      if (!minorCode) {
        minorCode = suggestNextMinorCode(activeMajor.majorCode, workingList);
      }
      if (existingMinorCodes.has(minorCode.toLowerCase())) continue;
      existingMinorCodes.add(minorCode.toLowerCase());

      const sortOrder = sortRaw ? parseExcelNumber(sortRaw, nextSort) : nextSort;
      nextSort = Math.max(nextSort + 1, sortOrder + 1);

      const newItem: DraftMinor = {
        id: `NEW_MINOR_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        isNew: true,
        majorCode: activeMajor.majorCode,
        minorCode,
        minorName: minorName || minorCode,
        sortOrder,
        remark: remark || minorName || minorCode,
        dictName: dictName || minorName || minorCode,
        isActive: parseExcelBoolean(activeRaw, true),
      };
      workingList.push(newItem);
      added.push(newItem);
    }

    if (added.length > 0) {
      const nextAll = [...draftMinors, ...added];
      setDraftMinors(nextAll);
      setNewMinorCode(suggestNextMinorCode(activeMajor.majorCode, workingList));
      setNewMinorSort(String(nextSort));
      setNewMinorName("");
      setNewMinorRemark("");
      setNewMinorDict("");
      showToast(
        `엑셀 ${added.length}개 소분류 행을 추가했습니다${skippedHeader ? " (헤더 제외)" : ""}. [저장]을 눌러 반영하세요.`
      );
    } else {
      showToast("중복 코드이거나 유효한 데이터가 없어 추가되지 않았습니다.", "error");
    }
  };

  // 좌측 'A' 행에서 신규 대분류 추가
  const handleAppendMajor = () => {
    const code = newMajorCode.trim().toUpperCase();
    const name = newMajorName.trim();
    if (!code || !name) {
      showToast("좌측 하단 [A] 행에 대분류명과 대분류코드를 모두 입력해 주세요.", "error");
      return;
    }
    if (draftMajors.some((m) => m.majorCode.toUpperCase() === code)) {
      showToast(`이미 존재하는 대분류코드입니다: ${code}`, "error");
      return;
    }

    const nextSort = draftMajors.length + 1;
    setDraftMajors((prev) => [
      ...prev,
      {
        majorCode: code,
        majorName: name,
        sortOrder: nextSort,
        remark: null,
        isActive: true,
        minorCount: 0,
        isNew: true,
      },
    ]);
    setSelectedMajorCode(code);
    setNewMajorName("");
    setNewMajorCode("");
    showToast(`'${name} (${code})' 대분류 행이 추가되었습니다. 우측 소분류 입력 후 [저장]을 누르세요.`);
  };

  // 우측 'A' 행에서 신규 소분류 추가
  const handleAppendMinor = () => {
    if (!activeMajor) return;
    const code = newMinorCode.trim();
    const name = newMinorName.trim();
    if (!code || !name) {
      showToast("하단 [A] 행에 소분류코드와 소분류명을 입력해 주세요.", "error");
      return;
    }
    const existsInMajor = draftMinors.some(
      (m) =>
        m.majorCode === activeMajor.majorCode &&
        m.minorCode.toLowerCase() === code.toLowerCase()
    );
    if (existsInMajor) {
      showToast(`해당 대분류 내에 이미 존재하는 소분류코드입니다: ${code}`, "error");
      return;
    }

    const parsedSort = parseInt(newMinorSort, 10);
    const safeSort = Number.isFinite(parsedSort)
      ? parsedSort
      : visibleMinors.length + 1;

    const newItem: DraftMinor = {
      id: `NEW_MINOR_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      isNew: true,
      majorCode: activeMajor.majorCode,
      minorCode: code,
      minorName: name,
      sortOrder: safeSort,
      remark: newMinorRemark.trim() || name,
      dictName: newMinorDict.trim() || name,
      isActive: newMinorActive,
    };

    const nextList = [...draftMinors, newItem];
    setDraftMinors(nextList);

    const updatedForMajor = nextList.filter(
      (m) => m.majorCode === activeMajor.majorCode
    );
    setNewMinorCode(suggestNextMinorCode(activeMajor.majorCode, updatedForMajor));
    setNewMinorSort(String(safeSort + 1));
    setNewMinorName("");
    setNewMinorRemark("");
    setNewMinorDict("");
    setNewMinorActive(true);
  };

  // 저장 실행
  const handleSaveAll = () => {
    // 만약 하단 'A' 행에 입력 중인 값이 있으면 함께 자동 편입
    let majorsToProcess = [...dirtySummary.changedMajors];
    let minorsToProcess = [...dirtySummary.changedMinors];

    if (newMajorCode.trim() && newMajorName.trim()) {
      const cleanCode = newMajorCode.trim().toUpperCase();
      if (!draftMajors.some((m) => m.majorCode.toUpperCase() === cleanCode)) {
        majorsToProcess.push({
          majorCode: cleanCode,
          majorName: newMajorName.trim(),
          sortOrder: draftMajors.length + 1,
          remark: null,
          isActive: true,
          minorCount: 0,
          isNew: true,
        });
        setNewMajorCode("");
        setNewMajorName("");
      }
    }

    if (activeMajor && newMinorCode.trim() && newMinorName.trim()) {
      const cleanMinor = newMinorCode.trim();
      const dup = draftMinors.some(
        (m) =>
          m.majorCode === activeMajor.majorCode &&
          m.minorCode.toLowerCase() === cleanMinor.toLowerCase()
      );
      if (!dup) {
        const parsedSort = parseInt(newMinorSort, 10);
        minorsToProcess.push({
          id: `NEW_MINOR_${Date.now()}`,
          isNew: true,
          majorCode: activeMajor.majorCode,
          minorCode: cleanMinor,
          minorName: newMinorName.trim(),
          sortOrder: Number.isFinite(parsedSort) ? parsedSort : 1,
          remark: newMinorRemark.trim() || newMinorName.trim(),
          dictName: newMinorDict.trim() || newMinorName.trim(),
          isActive: newMinorActive,
        });
        setNewMinorName("");
        setNewMinorRemark("");
        setNewMinorDict("");
      }
    }

    if (majorsToProcess.length === 0 && minorsToProcess.length === 0) {
      showToast("변경된 내역이 없습니다.");
      return;
    }

    startTransition(async () => {
      const res = await saveSystemCodeSheetBatch({
        upsertedMajors: majorsToProcess,
        upsertedMinors: minorsToProcess,
      });

      if (res.success) {
        showToast("시스템 정의 코드가 저장되었습니다.");
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("duksan-syscode-updated"));
        }
        loadData();
      } else {
        showToast(res.error || "저장 실패", "error");
      }
    });
  };

  // 시트삭제 (우측 체크된 소분류가 있으면 소분류 삭제, 없으면 선택된 대분류 삭제 확인)
  const handleDeleteSheet = async () => {
    if (checkedMinorIds.size > 0) {
      const checkedItems = draftMinors.filter((m) => checkedMinorIds.has(m.id));
      const newIds = checkedItems.filter((m) => m.isNew).map((m) => m.id);
      const savedIds = checkedItems.filter((m) => !m.isNew).map((m) => m.id);

      const ok = await showConfirm({
        title: "선택 소분류 코드 삭제",
        message: `선택한 소분류 코드 ${checkedMinorIds.size}건을 삭제하시겠습니까?`,
        confirmText: "삭제",
        variant: "danger",
      });
      if (!ok) return;

      if (newIds.length > 0) {
        setDraftMinors((prev) => prev.filter((m) => !newIds.includes(m.id)));
      }
      if (savedIds.length > 0) {
        startTransition(async () => {
          const res = await deleteSystemCodeRows({ minorIds: savedIds });
          if (res.success) {
            showToast(`소분류 코드 ${checkedMinorIds.size}건이 삭제되었습니다.`);
            if (typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent("duksan-syscode-updated"));
            }
            loadData();
          } else {
            showToast(res.error || "삭제 실패", "error");
          }
        });
      } else {
        setCheckedMinorIds(new Set());
        showToast("작성 중이던 신규 소분류 행이 삭제되었습니다.");
      }
      return;
    }

    if (!activeMajor) return;
    if (activeMajor.majorCode === "1001") {
      showToast(
        "삭제할 우측 소분류 항목의 체크박스를 먼저 선택해 주세요. ('1001 업무구분' 대분류 자체는 시스템 필수 코드입니다.)",
        "error"
      );
      return;
    }

    const ok = await showConfirm({
      title: "대분류 코드 삭제",
      message: `우측에 체크된 소분류가 없습니다.\n현재 선택된 대분류 '${activeMajor.majorName} (${activeMajor.majorCode})'와 하위 소분류를 모두 삭제하시겠습니까?`,
      confirmText: "대분류 삭제",
      variant: "danger",
    });
    if (!ok) return;

    if (activeMajor.isNew) {
      setDraftMajors((prev) =>
        prev.filter((m) => m.majorCode !== activeMajor.majorCode)
      );
      setDraftMinors((prev) =>
        prev.filter((m) => m.majorCode !== activeMajor.majorCode)
      );
      setSelectedMajorCode("1001");
      showToast("작성 중이던 대분류 행이 제거되었습니다.");
      return;
    }

    startTransition(async () => {
      const res = await deleteSystemCodeRows({
        majorCodeToDelete: activeMajor.majorCode,
      });
      if (res.success) {
        showToast(`'${activeMajor.majorName}' 대분류가 삭제되었습니다.`);
        setSelectedMajorCode("1001");
        loadData();
      } else {
        showToast(res.error || "삭제 실패", "error");
      }
    });
  };

  if (loading && draftMajors.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-[var(--muted)] space-y-3">
        <div className="size-8 rounded-full border-2 border-[var(--brand)] border-t-transparent animate-spin" />
        <p className="text-sm font-medium">시스템 정의 코드를 불러오는 중입니다...</p>
      </div>
    );
  }

  const origMinorMap = new Map(origMinors.map((m) => [m.id, m]));

  return (
    <div className="h-[calc(100dvh-76px)] min-h-[540px] w-full flex flex-col gap-1.5 overflow-hidden select-none text-xs">
      {/* 토스트 알림 */}
      {toast && (
        <div
          className={`fixed bottom-7 right-6 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg shadow-xl border text-xs font-semibold animate-in fade-in slide-in-from-bottom-3 ${
            toast.type === "success"
              ? "bg-slate-900 text-white border-slate-700"
              : "bg-rose-600 text-white border-rose-500"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="size-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="size-4 text-white shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* ====================================================================== */}
      {/* 1. K-System 상단 ERP 툴바 (조회 / 저장 / 시트삭제)                      */}
      {/* ====================================================================== */}
      <div className="shrink-0 bg-white border border-slate-300 rounded-md px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[11px] font-bold">
            SYS_CODE_001
          </span>
          <h1 className="font-bold text-sm text-slate-900 tracking-tight">
            시스템 정의 코드
          </h1>
          {activeMajor?.majorCode === "1001" && (
            <span className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
              <Info className="size-3 text-emerald-600 shrink-0" />
              <span>
                [1001 업무구분] 변경 시 &apos;프로그램 등록 관리&apos;의 전체 업무 구분에 실시간 반영됩니다 (사전명 = 영문 모듈키)
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={loadData}
            disabled={isPending}
            className="inline-flex items-center gap-1 h-7 px-3 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`size-3.5 text-teal-600 ${isPending ? "animate-spin" : ""}`}
            />
            <span>조회</span>
          </button>

          <button
            type="button"
            onClick={handleSaveAll}
            disabled={isPending}
            className={`inline-flex items-center gap-1 h-7 px-3.5 rounded border font-bold cursor-pointer transition disabled:opacity-50 ${
              dirtySummary.totalDirty > 0
                ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-xs"
                : "bg-[#2b3a55] hover:bg-slate-800 text-white border-slate-800"
            }`}
          >
            {isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Save className="size-3.5" />
            )}
            <span>
              저장{dirtySummary.totalDirty > 0 ? ` (${dirtySummary.totalDirty})` : ""}
            </span>
          </button>

          {dirtySummary.totalDirty > 0 && (
            <button
              type="button"
              onClick={() => {
                setDraftMajors(origMajors.map((m) => ({ ...m, isNew: false })));
                setDraftMinors(origMinors.map((mn) => ({ ...mn, isNew: false })));
                showToast("변경 사항을 되돌렸습니다.");
              }}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 font-semibold cursor-pointer"
            >
              <RotateCcw className="size-3.5" />
              <span>변경취소</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDeleteSheet}
            disabled={isPending}
            className="inline-flex items-center gap-1 h-7 px-3 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer disabled:opacity-40"
          >
            <Trash2 className="size-3.5" />
            <span>
              시트삭제
              {checkedMinorIds.size > 0 ? ` (${checkedMinorIds.size})` : ""}
            </span>
          </button>
        </div>
      </div>

      {/* ====================================================================== */}
      {/* 2. K-System 좌·우 분할 시트 (좌: 대분류 / 우: 소분류 상세)              */}
      {/* ====================================================================== */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2 overflow-hidden">
        {/* 좌측 영역 (4 cols): 조회조건 + 대분류 시트 */}
        <div className="lg:col-span-4 flex flex-col gap-1.5 min-h-0 overflow-hidden">
          {/* 좌측 상단: ○ 조회조건 박스 */}
          <div className="shrink-0 bg-[#f8f9fb] border border-slate-300 rounded-md p-2.5 space-y-2">
            <div className="font-bold text-slate-700 flex items-center gap-1">
              <span className="size-2 rounded-full border-2 border-indigo-600 inline-block" />
              조회조건
            </div>
            <div className="flex items-center gap-2 pl-2">
              <span className="text-slate-700 font-semibold shrink-0">대분류명</span>
              <input
                type="text"
                value={majorSearchQuery}
                onChange={(e) => setMajorSearchQuery(e.target.value)}
                placeholder="대분류명 또는 코드 검색..."
                className="h-6 flex-1 min-w-0 px-2 rounded border border-slate-300 bg-white text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* 좌측 하단: 대분류 목록 시트 */}
          <div className="flex-1 min-h-0 bg-white border border-slate-300 rounded-md overflow-hidden flex flex-col shadow-2xs">
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto">
              <table
                ref={majorTableRef}
                data-sheet-can-add-row="true"
                className="w-full border-collapse text-xs"
              >
                <thead className="sticky top-0 z-10 bg-[#dce6f1] text-slate-800 border-b border-slate-300 font-bold">
                  <tr className="divide-x divide-slate-300">
                    <th className="py-1.5 px-1.5 w-9 text-center bg-[#cfd8e3]">No</th>
                    <th className="py-1.5 px-2.5 text-left text-red-600 font-extrabold">대분류명</th>
                    <th className="py-1.5 px-2.5 w-24 text-left bg-[#f1f5f9] text-red-600 font-extrabold">
                      대분류코드
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredMajors.map((mj, idx) => {
                    const isSelected = activeMajor?.majorCode === mj.majorCode;
                    return (
                      <tr
                        key={mj.majorCode}
                        {...getAuditRowDataAttrs(mj)}
                        onClick={() => setSelectedMajorCode(mj.majorCode)}
                        className={`divide-x divide-slate-200 cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-[#fff6b3] font-bold"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="py-1 px-1.5 text-center bg-slate-100/90 font-mono text-[11px] text-slate-600">
                          {mj.isNew ? (
                            <span className="text-emerald-700 font-extrabold">N</span>
                          ) : (
                            idx + 1
                          )}
                        </td>
                        <td
                          className={`py-0.5 px-1.5 ${
                            isSelected ? "ring-1 ring-inset ring-sky-600" : ""
                          }`}
                        >
                          <input
                            type="text"
                            value={mj.majorName}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftMajors((prev) =>
                                prev.map((x) =>
                                  x.majorCode === mj.majorCode
                                    ? { ...x, majorName: val }
                                    : x
                                )
                              );
                            }}
                            className="w-full h-6 px-1 bg-transparent rounded focus:bg-white focus:outline-none text-slate-900 font-semibold"
                          />
                        </td>
                        <td className="py-1 px-2.5 font-mono text-slate-700">
                          {mj.majorCode}
                        </td>
                      </tr>
                    );
                  })}

                  {/* K-System 스타일 하단 'A' 대분류 추가 행 */}
                  <tr className="divide-x divide-slate-200 bg-emerald-50/40">
                    <td className="py-1 px-1.5 text-center bg-emerald-100/70 font-mono font-extrabold text-emerald-800">
                      A
                    </td>
                    <td className="py-0.5 px-1">
                      <input
                        ref={newMajorNameRef}
                        type="text"
                        value={newMajorName}
                        onChange={(e) => setNewMajorName(e.target.value)}
                        onPaste={(e) => handleMajorPaste(e, 0)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAppendMajor();
                          }
                        }}
                        placeholder="새 대분류명 입력 (엑셀 Ctrl+V)"
                        className="w-full h-6 px-1.5 rounded border border-dashed border-emerald-300 bg-white text-xs focus:outline-none focus:border-emerald-600"
                      />
                    </td>
                    <td className="py-0.5 px-1">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={newMajorCode}
                          onChange={(e) => setNewMajorCode(e.target.value)}
                          onPaste={(e) => handleMajorPaste(e, 1)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAppendMajor();
                            }
                          }}
                          placeholder="코드"
                          className="w-full h-6 px-1.5 rounded border border-dashed border-emerald-300 bg-white font-mono text-[11px] focus:outline-none focus:border-emerald-600"
                        />
                        <button
                          type="button"
                          onClick={handleAppendMajor}
                          className="h-6 px-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shrink-0"
                          title="대분류 행 추가"
                        >
                          <Plus className="size-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* 우측 영역 (8 cols): 선택 대분류 헤더 + 소분류 상세 시트 */}
        <div className="lg:col-span-8 flex flex-col gap-1.5 min-h-0 overflow-hidden">
          {/* 우측 상단: 대분류명 읽기전용 표시 & [✓] 미사용내역포함 체크박스 (K-System 동일) */}
          <div className="shrink-0 bg-[#f8f9fb] border border-slate-300 rounded-md px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-700">대분류명</span>
                <input
                  type="text"
                  readOnly
                  value={activeMajor ? activeMajor.majorName : ""}
                  className="h-6 w-48 px-2.5 rounded border border-slate-300 bg-[#efefef] text-slate-700 font-semibold text-xs"
                />
              </div>

              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={includeInactive}
                  onChange={(e) => setIncludeInactive(e.target.checked)}
                  className="size-3.5 accent-[#ea580c] cursor-pointer"
                />
                <span>미사용내역포함</span>
              </label>
            </div>

            <div className="text-[11px] text-slate-500">
              대분류코드:{" "}
              <strong className="font-mono text-slate-800">
                {activeMajor?.majorCode || "-"}
              </strong>{" "}
              · 표시 소분류:{" "}
              <strong className="text-indigo-700">{visibleMinors.length}</strong>건
            </div>
          </div>

          {/* 우측 하단: 소분류 시트 테이블 */}
          <div className="flex-1 min-h-0 bg-white border border-slate-300 rounded-md overflow-hidden flex flex-col shadow-2xs">
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto">
              <table
                ref={minorTableRef}
                data-sheet-can-add-row="true"
                className="w-full border-collapse text-xs"
              >
                <thead className="sticky top-0 z-10 bg-[#f1f5f9] text-slate-800 border-b border-slate-300 font-bold">
                  <tr className="divide-x divide-slate-300">
                    <th className="py-1.5 px-1.5 w-8 text-center bg-[#cfd8e3]">
                      <input
                        type="checkbox"
                        checked={
                          visibleMinors.length > 0 &&
                          visibleMinors.every((m) => checkedMinorIds.has(m.id))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setCheckedMinorIds(
                              new Set(visibleMinors.map((m) => m.id))
                            );
                          } else {
                            setCheckedMinorIds(new Set());
                          }
                        }}
                        className="size-3.5 accent-indigo-600 cursor-pointer"
                        title="소분류 전체 선택/해제"
                      />
                    </th>
                    <th className="py-1.5 px-1.5 w-9 text-center bg-[#cfd8e3]">No</th>
                    <th className="py-1.5 px-2.5 w-28 text-center bg-[#dce6f1] text-red-600 font-extrabold">
                      소분류코드
                    </th>
                    <th className="py-1.5 px-2.5 w-44 text-center text-red-600 font-extrabold">소분류명</th>
                    <th className="py-1.5 px-2 w-20 text-center">순서</th>
                    <th className="py-1.5 px-2.5 text-center">비고</th>
                    <th className="py-1.5 px-2.5 w-32 text-center bg-[#e8f2fb]">
                      {activeMajor?.majorCode === "1001"
                        ? "사전명 (모듈키)"
                        : "사전명"}
                    </th>
                    <th className="py-1.5 px-2 w-18 text-center">사용여부</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {visibleMinors.map((mn, idx) => {
                    const isChecked = checkedMinorIds.has(mn.id);
                    const orig = origMinorMap.get(mn.id);
                    const isRowDirty =
                      mn.isNew ||
                      (orig &&
                        (mn.minorCode !== orig.minorCode ||
                          mn.minorName !== orig.minorName ||
                          Number(mn.sortOrder) !== Number(orig.sortOrder) ||
                          (mn.remark || "") !== (orig.remark || "") ||
                          (mn.dictName || "") !== (orig.dictName || "") ||
                          mn.isActive !== orig.isActive));

                    return (
                      <tr
                        key={mn.id}
                        {...getAuditRowDataAttrs(mn)}
                        className={`divide-x divide-slate-200 transition-colors ${
                          isRowDirty
                            ? "bg-amber-50/70"
                            : !mn.isActive
                              ? "bg-slate-50/80 text-slate-400"
                              : "hover:bg-slate-50/70"
                        }`}
                      >
                        <td className="py-1 px-1.5 text-center bg-slate-100/60">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setCheckedMinorIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(mn.id)) next.delete(mn.id);
                                else next.add(mn.id);
                                return next;
                              });
                            }}
                            className="size-3.5 accent-indigo-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-1 px-1.5 text-center bg-slate-100/90 font-mono text-[11px] text-slate-600">
                          {mn.isNew ? (
                            <span className="text-emerald-700 font-extrabold">N</span>
                          ) : (
                            idx + 1
                          )}
                        </td>
                        <td className="py-0.5 px-1.5">
                          <input
                            type="text"
                            value={mn.minorCode}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftMinors((prev) =>
                                prev.map((x) =>
                                  x.id === mn.id ? { ...x, minorCode: val } : x
                                )
                              );
                            }}
                            className="w-full h-6 px-1.5 font-mono bg-transparent rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-500 text-slate-900"
                          />
                        </td>
                        <td className="py-0.5 px-1.5">
                          <input
                            type="text"
                            value={mn.minorName}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftMinors((prev) =>
                                prev.map((x) =>
                                  x.id === mn.id ? { ...x, minorName: val } : x
                                )
                              );
                            }}
                            className="w-full h-6 px-1.5 bg-transparent rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-500 font-semibold text-slate-900"
                          />
                        </td>
                        <td className="py-0.5 px-1.5">
                          <input
                            type="number"
                            value={mn.sortOrder}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setDraftMinors((prev) =>
                                prev.map((x) =>
                                  x.id === mn.id ? { ...x, sortOrder: val } : x
                                )
                              );
                            }}
                            className="w-full h-6 px-1.5 text-right font-mono bg-transparent rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-500 text-slate-800"
                          />
                        </td>
                        <td className="py-0.5 px-1.5">
                          <input
                            type="text"
                            value={mn.remark || ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftMinors((prev) =>
                                prev.map((x) =>
                                  x.id === mn.id ? { ...x, remark: val } : x
                                )
                              );
                            }}
                            className="w-full h-6 px-1.5 bg-transparent rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-500 text-slate-700"
                          />
                        </td>
                        <td className="py-0.5 px-1.5 bg-[#eaf4fc]/70">
                          <input
                            type="text"
                            value={mn.dictName || ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftMinors((prev) =>
                                prev.map((x) =>
                                  x.id === mn.id ? { ...x, dictName: val } : x
                                )
                              );
                            }}
                            placeholder={
                              activeMajor?.majorCode === "1001"
                                ? "예: sale, qc"
                                : "사전명"
                            }
                            className="w-full h-6 px-1.5 bg-transparent rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-500 font-medium text-slate-900"
                          />
                        </td>
                        <td className="py-1 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={mn.isActive}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setDraftMinors((prev) =>
                                prev.map((x) =>
                                  x.id === mn.id ? { ...x, isActive: checked } : x
                                )
                              );
                            }}
                            className="size-3.5 accent-[#1d4ed8] cursor-pointer"
                          />
                        </td>
                      </tr>
                    );
                  })}

                  {/* K-System 스타일 하단 'A' 소분류 추가 행 */}
                  {activeMajor && (
                    <tr className="divide-x divide-slate-200 bg-emerald-50/30">
                      <td className="py-1 px-1.5 text-center bg-slate-100">
                        <button
                          type="button"
                          onClick={handleAppendMinor}
                          className="p-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                          title="소분류 행 추가"
                        >
                          <Plus className="size-3" />
                        </button>
                      </td>
                      <td className="py-1 px-1.5 text-center bg-slate-100 font-mono font-extrabold text-emerald-800">
                        A
                      </td>
                      <td className="py-0.5 px-1.5">
                        <input
                          ref={newMinorCodeRef}
                          type="text"
                          value={newMinorCode}
                          onChange={(e) => setNewMinorCode(e.target.value)}
                          onPaste={(e) => handleMinorPaste(e, 0)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAppendMinor();
                            }
                          }}
                          placeholder="소분류코드"
                          className="w-full h-6 px-1.5 rounded border border-dashed border-emerald-300 bg-white font-mono text-xs focus:outline-none focus:border-emerald-600"
                        />
                      </td>
                      <td className="py-0.5 px-1.5">
                        <input
                          type="text"
                          value={newMinorName}
                          onChange={(e) => setNewMinorName(e.target.value)}
                          onPaste={(e) => handleMinorPaste(e, 1)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAppendMinor();
                            }
                          }}
                          placeholder="새 소분류명 (엑셀 Ctrl+V)"
                          className="w-full h-6 px-1.5 rounded border border-dashed border-emerald-300 bg-white text-xs focus:outline-none focus:border-emerald-600"
                        />
                      </td>
                      <td className="py-0.5 px-1.5">
                        <input
                          type="number"
                          value={newMinorSort}
                          onChange={(e) => setNewMinorSort(e.target.value)}
                          onPaste={(e) => handleMinorPaste(e, 2)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAppendMinor();
                            }
                          }}
                          className="w-full h-6 px-1.5 text-right rounded border border-dashed border-emerald-300 bg-white font-mono text-xs focus:outline-none focus:border-emerald-600"
                        />
                      </td>
                      <td className="py-0.5 px-1.5">
                        <input
                          type="text"
                          value={newMinorRemark}
                          onChange={(e) => setNewMinorRemark(e.target.value)}
                          onPaste={(e) => handleMinorPaste(e, 3)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAppendMinor();
                            }
                          }}
                          placeholder="비고..."
                          className="w-full h-6 px-1.5 rounded border border-dashed border-emerald-300 bg-white text-xs focus:outline-none focus:border-emerald-600"
                        />
                      </td>
                      <td className="py-0.5 px-1.5 bg-[#eaf4fc]/70">
                        <input
                          type="text"
                          value={newMinorDict}
                          onChange={(e) => setNewMinorDict(e.target.value)}
                          onPaste={(e) => handleMinorPaste(e, 4)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAppendMinor();
                            }
                          }}
                          placeholder={
                            activeMajor.majorCode === "1001"
                              ? "영문키(예: qc)"
                              : "사전명..."
                          }
                          className="w-full h-6 px-1.5 rounded border border-dashed border-sky-300 bg-white text-xs focus:outline-none focus:border-sky-600"
                        />
                      </td>
                      <td className="py-1 px-2 text-center">
                        <input
                          type="checkbox"
                          checked={newMinorActive}
                          onChange={(e) => setNewMinorActive(e.target.checked)}
                          className="size-3.5 accent-[#1d4ed8] cursor-pointer"
                        />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

