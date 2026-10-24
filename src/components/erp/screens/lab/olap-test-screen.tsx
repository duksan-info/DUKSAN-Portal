"use client";

import { useState, useMemo, Fragment } from "react";
import { 
  BarChart3, 
  RotateCw, 
  Download, 
  Filter, 
  ChevronRight, 
  ChevronDown, 
  Sparkles, 
  Layers, 
  Calendar, 
  Building2, 
  Microscope,
  TrendingUp,
  FileSpreadsheet,
  CheckCircle2
} from "lucide-react";

type OlapRow = {
  id: string;
  category: string;
  itemCode: string;
  itemName: string;
  spec: string;
  monthly: number[]; // 1월 ~ 12월
  subItems?: {
    name: string;
    lot: string;
    monthly: number[];
  }[];
};

const INITIAL_DATA: OlapRow[] = [
  {
    id: "OLAP-001",
    category: "고순도 시약",
    itemCode: "LAB-PR-101",
    itemName: "고순도 에탄올 99.9%",
    spec: "Grade A / 20L",
    monthly: [120, 135, 140, 155, 150, 165, 170, 160, 175, 180, 190, 195],
    subItems: [
      { name: "1공장 합성 1라인", lot: "LOT-2026-A1", monthly: [70, 80, 85, 90, 88, 95, 100, 95, 105, 110, 115, 120] },
      { name: "2공장 정제 2라인", lot: "LOT-2026-A2", monthly: [50, 55, 55, 65, 62, 70, 70, 65, 70, 70, 75, 75] },
    ]
  },
  {
    id: "OLAP-002",
    category: "품질 시험 (QC)",
    itemCode: "LAB-QC-204",
    itemName: "원료 순도 정밀 크로마토그래피",
    spec: "HPLC Test Set",
    monthly: [45, 50, 48, 52, 55, 58, 60, 62, 65, 68, 70, 72],
    subItems: [
      { name: "수입 원자재 검수", lot: "QC-IN-01", monthly: [25, 28, 26, 30, 32, 34, 35, 36, 38, 40, 42, 44] },
      { name: "완제품 출하 검수", lot: "QC-OUT-02", monthly: [20, 22, 22, 22, 23, 24, 25, 26, 27, 28, 28, 28] },
    ]
  },
  {
    id: "OLAP-003",
    category: "반도체 화학소재",
    itemCode: "LAB-CH-309",
    itemName: "초고순도 황산 (H2SO4)",
    spec: "PPT Level / IBC",
    monthly: [310, 325, 340, 360, 355, 370, 390, 385, 410, 420, 440, 450],
    subItems: [
      { name: "화성 사업장 전용", lot: "SEM-HS-01", monthly: [190, 200, 210, 220, 215, 225, 235, 230, 245, 250, 260, 270] },
      { name: "평택 사업장 전용", lot: "SEM-PT-02", monthly: [120, 125, 130, 140, 140, 145, 155, 155, 165, 170, 180, 180] },
    ]
  },
  {
    id: "OLAP-004",
    category: "연구개발 (R&D)",
    itemCode: "LAB-RD-015",
    itemName: "차세대 합성 폴리머 파일럿",
    spec: "R&D Batch #5",
    monthly: [15, 18, 20, 22, 25, 24, 28, 30, 32, 35, 38, 40],
    subItems: [
      { name: "중앙연구소 1팀", lot: "RD-LAB-1", monthly: [10, 12, 12, 14, 15, 15, 18, 20, 20, 22, 24, 25] },
      { name: "응용개발 2팀", lot: "RD-APP-2", monthly: [5, 6, 8, 8, 10, 9, 10, 10, 12, 13, 14, 15] },
    ]
  }
];

export function OlapTestScreen() {
  const [selectedYear, setSelectedYear] = useState("2026");
  const [selectedDimension, setSelectedDimension] = useState("CATEGORY");
  const [selectedMetric, setSelectedMetric] = useState("SUM");
  const [searchKeyword, setSearchKeyword] = useState("");
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(new Set(["OLAP-001"]));

  const toggleRow = (id: string) => {
    setExpandedRowIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredData = useMemo(() => {
    return INITIAL_DATA.filter(row => {
      if (!searchKeyword) return true;
      const kw = searchKeyword.toLowerCase();
      return (
        row.itemName.toLowerCase().includes(kw) ||
        row.category.toLowerCase().includes(kw) ||
        row.itemCode.toLowerCase().includes(kw)
      );
    });
  }, [searchKeyword]);

  // 연간 합계 계산
  const totals = useMemo(() => {
    const monthlySum = Array(12).fill(0);
    filteredData.forEach(r => {
      r.monthly.forEach((val, idx) => {
        monthlySum[idx] += val;
      });
    });
    const grandTotal = monthlySum.reduce((acc, cur) => acc + cur, 0);
    return { monthlySum, grandTotal };
  }, [filteredData]);

  return (
    <div className="h-full flex flex-col bg-[#f8fafc] text-gray-800 text-xs select-none">
      {/* 1. 상단 타이틀 및 모듈 뱃지 */}
      <div className="px-5 py-3.5 bg-white border-b border-gray-200 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-600 border border-cyan-500/20">
            <BarChart3 className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-gray-900 tracking-tight">OLAP 다차원 분석 테스트 (OLAP TEST)</h2>
              <span className="bg-cyan-50 text-cyan-700 font-bold px-2 py-0.5 rounded text-[10px] border border-cyan-200">
                실험실 (lab) 모듈
              </span>
              <span className="bg-purple-50 text-purple-700 font-mono px-2 py-0.5 rounded text-[10px] border border-purple-200">
                OLAP_TEST
              </span>
            </div>
            <p className="text-[11px] text-gray-500 mt-0.5">
              다차원 데이터 큐브(제품군/라인/기간) 실시간 피벗 분석 및 드릴다운 시트
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button 
            type="button"
            onClick={() => {}}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white hover:bg-gray-50 text-gray-700 border border-gray-300 font-medium text-xs shadow-2xs transition-colors cursor-pointer"
          >
            <RotateCw className="size-3.5" />
            새로고침
          </button>
          <button 
            type="button"
            onClick={() => {}}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs shadow-2xs transition-colors cursor-pointer"
          >
            <Download className="size-3.5" />
            엑셀 다운로드
          </button>
        </div>
      </div>

      {/* 2. 필터 및 차원 컨트롤 바 */}
      <div className="px-5 py-2.5 bg-white border-b border-gray-200 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {/* 기준년도 */}
          <div className="flex items-center gap-1.5">
            <span className="text-gray-500 font-medium flex items-center gap-1">
              <Calendar className="size-3.5 text-gray-400" />
              기준연도:
            </span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="h-8 rounded border border-gray-300 bg-white px-2.5 font-bold text-gray-800 focus:outline-none focus:border-cyan-500"
            >
              <option value="2026">2026년</option>
              <option value="2025">2025년</option>
              <option value="2024">2024년</option>
            </select>
          </div>

          {/* 분석 차원 */}
          <div className="flex items-center gap-1.5">
            <span className="text-gray-500 font-medium flex items-center gap-1">
              <Layers className="size-3.5 text-gray-400" />
              주 분석 차원:
            </span>
            <select
              value={selectedDimension}
              onChange={(e) => setSelectedDimension(e.target.value)}
              className="h-8 rounded border border-gray-300 bg-white px-2.5 font-medium text-gray-800 focus:outline-none focus:border-cyan-500"
            >
              <option value="CATEGORY">분류별 / 제품군</option>
              <option value="LINE">제조라인 / 공정별</option>
              <option value="LOT">LOT / 배치별</option>
            </select>
          </div>

          {/* 집계 방식 */}
          <div className="flex items-center gap-1.5">
            <span className="text-gray-500 font-medium">집계 방식:</span>
            <div className="inline-flex rounded border border-gray-300 bg-gray-50 p-0.5">
              {(["SUM", "AVG", "COUNT"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setSelectedMetric(m)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                    selectedMetric === m ? "bg-white text-cyan-700 shadow-2xs" : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  {m === "SUM" ? "합계" : m === "AVG" ? "평균" : "건수"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 검색창 */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="품목명, 코드, 분류 검색..."
              className="w-56 h-8 rounded border border-gray-300 bg-white pl-8 pr-2.5 text-xs focus:outline-none focus:border-cyan-500"
            />
            <Filter className="size-3.5 text-gray-400 absolute left-2.5 top-2.5" />
          </div>
        </div>
      </div>

      {/* 3. 메인 피벗 그리드 영역 */}
      <div className="flex-1 overflow-auto p-5">
        <div className="bg-white rounded-lg border border-gray-200 shadow-xs overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100/80 border-b border-gray-200 text-gray-700 font-semibold select-none">
                <th className="py-2.5 px-3 w-10 text-center">트리</th>
                <th className="py-2.5 px-3 min-w-[140px]">분류 / 품목명</th>
                <th className="py-2.5 px-3 w-28">코드</th>
                <th className="py-2.5 px-3 w-32">규격 / 배치</th>
                {Array.from({ length: 12 }, (_, i) => (
                  <th key={i} className="py-2.5 px-2 text-right w-16 font-mono text-[11px]">
                    {i + 1}월
                  </th>
                ))}
                <th className="py-2.5 px-3 text-right w-24 bg-gray-200/60 font-bold text-gray-900">
                  연간 누계
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredData.map((row) => {
                const isExpanded = expandedRowIds.has(row.id);
                const rowTotal = row.monthly.reduce((a, b) => a + b, 0);

                return (
                  <Fragment key={row.id}>
                    {/* 상위 행 */}
                    <tr 
                      onClick={() => toggleRow(row.id)}
                      className="hover:bg-cyan-50/50 cursor-pointer font-medium text-gray-800 transition-colors"
                    >
                      <td className="py-2 px-3 text-center text-gray-400">
                        {isExpanded ? (
                          <ChevronDown className="size-4 inline text-cyan-600" />
                        ) : (
                          <ChevronRight className="size-4 inline" />
                        )}
                      </td>
                      <td className="py-2 px-3 font-bold text-gray-900 flex items-center gap-1.5">
                        <span className="size-2 rounded-full bg-cyan-500 inline-block" />
                        <span>{row.itemName}</span>
                        <span className="text-[10px] text-gray-400 font-normal">({row.category})</span>
                      </td>
                      <td className="py-2 px-3 font-mono text-gray-500 text-[11px]">{row.itemCode}</td>
                      <td className="py-2 px-3 text-gray-600">{row.spec}</td>
                      {row.monthly.map((val, idx) => (
                        <td key={idx} className="py-2 px-2 text-right font-mono text-gray-800">
                          {val.toLocaleString()}
                        </td>
                      ))}
                      <td className="py-2 px-3 text-right font-mono font-bold text-cyan-800 bg-cyan-50/30">
                        {rowTotal.toLocaleString()}
                      </td>
                    </tr>

                    {/* 드릴다운 하위 행 */}
                    {isExpanded && row.subItems && row.subItems.map((sub, sIdx) => {
                      const subTotal = sub.monthly.reduce((a, b) => a + b, 0);
                      return (
                        <tr key={sIdx} className="bg-gray-50/60 text-gray-600 text-[11px] border-b border-gray-100">
                          <td></td>
                          <td className="py-1.5 px-3 pl-8 text-gray-700 flex items-center gap-1.5">
                            <span className="text-gray-300">└</span>
                            <span>{sub.name}</span>
                          </td>
                          <td className="py-1.5 px-3 font-mono text-gray-400 text-[10px]">-</td>
                          <td className="py-1.5 px-3 font-mono text-gray-500">{sub.lot}</td>
                          {sub.monthly.map((val, mIdx) => (
                            <td key={mIdx} className="py-1.5 px-2 text-right font-mono text-gray-600">
                              {val.toLocaleString()}
                            </td>
                          ))}
                          <td className="py-1.5 px-3 text-right font-mono font-semibold text-gray-700 bg-gray-100/50">
                            {subTotal.toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })}

              {/* 합계 행 */}
              <tr className="bg-gray-100 font-bold text-gray-900 border-t-2 border-gray-300">
                <td></td>
                <td className="py-2.5 px-3" colSpan={3}>
                  전체 항목 합계 (총 {filteredData.length}건)
                </td>
                {totals.monthlySum.map((sum, idx) => (
                  <td key={idx} className="py-2.5 px-2 text-right font-mono text-gray-900">
                    {sum.toLocaleString()}
                  </td>
                ))}
                <td className="py-2.5 px-3 text-right font-mono font-black text-cyan-900 bg-cyan-100/50">
                  {totals.grandTotal.toLocaleString()}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 4. 하단 협업 아키텍처 가이드 풋터 */}
        <div className="mt-4 p-3 rounded-lg bg-white border border-gray-200 flex items-center justify-between text-[11px] text-gray-500">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-emerald-600" />
            <span>
              본 화면은 <strong>실험실 (lab)</strong> 표준 모듈 디렉터리(<code>src/components/erp/screens/lab/olap-test-screen.tsx</code>)에 배치되어 구동 중입니다.
            </span>
          </div>
          <span className="font-mono text-gray-400">Next.js App Router & DuksanBI OLAP Engine</span>
        </div>
      </div>
    </div>
  );
}
