"use client";

import { useState } from "react";
import {
  Wand2,
  Radar,
  PhoneCall,
  Globe,
  Network,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { ItLedgerPanel } from "./it-ledger-panel";
import { ItAutoAssignPanel } from "./it-auto-assign-panel";
import { ItIpScanPanel } from "./it-ip-scan-panel";
import { It070ManagerPanel } from "./it-070-manager-panel";
import type { ItSheetKey } from "@/lib/it-asset-config";

type TabKey = "AUTO_ASSIGN" | "IP_SCAN" | "PHONE_070" | ItSheetKey;

export function It0002Screen() {
  const [subTab, setSubTab] = useState<TabKey>("AUTO_ASSIGN");

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: "AUTO_ASSIGN", label: "자동 배정 (IP · 내선 · 070)", icon: <Wand2 className="size-3.5" /> },
    { key: "IP_SCAN", label: "실시간 IP 스캔", icon: <Radar className="size-3.5" /> },
    { key: "PHONE_070", label: "070 번호 · 교환기 CSV", icon: <PhoneCall className="size-3.5" /> },
    { key: "PUBLIC_IP", label: "공인IP / 서버", icon: <Globe className="size-3.5" /> },
    { key: "IP_ASSIGN", label: "IP 배정 대장", icon: <Network className="size-3.5" /> },
    { key: "PHONE", label: "070 · 내선 대장", icon: <Phone className="size-3.5" /> },
  ];

  return (
    <div className="h-full flex flex-col bg-white overflow-hidden">
      <div className="px-4 md:px-6 pt-3 pb-0 bg-white border-b border-slate-200">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold">
              <ShieldCheck className="size-3" /> IT팀 전용
            </span>
            <h1 className="text-sm md:text-base font-bold text-slate-900">
              IP · 서버 · 내선 · 070 자동 배정 및 통합 관리
            </h1>
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            실시간 Ping/ARP 스캔 · 내선 200~899 맵 · 070 자동 배정 · DOC-001~004 통합
          </span>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setSubTab(t.key)}
              className={`px-3 py-2 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                subTab === t.key
                  ? "border-indigo-600 text-indigo-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0">
        {subTab === "AUTO_ASSIGN" ? (
          <ItAutoAssignPanel />
        ) : subTab === "IP_SCAN" ? (
          <ItIpScanPanel />
        ) : subTab === "PHONE_070" ? (
          <It070ManagerPanel />
        ) : (
          <ItLedgerPanel
            sheetKey={subTab}
            extraBanner={
              subTab === "PUBLIC_IP" ? (
                <div className="px-4 py-1.5 bg-blue-50/70 border-b border-blue-100 text-[11px] text-blue-800">
                  미사용 공인 IP 대역: <span className="font-mono font-bold">211.226.66.1 ~ 253</span> (0, 254, 255 사용불가) · 미사용_사용불가 항목은 방화벽 Virtual IPs 등록 필요
                </div>
              ) : subTab === "PHONE" ? (
                <div className="px-4 py-1.5 bg-blue-50/70 border-b border-blue-100 text-[11px] text-blue-800">
                  전화기 IP 표기 기준: <span className="font-mono font-bold">192.168.1.N</span> (진천은 40.N 대역) · 교환기 CSV(117명) 및 070 전체번호 통합 반영 완료
                </div>
              ) : undefined
            }
          />
        )}
      </div>
    </div>
  );
}
