"use client";

import { useState, useTransition } from "react";
import { saveThemeConfig } from "@/app/actions/theme";
import { ThemeConfig } from "@/lib/theme";
import { Check, LayoutTemplate, Type, Loader2 } from "lucide-react";

const THEME_PRESETS = [
  {
    id: "classic-light",
    name: "클래식 라이트 (Classic Light)",
    description: "기본 테마. 깨끗한 흰색 배경과 청록색 포인트.",
    config: {
      background: "#f5f7f6",
      foreground: "#211f1c",
      muted: "#68625d",
      line: "#dfe4e2",
      surface: "#ffffff",
      surfaceSoft: "#eef3f1",
      brand: "#0f766e",
      brandStrong: "#115e59",
    }
  },
  {
    id: "dark-knight",
    name: "다크 나이트 (Dark Knight)",
    description: "눈이 편안한 다크 모드. 어두운 네이비 배경과 에메랄드 포인트.",
    config: {
      background: "#0f172a",
      foreground: "#f8fafc",
      muted: "#94a3b8",
      line: "#334155",
      surface: "#1e293b",
      surfaceSoft: "#020617",
      brand: "#14b8a6",
      brandStrong: "#0d9488",
    }
  },
  {
    id: "blue-corporate",
    name: "블루 코퍼레이트 (Blue Corporate)",
    description: "신뢰감을 주는 엔터프라이즈 테마. 푸른색 브랜드 컬러.",
    config: {
      background: "#f0f4f8",
      foreground: "#0f172a",
      muted: "#475569",
      line: "#cbd5e1",
      surface: "#ffffff",
      surfaceSoft: "#e2e8f0",
      brand: "#0284c7",
      brandStrong: "#0369a1",
    }
  }
];

const FONT_PRESETS = [
  { id: "Arial, Helvetica, sans-serif", name: "시스템 기본 폰트" },
  { id: "'Noto Sans KR', sans-serif", name: "Noto Sans KR (본고딕)" },
  { id: "'Inter', sans-serif", name: "Inter (영문 특화)" },
];

export function ThemeForm({ initialTheme }: { initialTheme: ThemeConfig }) {
  const [isPending, startTransition] = useTransition();
  const [activeThemeId, setActiveThemeId] = useState(initialTheme.themeName || "classic-light");
  const [activeFont, setActiveFont] = useState(initialTheme.fontFamily || FONT_PRESETS[0].id);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleSave = () => {
    const selectedPreset = THEME_PRESETS.find(p => p.id === activeThemeId) || THEME_PRESETS[0];
    
    const newConfig: ThemeConfig = {
      themeName: activeThemeId,
      fontFamily: activeFont,
      ...selectedPreset.config
    };

    startTransition(async () => {
      setMessage(null);
      const result = await saveThemeConfig(newConfig);
      if (result.success) {
        setMessage({ type: "success", text: "테마가 성공적으로 적용되었습니다." });
        setTimeout(() => setMessage(null), 3000);
      } else {
        setMessage({ type: "error", text: result.error || "테마 저장 실패" });
      }
    });
  };

  return (
    <div className="space-y-8 max-w-5xl">
      {/* Theme Presets */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 border-b border-[var(--line)] pb-2">
          <LayoutTemplate className="size-5 text-[var(--brand)]" />
          <h2 className="text-lg font-bold text-[var(--foreground)]">시스템 테마 선택</h2>
        </div>
        
        <div className="grid gap-6 md:grid-cols-3">
          {THEME_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setActiveThemeId(preset.id)}
              className={`flex flex-col text-left overflow-hidden rounded-xl border-2 transition-all duration-200 ${
                activeThemeId === preset.id 
                  ? "border-[var(--brand)] shadow-lg shadow-[var(--brand)]/20 scale-[1.02]" 
                  : "border-[var(--line)] hover:border-[var(--brand)]/50 hover:shadow-md bg-[var(--surface)]"
              }`}
            >
              {/* Preview Box */}
              <div 
                className="h-32 w-full p-4 relative" 
                style={{ backgroundColor: preset.config.background }}
              >
                <div className="absolute inset-4 rounded-lg shadow-sm overflow-hidden flex flex-col" style={{ backgroundColor: preset.config.surface, borderColor: preset.config.line, borderWidth: "1px" }}>
                  <div className="h-6 flex items-center px-2" style={{ backgroundColor: preset.config.surfaceSoft, borderBottom: `1px solid ${preset.config.line}` }}>
                    <div className="w-16 h-2 rounded" style={{ backgroundColor: preset.config.muted, opacity: 0.5 }}></div>
                  </div>
                  <div className="flex-1 p-2 flex flex-col gap-2">
                    <div className="w-1/2 h-3 rounded" style={{ backgroundColor: preset.config.foreground }}></div>
                    <div className="w-3/4 h-2 rounded" style={{ backgroundColor: preset.config.muted, opacity: 0.5 }}></div>
                    <div className="mt-auto w-12 h-4 rounded ml-auto" style={{ backgroundColor: preset.config.brand }}></div>
                  </div>
                </div>
              </div>
              
              {/* Description */}
              <div className="p-4 bg-[var(--surface)] border-t border-[var(--line)] flex-1 w-full">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="font-bold text-[var(--foreground)]">{preset.name}</h3>
                  {activeThemeId === preset.id && (
                    <Check className="size-4 text-[var(--brand)]" strokeWidth={3} />
                  )}
                </div>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  {preset.description}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Font Presets */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 border-b border-[var(--line)] pb-2">
          <Type className="size-5 text-[var(--brand)]" />
          <h2 className="text-lg font-bold text-[var(--foreground)]">글꼴(Font) 설정</h2>
        </div>
        
        <div className="grid gap-4 md:grid-cols-3">
          {FONT_PRESETS.map((font) => (
            <button
              key={font.id}
              type="button"
              onClick={() => setActiveFont(font.id)}
              className={`p-4 rounded-lg border-2 text-left transition-all ${
                activeFont === font.id
                  ? "border-[var(--brand)] bg-[var(--brand)]/5"
                  : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--brand)]/50"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-sm text-[var(--foreground)]">{font.name}</span>
                {activeFont === font.id && <Check className="size-4 text-[var(--brand)]" />}
              </div>
              <p className="text-lg text-[var(--foreground)]" style={{ fontFamily: font.id }}>
                가나다라마바사 ABC 123
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Actions */}
      <div className="pt-6 border-t border-[var(--line)] flex items-center justify-between">
        <div className="text-sm font-semibold">
          {message && (
            <span className={message.type === "success" ? "text-[var(--brand)]" : "text-red-500"}>
              {message.text}
            </span>
          )}
        </div>
        <button
          onClick={handleSave}
          disabled={isPending}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[var(--brand)] hover:bg-[var(--brand-strong)] text-white font-bold transition shadow-lg shadow-[var(--brand)]/20 disabled:opacity-50 cursor-pointer"
        >
          {isPending ? <Loader2 className="size-4 animate-spin" /> : "테마 적용 및 저장"}
        </button>
      </div>
    </div>
  );
}
