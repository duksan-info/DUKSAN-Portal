"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FolderTree, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { getHrTaxonomyBoard, type HrTaxonomyBoardDto } from "@/app/actions/hr/hr-taxonomy-actions";
import { cn } from "@/lib/utils";
import { plainButton } from "./hr-shared";
import { HrTaxonomyGrantPanel } from "./hr-taxonomy-grant-panel";
import { HrTaxonomyTfPanel } from "./hr-taxonomy-tf-panel";
import { HrTaxonomyTreePanel } from "./hr-taxonomy-tree-panel";

type TaxonomyTab = "tree" | "grant" | "tf";

/**
 * [인사관리 > 직무 입력 설정 (HR_0000)]
 * - 1. 직무 분류 등록 (L1 업무 → L2 단위 → L3 구분 ... 최대 L10 확장 + 직무 설명)
 * - 2. 부서 · TF 직무 권한 부여, 직무 오너(현업 책임자) 위임, 조직개편·신설 TF 권한 이관/복사
 * - 3. 사내 TF · 프로젝트 가상조직 생성 및 구성원 배정
 */
export function Hr0000Screen() {
  const [tab, setTab] = useState<TaxonomyTab>("tree");
  const [board, setBoard] = useState<HrTaxonomyBoardDto | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getHrTaxonomyBoard()
      .then((res) => {
        if (cancelled) return;
        if (!res.success) {
          setError(res.error);
          return;
        }
        setError(null);
        setBoard(res.board);
      })
      .catch(() => {
        if (!cancelled) setError("직무 입력 설정을 불러오지 못했습니다. 권한과 네트워크를 확인해 주세요.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const notify = useCallback((msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), 3600);
  }, []);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  const tabs: Array<{ key: TaxonomyTab; label: string; icon: typeof FolderTree; badge?: number }> = [
    {
      key: "tree",
      label: "1. 직무 등록 (L1~L10)",
      icon: FolderTree,
      badge: board?.nodes.filter((n) => n.isActive).length,
    },
    {
      key: "grant",
      label: "2. 부서 · TF 권한 부여 및 이관",
      icon: ShieldCheck,
      badge: board?.grants.filter((g) => g.isActive).length,
    },
    {
      key: "tf",
      label: "3. 사내 TF · 프로젝트 조직",
      icon: Users,
      badge: board?.tfOrgs.filter((t) => t.isActive).length,
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-50 text-slate-900">
      <header className="shrink-0 border-b border-slate-200 bg-white px-3 pt-2.5 md:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-sm md:text-base font-bold text-slate-900">직무 입력 설정</h1>
            {board && (
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                  board.me.isFullManager
                    ? "bg-indigo-100 text-indigo-800"
                    : board.me.isDelegatedOwner
                      ? "bg-amber-100 text-amber-900"
                      : "bg-slate-100 text-slate-600"
                )}
              >
                {board.me.isFullManager
                  ? "인사 총괄 관리"
                  : board.me.isDelegatedOwner
                    ? "직무 오너 위임 관리"
                    : "열람 모드"}
              </span>
            )}
            <span className="hidden sm:inline text-xs text-slate-500">
              업무일지 및 직무조사·인사평가가 함께 사용하는 전사 표준 직무 분류 체계(최대 L10 확장)
            </span>
          </div>

          <button type="button" onClick={reload} className={plainButton}>
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> 새로고침
          </button>
        </div>

        <div role="tablist" className="mt-2 flex items-center gap-1 overflow-x-auto">
          {tabs.map(({ key, label, icon: Icon, badge }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-bold whitespace-nowrap cursor-pointer",
                tab === key
                  ? "border-indigo-600 text-indigo-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              )}
            >
              <Icon className="size-3.5" />
              {label}
              {badge !== undefined && (
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[11px]",
                    tab === key ? "bg-indigo-100 text-indigo-800" : "bg-slate-100 text-slate-600"
                  )}
                >
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto">
        {error && (
          <p role="alert" className="m-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
            {error}
          </p>
        )}
        {!board && !error && (
          <p className="py-12 text-center text-xs text-slate-500">직무 분류 체계를 불러오는 중입니다...</p>
        )}

        {board && tab === "tree" && (
          <HrTaxonomyTreePanel
            board={board}
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
            onJumpToGrant={(nid) => {
              setSelectedNodeId(nid);
              setTab("grant");
            }}
            onChanged={reload}
            notify={notify}
          />
        )}
        {board && tab === "grant" && (
          <HrTaxonomyGrantPanel
            board={board}
            preselectedNodeId={selectedNodeId}
            onOpenTfTab={() => setTab("tf")}
            onChanged={reload}
            notify={notify}
          />
        )}
        {board && tab === "tf" && (
          <HrTaxonomyTfPanel board={board} onChanged={reload} notify={notify} />
        )}
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-8 left-1/2 -translate-x-1/2 z-50 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
