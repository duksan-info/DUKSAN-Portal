"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  Radar,
  Wifi,
  WifiOff,
  Trash2,
  Search,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Plus,
  X,
} from "lucide-react";
import {
  checkSubnetReachability,
  getSubnetScanMatrix,
  runLiveSubnetScan,
  clearSubnetScanSeen,
  type IpScanRowDto,
} from "@/app/actions/it/it-network-actions";
import { saveItLedgerItem } from "@/app/actions/it/it-actions";
import { IT_SUBNET_PRESETS } from "@/lib/it-asset-config";
import { useItGridLayout, type ItGridColumnDef } from "./use-it-grid-layout";
import {
  ItGridLayoutControls,
  ItResizableTh,
  ItRowResizeHandle,
  ItFilterBanner,
  ItCornerMenuTh,
  ItRowNumberTd,
} from "./it-grid-layout-controls";
import {
  SHEET_AUDIT_COLUMN_DEFS,
  getAuditCellDisplayValue,
  useSheetFilter,
} from "@/components/ui/sheet-layout";

const SCAN_COLUMNS: ItGridColumnDef[] = [
  { id: "ip", label: "IP 주소", defaultWidth: 135, minWidth: 100 },
  { id: "state", label: "상태", defaultWidth: 120, minWidth: 85 },
  { id: "ledger", label: "대장 등록 정보", defaultWidth: 230, minWidth: 110 },
  { id: "by", label: "감지 방식", defaultWidth: 95, minWidth: 70 },
  { id: "mac", label: "MAC 주소", defaultWidth: 150, minWidth: 100 },
  { id: "host", label: "호스트명", defaultWidth: 170, minWidth: 90 },
  { id: "lastSeen", label: "최근 감지", defaultWidth: 150, minWidth: 100 },
  ...SHEET_AUDIT_COLUMN_DEFS,
];

export function ItIpScanPanel() {
  const [subnet, setSubnet] = useState("192.168.101.");
  const [customSubnet, setCustomSubnet] = useState("");
  const [useCustom, setUseCustom] = useState(false);
  const [reachInfo, setReachInfo] = useState<{
    gatewayReplied: boolean;
    message: string;
    serverIps: string[];
  } | null>(null);

  const [rows, setRows] = useState<IpScanRowDto[]>([]);
  const [lastScan, setLastScan] = useState("");
  const [summary, setSummary] = useState({ total: 253, registered: 0, detectedUnregistered: 0, free: 253 });
  const [filterState, setFilterState] = useState<"ALL" | "DETECTED_UNREGISTERED" | "REGISTERED" | "FREE">("ALL");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [isScanning, startScanTransition] = useTransition();
  const [loadingMatrix, setLoadingMatrix] = useState(true);
  const gridLayout = useItGridLayout("ip_scan", SCAN_COLUMNS, 34);

  // Quick Register Modal
  const [regRow, setRegRow] = useState<IpScanRowDto | null>(null);
  const [regName, setRegName] = useState("");
  const [regDept, setRegDept] = useState("");
  const [regDevice, setRegDevice] = useState("");
  const [regRemark, setRegRemark] = useState("");

  const activeSubnet = useCustom ? customSubnet.trim() : subnet;

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((p) => (p === msg ? null : p)), 3500);
  };

  const loadMatrix = (targetSubnet = activeSubnet) => {
    if (!targetSubnet) return;
    setLoadingMatrix(true);
    Promise.all([
      getSubnetScanMatrix(targetSubnet),
      checkSubnetReachability(targetSubnet),
    ])
      .then(([mat, reach]) => {
        setRows(mat.rows);
        setLastScan(mat.lastScan);
        setSummary(mat.summary);
        setReachInfo(reach);
      })
      .catch((err) => {
        alert(err instanceof Error ? err.message : "대역 조회 실패");
      })
      .finally(() => setLoadingMatrix(false));
  };

  useEffect(() => {
    if (!useCustom) {
      loadMatrix(subnet);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subnet, useCustom]);

  const handleRunScan = () => {
    startScanTransition(async () => {
      try {
        const res = await runLiveSubnetScan(activeSubnet);
        setRows(res.matrix.rows);
        setLastScan(res.scannedAt);
        setSummary(res.matrix.summary);
        showToast(
          `${res.subnet}x 스캔 완료 — Ping 응답 ${res.pingReplyCount}대, ARP ${res.arpCount}대 (신규 미등록 감지 ${res.newlyDetectedCount}건)`
        );
      } catch (err) {
        alert(err instanceof Error ? err.message : "IP 스캔 실패");
      }
    });
  };

  const handleClearSeen = (ips?: string[]) => {
    const msg = ips
      ? `선택한 IP(${ips.join(", ")})의 감지 기록을 삭제하시겠습니까?`
      : `${activeSubnet}x 대역의 과거 감지 기록을 모두 초기화하시겠습니까?\n(전원이 꺼진 장비가 있는 경우 주의하세요)`;
    if (!window.confirm(msg)) return;
    startScanTransition(async () => {
      const res = await clearSubnetScanSeen(activeSubnet, ips);
      showToast(`감지 기록 ${res.clearedCount}건 해제 완료`);
      loadMatrix(activeSubnet);
    });
  };

  const openQuickRegister = (r: IpScanRowDto) => {
    setRegRow(r);
    setRegName(r.host || "");
    setRegDept("");
    setRegDevice(r.host || "");
    setRegRemark(r.mac ? `IP 스캔 감지 등록 (MAC: ${r.mac})` : "IP 스캔에서 등록");
  };

  const handleQuickRegisterSave = () => {
    if (!regRow || !regName.trim()) {
      alert("이름 또는 장비명을 입력하세요.");
      return;
    }
    const preset = IT_SUBNET_PRESETS.find((p) => p.prefix === activeSubnet);
    const octets = regRow.ip.split(".");
    const isPhoneSubnet = activeSubnet === "192.168.1.";
    const sheetKey = isPhoneSubnet ? "PHONE" : "IP_ASSIGN";

    startScanTransition(async () => {
      const today = new Date().toISOString().slice(0, 10);
      const fields: Record<string, string> = isPhoneSubnet
        ? {
            내선: "",
            이름: regName.trim(),
            "원문 상태": "정상",
            부서: regDept.trim(),
            "IP 원문": octets[3],
            "IP 전체": regRow.ip,
            "IP 방식": "static",
            구분: "신규",
            추가일: today,
            "070 전체번호": "",
          }
        : {
            구분: activeSubnet === "192.168.100." ? "100번대 IP" : "일반 IP",
            "공장 또는 건물": preset?.factory || "안산",
            층: preset?.floor || "",
            "Gateway 원문": octets[2],
            부서: regDept.trim(),
            이름: regName.trim(),
            "IP 또는 끝자리": octets[3],
            장비명: regDevice.trim(),
            Hostname: regRow.host || "",
            MAC: regRow.mac || "",
            제조사: "",
            NetBIOS: "",
            비고: regRemark.trim(),
          };

      const res = await saveItLedgerItem({
        sheetKey,
        status: "확인완료",
        checkedAt: today,
        docId: isPhoneSubnet ? "DOC-002" : activeSubnet === "192.168.100." ? "DOC-004" : "DOC-003",
        fields,
        reason: `IP 스캔 감지(${regRow.ip}) → 대장 등록`,
      });
      if (res.success) {
        setRegRow(null);
        showToast(`[${res.id}] ${regRow.ip} 대장 등록 완료`);
        loadMatrix(activeSubnet);
      } else {
        alert(res.error || "등록 실패");
      }
    });
  };

  const baseFilteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterState !== "ALL" && r.state !== filterState) return false;
      if (!q) return true;
      return (
        r.ip.toLowerCase().includes(q) ||
        r.mac.toLowerCase().includes(q) ||
        r.host.toLowerCase().includes(q) ||
        r.ledgerInfo.toLowerCase().includes(q) ||
        r.stateLabel.toLowerCase().includes(q)
      );
    });
  }, [rows, filterState, search]);

  const scanColIds = useMemo(() => SCAN_COLUMNS.map((c) => c.id), []);
  const scanFilter = useSheetFilter<IpScanRowDto>({
    items: baseFilteredRows,
    columnIds: scanColIds,
    getCellValue: (r, colId) => {
      if (colId === "ip") return r.ip;
      if (colId === "state") return r.stateLabel;
      if (colId === "ledger") return [r.ledgerId || "", r.ledgerInfo || ""].filter(Boolean).join(" ");
      if (colId === "by") return r.by || "";
      if (colId === "mac") return r.mac || "";
      if (colId === "host") return r.host || "";
      if (colId === "lastSeen") return r.lastSeen || "";
      const audit = getAuditCellDisplayValue(colId, r);
      return audit ? audit.text : "";
    },
  });
  const filteredRows = scanFilter.filteredItems;

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold shadow-lg flex items-center gap-2">
          <CheckCircle2 className="size-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Control Bar */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={useCustom ? "__CUSTOM__" : subnet}
              onChange={(e) => {
                if (e.target.value === "__CUSTOM__") {
                  setUseCustom(true);
                } else {
                  setUseCustom(false);
                  setSubnet(e.target.value);
                }
              }}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              {IT_SUBNET_PRESETS.map((p) => (
                <option key={p.prefix} value={p.prefix}>
                  {p.label}
                </option>
              ))}
              <option value="__CUSTOM__">직접 대역 입력 (예: 192.168.X.)</option>
            </select>

            {useCustom && (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={customSubnet}
                  onChange={(e) => setCustomSubnet(e.target.value)}
                  placeholder="192.168.105."
                  className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg w-36"
                />
                <button
                  onClick={() => loadMatrix(customSubnet)}
                  className="px-2.5 py-1.5 text-xs font-semibold bg-slate-700 text-white rounded-lg cursor-pointer"
                >
                  조회
                </button>
              </div>
            )}

            <button
              onClick={handleRunScan}
              disabled={isScanning || !activeSubnet}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shadow-xs"
            >
              {isScanning ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" /> 전체 스캔 중 (.2~.254)...
                </>
              ) : (
                <>
                  <Radar className="size-3.5" /> 실시간 전체 스캔 (.2 ~ .254)
                </>
              )}
            </button>

            <button
              onClick={() => handleClearSeen()}
              disabled={isScanning}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Trash2 className="size-3.5 text-rose-500" /> 감지 기록 초기화
            </button>
          </div>

          <div className="text-[11px] text-slate-500 font-mono">
            마지막 스캔: <strong className="text-slate-800">{lastScan || "이력 없음"}</strong>
          </div>
        </div>

        {/* Reachability Status Banner */}
        {reachInfo && (
          <div
            className={`px-3 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 ${
              reachInfo.gatewayReplied
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-amber-50 border-amber-200 text-amber-800"
            }`}
          >
            {reachInfo.gatewayReplied ? (
              <Wifi className="size-3.5 shrink-0" />
            ) : (
              <WifiOff className="size-3.5 shrink-0" />
            )}
            <span>{reachInfo.message}</span>
          </div>
        )}
      </div>

      {/* Filter & Summary Pills */}
      <div className="px-4 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            onClick={() => setFilterState("ALL")}
            className={`px-2.5 py-1 rounded-full border font-semibold cursor-pointer ${
              filterState === "ALL"
                ? "bg-slate-800 text-white border-slate-800"
                : "bg-white text-slate-700 border-slate-200"
            }`}
          >
            전체 {summary.total}
          </button>
          <button
            onClick={() => setFilterState("DETECTED_UNREGISTERED")}
            className={`px-2.5 py-1 rounded-full border font-semibold cursor-pointer ${
              filterState === "DETECTED_UNREGISTERED"
                ? "bg-amber-600 text-white border-amber-600"
                : "bg-amber-50 text-amber-800 border-amber-200"
            }`}
          >
            미등록 감지(유령IP) {summary.detectedUnregistered}
          </button>
          <button
            onClick={() => setFilterState("REGISTERED")}
            className={`px-2.5 py-1 rounded-full border font-semibold cursor-pointer ${
              filterState === "REGISTERED"
                ? "bg-indigo-600 text-white border-indigo-600"
                : "bg-indigo-50 text-indigo-700 border-indigo-200"
            }`}
          >
            대장 등록됨 {summary.registered}
          </button>
          <button
            onClick={() => setFilterState("FREE")}
            className={`px-2.5 py-1 rounded-full border font-semibold cursor-pointer ${
              filterState === "FREE"
                ? "bg-emerald-600 text-white border-emerald-600"
                : "bg-emerald-50 text-emerald-700 border-emerald-200"
            }`}
          >
            빈 IP 후보 {summary.free}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-64">
            <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="IP, MAC, 호스트명, 사용자 검색..."
              className="w-full pl-8 pr-3 py-1 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <ItGridLayoutControls layout={gridLayout} filter={scanFilter} />
        </div>
      </div>

      <ItFilterBanner layout={gridLayout} filter={scanFilter} />

      {/* Scan Matrix Table */}
      <div className="flex-1 min-h-0 overflow-auto">
        {loadingMatrix ? (
          <div className="py-12 text-center text-xs text-slate-500">대역 현황을 불러오는 중...</div>
        ) : (
          <table
            data-sheet-managed="native"
            className="text-xs border-collapse table-fixed"
            style={{ width: `${gridLayout.totalVisibleWidth + 180}px` }}
          >
            <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-700">
              <tr>
                <ItCornerMenuTh layout={gridLayout} filter={scanFilter} />
                {gridLayout.visibleColumns.map((col) => (
                  <ItResizableTh key={col.id} col={col} layout={gridLayout} filter={scanFilter} />
                ))}
                <th className="w-36 px-3 py-2 text-right font-bold whitespace-nowrap">작업</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((r, rowIdx) => (
                <tr
                  key={r.ip}
                  style={{ height: `${gridLayout.rowHeight}px` }}
                  className={
                    r.state === "DETECTED_UNREGISTERED"
                      ? "bg-amber-50/50 hover:bg-amber-50"
                      : r.state === "REGISTERED"
                      ? "hover:bg-slate-50"
                      : "hover:bg-emerald-50/30"
                  }
                >
                  <ItRowNumberTd num={rowIdx + 1} layout={gridLayout} />
                  {gridLayout.visibleColumns.map((col, cIdx) => {
                    const w = gridLayout.widths[col.id] ?? col.defaultWidth;
                    const st = { width: `${w}px`, maxWidth: `${w}px` };
                    const resizeHandle = cIdx === 0 ? <ItRowResizeHandle layout={gridLayout} /> : null;
                    if (col.id === "ip") {
                      return (
                        <td key={col.id} style={st} className="relative px-3 py-1 font-mono font-bold text-slate-900 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100">
                          {r.ip}
                          {resizeHandle}
                        </td>
                      );
                    }
                    if (col.id === "state") {
                      return (
                        <td key={col.id} style={st} className="relative px-3 py-1 whitespace-nowrap overflow-hidden border-r border-slate-100">
                          {r.state === "REGISTERED" ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              대장 등록됨
                            </span>
                          ) : r.state === "DETECTED_UNREGISTERED" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                              <AlertTriangle className="size-3" /> 미등록 감지
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              빈 IP 후보
                            </span>
                          )}
                          {resizeHandle}
                        </td>
                      );
                    }
                    if (col.id === "ledger") {
                      return (
                        <td key={col.id} style={st} className="relative px-3 py-1 font-medium text-slate-800 overflow-hidden text-ellipsis whitespace-nowrap border-r border-slate-100" title={r.ledgerInfo}>
                          {r.ledgerInfo ? (
                            <span>
                              <span className="font-mono text-[10px] text-slate-400 mr-1.5">[{r.ledgerId}]</span>
                              {r.ledgerInfo}
                            </span>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                          {resizeHandle}
                        </td>
                      );
                    }
                    if (col.id === "by") {
                      return (
                        <td key={col.id} style={st} className="relative px-3 py-1 font-mono text-[11px] text-slate-600 overflow-hidden text-ellipsis whitespace-nowrap border-r border-slate-100">
                          {r.by || "-"}
                          {resizeHandle}
                        </td>
                      );
                    }
                    if (col.id === "mac") {
                      return (
                        <td key={col.id} style={st} className="relative px-3 py-1 font-mono text-[11px] text-slate-600 overflow-hidden text-ellipsis whitespace-nowrap border-r border-slate-100">
                          {r.mac || "-"}
                          {resizeHandle}
                        </td>
                      );
                    }
                    if (col.id === "host") {
                      return (
                        <td key={col.id} style={st} className="relative px-3 py-1 text-slate-700 overflow-hidden text-ellipsis whitespace-nowrap border-r border-slate-100" title={r.host}>
                          {r.host || "-"}
                          {resizeHandle}
                        </td>
                      );
                    }
                    const auditCell = getAuditCellDisplayValue(col.id, r);
                    if (auditCell) {
                      return (
                        <td
                          key={col.id}
                          style={st}
                          className={`relative px-3 py-1 whitespace-nowrap overflow-hidden text-ellipsis text-[11px] border-r border-slate-100 ${
                            auditCell.text
                              ? `text-slate-500 ${auditCell.isTimestamp ? "font-mono" : ""}`
                              : "text-slate-300"
                          }`}
                          title={auditCell.text || `${col.label} 정보 없음`}
                        >
                          {auditCell.text || "-"}
                          {resizeHandle}
                        </td>
                      );
                    }
                    return (
                      <td key={col.id} style={st} className="relative px-3 py-1 font-mono text-[10px] text-slate-500 whitespace-nowrap overflow-hidden text-ellipsis border-r border-slate-100">
                        {r.lastSeen || "-"}
                        {resizeHandle}
                      </td>
                    );
                  })}
                  <td className="px-3 py-1 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {r.state !== "REGISTERED" && (
                        <button
                          onClick={() => openQuickRegister(r)}
                          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-[10px] font-bold cursor-pointer"
                        >
                          <Plus className="size-3" /> 대장등록
                        </button>
                      )}
                      {r.state === "DETECTED_UNREGISTERED" && (
                        <button
                          onClick={() => handleClearSeen([r.ip])}
                          className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-rose-50 hover:text-rose-700 text-[10px] font-semibold cursor-pointer"
                        >
                          감지해제
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Quick Register Modal */}
      {regRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                [{regRow.ip}] IP 대장 빠른 등록
              </h3>
              <button onClick={() => setRegRow(null)} className="text-slate-500 cursor-pointer">
                <X className="size-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">사용자 / 이름 *</label>
                <input
                  type="text"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">부서</label>
                <input
                  type="text"
                  value={regDept}
                  onChange={(e) => setRegDept(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">장비명</label>
                <input
                  type="text"
                  value={regDevice}
                  onChange={(e) => setRegDevice(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">비고</label>
                <input
                  type="text"
                  value={regRemark}
                  onChange={(e) => setRegRemark(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                onClick={() => setRegRow(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                취소
              </button>
              <button
                disabled={isScanning}
                onClick={handleQuickRegisterSave}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                등록
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
