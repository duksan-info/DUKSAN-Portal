import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { signOutUser } from "@/app/actions/user-auth";
import { getAccessibleMenus, getAccessibleMenuTree } from "@/app/actions/user-menus";
import { checkUserCanAccessAi } from "@/app/actions/global-access";
import { isDevelopmentDatabase } from "@/lib/db-config";
import { ErpWorkspace } from "@/components/erp/erp-workspace";
import { AdaptiveViewportProvider } from "@/components/erp/adaptive";

export const metadata: Metadata = {
  title: "DUKSAN Portal-사용자 포털",
};

export default async function UserDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser("USER");

  if (!user || user.role !== "USER") {
    redirect("/user-login");
  }

  const headersList = await headers();
  const ua = headersList.get("user-agent") || "";
  const initialIsMobile =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);

  const [menus, menuTree, canAccessAi] = await Promise.all([
    getAccessibleMenus(),
    getAccessibleMenuTree(),
    checkUserCanAccessAi(user),
  ]);

  return (
    <AdaptiveViewportProvider initialIsMobile={initialIsMobile}>
      <ErpWorkspace
        user={user}
        userName={user.name}
        database={user.database}
        databaseName={user.databaseName}
        isDevDb={isDevelopmentDatabase(user.database)}
        menus={menus}
        menuTree={menuTree}
        canAccessAi={canAccessAi}
        initialIsMobile={initialIsMobile}
        onLogout={signOutUser}
      >
        {children}
      </ErpWorkspace>
    </AdaptiveViewportProvider>
  );
}
