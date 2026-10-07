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
  const activeMenu = params?.menu;

  if (!activeMenu) {
    return <DefaultDashboard />;
  }

  if (activeMenu === "TOP_PERFORMANCE") {
    return <PerformanceDashboard />;
  }

  if (activeMenu === "SUB_SALES") {
    return <SalesDashboard />;
  }

  return <ComingSoon menuCode={activeMenu} />;
}
