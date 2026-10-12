import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { signOutUser } from "@/app/actions/user-auth";
import { getAccessibleMenus } from "@/app/actions/user-menus";
import { ErpWorkspace } from "@/components/erp/erp-workspace";

export const metadata: Metadata = {
  title: "프로그램명 수정(사이트)-법인별 | YHParkSoft ERP",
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

  const menus = await getAccessibleMenus();

  return (
    <ErpWorkspace
      user={user}
      userName={user.name}
      database={user.database}
      databaseName={user.databaseName}
      menus={menus}
      onLogout={signOutUser}
    >
      {children}
    </ErpWorkspace>
  );
}
