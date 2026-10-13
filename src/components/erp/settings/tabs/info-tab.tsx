"use client";

import { Info, Sliders } from "lucide-react";

export type BasicInfoTabProps = {
  user?: any;
  userName?: string;
  database?: string;
  databaseName?: string;
  onClose: () => void;
};

export function BasicInfoTab({
  user,
  userName = "사용자",
  database = "default",
  databaseName,
  onClose,
}: BasicInfoTabProps) {
  return (
    <div className="flex flex-col h-full justify-between">
      <div>
        <div className="flex items-start gap-4 mb-6">
          <Info className="size-9 stroke-[1.6] text-[#534685]" />
          <div>
            <h2 className="text-[21px] font-bold text-[#382f63] tracking-tight">기본정보</h2>
            <p className="text-xs text-gray-500 mt-0.5">현재 접속한 사용자 계정 및 시스템 정보입니다.</p>
          </div>
        </div>

        <div className="bg-gray-50 border border-gray-200 rounded p-4 space-y-3 text-xs">
          <div className="flex justify-between py-1 border-b border-gray-200">
            <span className="font-bold text-gray-600">사용자명</span>
            <span className="font-semibold text-gray-900">{userName}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-gray-200">
            <span className="font-bold text-gray-600">이메일</span>
            <span className="font-mono text-gray-900">{user?.email || "redpyh2@gmail.com"}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-gray-200">
            <span className="font-bold text-gray-600">계정 권한</span>
            <span className="inline-flex px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-bold text-[11px]">
              {user?.role || "USER"}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-gray-200">
            <span className="font-bold text-gray-600">데이터베이스 인스턴스</span>
            <span className="font-mono text-gray-800">{databaseName || (database === "db2" ? "보조 DB" : "기본 DB")}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="font-bold text-gray-600">소속 법인 / 사이트</span>
            <span className="font-semibold text-gray-900">Duksan Corporation</span>
          </div>
        </div>
      </div>

      <div className="flex justify-center pt-4 border-t border-gray-100">
        <button
          type="button"
          onClick={onClose}
          className="bg-[#534685] hover:bg-[#43376e] text-white font-bold px-6 py-1.5 text-xs rounded-xs shadow-sm cursor-pointer"
        >
          확인
        </button>
      </div>
    </div>
  );
}

export type VersionInfoTabProps = {
  onClose: () => void;
};

export function VersionInfoTab({ onClose }: VersionInfoTabProps) {
  return (
    <div className="flex flex-col h-full justify-between">
      <div>
        <div className="flex items-start gap-4 mb-6">
          <Sliders className="size-9 stroke-[1.6] text-[#534685]" />
          <div>
            <h2 className="text-[21px] font-bold text-[#382f63] tracking-tight">버전정보</h2>
            <p className="text-xs text-gray-500 mt-0.5">ERP 클라이언트 및 플랫폼 시스템 빌드 정보입니다.</p>
          </div>
        </div>

        <div className="space-y-3 text-xs text-gray-700 bg-gray-50 p-4 rounded border border-gray-200">
          <div className="flex justify-between py-1 border-b border-gray-200">
            <span className="font-bold text-gray-600">소프트웨어 명</span>
            <span className="font-bold text-[#534685]">YHParkSoft ERP Enterprise Platform</span>
          </div>
          <div className="flex justify-between py-1 border-b border-gray-200">
            <span className="font-bold text-gray-600">버전 (Version)</span>
            <span className="font-mono font-bold text-gray-900">v2.4.0 (Build 20261005-SP1)</span>
          </div>
          <div className="flex justify-between py-1 border-b border-gray-200">
            <span className="font-bold text-gray-600">라이선스 만료일</span>
            <span className="font-mono text-gray-800">2029-12-31 (Enterprise Unlimited)</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="font-bold text-gray-600">엔진 프레임워크</span>
            <span className="font-mono text-gray-800">Next.js 15 App Router & Prisma ORM</span>
          </div>
        </div>
      </div>

      <div className="flex justify-center pt-4 border-t border-gray-100">
        <button
          type="button"
          onClick={onClose}
          className="bg-[#534685] hover:bg-[#43376e] text-white font-bold px-6 py-1.5 text-xs rounded-xs shadow-sm cursor-pointer"
        >
          확인
        </button>
      </div>
    </div>
  );
}
