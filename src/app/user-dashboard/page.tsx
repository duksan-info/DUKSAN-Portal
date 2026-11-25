import { requirePageMenuPermission } from "@/lib/rbac-server";
import { DefaultDashboard } from "./_components/default-dashboard";
import { ComingSoon } from "./_components/coming-soon";
import { SalesDashboard } from "./_components/sales-dashboard";
import { PerformanceDashboard } from "./_components/performance-dashboard";

type Props = {
  searchParams?: Promise<{
    menu?: string;
  }>;
};

export default async function UserDashboardPage({ searchParams }: Props) {
  const params = await searchParams;
  const activeMenu = params?.menu?.trim();

  if (!activeMenu || activeMenu === "HOME") {
    return <DefaultDashboard />;
  }

  await requirePageMenuPermission(activeMenu);

  if (activeMenu === "PERFORMANCE") {
    return <PerformanceDashboard />;
  }

  if (activeMenu === "SUB_SALES") {
    return <SalesDashboard />;
  }

  return <ComingSoon menuCode={activeMenu} />;
}
