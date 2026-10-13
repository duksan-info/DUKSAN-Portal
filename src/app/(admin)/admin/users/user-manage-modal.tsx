"use client";

import { useState, useTransition } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MoreHorizontal, ShieldOff, KeyRound, Trash2, X, Loader2, ShieldCheck, User, ShieldAlert, Crown } from "lucide-react";
import { updateUserName, toggleUserStatus, resetUserPassword, deleteUser, toggleUserAdminRole } from "@/app/actions/admin-users";
import { showAlert } from "@/components/ui/confirm-modal";

export type UserStatus = "ACTIVE" | "INVITED" | "SUSPENDED" | string;

type UserManageModalProps = {
  userId: string;
  currentName: string;
  status: string;
  role?: string;
  onSuccess?: () => void;
};

export function UserManageModal({ userId, currentName, status, role = "USER", onSuccess }: UserManageModalProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"general" | "security">("general");
  const [name, setName] = useState(currentName);
  const [currentRole, setCurrentRole] = useState(role);
  
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [confirmAction, setConfirmAction] = useState<"suspend" | "resetPassword" | "delete" | "toggleAdmin" | null>(null);

  const handleEditName = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    if (!name.trim()) {
      setError("이름을 입력해주세요.");
      return;
    }
    startTransition(async () => {
      const res = await updateUserName(userId, name);
      if (res.success) {
        setSuccessMsg("이름이 성공적으로 변경되었습니다.");
        onSuccess?.();
        setTimeout(() => setSuccessMsg(""), 3000);
      } else {
        setError(res.error || "오류가 발생했습니다.");
      }
    });
  };

  const handleToggleStatus = () => {
    setError("");
    setSuccessMsg("");
    startTransition(async () => {
      const res = await toggleUserStatus(userId);
      if (res.success) {
        setConfirmAction(null);
        setSuccessMsg("계정 상태가 변경되었습니다.");
        onSuccess?.();
        setTimeout(() => setSuccessMsg(""), 3000);
      } else {
        setError(res.error || "오류가 발생했습니다.");
      }
    });
  };

  const handleResetPassword = () => {
    setError("");
    setSuccessMsg("");
    startTransition(async () => {
      const res = await resetUserPassword(userId);
      if (res.success) {
        setConfirmAction(null);
        showAlert("초기화된 임시 비밀번호가 생성되었습니다.\n해당 임시 비밀번호를 복사하여 사용자에게 전달해 주세요.", {
          title: "비밀번호 초기화 완료",
          variant: "primary",
          copyableText: res.newPassword,
        });
        setSuccessMsg("비밀번호가 성공적으로 초기화되었습니다.");
        onSuccess?.();
        setTimeout(() => setSuccessMsg(""), 3000);
      } else {
        setError(res.error || "오류가 발생했습니다.");
      }
    });
  };

  const handleDelete = () => {
    setError("");
    setSuccessMsg("");
    startTransition(async () => {
      const res = await deleteUser(userId);
      if (res.success) {
        onSuccess?.();
        setIsOpen(false);
      } else {
        setError(res.error || "오류가 발생했습니다.");
      }
    });
  };

  const handleToggleAdminRole = () => {
    setError("");
    setSuccessMsg("");
    const targetRole = currentRole === "ADMIN" ? false : true;
    startTransition(async () => {
      const res = await toggleUserAdminRole(userId, targetRole);
      if (res.success) {
        setConfirmAction(null);
        setCurrentRole(targetRole ? "ADMIN" : "USER");
        setSuccessMsg(targetRole ? "관리자(ADMIN) 권한이 성공적으로 부여되었습니다." : "관리자 권한이 회수되었습니다.");
        onSuccess?.();
        setTimeout(() => setSuccessMsg(""), 3500);
      } else {
        setError(res.error || "오류가 발생했습니다.");
      }
    });
  };

  const isInvited = status === "INVITED";
  const isActive = status === "ACTIVE";

  return (
    <>
      <button
        onClick={() => {
          setIsOpen(true);
          setActiveTab("general");
          setConfirmAction(null);
          setCurrentRole(role);
          setError("");
          setSuccessMsg("");
        }}
        className="inline-grid size-8 place-items-center rounded border border-[var(--line)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
        aria-label="사용자 관리"
        title="사용자 관리"
      >
        <MoreHorizontal className="size-4" />
      </button>

      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="flex flex-col w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-2xl"
            >
              {/* Header & Tabs (Top) */}
              <div className="border-b border-gray-100 bg-gray-50/50 px-6 pt-5 pb-0 flex flex-col">
                <div className="mb-5 flex items-center justify-between">
                  <h3 className="text-lg font-bold text-gray-900">사용자 관리</h3>
                  <button onClick={() => setIsOpen(false)} className="rounded-lg p-2 text-gray-400 hover:bg-gray-200 transition-colors cursor-pointer">
                    <X className="size-5" />
                  </button>
                </div>
                
                <div className="flex gap-4">
                  <button
                    onClick={() => setActiveTab("general")}
                    className={`flex items-center gap-2 pb-3 px-1 text-sm font-semibold transition-colors border-b-2 cursor-pointer ${
                      activeTab === "general" ? "border-indigo-600 text-indigo-700" : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
                    }`}
                  >
                    <User className="size-4" />
                    기본 정보
                  </button>
                  <button
                    onClick={() => setActiveTab("security")}
                    className={`flex items-center gap-2 pb-3 px-1 text-sm font-semibold transition-colors border-b-2 cursor-pointer ${
                      activeTab === "security" ? "border-indigo-600 text-indigo-700" : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
                    }`}
                  >
                    <ShieldAlert className="size-4" />
                    보안 및 계정 관리
                  </button>
                </div>
              </div>

              {/* Content Area (Bottom) */}
              <div className="flex-1 overflow-y-auto p-6 bg-white relative min-h-[320px]">
                {/* Alerts */}
                {error && <div className="mb-6 rounded-lg bg-red-50 p-3 text-sm text-red-600 font-medium">{error}</div>}
                {successMsg && <div className="mb-6 rounded-lg bg-green-50 p-3 text-sm text-green-700 font-medium">{successMsg}</div>}

                {/* Confirm Overlay */}
                <AnimatePresence>
                  {confirmAction && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="absolute inset-0 z-10 flex flex-col justify-center bg-white/95 backdrop-blur-sm p-8 text-center h-full"
                    >
                      <div className="w-full">
                        {confirmAction === "toggleAdmin" && (
                          <>
                            <div className={`mx-auto mb-4 flex size-12 items-center justify-center rounded-full ${currentRole === "ADMIN" ? "bg-amber-100" : "bg-purple-100"}`}>
                              <Crown className={`size-6 ${currentRole === "ADMIN" ? "text-amber-600" : "text-purple-600"}`} />
                            </div>
                            <h3 className="mb-2 text-lg font-bold text-gray-900">
                              {currentRole === "ADMIN" ? "관리자 권한을 회수하시겠습니까?" : "관리자(ADMIN) 권한을 부여하시겠습니까?"}
                            </h3>
                            <p className="mb-6 text-sm text-gray-500">
                              {currentRole === "ADMIN"
                                ? "일반 사용자(USER)로 전환되며 포트 3001 관리자 콘솔 접근이 즉시 차단됩니다."
                                : "해당 사용자에게 포트 3001 관리자 콘솔 로그인 및 권한 설정, 사이트 관리 권한이 부여됩니다."}
                            </p>
                            <div className="flex justify-center gap-3">
                              <button onClick={() => setConfirmAction(null)} className="rounded-lg border px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 cursor-pointer">취소</button>
                              <button
                                onClick={handleToggleAdminRole}
                                disabled={isPending}
                                className={`flex items-center gap-2 rounded-lg px-6 py-2 text-sm font-semibold text-white cursor-pointer ${
                                  currentRole === "ADMIN" ? "bg-amber-600 hover:bg-amber-700" : "bg-purple-600 hover:bg-purple-700"
                                }`}
                              >
                                {isPending && <Loader2 className="size-4 animate-spin" />} {currentRole === "ADMIN" ? "권한 회수하기" : "관리자 권한 부여하기"}
                              </button>
                            </div>
                          </>
                        )}

                        {confirmAction === "suspend" && (
                          <>
                            <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-orange-100">
                              {isActive ? <ShieldOff className="size-6 text-orange-600" /> : <ShieldCheck className="size-6 text-green-600" />}
                            </div>
                            <h3 className="mb-2 text-lg font-bold text-gray-900">{isActive ? "계정을 정지하시겠습니까?" : "계정을 다시 활성화하시겠습니까?"}</h3>
                            <p className="mb-6 text-sm text-gray-500">
                              {isActive ? "정지된 사용자는 시스템에 접속할 수 없습니다." : "활성화된 사용자는 다시 시스템을 이용할 수 있습니다."}
                            </p>
                            <div className="flex justify-center gap-3">
                              <button onClick={() => setConfirmAction(null)} className="rounded-lg border px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">취소</button>
                              <button onClick={handleToggleStatus} disabled={isPending} className="flex items-center gap-2 rounded-lg bg-gray-900 px-6 py-2 text-sm font-semibold text-white">
                                {isPending && <Loader2 className="size-4 animate-spin" />} {isActive ? "정지하기" : "활성화하기"}
                              </button>
                            </div>
                          </>
                        )}

                        {confirmAction === "resetPassword" && (
                          <>
                            <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-amber-100">
                              <KeyRound className="size-6 text-amber-600" />
                            </div>
                            <h3 className="mb-2 text-lg font-bold text-gray-900">비밀번호를 초기화하시겠습니까?</h3>
                            <p className="mb-6 text-sm text-gray-500">
                              사용자의 비밀번호가 즉시 강제 변경됩니다. 기존 비밀번호로는 더 이상 로그인할 수 없습니다.
                            </p>
                            <div className="flex justify-center gap-3">
                              <button onClick={() => setConfirmAction(null)} className="rounded-lg border px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">취소</button>
                              <button onClick={handleResetPassword} disabled={isPending} className="flex items-center gap-2 rounded-lg bg-amber-600 px-6 py-2 text-sm font-semibold text-white">
                                {isPending && <Loader2 className="size-4 animate-spin" />} 초기화 진행
                              </button>
                            </div>
                          </>
                        )}

                        {confirmAction === "delete" && (
                          <>
                            <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-red-100">
                              <Trash2 className="size-6 text-red-600" />
                            </div>
                            <h3 className="mb-2 text-lg font-bold text-gray-900">정말로 계정을 영구 삭제하시겠습니까?</h3>
                            <p className="mb-6 text-sm text-red-500">
                              이 작업은 되돌릴 수 없으며 사용자와 관련된 모든 권한 정보가 함께 삭제됩니다.
                            </p>
                            <div className="flex justify-center gap-3">
                              <button onClick={() => setConfirmAction(null)} className="rounded-lg border px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">취소</button>
                              <button onClick={handleDelete} disabled={isPending} className="flex items-center gap-2 rounded-lg bg-red-600 px-6 py-2 text-sm font-semibold text-white hover:bg-red-700">
                                {isPending && <Loader2 className="size-4 animate-spin" />} 영구 삭제
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Tab: General */}
                {activeTab === "general" && (
                  <motion.div initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                    <div>
                      <h4 className="text-base font-bold text-gray-900">기본 정보</h4>
                      <p className="text-sm text-gray-500 mt-1">사용자의 식별 정보를 변경합니다.</p>
                    </div>
                    
                    <form onSubmit={handleEditName} className="space-y-4">
                      <div className="space-y-2">
                        <label htmlFor="name-input" className="text-sm font-semibold text-gray-700">사용자 이름</label>
                        <input
                          id="name-input"
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className="w-full rounded-lg border border-gray-300 px-4 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isPending}
                        className="flex items-center gap-2 rounded-lg bg-indigo-600 px-6 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {isPending && <Loader2 className="size-4 animate-spin" />}
                        이름 저장
                      </button>
                    </form>
                  </motion.div>
                )}

                {/* Tab: Security */}
                {activeTab === "security" && (
                  <motion.div initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                    <div>
                      <h4 className="text-base font-bold text-gray-900">보안 및 계정 관리</h4>
                      <p className="text-sm text-gray-500 mt-1">계정 접속 상태와 보안 정보를 관리합니다.</p>
                    </div>

                    <div className="space-y-4">
                      {/* Admin Role Action Card */}
                      <div className={`flex flex-col sm:flex-row sm:items-center justify-between rounded-xl border p-4 gap-4 transition-all ${
                        currentRole === "ADMIN"
                          ? "border-amber-300 bg-amber-50/70 shadow-xs"
                          : "border-gray-200 bg-gray-50/80"
                      }`}>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-semibold text-gray-900">시스템 관리자(ADMIN) 권한</p>
                            {currentRole === "ADMIN" ? (
                              <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                <Crown className="size-3" />
                                👑 ADMIN 활성화됨
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium bg-gray-200 text-gray-700">
                                일반 사용자 (USER)
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-gray-500">
                            {currentRole === "ADMIN"
                              ? "포트 3001 관리자 콘솔 접근 및 전체 사용자/권한 관리 권한 보유 중"
                              : "현재 포트 3001 관리자 콘솔 접근이 차단된 일반 ERP 계정입니다."}
                          </p>
                        </div>
                        {userId.toLowerCase() === "admin" ? (
                          <span className="text-xs font-semibold px-3 py-1.5 rounded bg-amber-200/80 text-amber-900 border border-amber-300 whitespace-nowrap">
                            최고 관리자 (고정)
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmAction("toggleAdmin")}
                            disabled={isPending}
                            className={`flex whitespace-nowrap justify-center items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                              currentRole === "ADMIN"
                                ? "border border-amber-300 bg-white text-amber-800 hover:bg-amber-100 shadow-xs"
                                : "bg-purple-600 text-white hover:bg-purple-700 shadow-xs"
                            }`}
                          >
                            <Crown className="size-4" />
                            {currentRole === "ADMIN" ? "관리자 권한 회수" : "👑 관리자 권한 부여"}
                          </button>
                        )}
                      </div>

                      {/* Status Action */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between rounded-xl border border-gray-200 p-4 bg-gray-50 gap-4">
                        <div>
                          <p className="font-semibold text-gray-900">계정 상태 변경</p>
                          <p className="mt-1 text-sm text-gray-500">
                            현재 상태: <span className="font-bold">{status}</span>
                          </p>
                        </div>
                        <button
                          onClick={() => setConfirmAction("suspend")}
                          disabled={isInvited || isPending}
                          className="flex whitespace-nowrap justify-center items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                        >
                          {isActive ? <ShieldOff className="size-4" /> : <ShieldCheck className="size-4" />}
                          {isActive ? "계정 정지" : "계정 활성화"}
                        </button>
                      </div>

                      {/* Reset Password Action */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between rounded-xl border border-gray-200 p-4 bg-gray-50 gap-4">
                        <div>
                          <p className="font-semibold text-gray-900">비밀번호 초기화</p>
                          <p className="mt-1 text-sm text-gray-500">임시 비밀번호를 발급하여 강제 변경</p>
                        </div>
                        <button
                          onClick={() => setConfirmAction("resetPassword")}
                          disabled={isPending}
                          className="flex whitespace-nowrap justify-center items-center gap-2 rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-50 transition-colors"
                        >
                          <KeyRound className="size-4" />
                          비밀번호 초기화
                        </button>
                      </div>

                      {/* Delete Action */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between rounded-xl border border-red-200 p-4 bg-red-50 gap-4">
                        <div>
                          <p className="font-semibold text-red-900">계정 영구 삭제</p>
                          <p className="mt-1 text-sm text-red-700">모든 정보와 권한 삭제 및 복구 불가</p>
                        </div>
                        <button
                          onClick={() => setConfirmAction("delete")}
                          disabled={isPending}
                          className="flex whitespace-nowrap justify-center items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
                        >
                          <Trash2 className="size-4" />
                          계정 삭제
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
