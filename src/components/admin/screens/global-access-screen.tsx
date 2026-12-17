"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  Globe,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  RotateCcw,
  Save,
  Lock,
  Unlock,
  Sparkles,
  Settings2,
} from "lucide-react";
import {
  getGlobalServiceAccessData,
  saveGlobalServiceAccess,
  bulkUpdateGlobalServiceAccess,
  resetGlobalServiceAccess,
  type GlobalServiceAccessRow,
  type GlobalServiceAccessSummary,
} from "@/app/actions/global-access";
import { getAuditRowDataAttrs } from "@/components/ui/sheet-layout";
import { AiEngineConfigModal } from "@/components/ai/ai-engine-config-modal";

type FilterMode = "all" | "configured" | "bi" | "wms" | "ai" | "portalBlocked";

export function GlobalAccessScreen({ refreshKey = 0 }: { refreshKey?: number }) {
  const [rows, setRows] = useState<GlobalServiceAccessRow[]>([]);
  const [summary, setSummary] = useState<GlobalServiceAccessSummary>({
    totalUsers: 0,
    configuredCount: 0,
    portalAllowedCount: 0,
    biAllowedCount: 0,
    wmsAllowedCount: 0,
    aiAllowedCount: 0,
  });
  const [dbName, setDbName] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [remarkDrafts, setRemarkDrafts] = useState<Record<string, string>>({});
  const [aiConfigOpen, setAiConfigOpen] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await getGlobalServiceAccessData();
    if (!res.success) {
      setError(res.error || "데이터를 불러오지 못했습니다.");
      setLoading(false);
      return;
    }
    setRows(res.rows);
    setSummary(res.summary);
    setDbName(res.dbName || "");
    const nextDrafts: Record<string, string> = {};
    for (const r of res.rows) {
      nextDrafts[r.userId] = r.remark || "";
    }
    setRemarkDrafts(nextDrafts);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, refreshKey]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterMode === "configured" && !r.configured) return false;
      if (filterMode === "bi" && !r.canAccessBi) return false;
      if (filterMode === "wms" && !r.canAccessWms) return false;
      if (filterMode === "ai" && !r.canAccessAi) return false;
      if (filterMode === "portalBlocked" && r.canAccessPortal) return false;
      if (!q) return true;
      return (
        r.userId.toLowerCase().includes(q) ||
        r.userName.toLowerCase().includes(q) ||
        r.remark.toLowerCase().includes(q) ||
        r.groups.some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [rows, search, filterMode]);

  const allVisibleSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selectedIds.has(r.userId));

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const r of filteredRows) next.delete(r.userId);
      } else {
        for (const r of filteredRows) next.add(r.userId);
      }
      return next;
    });
  };

  const toggleSelectOne = (userId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const handleTogglePermission = async (
    row: GlobalServiceAccessRow,
    field: "canAccessPortal" | "canAccessBi" | "canAccessWms" | "canAccessAi"
  ) => {
    setSavingUserId(row.userId);
    const nextVal = !row[field];
    const payload = {
      userId: row.userId,
      canAccessPortal: field === "canAccessPortal" ? nextVal : row.canAccessPortal,
      canAccessBi: field === "canAccessBi" ? nextVal : row.canAccessBi,
      canAccessWms: field === "canAccessWms" ? nextVal : row.canAccessWms,
      canAccessAi: field === "canAccessAi" ? nextVal : row.canAccessAi,
      remark: remarkDrafts[row.userId] ?? row.remark,
    };

    const res = await saveGlobalServiceAccess(payload);
    setSavingUserId(null);

    if (!res.success) {
      setError(res.error || "권한 저장 실패");
      return;
    }

    const svcLabel =
      field === "canAccessPortal"
        ? "덕산 포탈"
        : field === "canAccessBi"
          ? "DUKSAN BI"
          : field === "canAccessWms"
            ? "Duksan WMS"
            : "AI 챗봇";
    showToast(
      `${row.userName}(${row.userId}) — ${svcLabel} ${nextVal ? "접근 허용" : "접근 차단"} 반영 완료`
    );
    await loadData();
  };

  const handleSaveRemark = async (row: GlobalServiceAccessRow) => {
    setSavingUserId(row.userId);
    const res = await saveGlobalServiceAccess({
      userId: row.userId,
      canAccessPortal: row.canAccessPortal,
      canAccessBi: row.canAccessBi,
      canAccessWms: row.canAccessWms,
      canAccessAi: row.canAccessAi,
      remark: remarkDrafts[row.userId] ?? "",
    });
    setSavingUserId(null);
    if (!res.success) {
      setError(res.error || "비고 저장 실패");
      return;
    }
    showToast(`${row.userName}(${row.userId}) 설정을 저장했습니다.`);
    await loadData();
  };

  const handleReset = async (row: GlobalServiceAccessRow) => {
    setSavingUserId(row.userId);
    const res = await resetGlobalServiceAccess(row.userId);
    setSavingUserId(null);
    if (!res.success) {
      setError(res.error || "초기화 실패");
      return;
    }
    showToast(`${row.userName}(${row.userId}) 개별 설정을 기본 정책으로 초기화했습니다.`);
    await loadData();
  };

  const handleBulk = async (service: "portal" | "bi" | "wms" | "ai", allowed: boolean) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkBusy(true);
    const res = await bulkUpdateGlobalServiceAccess({ userIds: ids, service, allowed });
    setBulkBusy(false);
    if (!res.success) {
      setError(res.error || "일괄 변경 실패");
      return;
    }
    const label =
      service === "portal"
        ? "덕산 포탈"
        : service === "bi"
          ? "DUKSAN BI"
          : service === "wms"
            ? "Duksan WMS"
            : "AI 챗봇";
    showToast(`선택된 ${res.updatedCount}명의 ${label} 권한을 '${allowed ? "허용" : "차단"}'으로 일괄 반영했습니다.`);
    setSelectedIds(new Set());
    await loadData();
  };

  return (
    <div className="h-full flex flex-col bg-gray-50 text-gray-900 overflow-hidden">
      {/* 상단 헤더 */}
      <div className="shrink-0 bg-white border-b border-gray-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-teal-50 text-teal-700 border border-teal-200">
            <Globe className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-gray-900">
                글로벌 포털 서비스 접근 권한 관리
              </h1>
              {dbName && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  DB: {dbName}
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Duksan Global Portal 로그인 시 ERP 계정별 <strong>덕산 포탈 · DUKSAN BI · Duksan WMS · AI 챗봇</strong> 접근 가능 여부를 제어합니다. (미등록 일반 사용자 기본값: 포탈 허용, BI·WMS·AI 챗봇 차단)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAiConfigOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-violet-300 bg-violet-50 hover:bg-violet-100 text-violet-800 cursor-pointer"
          >
            <Settings2 className="size-3.5 text-violet-600" />
            AI 엔진 설정
          </button>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            새로고침
          </button>
        </div>
      </div>

      {/* KPI 카드 */}
      <div className="shrink-0 px-5 pt-3 pb-2 grid grid-cols-2 sm:grid-cols-6 gap-2.5">
        <div className="bg-white rounded-lg border border-gray-200 px-3.5 py-2.5">
          <div className="text-[11px] text-gray-500 font-medium">전체 ERP 사용자</div>
          <div className="text-lg font-bold text-gray-900 mt-0.5">{summary.totalUsers}명</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 px-3.5 py-2.5">
          <div className="text-[11px] text-gray-500 font-medium">개별 권한 설정</div>
          <div className="text-lg font-bold text-indigo-700 mt-0.5">{summary.configuredCount}명</div>
        </div>
        <div className="bg-white rounded-lg border border-teal-200 px-3.5 py-2.5">
          <div className="text-[11px] text-teal-700 font-semibold">덕산 포탈 허용</div>
          <div className="text-lg font-bold text-teal-800 mt-0.5">{summary.portalAllowedCount}명</div>
        </div>
        <div className="bg-white rounded-lg border border-blue-200 px-3.5 py-2.5">
          <div className="text-[11px] text-blue-700 font-semibold">DUKSAN BI 허용</div>
          <div className="text-lg font-bold text-blue-800 mt-0.5">{summary.biAllowedCount}명</div>
        </div>
        <div className="bg-white rounded-lg border border-purple-200 px-3.5 py-2.5">
          <div className="text-[11px] text-purple-700 font-semibold">Duksan WMS 허용</div>
          <div className="text-lg font-bold text-purple-800 mt-0.5">{summary.wmsAllowedCount}명</div>
        </div>
        <div className="bg-white rounded-lg border border-violet-200 px-3.5 py-2.5">
          <div className="text-[11px] text-violet-700 font-semibold flex items-center gap-1">
            <Sparkles className="size-3 text-violet-600" />
            AI 챗봇 허용
          </div>
          <div className="text-lg font-bold text-violet-800 mt-0.5">{summary.aiAllowedCount}명</div>
        </div>
      </div>

      {/* 검색/필터 + 일괄 적용 바 */}
      <div className="shrink-0 px-5 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="size-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ID, 성명, 권한그룹, 비고 검색..."
              className="pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white w-60 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
            />
          </div>
          <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5 text-xs">
            {(
              [
                ["all", "전체"],
                ["configured", "개별 설정"],
                ["bi", "BI 허용"],
                ["wms", "WMS 허용"],
                ["ai", "AI 허용"],
                ["portalBlocked", "포탈 차단"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterMode(key)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  filterMode === key
                    ? "bg-slate-800 text-white"
                    : "text-gray-600 hover:bg-gray-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-xs text-gray-500">표시: {filteredRows.length}명</span>
        </div>

        {selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-800 text-white px-3 py-1.5 rounded-lg text-xs">
            <ShieldCheck className="size-3.5 text-teal-300" />
            <span className="font-semibold mr-1">{selectedIds.size}명 선택:</span>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => handleBulk("portal", true)}
              className="px-2 py-0.5 rounded bg-teal-600 hover:bg-teal-500 font-medium"
            >
              포탈 허용
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => handleBulk("portal", false)}
              className="px-2 py-0.5 rounded bg-slate-600 hover:bg-slate-500 font-medium"
            >
              포탈 차단
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => handleBulk("bi", true)}
              className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 font-medium"
            >
              BI 허용
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => handleBulk("bi", false)}
              className="px-2 py-0.5 rounded bg-slate-600 hover:bg-slate-500 font-medium"
            >
              BI 차단
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => handleBulk("wms", true)}
              className="px-2 py-0.5 rounded bg-purple-600 hover:bg-purple-500 font-medium"
            >
              WMS 허용
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => handleBulk("wms", false)}
              className="px-2 py-0.5 rounded bg-slate-600 hover:bg-slate-500 font-medium"
            >
              WMS 차단
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => handleBulk("ai", true)}
              className="px-2 py-0.5 rounded bg-violet-600 hover:bg-violet-500 font-medium"
            >
              AI 허용
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => handleBulk("ai", false)}
              className="px-2 py-0.5 rounded bg-slate-600 hover:bg-slate-500 font-medium"
            >
              AI 차단
            </button>
          </div>
        )}
      </div>

      {/* 알림 / 오류 */}
      {error && (
        <div className="mx-5 mb-2 px-3.5 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <XCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {toast && (
        <div className="mx-5 mb-2 px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* 테이블 */}
      <div className="flex-1 min-h-0 px-5 pb-4 overflow-hidden">
        <div className="h-full bg-white rounded-xl border border-gray-200 overflow-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-100 border-b border-gray-200 text-gray-700">
              <tr>
                <th className="py-2.5 px-3 text-center w-10">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    aria-label="전체 선택"
                  />
                </th>
                <th className="py-2.5 px-3 text-left font-semibold">ERP ID</th>
                <th className="py-2.5 px-3 text-left font-semibold">사용자명</th>
                <th className="py-2.5 px-3 text-left font-semibold">권한 그룹</th>
                <th className="py-2.5 px-3 text-center font-semibold">상태</th>
                <th className="py-2.5 px-3 text-center font-semibold text-teal-800">
                  덕산 포탈
                </th>
                <th className="py-2.5 px-3 text-center font-semibold text-blue-800">
                  DUKSAN BI
                </th>
                <th className="py-2.5 px-3 text-center font-semibold text-purple-800">
                  Duksan WMS
                </th>
                <th className="py-2.5 px-3 text-center font-semibold text-violet-800">
                  AI 챗봇
                </th>
                <th className="py-2.5 px-3 text-left font-semibold min-w-[200px]">비고 / 사유</th>
                <th className="py-2.5 px-3 text-center font-semibold w-24">작업</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-gray-400">
                    ERP 사용자 및 글로벌 권한 정보를 불러오는 중...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-gray-400">
                    조건에 해당하는 사용자가 없습니다.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const busy = savingUserId === row.userId;
                  const draft = remarkDrafts[row.userId] ?? "";
                  const dirtyRemark = draft !== (row.remark || "");

                  return (
                    <tr
                      key={row.userId}
                      {...getAuditRowDataAttrs({
                        createdAt: row.createdAt,
                        updatedAt: row.updatedAt,
                        updatedBy: row.updatedBy,
                      })}
                      className={`hover:bg-slate-50/80 ${
                        selectedIds.has(row.userId) ? "bg-teal-50/40" : ""
                      }`}
                    >
                      <td className="py-2 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(row.userId)}
                          onChange={() => toggleSelectOne(row.userId)}
                          aria-label={`${row.userId} 선택`}
                        />
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-gray-900">
                        {row.userId}
                      </td>
                      <td className="py-2 px-3 font-medium text-gray-800">{row.userName}</td>
                      <td className="py-2 px-3">
                        <div className="flex flex-wrap gap-1">
                          {row.groups.length === 0 ? (
                            <span className="text-gray-400">-</span>
                          ) : (
                            row.groups.map((g) => (
                              <span
                                key={g}
                                className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium"
                              >
                                {g}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-center">
                        {row.configured ? (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                            개별 설정
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 text-[10px]">
                            기본값
                          </span>
                        )}
                      </td>
                      {(
                        [
                          ["canAccessPortal", "teal"],
                          ["canAccessBi", "blue"],
                          ["canAccessWms", "purple"],
                          ["canAccessAi", "violet"],
                        ] as const
                      ).map(([field, tone]) => {
                        const allowed = row[field];
                        const activeCls =
                          tone === "teal"
                            ? "bg-teal-50 text-teal-700 border-teal-300 hover:bg-teal-100"
                            : tone === "blue"
                              ? "bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100"
                              : tone === "purple"
                                ? "bg-purple-50 text-purple-700 border-purple-300 hover:bg-purple-100"
                                : "bg-violet-50 text-violet-700 border-violet-300 hover:bg-violet-100";
                        return (
                          <td key={field} className="py-2 px-3 text-center">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleTogglePermission(row, field)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                                allowed
                                  ? activeCls
                                  : "bg-rose-50/70 text-rose-600 border-rose-200 hover:bg-rose-100"
                              }`}
                            >
                              {allowed ? (
                                <>
                                  <Unlock className="size-3" /> 허용
                                </>
                              ) : (
                                <>
                                  <Lock className="size-3" /> 차단
                                </>
                              )}
                            </button>
                          </td>
                        );
                      })}
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={draft}
                            onChange={(e) =>
                              setRemarkDrafts((prev) => ({
                                ...prev,
                                [row.userId]: e.target.value,
                              }))
                            }
                            placeholder="권한 부여 사유/메모"
                            className="w-full px-2 py-1 text-xs border border-gray-200 rounded bg-white focus:outline-none focus:border-teal-500"
                          />
                          {dirtyRemark && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSaveRemark(row)}
                              title="비고 저장"
                              className="p-1 rounded bg-teal-600 text-white hover:bg-teal-700 shrink-0"
                            >
                              <Save className="size-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-center">
                        {row.configured && row.userId.toLowerCase() !== "admin" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReset(row)}
                            title="개별 설정 삭제(기본 정책 복귀)"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gray-200 text-gray-500 hover:text-gray-800 hover:bg-gray-100 text-[11px]"
                          >
                            <RotateCcw className="size-3" />
                            초기화
                          </button>
                        ) : (
                          <span className="text-gray-300 text-[11px]">-</span>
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

      <AiEngineConfigModal
        open={aiConfigOpen}
        onClose={() => setAiConfigOpen(false)}
      />
    </div>
  );
}
