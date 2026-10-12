"use client";

import { useState, useEffect, useTransition } from "react";
import { 
  Monitor, 
  Lock, 
  Info, 
  Sliders, 
  X, 
  Check, 
  AlertCircle, 
  Loader2, 
  Eye,
  EyeOff,
  ChevronDown
} from "lucide-react";
import { ThemeConfig } from "@/lib/theme";
import { savePersonalThemeConfig } from "@/app/actions/theme";
import { changePasswordDirect } from "@/app/actions/user-password";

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
      --erp-rail-item-hover: ${t.railItemHover};
      --erp-rail-item-active: ${t.railItemActive};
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

  document.documentElement.setAttribute("data-skin", themeKey);
  localStorage.setItem("erp_skin", themeKey);

  // Notify components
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
};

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
};

export function applyUiItemSettingsToDocument(settings: UiItemSettings) {
  if (typeof document === "undefined") return;

  let styleEl = document.getElementById("erp-ui-settings-override");
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "erp-ui-settings-override";
    document.head.appendChild(styleEl);
  }

  styleEl.textContent = `
    :root {
      --erp-font-family: ${settings.fontFamily};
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

  localStorage.setItem("erp_ui_item_settings", JSON.stringify(settings));
  window.dispatchEvent(new CustomEvent("erp-ui-settings-changed", { detail: settings }));
}

type ErpSettingsModalProps = {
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

type MenuKey = 
  | "ENV" 
  | "PASSWORD" 
  | "BASIC_INFO" 
  | "VERSION" 
  | "UI_SETTING" 
  | "CLOSE_ALL" 
  | "LOGOUT" 
  | "EXIT";

export function ErpSettingsModal({
  isOpen,
  onClose,
  user,
  userName = "사용자",
  database = "default",
  databaseName,
  onLogout,
  onCloseAllTabs,
  availablePrograms = [
    { code: "P_NOTICE_01", name: "공지사항_duksan" },
    { code: "PRG_SYS_001", name: "프로그램명 수정(사이트)-법인별" },
    { code: "SIDE_SUB_INCOME_STATEMENT", name: "손익계산서" },
    { code: "SIDE_SUB_BALANCE_SHEET", name: "재무상태표" },
  ]
}: ErpSettingsModalProps) {
  const [activeMenu, setActiveMenu] = useState<MenuKey>("ENV");
  const [isPending, startTransition] = useTransition();

  // 1. 환경설정 Form State
  const [language, setLanguage] = useState("Korean");
  const [selectedSkin, setSelectedSkin] = useState<SkinThemeKey>("genuine");
  const [defaultModule, setDefaultModule] = useState("운영관리");
  const [startProgram, setStartProgram] = useState("공지사항_duksan");
  const [startProgramsList, setStartProgramsList] = useState<string[]>(["공지사항_duksan"]);
  const [recentCount, setRecentCount] = useState<number>(50);

  // 2. 비밀번호 관리 Form State
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);

  // 3. 화면항목셋팅 Form State
  const [uiSettings, setUiSettings] = useState<UiItemSettings>(DEFAULT_UI_ITEM_SETTINGS);

  // 알림 토스트 상태
  const [toast, setToast] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  // 초기 로컬스토리지 설정 로드
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedSkin = localStorage.getItem("erp_skin") as SkinThemeKey;
      if (savedSkin && SKIN_THEMES[savedSkin]) {
        setSelectedSkin(savedSkin);
        applyThemeToDocument(savedSkin);
      }
      const savedRecent = localStorage.getItem("erp_recent_count");
      if (savedRecent) {
        const num = parseInt(savedRecent, 10);
        if (!isNaN(num)) setRecentCount(num);
      }
      const savedStartPrg = localStorage.getItem("erp_start_program");
      if (savedStartPrg) {
        setStartProgram(savedStartPrg);
        setStartProgramsList([savedStartPrg]);
      }
      const savedModule = localStorage.getItem("erp_default_module");
      if (savedModule) setDefaultModule(savedModule);

      const savedUi = localStorage.getItem("erp_ui_item_settings");
      if (savedUi) {
        try {
          const parsed = JSON.parse(savedUi);
          setUiSettings({ ...DEFAULT_UI_ITEM_SETTINGS, ...parsed });
          applyUiItemSettingsToDocument({ ...DEFAULT_UI_ITEM_SETTINGS, ...parsed });
        } catch (e) {
          console.error("Failed to parse erp_ui_item_settings", e);
        }
      }
    }
  }, []);

  if (!isOpen) return null;

  // 화면항목셋팅 초기화 핸들러
  const handleResetUiSettings = () => {
    if (confirm("화면 항목 설정을 기본값으로 초기화하시겠습니까?")) {
      setUiSettings(DEFAULT_UI_ITEM_SETTINGS);
      applyUiItemSettingsToDocument(DEFAULT_UI_ITEM_SETTINGS);
      showToast("화면 항목 설정이 기본값으로 초기화되었습니다.");
    }
  };

  // 화면항목셋팅 저장 핸들러
  const handleSaveUiSettings = () => {
    applyUiItemSettingsToDocument(uiSettings);
    showToast("화면 항목 셋팅 정보가 저장되었습니다.");
  };

  // 스킨 변경 실시간 미리보기 핸들러
  const handleSkinChange = (newSkin: SkinThemeKey) => {
    setSelectedSkin(newSkin);
    applyThemeToDocument(newSkin);
  };

  // 환경설정 저장 핸들러
  const handleSaveEnvSettings = () => {
    startTransition(async () => {
      try {
        localStorage.setItem("erp_skin", selectedSkin);
        localStorage.setItem("erp_recent_count", String(recentCount));
        localStorage.setItem("erp_default_module", defaultModule);
        localStorage.setItem("erp_start_program", startProgram);
        
        applyThemeToDocument(selectedSkin);

        // DB에 유저 개인 테마 저장
        const themeConfig = SKIN_THEMES[selectedSkin].config;
        await savePersonalThemeConfig(themeConfig);

        showToast("ERP 기본환경 설정이 성공적으로 저장되었습니다.");
      } catch (err) {
        console.error("Failed to save settings:", err);
        showToast("환경설정 저장 중 오류가 발생했습니다.", "error");
      }
    });
  };

  // 환경설정 초기화 핸들러
  const handleResetEnv = () => {
    if (confirm("사용자 환경설정을 초기값으로 복원하시겠습니까?")) {
      setSelectedSkin("genuine");
      setLanguage("Korean");
      setDefaultModule("운영관리");
      setStartProgram("공지사항_duksan");
      setStartProgramsList(["공지사항_duksan"]);
      setRecentCount(50);

      localStorage.removeItem("erp_skin");
      localStorage.removeItem("erp_recent_count");
      localStorage.removeItem("erp_default_module");
      localStorage.removeItem("erp_start_program");

      applyThemeToDocument("genuine");
      showToast("사용자 환경이 초기값으로 복원되었습니다.");
    }
  };

  // 시작프로그램 추가 핸들러
  const handleAddStartProgram = () => {
    const nextProgram = availablePrograms.find(p => !startProgramsList.includes(p.name))?.name;
    if (nextProgram) {
      setStartProgramsList([...startProgramsList, nextProgram]);
      setStartProgram(nextProgram);
      showToast(`'${nextProgram}' 시작프로그램이 추가되었습니다.`);
    } else {
      showToast("추가할 수 있는 추가 프로그램이 없습니다.", "error");
    }
  };

  // 시작프로그램 삭제 핸들러
  const handleDeleteStartProgram = () => {
    if (startProgramsList.length <= 1) {
      showToast("최소 1개 이상의 시작프로그램이 유지되어야 합니다.", "error");
      return;
    }
    const filtered = startProgramsList.filter(p => p !== startProgram);
    setStartProgramsList(filtered);
    setStartProgram(filtered[0] || "공지사항_duksan");
    showToast(`시작프로그램이 삭제되었습니다.`);
  };

  // 비밀번호 변경 제출 핸들러
  const handleChangePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentPassword.trim() || !newPassword.trim() || !confirmPassword.trim()) {
      showToast("모든 비밀번호 항목을 입력해 주세요.", "error");
      return;
    }

    if (newPassword !== confirmPassword) {
      showToast("새 비밀번호와 비밀번호 확인이 일치하지 않습니다.", "error");
      return;
    }

    if (currentPassword === newPassword) {
      showToast("새 비밀번호는 현재 비밀번호와 달라야 합니다.", "error");
      return;
    }

    startTransition(async () => {
      const res = await changePasswordDirect({
        currentPassword,
        newPassword,
        confirmPassword,
      });

      if (res.success) {
        showToast(res.message);
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        const errorDetail = res.errors && res.errors.length > 0 ? ` (${res.errors.join(", ")})` : "";
        showToast((res.message || "비밀번호 변경에 실패했습니다.") + errorDetail, "error");
      }
    });
  };

  // 메뉴 클릭 처리
  const handleMenuClick = (key: MenuKey) => {
    if (key === "CLOSE_ALL") {
      if (onCloseAllTabs) {
        onCloseAllTabs();
        showToast("모든 작업화면 탭을 닫았습니다.");
        onClose();
      }
      return;
    }

    if (key === "LOGOUT") {
      if (confirm("로그아웃 하시겠습니까?")) {
        onClose();
        if (onLogout) onLogout();
      }
      return;
    }

    if (key === "EXIT") {
      if (confirm("ERP 프로그램을 종료하시겠습니까?")) {
        onClose();
        if (onLogout) onLogout();
      }
      return;
    }

    setActiveMenu(key);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 select-none">
      {/* 윈도우 스타일 모달 팝업 컨테이너 (스크린샷과 동일한 비율 및 라운딩) */}
      <div className="relative w-full max-w-[700px] h-[490px] bg-white rounded-xs shadow-2xl border border-gray-400 flex overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
        {/* ======================================================== */}
        {/* LEFT COLUMN: 딥 퍼플 ERP 메뉴 (폭 180px)                    */}
        {/* ======================================================== */}
        <div className="w-[180px] bg-[#534685] flex flex-col justify-between py-2 shrink-0 border-r border-[#43376e]">
          <div className="flex flex-col">
            {/* 1. 환경설정 */}
            <button
              type="button"
              onClick={() => handleMenuClick("ENV")}
              className={`w-full text-left px-4 py-3 text-[13px] font-medium transition-colors relative flex items-center justify-between cursor-pointer ${
                activeMenu === "ENV"
                  ? "bg-[#453773] text-white font-bold"
                  : "text-purple-100 hover:bg-[#4b3c7d] hover:text-white"
              }`}
            >
              <span>환경설정</span>
              {activeMenu === "ENV" && (
                <div className="w-0 h-0 border-y-[5px] border-y-transparent border-r-[6px] border-r-white absolute right-0 top-1/2 -translate-y-1/2" />
              )}
            </button>

            {/* 2. 비밀번호 관리 */}
            <button
              type="button"
              onClick={() => handleMenuClick("PASSWORD")}
              className={`w-full text-left px-4 py-3 text-[13px] font-medium transition-colors relative flex items-center justify-between cursor-pointer ${
                activeMenu === "PASSWORD"
                  ? "bg-[#453773] text-white font-bold"
                  : "text-purple-100 hover:bg-[#4b3c7d] hover:text-white"
              }`}
            >
              <span>비밀번호 관리</span>
              {activeMenu === "PASSWORD" && (
                <div className="w-0 h-0 border-y-[5px] border-y-transparent border-r-[6px] border-r-white absolute right-0 top-1/2 -translate-y-1/2" />
              )}
            </button>

            {/* 3. 기본정보 */}
            <button
              type="button"
              onClick={() => handleMenuClick("BASIC_INFO")}
              className={`w-full text-left px-4 py-3 text-[13px] font-medium transition-colors relative flex items-center justify-between cursor-pointer ${
                activeMenu === "BASIC_INFO"
                  ? "bg-[#453773] text-white font-bold"
                  : "text-purple-100 hover:bg-[#4b3c7d] hover:text-white"
              }`}
            >
              <span>기본정보</span>
              {activeMenu === "BASIC_INFO" && (
                <div className="w-0 h-0 border-y-[5px] border-y-transparent border-r-[6px] border-r-white absolute right-0 top-1/2 -translate-y-1/2" />
              )}
            </button>

            {/* 4. 버전정보 */}
            <button
              type="button"
              onClick={() => handleMenuClick("VERSION")}
              className={`w-full text-left px-4 py-3 text-[13px] font-medium transition-colors relative flex items-center justify-between cursor-pointer ${
                activeMenu === "VERSION"
                  ? "bg-[#453773] text-white font-bold"
                  : "text-purple-100 hover:bg-[#4b3c7d] hover:text-white"
              }`}
            >
              <span>버전정보</span>
              {activeMenu === "VERSION" && (
                <div className="w-0 h-0 border-y-[5px] border-y-transparent border-r-[6px] border-r-white absolute right-0 top-1/2 -translate-y-1/2" />
              )}
            </button>

            {/* 5. 화면항목셋팅 */}
            <button
              type="button"
              onClick={() => handleMenuClick("UI_SETTING")}
              className={`w-full text-left px-4 py-3 text-[13px] font-medium transition-colors relative flex items-center justify-between cursor-pointer ${
                activeMenu === "UI_SETTING"
                  ? "bg-[#453773] text-white font-bold"
                  : "text-purple-100 hover:bg-[#4b3c7d] hover:text-white"
              }`}
            >
              <span>화면항목셋팅</span>
              {activeMenu === "UI_SETTING" && (
                <div className="w-0 h-0 border-y-[5px] border-y-transparent border-r-[6px] border-r-white absolute right-0 top-1/2 -translate-y-1/2" />
              )}
            </button>

            {/* 구분선 */}
            <div className="my-1 border-t border-[#483a77]" />

            {/* 6. 전체화면닫기 */}
            <button
              type="button"
              onClick={() => handleMenuClick("CLOSE_ALL")}
              className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-purple-100 hover:bg-[#4b3c7d] hover:text-white transition-colors cursor-pointer"
            >
              <span>전체화면닫기</span>
            </button>

            {/* 7. 로그아웃 */}
            <button
              type="button"
              onClick={() => handleMenuClick("LOGOUT")}
              className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-purple-100 hover:bg-[#4b3c7d] hover:text-white transition-colors cursor-pointer"
            >
              <span>로그아웃</span>
            </button>

            {/* 8. ERP프로그램종료 */}
            <button
              type="button"
              onClick={() => handleMenuClick("EXIT")}
              className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-purple-100 hover:bg-[#4b3c7d] hover:text-white transition-colors cursor-pointer"
            >
              <span>ERP프로그램종료</span>
            </button>
          </div>

          <div className="px-4 text-[10px] text-purple-300 font-mono text-center">
            YHParkSoft ERP
          </div>
        </div>

        {/* ======================================================== */}
        {/* RIGHT COLUMN: 상세 설정 및 작업 영역                        */}
        {/* ======================================================== */}
        <div className="flex-1 bg-white flex flex-col justify-between p-6 relative overflow-y-auto">
          
          {/* Top-Right Close Button (X) */}
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1 text-gray-400 hover:text-gray-800 transition-colors cursor-pointer"
            title="닫기"
          >
            <X className="size-6 stroke-[1.8]" />
          </button>

          {/* Toast Notification Alert */}
          {toast && (
            <div className={`absolute top-3 left-6 right-16 p-2 rounded text-xs flex items-center gap-2 border shadow-md animate-in fade-in slide-in-from-top-2 z-20 ${
              toast.type === "success"
                ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                : "bg-rose-50 text-rose-800 border-rose-300"
            }`}>
              {toast.type === "success" ? <Check className="size-4 text-emerald-600 shrink-0" /> : <AlertCircle className="size-4 text-rose-600 shrink-0" />}
              <span className="font-semibold">{toast.message}</span>
            </div>
          )}

          {/* ==================================================================== */}
          {/* 1. 환경설정 탭 (스크린샷 원본과 100% 동일)                              */}
          {/* ==================================================================== */}
          {activeMenu === "ENV" && (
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
                      onChange={(e) => setLanguage(e.target.value)}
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
                      onChange={(e) => handleSkinChange(e.target.value as SkinThemeKey)}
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
                        onChange={(e) => setDefaultModule(e.target.value)}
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
                          onChange={(e) => setStartProgram(e.target.value)}
                          className="w-44 border border-gray-300 rounded px-2 py-1 text-xs text-gray-800 bg-white focus:outline-none focus:border-[#534685]"
                        >
                          {startProgramsList.map((p) => (
                            <option key={p} value={p}>{p}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleAddStartProgram}
                          className="border border-[#999] bg-gradient-to-b from-[#f9f9fa] to-[#e4e4e7] hover:from-[#f0f0f2] hover:to-[#dadadc] text-gray-800 font-bold px-3 py-1 text-xs rounded-xs shadow-xs active:translate-y-px cursor-pointer"
                        >
                          추가
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteStartProgram}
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
                        onChange={(e) => setRecentCount(parseInt(e.target.value, 10) || 50)}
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
                        onClick={handleResetEnv}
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
                  onClick={handleSaveEnvSettings}
                  disabled={isPending}
                  className="bg-[#534685] hover:bg-[#43376e] text-white font-bold px-6 py-1.5 text-xs rounded-xs shadow-sm flex items-center gap-1.5 active:translate-y-px transition-colors cursor-pointer"
                >
                  {isPending && <Loader2 className="size-3.5 animate-spin" />}
                  <span>설정저장</span>
                </button>
                <button
                  type="button"
                  onClick={() => showToast("고급 설정 모드가 활성화되었습니다.")}
                  className="border border-[#999] bg-gradient-to-b from-[#f9f9fa] to-[#e4e4e7] hover:from-[#f0f0f2] hover:to-[#dadadc] text-gray-800 font-bold px-6 py-1.5 text-xs rounded-xs shadow-xs active:translate-y-px cursor-pointer"
                >
                  고급
                </button>
              </div>
            </div>
          )}

          {/* ==================================================================== */}
          {/* 2. 비밀번호 관리 탭 (비밀번호 안전 변경 기능)                             */}
          {/* ==================================================================== */}
          {activeMenu === "PASSWORD" && (
            <form onSubmit={handleChangePasswordSubmit} className="flex flex-col h-full justify-between">
              <div>
                {/* Header */}
                <div className="flex items-start gap-4 mb-6">
                  <div className="p-1 rounded text-purple-700">
                    <Lock className="size-9 stroke-[1.6] text-[#534685]" />
                  </div>
                  <div>
                    <h2 className="text-[21px] font-bold text-[#382f63] tracking-tight">비밀번호 관리</h2>
                    <p className="text-xs text-gray-500 mt-0.5">계정의 비밀번호를 안전하게 변경할 수 있습니다.</p>
                  </div>
                </div>

                {/* Password Form Fields */}
                <div className="space-y-4 text-[13px] text-gray-800 max-w-md mx-auto">
                  {/* 현재 비밀번호 */}
                  <div>
                    <label className="block font-bold text-gray-700 mb-1 text-xs">현재 비밀번호</label>
                    <div className="relative">
                      <input
                        type={showCurrentPw ? "text" : "password"}
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="현재 사용 중인 비밀번호"
                        required
                        className="w-full border border-gray-300 rounded px-3 py-1.5 text-xs text-gray-800 focus:outline-none focus:border-[#534685]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPw(!showCurrentPw)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      >
                        {showCurrentPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* 새 비밀번호 */}
                  <div>
                    <label className="block font-bold text-gray-700 mb-1 text-xs">새 비밀번호</label>
                    <div className="relative">
                      <input
                        type={showNewPw ? "text" : "password"}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="8자리 이상 영문/숫자/특수문자"
                        required
                        className="w-full border border-gray-300 rounded px-3 py-1.5 text-xs text-gray-800 focus:outline-none focus:border-[#534685]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw(!showNewPw)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      >
                        {showNewPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </button>
                    </div>
                    <p className="text-[11px] text-gray-500 mt-1">
                      보안 정책: 8자 이상, 대소문자, 숫자, 특수문자 조합 권장
                    </p>
                  </div>

                  {/* 새 비밀번호 확인 */}
                  <div>
                    <label className="block font-bold text-gray-700 mb-1 text-xs">새 비밀번호 확인</label>
                    <div className="relative">
                      <input
                        type={showConfirmPw ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="새 비밀번호 다시 입력"
                        required
                        className={`w-full border rounded px-3 py-1.5 text-xs text-gray-800 focus:outline-none ${
                          confirmPassword && confirmPassword !== newPassword
                            ? "border-rose-400 focus:border-rose-500"
                            : confirmPassword && confirmPassword === newPassword
                            ? "border-emerald-400 focus:border-emerald-500"
                            : "border-gray-300 focus:border-[#534685]"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPw(!showConfirmPw)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      >
                        {showConfirmPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </button>
                    </div>
                    {confirmPassword && (
                      <p className={`text-[11px] mt-1 font-semibold ${
                        confirmPassword === newPassword ? "text-emerald-600" : "text-rose-600"
                      }`}>
                        {confirmPassword === newPassword ? "✓ 새 비밀번호가 일치합니다." : "✕ 비밀번호가 일치하지 않습니다."}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom Buttons */}
              <div className="flex items-center justify-center gap-2 pt-4 border-t border-gray-100">
                <button
                  type="submit"
                  disabled={isPending}
                  className="bg-[#534685] hover:bg-[#43376e] text-white font-bold px-6 py-1.5 text-xs rounded-xs shadow-sm flex items-center gap-1.5 active:translate-y-px transition-colors cursor-pointer"
                >
                  {isPending && <Loader2 className="size-3.5 animate-spin" />}
                  <span>비밀번호 변경</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPassword("");
                    setNewPassword("");
                    setConfirmPassword("");
                  }}
                  className="border border-[#999] bg-gradient-to-b from-[#f9f9fa] to-[#e4e4e7] hover:from-[#f0f0f2] hover:to-[#dadadc] text-gray-800 font-bold px-6 py-1.5 text-xs rounded-xs shadow-xs active:translate-y-px cursor-pointer"
                >
                  취소
                </button>
              </div>
            </form>
          )}

          {/* ==================================================================== */}
          {/* 3. 기본정보 탭                                                       */}
          {/* ==================================================================== */}
          {activeMenu === "BASIC_INFO" && (
            <div className="flex flex-col h-full justify-between">
              <div>
                <div className="flex items-start gap-4 mb-6">
                  <Info className="size-9 stroke-[1.6] text-[#534685]" />
                  <div>
                    <h2 className="text-[21px] font-bold text-[#382f63] tracking-tight">기본정보</h2>
                    <p className="text-xs text-gray-500 mt-0.5">현재 접속한 사용자 계정 및 시스템 정보입니다.</p>
                  </div>
                </div>

                <div className="bg-gray-50 border border-gray-200 rounded p-4 space-y-3 text-xs">
                  <div className="flex justify-between py-1 border-b border-gray-200">
                    <span className="font-bold text-gray-600">사용자명</span>
                    <span className="font-semibold text-gray-900">{userName}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-gray-200">
                    <span className="font-bold text-gray-600">이메일</span>
                    <span className="font-mono text-gray-900">{user?.email || "redpyh2@gmail.com"}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-gray-200">
                    <span className="font-bold text-gray-600">계정 권한</span>
                    <span className="inline-flex px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-bold text-[11px]">
                      {user?.role || "USER"}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-gray-200">
                    <span className="font-bold text-gray-600">데이터베이스 인스턴스</span>
                    <span className="font-mono text-gray-800">{databaseName || (database === "db2" ? "보조 DB" : "기본 DB")}</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="font-bold text-gray-600">소속 법인 / 사이트</span>
                    <span className="font-semibold text-gray-900">Duksan Corporation</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-center pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="bg-[#534685] hover:bg-[#43376e] text-white font-bold px-6 py-1.5 text-xs rounded-xs shadow-sm cursor-pointer"
                >
                  확인
                </button>
              </div>
            </div>
          )}

          {/* ==================================================================== */}
          {/* 4. 버전정보 탭                                                       */}
          {/* ==================================================================== */}
          {activeMenu === "VERSION" && (
            <div className="flex flex-col h-full justify-between">
              <div>
                <div className="flex items-start gap-4 mb-6">
                  <Sliders className="size-9 stroke-[1.6] text-[#534685]" />
                  <div>
                    <h2 className="text-[21px] font-bold text-[#382f63] tracking-tight">버전정보</h2>
                    <p className="text-xs text-gray-500 mt-0.5">ERP 클라이언트 및 플랫폼 시스템 빌드 정보입니다.</p>
                  </div>
                </div>

                <div className="space-y-3 text-xs text-gray-700 bg-gray-50 p-4 rounded border border-gray-200">
                  <div className="flex justify-between py-1 border-b border-gray-200">
                    <span className="font-bold text-gray-600">소프트웨어 명</span>
                    <span className="font-bold text-[#534685]">YHParkSoft ERP Enterprise Platform</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-gray-200">
                    <span className="font-bold text-gray-600">버전 (Version)</span>
                    <span className="font-mono font-bold text-gray-900">v2.4.0 (Build 20261005-SP1)</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-gray-200">
                    <span className="font-bold text-gray-600">라이선스 만료일</span>
                    <span className="font-mono text-gray-800">2029-12-31 (Enterprise Unlimited)</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="font-bold text-gray-600">엔진 프레임워크</span>
                    <span className="font-mono text-gray-800">Next.js 15 App Router & Prisma ORM</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-center pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="bg-[#534685] hover:bg-[#43376e] text-white font-bold px-6 py-1.5 text-xs rounded-xs shadow-sm cursor-pointer"
                >
                  확인
                </button>
              </div>
            </div>
          )}

          {/* ==================================================================== */}
          {/* 5. 화면항목셋팅 탭                                                   */}
          {/* ==================================================================== */}
          {/* ==================================================================== */}
          {/* 5. 화면항목셋팅 탭 (스크린샷 기능 100% 구현)                            */}
          {/* ==================================================================== */}
          {activeMenu === "UI_SETTING" && (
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
                    <p className="text-[12px] text-gray-500 mt-0.5">화면의 항목 색상과 글씨체를 변경 할 수 있습니다.</p>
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
                          onChange={(e) => setUiSettings(prev => ({ ...prev, labelColorDefault: e.target.value }))}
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
                          onChange={(e) => setUiSettings(prev => ({ ...prev, labelColorRequired: e.target.value }))}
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
                              onChange={(e) => setUiSettings(prev => ({ ...prev, fieldBgDefault: e.target.value }))}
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
                              onChange={(e) => setUiSettings(prev => ({ ...prev, fieldTextDefault: e.target.value }))}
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
                              onChange={(e) => setUiSettings(prev => ({ ...prev, fieldBgCodeHelp: e.target.value }))}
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
                              onChange={(e) => setUiSettings(prev => ({ ...prev, fieldTextCodeHelp: e.target.value }))}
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
                              onChange={(e) => setUiSettings(prev => ({ ...prev, fieldBgReadOnly: e.target.value }))}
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
                              onChange={(e) => setUiSettings(prev => ({ ...prev, fieldTextReadOnly: e.target.value }))}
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
                    <div className="flex-1 flex items-center gap-6">
                      <div className="relative">
                        <select 
                          value={uiSettings.fontFamily}
                          onChange={(e) => setUiSettings(prev => ({ ...prev, fontFamily: e.target.value }))}
                          className="w-[160px] h-[30px] border border-[#9ca3af] rounded-[3px] px-2.5 text-xs bg-white text-gray-800 focus:outline-none focus:border-[#534685] appearance-none pr-7 shadow-2xs font-medium cursor-pointer"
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

                      {/* 글씨체 미리보기 */}
                      <span 
                        style={{ fontFamily: uiSettings.fontFamily }} 
                        className="text-[13px] text-gray-800 font-medium select-none"
                      >
                        글씨체 미리보기
                      </span>
                    </div>
                  </div>

                  {/* 4. 초기화 */}
                  <div className="flex items-center gap-3">
                    <span className="w-[75px] shrink-0 font-bold text-[13px] text-gray-900 text-left">
                      초기화
                    </span>
                    <div className="flex-1">
                      <button
                        type="button"
                        onClick={handleResetUiSettings}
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
                  onClick={handleSaveUiSettings}
                  className="bg-gradient-to-b from-[#6b589e] to-[#4e3f7a] hover:from-[#7864ab] hover:to-[#574787] text-white font-bold px-12 py-2 text-xs rounded-[4px] shadow-[0_2px_4px_rgba(0,0,0,0.3)] border border-[#3e3263] cursor-pointer active:translate-y-[1px] transition-all"
                >
                  셋팅정보저장
                </button>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
