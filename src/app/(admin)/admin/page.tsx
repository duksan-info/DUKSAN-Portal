import { Activity, CreditCard, PackageCheck, Users } from "lucide-react";
import { MetricCard } from "@/components/metric-card";
import {
  getDashboardMetrics,
  getRecentActivity,
  getRevenueRows,
} from "@/lib/admin-data";

export default async function AdminDashboardPage() {
  const [metrics, revenue, activity] = await Promise.all([
    getDashboardMetrics(),
    getRevenueRows(),
    getRecentActivity(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold text-[var(--brand)]">Overview</p>
        <h1 className="mt-1 text-3xl font-bold">운영 대시보드</h1>
      </div>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard title="활성 사용자" value={metrics.activeUsers} change="+12.8%" icon={Users} tone="brand" />
        <MetricCard title="이번 달 매출" value={metrics.monthlyRevenue} change="+8.4%" icon={CreditCard} tone="blue" />
        <MetricCard title="처리된 주문" value={metrics.completedOrders} change="+18" icon={PackageCheck} tone="amber" />
        <MetricCard title="운영 알림" value={metrics.openAlerts} change="-3" icon={Activity} tone="accent" />
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)]">
          <div className="border-b border-[var(--line)] p-5">
            <h2 className="text-lg font-bold">채널별 매출</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-left text-sm">
              <thead className="bg-[var(--surface-soft)] text-[var(--muted)]">
                <tr>
                  <th className="px-5 py-3 font-semibold">채널</th>
                  <th className="px-5 py-3 font-semibold">주문</th>
                  <th className="px-5 py-3 font-semibold">전환율</th>
                  <th className="px-5 py-3 font-semibold">매출</th>
                  <th className="px-5 py-3 font-semibold">상태</th>
                </tr>
              </thead>
              <tbody>
                {revenue.map((row) => (
                  <tr key={row.channel} className="border-t border-[var(--line)]">
                    <td className="px-5 py-4 font-semibold">{row.channel}</td>
                    <td className="px-5 py-4">{row.orders}</td>
                    <td className="px-5 py-4">{row.conversion}</td>
                    <td className="px-5 py-4 font-semibold">{row.revenue}</td>
                    <td className="px-5 py-4">
                      <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)]">
          <div className="border-b border-[var(--line)] p-5">
            <h2 className="text-lg font-bold">최근 활동</h2>
          </div>
          <div className="divide-y divide-[var(--line)]">
            {activity.map((item) => (
              <div key={item.id} className="p-5">
                <p className="text-sm font-bold">{item.title}</p>
                <p className="mt-1 text-sm leading-6 text-[var(--muted)]">{item.description}</p>
                <p className="mt-3 text-xs font-semibold text-[var(--brand)]">{item.time}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
