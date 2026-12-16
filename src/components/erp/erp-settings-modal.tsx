"use client";

import { useState, useEffect, useTransition } from "react";
import { X, Check, AlertCircle } from "lucide-react";
import {
  savePersonalThemeConfig,
  getPersonalUiItemSettings,
  savePersonalUiItemSettings,
} from "@/app/actions/theme";
import {
  SkinThemeKey,
  SKIN_THEMES,
  applyThemeToDocument,
  UiItemSettings,
  DEFAULT_UI_ITEM_SETTINGS,
  loadLocalUiItemSettings,
  normalizeUiItemSettings,
  applyUiItemSettingsToDocument,
} from "./settings/types";
import { EnvTab } from "./settings/tabs/env-tab";
import { PasswordTab } from "./settings/tabs/password-tab";
import { BasicInfoTab, VersionInfoTab } from "./settings/tabs/info-tab";
import { UiSettingTab } from "./settings/tabs/ui-setting-tab";
import { showConfirm } from "@/components/ui/confirm-modal";
import { resetGlobalSheetFilters } from "@/components/ui/sheet-layout";

// Re-export all types and utilities for 100% backward compatibility
export * from "./settings/types";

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

export type MenuKey =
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
  ],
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

  // 2. 화면항목셋팅 Form State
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

      const localUi = loadLocalUiItemSettings(user?.id);
      setUiSettings(localUi);
      applyUiItemSettingsToDocument(localUi, { userId: user?.id });

      getPersonalUiItemSettings()
        .then((remote) => {
          if (remote) {
            const normalized = normalizeUiItemSettings(remote as Partial<UiItemSettings>);
            setUiSettings(normalized);
            applyUiItemSettingsToDocument(normalized, { userId: user?.id });
          }
        })
        .catch(() => {});
    }
  }, [user?.id]);

  if (!isOpen) return null;

  const handleModalClose = () => {
    const saved = loadLocalUiItemSettings(user?.id);
    setUiSettings(saved);
    applyUiItemSettingsToDocument(saved, { userId: user?.id, persistLocal: false });
    onClose();
  };

  // 화면항목셋팅 실시간 미리보기 핸들러
  const handleLivePreviewUiSettings = (next: UiItemSettings) => {
    applyUiItemSettingsToDocument(next, { userId: user?.id, persistLocal: false });
  };

  // 화면항목셋팅 초기화 핸들러
  const handleResetUiSettings = async () => {
    const ok = await showConfirm({
      title: "화면 항목 설정 초기화",
      message: "화면 항목 설정 및 글자 크기를 기본값(115%)으로 초기화하시겠습니까?",
      confirmText: "초기화",
      variant: "danger",
    });
    if (ok) {
      setUiSettings(DEFAULT_UI_ITEM_SETTINGS);
      applyUiItemSettingsToDocument(DEFAULT_UI_ITEM_SETTINGS, { userId: user?.id });
      resetGlobalSheetFilters();
      startTransition(async () => {
        await savePersonalUiItemSettings(
          DEFAULT_UI_ITEM_SETTINGS as unknown as Record<string, unknown>
        );
      });
      showToast("화면 항목 설정이 기본값으로 초기화되었습니다.");
    }
  };

  // 화면항목셋팅 저장 핸들러 (로컬 + 개인별 DB 저장)
  const handleSaveUiSettings = () => {
    applyUiItemSettingsToDocument(uiSettings, { userId: user?.id });
    startTransition(async () => {
      await savePersonalUiItemSettings(
        uiSettings as unknown as Record<string, unknown>
      );
      showToast("개인별 화면 항목 및 글자 크기 설정이 저장되었습니다.");
    });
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
  const handleResetEnv = async () => {
    const ok = await showConfirm({
      title: "사용자 환경설정 초기화",
      message: "사용자 환경설정을 초기값으로 복원하시겠습니까?",
      confirmText: "초기화",
      variant: "danger",
    });
    if (ok) {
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
    const nextProgram = availablePrograms.find((p) => !startProgramsList.includes(p.name))?.name;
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
    const filtered = startProgramsList.filter((p) => p !== startProgram);
    setStartProgramsList(filtered);
    setStartProgram(filtered[0] || "공지사항_duksan");
    showToast(`시작프로그램이 삭제되었습니다.`);
  };

  // 좌측 메뉴 클릭 핸들러
  const handleMenuClick = async (key: MenuKey) => {
    if (key === "CLOSE_ALL") {
      if (onCloseAllTabs) {
        onCloseAllTabs();
        showToast("모든 작업화면 탭을 닫았습니다.");
        onClose();
      }
      return;
    }

    if (key === "LOGOUT") {
      const ok = await showConfirm({
        title: "로그아웃",
        message: "로그아웃 하시겠습니까?",
        confirmText: "로그아웃",
        variant: "warning",
      });
      if (ok) {
        onClose();
        if (onLogout) onLogout();
      }
      return;
    }

    if (key === "EXIT") {
      const ok = await showConfirm({
        title: "ERP 프로그램 종료",
        message: "ERP 프로그램을 종료하시겠습니까?",
        confirmText: "종료",
        variant: "warning",
      });
      if (ok) {
        onClose();
        if (onLogout) onLogout();
      }
      return;
    }

    setActiveMenu(key);
  };

  return (
    <div
      data-erp-settings-shell="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-2 md:p-4 select-none"
    >
      {/* 윈도우 스타일 모달 팝업 컨테이너 (모바일에서는 상하 스택, 데스크톱에서는 좌우 분할) */}
      <div className="relative w-full max-w-[730px] md:min-h-[530px] max-h-[92dvh] bg-white rounded-lg md:rounded-xs shadow-2xl border border-gray-400 flex flex-col md:flex-row overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* ======================================================== */}
        {/* LEFT COLUMN (데스크톱 180px / 모바일 상단 가로 탭 바)        */}
        {/* ======================================================== */}
        <div className="w-full md:w-[180px] bg-[#534685] flex md:flex-col justify-between py-1.5 md:py-2 pr-10 md:pr-0 shrink-0 border-b md:border-b-0 md:border-r border-[#43376e]">
          <div className="flex flex-row md:flex-col overflow-x-auto no-scrollbar w-full">
            {/* 1. 환경설정 */}
            <button
              type="button"
              onClick={() => handleMenuClick("ENV")}
              className={`shrink-0 md:w-full text-left px-3 md:px-4 py-2 md:py-3 text-xs md:text-[13px] font-medium transition-colors relative flex items-center justify-between cursor-pointer whitespace-nowrap ${
                activeMenu === "ENV"
                  ? "bg-[#453773] text-white font-bold"
                  : "text-purple-100 hover:bg-[#4b3c7d] hover:text-white"
              }`}
            >
              <span>환경설정</span>
              {activeMenu === "ENV" && (
                <div className="hidden md:block w-0 h-0 border-y-[5px] border-y-transparent border-r-[6px] border-r-white absolute right-0 top-1/2 -translate-y-1/2" />
              )}
            </button>

            {/* 2. 비밀번호 관리 */}
            <button
              type="button"
              onClick={() => handleMenuClick("PASSWORD")}
              className={`shrink-0 md:w-full text-left px-3 md:px-4 py-2 md:py-3 text-xs md:text-[13px] font-medium transition-colors relative flex items-center justify-between cursor-pointer whitespace-nowrap ${
                activeMenu === "PASSWORD"
                  ? "bg-[#453773] text-white font-bold"
                  : "text-purple-100 hover:bg-[#4b3c7d] hover:text-white"
              }`}
            >
              <span>비밀번호 관리</span>
              {activeMenu === "PASSWORD" && (
                <div className="hidden md:block w-0 h-0 border-y-[5px] border-y-transparent border-r-[6px] border-r-white absolute right-0 top-1/2 -translate-y-1/2" />
              )}
            </button>

            {/* 3. 기본정보 */}
            <button
              type="button"
              onClick={() => handleMenuClick("BASIC_INFO")}
              className={`shrink-0 md:w-full text-left px-3 md:px-4 py-2 md:py-3 text-xs md:text-[13px] font-medium transition-colors relative flex items-center justify-between cursor-pointer whitespace-nowrap ${
                activeMenu === "BASIC_INFO"
                  ? "bg-[#453773] text-white font-bold"
                  : "text-purple-100 hover:bg-[#4b3c7d] hover:text-white"
              }`}
            >
              <span>기본정보</span>
              {activeMenu === "BASIC_INFO" && (
                <div className="hidden md:block w-0 h-0 border-y-[5px] border-y-transparent border-r-[6px] border-r-white absolute right-0 top-1/2 -translate-y-1/2" />
              )}
            </button>

            {/* 4. 버전정보 */}
            <button
              type="button"
              onClick={() => handleMenuClick("VERSION")}
              className={`shrink-0 md:w-full text-left px-3 md:px-4 py-2 md:py-3 text-xs md:text-[13px] font-medium transition-colors relative flex items-center justify-between cursor-pointer whitespace-nowrap ${
                activeMenu === "VERSION"
                  ? "bg-[#453773] text-white font-bold"
                  : "text-purple-100 hover:bg-[#4b3c7d] hover:text-white"
              }`}
            >
              <span>버전정보</span>
              {activeMenu === "VERSION" && (
                <div className="hidden md:block w-0 h-0 border-y-[5px] border-y-transparent border-r-[6px] border-r-white absolute right-0 top-1/2 -translate-y-1/2" />
              )}
            </button>

            {/* 5. 화면항목셋팅 */}
            <button
              type="button"
              onClick={() => handleMenuClick("UI_SETTING")}
              className={`shrink-0 md:w-full text-left px-3 md:px-4 py-2 md:py-3 text-xs md:text-[13px] font-medium transition-colors relative flex items-center justify-between cursor-pointer whitespace-nowrap ${
                activeMenu === "UI_SETTING"
                  ? "bg-[#453773] text-white font-bold"
                  : "text-purple-100 hover:bg-[#4b3c7d] hover:text-white"
              }`}
            >
              <span>화면항목셋팅</span>
              {activeMenu === "UI_SETTING" && (
                <div className="hidden md:block w-0 h-0 border-y-[5px] border-y-transparent border-r-[6px] border-r-white absolute right-0 top-1/2 -translate-y-1/2" />
              )}
            </button>

            {/* 구분선 */}
            <div className="hidden md:block my-1 border-t border-[#483a77]" />

            {/* 6. 전체화면닫기 */}
            <button
              type="button"
              onClick={() => handleMenuClick("CLOSE_ALL")}
              className="hidden md:block w-full text-left px-4 py-2.5 text-[13px] font-medium text-purple-100 hover:bg-[#4b3c7d] hover:text-white transition-colors cursor-pointer"
            >
              <span>전체화면닫기</span>
            </button>

            {/* 7. 로그아웃 */}
            <button
              type="button"
              onClick={() => handleMenuClick("LOGOUT")}
              className="shrink-0 md:w-full text-left px-3 md:px-4 py-2 md:py-2.5 text-xs md:text-[13px] font-medium text-purple-100 hover:bg-[#4b3c7d] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>로그아웃</span>
            </button>

            {/* 8. ERP프로그램종료 */}
            <button
              type="button"
              onClick={() => handleMenuClick("EXIT")}
              className="hidden md:block w-full text-left px-4 py-2.5 text-[13px] font-medium text-purple-100 hover:bg-[#4b3c7d] hover:text-white transition-colors cursor-pointer"
            >
              <span>ERP프로그램종료</span>
            </button>
          </div>

          <div className="hidden md:block px-4 text-[10px] text-purple-300 font-mono text-center">
            DUKSAN Portal
          </div>
        </div>

        {/* ======================================================== */}
        {/* RIGHT COLUMN: 상세 설정 및 작업 영역                        */}
        {/* ======================================================== */}
        <div className="flex-1 bg-white flex flex-col justify-between p-4 md:p-6 relative overflow-y-auto">
          {/* Top-Right Close Button (X) */}
          <button
            onClick={handleModalClose}
            className="fixed md:absolute top-3.5 right-3.5 md:top-4 md:right-4 p-1 text-white md:text-gray-400 hover:text-gray-800 transition-colors cursor-pointer z-30"
            title="닫기"
          >
            <X className="size-5 md:size-6 stroke-[2]" />
          </button>

          {/* Toast Notification Alert */}
          {toast && (
            <div
              className={`absolute top-3 left-6 right-16 p-2 rounded text-xs flex items-center gap-2 border shadow-md animate-in fade-in slide-in-from-top-2 z-20 ${
                toast.type === "success"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                  : "bg-rose-50 text-rose-800 border-rose-300"
              }`}
            >
              {toast.type === "success" ? (
                <Check className="size-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="size-4 text-rose-600 shrink-0" />
              )}
              <span className="font-semibold">{toast.message}</span>
            </div>
          )}

          {/* 1. 환경설정 탭 */}
          {activeMenu === "ENV" && (
            <EnvTab
              language={language}
              onLanguageChange={setLanguage}
              selectedSkin={selectedSkin}
              onSkinChange={handleSkinChange}
              defaultModule={defaultModule}
              onDefaultModuleChange={setDefaultModule}
              startProgram={startProgram}
              onStartProgramChange={setStartProgram}
              startProgramsList={startProgramsList}
              onAddStartProgram={handleAddStartProgram}
              onDeleteStartProgram={handleDeleteStartProgram}
              recentCount={recentCount}
              onRecentCountChange={setRecentCount}
              onResetEnv={handleResetEnv}
              onSaveEnvSettings={handleSaveEnvSettings}
              isPending={isPending}
              onShowToast={showToast}
            />
          )}

          {/* 2. 비밀번호 관리 탭 */}
          {activeMenu === "PASSWORD" && (
            <PasswordTab
              onSuccess={(msg) => showToast(msg, "success")}
              onError={(msg) => showToast(msg, "error")}
            />
          )}

          {/* 3. 기본정보 탭 */}
          {activeMenu === "BASIC_INFO" && (
            <BasicInfoTab
              user={user}
              userName={userName}
              database={database}
              databaseName={databaseName}
              onClose={onClose}
            />
          )}

          {/* 4. 버전정보 탭 */}
          {activeMenu === "VERSION" && <VersionInfoTab onClose={onClose} />}

          {/* 5. 화면항목셋팅 탭 */}
          {activeMenu === "UI_SETTING" && (
            <UiSettingTab
              uiSettings={uiSettings}
              onUiSettingsChange={setUiSettings}
              onLivePreview={handleLivePreviewUiSettings}
              onReset={handleResetUiSettings}
              onSave={handleSaveUiSettings}
            />
          )}
        </div>
      </div>
    </div>
  );
}
