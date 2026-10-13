import type { Metadata } from "next";
import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { getDatabaseDisplayName } from "@/lib/db-config";
import { GlobalConfirmDialog } from "@/components/ui/confirm-modal";
import "./globals.css";

export const metadata: Metadata = {
  title: "DuksanBI Admin",
  description: "Modern admin environment starter for DuksanBI.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentUser();
  let dbUrl = process.env.DATABASE_URL || "";
  
  if (user?.database === "db2") {
    dbUrl = process.env.DATABASE_URL_2 || dbUrl;
  } else if (user?.database === "erpdb") {
    dbUrl = process.env.ERP_DATABASE_URL || dbUrl;
  }

  const dbDisplayName = user ? (user.databaseName || getDatabaseDisplayName(user.database)) : "";

  let dbInfo = "Unknown DB";
  try {
    const parsed = new URL(dbUrl);
    dbInfo = `${parsed.hostname}:${parsed.port}${parsed.pathname}`;
  } catch {}

  const headersList = await headers();
  const host = headersList.get("host") || "Unknown Host";

  return (
    <html lang="ko">
      <body className="flex flex-col min-h-screen pb-6">
        <div className="flex-1 bg-slate-950">
          {children}
        </div>
        <GlobalConfirmDialog />
        <div className="fixed bottom-0 left-0 w-full bg-gray-900 text-gray-400 text-[10px] px-3 py-1 flex justify-between z-50 opacity-90 border-t border-gray-800 pointer-events-none">
          <span>WEB: {host}</span>
          <span>DB: {dbDisplayName ? `[${dbDisplayName}] ` : ""}{dbInfo}</span>
        </div>
      </body>
    </html>
  );
}
