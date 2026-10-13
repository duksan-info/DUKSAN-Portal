"use client";

import { useState, useEffect, useCallback, useId } from "react";
import { AlertTriangle, AlertCircle, Info, Check, Copy, X } from "lucide-react";

export type DialogVariant = "danger" | "warning" | "primary";
export type DialogType = "confirm" | "alert";

export type DialogOptions = {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: DialogVariant;
  type?: DialogType;
  copyableText?: string;
};

type ActiveDialog = DialogOptions & {
  id: string;
  resolve: (value: boolean) => void;
};

// Global event name
const DIALOG_EVENT = "duksan-global-dialog-event";

/**
 * Enterprise replacement for native window.confirm()
 * Resolves to true if user confirmed, false if cancelled.
 */
export function showConfirm(
  optionsOrMessage: string | DialogOptions
): Promise<boolean> {
  const options: DialogOptions =
    typeof optionsOrMessage === "string"
      ? { message: optionsOrMessage, type: "confirm" }
      : { ...optionsOrMessage, type: "confirm" };

  return new Promise<boolean>((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }
    window.dispatchEvent(
      new CustomEvent(DIALOG_EVENT, {
        detail: { ...options, resolve },
      })
    );
  });
}

/**
 * Enterprise replacement for native window.alert()
 * Resolves when user dismisses the dialog.
 */
export function showAlert(
  message: string,
  options?: Omit<DialogOptions, "message">
): Promise<void> {
  return new Promise<void>((resolve) => {
    if (typeof window === "undefined") {
      resolve();
      return;
    }
    window.dispatchEvent(
      new CustomEvent(DIALOG_EVENT, {
        detail: {
          message,
          ...options,
          type: "alert",
          resolve: () => resolve(),
        },
      })
    );
  });
}

/**
 * Global Dialog Container to be mounted in root layout
 */
export function GlobalConfirmDialog() {
  const [current, setCurrent] = useState<ActiveDialog | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const handleOpen = (e: Event) => {
      const customEvent = e as CustomEvent<DialogOptions & { resolve: (val: boolean) => void }>;
      setCurrent({
        id: Math.random().toString(36).slice(2),
        ...customEvent.detail,
      });
      setCopied(false);
    };

    window.addEventListener(DIALOG_EVENT, handleOpen);
    return () => window.removeEventListener(DIALOG_EVENT, handleOpen);
  }, []);

  const handleClose = useCallback(
    (confirmed: boolean) => {
      if (current) {
        current.resolve(confirmed);
        setCurrent(null);
        setCopied(false);
      }
    },
    [current]
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!current) return;
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose(false);
      } else if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleClose(true);
      }
    },
    [current, handleClose]
  );

  useEffect(() => {
    if (current) {
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }
  }, [current, handleKeyDown]);

  if (!current) return null;

  const isAlert = current.type === "alert";
  const variant = current.variant || (isAlert ? "primary" : "danger");

  const copyToClipboard = () => {
    if (current.copyableText) {
      navigator.clipboard.writeText(current.copyableText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const getVariantStyles = () => {
    switch (variant) {
      case "danger":
        return {
          icon: <AlertTriangle className="size-6 text-rose-600" />,
          iconBg: "bg-rose-100",
          confirmBtn: "bg-rose-600 hover:bg-rose-700 text-white focus:ring-rose-400",
        };
      case "warning":
        return {
          icon: <AlertCircle className="size-6 text-amber-600" />,
          iconBg: "bg-amber-100",
          confirmBtn: "bg-amber-600 hover:bg-amber-700 text-white focus:ring-amber-400",
        };
      case "primary":
      default:
        return {
          icon: <Info className="size-6 text-[#534685]" />,
          iconBg: "bg-purple-100",
          confirmBtn: "bg-[#534685] hover:bg-[#43376e] text-white focus:ring-purple-400",
        };
    }
  };

  const styles = getVariantStyles();

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs select-none animate-in fade-in duration-150"
      onClick={() => handleClose(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md bg-white rounded-lg shadow-2xl border border-gray-200 overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* Top Close Icon */}
        <button
          onClick={() => handleClose(false)}
          className="absolute top-3.5 right-3.5 text-gray-400 hover:text-gray-600 p-1 rounded-sm transition-colors cursor-pointer"
          title="닫기"
        >
          <X className="size-4" />
        </button>

        <div className="p-6">
          <div className="flex items-start gap-4">
            <div className={`p-2.5 rounded-full shrink-0 ${styles.iconBg}`}>
              {styles.icon}
            </div>
            <div className="flex-1 pt-0.5">
              <h3 className="text-base font-bold text-gray-900 leading-6">
                {current.title || (isAlert ? "안내" : "확인")}
              </h3>
              <p className="mt-2 text-[13px] text-gray-600 leading-relaxed whitespace-pre-line">
                {current.message}
              </p>

              {/* Copyable Box (e.g. for Temporary Password) */}
              {current.copyableText && (
                <div className="mt-3 flex items-center justify-between bg-gray-50 border border-gray-200 rounded px-3 py-2">
                  <span className="font-mono font-bold text-gray-800 text-sm tracking-wide select-all">
                    {current.copyableText}
                  </span>
                  <button
                    type="button"
                    onClick={copyToClipboard}
                    className="flex items-center gap-1 text-xs text-[#534685] hover:text-[#382f63] font-semibold px-2 py-1 rounded bg-white border border-gray-300 shadow-2xs cursor-pointer active:translate-y-px transition-all"
                  >
                    {copied ? (
                      <>
                        <Check className="size-3.5 text-emerald-600" />
                        <span className="text-emerald-600 font-bold">복사됨</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" />
                        <span>복사</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="bg-gray-50 px-6 py-3.5 flex justify-end gap-2 border-t border-gray-200">
          {!isAlert && (
            <button
              type="button"
              onClick={() => handleClose(false)}
              className="px-4 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-100 transition-colors cursor-pointer"
            >
              {current.cancelText || "취소"}
            </button>
          )}
          <button
            type="button"
            autoFocus
            onClick={() => handleClose(true)}
            className={`px-5 py-2 text-xs font-bold rounded shadow-xs transition-colors cursor-pointer ${styles.confirmBtn}`}
          >
            {current.confirmText || "확인"}
          </button>
        </div>
      </div>
    </div>
  );
}
