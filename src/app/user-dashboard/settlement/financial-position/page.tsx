import { requirePageMenuPermission } from "@/lib/rbac-server";

export const metadata = {
  title: "DUKSAN Portal-재무상태표 조회",
};

export default async function FinancialPositionPage() {
  await requirePageMenuPermission(
    ["SIDE_SUB_BALANCE_SHEET", "P_FIN_POS_01"],
    { allowedPaths: ["/user-dashboard/settlement/financial-position"] }
  );

  return (
    <div className="max-w-[1400px] mx-auto h-full flex flex-col">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 tracking-tight">재무상태표</h1>
        <p className="text-sm text-gray-500 mt-1">기업의 자산, 부채, 자본 상태를 파악합니다.</p>
      </div>

      <div className="flex-1 min-h-0 bg-white rounded-xl border border-gray-200 shadow-sm flex items-center justify-center">
        <div className="text-center p-8">
          <h2 className="text-xl font-semibold text-gray-800 mb-2">조회 화면 준비 중입니다</h2>
          <p className="text-gray-500 mb-6">
            현재 데이터 입력을 위한 일괄 입력 화면이 우선 제공되고 있습니다.
            <br />
            좌측 메뉴에서 <b>&apos;재무상태표 입력&apos;</b>을 선택해주세요.
          </p>
        </div>
      </div>
    </div>
  );
}
