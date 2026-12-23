"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderPlus,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  getJobSurveyWorkspace,
  saveJobSurvey,
  type JobSurveyWorkspaceDto,
} from "@/app/actions/it/job-survey-actions";
import { isIsoDate, selectableCategories, shiftIsoDate, type WorkCategoryDto } from "@/lib/worklog-parse";
import {
  APPROVER_RANKS,
  buildDutiesFromActualStats,
  buildJobSurveyExcelHtml,
  checkFactBasedWriting,
  clampScore1To5,
  comparePlanVsActual,
  DIFFICULTY_RUBRIC,
  DURATION_UNIT_META,
  DURATION_UNITS,
  emptyJobSurveySpec,
  FREQ_PERIOD_META,
  FREQ_PERIODS,
  inclusiveDaysBetween,
  inferWorkloadFromActual,
  PROFICIENCY_RUBRIC,
  recalculateDuties,
  SURVEY_STATUSES,
  type ActualCategoryStat,
  type DurationUnit,
  type FreqPeriod,
  type JobPurposeItem,
  type JobSurveyDocument,
  type JobSurveyDutyInput,
  type JobSurveySpec,
  type SurveyStatus,
} from "@/lib/job-survey";
import {
  AddTeamCategoryModal,
  JobSurveyGuideModal,
  JobSurveySpecSection,
} from "./it-job-survey-spec-section";

type EvalPeriodKey = "year" | "h1" | "h2" | "days90" | "month" | "custom";

const EVAL_PERIOD_LABELS: Record<EvalPeriodKey, string> = {
  year: "해당연도 전체",
  h1: "상반기 (1~6월)",
  h2: "하반기 (7~12월)",
  days90: "최근 90일",
  month: "이번 달",
  custom: "기간 직접 지정",
};

function computeEvalRange(
  key: EvalPeriodKey,
  year: number,
  today: string,
  custom: { from: string; to: string }
): { from: string; to: string } {
  if (key === "year") {
    const end = today.startsWith(`${year}-`) ? today : `${year}-12-31`;
    return { from: `${year}-01-01`, to: end };
  }
  if (key === "h1") return { from: `${year}-01-01`, to: `${year}-06-30` };
  if (key === "h2") return { from: `${year}-07-01`, to: `${year}-12-31` };
  if (key === "days90") return { from: shiftIsoDate(today, -89), to: today };
  if (key === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  return custom;
}

type DraftFormState = {
  deptName: string;
  jobTitle: string;
  positionName: string;
  supervisorName: string;
  subordinateNames: string;
  reviewer1Name: string;
  reviewer2Name: string;
  status: SurveyStatus;
  jobOverview: string;
  purposes: JobPurposeItem[];
  duties: JobSurveyDutyInput[];
  spec: JobSurveySpec;
  revNo: number;
};

function docToForm(doc: JobSurveyDocument): DraftFormState {
  return {
    deptName: doc.deptName,
    jobTitle: doc.jobTitle,
    positionName: doc.positionName,
    supervisorName: doc.supervisorName,
    subordinateNames: doc.subordinateNames,
    reviewer1Name: doc.reviewer1Name,
    reviewer2Name: doc.reviewer2Name,
    status: doc.status,
    jobOverview: doc.jobOverview,
    purposes: doc.purposes.length > 0 ? doc.purposes : [],
    duties: doc.duties.map((d, i) => ({
      id: d.id || `duty-row-${i}`,
      unitWork: d.unitWork,
      processDesc: d.processDesc,
      categoryCodes: d.categoryCodes,
      approverRank: d.approverRank || doc.positionName || "팀장",
      difficulty: d.difficulty,
      proficiency: d.proficiency,
      freqPeriod: d.freqPeriod,
      freqCount: d.freqCount,
      durationValue: d.durationValue,
      durationUnit: d.durationUnit,
    })),
    spec: doc.spec ?? emptyJobSurveySpec(),
    revNo: doc.revNo,
  };
}

let localDutySeq = 1;

export function ItJobSurveyPanel({
  today,
  reloadSeq,
  onCategoriesChanged,
  onNotify,
}: {
  today: string;
  /** 업무일지가 새로 저장될 때 올라가는 시퀀스 — 실적 비교를 자동 갱신합니다. */
  reloadSeq: number;
  onCategoriesChanged: () => void;
  onNotify: (message: string) => void;
}) {
  const currentYear = Number(today.slice(0, 4)) || new Date().getFullYear();
  const [surveyYear, setSurveyYear] = useState<number>(currentYear);
  const [targetUserId, setTargetUserId] = useState<string>("");
  const [periodKey, setPeriodKey] = useState<EvalPeriodKey>("year");
  const [customRange, setCustomRange] = useState<{ from: string; to: string }>({
    from: `${currentYear}-01-01`,
    to: today,
  });
  const range = useMemo(
    () => computeEvalRange(periodKey, surveyYear, today, customRange),
    [periodKey, surveyYear, today, customRange]
  );

  const [ws, setWs] = useState<JobSurveyWorkspaceDto | null>(null);
  const [form, setForm] = useState<DraftFormState | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchSeq, setFetchSeq] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);
  const [addCatOpen, setAddCatOpen] = useState(false);
  const [showUnitSummary, setShowUnitSummary] = useState(true);
  const [expandedEvidenceIdx, setExpandedEvidenceIdx] = useState<number | null>(null);
  const [isSaving, startSaveTransition] = useTransition();

  // 대상자 또는 기준연도가 바뀔 때만 폼 전체를 서버 문서로 초기화하고,
  // 단순 실적 비교 기간 변경이나 업무일지 추가(reloadSeq) 시에는 작성 중인 폼을 유지한 채 실제 실적(actualStats)만 갱신합니다!
  const docIdentity = `${targetUserId || "__ME__"}:${surveyYear}`;
  const [loadedIdentity, setLoadedIdentity] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getJobSurveyWorkspace({
      targetUserId: targetUserId || undefined,
      surveyYear,
      from: range.from,
      to: range.to,
    })
      .then((res) => {
        if (cancelled) return;
        if (!res.success) {
          setError(res.error);
          return;
        }
        setError(null);
        setWs(res.workspace);
        if (!targetUserId) {
          setTargetUserId(res.workspace.doc.userId);
        }
        const nextId = `${res.workspace.doc.userId}:${res.workspace.doc.surveyYear}`;
        if (loadedIdentity !== nextId || !dirty) {
          setForm(docToForm(res.workspace.doc));
          setLoadedIdentity(nextId);
          setDirty(false);
        }
      })
      .catch(() => {
        if (!cancelled) setError("직무조사표 데이터를 불러오지 못했습니다. 네트워크 상태를 확인해 주세요.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surveyYear, targetUserId, range.from, range.to, reloadSeq, fetchSeq]);

  const updateForm = useCallback((updater: (prev: DraftFormState) => DraftFormState) => {
    setForm((prev) => {
      if (!prev) return prev;
      setDirty(true);
      return updater(prev);
    });
  }, []);

  // 실시간 계산: 빈도·시간·난이도·구분 매핑을 고치는 즉시 업무비중 100%와 계획 대비 실적 편차가 재계산됩니다!
  const computedDuties = useMemo(() => recalculateDuties(form?.duties ?? []), [form?.duties]);
  const periodDays = useMemo(() => inclusiveDaysBetween(range.from, range.to), [range.from, range.to]);
  const liveComparison = useMemo(
    () =>
      comparePlanVsActual({
        duties: computedDuties,
        actualStats: ws?.actualStats ?? [],
        periodDays,
      }),
    [computedDuties, ws?.actualStats, periodDays]
  );

  const writingWarnings = useMemo(() => {
    if (!form) return [];
    return checkFactBasedWriting(
      form.jobOverview,
      ...form.purposes.map((p) => p.purpose),
      ...form.duties.map((d) => d.processDesc)
    );
  }, [form]);

  const existingGroups = useMemo(() => {
    const set = new Set<string>();
    for (const c of ws?.categories ?? []) if (c.group) set.add(c.group);
    for (const d of form?.duties ?? []) if (d.unitWork) set.add(d.unitWork);
    return [...set];
  }, [ws?.categories, form?.duties]);

  const activeCategories = useMemo(
    () => selectableCategories(ws?.categories ?? []),
    [ws?.categories]
  );

  const handleSave = useCallback(() => {
    if (!ws || !form || !ws.canEdit || isSaving) return;
    setError(null);
    startSaveTransition(async () => {
      try {
        const res = await saveJobSurvey({
          targetUserId: ws.doc.userId,
          surveyYear,
          revNo: form.revNo,
          deptName: form.deptName,
          jobTitle: form.jobTitle,
          positionName: form.positionName,
          supervisorName: form.supervisorName,
          subordinateNames: form.subordinateNames,
          reviewer1Name: form.reviewer1Name,
          reviewer2Name: form.reviewer2Name,
          status: form.status,
          jobOverview: form.jobOverview,
          purposes: form.purposes,
          duties: form.duties,
          spec: form.spec,
        });
        if (!res.success) {
          setError(res.error);
          return;
        }
        setForm((prev) =>
          prev
            ? {
                ...prev,
                revNo: res.revNo,
                duties: res.duties.map((d, idx) => ({
                  ...d,
                  id: prev.duties[idx]?.id ?? `duty-saved-${idx}`,
                })),
              }
            : prev
        );
        setDirty(false);
        onNotify(`${surveyYear}년 직무조사표가 저장되었습니다. (업무비중 100.0% 자동 반영)`);
        setFetchSeq((n) => n + 1);
      } catch {
        setError("서버에 연결하지 못해 저장되지 않았습니다. 작성한 내용은 화면에 유지되어 있습니다.");
      }
    });
  }, [ws, form, isSaving, surveyYear, onNotify]);

  // Ctrl+S 단축키 지원
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        if (ws?.canEdit && form) {
          e.preventDefault();
          handleSave();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ws?.canEdit, form, handleSave]);

  const addBlankDuty = () => {
    const defaultRank = form?.positionName || "팀장";
    updateForm((prev) => ({
      ...prev,
      duties: [
        ...prev.duties,
        {
          id: `duty-new-${++localDutySeq}`,
          unitWork: existingGroups[0] || "",
          processDesc: "",
          categoryCodes: [],
          approverRank: defaultRank,
          difficulty: 3,
          proficiency: 3,
          freqPeriod: "MONTH",
          freqCount: 1,
          durationValue: 2,
          durationUnit: "H",
        },
      ],
    }));
  };

  const importFromActualWorklogs = (mode: "replace" | "append_unmapped") => {
    if (!ws || !form) return;
    const defaultRank = form.positionName || "부장";
    if (mode === "replace") {
      if (ws.actualStats.length === 0) {
        setError("선택한 기간에 기록된 업무일지가 없습니다. 먼저 일지를 작성하거나 비교 기간을 넓혀 주세요.");
        return;
      }
      const generated = buildDutiesFromActualStats(ws.actualStats, periodDays, defaultRank);
      const unitSet = [...new Set(generated.map((g) => g.unitWork).filter(Boolean))];
      updateForm((prev) => ({
        ...prev,
        duties: generated,
        purposes:
          prev.purposes.length > 0
            ? prev.purposes
            : unitSet.map((u) => ({ unitWork: u, purpose: "" })),
      }));
      onNotify(`실제 업무일지 ${ws.actualStats.length}개 구분 실적을 기준으로 Ⅳ.직무내용과 업무비중(100%)을 자동 구성했습니다.`);
      return;
    }

    // 미반영 실제 업무만 행으로 추가
    const unmapped = liveComparison.unmappedActuals;
    if (unmapped.length === 0) {
      onNotify("이미 모든 실제 업무일지 구분이 Ⅳ.직무내용에 반영되어 있습니다.");
      return;
    }
    const added: JobSurveyDutyInput[] = unmapped.map((s) => {
      const inferred = inferWorkloadFromActual({
        logCount: s.logCount,
        totalMinutes: s.totalMinutes,
        periodDays,
      });
      return {
        id: `duty-unmapped-${++localDutySeq}`,
        unitWork: s.group || "기타업무",
        processDesc: s.remark ? `${s.categoryName} (${s.remark.slice(0, 100)})` : s.categoryName,
        categoryCodes: s.categoryCode ? [s.categoryCode] : [],
        approverRank: defaultRank,
        difficulty: clampScore1To5(s.avgDifficulty, 3),
        proficiency: 3,
        ...inferred,
      };
    });
    updateForm((prev) => ({ ...prev, duties: [...prev.duties, ...added] }));
    onNotify(`미반영 실제 수행업무 ${added.length}건을 Ⅳ.직무내용에 추가하고 업무비중(100%)을 재산출했습니다.`);
  };

  const addSingleUnmappedStat = (stat: ActualCategoryStat) => {
    if (!form) return;
    const inferred = inferWorkloadFromActual({
      logCount: stat.logCount,
      totalMinutes: stat.totalMinutes,
      periodDays,
    });
    updateForm((prev) => ({
      ...prev,
      duties: [
        ...prev.duties,
        {
          id: `duty-single-${++localDutySeq}`,
          unitWork: stat.group || "기타업무",
          processDesc: stat.remark ? `${stat.categoryName} (${stat.remark.slice(0, 100)})` : stat.categoryName,
          categoryCodes: stat.categoryCode ? [stat.categoryCode] : [],
          approverRank: prev.positionName || "팀장",
          difficulty: clampScore1To5(stat.avgDifficulty, 3),
          proficiency: 3,
          ...inferred,
        },
      ],
    }));
  };

  const syncPurposesFromDuties = () => {
    if (!form) return;
    const units = [...new Set(computedDuties.map((d) => d.unitWork.trim()).filter(Boolean))];
    if (units.length === 0) {
      setError("먼저 Ⅳ.직무내용에 단위업무를 1개 이상 입력해 주세요.");
      return;
    }
    updateForm((prev) => {
      const existingByUnit = new Map(prev.purposes.map((p) => [p.unitWork.trim(), p.purpose]));
      const merged: JobPurposeItem[] = units.map((u) => ({
        unitWork: u,
        purpose: existingByUnit.get(u) ?? "",
      }));
      return { ...prev, purposes: merged };
    });
  };

  const generateOverviewDraft = () => {
    if (!form) return;
    const byUnit = new Map<string, string[]>();
    for (const d of computedDuties) {
      if (!d.unitWork) continue;
      const list = byUnit.get(d.unitWork) ?? [];
      if (d.processDesc && list.length < 4) list.push(d.processDesc);
      byUnit.set(d.unitWork, list);
    }
    if (byUnit.size === 0) {
      setError("Ⅳ.직무내용을 먼저 입력하거나 '일지 실적으로 채우기'를 실행하면 직무개요 초안을 자동 구성할 수 있습니다.");
      return;
    }
    const lines: string[] = [];
    let idx = 1;
    for (const [unit, procs] of byUnit.entries()) {
      lines.push(`${idx}. ${unit}`);
      procs.forEach((p, j) => lines.push(`  ${j + 1}) ${p}`));
      idx += 1;
    }
    updateForm((prev) => ({ ...prev, jobOverview: lines.join("\n") }));
  };

  const handleExportExcel = () => {
    if (!ws || !form) return;
    const exportDoc: JobSurveyDocument = {
      ...ws.doc,
      deptName: form.deptName,
      jobTitle: form.jobTitle,
      positionName: form.positionName,
      supervisorName: form.supervisorName,
      subordinateNames: form.subordinateNames,
      reviewer1Name: form.reviewer1Name,
      reviewer2Name: form.reviewer2Name,
      status: form.status,
      jobOverview: form.jobOverview,
      purposes: form.purposes,
      duties: computedDuties,
      spec: form.spec,
    };
    const html = buildJobSurveyExcelHtml(exportDoc, liveComparison, `${range.from} ~ ${range.to}`);
    const blob = new Blob([html], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `직무조사표_${exportDoc.deptName || "부서"}_${exportDoc.userName}_${surveyYear}.xls`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("인사팀 양식(Ⅰ~Ⅴ장 + 실적 비교표) 엑셀 파일을 내려받았습니다.");
  };

  if (!ws || !form) {
    return (
      <div className="p-6 text-center text-xs text-slate-500">
        {error ? (
          <p className="font-semibold text-rose-700">{error}</p>
        ) : (
          "직무조사표 및 실제 업무일지 비교 데이터를 불러오는 중입니다..."
        )}
      </div>
    );
  }

  const canEdit = ws.canEdit;
  const inputCls =
    "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-600";
  const selectCls =
    "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50";

  return (
    <div className="flex flex-col gap-4 p-3 md:p-4 max-w-[1560px] mx-auto">
      {/* 상단 제어 바: 기준연도 · 대상자(인사평가 열람 겸용) · 실적 비교기간 · 주요 액션 */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-slate-700">기준연도</span>
            <select
              aria-label="기준연도"
              value={surveyYear}
              onChange={(e) => {
                if (dirty && !window.confirm("저장하지 않은 직무조사표 변경사항이 있습니다. 연도를 변경할까요?")) return;
                setSurveyYear(Number(e.target.value));
              }}
              className={selectCls}
            >
              {[currentYear - 1, currentYear, currentYear + 1].map((y) => (
                <option key={y} value={y}>
                  {y}년
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-slate-700">대상자</span>
            <select
              aria-label="직무조사표 대상자"
              value={ws.doc.userId}
              onChange={(e) => {
                if (dirty && !window.confirm("저장하지 않은 변경사항이 있습니다. 다른 구성원을 조회할까요?")) return;
                setTargetUserId(e.target.value);
              }}
              className={selectCls}
            >
              {ws.members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                  {m.positionName ? ` (${m.positionName})` : ""}
                  {m.userId.toLowerCase() === ws.me.userId.toLowerCase() ? " · 본인" : ""}
                </option>
              ))}
            </select>
            {!canEdit && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                <Lock className="size-3" /> 열람 전용 (인사평가 · 검토 모드)
              </span>
            )}
          </div>

          <div className="h-4 w-px bg-slate-200 hidden sm:block" />

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-700">일지 실적 비교 기간</span>
            <select
              aria-label="실적 비교 기간"
              value={periodKey}
              onChange={(e) => setPeriodKey(e.target.value as EvalPeriodKey)}
              className={selectCls}
            >
              {(Object.keys(EVAL_PERIOD_LABELS) as EvalPeriodKey[]).map((k) => (
                <option key={k} value={k}>
                  {EVAL_PERIOD_LABELS[k]}
                </option>
              ))}
            </select>
            {periodKey === "custom" && (
              <>
                <input
                  type="date"
                  aria-label="비교 시작일"
                  value={customRange.from}
                  onChange={(e) => isIsoDate(e.target.value) && setCustomRange((r) => ({ ...r, from: e.target.value }))}
                  className={inputCls}
                />
                <span className="text-xs text-slate-400">~</span>
                <input
                  type="date"
                  aria-label="비교 종료일"
                  value={customRange.to}
                  onChange={(e) => isIsoDate(e.target.value) && setCustomRange((r) => ({ ...r, to: e.target.value }))}
                  className={inputCls}
                />
              </>
            )}
            <span className="text-[11px] text-slate-500">
              ({range.from} ~ {range.to}, {periodDays}일)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <BookOpen className="size-3.5 text-indigo-600" /> 작성지침 · 5단계 기준
          </button>

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setAddCatOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <FolderPlus className="size-3.5 text-emerald-600" /> 부서 구분 추가
              </button>
              <button
                type="button"
                onClick={() =>
                  importFromActualWorklogs(computedDuties.length === 0 ? "replace" : "append_unmapped")
                }
                title="선택 기간의 실제 업무일지 기록(빈도·소요시간)을 분석해 직무내용과 업무비중(100%)을 자동 구성합니다."
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
              >
                <Sparkles className="size-3.5" />
                {computedDuties.length === 0 ? "일지 실적으로 자동 채우기" : "미반영 일지 실적 가져오기"}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
          >
            <Download className="size-3.5" /> 인사팀 양식(.xls)
          </button>

          {canEdit && (
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shadow-2xs"
            >
              <Save className="size-3.5" />
              {isSaving ? "저장 중..." : dirty ? "직무조사표 저장 *" : "저장됨"}
            </button>
          )}

          <button
            type="button"
            aria-label="새로고침"
            onClick={() => setFetchSeq((n) => n + 1)}
            className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertTriangle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {writingWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950 space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="size-3.5 text-amber-700" />
            인사팀 직무조사표 작성지침 점검 안내 (사실·근거 중심 객관적 기술 권장)
          </p>
          <ul className="list-disc pl-5 space-y-0.5 text-amber-900">
            {writingWarnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 상단 인사평가 & 계획 vs 실제 일지 실적 비교 KPI 대시보드 (5개 핵심 지표) */}
      <section aria-label="직무량 및 인사평가 핵심 지표" className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[11px] font-semibold text-slate-500">계획 표준공수 · 업무비중 합계</p>
          <p className="mt-1 text-base font-extrabold text-slate-900">
            {liveComparison.totalPlanAnnualHours.toLocaleString()} H
            <span className="ml-1.5 text-xs font-bold text-indigo-700">
              ({computedDuties.length > 0 ? "100.0%" : "0%"})
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            비교기간 비례 표준 {liveComparison.totalPlanPeriodHours.toLocaleString()} H · 세부업무 {computedDuties.length}개
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[11px] font-semibold text-slate-500">실제 업무일지 실적 (사실 근거)</p>
          <p className="mt-1 text-base font-extrabold text-slate-900">
            {liveComparison.totalActualHours.toLocaleString()} H
            <span className="ml-1.5 text-xs font-bold text-emerald-700">{liveComparison.totalActualLogs}건</span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            고유 업무 {liveComparison.totalActualTasks}건 · 기록일수 {ws.activeWorkDays}일
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[11px] font-semibold text-slate-500">계획 vs 실제 업무비중 일치도</p>
          <p className="mt-1 text-base font-extrabold text-slate-900">
            {liveComparison.totalActualLogs > 0 && computedDuties.length > 0
              ? `${liveComparison.alignmentScorePct.toFixed(1)}%`
              : "-"}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {liveComparison.unmappedActuals.length > 0 ? (
              <span className="font-semibold text-amber-800">
                직무표 미반영 실제 업무 {liveComparison.unmappedActuals.length}개 구분
              </span>
            ) : (
              "일지 구분과 직무내용 매칭 정상"
            )}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[11px] font-semibold text-slate-500">가중 직무난이도 (1~5점 기준)</p>
          <p className="mt-1 text-base font-extrabold text-slate-900">
            계획 {liveComparison.plannedWeightedDifficulty.toFixed(2)}
            <span className="mx-1 text-slate-300">/</span>
            <span className="text-indigo-700">
              실적 {liveComparison.totalActualLogs > 0 ? liveComparison.actualWeightedDifficulty.toFixed(2) : "-"}
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            고난도(4~5점) 비중: 계획 {liveComparison.highDifficultyPlanSharePct}% · 실적{" "}
            {liveComparison.highDifficultyActualSharePct}%
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 col-span-2 lg:col-span-1">
          <p className="text-[11px] font-semibold text-slate-500">가중 업무숙련도 · 숙련 도달기간</p>
          <p className="mt-1 text-base font-extrabold text-slate-900">
            {liveComparison.plannedWeightedProficiency.toFixed(2)} / 5.00
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            표준 숙련 도달기간: {form.spec.masteryMonths ? `${form.spec.masteryMonths}개월` : "Ⅴ장에서 입력"} · 상태:{" "}
            <b>{form.status}</b>
          </p>
        </div>
      </section>

      {/* 단위업무(분야)별 계획 비중 vs 실제 투입 비중 비교 패널 (인사평가 직관적 리뷰용) */}
      {liveComparison.unitRows.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50/80 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <BarChart3 className="size-4 text-indigo-600" />
              <h3 className="text-xs font-bold text-slate-900">
                단위업무별 계획 업무비중(직무조사표) vs 실제 투입 비중(업무일지) 비교
              </h3>
              {liveComparison.usedCountFallbackForWeight && (
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                  작업시간 미입력 일지는 건수 비율로 환산됨
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowUnitSummary((v) => !v)}
              className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
            >
              {showUnitSummary ? "접기" : "펼치기"}
            </button>
          </div>
          {showUnitSummary && (
            <div className="p-3 grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
              {liveComparison.unitRows.map((u) => {
                const delta = u.weightDeltaPct;
                return (
                  <div key={u.unitWork} className="rounded-lg border border-slate-200 p-2.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 truncate">{u.unitWork}</span>
                      <span
                        className={`shrink-0 font-bold ${
                          Math.abs(delta) < 3
                            ? "text-slate-600"
                            : delta > 0
                              ? "text-emerald-700"
                              : "text-amber-700"
                        }`}
                      >
                        {delta > 0 ? `+${delta.toFixed(1)}%p` : `${delta.toFixed(1)}%p`}
                      </span>
                    </div>
                    <div className="space-y-1 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="w-14 text-slate-500">계획 {u.planWeightPct.toFixed(1)}%</span>
                        <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-indigo-500"
                            style={{ width: `${Math.min(100, u.planWeightPct)}%` }}
                          />
                        </div>
                        <span className="w-14 text-right text-slate-500">{u.planAnnualHours}H/년</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-14 text-slate-700 font-semibold">실제 {u.actualWeightPct.toFixed(1)}%</span>
                        <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.min(100, u.actualWeightPct)}%` }}
                          />
                        </div>
                        <span className="w-14 text-right text-slate-700 font-semibold">
                          {u.actualHours}H ({u.actualLogCount}건)
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Ⅰ. 기본사항 */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[13px] font-bold text-slate-900">
            Ⅰ. 기본사항 <span className="ml-1 text-xs font-normal text-slate-500">(직무기술서 + 직무명세서 공통 헤더)</span>
          </h3>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-600">문서 상태:</span>
            <select
              aria-label="문서 상태"
              disabled={!canEdit}
              value={form.status}
              onChange={(e) => updateForm((prev) => ({ ...prev, status: e.target.value as SurveyStatus }))}
              className={selectCls}
            >
              {SURVEY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {ws.doc.updatedAt && <span className="text-[11px] text-slate-400">최근 저장: {ws.doc.updatedAt}</span>}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 mb-1">
              소 속 <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.deptName}
              placeholder="예: IT팀, 인사팀, 내수영업팀"
              onChange={(e) => updateForm((prev) => ({ ...prev, deptName: e.target.value }))}
              className={`${inputCls} w-full`}
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">
              직무명 (단위직무) <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.jobTitle}
              placeholder="예: 전산기획, 시스템운용, 원가관리, 내수영업"
              onChange={(e) => updateForm((prev) => ({ ...prev, jobTitle: e.target.value }))}
              className={`${inputCls} w-full font-semibold`}
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">작성자</label>
            <input type="text" disabled value={ws.doc.userName} className={`${inputCls} w-full`} />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">직 위</label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.positionName}
              placeholder="예: 부장, 수석, 과장, 대리, 사원"
              onChange={(e) => updateForm((prev) => ({ ...prev, positionName: e.target.value }))}
              className={`${inputCls} w-full`}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 mb-1">보고체계 · 직속상사</label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.supervisorName}
              placeholder="예: 홍길동 전무 / 김팀장 부장"
              onChange={(e) => updateForm((prev) => ({ ...prev, supervisorName: e.target.value }))}
              className={`${inputCls} w-full`}
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">보고체계 · 부하직원</label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.subordinateNames}
              placeholder="해당 시 기재 (없으면 비움)"
              onChange={(e) => updateForm((prev) => ({ ...prev, subordinateNames: e.target.value }))}
              className={`${inputCls} w-full`}
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">1차 확인자 (Team장)</label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.reviewer1Name}
              placeholder="초안 면밀 검토 팀장명"
              onChange={(e) => updateForm((prev) => ({ ...prev, reviewer1Name: e.target.value }))}
              className={`${inputCls} w-full`}
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">2차 확인자 (Div장 / 임원)</label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.reviewer2Name}
              placeholder="최종 수정·보완 확인 부문장명"
              onChange={(e) => updateForm((prev) => ({ ...prev, reviewer2Name: e.target.value }))}
              className={`${inputCls} w-full`}
            />
          </div>
        </div>
      </section>

      {/* Ⅱ. 직무개요 & Ⅲ. 직무목적 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[13px] font-bold text-slate-900">Ⅱ. 직무개요</h3>
              <p className="text-[11px] text-slate-500">
                담당업무의 기능과 목적을 중심으로 제3자가 이해할 수 있게 명확히 기술 (“…을 위하여 …을 수행함”)
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={generateOverviewDraft}
                className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Ⅳ장 항목으로 요약 생성
              </button>
            )}
          </div>
          <textarea
            rows={7}
            disabled={!canEdit}
            value={form.jobOverview}
            placeholder={"예) 전사 정보시스템의 안정적 운영과 원가·경영 데이터의 정합성 확보를 위하여 ERP 프로세스 개선, 인프라 보안 운영 및 정보화 기획 업무를 수행함."}
            onChange={(e) => updateForm((prev) => ({ ...prev, jobOverview: e.target.value }))}
            className={`${inputCls} w-full flex-1 resize-y leading-relaxed`}
          />
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[13px] font-bold text-slate-900">Ⅲ. 직무목적</h3>
              <p className="text-[11px] text-slate-500">단위업무별 본원적 미션과 달성하고자 하는 궁극적 목표를 기술합니다.</p>
            </div>
            {canEdit && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={syncPurposesFromDuties}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  단위업무 동기화
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateForm((prev) => ({
                      ...prev,
                      purposes: [...prev.purposes, { unitWork: "", purpose: "" }],
                    }))
                  }
                  className="inline-flex items-center gap-0.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                >
                  <Plus className="size-3.5" /> 목적 추가
                </button>
              </div>
            )}
          </div>

          {form.purposes.length === 0 ? (
            <div className="flex-1 rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 flex items-center justify-center">
              ‘단위업무 동기화’ 또는 ‘+ 목적 추가’를 눌러 단위업무별 달성 목표를 기술해 주세요.
            </div>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {form.purposes.map((p, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    disabled={!canEdit}
                    list="survey-unitwork-list"
                    value={p.unitWork}
                    placeholder="단위업무명"
                    onChange={(e) =>
                      updateForm((prev) => ({
                        ...prev,
                        purposes: prev.purposes.map((item, j) =>
                          j === idx ? { ...item, unitWork: e.target.value } : item
                        ),
                      }))
                    }
                    className={`${inputCls} w-36 font-semibold`}
                  />
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={p.purpose}
                    placeholder="해당 단위업무의 본원적 미션 및 달성 목표"
                    onChange={(e) =>
                      updateForm((prev) => ({
                        ...prev,
                        purposes: prev.purposes.map((item, j) =>
                          j === idx ? { ...item, purpose: e.target.value } : item
                        ),
                      }))
                    }
                    className={`${inputCls} flex-1 min-w-0`}
                  />
                  {canEdit && (
                    <button
                      type="button"
                      aria-label="직무목적 행 삭제"
                      onClick={() =>
                        updateForm((prev) => ({
                          ...prev,
                          purposes: prev.purposes.filter((_, j) => j !== idx),
                        }))
                      }
                      className="rounded p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Ⅳ. 직무내용 (인사팀 직무기술서 정량 시트 + 실제 업무일지 실적·비중 대조) */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50/80 border-b border-slate-200">
          <div>
            <h3 className="text-[13px] font-bold text-slate-900">
              Ⅳ. 직무내용 (단위업무 · 세부수행절차 · 직무량 → 업무비중 100% 자동환산 & 실제 일지 실적 비교)
            </h3>
            <p className="text-[11px] text-slate-500">
              발생빈도(일/주/월/분기/반기/년)와 1회 소요시간(M분/H시간/D일·8H)을 입력하면 <b>연간 공수와 계획 비중(100.0%)</b>이 자동 계산되며,
              연결된 <b>업무일지 구분</b>의 실제 건수·시간·비중과 실시간 비교됩니다.
            </p>
          </div>
          {canEdit && (
            <div className="flex items-center gap-1.5">
              {ws.actualStats.length > 0 && computedDuties.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        "현재 Ⅳ.직무내용 행들을 선택한 기간의 실제 업무일지 실적 기준으로 새로 재구성할까요?"
                      )
                    ) {
                      importFromActualWorklogs("replace");
                    }
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  일지 기준으로 전체 재구성
                </button>
              )}
              <button
                type="button"
                onClick={addBlankDuty}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="size-3.5" /> 세부업무 행 추가
              </button>
            </div>
          )}
        </div>

        <datalist id="survey-unitwork-list">
          {existingGroups.map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>

        <div className="overflow-x-auto">
          <table data-sheet-managed="native" className="w-full min-w-[1260px] border-collapse text-xs">
            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
              <tr>
                <th className="w-9 px-2 py-2 text-center border-r border-slate-200">#</th>
                <th className="w-32 px-2 py-2 text-left border-r border-slate-200">
                  단위업무 <span className="text-rose-600">*</span>
                </th>
                <th className="min-w-60 px-2 py-2 text-left border-r border-slate-200">
                  세부업무 수행절차 (Process) <span className="text-rose-600">*</span>
                </th>
                <th className="w-44 px-2 py-2 text-left border-r border-slate-200">연결 일지 구분 (실적 집계)</th>
                <th className="w-24 px-2 py-2 text-center border-r border-slate-200">전결권자</th>
                <th className="w-32 px-2 py-2 text-center border-r border-slate-200">발생빈도 (횟수·주기)</th>
                <th className="w-32 px-2 py-2 text-center border-r border-slate-200">1회 소요시간</th>
                <th className="w-20 px-2 py-2 text-right border-r border-slate-200 bg-indigo-50/60">연간공수</th>
                <th className="w-20 px-2 py-2 text-right border-r border-slate-200 bg-indigo-50/60">계획비중</th>
                <th className="w-28 px-2 py-2 text-center border-r border-slate-200">난이도 (1~5)</th>
                <th className="w-28 px-2 py-2 text-center border-r border-slate-200">숙련도 (1~5)</th>
                <th className="w-48 px-2 py-2 text-left bg-emerald-50/70 border-r border-slate-200">
                  실제 일지 실적 · 비중 편차
                </th>
                {canEdit && <th className="w-9 px-1 py-2 text-center" />}
              </tr>
            </thead>
            <tbody>
              {computedDuties.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 13 : 12} className="px-4 py-10 text-center text-xs text-slate-500">
                    등록된 직무내용이 없습니다. 상단의 <b>‘일지 실적으로 자동 채우기’</b>를 누르면 그동안 작성한 업무일지로부터
                    단위업무·빈도·소요시간·업무비중(100%)을 한 번에 불러올 수 있습니다.
                  </td>
                </tr>
              ) : (
                computedDuties.flatMap((d, idx) => {
                  const comp = liveComparison.dutyRows[idx];
                  const isEvidenceOpen = expandedEvidenceIdx === idx;
                  const diffMeta = DIFFICULTY_RUBRIC.find((r) => r.level === d.difficulty);
                  const profMeta = PROFICIENCY_RUBRIC.find((r) => r.level === d.proficiency);
                  const patchRow = (patch: Partial<JobSurveyDutyInput>) =>
                    updateForm((prev) => ({
                      ...prev,
                      duties: prev.duties.map((row, j) => (j === idx ? { ...row, ...patch } : row)),
                    }));

                  return [
                    <tr key={d.id || idx} className="border-b border-slate-100 align-top hover:bg-slate-50/50">
                      <td className="px-2 py-2 text-center font-mono text-[11px] text-slate-500 border-r border-slate-100">
                        {idx + 1}
                      </td>
                      <td className="p-1.5 border-r border-slate-100">
                        <input
                          type="text"
                          disabled={!canEdit}
                          list="survey-unitwork-list"
                          value={d.unitWork}
                          placeholder="단위업무"
                          onChange={(e) => patchRow({ unitWork: e.target.value })}
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold focus:border-indigo-500 focus:outline-none disabled:bg-transparent"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-100">
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={d.processDesc}
                          placeholder="구체적 수행 절차 기술 (추측·희망 표현 지양)"
                          onChange={(e) => patchRow({ processDesc: e.target.value })}
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none disabled:bg-transparent"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-100">
                        <select
                          aria-label="연결 일지 구분"
                          disabled={!canEdit}
                          value={d.categoryCodes[0] ?? ""}
                          onChange={(e) =>
                            patchRow({ categoryCodes: e.target.value ? [e.target.value] : [] })
                          }
                          className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none disabled:bg-transparent"
                        >
                          <option value="">자동(이름 매칭)</option>
                          {activeCategories.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.group} · {c.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-1.5 border-r border-slate-100">
                        <input
                          type="text"
                          disabled={!canEdit}
                          list="survey-approver-ranks"
                          value={d.approverRank}
                          onChange={(e) => patchRow({ approverRank: e.target.value })}
                          className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-center text-xs focus:border-indigo-500 focus:outline-none disabled:bg-transparent"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-100">
                        <div className="flex items-center gap-1">
                          <select
                            aria-label="발생 주기"
                            disabled={!canEdit}
                            value={d.freqPeriod}
                            onChange={(e) => patchRow({ freqPeriod: e.target.value as FreqPeriod })}
                            className="rounded border border-slate-200 bg-white px-1 py-1 text-xs"
                          >
                            {FREQ_PERIODS.map((p) => (
                              <option key={p} value={p}>
                                {FREQ_PERIOD_META[p].label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            disabled={!canEdit}
                            value={d.freqCount}
                            onChange={(e) => patchRow({ freqCount: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-14 rounded border border-slate-200 bg-white px-1.5 py-1 text-right text-xs"
                          />
                          <span className="text-[11px] text-slate-500">회</span>
                        </div>
                      </td>
                      <td className="p-1.5 border-r border-slate-100">
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            disabled={!canEdit}
                            value={d.durationValue}
                            onChange={(e) => patchRow({ durationValue: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-14 rounded border border-slate-200 bg-white px-1.5 py-1 text-right text-xs"
                          />
                          <select
                            aria-label="소요시간 단위"
                            disabled={!canEdit}
                            value={d.durationUnit}
                            onChange={(e) => patchRow({ durationUnit: e.target.value as DurationUnit })}
                            className="rounded border border-slate-200 bg-white px-1 py-1 text-xs"
                          >
                            {DURATION_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {DURATION_UNIT_META[u].short}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-xs text-slate-700 bg-indigo-50/30 border-r border-slate-100">
                        {d.annualHours.toFixed(1)}H
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-xs font-extrabold text-indigo-800 bg-indigo-50/30 border-r border-slate-100">
                        {d.weightPct.toFixed(1)}%
                      </td>
                      <td className="p-1.5 border-r border-slate-100" title={diffMeta?.description}>
                        <select
                          aria-label="업무난이도"
                          disabled={!canEdit}
                          value={d.difficulty}
                          onChange={(e) => patchRow({ difficulty: clampScore1To5(e.target.value, 3) })}
                          className="w-full rounded border border-slate-200 bg-white px-1 py-1 text-xs font-semibold"
                        >
                          {DIFFICULTY_RUBRIC.map((r) => (
                            <option key={r.level} value={r.level} title={r.description}>
                              {r.shortLabel}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-1.5 border-r border-slate-100" title={profMeta?.description}>
                        <select
                          aria-label="업무숙련도"
                          disabled={!canEdit}
                          value={d.proficiency}
                          onChange={(e) => patchRow({ proficiency: clampScore1To5(e.target.value, 3) })}
                          className="w-full rounded border border-slate-200 bg-white px-1 py-1 text-xs font-semibold"
                        >
                          {PROFICIENCY_RUBRIC.map((r) => (
                            <option key={r.level} value={r.level} title={r.description}>
                              {r.shortLabel}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1.5 bg-emerald-50/25 border-r border-slate-100">
                        {comp && comp.actualLogCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => setExpandedEvidenceIdx(isEvidenceOpen ? null : idx)}
                            title="클릭하여 실제 수행한 근거 업무 제목 확인"
                            className="w-full text-left cursor-pointer group"
                          >
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-bold text-slate-900">
                                {comp.actualWeightPct.toFixed(1)}% ({comp.actualHours}H · {comp.actualLogCount}건)
                              </span>
                              <span
                                className={`font-bold ${
                                  Math.abs(comp.weightDeltaPct) < 3
                                    ? "text-slate-500"
                                    : comp.weightDeltaPct > 0
                                      ? "text-emerald-700"
                                      : "text-amber-700"
                                }`}
                              >
                                {comp.weightDeltaPct > 0
                                  ? `+${comp.weightDeltaPct.toFixed(1)}%p`
                                  : `${comp.weightDeltaPct.toFixed(1)}%p`}
                              </span>
                            </div>
                            <span className="text-[10px] text-indigo-700 group-hover:underline">
                              {isEvidenceOpen ? "근거 접기 ▲" : `근거 업무 ${comp.sampleTitles.length}건 보기 ▼`}
                            </span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">기간 내 기록 없음</span>
                        )}
                      </td>
                      {canEdit && (
                        <td className="px-1 py-1.5 text-center">
                          <button
                            type="button"
                            aria-label="세부업무 행 삭제"
                            onClick={() =>
                              updateForm((prev) => ({
                                ...prev,
                                duties: prev.duties.filter((_, j) => j !== idx),
                              }))
                            }
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>,
                    isEvidenceOpen && comp && comp.sampleTitles.length > 0 ? (
                      <tr key={`${d.id || idx}-evidence`} className="bg-emerald-50/50 border-b border-emerald-100">
                        <td colSpan={canEdit ? 13 : 12} className="px-4 py-2 text-xs text-slate-700">
                          <span className="font-bold text-emerald-900 mr-2">
                            [실제 업무일지 수행 근거 ({range.from} ~ {range.to})]:
                          </span>
                          {comp.sampleTitles.map((t, k) => (
                            <span
                              key={k}
                              className="inline-block mr-1.5 mb-1 rounded-md border border-emerald-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800"
                            >
                              {t}
                            </span>
                          ))}
                        </td>
                      </tr>
                    ) : null,
                  ];
                })
              )}
            </tbody>
            {computedDuties.length > 0 && (
              <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-xs text-slate-900">
                <tr>
                  <td colSpan={7} className="px-3 py-2 text-right border-r border-slate-200">
                    합 계 (세부업무 {computedDuties.length}건 · 기간 표준공수 {liveComparison.totalPlanPeriodHours}H)
                  </td>
                  <td className="px-2 py-2 text-right font-mono border-r border-slate-200">
                    {liveComparison.totalPlanAnnualHours.toFixed(1)}H
                  </td>
                  <td className="px-2 py-2 text-right font-mono text-indigo-800 border-r border-slate-200">
                    {computedDuties.reduce((s, d) => s + d.weightPct, 0).toFixed(1)}%
                  </td>
                  <td className="px-2 py-2 text-center border-r border-slate-200">
                    가중 {liveComparison.plannedWeightedDifficulty.toFixed(2)}
                  </td>
                  <td className="px-2 py-2 text-center border-r border-slate-200">
                    가중 {liveComparison.plannedWeightedProficiency.toFixed(2)}
                  </td>
                  <td className="px-2 py-2 text-left text-emerald-900 border-r border-slate-200">
                    실제 {liveComparison.totalActualHours}H ({liveComparison.totalActualLogs}건)
                  </td>
                  {canEdit && <td />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <datalist id="survey-approver-ranks">
          {APPROVER_RANKS.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>

        {/* 일지에는 기록됐으나 직무조사표 Ⅳ장에 아직 매핑되지 않은 실제 수행업무 알림 (작성지침 7항: 누락 없는 사실 기술) */}
        {liveComparison.unmappedActuals.length > 0 && (
          <div className="border-t border-amber-200 bg-amber-50/70 px-4 py-3 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-amber-950 flex items-center gap-1.5">
                <FileSpreadsheet className="size-4 text-amber-700" />
                업무일지에는 기록되었으나 직무조사표(Ⅳ.직무내용)에 아직 연결되지 않은 실제 수행업무 ({liveComparison.unmappedActuals.length}개 구분)
              </p>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => importFromActualWorklogs("append_unmapped")}
                  className="rounded-lg bg-amber-700 px-3 py-1 text-xs font-bold text-white hover:bg-amber-800 cursor-pointer"
                >
                  미반영 {liveComparison.unmappedActuals.length}건 모두 직무내용에 추가
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {liveComparison.unmappedActuals.map((u) => (
                <div
                  key={u.categoryCode ?? "uncat"}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-xs"
                >
                  <span className="font-semibold text-slate-800">
                    {u.group} · {u.categoryName}
                  </span>
                  <span className="text-slate-500">
                    ({u.logCount}건 · {u.actualHours}H · 실제비중 {u.actualWeightPct}%)
                  </span>
                  {canEdit && u.categoryCode && (
                    <button
                      type="button"
                      onClick={() => addSingleUnmappedStat(u)}
                      className="ml-1 font-bold text-indigo-700 hover:underline cursor-pointer"
                    >
                      + 행 추가
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {liveComparison.totalActualLogs > 0 && liveComparison.unmappedActuals.length === 0 && computedDuties.length > 0 && (
          <div className="border-t border-emerald-100 bg-emerald-50/50 px-4 py-2 text-xs text-emerald-900 flex items-center gap-1.5">
            <CheckCircle2 className="size-3.5 text-emerald-600" />
            <span>
              선택 기간의 모든 실제 업무일지 기록이 직무조사표 Ⅳ.직무내용과 누락 없이 매칭되어 인사평가 참고 지표로 집계되고 있습니다.
            </span>
          </div>
        )}
      </section>

      {/* Ⅴ. 직무수행요건 (직무명세서) */}
      <JobSurveySpecSection
        spec={form.spec}
        canEdit={canEdit}
        onChange={(nextSpec) => updateForm((prev) => ({ ...prev, spec: nextSpec }))}
      />

      <JobSurveyGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <AddTeamCategoryModal
        open={addCatOpen}
        teamName={ws.team.teamName}
        existingGroups={existingGroups}
        onClose={() => setAddCatOpen(false)}
        onAdded={() => {
          onCategoriesChanged();
          setFetchSeq((n) => n + 1);
          onNotify("새 부서 업무 구분을 등록했습니다.");
        }}
      />
    </div>
  );
}
