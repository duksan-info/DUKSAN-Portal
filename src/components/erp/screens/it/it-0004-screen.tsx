"use client";

import { useState } from "react";
import { Monitor, Router, Printer, Smartphone, ShieldCheck } from "lucide-react";
import { ItLedgerPanel } from "./it-ledger-panel";
import type { ItLedgerItemDto, ItSheetKey } from "@/lib/it-asset-config";

export function It0004Screen() {
  const [subTab, setSubTab] = useState<ItSheetKey>("PC_SOFTWARE");
  const [swQuickFilter, setSwQuickFilter] = useState<string>("ALL");

  const tabs: Array<{ key: ItSheetKey; label: string; icon: React.ReactNode }> = [
    { key: "PC_SOFTWARE", label: "PC · SW 설치현황 (ASM)", icon: <Monitor className="size-3.5" /> },
    { key: "NETWORK_DEVICE", label: "네트워크 장비", icon: <Router className="size-3.5" /> },
    { key: "PRINTER", label: "프린터 현황", icon: <Printer className="size-3.5" /> },
    { key: "MOBILE_DEVICE", label: "모바일 기기", icon: <Smartphone className="size-3.5" /> },
  ];

  const pcFilterFn = (it: ItLedgerItemDto) => {
    if (subTab !== "PC_SOFTWARE" || swQuickFilter === "ALL") return true;
    const f = it.fields;
    if (swQuickFilter === "MS2016") return (f["MS"] || "").includes("2016");
    if (swQuickFilter === "MS2013") return (f["MS"] || "").includes("2013");
    if (swQuickFilter === "ALPDF") return Boolean((f["알PDF"] || "").trim());
    if (swQuickFilter === "HANCOM") return Boolean((f["한글"] || "").trim());
    if (swQuickFilter === "CAD") return Boolean((f["CAD"] || "").trim());
    if (swQuickFilter === "ADOBE") return Boolean((f["Adobe"] || "").trim());
    return true;
  };

  return (
    <div className="h-full flex flex-col bg-white overflow-hidden">
      <div className="px-4 md:px-6 pt-3 pb-0 bg-white border-b border-slate-200">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold">
              <ShieldCheck className="size-3" /> IT팀 전용
            </span>
            <h1 className="text-sm md:text-base font-bold text-slate-900">
              IT 장비 · PC · 프린터 · 모바일 관리
            </h1>
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            DOC-048 ~ DOC-052 자산 통합 관리 대장
          </span>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => {
                setSubTab(t.key);
                setSwQuickFilter("ALL");
              }}
              className={`px-3.5 py-2 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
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
        <ItLedgerPanel
          sheetKey={subTab}
          externalFilterFn={pcFilterFn}
          customSummarySlot={
            subTab === "PC_SOFTWARE"
              ? (items) => {
                  const cnt = {
                    ms2016: items.filter((i) => (i.fields["MS"] || "").includes("2016")).length,
                    ms2013: items.filter((i) => (i.fields["MS"] || "").includes("2013")).length,
                    alpdf: items.filter((i) => (i.fields["알PDF"] || "").trim()).length,
                    hancom: items.filter((i) => (i.fields["한글"] || "").trim()).length,
                    cad: items.filter((i) => (i.fields["CAD"] || "").trim()).length,
                    adobe: items.filter((i) => (i.fields["Adobe"] || "").trim()).length,
                  };
                  const pills = [
                    { k: "ALL", label: `전체 PC (${items.length})` },
                    { k: "MS2016", label: `MS 2016 (${cnt.ms2016})` },
                    { k: "MS2013", label: `MS 2013 (${cnt.ms2013})` },
                    { k: "ALPDF", label: `알PDF (${cnt.alpdf})` },
                    { k: "HANCOM", label: `한글 (${cnt.hancom})` },
                    { k: "CAD", label: `CAD (${cnt.cad})` },
                    { k: "ADOBE", label: `Adobe (${cnt.adobe})` },
                  ];
                  return (
                    <div className="px-4 py-2 bg-indigo-50/40 border-b border-indigo-100 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-indigo-800 mr-1">SW 빠른 필터:</span>
                      {pills.map((p) => (
                        <button
                          key={p.k}
                          onClick={() => setSwQuickFilter(p.k)}
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                            swQuickFilter === p.k
                              ? "bg-indigo-600 text-white border-indigo-600"
                              : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  );
                }
              : undefined
          }
        />
      </div>
    </div>
  );
}
