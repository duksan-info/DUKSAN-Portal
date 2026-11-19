import { ThemeConfig } from "@/lib/theme";

export type SkinThemeKey = "genuine" | "classic-blue" | "emerald" | "dark-slate" | "warm-gray";

export type SkinTokens = {
  railBg: string;
  railBorder: string;
  railItemHover: string;
  railItemActive: string;
  railText: string;
  railActiveText: string;
  drawerBg: string;
  drawerHeader: string;
  tabBg: string;
  tabBorder: string;
  tabInactiveBg: string;
  tabInactiveHover: string;
  tabInactiveText: string;
  tabActiveBg: string;
  tabActiveText: string;
  accent: string;
  accentHover: string;
  contentBg: string;
};

export const SKIN_THEMES: Record<SkinThemeKey, { name: string; label: string; config: ThemeConfig; tokens: SkinTokens }> = {
  "genuine": {
    name: "genuine",
    label: "genuine (클래식 정품 퍼플)",
    config: {
      themeName: "genuine",
      background: "#f4f2f8",
      foreground: "#211f1c",
      muted: "#68625d",
      line: "#d9d0e8",
      surface: "#ffffff",
      surfaceSoft: "#eee9f7",
      brand: "#5c4c92",
      brandStrong: "#483b79",
      fontFamily: "Arial, Helvetica, sans-serif",
    },
    tokens: {
      railBg: "#eee9f7",
      railBorder: "#d9d0e8",
      railItemHover: "#e4dcf2",
      railItemActive: "#ded5ee",
      railText: "#6b42b6",
      railActiveText: "#5e2bb8",
      drawerBg: "#ffffff",
      drawerHeader: "#5e2bb8",
      tabBg: "#534685",
      tabBorder: "#43376e",
      tabInactiveBg: "#43376e",
      tabInactiveHover: "#504282",
      tabInactiveText: "#d1c9e8",
      tabActiveBg: "#ffffff",
      tabActiveText: "#382f63",
      accent: "#7c4dff",
      accentHover: "#651fff",
      contentBg: "#fbfafc",
    }
  },
  "classic-blue": {
    name: "classic-blue",
    label: "classic-blue (엔터프라이즈 네이비)",
    config: {
      themeName: "classic-blue",
      background: "#f1f5f9",
      foreground: "#0f172a",
      muted: "#64748b",
      line: "#cbd5e1",
      surface: "#ffffff",
      surfaceSoft: "#e2e8f0",
      brand: "#1e40af",
      brandStrong: "#1e3a8a",
      fontFamily: "Arial, Helvetica, sans-serif",
    },
    tokens: {
      railBg: "#e2e8f0",
      railBorder: "#cbd5e1",
      railItemHover: "#dbeafe",
      railItemActive: "#bfdbfe",
      railText: "#1e40af",
      railActiveText: "#1d4ed8",
      drawerBg: "#ffffff",
      drawerHeader: "#1e40af",
      tabBg: "#1e293b",
      tabBorder: "#0f172a",
      tabInactiveBg: "#334155",
      tabInactiveHover: "#475569",
      tabInactiveText: "#cbd5e1",
      tabActiveBg: "#ffffff",
      tabActiveText: "#0f172a",
      accent: "#2563eb",
      accentHover: "#1d4ed8",
      contentBg: "#f8fafc",
    }
  },
  "emerald": {
    name: "emerald",
    label: "emerald (모던 에메랄드 그린)",
    config: {
      themeName: "emerald",
      background: "#f5f7f6",
      foreground: "#211f1c",
      muted: "#68625d",
      line: "#dfe4e2",
      surface: "#ffffff",
      surfaceSoft: "#eef3f1",
      brand: "#0f766e",
      brandStrong: "#115e59",
      fontFamily: "Arial, Helvetica, sans-serif",
    },
    tokens: {
      railBg: "#e6f4f1",
      railBorder: "#ccebe4",
      railItemHover: "#d5f0ea",
      railItemActive: "#bfe9df",
      railText: "#0f766e",
      railActiveText: "#115e59",
      drawerBg: "#ffffff",
      drawerHeader: "#0f766e",
      tabBg: "#134e4a",
      tabBorder: "#042f2e",
      tabInactiveBg: "#115e59",
      tabInactiveHover: "#0f766e",
      tabInactiveText: "#ccfbf1",
      tabActiveBg: "#ffffff",
      tabActiveText: "#134e4a",
      accent: "#0d9488",
      accentHover: "#0f766e",
      contentBg: "#f4fbf9",
    }
  },
  "dark-slate": {
    name: "dark-slate",
    label: "dark-slate (다크 슬레이트 모드)",
    config: {
      themeName: "dark-slate",
      background: "#0f172a",
      foreground: "#f8fafc",
      muted: "#94a3b8",
      line: "#334155",
      surface: "#1e293b",
      surfaceSoft: "#334155",
      brand: "#6366f1",
      brandStrong: "#4f46e5",
      fontFamily: "Arial, Helvetica, sans-serif",
    },
    tokens: {
      railBg: "#0f172a",
      railBorder: "#1e293b",
      railItemHover: "#1e293b",
      railItemActive: "#334155",
      railText: "#94a3b8",
      railActiveText: "#38bdf8",
      drawerBg: "#1e293b",
      drawerHeader: "#38bdf8",
      tabBg: "#020617",
      tabBorder: "#1e293b",
      tabInactiveBg: "#0f172a",
      tabInactiveHover: "#1e293b",
      tabInactiveText: "#94a3b8",
      tabActiveBg: "#1e293b",
      tabActiveText: "#f8fafc",
      accent: "#38bdf8",
      accentHover: "#0ea5e9",
      contentBg: "#0f172a",
    }
  },
  "warm-gray": {
    name: "warm-gray",
    label: "warm-gray (오피스 웜 그레이)",
    config: {
      themeName: "warm-gray",
      background: "#fafaf9",
      foreground: "#1c1917",
      muted: "#78716c",
      line: "#e7e5e4",
      surface: "#ffffff",
      surfaceSoft: "#f5f5f4",
      brand: "#475569",
      brandStrong: "#334155",
      fontFamily: "Arial, Helvetica, sans-serif",
    },
    tokens: {
      railBg: "#f0eee9",
      railBorder: "#e2ded7",
      railItemHover: "#e7e4dc",
      railItemActive: "#dedad0",
      railText: "#57534e",
      railActiveText: "#292524",
      drawerBg: "#ffffff",
      drawerHeader: "#44403c",
      tabBg: "#44403c",
      tabBorder: "#292524",
      tabInactiveBg: "#57534e",
      tabInactiveHover: "#6b6661",
      tabInactiveText: "#e7e5e4",
      tabActiveBg: "#ffffff",
      tabActiveText: "#1c1917",
      accent: "#78716c",
      accentHover: "#57534e",
      contentBg: "#fafaf9",
    }
  }
};

export function applyThemeToDocument(themeKey: SkinThemeKey) {
  const theme = SKIN_THEMES[themeKey] || SKIN_THEMES["genuine"];
  if (typeof document === "undefined") return;

  const t = theme.tokens;
  const c = theme.config;

  let styleEl = document.getElementById("erp-skin-override");
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "erp-skin-override";
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `
    :root {
      --background: ${c.background};
      --foreground: ${c.foreground};
      --muted: ${c.muted};
      --line: ${c.line};
      --surface: ${c.surface};
      --surface-soft: ${c.surfaceSoft};
      --brand: ${c.brand};
      --brand-strong: ${c.brandStrong};

      --erp-rail-bg: ${t.railBg};
      --erp-rail-border: ${t.railBorder};
      --erp-rail-hover: ${t.railItemHover};
      --erp-rail-active: ${t.railItemActive};
      --erp-rail-text: ${t.railText};
      --erp-rail-active-text: ${t.railActiveText};

      --erp-drawer-bg: ${t.drawerBg};
      --erp-drawer-header: ${t.drawerHeader};

      --erp-tab-bg: ${t.tabBg};
      --erp-tab-border: ${t.tabBorder};
      --erp-tab-inactive-bg: ${t.tabInactiveBg};
      --erp-tab-inactive-hover: ${t.tabInactiveHover};
      --erp-tab-inactive-text: ${t.tabInactiveText};
      --erp-tab-active-bg: ${t.tabActiveBg};
      --erp-tab-active-text: ${t.tabActiveText};

      --erp-accent: ${t.accent};
      --erp-accent-hover: ${t.accentHover};
      --erp-content-bg: ${t.contentBg};
    }
  `;

  localStorage.setItem("erp_skin", themeKey);
  window.dispatchEvent(new CustomEvent("erp-skin-changed", { detail: themeKey }));
}

export type UiItemSettings = {
  labelColorDefault: string;
  labelColorRequired: string;
  fieldBgDefault: string;
  fieldTextDefault: string;
  fieldBgCodeHelp: string;
  fieldTextCodeHelp: string;
  fieldBgReadOnly: string;
  fieldTextReadOnly: string;
  fontFamily: string;
  fontScale: number;
};

export const FONT_SCALE_PRESETS: { value: number; label: string }[] = [
  { value: 0.95, label: "작게 (95%)" },
  { value: 1.0, label: "기존 크기 (100%)" },
  { value: 1.1, label: "약간 크게 (110%)" },
  { value: 1.15, label: "표준 권장 (115% · 기본)" },
  { value: 1.25, label: "크게 (125%)" },
  { value: 1.35, label: "더 크게 (135%)" },
  { value: 1.45, label: "매우 크게 (145%)" },
];

export const DEFAULT_UI_ITEM_SETTINGS: UiItemSettings = {
  labelColorDefault: "#333333",
  labelColorRequired: "#c85a3a",
  fieldBgDefault: "#ffffff",
  fieldTextDefault: "#1f2937",
  fieldBgCodeHelp: "#dcf0fa",
  fieldTextCodeHelp: "#0f172a",
  fieldBgReadOnly: "#efefef",
  fieldTextReadOnly: "#475569",
  fontFamily: "Malgun Gothic, '맑은 고딕', AppleSDGothicNeo, sans-serif",
  fontScale: 1.15,
};

export function getUiSettingsStorageKey(userId?: string | null): string {
  return userId ? `erp_ui_item_settings:${userId}` : "erp_ui_item_settings";
}

export function normalizeUiItemSettings(
  settings?: Partial<UiItemSettings> | null
): UiItemSettings {
  const rawScale = Number(settings?.fontScale);
  const safeScale =
    Number.isFinite(rawScale) && rawScale >= 0.85 && rawScale <= 1.6
      ? Math.round(rawScale * 100) / 100
      : DEFAULT_UI_ITEM_SETTINGS.fontScale;

  return {
    ...DEFAULT_UI_ITEM_SETTINGS,
    ...(settings || {}),
    fontScale: safeScale,
  };
}

export function loadLocalUiItemSettings(userId?: string | null): UiItemSettings {
  if (typeof window === "undefined") return DEFAULT_UI_ITEM_SETTINGS;
  try {
    const userRaw = userId ? localStorage.getItem(getUiSettingsStorageKey(userId)) : null;
    const raw = userRaw || localStorage.getItem("erp_ui_item_settings");
    if (!raw) return DEFAULT_UI_ITEM_SETTINGS;
    return normalizeUiItemSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_UI_ITEM_SETTINGS;
  }
}

export function applyUiItemSettingsToDocument(
  rawSettings: Partial<UiItemSettings>,
  options?: { userId?: string | null; persistLocal?: boolean }
) {
  if (typeof document === "undefined") return;
  const settings = normalizeUiItemSettings(rawSettings);

  let styleEl = document.getElementById("erp-ui-settings-override");
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "erp-ui-settings-override";
    document.head.appendChild(styleEl);
  }

  styleEl.textContent = `
    :root {
      --erp-font-family: ${settings.fontFamily};
      --erp-font-scale: ${settings.fontScale};
      --text-xs: calc(0.75rem * ${settings.fontScale});
      --text-sm: calc(0.875rem * ${settings.fontScale});
      --text-base: calc(1rem * ${settings.fontScale});
      --text-lg: calc(1.125rem * ${settings.fontScale});
      --text-xl: calc(1.25rem * ${settings.fontScale});
      --text-2xl: calc(1.5rem * ${settings.fontScale});
      --erp-label-color-default: ${settings.labelColorDefault};
      --erp-label-color-required: ${settings.labelColorRequired};
      --erp-field-bg-default: ${settings.fieldBgDefault};
      --erp-field-text-default: ${settings.fieldTextDefault};
      --erp-field-bg-codehelp: ${settings.fieldBgCodeHelp};
      --erp-field-text-codehelp: ${settings.fieldTextCodeHelp};
      --erp-field-bg-readonly: ${settings.fieldBgReadOnly};
      --erp-field-text-readonly: ${settings.fieldTextReadOnly};
    }

    body, button, input, select, textarea {
      font-family: var(--erp-font-family, "Malgun Gothic", sans-serif);
    }

    .erp-label-default, label:not(.erp-label-required):not(.no-erp-label) {
      color: var(--erp-label-color-default, #333333);
    }

    .erp-label-required, label.required, .required-label {
      color: var(--erp-label-color-required, #c85a3a) !important;
    }

    .erp-field-default,
    input:not([readonly]):not([disabled]):not([type="checkbox"]):not([type="radio"]):not([type="color"]):not([type="button"]):not([type="submit"]):not(.no-erp-style) {
      background-color: var(--erp-field-bg-default, #ffffff);
      color: var(--erp-field-text-default, #1f2937);
    }

    .erp-field-codehelp,
    input[data-field-type="codehelp"],
    .bg-\\[\\#eaf3fa\\] {
      background-color: var(--erp-field-bg-codehelp, #dcf0fa) !important;
      color: var(--erp-field-text-codehelp, #0f172a) !important;
    }

    .erp-field-readonly,
    input[readonly],
    input[disabled],
    select[disabled],
    textarea[readonly],
    [data-field-type="readonly"] {
      background-color: var(--erp-field-bg-readonly, #efefef) !important;
      color: var(--erp-field-text-readonly, #475569) !important;
    }
  `;

  if (options?.persistLocal !== false) {
    try {
      const serialized = JSON.stringify(settings);
      localStorage.setItem("erp_ui_item_settings", serialized);
      if (options?.userId) {
        localStorage.setItem(getUiSettingsStorageKey(options.userId), serialized);
      }
    } catch {}
  }
  window.dispatchEvent(new CustomEvent("erp-ui-settings-changed", { detail: settings }));
}

export type MenuKey = 
  | "ENV" 
  | "PASSWORD" 
  | "BASIC_INFO" 
  | "VERSION" 
  | "UI_SETTING" 
  | "CLOSE_ALL" 
  | "LOGOUT" 
  | "EXIT";

export type ErpSettingsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  user?: any;
  userName?: string;
  database?: string;
  databaseName?: string;
  onLogout?: () => void;
  onCloseAllTabs?: () => void;
  availablePrograms?: { code: string; name: string }[];
};
