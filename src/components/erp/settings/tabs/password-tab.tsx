"use client";

import { useState, useTransition } from "react";
import { Lock, Eye, EyeOff, Loader2 } from "lucide-react";
import { changePasswordDirect } from "@/app/actions/user-password";

export type PasswordTabProps = {
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
};

export function PasswordTab({ onSuccess, onError }: PasswordTabProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleReset = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      onError("현재 비밀번호를 입력해주세요.");
      return;
    }
    if (!newPassword || newPassword.length < 8) {
      onError("새 비밀번호는 최소 8자 이상이어야 합니다.");
      return;
    }
    if (newPassword !== confirmPassword) {
      onError("새 비밀번호와 확인 비밀번호가 일치하지 않습니다.");
      return;
    }

    startTransition(async () => {
      try {
        const res = await changePasswordDirect({
          currentPassword,
          newPassword,
          confirmPassword,
        });
        if (res.success) {
          onSuccess(res.message || "비밀번호가 성공적으로 변경되었습니다.");
          handleReset();
        } else {
          const errorDetail = res.errors && res.errors.length > 0 ? ` (${res.errors.join(", ")})` : "";
          onError((res.message || "비밀번호 변경에 실패했습니다.") + errorDetail);
        }
      } catch (err: any) {
        onError("서버와 통신 중 오류가 발생했습니다.");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col h-full justify-between">
      <div>
        {/* Header */}
        <div className="flex items-start gap-4 mb-6">
          <div className="p-1 rounded text-purple-700">
            <Lock className="size-9 stroke-[1.6] text-[#534685]" />
          </div>
          <div>
            <h2 className="text-[21px] font-bold text-[#382f63] tracking-tight">비밀번호 관리</h2>
            <p className="text-xs text-gray-500 mt-0.5">계정의 비밀번호를 안전하게 변경할 수 있습니다.</p>
          </div>
        </div>

        {/* Password Form Fields */}
        <div className="space-y-4 text-[13px] text-gray-800 max-w-md mx-auto">
          {/* 현재 비밀번호 */}
          <div>
            <label className="block font-bold text-gray-700 mb-1 text-xs">현재 비밀번호</label>
            <div className="relative">
              <input
                type={showCurrentPw ? "text" : "password"}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="현재 사용 중인 비밀번호"
                required
                className="w-full border border-gray-300 rounded px-3 py-1.5 text-xs text-gray-800 focus:outline-none focus:border-[#534685]"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPw(!showCurrentPw)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                {showCurrentPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </button>
            </div>
          </div>

          {/* 새 비밀번호 */}
          <div>
            <label className="block font-bold text-gray-700 mb-1 text-xs">새 비밀번호</label>
            <div className="relative">
              <input
                type={showNewPw ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="8자리 이상 영문/숫자/특수문자"
                required
                className="w-full border border-gray-300 rounded px-3 py-1.5 text-xs text-gray-800 focus:outline-none focus:border-[#534685]"
              />
              <button
                type="button"
                onClick={() => setShowNewPw(!showNewPw)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                {showNewPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </button>
            </div>
            <p className="text-[11px] text-gray-500 mt-1">
              보안 정책: 8자 이상, 대소문자, 숫자, 특수문자 조합 권장
            </p>
          </div>

          {/* 새 비밀번호 확인 */}
          <div>
            <label className="block font-bold text-gray-700 mb-1 text-xs">새 비밀번호 확인</label>
            <div className="relative">
              <input
                type={showConfirmPw ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="새 비밀번호 다시 입력"
                required
                className={`w-full border rounded px-3 py-1.5 text-xs text-gray-800 focus:outline-none ${
                  confirmPassword && confirmPassword !== newPassword
                    ? "border-rose-400 focus:border-rose-500"
                    : confirmPassword && confirmPassword === newPassword
                    ? "border-emerald-400 focus:border-emerald-500"
                    : "border-gray-300 focus:border-[#534685]"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPw(!showConfirmPw)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                {showConfirmPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </button>
            </div>
            {confirmPassword && (
              <p className={`text-[11px] mt-1 font-semibold ${
                confirmPassword === newPassword ? "text-emerald-600" : "text-rose-600"
              }`}>
                {confirmPassword === newPassword ? "✓ 새 비밀번호가 일치합니다." : "✕ 비밀번호가 일치하지 않습니다."}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Buttons */}
      <div className="flex items-center justify-center gap-2 pt-4 border-t border-gray-100">
        <button
          type="submit"
          disabled={isPending}
          className="bg-[#534685] hover:bg-[#43376e] text-white font-bold px-6 py-1.5 text-xs rounded-xs shadow-sm flex items-center gap-1.5 active:translate-y-px transition-colors cursor-pointer"
        >
          {isPending && <Loader2 className="size-3.5 animate-spin" />}
          <span>비밀번호 변경</span>
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="border border-[#999] bg-gradient-to-b from-[#f9f9fa] to-[#e4e4e7] hover:from-[#f0f0f2] hover:to-[#dadadc] text-gray-800 font-bold px-6 py-1.5 text-xs rounded-xs shadow-xs active:translate-y-px cursor-pointer"
        >
          취소
        </button>
      </div>
    </form>
  );
}
