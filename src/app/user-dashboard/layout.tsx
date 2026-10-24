import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { signOutUser } from "@/app/actions/user-auth";
import { getAccessibleMenus, getAccessibleMenuTree } from "@/app/actions/user-menus";
import { isDevelopmentDatabase } from "@/lib/db-config";
import { ErpWorkspace } from "@/components/erp/erp-workspace";

export const metadata: Metadata = {
  title: "프로그램명 수정(사이트)-법인별 | DuksanBI",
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

  const [menus, menuTree] = await Promise.all([
    getAccessibleMenus(),
    getAccessibleMenuTree(),
  ]);

  return (
    <ErpWorkspace
      user={user}
      userName={user.name}
      database={user.database}
      databaseName={user.databaseName}
      isDevDb={isDevelopmentDatabase(user.database)}
      menus={menus}
      menuTree={menuTree}
      onLogout={signOutUser}
    >
      {children}
    </ErpWorkspace>
  );
}
