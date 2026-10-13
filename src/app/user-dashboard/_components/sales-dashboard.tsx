"use client";

import { useState } from "react";
import { 
  BarChart, Bar, LineChart, Line, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer 
} from "recharts";
import { ArrowUpRight, DollarSign, Calendar, TrendingUp } from "lucide-react";

// Mock Data
const monthlyData = [
  { month: "1월", 웹스토어: 4000, 파트너API: 2400, B2B: 2400 },
  { month: "2월", 웹스토어: 3000, 파트너API: 1398, B2B: 2210 },
  { month: "3월", 웹스토어: 2000, 파트너API: 9800, B2B: 2290 },
  { month: "4월", 웹스토어: 2780, 파트너API: 3908, B2B: 2000 },
  { month: "5월", 웹스토어: 1890, 파트너API: 4800, B2B: 2181 },
  { month: "6월", 웹스토어: 2390, 파트너API: 3800, B2B: 2500 },
  { month: "7월", 웹스토어: 3490, 파트너API: 4300, B2B: 2100 },
];

const totalSalesData = [
  { name: "2023 1Q", sales: 4000 },
  { name: "2023 2Q", sales: 3000 },
  { name: "2023 3Q", sales: 2000 },
  { name: "2023 4Q", sales: 2780 },
  { name: "2024 1Q", sales: 1890 },
  { name: "2024 2Q", sales: 2390 },
  { name: "2024 3Q", sales: 3490 },
];

export function SalesDashboard() {
  const [timeRange, setTimeRange] = useState("올해");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)]">매출액 분석</h1>
          <p className="text-[var(--muted)]">다양한 채널 및 기간별 매출 현황을 분석합니다.</p>
        </div>
        <select 
          className="bg-[var(--surface)] border border-[var(--line)] text-[var(--foreground)] rounded-lg px-4 py-2 outline-none focus:border-[var(--brand)] transition-colors shadow-sm"
          value={timeRange}
          onChange={(e) => setTimeRange(e.target.value)}
        >
          <option value="이번달">이번 달</option>
          <option value="지난달">지난 달</option>
          <option value="올해">올해</option>
          <option value="작년">작년</option>
        </select>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-[var(--surface)] border border-[var(--line)] p-6 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[var(--muted)]">총 매출액</h3>
            <div className="size-10 bg-[var(--brand)]/10 rounded-full flex items-center justify-center">
              <DollarSign className="size-5 text-[var(--brand)]" />
            </div>
          </div>
          <p className="text-3xl font-black text-[var(--foreground)] mb-1">₩ 84,200,000</p>
          <div className="flex items-center gap-1 text-teal-500 text-sm font-medium">
            <ArrowUpRight className="size-4" />
            <span>+12.5% 전년 대비</span>
          </div>
        </div>
        <div className="bg-[var(--surface)] border border-[var(--line)] p-6 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[var(--muted)]">목표 달성률</h3>
            <div className="size-10 bg-[var(--brand)]/10 rounded-full flex items-center justify-center">
              <TrendingUp className="size-5 text-[var(--brand)]" />
            </div>
          </div>
          <p className="text-3xl font-black text-[var(--foreground)] mb-1">92.4%</p>
          <div className="flex items-center gap-1 text-teal-500 text-sm font-medium">
            <ArrowUpRight className="size-4" />
            <span>+3.2% 지난달 대비</span>
          </div>
        </div>
        <div className="bg-[var(--surface)] border border-[var(--line)] p-6 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[var(--muted)]">월 평균 매출액</h3>
            <div className="size-10 bg-[var(--brand)]/10 rounded-full flex items-center justify-center">
              <Calendar className="size-5 text-[var(--brand)]" />
            </div>
          </div>
          <p className="text-3xl font-black text-[var(--foreground)] mb-1">₩ 12,028,571</p>
          <div className="flex items-center gap-1 text-rose-500 text-sm font-medium">
            <ArrowUpRight className="size-4 rotate-90" />
            <span>-1.5% 지난달 대비</span>
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 채널별 매출 (Bar) */}
        <div className="bg-[var(--surface)] border border-[var(--line)] p-6 rounded-2xl shadow-sm flex flex-col">
          <h3 className="text-lg font-bold text-[var(--foreground)] mb-6">채널별 월 매출 추이</h3>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={monthlyData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                <XAxis dataKey="month" stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `${value/1000}k`} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', borderRadius: '8px' }}
                  itemStyle={{ color: 'var(--foreground)' }}
                />
                <Legend wrapperStyle={{ paddingTop: '20px' }} />
                <Bar dataKey="웹스토어" stackId="a" fill="var(--brand)" radius={[0, 0, 4, 4]} />
                <Bar dataKey="파트너API" stackId="a" fill="#0284c7" />
                <Bar dataKey="B2B" stackId="a" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 전체 매출 추이 (Area) */}
        <div className="bg-[var(--surface)] border border-[var(--line)] p-6 rounded-2xl shadow-sm flex flex-col">
          <h3 className="text-lg font-bold text-[var(--foreground)] mb-6">분기별 매출 추이</h3>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={totalSalesData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--brand)" stopOpacity={0.8}/>
                    <stop offset="95%" stopColor="var(--brand)" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                <XAxis dataKey="name" stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `${value/1000}k`} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', borderRadius: '8px' }}
                />
                <Area type="monotone" dataKey="sales" stroke="var(--brand)" strokeWidth={3} fillOpacity={1} fill="url(#colorSales)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
