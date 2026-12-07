import { requirePageMenuPermission } from "@/lib/rbac-server";
import { FinancialPositionForm } from "./financial-position-form";

export const metadata = {
  title: "DUKSAN Portal-재무상태표 입력",
};

export default async function FinancialPositionInputPage() {
  await requirePageMenuPermission(
    ["SIDE_SUB_FINANCIAL_POSITION_INPUT", "P_FIN_POS_02"],
    { allowedPaths: ["/user-dashboard/settlement/financial-position-input"] }
  );

  return (
    <div className="max-w-[1400px] mx-auto h-full flex flex-col">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">재무상태표 입력</h1>
          <p className="text-sm text-gray-500 mt-1">12개월 치 재무 데이터를 엑셀처럼 빠르게 일괄 입력하세요.</p>
        </div>
      </div>

      <div className="flex-1 min-h-0">
        <FinancialPositionForm />
      </div>
    </div>
  );
}
