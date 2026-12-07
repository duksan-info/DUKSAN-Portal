"use client";

import { useState } from "react";
import { KeyRound, GitCompare, ShoppingCart, Lock, ShieldCheck, AlertCircle } from "lucide-react";
import { ItLedgerPanel } from "./it-ledger-panel";
import type { ItSheetKey } from "@/lib/it-asset-config";

export function It0003Screen() {
  const [subTab, setSubTab] = useState<ItSheetKey>("LICENSE");

  const tabs: Array<{ key: ItSheetKey; label: string; icon: React.ReactNode }> = [
    { key: "LICENSE", label: "라이선스 통합 대장", icon: <KeyRound className="size-3.5" /> },
    { key: "LICENSE_COMPARE", label: "라이선스 대조 (개별문서)", icon: <GitCompare className="size-3.5" /> },
    { key: "PURCHASE_ORDER", label: "구매주문 이력", icon: <ShoppingCart className="size-3.5" /> },
    { key: "VENDOR_ACCOUNT", label: "제조사 포털 계정", icon: <Lock className="size-3.5" /> },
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
              SW 라이선스 · 구매 · 계정 관리
            </h1>
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            제품키·PW 기본 마스킹 및 원클릭 복사 지원 (DOC-005 ~ DOC-016)
          </span>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setSubTab(t.key)}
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
          extraBanner={
            subTab === "LICENSE_COMPARE" ? (
              <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-800 flex items-center gap-1.5">
                <AlertCircle className="size-3.5 shrink-0" />
                <span>
                  <strong>대조 전용 시트:</strong> 개별 문서(MS Office/Windows/MS 제외)는 정식 라이선스 대장과 중복될 수 있으므로 수량 합산에서 제외합니다. 실제 누락·변경 확인 건만 우측 <strong>[대장반영]</strong> 버튼으로 정식 대장에 이관하세요.
                </span>
              </div>
            ) : subTab === "VENDOR_ACCOUNT" ? (
              <div className="px-4 py-2 bg-rose-50/70 border-b border-rose-100 text-[11px] text-rose-800 flex items-center gap-1.5">
                <Lock className="size-3.5 shrink-0" />
                <span>
                  제조사 라이선스 관리 포털 계정 정보입니다. 비밀번호는 기본 마스킹되며, 눈 아이콘 클릭으로 확인하거나 복사 버튼을 사용할 수 있습니다.
                </span>
              </div>
            ) : undefined
          }
        />
      </div>
    </div>
  );
}
