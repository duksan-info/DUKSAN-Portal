"use client";

import { ChevronDown, Minus, Plus } from "lucide-react";
import { FONT_SCALE_PRESETS, UiItemSettings } from "../types";

export type UiSettingTabProps = {
  uiSettings: UiItemSettings;
  onUiSettingsChange: React.Dispatch<React.SetStateAction<UiItemSettings>>;
  onLivePreview?: (next: UiItemSettings) => void;
  onReset: () => void;
  onSave: () => void;
};

export function UiSettingTab({
  uiSettings,
  onUiSettingsChange,
  onLivePreview,
  onReset,
  onSave,
}: UiSettingTabProps) {
  const currentScale = uiSettings.fontScale ?? 1.15;
  const currentPercent = Math.round(currentScale * 100);
  const isCustomPreset = !FONT_SCALE_PRESETS.some(
    (p) => Math.abs(p.value - currentScale) < 0.005
  );

  const updateScale = (nextScale: number) => {
    const clamped = Math.min(1.5, Math.max(0.9, Math.round(nextScale * 100) / 100));
    onUiSettingsChange((prev) => {
      const updated = { ...prev, fontScale: clamped };
      if (onLivePreview) onLivePreview(updated);
      return updated;
    });
  };
  return (
    <div className="flex flex-col h-full justify-between select-none">
      <div>
        {/* Header */}
        <div className="flex items-start gap-3.5 mb-5">
          {/* Desktop Application Window Layout Icon */}
          <div className="shrink-0 mt-0.5">
            <svg width="42" height="34" viewBox="0 0 42 34" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect x="2" y="2" width="38" height="30" rx="2" stroke="#4b5563" strokeWidth="2.5" fill="#ffffff" />
              <path d="M2 4C2 2.89543 2.89543 2 4 2H38C39.1046 2 40 2.89543 40 4V8H2V4Z" fill="#9ca3af" />
              <rect x="6" y="12" width="9" height="16" fill="#38bdf8" />
              <rect x="18" y="12" width="18" height="6.5" fill="#38bdf8" />
              <rect x="18" y="21.5" width="18" height="6.5" fill="#38bdf8" />
            </svg>
          </div>
          <div>
            <h2 className="text-[20px] font-bold text-[#453773] tracking-tight">화면항목셋팅</h2>
            <p className="text-[12px] text-gray-500 mt-0.5">화면의 항목 색상, 글씨체 및 글자 크기를 개인별로 설정할 수 있습니다.</p>
          </div>
        </div>

        {/* Main Form Fields */}
        <div className="space-y-3.5 pt-1">
          {/* 1. 항목명 색 */}
          <div className="flex items-center gap-3">
            <span className="w-[75px] shrink-0 font-bold text-[13px] text-gray-900 text-left">
              항목명 색
            </span>
            <div className="flex-1 flex items-center border border-[#9ca3af] rounded-[4px] bg-white h-[32px] overflow-hidden shadow-2xs">
              {/* 기본 항목명 색 */}
              <div 
                className="flex-1 flex items-center justify-between px-3 h-full cursor-pointer hover:bg-gray-50 transition-colors relative"
                title="기본 항목명 글자색 변경"
              >
                <span className="text-xs text-gray-800 font-medium select-none">기본</span>
                <div className="flex items-center gap-2">
                  <div 
                    className="w-16 h-4.5 rounded-[2px] border border-gray-400 shadow-2xs" 
                    style={{ backgroundColor: uiSettings.labelColorDefault }} 
                  />
                  <ChevronDown className="size-3 text-gray-500" />
                </div>
                <input 
                  type="color" 
                  value={uiSettings.labelColorDefault} 
                  onChange={(e) => onUiSettingsChange(prev => ({ ...prev, labelColorDefault: e.target.value }))}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" 
                  title="기본 항목명 글자색 선택"
                />
              </div>

              {/* 세로 구분선 */}
              <div className="w-[1px] h-full bg-[#cbd5e1]" />

              {/* 필수항목 색 */}
              <div 
                className="flex-1 flex items-center justify-between px-3 h-full cursor-pointer hover:bg-gray-50 transition-colors relative"
                title="필수 항목명 글자색 변경"
              >
                <span className="text-xs text-gray-800 font-medium select-none">필수항목</span>
                <div className="flex items-center gap-2">
                  <div 
                    className="w-16 h-4.5 rounded-[2px] border border-gray-400 shadow-2xs" 
                    style={{ backgroundColor: uiSettings.labelColorRequired }} 
                  />
                  <ChevronDown className="size-3 text-gray-500" />
                </div>
                <input 
                  type="color" 
                  value={uiSettings.labelColorRequired} 
                  onChange={(e) => onUiSettingsChange(prev => ({ ...prev, labelColorRequired: e.target.value }))}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" 
                  title="필수 항목명 글자색 선택"
                />
              </div>
            </div>
          </div>

          {/* 2. 항목색 (트리 브라켓 연결) */}
          <div className="flex items-start gap-3">
            <span className="w-[75px] shrink-0 font-bold text-[13px] text-gray-900 text-left pt-2">
              항목색
            </span>
            <div className="flex-1 relative flex">
              {/* Bracket tree connector SVG */}
              <div className="w-3.5 shrink-0 relative">
                <svg className="absolute left-0 top-0 h-full w-full" viewBox="0 0 14 102" preserveAspectRatio="none">
                  <line x1="2" y1="15" x2="14" y2="15" stroke="#a0aec0" strokeWidth="1.5" />
                  <line x1="2" y1="51" x2="14" y2="51" stroke="#a0aec0" strokeWidth="1.5" />
                  <line x1="2" y1="87" x2="14" y2="87" stroke="#a0aec0" strokeWidth="1.5" />
                  <line x1="2" y1="15" x2="2" y2="87" stroke="#a0aec0" strokeWidth="1.5" />
                </svg>
              </div>

              {/* 3 Rows */}
              <div className="flex-1 flex flex-col gap-1.5">
                {/* Row 1: 기본항목색 */}
                <div className="flex items-center border border-[#9ca3af] rounded-[4px] h-[30px] overflow-hidden shadow-2xs">
                  {/* Background color side */}
                  <div 
                    className="flex-1 flex items-center justify-between px-3 h-full cursor-pointer relative hover:opacity-95 transition-opacity"
                    style={{ backgroundColor: uiSettings.fieldBgDefault, color: uiSettings.fieldTextDefault }}
                    title="기본 항목 배경색 변경"
                  >
                    <span className="text-xs font-medium select-none">기본항목색</span>
                    <ChevronDown className="size-3.5 opacity-60" />
                    <input 
                      type="color"
                      value={uiSettings.fieldBgDefault}
                      onChange={(e) => onUiSettingsChange(prev => ({ ...prev, fieldBgDefault: e.target.value }))}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      title="기본 항목 배경색 선택"
                    />
                  </div>
                  {/* Divider */}
                  <div className="w-[1px] h-full bg-[#9ca3af]" />
                  {/* Text color side (T ▼) */}
                  <div 
                    className="w-16 flex items-center justify-center gap-1.5 h-full cursor-pointer relative bg-white hover:bg-gray-50 transition-colors"
                    title="기본 항목 글자색 변경"
                  >
                    <span className="text-xs font-bold select-none" style={{ color: uiSettings.fieldTextDefault }}>T</span>
                    <ChevronDown className="size-3 text-gray-500" />
                    <input 
                      type="color"
                      value={uiSettings.fieldTextDefault}
                      onChange={(e) => onUiSettingsChange(prev => ({ ...prev, fieldTextDefault: e.target.value }))}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      title="기본 항목 글자색 선택"
                    />
                  </div>
                </div>

                {/* Row 2: 코드헬프 */}
                <div className="flex items-center border border-[#9ca3af] rounded-[4px] h-[30px] overflow-hidden shadow-2xs">
                  {/* Background color side */}
                  <div 
                    className="flex-1 flex items-center justify-between px-3 h-full cursor-pointer relative hover:opacity-95 transition-opacity"
                    style={{ backgroundColor: uiSettings.fieldBgCodeHelp, color: uiSettings.fieldTextCodeHelp }}
                    title="코드헬프 배경색 변경"
                  >
                    <span className="text-xs font-medium select-none">코드헬프</span>
                    <ChevronDown className="size-3.5 opacity-60" />
                    <input 
                      type="color"
                      value={uiSettings.fieldBgCodeHelp}
                      onChange={(e) => onUiSettingsChange(prev => ({ ...prev, fieldBgCodeHelp: e.target.value }))}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      title="코드헬프 배경색 선택"
                    />
                  </div>
                  {/* Divider */}
                  <div className="w-[1px] h-full bg-[#9ca3af]" />
                  {/* Text color side (T ▼) */}
                  <div 
                    className="w-16 flex items-center justify-center gap-1.5 h-full cursor-pointer relative bg-white hover:bg-gray-50 transition-colors"
                    title="코드헬프 글자색 변경"
                  >
                    <span className="text-xs font-bold select-none" style={{ color: uiSettings.fieldTextCodeHelp }}>T</span>
                    <ChevronDown className="size-3 text-gray-500" />
                    <input 
                      type="color"
                      value={uiSettings.fieldTextCodeHelp}
                      onChange={(e) => onUiSettingsChange(prev => ({ ...prev, fieldTextCodeHelp: e.target.value }))}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      title="코드헬프 글자색 선택"
                    />
                  </div>
                </div>

                {/* Row 3: 읽기전용 */}
                <div className="flex items-center border border-[#9ca3af] rounded-[4px] h-[30px] overflow-hidden shadow-2xs">
                  {/* Background color side */}
                  <div 
                    className="flex-1 flex items-center justify-between px-3 h-full cursor-pointer relative hover:opacity-95 transition-opacity"
                    style={{ backgroundColor: uiSettings.fieldBgReadOnly, color: uiSettings.fieldTextReadOnly }}
                    title="읽기전용 배경색 변경"
                  >
                    <span className="text-xs font-medium select-none">읽기전용</span>
                    <ChevronDown className="size-3.5 opacity-60" />
                    <input 
                      type="color"
                      value={uiSettings.fieldBgReadOnly}
                      onChange={(e) => onUiSettingsChange(prev => ({ ...prev, fieldBgReadOnly: e.target.value }))}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      title="읽기전용 배경색 선택"
                    />
                  </div>
                  {/* Divider */}
                  <div className="w-[1px] h-full bg-[#9ca3af]" />
                  {/* Text color side (T ▼) */}
                  <div 
                    className="w-16 flex items-center justify-center gap-1.5 h-full cursor-pointer relative bg-white hover:bg-gray-50 transition-colors"
                    title="읽기전용 글자색 변경"
                  >
                    <span className="text-xs font-bold select-none" style={{ color: uiSettings.fieldTextReadOnly }}>T</span>
                    <ChevronDown className="size-3 text-gray-500" />
                    <input 
                      type="color"
                      value={uiSettings.fieldTextReadOnly}
                      onChange={(e) => onUiSettingsChange(prev => ({ ...prev, fieldTextReadOnly: e.target.value }))}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      title="읽기전용 글자색 선택"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 3. 글씨체 */}
          <div className="flex items-center gap-3">
            <span className="w-[75px] shrink-0 font-bold text-[13px] text-gray-900 text-left">
              글씨체
            </span>
            <div className="flex-1 flex items-center gap-4">
              <div className="relative">
                <select 
                  value={uiSettings.fontFamily}
                  onChange={(e) => {
                    const nextFont = e.target.value;
                    onUiSettingsChange(prev => {
                      const updated = { ...prev, fontFamily: nextFont };
                      if (onLivePreview) onLivePreview(updated);
                      return updated;
                    });
                  }}
                  className="w-[180px] h-[30px] border border-[#9ca3af] rounded-[3px] px-2.5 text-xs bg-white text-gray-800 focus:outline-none focus:border-[#534685] appearance-none pr-7 shadow-2xs font-medium cursor-pointer"
                >
                  <option value="Malgun Gothic, '맑은 고딕', AppleSDGothicNeo, sans-serif">Malgun Gothic</option>
                  <option value="'Nanum Gothic', '나눔고딕', sans-serif">Nanum Gothic</option>
                  <option value="'Noto Sans KR', sans-serif">Noto Sans KR</option>
                  <option value="Pretendard, -apple-system, sans-serif">Pretendard</option>
                  <option value="Dotum, '돋움', sans-serif">Dotum</option>
                  <option value="Gulim, '굴림', sans-serif">Gulim</option>
                  <option value="Batang, '바탕', serif">Batang</option>
                  <option value="'Segoe UI', sans-serif">Segoe UI</option>
                  <option value="Arial, sans-serif">Arial</option>
                </select>
                <ChevronDown className="size-3.5 text-gray-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              {/* 글씨체 및 글자 크기 실시간 미리보기 */}
              <div className="flex-1 min-w-0 px-2.5 py-1 rounded border border-gray-200 bg-gray-50 truncate">
                <span 
                  data-erp-font-preview="true"
                  style={{
                    fontFamily: uiSettings.fontFamily,
                    fontSize: `${Math.round(12 * currentScale * 10) / 10}px`,
                  }} 
                  className="text-gray-800 font-medium select-none"
                >
                  가나다라 ABCD 123,450원
                </span>
              </div>
            </div>
          </div>

          {/* 4. 글자 크기 */}
          <div className="flex items-center gap-3">
            <span className="w-[75px] shrink-0 font-bold text-[13px] text-gray-900 text-left">
              글자 크기
            </span>
            <div className="flex-1 flex items-center gap-3">
              <div className="relative">
                <select
                  value={isCustomPreset ? "CUSTOM" : String(currentScale)}
                  onChange={(e) => {
                    if (e.target.value !== "CUSTOM") {
                      updateScale(Number(e.target.value));
                    }
                  }}
                  className="w-[180px] h-[30px] border border-[#9ca3af] rounded-[3px] px-2.5 text-xs bg-white text-gray-800 focus:outline-none focus:border-[#534685] appearance-none pr-7 shadow-2xs font-medium cursor-pointer"
                >
                  {FONT_SCALE_PRESETS.map((preset) => (
                    <option key={preset.value} value={String(preset.value)}>
                      {preset.label}
                    </option>
                  ))}
                  {isCustomPreset && (
                    <option value="CUSTOM">사용자 지정 ({currentPercent}%)</option>
                  )}
                </select>
                <ChevronDown className="size-3.5 text-gray-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              {/* 미세 조절 (- / % / +) */}
              <div className="inline-flex items-center border border-[#9ca3af] rounded-[3px] h-[30px] bg-white overflow-hidden shadow-2xs">
                <button
                  type="button"
                  onClick={() => updateScale(currentScale - 0.05)}
                  disabled={currentScale <= 0.9}
                  className="w-7 h-full flex items-center justify-center hover:bg-gray-100 disabled:opacity-40 cursor-pointer border-r border-gray-300 text-gray-700"
                  title="글자 크기 5% 축소"
                >
                  <Minus className="size-3.5" />
                </button>
                <span className="w-14 text-center font-mono font-bold text-xs text-[#453773]">
                  {currentPercent}%
                </span>
                <button
                  type="button"
                  onClick={() => updateScale(currentScale + 0.05)}
                  disabled={currentScale >= 1.5}
                  className="w-7 h-full flex items-center justify-center hover:bg-gray-100 disabled:opacity-40 cursor-pointer border-l border-gray-300 text-gray-700"
                  title="글자 크기 5% 확대"
                >
                  <Plus className="size-3.5" />
                </button>
              </div>

              <span className="text-[11px] text-gray-500 truncate">
                기준 약 {Math.round(11 * currentScale * 10) / 10}px ~ {Math.round(12 * currentScale * 10) / 10}px
              </span>
            </div>
          </div>

          {/* 5. 초기화 */}
          <div className="flex items-center gap-3">
            <span className="w-[75px] shrink-0 font-bold text-[13px] text-gray-900 text-left">
              초기화
            </span>
            <div className="flex-1">
              <button
                type="button"
                onClick={onReset}
                className="w-full h-[32px] rounded-[3px] border border-[#9ca3af] bg-gradient-to-b from-[#fbfbfb] via-[#e5e7eb] to-[#d4d4d8] hover:from-[#ffffff] hover:to-[#e4e4e7] active:from-[#d4d4d8] active:to-[#e5e7eb] text-gray-800 font-bold text-xs shadow-[0_1px_2px_rgba(0,0,0,0.1),inset_0_1px_0_rgba(255,255,255,0.8)] cursor-pointer flex items-center justify-center transition-all"
              >
                항목 셋팅 초기화
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom: 셋팅정보저장 (하단 중앙 퍼플 버튼) */}
      <div className="flex justify-center pt-4 pb-1">
        <button
          type="button"
          onClick={onSave}
          className="bg-gradient-to-b from-[#6b589e] to-[#4e3f7a] hover:from-[#7864ab] hover:to-[#574787] text-white font-bold px-12 py-2 text-xs rounded-[4px] shadow-[0_2px_4px_rgba(0,0,0,0.3)] border border-[#3e3263] cursor-pointer active:translate-y-[1px] transition-all"
        >
          셋팅정보저장
        </button>
      </div>
    </div>
  );
}
