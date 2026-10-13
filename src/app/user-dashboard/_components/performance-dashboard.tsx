"use client";

import { useState } from "react";
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell, ComposedChart, Bar
} from "recharts";
import { Target, TrendingUp, Users, Activity } from "lucide-react";

// Mock Data
const kpiData = [
  { month: "1월", 목표: 80, 달성: 85, 이익률: 12 },
  { month: "2월", 목표: 80, 달성: 78, 이익률: 10 },
  { month: "3월", 목표: 85, 달성: 90, 이익률: 15 },
  { month: "4월", 목표: 85, 달성: 82, 이익률: 11 },
  { month: "5월", 목표: 90, 달성: 95, 이익률: 16 },
  { month: "6월", 목표: 95, 달성: 102, 이익률: 18 },
];

const segmentData = [
  { name: "솔루션 A", value: 400 },
  { name: "솔루션 B", value: 300 },
  { name: "유지보수", value: 300 },
  { name: "컨설팅", value: 200 },
];
const COLORS = ["#0f766e", "#0284c7", "#3b82f6", "#64748b"];

export function PerformanceDashboard() {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-[var(--foreground)]">경영 성과 종합</h1>
        <p className="text-[var(--muted)]">회사의 핵심 성과 지표(KPI)와 이익률을 종합적으로 모니터링합니다.</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          { title: "종합 달성률", value: "107%", icon: Target, trend: "+7.0%", color: "text-teal-500" },
          { title: "영업 이익률", value: "18.2%", icon: TrendingUp, trend: "+2.2%", color: "text-teal-500" },
          { title: "신규 고객", value: "1,248명", icon: Users, trend: "+124명", color: "text-teal-500" },
          { title: "운영 리스크", value: "낮음", icon: Activity, trend: "안정적", color: "text-slate-400" },
        ].map((kpi, idx) => (
          <div key={idx} className="bg-[var(--surface)] border border-[var(--line)] p-5 rounded-2xl shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-[var(--muted)]">{kpi.title}</h3>
              <kpi.icon className="size-4 text-[var(--brand)]" />
            </div>
            <p className="text-2xl font-black text-[var(--foreground)] mb-1">{kpi.value}</p>
            <p className={`text-xs font-medium ${kpi.color}`}>{kpi.trend}</p>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* KPI 달성 추이 (Composed) */}
        <div className="lg:col-span-2 bg-[var(--surface)] border border-[var(--line)] p-6 rounded-2xl shadow-sm flex flex-col">
          <h3 className="text-lg font-bold text-[var(--foreground)] mb-6">목표 대비 달성 및 이익률 추이</h3>
          <div className="h-[350px] w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <ComposedChart data={kpiData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                <XAxis dataKey="month" stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis yAxisId="left" stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis yAxisId="right" orientation="right" stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', borderRadius: '8px' }}
                />
                <Legend wrapperStyle={{ paddingTop: '20px' }} />
                <Bar yAxisId="left" dataKey="달성" fill="var(--brand)" radius={[4, 4, 0, 0]} barSize={40} />
                <Line yAxisId="left" type="monotone" dataKey="목표" stroke="#0284c7" strokeWidth={3} strokeDasharray="5 5" dot={false} />
                <Line yAxisId="right" type="monotone" dataKey="이익률" stroke="#f59e0b" strokeWidth={3} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 매출 세그먼트 (Pie) */}
        <div className="bg-[var(--surface)] border border-[var(--line)] p-6 rounded-2xl shadow-sm flex flex-col">
          <h3 className="text-lg font-bold text-[var(--foreground)] mb-2">사업 부문별 비중</h3>
          <p className="text-sm text-[var(--muted)] mb-4">현재 누적 기준</p>
          <div className="h-[300px] w-full flex-1 flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart>
                <Pie
                  data={segmentData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={100}
                  paddingAngle={5}
                  dataKey="value"
                  stroke="none"
                >
                  {segmentData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', borderRadius: '8px' }}
                />
                <Legend verticalAlign="bottom" height={36} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
