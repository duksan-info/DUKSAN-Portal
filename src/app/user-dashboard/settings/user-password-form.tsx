"use client";

import { useActionState, useState, useMemo } from "react";
import { Key, Eye, EyeOff, CheckCircle2, XCircle, ShieldCheck, AlertCircle } from "lucide-react";
import { changeUserPassword, type ChangePasswordState } from "@/app/actions/user-password";
import { checkPasswordPolicy } from "@/lib/password-policy";
import type { LoginPolicy } from "@/lib/admin-data";

const initialState: ChangePasswordState = {
  success: false,
  message: "",
};

export function UserPasswordForm({ policy }: { policy: LoginPolicy }) {
  const [state, formAction, isPending] = useActionState(changeUserPassword, initialState);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // 실시간 정책 체크
  const policyCheck = useMemo(() => {
    return checkPasswordPolicy(newPassword, policy);
  }, [newPassword, policy]);

  const isMatching = newPassword.length > 0 && newPassword === confirmPassword;
  const isDifferentFromCurrent = currentPassword.length > 0 && newPassword.length > 0 && currentPassword !== newPassword;
  const canSubmit = currentPassword.length > 0 && policyCheck.isValid && isMatching && isDifferentFromCurrent;

  return (
    <form action={formAction} className="space-y-6">
      {/* 알림 메시지 */}
      {state.message && (
        <div
          className={`rounded-xl border p-4 text-sm flex items-start gap-3 transition-all ${
            state.success
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
              : "border-rose-500/30 bg-rose-500/10 text-rose-400"
          }`}
        >
          {state.success ? (
            <CheckCircle2 className="size-5 shrink-0 text-emerald-400 mt-0.5" />
          ) : (
            <AlertCircle className="size-5 shrink-0 text-rose-400 mt-0.5" />
          )}
          <div className="space-y-1">
            <p className="font-semibold">{state.message}</p>
            {state.errors && state.errors.length > 0 && (
              <ul className="list-disc list-inside text-xs opacity-90 space-y-0.5 mt-1">
                {state.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* 현재 비밀번호 */}
      <div className="space-y-2">
        <label className="text-sm font-semibold text-[var(--foreground)] flex items-center justify-between">
          <span>현재 비밀번호</span>
        </label>
        <div className="relative">
          <input
            type={showCurrent ? "text" : "password"}
            name="currentPassword"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="현재 사용 중인 비밀번호 입력"
            className="w-full h-11 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] px-4 pr-11 text-sm outline-none transition-all focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20"
          />
          <button
            type="button"
            onClick={() => setShowCurrent(!showCurrent)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--foreground)] p-1 rounded-md transition-colors"
            tabIndex={-1}
          >
            {showCurrent ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </div>

      {/* 새 비밀번호 */}
      <div className="space-y-2">
        <label className="text-sm font-semibold text-[var(--foreground)]">
          새 비밀번호
        </label>
        <div className="relative">
          <input
            type={showNew ? "text" : "password"}
            name="newPassword"
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="보안 정책 기준에 맞는 새 비밀번호 입력"
            className="w-full h-11 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] px-4 pr-11 text-sm outline-none transition-all focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20"
          />
          <button
            type="button"
            onClick={() => setShowNew(!showNew)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--foreground)] p-1 rounded-md transition-colors"
            tabIndex={-1}
          >
            {showNew ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </div>

      {/* 실시간 정책 가이드 체크리스트 */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-soft)]/60 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
          <ShieldCheck className="size-4 text-[var(--brand)]" />
          <span>보안 정책 요구사항</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {policyCheck.rules.map((rule) => {
            const hasStarted = newPassword.length > 0;
            return (
              <div
                key={rule.id}
                className={`flex items-center gap-2 text-xs px-2.5 py-1.5 rounded-lg border transition-all ${
                  !hasStarted
                    ? "border-[var(--line)]/50 text-[var(--muted)] bg-transparent"
                    : rule.passed
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400 font-medium"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-400"
                }`}
              >
                {!hasStarted ? (
                  <div className="size-3.5 rounded-full border border-[var(--muted)]/50 shrink-0" />
                ) : rule.passed ? (
                  <CheckCircle2 className="size-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="size-3.5 text-rose-400 shrink-0" />
                )}
                <span className="truncate">{rule.label}</span>
              </div>
            );
          })}
        </div>

        {currentPassword && newPassword && currentPassword === newPassword && (
          <p className="text-xs text-rose-400 flex items-center gap-1.5 mt-2">
            <XCircle className="size-3.5 shrink-0" />
            현재 비밀번호와 동일한 비밀번호는 사용할 수 없습니다.
          </p>
        )}
      </div>

      {/* 새 비밀번호 확인 */}
      <div className="space-y-2">
        <label className="text-sm font-semibold text-[var(--foreground)]">
          새 비밀번호 확인
        </label>
        <div className="relative">
          <input
            type={showConfirm ? "text" : "password"}
            name="confirmPassword"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="새 비밀번호 다시 입력"
            className={`w-full h-11 rounded-xl border bg-[var(--surface-soft)] px-4 pr-11 text-sm outline-none transition-all ${
              confirmPassword.length > 0
                ? isMatching
                  ? "border-emerald-500/60 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  : "border-rose-500/60 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
                : "border-[var(--line)] focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20"
            }`}
          />
          <button
            type="button"
            onClick={() => setShowConfirm(!showConfirm)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--foreground)] p-1 rounded-md transition-colors"
            tabIndex={-1}
          >
            {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>

        {confirmPassword.length > 0 && (
          <p
            className={`text-xs flex items-center gap-1 mt-1 ${
              isMatching ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {isMatching ? (
              <>
                <CheckCircle2 className="size-3.5" />
                비밀번호가 일치합니다.
              </>
            ) : (
              <>
                <XCircle className="size-3.5" />
                비밀번호가 일치하지 않습니다.
              </>
            )}
          </p>
        )}
      </div>

      {/* 제출 버튼 */}
      <div className="pt-2">
        <button
          type="submit"
          disabled={isPending || !canSubmit}
          className="w-full sm:w-auto min-w-44 h-11 px-6 rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-strong)] text-white font-semibold text-sm transition-all shadow-lg shadow-[var(--brand)]/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 hover:-translate-y-0.5 active:translate-y-0"
        >
          {isPending ? (
            <>
              <div className="size-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>변경 적용 중...</span>
            </>
          ) : (
            <>
              <Key className="size-4" />
              <span>비밀번호 변경하기</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
