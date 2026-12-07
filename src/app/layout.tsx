import type { Metadata } from "next";
import { headers } from "next/headers";
import { getCurrentUser, getRequestPort } from "@/lib/auth";
import { isDevelopmentDatabase } from "@/lib/db-config";
import { GlobalConfirmDialog } from "@/components/ui/confirm-modal";
import { GlobalTableSheetEnhancer } from "@/components/ui/sheet-layout";
import "./globals.css";

export const metadata: Metadata = {
  title: "DUKSAN Portal",
  description: "덕산약품 BI 시스템",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [user, port] = await Promise.all([
    getCurrentUser(),
    getRequestPort(),
  ]);

  const activeDbKey = user?.database || "default";
  const isDevDb = isDevelopmentDatabase(activeDbKey);
  const userName = user ? (user.name || user.userId || "사용자") : null;

  // 개발 DB 접속 시에는 WEB 접속 정보를 표시하고, 운영 DB 사용자 화면에서는 숨김 (관리자 화면은 항상 표시)
  const isUserScreen = user?.role === "USER" || port === 3000 || port === 3002;
  const showWebInfo = isDevDb || !isUserScreen;

  const headersList = await headers();
  const host = headersList.get("host") || "Unknown Host";

  return (
    <html lang="ko" className="h-full overflow-hidden">
      <body className="flex flex-col h-dvh w-full max-w-full overflow-hidden">
        <div className="flex-1 min-h-0 min-w-0 w-full overflow-y-auto overflow-x-hidden bg-slate-950">
          {children}
        </div>
        <GlobalConfirmDialog />
        <GlobalTableSheetEnhancer />
        {/* 하단 상태바: 개발 DB인 경우 빨간색 바 적용, DB 접속정보 숨김 및 로그인 사용자명 표기 */}
        <div 
          className={`shrink-0 h-6 w-full text-[10px] px-3 flex justify-between items-center z-50 transition-colors select-none ${
            isDevDb
              ? "bg-red-600 text-white font-semibold border-t border-red-500 shadow-[0_-2px_12px_rgba(220,38,38,0.4)]"
              : "bg-gray-900 text-gray-400 border-t border-gray-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {isDevDb && (
              <span className="bg-white text-red-700 text-[9px] font-black px-1.5 py-0.5 rounded tracking-wider shadow-xs uppercase">
                개발 DB
              </span>
            )}
            {showWebInfo && <span>WEB: {host}</span>}
          </div>

          <div className="flex items-center gap-2">
            {userName && (
              <div className="flex items-center gap-1.5">
                <span 
                  className={`inline-flex items-center justify-center size-3.5 rounded-full text-[9px] font-bold ${
                    isDevDb 
                      ? "bg-red-800 text-white" 
                      : "bg-gray-800 text-gray-300 border border-gray-700"
                  }`}
                >
                  {userName.slice(0, 1)}
                </span>
                <span className={isDevDb ? "text-white font-medium" : "text-gray-300"}>
                  {userName}
                </span>
              </div>
            )}
          </div>
        </div>
      </body>
    </html>
  );
}
