"use client";

import { useState, useMemo, Fragment } from "react";
import { 
  BarChart3, 
  RotateCw, 
  Download, 
  Filter, 
  ChevronRight, 
  ChevronDown, 
  Layers, 
  Calendar, 
  Building2, 
  Microscope,
  TrendingUp,
  FileSpreadsheet,
  CheckCircle2,
  Coins,
  Factory,
  PieChart,
  ChevronsUpDown,
  Boxes
} from "lucide-react";

// 큐브 유형
type CubeType = "COST" | "LAB";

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

// 1. 제조 원가 피벗 데이터 (Manufacturing Cost Pivot)
// 단위: 백만 원 (KRW Millions)
const COST_PIVOT_DATA_BY_ELEMENT: OlapRow[] = [
  {
    id: "COST-MAT",
    category: "직접원가",
    itemCode: "COST-MAT-01",
    itemName: "I. 직접 재료비 (Direct Materials)",
    spec: "원자재 / 부원료 / 용기",
    monthly: [1420, 1450, 1520, 1610, 1590, 1680, 1720, 1690, 1780, 1820, 1890, 1950],
    subItems: [
      { name: "주원료비 (에탄올 원액/황산/정제화합물)", lot: "MAT-RAW", monthly: [980, 1000, 1050, 1120, 1100, 1160, 1190, 1170, 1230, 1260, 1310, 1350] },
      { name: "부원료 및 용제·촉매 (Solvents & Catalyst)", lot: "MAT-SUB", monthly: [280, 285, 300, 315, 315, 335, 345, 335, 355, 365, 375, 390] },
      { name: "포장 용기비 (IBC 탱크 / 20L Canister / 드럼)", lot: "MAT-PKG", monthly: [160, 165, 170, 175, 175, 185, 185, 185, 195, 195, 205, 210] },
    ]
  },
  {
    id: "COST-LABOR",
    category: "직접원가",
    itemCode: "COST-LAB-02",
    itemName: "II. 직접 노무비 (Direct Labor)",
    spec: "생산 정규직 / 교대수당 / 퇴직충당",
    monthly: [510, 510, 525, 530, 535, 545, 550, 540, 560, 565, 570, 580],
    subItems: [
      { name: "제조공정 정규직 급여 (합성·정제·소분)", lot: "LAB-REG", monthly: [340, 340, 350, 350, 355, 360, 365, 360, 370, 375, 380, 385] },
      { name: "연장 / 야간 / 교대근무 수당 (Overtime)", lot: "LAB-OVT", monthly: [110, 110, 115, 118, 118, 122, 122, 118, 125, 125, 125, 130] },
      { name: "상여금 및 퇴직급여 충당금 전입액", lot: "LAB-BON", monthly: [60, 60, 60, 62, 62, 63, 63, 62, 65, 65, 65, 65] },
    ]
  },
  {
    id: "COST-OVERHEAD",
    category: "제조간접비",
    itemCode: "COST-OVH-03",
    itemName: "III. 제조 경비 (Manufacturing Overhead)",
    spec: "전력 / 감가상각 / 수선유지 / 폐기물",
    monthly: [385, 395, 410, 425, 430, 450, 465, 460, 475, 490, 505, 520],
    subItems: [
      { name: "산업용 전력비 & 유틸리티 (스팀/공업용수)", lot: "OVH-ENG", monthly: [135, 140, 145, 150, 155, 165, 175, 170, 175, 180, 185, 190] },
      { name: "생산설비 및 건물 감가상각비 (Depreciation)", lot: "OVH-DEP", monthly: [120, 120, 120, 120, 120, 120, 120, 120, 120, 120, 120, 120] },
      { name: "기계장비 수선유지비 (Maintenance & Parts)", lot: "OVH-REP", monthly: [75, 78, 85, 92, 90, 98, 100, 100, 108, 115, 122, 128] },
      { name: "안전환경 및 유해폐기물 위탁처리비", lot: "OVH-WST", monthly: [55, 57, 60, 63, 65, 67, 70, 70, 72, 75, 78, 82] },
    ]
  },
  {
    id: "COST-OUTSOURCE",
    category: "외주가공비",
    itemCode: "COST-OUT-04",
    itemName: "IV. 외주 가공비 (Outsourced Processing)",
    spec: "초정밀 여과 / 특수 정제 위탁",
    monthly: [95, 105, 110, 115, 115, 125, 130, 125, 135, 140, 145, 150],
    subItems: [
      { name: "고순도 케미컬 특수 정제 외주", lot: "OUT-PUR", monthly: [65, 70, 75, 80, 80, 85, 90, 85, 92, 95, 98, 102] },
      { name: "분석 시험 및 공인 품질검사 위탁", lot: "OUT-QC", monthly: [30, 35, 35, 35, 35, 40, 40, 40, 43, 45, 47, 48] },
    ]
  }
];

// 제조원가 - 제품군별 원가 차원 데이터
const COST_PIVOT_DATA_BY_PRODUCT: OlapRow[] = [
  {
    id: "PRD-COST-001",
    category: "반도체 케미컬",
    itemCode: "PRD-H2SO4",
    itemName: "초고순도 황산 (H2SO4 - PPT급)",
    spec: "연간 생산 12,000 Ton",
    monthly: [980, 1010, 1060, 1120, 1110, 1180, 1210, 1190, 1250, 1280, 1330, 1370],
    subItems: [
      { name: "재료비 (고순도 황산 원액 및 희석제)", lot: "MAT", monthly: [590, 610, 640, 680, 670, 710, 730, 720, 760, 780, 810, 830] },
      { name: "노무비 (초고순도 무균 클린룸 라인)", lot: "LAB", monthly: [190, 190, 195, 198, 200, 205, 205, 200, 210, 212, 215, 220] },
      { name: "제조경비 (특수 필터링/전력/감가상각)", lot: "OVH", monthly: [150, 155, 165, 172, 170, 185, 195, 190, 200, 205, 215, 225] },
      { name: "외주가공비 (특수 IBC 용기 세정/가공)", lot: "OUT", monthly: [50, 55, 60, 70, 70, 80, 80, 80, 80, 83, 90, 95] },
    ]
  },
  {
    id: "PRD-COST-002",
    category: "고순도 시약",
    itemCode: "PRD-ETH99",
    itemName: "고순도 에탄올 99.9%",
    spec: "연간 생산 8,500 Drum",
    monthly: [780, 795, 830, 880, 870, 915, 940, 925, 970, 995, 1030, 1060],
    subItems: [
      { name: "재료비 (에탄올 원액 및 건조제)", lot: "MAT", monthly: [470, 480, 500, 530, 525, 555, 570, 560, 590, 605, 630, 650] },
      { name: "노무비 (정제증류 2라인 및 충진라인)", lot: "LAB", monthly: [160, 160, 165, 170, 170, 175, 178, 175, 180, 182, 185, 188] },
      { name: "제조경비 (증류탑 가열 스팀 및 전기)", lot: "OVH", monthly: [120, 125, 132, 142, 138, 145, 150, 150, 158, 164, 170, 175] },
      { name: "외주가공비 (드럼 특수 방폭 코팅)", lot: "OUT", monthly: [30, 30, 33, 38, 37, 40, 42, 40, 42, 44, 45, 47] },
    ]
  },
  {
    id: "PRD-COST-003",
    category: "품질시험(QC)",
    itemCode: "PRD-QC-HPLC",
    itemName: "HPLC 크로마토그래피 표준시약 세트",
    spec: "연간 4,200 Set",
    monthly: [410, 420, 435, 450, 455, 475, 485, 475, 500, 510, 525, 540],
    subItems: [
      { name: "재료비 (고순도 이동상 시약 및 앰플)", lot: "MAT", monthly: [240, 245, 255, 265, 270, 280, 285, 280, 295, 300, 310, 320] },
      { name: "노무비 (정밀 조액 및 QC 검사원)", lot: "LAB", monthly: [100, 100, 102, 102, 102, 105, 107, 105, 110, 110, 110, 112] },
      { name: "제조경비 (클린룸 유지 및 분석장비 상각)", lot: "OVH", monthly: [60, 65, 68, 73, 73, 80, 83, 80, 84, 88, 92, 94] },
      { name: "외주가공비 (공인인증 성적서 발급)", lot: "OUT", monthly: [10, 10, 10, 10, 10, 10, 10, 10, 11, 12, 13, 14] },
    ]
  },
  {
    id: "PRD-COST-004",
    category: "연구개발(R&D)",
    itemCode: "PRD-RD-POLY",
    itemName: "차세대 합성 폴리머 파일럿",
    spec: "연간 850 Batch",
    monthly: [240, 235, 240, 230, 235, 225, 230, 225, 230, 230, 225, 230],
    subItems: [
      { name: "재료비 (모노머 및 고가 유기합성 촉매)", lot: "MAT", monthly: [120, 115, 125, 115, 125, 115, 115, 110, 125, 125, 140, 150] },
      { name: "노무비 (중앙연구소 파일럿 전담 연구원)", lot: "LAB", monthly: [60, 60, 63, 60, 63, 60, 60, 60, 60, 61, 60, 60] },
      { name: "제조경비 (반응기 유틸리티 및 시제품 폐기)", lot: "OVH", monthly: [55, 55, 47, 50, 42, 45, 50, 50, 40, 39, 20, 15] },
      { name: "외주가공비 (물성 NMR / TEM 구조분석)", lot: "OUT", monthly: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5] },
    ]
  }
];

// 제조원가 - 공장/사업장별 원가 차원 데이터
const COST_PIVOT_DATA_BY_PLANT: OlapRow[] = [
  {
    id: "PLT-HS",
    category: "화성 본원",
    itemCode: "PLT-01-HS",
    itemName: "화성 제1사업장 (정제합성센터)",
    spec: "합성 1라인 / 정제 2라인",
    monthly: [1410, 1445, 1505, 1590, 1575, 1665, 1705, 1675, 1765, 1805, 1870, 1935],
    subItems: [
      { name: "합성 1라인 (에탄올 및 시약 원액)", lot: "LINE-HS-1", monthly: [850, 870, 905, 960, 950, 1005, 1030, 1010, 1065, 1090, 1130, 1170] },
      { name: "정제 2라인 (정밀 증류 및 용제)", lot: "LINE-HS-2", monthly: [560, 575, 600, 630, 625, 660, 675, 665, 700, 715, 740, 765] },
    ]
  },
  {
    id: "PLT-PT",
    category: "평택 공장",
    itemCode: "PLT-02-PT",
    itemName: "평택 제2사업장 (초고순도 전자화학센터)",
    spec: "반도체 황산 클린룸 전용",
    monthly: [810, 830, 875, 915, 915, 965, 995, 980, 1025, 1055, 1095, 1135],
    subItems: [
      { name: "초고순도 PPT 황산 합성 라인", lot: "LINE-PT-1", monthly: [530, 545, 575, 600, 600, 635, 655, 645, 675, 695, 720, 750] },
      { name: "자동 클린 IBC 충진/포장 라인", lot: "LINE-PT-2", monthly: [280, 285, 300, 315, 315, 330, 340, 335, 350, 360, 375, 385] },
    ]
  },
  {
    id: "PLT-AS",
    category: "안산 R&D",
    itemCode: "PLT-03-AS",
    itemName: "안산 중앙연구소 파일럿 플랜트",
    spec: "신소재 합성 / LIMS 시험실",
    monthly: [190, 185, 185, 175, 180, 170, 165, 160, 160, 155, 145, 130],
    subItems: [
      { name: "고분자 폴리머 파일럿 라인", lot: "LINE-AS-RD", monthly: [140, 135, 135, 125, 130, 120, 115, 110, 110, 105, 95, 80] },
      { name: "QC 정밀 크로마토그래피 분석실", lot: "LINE-AS-QC", monthly: [50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50] },
    ]
  }
];

// 2. 기존 실험실(lab) 시약/품질 큐브 데이터
const LAB_INITIAL_DATA: OlapRow[] = [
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
  // 큐브 모드: 기본값을 신규 추가된 '제조 원가 피벗(COST)'으로 설정
  const [currentCube, setCurrentCube] = useState<CubeType>("COST");
  const [selectedYear, setSelectedYear] = useState("2026");
  const [selectedDimension, setSelectedDimension] = useState("COST_ELEMENT");
  const [selectedMetric, setSelectedMetric] = useState<"SUM" | "AVG" | "COUNT">("SUM");
  const [searchKeyword, setSearchKeyword] = useState("");
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(new Set(["COST-MAT", "OLAP-001"]));
  const [isRefreshing, setIsRefreshing] = useState(false);

  // 큐브 변경 핸들러
  const handleCubeChange = (cube: CubeType) => {
    setCurrentCube(cube);
    if (cube === "COST") {
      setSelectedDimension("COST_ELEMENT");
      setExpandedRowIds(new Set(["COST-MAT"]));
    } else {
      setSelectedDimension("LAB_CATEGORY");
      setExpandedRowIds(new Set(["OLAP-001"]));
    }
  };

  // 선택된 큐브 및 차원에 따른 원본 데이터셋 선택
  const activeRawData = useMemo(() => {
    if (currentCube === "COST") {
      if (selectedDimension === "COST_PRODUCT") return COST_PIVOT_DATA_BY_PRODUCT;
      if (selectedDimension === "COST_PLANT") return COST_PIVOT_DATA_BY_PLANT;
      return COST_PIVOT_DATA_BY_ELEMENT;
    } else {
      return LAB_INITIAL_DATA;
    }
  }, [currentCube, selectedDimension]);

  // 연도별 가중치 배율 (2026=1.0, 2025=0.92, 2024=0.85)
  const yearMultiplier = useMemo(() => {
    if (selectedYear === "2025") return 0.92;
    if (selectedYear === "2024") return 0.85;
    return 1.0;
  }, [selectedYear]);

  // 연도 배율이 적용된 데이터
  const processedData = useMemo(() => {
    return activeRawData.map(row => ({
      ...row,
      monthly: row.monthly.map(val => Math.round(val * yearMultiplier)),
      subItems: row.subItems?.map(sub => ({
        ...sub,
        monthly: sub.monthly.map(val => Math.round(val * yearMultiplier))
      }))
    }));
  }, [activeRawData, yearMultiplier]);

  // 검색 필터링
  const filteredData = useMemo(() => {
    return processedData.filter(row => {
      if (!searchKeyword) return true;
      const kw = searchKeyword.toLowerCase();
      return (
        row.itemName.toLowerCase().includes(kw) ||
        row.category.toLowerCase().includes(kw) ||
        row.itemCode.toLowerCase().includes(kw) ||
        row.spec.toLowerCase().includes(kw) ||
        row.subItems?.some(s => s.name.toLowerCase().includes(kw))
      );
    });
  }, [processedData, searchKeyword]);

  // 전체 확장 / 전체 접기 토글
  const allRowIds = useMemo(() => filteredData.map(r => r.id), [filteredData]);
  const isAllExpanded = allRowIds.length > 0 && allRowIds.every(id => expandedRowIds.has(id));

  const toggleAllRows = () => {
    if (isAllExpanded) {
      setExpandedRowIds(new Set());
    } else {
      setExpandedRowIds(new Set(allRowIds));
    }
  };

  const toggleRow = (id: string) => {
    setExpandedRowIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // 연간 합계 및 집계 방식 계산
  const totals = useMemo(() => {
    const monthlySum = Array(12).fill(0);
    filteredData.forEach(r => {
      r.monthly.forEach((val, idx) => {
        monthlySum[idx] += val;
      });
    });

    const grandTotal = monthlySum.reduce((acc, cur) => acc + cur, 0);

    // 평균 집계일 경우
    const displayedMonthly = monthlySum.map(val => {
      if (selectedMetric === "AVG") {
        return filteredData.length > 0 ? Math.round(val / filteredData.length) : 0;
      }
      if (selectedMetric === "COUNT") {
        return filteredData.length;
      }
      return val;
    });

    const displayedGrandTotal = selectedMetric === "AVG" 
      ? (filteredData.length > 0 ? Math.round(grandTotal / filteredData.length / 12) : 0)
      : selectedMetric === "COUNT" 
      ? filteredData.length
      : grandTotal;

    return { monthlySum, grandTotal, displayedMonthly, displayedGrandTotal };
  }, [filteredData, selectedMetric]);

  // 행별 표시 값 계산 함수 (합계/평균/건수)
  const getDisplayValue = (monthly: number[], idx: number) => {
    if (selectedMetric === "COUNT") return 1;
    return monthly[idx];
  };

  const getDisplayRowTotal = (monthly: number[]) => {
    const sum = monthly.reduce((a, b) => a + b, 0);
    if (selectedMetric === "AVG") return Math.round(sum / 12);
    if (selectedMetric === "COUNT") return monthly.length;
    return sum;
  };

  // 새로고침 핸들러
  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      setIsRefreshing(false);
    }, 400);
  };

  // CSV 엑셀 다운로드 핸들러
  const handleDownloadExcel = () => {
    const title = currentCube === "COST" ? "제조원가_피벗분석" : "실험실_OLAP_분석";
    const header = ["트리구분", "분류/항목명", "코드", "규격/설명", ...Array.from({ length: 12 }, (_, i) => `${i + 1}월`), "연간누계"];
    
    const rows: string[][] = [];
    filteredData.forEach(row => {
      const rowTotal = row.monthly.reduce((a, b) => a + b, 0);
      rows.push([
        "상위",
        `"${row.itemName.replace(/"/g, '""')}"`,
        row.itemCode,
        `"${row.spec.replace(/"/g, '""')}"`,
        ...row.monthly.map(v => v.toString()),
        rowTotal.toString()
      ]);

      if (row.subItems) {
        row.subItems.forEach(sub => {
          const subTotal = sub.monthly.reduce((a, b) => a + b, 0);
          rows.push([
            "└ 하위세부",
            `"  └ ${sub.name.replace(/"/g, '""')}"`,
            "-",
            `"${sub.lot}"`,
            ...sub.monthly.map(v => v.toString()),
            subTotal.toString()
          ]);
        });
      }
    });

    // 전체 합계 행
    rows.push([
      "합계",
      `"전체 합계 (총 ${filteredData.length}건)"`,
      "-",
      "-",
      ...totals.monthlySum.map(v => v.toString()),
      totals.grandTotal.toString()
    ]);

    const csvContent = "\uFEFF" + [header.join(","), ...rows.map(r => r.join(","))].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${title}_${selectedYear}년_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="h-full flex flex-col bg-[#f8fafc] text-gray-800 text-xs select-none">
      {/* 1. 상단 타이틀 및 모듈 뱃지 & 큐브 스위처 */}
      <div className="px-5 py-3 bg-white border-b border-gray-200 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg border transition-colors ${
            currentCube === "COST" 
              ? "bg-amber-500/10 text-amber-700 border-amber-500/20" 
              : "bg-cyan-500/10 text-cyan-600 border-cyan-500/20"
          }`}>
            {currentCube === "COST" ? <Coins className="size-5" /> : <BarChart3 className="size-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-gray-900 tracking-tight">
                {currentCube === "COST" 
                  ? "제조 원가 피벗 분석 (Manufacturing Cost Pivot)" 
                  : "OLAP 다차원 분석 테스트 (OLAP TEST)"}
              </h2>
              {currentCube === "COST" ? (
                <span className="bg-amber-50 text-amber-800 font-bold px-2 py-0.5 rounded text-[10px] border border-amber-200 flex items-center gap-1">
                  <Factory className="size-3 text-amber-600 inline" />
                  원가 (cost) 모듈
                </span>
              ) : (
                <span className="bg-cyan-50 text-cyan-700 font-bold px-2 py-0.5 rounded text-[10px] border border-cyan-200 flex items-center gap-1">
                  <Microscope className="size-3 text-cyan-600 inline" />
                  실험실 (lab) 모듈
                </span>
              )}
              <span className="bg-purple-50 text-purple-700 font-mono px-2 py-0.5 rounded text-[10px] border border-purple-200">
                {currentCube === "COST" ? "COST_PIVOT" : "OLAP_TEST"}
              </span>
            </div>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {currentCube === "COST"
                ? "제조원가 4대 비목(재료비/노무비/경비/외주비) 및 제품·공정별 다차원 실시간 피벗·드릴다운 (금액 단위: 백만 원)"
                : "다차원 데이터 큐브(제품군/라인/기간) 실시간 피벗 분석 및 드릴다운 시트"}
            </p>
          </div>
        </div>

        {/* 우측 큐브 선택 탭 & 액션 버튼 */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* 다차원 분석 큐브 전환 세그먼트 버튼 */}
          <div className="flex items-center bg-gray-100 p-0.5 rounded-lg border border-gray-200">
            <button
              type="button"
              onClick={() => handleCubeChange("COST")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold text-xs transition-all cursor-pointer ${
                currentCube === "COST"
                  ? "bg-white text-amber-800 shadow-xs border border-amber-300/40"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <Coins className="size-3.5 text-amber-600" />
              <span>제조 원가 피벗</span>
              <span className="bg-amber-100 text-amber-800 text-[10px] px-1.5 py-0.2 rounded-full font-mono">NEW</span>
            </button>
            <button
              type="button"
              onClick={() => handleCubeChange("LAB")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium text-xs transition-all cursor-pointer ${
                currentCube === "LAB"
                  ? "bg-white text-cyan-700 shadow-xs border border-cyan-300/40 font-bold"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <Microscope className="size-3.5 text-cyan-600" />
              <span>실험실 시약 큐브</span>
            </button>
          </div>

          <div className="h-5 w-px bg-gray-200 mx-0.5" />

          {/* 새로고침 버튼 */}
          <button 
            type="button"
            onClick={handleRefresh}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white hover:bg-gray-50 text-gray-700 border border-gray-300 font-medium text-xs shadow-2xs transition-colors cursor-pointer"
          >
            <RotateCw className={`size-3.5 ${isRefreshing ? "animate-spin text-cyan-600" : ""}`} />
            새로고침
          </button>

          {/* 엑셀 다운로드 버튼 */}
          <button 
            type="button"
            onClick={handleDownloadExcel}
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
              className="h-8 rounded border border-gray-300 bg-white px-2.5 font-bold text-gray-800 focus:outline-none focus:border-cyan-500 shadow-2xs"
            >
              <option value="2026">2026년 (계획/실적)</option>
              <option value="2025">2025년 (전년 동기)</option>
              <option value="2024">2024년 (과거 실적)</option>
            </select>
          </div>

          {/* 분석 차원 선택기 (현재 큐브에 따라 옵션 동적 변환) */}
          <div className="flex items-center gap-1.5">
            <span className="text-gray-500 font-medium flex items-center gap-1">
              <Layers className="size-3.5 text-gray-400" />
              주 분석 차원:
            </span>
            <select
              value={selectedDimension}
              onChange={(e) => setSelectedDimension(e.target.value)}
              className={`h-8 rounded border bg-white px-2.5 font-medium text-gray-800 focus:outline-none shadow-2xs ${
                currentCube === "COST" ? "border-amber-300 font-bold text-amber-900" : "border-gray-300"
              }`}
            >
              {currentCube === "COST" ? (
                <>
                  <option value="COST_ELEMENT">비목별 (재료비 / 노무비 / 제조경비 / 외주비)</option>
                  <option value="COST_PRODUCT">제품군별 제조원가 (품목별 원가구조)</option>
                  <option value="COST_PLANT">사업장 / 제조공장별 원가 (화성/평택/안산)</option>
                </>
              ) : (
                <>
                  <option value="LAB_CATEGORY">분류별 / 제품군</option>
                  <option value="LAB_LINE">제조라인 / 공정별</option>
                  <option value="LAB_LOT">LOT / 배치별</option>
                </>
              )}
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
                  className={`px-2.5 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                    selectedMetric === m 
                      ? currentCube === "COST" 
                        ? "bg-white text-amber-800 shadow-2xs" 
                        : "bg-white text-cyan-700 shadow-2xs" 
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  {m === "SUM" ? "합계" : m === "AVG" ? "평균" : "건수"}
                </button>
              ))}
            </div>
          </div>

          {/* 전체 펼침/접기 버튼 */}
          <button
            type="button"
            onClick={toggleAllRows}
            className="flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-600 text-[11px] font-medium transition-colors cursor-pointer"
          >
            <ChevronsUpDown className="size-3" />
            <span>{isAllExpanded ? "전체 접기" : "전체 펼치기"}</span>
          </button>
        </div>

        {/* 검색창 */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder={currentCube === "COST" ? "비목명, 코드, 항목 검색..." : "품목명, 코드, 분류 검색..."}
              className="w-60 h-8 rounded border border-gray-300 bg-white pl-8 pr-2.5 text-xs focus:outline-none focus:border-cyan-500 shadow-2xs"
            />
            <Filter className="size-3.5 text-gray-400 absolute left-2.5 top-2.5" />
          </div>
        </div>
      </div>

      {/* 3. 제조원가 핵심 요약 위젯 바 (COST 모드일 때만 표시) */}
      {currentCube === "COST" && (
        <div className="px-5 py-2 bg-amber-50/50 border-b border-amber-200/60 flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-4 text-gray-700">
            <div className="flex items-center gap-1.5 font-bold text-amber-900">
              <Coins className="size-3.5 text-amber-600" />
              <span>{selectedYear}년 총 제조원가:</span>
              <span className="text-sm font-mono text-amber-800 underline decoration-amber-300 underline-offset-2">
                {totals.displayedGrandTotal.toLocaleString()} 백만 원
              </span>
            </div>
            <div className="hidden md:flex items-center gap-3 text-[11px] text-gray-600">
              <span className="flex items-center gap-1">
                <span className="size-2 rounded-full bg-blue-500" /> 재료비 약 58%
              </span>
              <span className="flex items-center gap-1">
                <span className="size-2 rounded-full bg-emerald-500" /> 노무비 약 21%
              </span>
              <span className="flex items-center gap-1">
                <span className="size-2 rounded-full bg-amber-500" /> 제조경비 약 17%
              </span>
              <span className="flex items-center gap-1">
                <span className="size-2 rounded-full bg-purple-500" /> 외주가공비 약 4%
              </span>
            </div>
          </div>
          <div className="text-[11px] text-amber-800/80 font-medium">
            * 각 행을 클릭하면 하위 세부 비목 및 배치별 원가가 실시간 드릴다운됩니다.
          </div>
        </div>
      )}

      {/* 4. 메인 피벗 그리드 영역 */}
      <div className="flex-1 overflow-auto p-5">
        <div className="bg-white rounded-lg border border-gray-200 shadow-xs overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100/90 border-b border-gray-200 text-gray-700 font-semibold select-none">
                <th className="py-2.5 px-3 w-10 text-center">트리</th>
                <th className="py-2.5 px-3 min-w-[200px]">
                  {currentCube === "COST" ? "원가 비목 / 분석 대상명" : "분류 / 품목명"}
                </th>
                <th className="py-2.5 px-3 w-28">코드</th>
                <th className="py-2.5 px-3 w-36">
                  {currentCube === "COST" ? "비목 세부 / 설명" : "규격 / 배치"}
                </th>
                {Array.from({ length: 12 }, (_, i) => (
                  <th key={i} className="py-2.5 px-2 text-right w-16 font-mono text-[11px]">
                    {i + 1}월
                  </th>
                ))}
                <th className={`py-2.5 px-3 text-right w-28 font-bold ${
                  currentCube === "COST" ? "bg-amber-100/60 text-amber-950" : "bg-gray-200/60 text-gray-900"
                }`}>
                  {selectedMetric === "AVG" ? "월평균" : selectedMetric === "COUNT" ? "월별 건수" : "연간 누계"}
                </th>
                {currentCube === "COST" && (
                  <th className="py-2.5 px-3 text-center w-20 bg-amber-50/80 font-semibold text-amber-900">
                    비중(%)
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredData.map((row) => {
                const isExpanded = expandedRowIds.has(row.id);
                const rowTotal = getDisplayRowTotal(row.monthly);
                const sharePercent = totals.grandTotal > 0 
                  ? ((row.monthly.reduce((a, b) => a + b, 0) / totals.grandTotal) * 100).toFixed(1)
                  : "0.0";

                return (
                  <Fragment key={row.id}>
                    {/* 상위 행 */}
                    <tr 
                      onClick={() => toggleRow(row.id)}
                      className={`cursor-pointer font-medium transition-colors ${
                        currentCube === "COST" 
                          ? isExpanded ? "bg-amber-50/40 hover:bg-amber-50/70" : "hover:bg-amber-50/30"
                          : isExpanded ? "bg-cyan-50/40 hover:bg-cyan-50/70" : "hover:bg-cyan-50/30"
                      } text-gray-800`}
                    >
                      <td className="py-2.5 px-3 text-center text-gray-400">
                        {isExpanded ? (
                          <ChevronDown className={`size-4 inline ${currentCube === "COST" ? "text-amber-700" : "text-cyan-600"}`} />
                        ) : (
                          <ChevronRight className="size-4 inline" />
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-gray-900 flex items-center gap-1.5">
                        <span className={`size-2 rounded-full inline-block ${
                          currentCube === "COST" ? "bg-amber-500" : "bg-cyan-500"
                        }`} />
                        <span className="hover:underline">{row.itemName}</span>
                        <span className="text-[10px] text-gray-400 font-normal">({row.category})</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-gray-500 text-[11px]">{row.itemCode}</td>
                      <td className="py-2.5 px-3 text-gray-600 truncate max-w-[140px]">{row.spec}</td>
                      {row.monthly.map((_, idx) => (
                        <td key={idx} className="py-2.5 px-2 text-right font-mono text-gray-800">
                          {getDisplayValue(row.monthly, idx).toLocaleString()}
                        </td>
                      ))}
                      <td className={`py-2.5 px-3 text-right font-mono font-bold ${
                        currentCube === "COST" ? "text-amber-900 bg-amber-50/60" : "text-cyan-800 bg-cyan-50/30"
                      }`}>
                        {rowTotal.toLocaleString()}
                      </td>
                      {currentCube === "COST" && (
                        <td className="py-2.5 px-3 text-center font-mono font-semibold text-gray-600 bg-amber-50/30">
                          <span className="inline-block px-1.5 py-0.5 rounded bg-white border border-amber-200 text-amber-900 text-[10px]">
                            {sharePercent}%
                          </span>
                        </td>
                      )}
                    </tr>

                    {/* 드릴다운 하위 행 */}
                    {isExpanded && row.subItems && row.subItems.map((sub, sIdx) => {
                      const subTotal = getDisplayRowTotal(sub.monthly);
                      const subShare = row.monthly.reduce((a, b) => a + b, 0) > 0
                        ? ((sub.monthly.reduce((a, b) => a + b, 0) / row.monthly.reduce((a, b) => a + b, 0)) * 100).toFixed(1)
                        : "0.0";

                      return (
                        <tr key={sIdx} className="bg-gray-50/70 text-gray-600 text-[11px] border-b border-gray-100 hover:bg-gray-100/50">
                          <td></td>
                          <td className="py-2 px-3 pl-8 text-gray-700 flex items-center gap-1.5">
                            <span className="text-gray-400">└</span>
                            <span className="font-medium">{sub.name}</span>
                          </td>
                          <td className="py-2 px-3 font-mono text-gray-400 text-[10px]">-</td>
                          <td className="py-2 px-3 font-mono text-gray-500 text-[11px]">{sub.lot}</td>
                          {sub.monthly.map((_, mIdx) => (
                            <td key={mIdx} className="py-2 px-2 text-right font-mono text-gray-600">
                              {getDisplayValue(sub.monthly, mIdx).toLocaleString()}
                            </td>
                          ))}
                          <td className="py-2 px-3 text-right font-mono font-semibold text-gray-700 bg-gray-100/60">
                            {subTotal.toLocaleString()}
                          </td>
                          {currentCube === "COST" && (
                            <td className="py-2 px-3 text-center font-mono text-[10px] text-gray-400">
                              ({subShare}%)
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })}

              {/* 합계 행 */}
              <tr className={`font-bold border-t-2 ${
                currentCube === "COST" 
                  ? "bg-amber-100/70 text-amber-950 border-amber-300" 
                  : "bg-gray-100 text-gray-900 border-gray-300"
              }`}>
                <td></td>
                <td className="py-3 px-3" colSpan={3}>
                  <div className="flex items-center gap-2">
                    <span>전체 항목 합계 (총 {filteredData.length}건)</span>
                    {currentCube === "COST" && (
                      <span className="text-[11px] font-normal text-amber-800">
                        [단위: 백만 원, KRW Millions]
                      </span>
                    )}
                  </div>
                </td>
                {totals.displayedMonthly.map((val, idx) => (
                  <td key={idx} className="py-3 px-2 text-right font-mono">
                    {val.toLocaleString()}
                  </td>
                ))}
                <td className={`py-3 px-3 text-right font-mono font-black ${
                  currentCube === "COST" ? "text-amber-950 bg-amber-200/70" : "text-cyan-900 bg-cyan-100/50"
                }`}>
                  {totals.displayedGrandTotal.toLocaleString()}
                </td>
                {currentCube === "COST" && (
                  <td className="py-3 px-3 text-center font-mono font-bold text-amber-900 bg-amber-200/50">
                    100.0%
                  </td>
                )}
              </tr>
            </tbody>
          </table>
        </div>

        {/* 5. 하단 협업 아키텍처 가이드 풋터 */}
        <div className="mt-4 p-3 rounded-lg bg-white border border-gray-200 flex items-center justify-between text-[11px] text-gray-500">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-emerald-600" />
            <span>
              본 화면은 <strong>{currentCube === "COST" ? "원가 (cost)" : "실험실 (lab)"}</strong> 표준 모듈 디렉터리(
              <code>src/components/erp/screens/lab/olap-test-screen.tsx</code>)에 배치되어 다차원 OLAP 엔진으로 구동 중입니다.
            </span>
          </div>
          <span className="font-mono text-gray-400">Next.js App Router & DuksanBI OLAP Engine</span>
        </div>
      </div>
    </div>
  );
}
