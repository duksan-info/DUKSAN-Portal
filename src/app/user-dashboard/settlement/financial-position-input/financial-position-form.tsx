"use client";

import { useState, useEffect, useTransition } from "react";
import { saveBulkFinancialPositions, type FinancialPositionInput } from "@/app/actions/finance/financial-position";
import { Save, Loader2, Calculator, Calendar, Download } from "lucide-react";

type MonthData = FinancialPositionInput;

export function FinancialPositionForm() {
  const currentYear = new Date().getFullYear().toString();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [isPending, startTransition] = useTransition();
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Initialize 12 months with zeros
  const generateEmptyYear = (year: string): MonthData[] => {
    return Array.from({ length: 12 }, (_, i) => {
      const month = (i + 1).toString().padStart(2, "0");
      return {
        yearMonth: `${year}-${month}`,
        currentAssets: 0,
        nonCurrentAssets: 0,
        currentLiabilities: 0,
        nonCurrentLiabilities: 0,
        capitalStock: 0,
        capitalAdjustment: 0,
        retainedEarnings: 0,
        notes: "",
      };
    });
  };

  const [items, setItems] = useState<MonthData[]>(generateEmptyYear(currentYear));

  const availableYears = Array.from({ length: 5 }, (_, i) => (parseInt(currentYear) - i).toString());

  useEffect(() => {
    async function loadYearData() {
      setIsLoadingData(true);
      setSuccess(false);
      setError(null);
      
      // 세션에 임시 작성 중이던 드래프트가 있는지 우선 확인
      try {
        const savedDraft = sessionStorage.getItem(`draft_financial_position_${selectedYear}`);
        if (savedDraft) {
          const parsed = JSON.parse(savedDraft);
          if (Array.isArray(parsed) && parsed.length === 12) {
            setItems(parsed);
            setIsLoadingData(false);
            return;
          }
        }
      } catch {}

      const { getFinancialPositionsByYear } = await import("@/app/actions/finance/financial-position");
      const res = await getFinancialPositionsByYear(selectedYear);
      
      const newItems = generateEmptyYear(selectedYear);
      
      if (res.success && res.data) {
        res.data.forEach((fetchedItem: any) => {
          const monthIndex = parseInt(fetchedItem.yearMonth.split("-")[1], 10) - 1;
          if (monthIndex >= 0 && monthIndex < 12) {
            newItems[monthIndex] = {
              yearMonth: fetchedItem.yearMonth,
              currentAssets: Number(fetchedItem.currentAssets),
              nonCurrentAssets: Number(fetchedItem.nonCurrentAssets),
              currentLiabilities: Number(fetchedItem.currentLiabilities),
              nonCurrentLiabilities: Number(fetchedItem.nonCurrentLiabilities),
              capitalStock: Number(fetchedItem.capitalStock),
              capitalAdjustment: Number(fetchedItem.capitalAdjustment),
              retainedEarnings: Number(fetchedItem.retainedEarnings),
              notes: fetchedItem.notes || "",
            };
          }
        });
      }
      setItems(newItems);
      setIsLoadingData(false);
    }
    
    loadYearData();
  }, [selectedYear]);

  const handleInputChange = (monthIndex: number, field: keyof MonthData, value: string | number) => {
    const newItems = [...items];
    if (field === "notes") {
      newItems[monthIndex][field] = value as string;
    } else {
      const numValue = value === "" ? 0 : Number(value);
      newItems[monthIndex] = { ...newItems[monthIndex], [field]: numValue };
    }
    setItems(newItems);
    try {
      sessionStorage.setItem(`draft_financial_position_${selectedYear}`, JSON.stringify(newItems));
    } catch {}
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>, startField: keyof MonthData, startMonthIndex: number) => {
    const clipboardData = e.clipboardData.getData("text/plain");
    
    if (!clipboardData || (!clipboardData.includes('\t') && !clipboardData.includes('\n'))) return;

    e.preventDefault();
    
    const rows = clipboardData.split(/\r?\n/).filter(r => r.trim() !== "");
    const editableFields: (keyof MonthData)[] = ["currentAssets", "nonCurrentAssets", "currentLiabilities", "nonCurrentLiabilities", "capitalStock", "retainedEarnings", "capitalAdjustment", "notes"];
    const startRowIdx = editableFields.indexOf(startField);

    if (startRowIdx === -1) return;

    const newItems = [...items];

    rows.forEach((rowStr, rIdx) => {
      const targetFieldIdx = startRowIdx + rIdx;
      if (targetFieldIdx >= editableFields.length) return; // Ignore fields beyond 'notes'
      
      const field = editableFields[targetFieldIdx];

      const cols = rowStr.split("\t");
      cols.forEach((colStr, cIdx) => {
        const targetMonth = startMonthIndex + cIdx;
        if (targetMonth >= 12) return; // Ignore months beyond December

        let value: string | number = colStr.trim();

        if (field !== "notes") {
           value = value.replace(/,/g, "").replace(/[^0-9.-]/g, "");
           value = value === "" ? 0 : Number(value);
           if (isNaN(value)) value = 0;
        }

        newItems[targetMonth] = { ...newItems[targetMonth], [field]: value };
      });
    });

    setItems(newItems);
    try {
      sessionStorage.setItem(`draft_financial_position_${selectedYear}`, JSON.stringify(newItems));
    } catch {}
  };

  const handleDownloadTemplate = () => {
    const BOM = "\uFEFF";
    let csv = BOM + "항목,1월,2월,3월,4월,5월,6월,7월,8월,9월,10월,11월,12월\n";
    const editableLabels = ["유동자산", "비유동자산", "유동부채", "비유동부채", "자본금", "이익잉여금", "자본조정", "비고"];
    editableLabels.forEach(label => {
      const emptyVals = label === "비고" ? ",,,,,,,,,,," : "0,0,0,0,0,0,0,0,0,0,0,0";
      csv += `${label},${emptyVals}\n`;
    });
    
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `재무상태표_가로양식.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    startTransition(async () => {
      const result = await saveBulkFinancialPositions(items);
      if (result.success) {
        setSuccess(true);
        try {
          sessionStorage.removeItem(`draft_financial_position_${selectedYear}`);
        } catch {}
        setTimeout(() => setSuccess(false), 3000);
      } else {
        setError(result.error || "알 수 없는 오류가 발생했습니다.");
      }
    });
  };

  const formatNumber = (num: number) => {
    return new Intl.NumberFormat("ko-KR").format(num);
  };

  // 12 months array
  const months = Array.from({ length: 12 }, (_, i) => i);

  type RowConfig = {
    label: string;
    field: keyof MonthData | "totalAssets" | "totalLiabilities" | "totalEquity" | "validation";
    isCalculated: boolean;
    type?: string;
    color?: string;
    isValidation?: boolean;
  };

  // Field configurations for rows
  const rowsConfig: RowConfig[] = [
    { label: "유동자산 (1)", field: "currentAssets", isCalculated: false, type: "number" },
    { label: "비유동자산 (2)", field: "nonCurrentAssets", isCalculated: false, type: "number" },
    { label: "자산총계", field: "totalAssets", isCalculated: true, color: "text-blue-700 bg-blue-50/20" },
    
    { label: "유동부채 (3)", field: "currentLiabilities", isCalculated: false, type: "number" },
    { label: "비유동부채 (4)", field: "nonCurrentLiabilities", isCalculated: false, type: "number" },
    { label: "부채총계", field: "totalLiabilities", isCalculated: true, color: "text-rose-700 bg-rose-50/20" },
    
    { label: "자본금 (5)", field: "capitalStock", isCalculated: false, type: "number" },
    { label: "이익잉여금 (6)", field: "retainedEarnings", isCalculated: false, type: "number" },
    { label: "자본조정 (7)", field: "capitalAdjustment", isCalculated: false, type: "number" },
    { label: "자본총계", field: "totalEquity", isCalculated: true, color: "text-emerald-700 bg-emerald-50/20" },
    
    { label: "검증결과", field: "validation", isCalculated: true, isValidation: true },
    { label: "비고 (선택 8)", field: "notes", isCalculated: false, type: "text" },
  ];

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col h-full max-h-[85vh]">
      {/* Header */}
      <div className="border-b border-gray-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 sticky top-0 z-20">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-gray-900">재무상태표 일괄 입력</h2>
            <p className="text-xs text-indigo-600 mt-1 font-medium bg-indigo-50 px-2 py-1 inline-block rounded">💡 가로 양식의 엑셀 데이터를 복사하여 손쉽게 붙여넣기 하세요!</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 bg-gray-50 px-3 py-1.5 rounded-lg border border-gray-200">
            <Calendar className="w-4 h-4 text-gray-500" />
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="bg-transparent text-sm font-semibold text-gray-900 outline-none cursor-pointer"
            >
              {availableYears.map(year => (
                <option key={year} value={year}>{year}년</option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="flex items-center space-x-2 px-4 py-2 bg-white hover:bg-gray-50 text-gray-700 text-sm font-medium rounded-lg border border-gray-200 transition-colors shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>양식 다운로드</span>
          </button>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={isPending || isLoadingData}
            className="flex items-center space-x-2 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            {isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>{isPending ? "저장 중..." : "일괄 저장"}</span>
          </button>
        </div>
      </div>

      {/* Alerts */}
      <div className="px-6 pt-4">
        {error && (
          <div className="p-3 bg-red-50 text-red-700 rounded-lg text-sm border border-red-200 font-medium flex items-center gap-2">
            {error}
          </div>
        )}
        {success && (
          <div className="p-3 bg-green-50 text-green-700 rounded-lg text-sm border border-green-200 font-medium flex items-center gap-2">
            {selectedYear}년 데이터가 성공적으로 일괄 저장되었습니다.
          </div>
        )}
      </div>

      {/* Grid Container */}
      <div className="p-6 overflow-auto flex-1">
        {isLoadingData ? (
          <div className="h-64 flex flex-col items-center justify-center space-y-4">
            <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
            <p className="text-gray-500 font-medium">기존 데이터를 불러오는 중입니다...</p>
          </div>
        ) : (
          <div className="min-w-[1200px] border border-gray-200 rounded-xl overflow-hidden pb-4">
            <table className="w-full text-sm text-left table-fixed">
              <thead className="text-xs text-gray-600 bg-gray-50 uppercase font-bold sticky top-0 z-10 shadow-sm border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3 text-center border-r border-gray-200 w-36 bg-gray-100 sticky left-0 z-20">항목</th>
                  {months.map(m => (
                    <th key={m} className="px-4 py-3 text-center border-r border-gray-200 w-28">{m + 1}월</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 bg-white">
                {rowsConfig.map((rowConfig, rIdx) => (
                  <tr key={rowConfig.field} className="hover:bg-indigo-50/30 transition-colors group">
                    <td className={`px-4 py-3 font-bold text-gray-700 bg-gray-50/90 border-r border-gray-200 sticky left-0 z-10 shadow-[1px_0_0_0_#e5e7eb] ${rowConfig.isValidation ? 'bg-gray-100' : ''}`}>
                      {rowConfig.label}
                    </td>
                    
                    {months.map(mIdx => {
                      const item = items[mIdx];
                      
                      const totalAssets = item.currentAssets + item.nonCurrentAssets;
                      const totalLiabilities = item.currentLiabilities + item.nonCurrentLiabilities;
                      const totalEquity = item.capitalStock + item.capitalAdjustment + item.retainedEarnings;
                      
                      if (rowConfig.isValidation) {
                        const isBalanced = totalAssets === (totalLiabilities + totalEquity);
                        const isEmpty = totalAssets === 0 && totalLiabilities === 0 && totalEquity === 0;
                        
                        return (
                          <td key={mIdx} className="px-1 py-2 text-center border-r border-gray-100 bg-gray-50/30">
                            {isEmpty ? (
                              <span className="text-gray-300 text-[11px]">-</span>
                            ) : isBalanced ? (
                              <span className="inline-flex items-center justify-center px-2 py-0.5 rounded text-[11px] font-bold bg-green-100 text-green-700">
                                일치
                              </span>
                            ) : (
                              <div className="flex flex-col items-center gap-1 group/tooltip relative">
                                <span className="inline-flex items-center justify-center px-2 py-0.5 rounded text-[11px] font-bold bg-red-100 text-red-700 cursor-help">
                                  불일치
                                </span>
                                <div className="absolute hidden group-hover/tooltip:block bottom-full mb-1 bg-gray-900 text-white text-[10px] p-2 rounded shadow-lg whitespace-nowrap z-50">
                                  차액: {formatNumber(totalAssets - (totalLiabilities + totalEquity))}원
                                </div>
                              </div>
                            )}
                          </td>
                        );
                      }

                      if (rowConfig.isCalculated) {
                        // Calculate specific read-only values
                        let val = 0;
                        if (rowConfig.field === "totalAssets") val = totalAssets;
                        else if (rowConfig.field === "totalLiabilities") val = totalLiabilities;
                        else if (rowConfig.field === "totalEquity") val = totalEquity;

                        return (
                          <td key={mIdx} className={`px-4 py-3 text-right font-bold tabular-nums border-r border-gray-100 ${rowConfig.color}`}>
                            {formatNumber(val)}
                          </td>
                        );
                      }

                      // Editable input cells
                      return (
                        <td key={mIdx} className="p-1 border-r border-gray-100">
                          <input
                            type={rowConfig.type}
                            value={item[rowConfig.field as keyof MonthData] || (rowConfig.type === "number" ? "" : "")}
                            onChange={(e) => handleInputChange(mIdx, rowConfig.field as keyof MonthData, e.target.value)}
                            onPaste={(e) => handlePaste(e, rowConfig.field as keyof MonthData, mIdx)}
                            className={`w-full h-9 px-2 bg-transparent border border-transparent hover:border-gray-300 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded outline-none transition-all ${
                              rowConfig.type === "number" ? "text-right font-medium" : "text-left text-gray-600"
                            }`}
                            placeholder={rowConfig.type === "number" ? "0" : "메모"}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
