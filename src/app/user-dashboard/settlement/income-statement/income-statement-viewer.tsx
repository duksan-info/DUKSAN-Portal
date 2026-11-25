"use client";

import { useState, useEffect, useMemo } from "react";
import { getIncomeStatementsByYear, getAllIncomeStatements } from "@/app/actions/finance/get-income-statements";
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend, 
  ResponsiveContainer,
  ComposedChart,
  Line
} from "recharts";
import { Loader2, Search, TrendingUp, DollarSign, Target, Activity, Wallet, Calendar, Clock, BarChart2 } from "lucide-react";
import { motion } from "framer-motion";
import { AdaptiveFilterBar } from "@/components/erp/adaptive";

type Statement = {
  id: string;
  yearMonth: string;
  revenue: string;
  cogs: string;
  grossProfit: string;
  operatingExpenses: string;
  operatingIncome: string;
  nonOperatingIncome: string;
  nonOperatingExpenses: string;
  netIncome: string;
  notes: string | null;
};

type ViewMode = "monthly" | "quarterly" | "yearly";

export function IncomeStatementViewer() {
  const currentYear = new Date().getFullYear().toString();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [viewMode, setViewMode] = useState<ViewMode>("monthly");
  const [startMonth, setStartMonth] = useState("01");
  const [endMonth, setEndMonth] = useState("12");
  const [rawData, setRawData] = useState<Statement[]>([]);
  const [prevYearRawData, setPrevYearRawData] = useState<Statement[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableYears = Array.from({ length: 5 }, (_, i) => (parseInt(currentYear) - i).toString());

  useEffect(() => {
    async function fetchData() {
      setLoading(true);
      setError(null);
      try {
        if (viewMode === "yearly") {
          const res = await getAllIncomeStatements();
          if (res.success && res.data) {
            setRawData(res.data as Statement[]);
            setPrevYearRawData([]);
          } else {
            setError(res.error || "데이터를 불러오는 중 오류가 발생했습니다.");
          }
        } else {
          const prevYear = (parseInt(selectedYear) - 1).toString();
          const [resCurr, resPrev] = await Promise.all([
            getIncomeStatementsByYear(selectedYear),
            getIncomeStatementsByYear(prevYear)
          ]);
          
          if (resCurr.success && resCurr.data) {
            setRawData(resCurr.data as Statement[]);
            if (resPrev.success && resPrev.data) {
              setPrevYearRawData(resPrev.data as Statement[]);
            } else {
              setPrevYearRawData([]);
            }
          } else {
            setError(resCurr.error || "데이터를 불러오는 중 오류가 발생했습니다.");
          }
        }
      } catch (err) {
        setError("데이터 페치 중 에러가 발생했습니다.");
      }
      setLoading(false);
    }
    fetchData();
  }, [selectedYear, viewMode]);

  const processData = (dataToProcess: Statement[], vMode: ViewMode, sMonth: string, eMonth: string) => {
    const filtered = dataToProcess.filter(item => {
      const month = item.yearMonth.split("-")[1];
      return month >= sMonth && month <= eMonth;
    });

    if (vMode === "monthly") {
       return filtered.map(item => ({
          id: item.id,
          name: item.yearMonth.split("-")[1] + "월",
          revenue: Number(item.revenue),
          cogs: Number(item.cogs),
          grossProfit: Number(item.grossProfit),
          operatingExpenses: Number(item.operatingExpenses),
          operatingIncome: Number(item.operatingIncome),
          netIncome: Number(item.netIncome),
          notes: item.notes
       }));
    } else if (vMode === "quarterly") {
       const quarters = [
         { name: "1Q", months: ["01", "02", "03"] },
         { name: "2Q", months: ["04", "05", "06"] },
         { name: "3Q", months: ["07", "08", "09"] },
         { name: "4Q", months: ["10", "11", "12"] },
       ];
       return quarters.map((q, idx) => {
          const items = filtered.filter(d => q.months.includes(d.yearMonth.split("-")[1]));
          return {
             id: `Q${idx+1}`,
             name: q.name,
             revenue: items.reduce((acc, curr) => acc + Number(curr.revenue), 0),
             cogs: items.reduce((acc, curr) => acc + Number(curr.cogs), 0),
             grossProfit: items.reduce((acc, curr) => acc + Number(curr.grossProfit), 0),
             operatingExpenses: items.reduce((acc, curr) => acc + Number(curr.operatingExpenses), 0),
             operatingIncome: items.reduce((acc, curr) => acc + Number(curr.operatingIncome), 0),
             netIncome: items.reduce((acc, curr) => acc + Number(curr.netIncome), 0),
             notes: null
          };
       });
    } else if (vMode === "yearly") {
       const years = Array.from(new Set(filtered.map(d => d.yearMonth.split("-")[0]))).sort();
       return years.map(y => {
          const items = filtered.filter(d => d.yearMonth.startsWith(y));
          return {
             id: y,
             name: `${y}년`,
             revenue: items.reduce((acc, curr) => acc + Number(curr.revenue), 0),
             cogs: items.reduce((acc, curr) => acc + Number(curr.cogs), 0),
             grossProfit: items.reduce((acc, curr) => acc + Number(curr.grossProfit), 0),
             operatingExpenses: items.reduce((acc, curr) => acc + Number(curr.operatingExpenses), 0),
             operatingIncome: items.reduce((acc, curr) => acc + Number(curr.operatingIncome), 0),
             netIncome: items.reduce((acc, curr) => acc + Number(curr.netIncome), 0),
             notes: null
          };
       });
    }
    return [];
  };

  const processedData = useMemo(() => processData(rawData, viewMode, startMonth, endMonth), [rawData, viewMode, startMonth, endMonth]);
  const prevYearProcessedData = useMemo(() => processData(prevYearRawData, viewMode, startMonth, endMonth), [prevYearRawData, viewMode, startMonth, endMonth]);

  const formatNumber = (numStr: string | number) => {
    return new Intl.NumberFormat("ko-KR").format(Number(numStr));
  };

  const calculateMargin = (profit: number, revenue: number) => {
    if (revenue === 0) return 0;
    return ((profit / revenue) * 100).toFixed(1);
  };

  const totalRevenue = processedData.reduce((acc, curr) => acc + curr.revenue, 0);
  const totalGrossProfit = processedData.reduce((acc, curr) => acc + curr.grossProfit, 0);
  const totalOperatingIncome = processedData.reduce((acc, curr) => acc + curr.operatingIncome, 0);
  const totalNetIncome = processedData.reduce((acc, curr) => acc + curr.netIncome, 0);

  const prevTotalRevenue = prevYearProcessedData.reduce((acc, curr) => acc + curr.revenue, 0);
  const prevTotalGrossProfit = prevYearProcessedData.reduce((acc, curr) => acc + curr.grossProfit, 0);
  const prevTotalOperatingIncome = prevYearProcessedData.reduce((acc, curr) => acc + curr.operatingIncome, 0);
  const prevTotalNetIncome = prevYearProcessedData.reduce((acc, curr) => acc + curr.netIncome, 0);

  const calculateYoY = (curr: number, prev: number) => {
    if (prev === 0) return null;
    return (((curr - prev) / prev) * 100).toFixed(1);
  };

  const yoyRevenue = calculateYoY(totalRevenue, prevTotalRevenue);
  const yoyGrossProfit = calculateYoY(totalGrossProfit, prevTotalGrossProfit);
  const yoyOperatingIncome = calculateYoY(totalOperatingIncome, prevTotalOperatingIncome);
  const yoyNetIncome = calculateYoY(totalNetIncome, prevTotalNetIncome);

  const YoYBadge = ({ value }: { value: string | null }) => {
    if (!value || viewMode === "yearly") return null;
    const num = Number(value);
    if (num === 0) return <span className="text-xs font-medium text-blue-200 ml-3">변동 없음</span>;
    const isPositive = num > 0;
    return (
      <span className={`text-xs font-bold px-2 py-0.5 rounded-md flex items-center gap-1 w-max mt-2 ${isPositive ? 'bg-emerald-500/20 text-emerald-100' : 'bg-red-500/20 text-red-100'}`}>
        {isPositive ? '▲' : '▼'} {Math.abs(num)}%
      </span>
    );
  };

  const YoYBadgeLight = ({ value }: { value: string | null }) => {
    if (!value || viewMode === "yearly") return null;
    const num = Number(value);
    if (num === 0) return <span className="text-[10px] font-medium text-gray-400 bg-gray-50 px-1.5 py-0.5 rounded mt-1 border border-gray-100">변동 없음</span>;
    const isPositive = num > 0;
    return (
      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5 w-max mt-1 ${isPositive ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' : 'bg-red-50 text-red-600 border border-red-100'}`}>
        {isPositive ? '▲' : '▼'} {Math.abs(num)}%
      </span>
    );
  };

  const grossMargin = calculateMargin(totalGrossProfit, totalRevenue);
  const operatingMargin = calculateMargin(totalOperatingIncome, totalRevenue);
  const netMargin = calculateMargin(totalNetIncome, totalRevenue);

  const chartData = processedData.map(s => {
    const empty = s.revenue === 0 && s.cogs === 0 && s.operatingExpenses === 0;
    const prevMatch = prevYearProcessedData.find(p => p.name === s.name);
    const prevEmpty = prevMatch ? (prevMatch.revenue === 0 && prevMatch.cogs === 0 && prevMatch.operatingExpenses === 0) : true;
    
    return {
      name: s.name,
      매출액: empty ? null : s.revenue,
      매출원가: empty ? null : s.cogs,
      판관비: empty ? null : s.operatingExpenses,
      영업이익: empty ? null : s.operatingIncome,
      당기순이익: empty ? null : s.netIncome,
      영업이익률: empty ? null : Number(calculateMargin(s.operatingIncome, s.revenue)),
      순이익률: empty ? null : Number(calculateMargin(s.netIncome, s.revenue)),
      전년_영업이익률: (prevEmpty || !prevMatch) ? null : Number(calculateMargin(prevMatch.operatingIncome, prevMatch.revenue)),
      전년_순이익률: (prevEmpty || !prevMatch) ? null : Number(calculateMargin(prevMatch.netIncome, prevMatch.revenue)),
    };
  });

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white/90 backdrop-blur-md border border-gray-100 p-4 rounded-xl shadow-xl z-50">
          <p className="font-bold text-gray-800 mb-3">{label}</p>
          <div className="space-y-2">
            {payload.map((entry: any, index: number) => (
              <div key={index} className="flex items-center justify-between gap-6 text-sm">
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: entry.color }}></span>
                  <span className="text-gray-600">{entry.name}</span>
                </span>
                <span className="font-semibold" style={{ color: entry.color }}>
                  {entry.name.includes("률") 
                    ? `${entry.value}%` 
                    : `${formatNumber(entry.value)}원`}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    return null;
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.1 }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    show: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 300, damping: 24 } }
  };

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Top Filter and Controls (능동형 AdaptiveFilterBar 적용) */}
      <AdaptiveFilterBar
        title="조회 기간 및 집계 단위"
        summaryChips={[
          viewMode === "yearly" ? "연도별" : `${selectedYear}년`,
          `${parseInt(startMonth)}월 ~ ${parseInt(endMonth)}월`,
          viewMode === "yearly" ? "연간비교" : viewMode === "quarterly" ? "분기별" : "월별",
        ]}
      >
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 md:gap-4 bg-white p-3 md:p-4 rounded-2xl border border-gray-100 shadow-sm">
          <div className="flex flex-wrap items-center gap-2.5 md:gap-3 w-full">
            <div className="hidden md:block p-2.5 bg-blue-50 text-blue-600 rounded-xl">
              <Search className="size-5" />
            </div>

            <div className="flex items-center bg-gray-100 p-1 rounded-xl">
              <button
                onClick={() => setViewMode("yearly")}
                className={`flex items-center gap-1.5 px-3 md:px-4 py-1.5 rounded-lg text-xs md:text-sm font-semibold transition-all ${
                  viewMode === "yearly" ? "bg-white text-blue-600 shadow-sm" : "text-gray-500 hover:text-gray-900"
                }`}
              >
                <Calendar className="size-3.5 md:size-4" />
                연도별
              </button>
              <button
                onClick={() => setViewMode("quarterly")}
                className={`flex items-center gap-1.5 px-3 md:px-4 py-1.5 rounded-lg text-xs md:text-sm font-semibold transition-all ${
                  viewMode === "quarterly" ? "bg-white text-blue-600 shadow-sm" : "text-gray-500 hover:text-gray-900"
                }`}
              >
                <BarChart2 className="size-3.5 md:size-4" />
                분기별
              </button>
              <button
                onClick={() => setViewMode("monthly")}
                className={`flex items-center gap-1.5 px-3 md:px-4 py-1.5 rounded-lg text-xs md:text-sm font-semibold transition-all ${
                  viewMode === "monthly" ? "bg-white text-blue-600 shadow-sm" : "text-gray-500 hover:text-gray-900"
                }`}
              >
                <Clock className="size-3.5 md:size-4" />
                월별
              </button>
            </div>

            <div className="flex flex-col md:ml-2">
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">조회 기간 필터</label>
              <div className="flex flex-wrap items-center gap-2">
                {viewMode !== "yearly" && (
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(e.target.value)}
                    className="bg-gray-50 border border-gray-200 text-gray-900 text-xs md:text-sm font-semibold rounded-lg focus:ring-2 focus:ring-blue-500 py-1.5 px-2 outline-none cursor-pointer hover:bg-gray-100 transition-colors"
                  >
                    {availableYears.map((year) => (
                      <option key={year} value={year}>
                        {year}년
                      </option>
                    ))}
                  </select>
                )}

                <div className="flex items-center bg-gray-50 border border-gray-200 rounded-lg py-1.5 px-2">
                  <select
                    value={startMonth}
                    onChange={(e) => setStartMonth(e.target.value)}
                    className="bg-transparent text-xs md:text-sm font-semibold text-gray-900 outline-none cursor-pointer hover:text-blue-600"
                  >
                    {Array.from({ length: 12 }, (_, i) => (i + 1).toString().padStart(2, "0")).map((m) => (
                      <option key={m} value={m}>
                        {parseInt(m)}월
                      </option>
                    ))}
                  </select>
                  <span className="text-gray-400 mx-1 text-xs md:text-sm font-bold">~</span>
                  <select
                    value={endMonth}
                    onChange={(e) => setEndMonth(e.target.value)}
                    className="bg-transparent text-xs md:text-sm font-semibold text-gray-900 outline-none cursor-pointer hover:text-blue-600"
                  >
                    {Array.from({ length: 12 }, (_, i) => (i + 1).toString().padStart(2, "0")).map((m) => (
                      <option key={m} value={m}>
                        {parseInt(m)}월
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>
      </AdaptiveFilterBar>

      {error && (
        <div className="p-4 bg-red-50 text-red-700 rounded-2xl text-sm border border-red-100 font-medium flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></div>
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-[400px] flex flex-col items-center justify-center space-y-4">
          <Loader2 className="size-8 text-blue-500 animate-spin" />
          <p className="text-gray-500 font-medium">데이터를 분석 중입니다...</p>
        </div>
      ) : (
        <motion.div 
          variants={containerVariants}
          initial="hidden"
          animate="show"
          className="space-y-6"
        >
          {/* KPI Scorecards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <motion.div variants={itemVariants} className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-2xl p-6 text-white shadow-lg shadow-blue-500/20 relative overflow-hidden group">
              <div className="absolute top-0 right-0 p-4 opacity-20 group-hover:opacity-40 transition-opacity group-hover:scale-110 duration-500">
                <DollarSign className="size-16" />
              </div>
              <p className="text-blue-100 font-medium text-sm mb-1 relative z-10">총 매출액</p>
              <p className="text-3xl font-bold tracking-tight relative z-10 truncate">{formatNumber(totalRevenue)}<span className="text-lg font-medium text-blue-200 ml-1">원</span></p>
              <div className="relative z-10">
                <YoYBadge value={yoyRevenue} />
              </div>
            </motion.div>

            <motion.div variants={itemVariants} className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm relative overflow-hidden group hover:shadow-md transition-shadow flex flex-col">
              <div className="flex justify-between items-start mb-4">
                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                  <Target className="size-5" />
                </div>
                <div className="flex flex-col items-end">
                  <span className="text-xs font-bold text-gray-400 uppercase">이익률</span>
                  <span className="text-lg font-bold text-indigo-600">{grossMargin}%</span>
                </div>
              </div>
              <div className="mt-auto">
                <p className="text-gray-500 font-medium text-sm mb-1">매출총이익</p>
                <div className="flex justify-between items-end">
                  <p className="text-2xl font-bold text-gray-900 tracking-tight truncate">{formatNumber(totalGrossProfit)}<span className="text-base font-medium text-gray-400 ml-1">원</span></p>
                </div>
                <YoYBadgeLight value={yoyGrossProfit} />
              </div>
            </motion.div>

            <motion.div variants={itemVariants} className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm relative overflow-hidden group hover:shadow-md transition-shadow flex flex-col">
              <div className="flex justify-between items-start mb-4">
                <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                  <Activity className="size-5" />
                </div>
                <div className="flex flex-col items-end">
                  <span className="text-xs font-bold text-gray-400 uppercase">이익률</span>
                  <span className="text-lg font-bold text-emerald-600">{operatingMargin}%</span>
                </div>
              </div>
              <div className="mt-auto">
                <p className="text-gray-500 font-medium text-sm mb-1">영업이익</p>
                <div className="flex justify-between items-end">
                  <p className="text-2xl font-bold text-gray-900 tracking-tight truncate">{formatNumber(totalOperatingIncome)}<span className="text-base font-medium text-gray-400 ml-1">원</span></p>
                </div>
                <YoYBadgeLight value={yoyOperatingIncome} />
              </div>
            </motion.div>

            <motion.div variants={itemVariants} className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm relative overflow-hidden group hover:shadow-md transition-shadow flex flex-col">
              <div className="flex justify-between items-start mb-4">
                <div className="p-2 bg-amber-50 text-amber-600 rounded-xl">
                  <Wallet className="size-5" />
                </div>
                <div className="flex flex-col items-end">
                  <span className="text-xs font-bold text-gray-400 uppercase">이익률</span>
                  <span className="text-lg font-bold text-amber-600">{netMargin}%</span>
                </div>
              </div>
              <div className="mt-auto">
                <p className="text-gray-500 font-medium text-sm mb-1">당기순이익</p>
                <div className="flex justify-between items-end">
                  <p className="text-2xl font-bold text-gray-900 tracking-tight truncate">{formatNumber(totalNetIncome)}<span className="text-base font-medium text-gray-400 ml-1">원</span></p>
                </div>
                <YoYBadgeLight value={yoyNetIncome} />
              </div>
            </motion.div>
          </div>

          {/* Charts Section */}
          {processedData.length > 0 && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Chart 1: Revenue & Profit Amounts */}
              <motion.div variants={itemVariants} className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
                <h3 className="text-lg font-bold text-gray-900 mb-6 flex items-center gap-2">
                  <BarChart className="size-5 text-blue-500" />
                  수익 및 비용 구조
                </h3>
                <div className="h-[350px] w-full">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <ComposedChart data={chartData} margin={{ top: 20, right: 10, left: 20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 12 }} dy={10} />
                      <YAxis yAxisId="left" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 12 }} tickFormatter={(value) => `${(value / 10000).toFixed(0)}만`} />
                      <Tooltip content={<CustomTooltip />} cursor={{ fill: '#f8fafc' }} />
                      <Legend wrapperStyle={{ paddingTop: '20px' }} iconType="circle" />
                      <Bar yAxisId="left" dataKey="매출액" barSize={20} fill="#3b82f6" radius={[4, 4, 0, 0]} />
                      <Bar yAxisId="left" dataKey="영업이익" barSize={20} fill="#10b981" radius={[4, 4, 0, 0]} />
                      <Bar yAxisId="left" dataKey="당기순이익" barSize={20} fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </motion.div>

              {/* Chart 2: Profitability Trend (Margins) */}
              <motion.div variants={itemVariants} className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
                <h3 className="text-lg font-bold text-gray-900 mb-6 flex items-center gap-2">
                  <TrendingUp className="size-5 text-indigo-500" />
                  수익성 (이익률) 트렌드
                </h3>
                <div className="h-[350px] w-full">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <ComposedChart data={chartData} margin={{ top: 20, right: 10, left: 10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 12 }} dy={10} />
                      <YAxis yAxisId="right" orientation="left" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 12 }} tickFormatter={(value) => `${value}%`} />
                      <Tooltip content={<CustomTooltip />} cursor={{ fill: '#f8fafc' }} />
                      <Legend wrapperStyle={{ paddingTop: '20px' }} iconType="circle" />
                      <Line yAxisId="right" type="monotone" dataKey="영업이익률" stroke="#8b5cf6" strokeWidth={3} dot={{ r: 4, fill: '#8b5cf6', strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 6 }} />
                      <Line yAxisId="right" type="monotone" dataKey="순이익률" stroke="#f43f5e" strokeWidth={3} dot={{ r: 4, fill: '#f43f5e', strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 6 }} />
                      {viewMode !== "yearly" && (
                        <>
                          <Line yAxisId="right" type="monotone" dataKey="전년_영업이익률" stroke="#8b5cf6" strokeWidth={2} strokeDasharray="4 4" dot={false} activeDot={{ r: 4 }} opacity={0.4} />
                          <Line yAxisId="right" type="monotone" dataKey="전년_순이익률" stroke="#f43f5e" strokeWidth={2} strokeDasharray="4 4" dot={false} activeDot={{ r: 4 }} opacity={0.4} />
                        </>
                      )}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </motion.div>
            </div>
          )}

          {/* Table Section */}
          <motion.div variants={itemVariants} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden relative">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left text-gray-600">
                <thead className="text-[11px] text-gray-500 uppercase bg-gray-50/80 border-b border-gray-100 font-bold tracking-wider">
                  <tr>
                    <th scope="col" className="px-6 py-4 sticky left-0 bg-gray-50/80 backdrop-blur-md z-10">
                      {viewMode === "yearly" ? "연도" : viewMode === "quarterly" ? "분기" : "월"}
                    </th>
                    <th scope="col" className="px-6 py-4 text-right">매출액</th>
                    <th scope="col" className="px-6 py-4 text-right">매출원가</th>
                    <th scope="col" className="px-6 py-4 text-right text-indigo-600">매출총이익</th>
                    <th scope="col" className="px-6 py-4 text-right">판관비</th>
                    <th scope="col" className="px-6 py-4 text-right text-emerald-600">영업이익</th>
                    <th scope="col" className="px-6 py-4 text-right text-amber-600">당기순이익</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {processedData.length === 0 && !loading && !error && (
                    <tr>
                      <td colSpan={7} className="px-6 py-16 text-center text-gray-400 font-medium">
                        조회된 데이터가 없습니다.
                      </td>
                    </tr>
                  )}
                  {processedData.map((item) => {
                    const gMargin = calculateMargin(item.grossProfit, item.revenue);
                    const oMargin = calculateMargin(item.operatingIncome, item.revenue);
                    const nMargin = calculateMargin(item.netIncome, item.revenue);

                    return (
                      <tr key={item.id} className="hover:bg-blue-50/30 transition-colors group">
                        <td className="px-6 py-4 font-bold text-gray-900 whitespace-nowrap sticky left-0 bg-white group-hover:bg-blue-50/30 transition-colors z-10">
                          {item.name}
                        </td>
                        <td className="px-6 py-4 text-right tabular-nums font-semibold text-gray-800">
                          {formatNumber(item.revenue)}
                        </td>
                        <td className="px-6 py-4 text-right tabular-nums text-gray-500">
                          {formatNumber(item.cogs)}
                        </td>
                        <td className="px-6 py-4 text-right tabular-nums">
                          <div className="flex flex-col items-end justify-center">
                            <span className="font-bold text-indigo-700">{formatNumber(item.grossProfit)}</span>
                            <span className="text-[10px] font-bold text-indigo-400 bg-indigo-50 px-1.5 py-0.5 rounded mt-1">{gMargin}%</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-right tabular-nums text-gray-500">
                          {formatNumber(item.operatingExpenses)}
                        </td>
                        <td className="px-6 py-4 text-right tabular-nums">
                          <div className="flex flex-col items-end justify-center">
                            <span className="font-bold text-emerald-700">{formatNumber(item.operatingIncome)}</span>
                            <span className="text-[10px] font-bold text-emerald-400 bg-emerald-50 px-1.5 py-0.5 rounded mt-1">{oMargin}%</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-right tabular-nums">
                          <div className="flex flex-col items-end justify-center">
                            <span className="font-bold text-amber-700">{formatNumber(item.netIncome)}</span>
                            <span className="text-[10px] font-bold text-amber-400 bg-amber-50 px-1.5 py-0.5 rounded mt-1">{nMargin}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </motion.div>
        </motion.div>
      )}
    </div>
  );
}
