"use client";

import { useState, useEffect, useTransition } from "react";
import { saveBulkIncomeStatements, type IncomeStatementInput } from "@/app/actions/finance/income-statement";
import { getIncomeStatementsByYear } from "@/app/actions/finance/get-income-statements";
import { Save, Loader2, Calculator, Calendar, Download } from "lucide-react";
import { showConfirm } from "@/components/ui/confirm-modal";

type MonthData = IncomeStatementInput;

export function IncomeStatementForm() {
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
        revenue: 0,
        cogs: 0,
        operatingExpenses: 0,
        nonOperatingIncome: 0,
        nonOperatingExpenses: 0,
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
        const savedDraft = sessionStorage.getItem(`draft_income_statement_${selectedYear}`);
        if (savedDraft) {
          const parsed = JSON.parse(savedDraft);
          if (Array.isArray(parsed) && parsed.length === 12) {
            setItems(parsed);
            setIsLoadingData(false);
            return;
          }
        }
      } catch {}

      const res = await getIncomeStatementsByYear(selectedYear);
      
      const newItems = generateEmptyYear(selectedYear);
      
      if (res.success && res.data) {
        res.data.forEach((fetchedItem: any) => {
          const monthIndex = parseInt(fetchedItem.yearMonth.split("-")[1], 10) - 1;
          if (monthIndex >= 0 && monthIndex < 12) {
            newItems[monthIndex] = {
              yearMonth: fetchedItem.yearMonth,
              revenue: Number(fetchedItem.revenue),
              cogs: Number(fetchedItem.cogs),
              operatingExpenses: Number(fetchedItem.operatingExpenses),
              nonOperatingIncome: Number(fetchedItem.nonOperatingIncome),
              nonOperatingExpenses: Number(fetchedItem.nonOperatingExpenses),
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
      sessionStorage.setItem(`draft_income_statement_${selectedYear}`, JSON.stringify(newItems));
    } catch {}
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>, startField: keyof MonthData, startMonthIndex: number) => {
    const clipboardData = e.clipboardData.getData("text/plain");
    
    if (!clipboardData || (!clipboardData.includes('\t') && !clipboardData.includes('\n'))) return;

    e.preventDefault();
    
    const rows = clipboardData.split(/\r?\n/).filter(r => r.trim() !== "");
    const editableFields: (keyof MonthData)[] = ["revenue", "cogs", "operatingExpenses", "nonOperatingIncome", "nonOperatingExpenses", "notes"];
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
      sessionStorage.setItem(`draft_income_statement_${selectedYear}`, JSON.stringify(newItems));
    } catch {}
  };

  const handleDownloadTemplate = () => {
    const BOM = "\uFEFF";
    let csv = BOM + "항목,1월,2월,3월,4월,5월,6월,7월,8월,9월,10월,11월,12월\n";
    const editableLabels = ["매출액", "매출원가", "판관비", "영업외수익", "영업외비용", "비고"];
    editableLabels.forEach(label => {
      const emptyVals = label === "비고" ? ",,,,,,,,,,," : "0,0,0,0,0,0,0,0,0,0,0,0";
      csv += `${label},${emptyVals}\n`;
    });
    
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `손익계산서_가로양식.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // DB 원본 데이터로 새로고침(임시작성 취소)
  const handleResetToDatabase = async () => {
    const ok = await showConfirm({
      title: "DB 원본 데이터로 새로고침",
      message: "작성 중인 내용을 지우고 저장된 DB 데이터로 새로고침하시겠습니까?",
      confirmText: "새로고침",
      variant: "warning",
    });
    if (!ok) return;
    try {
      sessionStorage.removeItem(`draft_income_statement_${selectedYear}`);
    } catch {}
    setIsLoadingData(true);
    const res = await getIncomeStatementsByYear(selectedYear);
    const newItems = generateEmptyYear(selectedYear);
    if (res.success && res.data) {
      res.data.forEach((fetchedItem: any) => {
        const monthIndex = parseInt(fetchedItem.yearMonth.split("-")[1], 10) - 1;
        if (monthIndex >= 0 && monthIndex < 12) {
          newItems[monthIndex] = {
            yearMonth: fetchedItem.yearMonth,
            revenue: Number(fetchedItem.revenue),
            cogs: Number(fetchedItem.cogs),
            operatingExpenses: Number(fetchedItem.operatingExpenses),
            nonOperatingIncome: Number(fetchedItem.nonOperatingIncome),
            nonOperatingExpenses: Number(fetchedItem.nonOperatingExpenses),
            notes: fetchedItem.notes || "",
          };
        }
      });
    }
    setItems(newItems);
    setIsLoadingData(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    startTransition(async () => {
      const result = await saveBulkIncomeStatements(items);
      if (result.success) {
        setSuccess(true);
        try {
          sessionStorage.removeItem(`draft_income_statement_${selectedYear}`);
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

  // Field configurations for rows
  const rowsConfig = [
    { label: "매출액 (1)", field: "revenue", isCalculated: false, type: "number" },
    { label: "매출원가 (2)", field: "cogs", isCalculated: false, type: "number" },
    { label: "매출총이익", field: "grossProfit", isCalculated: true, color: "text-indigo-700 bg-indigo-50/20" },
    { label: "판관비 (3)", field: "operatingExpenses", isCalculated: false, type: "number" },
    { label: "영업이익", field: "operatingIncome", isCalculated: true, color: "text-emerald-700 bg-emerald-50/20" },
    { label: "영업외수익 (4)", field: "nonOperatingIncome", isCalculated: false, type: "number" },
    { label: "영업외비용 (5)", field: "nonOperatingExpenses", isCalculated: false, type: "number" },
    { label: "당기순이익", field: "netIncome", isCalculated: true, color: "text-amber-700 bg-amber-50/20" },
    { label: "비고 (선택 6)", field: "notes", isCalculated: false, type: "text" },
  ] as const;

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col h-full max-h-[85vh]">
      {/* Header */}
      <div className="border-b border-gray-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 sticky top-0 z-20">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-gray-900">손익계산서 일괄 입력</h2>
            <p className="text-xs text-blue-600 mt-1 font-medium bg-blue-50 px-2 py-1 inline-block rounded">💡 가로 양식의 엑셀 데이터를 복사하여 손쉽게 붙여넣기 하세요!</p>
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
            className="flex items-center space-x-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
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
          <div className="p-3 bg-red-50 text-red-700 rounded-lg text-sm border border-red-200 font-medium">
            {error}
          </div>
        )}
        {success && (
          <div className="p-3 bg-green-50 text-green-700 rounded-lg text-sm border border-green-200 font-medium">
            {selectedYear}년 데이터가 성공적으로 일괄 저장되었습니다.
          </div>
        )}
      </div>

      {/* Grid Container */}
      <div className="p-6 overflow-auto flex-1">
        {isLoadingData ? (
          <div className="h-64 flex flex-col items-center justify-center space-y-4">
            <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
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
                  <tr key={rowConfig.field} className="hover:bg-blue-50/30 transition-colors group">
                    <td className="px-4 py-3 font-bold text-gray-700 bg-gray-50/90 border-r border-gray-200 sticky left-0 z-10 shadow-[1px_0_0_0_#e5e7eb]">
                      {rowConfig.label}
                    </td>
                    
                    {months.map(mIdx => {
                      const item = items[mIdx];
                      
                      if (rowConfig.isCalculated) {
                        // Calculate specific read-only values
                        let val = 0;
                        const grossProfit = item.revenue - item.cogs;
                        const operatingIncome = grossProfit - item.operatingExpenses;
                        const netIncome = operatingIncome + item.nonOperatingIncome - item.nonOperatingExpenses;

                        if (rowConfig.field === "grossProfit") val = grossProfit;
                        else if (rowConfig.field === "operatingIncome") val = operatingIncome;
                        else if (rowConfig.field === "netIncome") val = netIncome;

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
                            className={`w-full h-9 px-2 bg-transparent border border-transparent hover:border-gray-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded outline-none transition-all ${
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
