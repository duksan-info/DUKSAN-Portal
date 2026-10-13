"use client";

import { Monitor, Loader2 } from "lucide-react";
import { SkinThemeKey, SKIN_THEMES } from "../types";

export type EnvTabProps = {
  language: string;
  onLanguageChange: (lang: string) => void;
  selectedSkin: SkinThemeKey;
  onSkinChange: (skin: SkinThemeKey) => void;
  defaultModule: string;
  onDefaultModuleChange: (mod: string) => void;
  startProgram: string;
  onStartProgramChange: (prg: string) => void;
  startProgramsList: string[];
  onAddStartProgram: () => void;
  onDeleteStartProgram: () => void;
  recentCount: number;
  onRecentCountChange: (count: number) => void;
  onResetEnv: () => void;
  onSaveEnvSettings: () => void;
  isPending: boolean;
  onShowToast: (msg: string) => void;
};

export function EnvTab({
  language,
  onLanguageChange,
  selectedSkin,
  onSkinChange,
  defaultModule,
  onDefaultModuleChange,
  startProgram,
  onStartProgramChange,
  startProgramsList,
  onAddStartProgram,
  onDeleteStartProgram,
  recentCount,
  onRecentCountChange,
  onResetEnv,
  onSaveEnvSettings,
  isPending,
  onShowToast,
}: EnvTabProps) {
  return (
    <div className="flex flex-col h-full justify-between">
      <div>
        {/* Header */}
        <div className="flex items-start gap-4 mb-6">
          <div className="p-1 rounded text-gray-700">
            <Monitor className="size-9 stroke-[1.6] text-gray-700" />
          </div>
          <div>
            <h2 className="text-[21px] font-bold text-[#382f63] tracking-tight">환경설정</h2>
            <p className="text-xs text-gray-500 mt-0.5">ERP 기본환경을 설정 할 수 있습니다.</p>
          </div>
        </div>

        {/* Form Controls */}
        <div className="space-y-3 text-[13px] text-gray-800">
          {/* 언어 */}
          <div className="flex items-center">
            <label className="w-28 text-right pr-4 font-bold text-gray-700 shrink-0">언어</label>
            <select
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
              className="w-64 border border-gray-300 rounded px-2.5 py-1 text-xs text-gray-800 bg-white focus:outline-none focus:border-[#534685]"
            >
              <option value="Korean">Korean</option>
              <option value="English">English</option>
              <option value="Japanese">Japanese</option>
              <option value="Chinese">Chinese</option>
            </select>
          </div>

          {/* Skin변경 (테마 선택) */}
          <div className="flex items-center">
            <label className="w-28 text-right pr-4 font-bold text-gray-700 shrink-0">Skin변경</label>
            <select
              value={selectedSkin}
              onChange={(e) => onSkinChange(e.target.value as SkinThemeKey)}
              className="w-64 border border-gray-300 rounded px-2.5 py-1 text-xs text-gray-800 bg-white focus:outline-none focus:border-[#534685] font-medium"
            >
              {Object.entries(SKIN_THEMES).map(([key, item]) => (
                <option key={key} value={key}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          {/* 기본모듈 & 시작프로그램 하이라이트 박스 (그레이 밴드) */}
          <div className="bg-[#f2f2f4] p-3 rounded-xs my-2.5 space-y-2.5 border border-gray-200">
            {/* 기본모듈 */}
            <div className="flex items-center">
              <label className="w-24 text-right pr-4 font-bold text-gray-700 shrink-0">기본모듈</label>
              <select
                value={defaultModule}
                onChange={(e) => onDefaultModuleChange(e.target.value)}
                className="w-60 border border-gray-300 rounded px-2.5 py-1 text-xs text-gray-800 bg-white focus:outline-none focus:border-[#534685]"
              >
                <option value="운영관리">운영관리</option>
                <option value="결산관리">결산관리</option>
                <option value="예산관리">예산관리</option>
                <option value="원가관리">원가관리</option>
                <option value="자금관리">자금관리</option>
                <option value="시스템관리">시스템관리</option>
              </select>
            </div>

            {/* +시작프로그램 */}
            <div className="flex items-center">
              <label className="w-24 text-right pr-4 font-bold text-gray-700 shrink-0">+시작프로그램</label>
              <div className="flex items-center gap-2">
                <select
                  value={startProgram}
                  onChange={(e) => onStartProgramChange(e.target.value)}
                  className="w-44 border border-gray-300 rounded px-2 py-1 text-xs text-gray-800 bg-white focus:outline-none focus:border-[#534685]"
                >
                  {startProgramsList.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onAddStartProgram}
                  className="border border-[#999] bg-gradient-to-b from-[#f9f9fa] to-[#e4e4e7] hover:from-[#f0f0f2] hover:to-[#dadadc] text-gray-800 font-bold px-3 py-1 text-xs rounded-xs shadow-xs active:translate-y-px cursor-pointer"
                >
                  추가
                </button>
                <button
                  type="button"
                  onClick={onDeleteStartProgram}
                  className="border border-[#999] bg-gradient-to-b from-[#f9f9fa] to-[#e4e4e7] hover:from-[#f0f0f2] hover:to-[#dadadc] text-gray-800 font-bold px-3 py-1 text-xs rounded-xs shadow-xs active:translate-y-px cursor-pointer"
                >
                  삭제
                </button>
              </div>
            </div>
          </div>

          {/* 최근화면 수 */}
          <div className="flex items-center">
            <label className="w-28 text-right pr-4 font-bold text-gray-700 shrink-0">최근화면 수</label>
            <div className="flex items-center">
              <input
                type="number"
                min="5"
                max="100"
                value={recentCount}
                onChange={(e) => onRecentCountChange(parseInt(e.target.value, 10) || 50)}
                className="w-14 border border-gray-300 rounded px-2 py-0.5 text-xs text-center font-bold text-gray-800 focus:outline-none focus:border-[#534685]"
              />
              <span className="text-xs text-gray-500 ml-2">작업화면에 갯수를 설정할 수 있습니다.</span>
            </div>
          </div>

          {/* 사용자환경초기화 */}
          <div className="flex items-center">
            <label className="w-28 text-right pr-4 font-bold text-gray-700 shrink-0">사용자환경초기화</label>
            <div className="flex items-center">
              <button
                type="button"
                onClick={onResetEnv}
                className="border border-[#999] bg-gradient-to-b from-[#f9f9fa] to-[#e4e4e7] hover:from-[#f0f0f2] hover:to-[#dadadc] text-gray-800 font-bold px-3 py-1 text-xs rounded-xs shadow-xs active:translate-y-px cursor-pointer"
              >
                초기화
              </button>
              <span className="text-xs text-gray-500 ml-2">사용자환경이 초기값으로 변경됩니다.</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Buttons (설정저장 / 고급) */}
      <div className="flex items-center justify-center gap-2 pt-4 border-t border-gray-100">
        <button
          type="button"
          onClick={onSaveEnvSettings}
          disabled={isPending}
          className="bg-[#534685] hover:bg-[#43376e] text-white font-bold px-6 py-1.5 text-xs rounded-xs shadow-sm flex items-center gap-1.5 active:translate-y-px transition-colors cursor-pointer"
        >
          {isPending && <Loader2 className="size-3.5 animate-spin" />}
          <span>설정저장</span>
        </button>
        <button
          type="button"
          onClick={() => onShowToast("고급 설정 모드가 활성화되었습니다.")}
          className="border border-[#999] bg-gradient-to-b from-[#f9f9fa] to-[#e4e4e7] hover:from-[#f0f0f2] hover:to-[#dadadc] text-gray-800 font-bold px-6 py-1.5 text-xs rounded-xs shadow-xs active:translate-y-px cursor-pointer"
        >
          고급
        </button>
      </div>
    </div>
  );
}
