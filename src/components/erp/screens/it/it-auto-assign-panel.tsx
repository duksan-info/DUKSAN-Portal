"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  Wand2,
  CheckCircle2,
  AlertTriangle,
  Wifi,
  WifiOff,
  Copy,
  Check,
  RefreshCw,
  Terminal,
  Phone,
  Monitor,
  Loader2,
} from "lucide-react";
import {
  getItNetworkAssignState,
  checkSubnetReachability,
  autoAssignEmployeeResources,
  type AutoAssignResult,
  type PhonePersonDto,
} from "@/app/actions/it/it-network-actions";
import { IT_SUBNET_PRESETS } from "@/lib/it-asset-config";

const DEPT_OPTIONS = [
  { label: "영업부 (200번대)", value: "영업부" },
  { label: "품질 (300~400번대)", value: "품질" },
  { label: "연구소 (400번대)", value: "연구소" },
  { label: "관리부 (500번대)", value: "관리부" },
  { label: "생산 (600번대)", value: "생산" },
  { label: "기타 (직접 입력)", value: "기타" },
];

export function ItAutoAssignPanel() {
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [people, setPeople] = useState<PhonePersonDto[]>([]);
  const [serverIps, setServerIps] = useState<string[]>([]);
  const [nextFreePhone, setNextFreePhone] = useState<string | null>(null);
  const [freePhoneCount, setFreePhoneCount] = useState(0);
  const [poolTotalCount, setPoolTotalCount] = useState(0);

  // Form state
  const [name, setName] = useState("");
  const [deptSelect, setDeptSelect] = useState("영업부");
  const [customDept, setCustomDept] = useState("");

  const [assignPhoneSystem, setAssignPhoneSystem] = useState(true);
  const [phoneIpMode, setPhoneIpMode] = useState<"static" | "dhcp">("static");
  const [assign070, setAssign070] = useState(true);
  const [verifyPhoneNetwork, setVerifyPhoneNetwork] = useState(false);

  const [assignPcIp, setAssignPcIp] = useState(true);
  const [pcSubnetPrefix, setPcSubnetPrefix] = useState("192.168.101.");
  const [verifyPcNetwork, setVerifyPcNetwork] = useState(true);
  const [remark, setRemark] = useState("");

  // Reachability status
  const [pcReach, setPcReach] = useState<{ gatewayReplied: boolean; message: string } | null>(null);
  const [phoneReach, setPhoneReach] = useState<{ gatewayReplied: boolean; message: string } | null>(null);

  // Result & logs
  const [result, setResult] = useState<AutoAssignResult | null>(null);
  const [hoveredExt, setHoveredExt] = useState<{ ext: number; person?: PhonePersonDto } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadState = () => {
    setLoading(true);
    getItNetworkAssignState()
      .then((res) => {
        setPeople(res.people);
        setServerIps(res.serverIps);
        setNextFreePhone(res.nextFreePhone);
        setFreePhoneCount(res.freePhoneCount);
        setPoolTotalCount(res.poolTotalCount);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadState();
    checkSubnetReachability("192.168.1.")
      .then((r) => {
        setPhoneReach(r);
        setVerifyPhoneNetwork(r.gatewayReplied);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!assignPcIp) return;
    checkSubnetReachability(pcSubnetPrefix)
      .then((r) => {
        setPcReach(r);
        setVerifyPcNetwork(r.gatewayReplied);
      })
      .catch(() => {});
  }, [pcSubnetPrefix, assignPcIp]);

  const extMap = useMemo(() => {
    const map = new Map<number, PhonePersonDto>();
    for (const p of people) {
      map.set(p.ext, p);
    }
    return map;
  }, [people]);

  const sameNameExisting = useMemo(() => {
    const q = name.trim();
    if (!q) return [];
    return people.filter((p) => p.name === q);
  }, [name, people]);

  const handleAssign = (e?: React.FormEvent) => {
    e?.preventDefault();
    const department = deptSelect === "기타" ? customDept.trim() : deptSelect;
    if (!name.trim()) {
      alert("이름을 입력하세요.");
      return;
    }
    if (!department) {
      alert("부서명을 입력하세요.");
      return;
    }

    startTransition(async () => {
      const res = await autoAssignEmployeeResources({
        name: name.trim(),
        department,
        assignPhoneSystem,
        phoneIpMode,
        assign070,
        verifyPhoneNetwork,
        assignPcIp,
        pcSubnetPrefix,
        verifyPcNetwork,
        remark: remark.trim(),
      });
      setResult(res);
      if (res.success) {
        setName("");
        setRemark("");
        loadState();
      }
    });
  };

  const copyText = (k: string, val: string) => {
    navigator.clipboard.writeText(val).catch(() => {});
    setCopiedKey(k);
    setTimeout(() => setCopiedKey((p) => (p === k ? null : p)), 1500);
  };

  const pcPresets = IT_SUBNET_PRESETS.filter((p) => p.kind === "PC");

  return (
    <div className="h-full overflow-y-auto p-4 md:p-5 bg-slate-50/70 space-y-4">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Top Server Network Bar */}
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold text-slate-700">
              BI 서버 IP: <span className="font-mono text-indigo-700">{serverIps.join(", ") || "-"}</span>
            </span>
            <span className="text-slate-300">|</span>
            <span className="text-slate-600">
              등록 내선 <strong className="text-slate-900">{people.length}</strong>명
            </span>
            <span className="text-slate-300">|</span>
            <span className="text-slate-600">
              다음 070 예정:{" "}
              <strong className="font-mono text-emerald-700">{nextFreePhone || "소진"}</strong>{" "}
              <span className="text-[11px] text-slate-400">
                (잔여 {freePhoneCount}/{poolTotalCount})
              </span>
            </span>
          </div>
          <button
            onClick={loadState}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`size-3 ${loading ? "animate-spin" : ""}`} /> 새로고침
          </button>
        </div>

        {/* Assignment Form Card */}
        <form
          onSubmit={handleAssign}
          className="bg-white rounded-xl border border-slate-200 p-4 md:p-5 shadow-2xs space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2">
              <Wand2 className="size-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">
                신규 인원 IP · 내선 · 070 원클릭 자동 배정
              </h2>
            </div>
            <span className="text-[11px] text-slate-500">
              실시간 Ping/ARP 스캔 후 응답 없는 첫 빈 IP와 최소 빈 내선·070을 자동 배정합니다.
            </span>
          </div>

          {/* Row 1: Name, Dept, Remark */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">이름 *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="예: 홍길동"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 font-semibold"
              />
              {sameNameExisting.length > 0 && (
                <div className="mt-1 text-[10px] text-amber-700 font-medium">
                  기존 동일 이름 존재: 내선 {sameNameExisting.map((p) => p.ext).join(", ")} (추가 배정 가능)
                </div>
              )}
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">부서 (내선 대역 자동 결정) *</label>
              <select
                value={deptSelect}
                onChange={(e) => setDeptSelect(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-500"
              >
                {DEPT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            {deptSelect === "기타" ? (
              <div>
                <label className="block font-bold text-slate-700 mb-1">직접 부서명 입력 *</label>
                <input
                  type="text"
                  value={customDept}
                  onChange={(e) => setCustomDept(e.target.value)}
                  placeholder="예: 출고 / 구매 / 안전"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
            ) : (
              <div>
                <label className="block font-bold text-slate-700 mb-1">비고 (선택)</label>
                <input
                  type="text"
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  placeholder="예: 신입사원 입사 / 자리 이동"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}

            <div className="flex items-end">
              <button
                type="submit"
                disabled={isPending}
                className="w-full py-2 px-4 rounded-lg bg-indigo-600 text-white font-bold text-xs hover:bg-indigo-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                {isPending ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> IP 스캔 및 배정 중...
                  </>
                ) : (
                  <>
                    <Wand2 className="size-4" /> 자동 배정 실행
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Row 2: Two Resource Option Panels (PC IP + Phone/070) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
            {/* Left: PC IP */}
            <div
              className={`rounded-xl border p-3.5 transition-colors ${
                assignPcIp ? "border-indigo-200 bg-indigo-50/30" : "border-slate-200 bg-slate-50/60 opacity-70"
              }`}
            >
              <div className="flex items-center justify-between mb-2.5">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assignPcIp}
                    onChange={(e) => setAssignPcIp(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <Monitor className="size-4 text-indigo-600" />
                  사내 PC IP 자동 배정 (`IP_배정` 대장 자동 등록)
                </label>
                {assignPcIp && pcReach && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      pcReach.gatewayReplied
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-amber-50 text-amber-700 border border-amber-200"
                    }`}
                  >
                    {pcReach.gatewayReplied ? (
                      <>
                        <Wifi className="size-3" /> 실시간 스캔 가능
                      </>
                    ) : (
                      <>
                        <WifiOff className="size-3" /> 대장 기준 배정
                      </>
                    )}
                  </span>
                )}
              </div>

              {assignPcIp && (
                <div className="space-y-2 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      배정할 PC IP 대역 (사업장 · 층)
                    </label>
                    <select
                      value={pcSubnetPrefix}
                      onChange={(e) => setPcSubnetPrefix(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                    >
                      {pcPresets.map((p) => (
                        <option key={p.prefix} value={p.prefix}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={verifyPcNetwork}
                      onChange={(e) => setVerifyPcNetwork(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    배정 전 실시간 Ping / ARP 확인 후 빈 IP 선택
                  </label>
                </div>
              )}
            </div>

            {/* Right: Phone / Ext / 070 */}
            <div
              className={`rounded-xl border p-3.5 transition-colors ${
                assignPhoneSystem ? "border-emerald-200 bg-emerald-50/30" : "border-slate-200 bg-slate-50/60 opacity-70"
              }`}
            >
              <div className="flex items-center justify-between mb-2.5">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assignPhoneSystem}
                    onChange={(e) => setAssignPhoneSystem(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <Phone className="size-4 text-emerald-600" />
                  내선 · 전화기 IP · 070 자동 배정 (`전화번호` 대장 등록)
                </label>
                {assignPhoneSystem && phoneReach && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      phoneReach.gatewayReplied
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-amber-50 text-amber-700 border border-amber-200"
                    }`}
                  >
                    {phoneReach.gatewayReplied ? (
                      <>
                        <Wifi className="size-3" /> 192.168.1.x 스캔 가능
                      </>
                    ) : (
                      <>
                        <WifiOff className="size-3" /> 망 분리 · 대장 기준
                      </>
                    )}
                  </span>
                )}
              </div>

              {assignPhoneSystem && (
                <div className="space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="phoneIpMode"
                        checked={phoneIpMode === "static"}
                        onChange={() => setPhoneIpMode("static")}
                      />
                      고정 IP (`192.168.1.x`)
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="phoneIpMode"
                        checked={phoneIpMode === "dhcp"}
                        onChange={() => setPhoneIpMode("dhcp")}
                      />
                      DHCP
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={assign070}
                        onChange={(e) => setAssign070(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      070 번호 자동 배정
                    </label>
                  </div>

                  {phoneIpMode === "static" && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={verifyPhoneNetwork}
                        onChange={(e) => setVerifyPhoneNetwork(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      192.168.1.x 실시간 Ping / ARP 확인 (망 미도달 시 체크 해제 권장)
                    </label>
                  )}
                </div>
              )}
            </div>
          </div>
        </form>

        {/* Assignment Result & Live Verification Log */}
        {result && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div
              className={`rounded-xl border p-4 shadow-2xs ${
                result.success
                  ? "bg-white border-emerald-300"
                  : "bg-rose-50 border-rose-200"
              }`}
            >
              {result.success && result.assigned ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
                    <CheckCircle2 className="size-5" />
                    <span>
                      {result.assigned.name} ({result.assigned.department}) 자동 배정 완료!
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {result.assigned.ext !== undefined && (
                      <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                        <div className="text-[10px] font-bold text-emerald-700">배정 내선번호</div>
                        <div className="text-2xl font-extrabold text-emerald-900 font-mono flex items-center justify-between">
                          {result.assigned.ext}
                          <button
                            onClick={() => copyText("ext", String(result.assigned!.ext))}
                            className="p-1 text-emerald-600 hover:bg-emerald-100 rounded cursor-pointer"
                          >
                            {copiedKey === "ext" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                          </button>
                        </div>
                      </div>
                    )}
                    {result.assigned.phone070 && (
                      <div className="p-3 rounded-lg bg-purple-50 border border-purple-200">
                        <div className="text-[10px] font-bold text-purple-700">배정 070 번호</div>
                        <div className="text-base font-extrabold text-purple-900 font-mono mt-1 flex items-center justify-between">
                          {result.assigned.phone070}
                          <button
                            onClick={() => copyText("p070", result.assigned!.phone070!)}
                            className="p-1 text-purple-600 hover:bg-purple-100 rounded cursor-pointer"
                          >
                            {copiedKey === "p070" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                          </button>
                        </div>
                      </div>
                    )}
                    {result.assigned.phoneIp && (
                      <div className="p-3 rounded-lg bg-sky-50 border border-sky-200">
                        <div className="text-[10px] font-bold text-sky-700">전화기 IP</div>
                        <div className="text-sm font-extrabold text-sky-900 font-mono mt-1 flex items-center justify-between">
                          {result.assigned.phoneIp}
                          <button
                            onClick={() => copyText("pip", result.assigned!.phoneIp!)}
                            className="p-1 text-sky-600 hover:bg-sky-100 rounded cursor-pointer"
                          >
                            {copiedKey === "pip" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                          </button>
                        </div>
                      </div>
                    )}
                    {result.assigned.pcIp && (
                      <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200">
                        <div className="text-[10px] font-bold text-indigo-700">사내 PC IP</div>
                        <div className="text-sm font-extrabold text-indigo-900 font-mono mt-1 flex items-center justify-between">
                          {result.assigned.pcIp}
                          <button
                            onClick={() => copyText("pcip", result.assigned!.pcIp!)}
                            className="p-1 text-indigo-600 hover:bg-indigo-100 rounded cursor-pointer"
                          >
                            {copiedKey === "pcip" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  {result.warnings.length > 0 && (
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 space-y-0.5">
                      {result.warnings.map((w, i) => (
                        <div key={i}>• {w}</div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-2 text-rose-700 text-xs font-semibold">
                  <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                  <div>{result.error || "배정에 실패했습니다."}</div>
                </div>
              )}
            </div>

            <div className="bg-slate-900 text-slate-100 rounded-xl p-4 font-mono text-[11px] flex flex-col">
              <div className="flex items-center gap-1.5 text-slate-400 font-bold mb-2">
                <Terminal className="size-3.5" /> IP 스캔 및 배정 확인 로그
              </div>
              <div className="flex-1 overflow-y-auto max-h-40 space-y-1 text-emerald-300">
                {result.logs.map((line, i) => (
                  <div key={i}>▸ {line}</div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Extension Visual Map (200 ~ 899) */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                내선번호 현황 맵 (200 ~ 899)
              </h3>
              <div className="text-[11px] text-slate-500 mt-0.5 h-4">
                {hoveredExt ? (
                  hoveredExt.person ? (
                    <span className="text-indigo-700 font-semibold">
                      내선 {hoveredExt.ext} · {hoveredExt.person.name || "이름없음"}{" "}
                      {hoveredExt.person.dept ? `(${hoveredExt.person.dept})` : ""} ·{" "}
                      {hoveredExt.person.ip || "DHCP"}{" "}
                      {hoveredExt.person.phones.length > 0
                        ? `· ${hoveredExt.person.phones.join(", ")}`
                        : ""}{" "}
                      [{hoveredExt.person.src}]
                    </span>
                  ) : (
                    <span className="text-emerald-700 font-semibold">
                      내선 {hoveredExt.ext} · 빈 번호 (즉시 배정 가능)
                    </span>
                  )
                ) : (
                  "칸에 마우스를 올리면 내선 · 이름 · IP · 070 번호를 바로 확인할 수 있습니다."
                )}
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="size-3 rounded-xs bg-slate-400 inline-block" /> 기존
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-3 rounded-xs bg-emerald-500 inline-block" /> 신규 배정
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-3 rounded-xs bg-white border border-slate-300 inline-block" /> 빈 번호
              </span>
            </div>
          </div>

          <div className="space-y-1.5 overflow-x-auto pb-1">
            {[200, 300, 400, 500, 600, 700, 800].map((base) => {
              const bandLabel: Record<number, string> = {
                200: "200 (영업)",
                300: "300 (품질)",
                400: "400 (품질/연구)",
                500: "500 (관리)",
                600: "600 (생산)",
                700: "700 (전산/기타)",
                800: "800 (기타)",
              };
              return (
                <div key={base} className="flex items-center gap-2 min-w-[760px]">
                  <div className="w-24 shrink-0 text-[10px] font-bold text-slate-600 text-right pr-1">
                    {bandLabel[base]}
                  </div>
                  <div className="flex-1 grid grid-cols-[repeat(100,minmax(0,1fr))] gap-[1px]">
                    {Array.from({ length: 100 }, (_, offset) => {
                      const ext = base + offset;
                      const person = extMap.get(ext);
                      const cls = person
                        ? person.src === "신규"
                          ? "bg-emerald-500 hover:bg-emerald-600"
                          : "bg-slate-400 hover:bg-slate-600"
                        : "bg-slate-100 hover:bg-indigo-200 border border-slate-200/80";
                      return (
                        <div
                          key={ext}
                          onMouseEnter={() => setHoveredExt({ ext, person })}
                          className={`h-4 rounded-[1px] cursor-pointer transition-colors ${cls}`}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
