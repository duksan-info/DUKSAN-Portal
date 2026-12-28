"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import {
  describeRelativeDate,
  normalizeKey,
  searchPeople,
  selectableCategories,
  shiftIsoMonths,
  WORK_STATUSES,
  type WorkCategoryDto,
  type WorkPersonDto,
  type WorkRequesterDto,
  type WorkStatus,
} from "@/lib/worklog-parse";

export const WORK_STATUS_STYLE: Record<string, string> = {
  진행: "bg-blue-50 text-blue-700 border-blue-200",
  대기: "bg-amber-50 text-amber-800 border-amber-200",
  보류: "bg-slate-100 text-slate-600 border-slate-300",
  완료: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function categoryLabel(categories: readonly WorkCategoryDto[], code: string | null | undefined): string {
  if (!code) return "미분류";
  const c = categories.find((x) => x.code === code);
  if (!c) return code;
  if (c.levels && c.levels.length > 0) return c.levels.join(" › ");
  return c.l1Name ? `${c.l1Name} › ${c.group} › ${c.name}` : `${c.group} · ${c.name}`;
}

const DEFAULT_LEVEL_TITLES = ["업무(L1)", "단위(L2)", "구분(L3)", "세부(L4)", "세부(L5)", "세부(L6)", "세부(L7)", "세부(L8)", "세부(L9)", "세부(L10)"];

function levelsOfCategory(c: WorkCategoryDto): string[] {
  if (c.levels && c.levels.length > 0) return c.levels;
  return [c.l1Name || "IT", c.group, c.name].filter(Boolean);
}

/**
 * 직무 L1(업무) → L2(단위) → L3(구분) [... 최대 L10] 가변 깊이 계층형 선택기
 * - L1~L3 기본 3단계를 보여 주고, 선택한 경로 아래에 L4~L10 하위 단계가 존재하면 자동으로 다음 단계 선택칸을 펼칩니다.
 */
export function CascadingJobSelect({
  categories,
  value,
  onChange,
}: {
  categories: readonly WorkCategoryDto[];
  value: string | null;
  onChange: (code: string | null) => void;
}) {
  const activeList = useMemo(
    () => categories.filter((c) => c.isActive !== false || c.code === value),
    [categories, value]
  );

  const selectedCat = useMemo(
    () => (value ? activeList.find((c) => c.code === value) ?? null : null),
    [activeList, value]
  );

  const allL1s = useMemo(
    () => [...new Set(activeList.map((c) => levelsOfCategory(c)[0]).filter(Boolean))],
    [activeList]
  );

  const [partialPath, setPartialPath] = useState<string[]>(() =>
    selectedCat ? levelsOfCategory(selectedCat) : allL1s.length === 1 ? [allL1s[0]] : []
  );

  // 외부에서 value가 변경되면 경로를 동기화
  const effectivePath = useMemo(() => {
    if (selectedCat) return levelsOfCategory(selectedCat);
    if (partialPath.length > 0) return partialPath;
    return allL1s.length === 1 ? [allL1s[0]] : [];
  }, [selectedCat, partialPath, allL1s]);

  // 현재 선택된 경로에 따라 표시할 단계 수 계산 (기본 최소 3단계: 업무 L1, 단위 L2, 구분 L3; 하위가 더 깊으면 L10까지 자동 확장)
  const maxDepth = useMemo(() => {
    let depth = 3;
    for (const c of activeList) {
      const lv = levelsOfCategory(c);
      const matchesPrefix = effectivePath.every((seg, idx) => idx >= lv.length || lv[idx] === seg);
      if (matchesPrefix && lv.length > depth) {
        depth = Math.min(10, lv.length);
      }
    }
    return depth;
  }, [activeList, effectivePath]);

  const handlePickLevel = (levelIdx: number, pickedName: string) => {
    const nextPrefix = [...effectivePath.slice(0, levelIdx), ...(pickedName ? [pickedName] : [])];
    setPartialPath(nextPrefix);

    if (!pickedName) {
      onChange(null);
      return;
    }

    // 이 prefix와 정확히 일치하는 단일 말단 직무가 있으면 자동 확정
    const matches = activeList.filter((c) => {
      const lv = levelsOfCategory(c);
      return nextPrefix.every((seg, i) => lv[i] === seg);
    });

    const exact = matches.find((c) => levelsOfCategory(c).length === nextPrefix.length);
    if (exact && matches.length === 1) {
      onChange(exact.code);
    } else if (matches.length === 1 && levelIdx >= 2) {
      setPartialPath(levelsOfCategory(matches[0]));
      onChange(matches[0].code);
    } else {
      onChange(null);
    }
  };

  const selectClass =
    "px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 font-medium focus:outline-none focus:border-indigo-500";

  return (
    <div className="space-y-1.5 w-full">
      <div className="flex flex-wrap items-center gap-1.5">
        {Array.from({ length: maxDepth }, (_, levelIdx) => {
          const prefix = effectivePath.slice(0, levelIdx);
          const parentReady = levelIdx === 0 || prefix.length === levelIdx;
          const options = parentReady
            ? [
                ...new Set(
                  activeList
                    .map(levelsOfCategory)
                    .filter((lv) => lv.length > levelIdx && prefix.every((seg, i) => lv[i] === seg))
                    .map((lv) => lv[levelIdx])
                    .filter(Boolean)
                ),
              ]
            : [];

          if (levelIdx >= 3 && options.length === 0) return null;

          const currentVal = effectivePath[levelIdx] ?? "";
          const title = DEFAULT_LEVEL_TITLES[levelIdx] ?? `세부(L${levelIdx + 1})`;

          return (
            <select
              key={levelIdx}
              aria-label={title}
              disabled={!parentReady || options.length === 0}
              value={currentVal}
              onChange={(e) => handlePickLevel(levelIdx, e.target.value)}
              className={`${selectClass} disabled:bg-slate-100 disabled:text-slate-400`}
            >
              <option value="">{title} 선택</option>
              {options.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          );
        })}
        {value && (
          <button
            type="button"
            onClick={() => {
              setPartialPath(allL1s.length === 1 ? [allL1s[0]] : []);
              onChange(null);
            }}
            className="inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-rose-600 cursor-pointer"
          >
            <X className="size-3" /> 초기화
          </button>
        )}
      </div>
      {selectedCat?.remark && (
        <p className="text-[11px] text-slate-500">
          직무 설명: <span className="text-slate-700">{selectedCat.remark}</span>
        </p>
      )}
    </div>
  );
}

export type PickOption = { value: string; label: string };

/** 장기미결과제에 둘 때 함께 정하는 다음 확인일. value는 몇 달 뒤인지이고, none이면 정하지 않습니다. */
export const reviewOptions = (today: string): PickOption[] => [
  ...[1, 3, 6, 12].map((n) => ({ value: String(n), label: `${n === 12 ? "1년" : `${n}개월`} 뒤 (${shiftIsoMonths(today, n)})` })),
  { value: "none", label: "확인일 없이" },
];
export const reviewDate = (today: string, value: string) => (value === "none" ? null : shiftIsoMonths(today, Number(value)));
export const describeReview = (iso: string | null, today: string) =>
  iso ? `다음 확인일은 ${describeRelativeDate(iso, today)}입니다.` : "다음 확인일은 정하지 않았습니다.";

/** 누르면 고를 것이 펼쳐지는 작은 단추. 행 끝의 좁은 자리에서 씁니다. */
export function PickButton({
  label,
  title,
  groups,
  onPick,
  className = "",
  children,
}: {
  /** 화면 낭독기가 읽는 이름 */
  label: string;
  title: string;
  groups: ReadonlyArray<{ label: string; options: readonly PickOption[] }>;
  onPick: (value: string) => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span title={title} className={`relative inline-flex items-center focus-within:ring-1 focus-within:ring-indigo-500 ${className}`}>
      {children}
      <select
        aria-label={label}
        tabIndex={-1}
        value=""
        onChange={(e) => e.target.value && onPick(e.target.value)}
        className="absolute inset-0 w-full cursor-pointer opacity-0"
      >
        <option value="" disabled hidden>
          {title}
        </option>
        {groups.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center px-1.5 py-0.5 rounded border text-[11px] font-semibold ${
        WORK_STATUS_STYLE[status] ?? "bg-white text-slate-600 border-slate-200"
      }`}
    >
      {status}
    </span>
  );
}

export function StatusPicker({ value, onChange }: { value: WorkStatus; onChange: (next: WorkStatus) => void }) {
  return (
    <div role="radiogroup" aria-label="상태" className="inline-flex rounded-lg border border-slate-300 overflow-hidden bg-white">
      {WORK_STATUSES.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          onClick={() => onChange(s)}
          className={`px-2.5 py-1 text-xs font-semibold border-r last:border-r-0 border-slate-200 cursor-pointer ${
            value === s ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          {s}
        </button>
      ))}
    </div>
  );
}

/** 분야별로 묶은 구분 전체 목록 */
export function CategorySelect({
  categories,
  value,
  onChange,
  emptyLabel = "전체에서 고르기",
  className = "",
}: {
  categories: readonly WorkCategoryDto[];
  value: string | null;
  onChange: (code: string | null) => void;
  emptyLabel?: string;
  className?: string;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, WorkCategoryDto[]>();
    // 지금 값이 사용여부를 끈 구분이면 그 구분만은 목록에 남겨 둡니다.
    const shown = categories.filter((c) => c.isActive !== false || c.code === value);
    const multiL1 = new Set(shown.map((c) => c.l1Name).filter(Boolean)).size > 1;
    for (const c of shown) {
      const key = multiL1 && c.l1Name ? `${c.l1Name} › ${c.group}` : c.group;
      map.set(key, [...(map.get(key) ?? []), c]);
    }
    return [...map.entries()];
  }, [categories, value]);
  // KSYSTEM, 홈페이지처럼 여러 분야에 있는 이름은 접힌 상태에서도 구별되게 분야를 붙입니다.
  const duplicated = useMemo(() => {
    const seen = new Set<string>();
    const dup = new Set<string>();
    for (const c of selectableCategories(categories)) (seen.has(c.name) ? dup : seen).add(c.name);
    return dup;
  }, [categories]);
  return (
    <select
      aria-label="구분"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
      className={`px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-indigo-500 ${className}`}
    >
      <option value="">{emptyLabel}</option>
      {groups.map(([group, items]) => (
        <optgroup key={group} label={group}>
          {items.map((c) => (
            <option key={c.code} value={c.code} title={c.remark}>
              {duplicated.has(c.name) ? `${c.name} (${c.group})` : c.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** 요청자: 이름으로 찾아 고르고, 목록에 없는 외부 요청자는 적은 이름 그대로 추가합니다. */
export function RequesterPicker({
  value,
  people,
  onChange,
}: {
  value: readonly WorkRequesterDto[];
  people: readonly WorkPersonDto[];
  onChange: (next: WorkRequesterDto[]) => void;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const hits = useMemo(() => (query.trim() ? searchPeople(people, query, 7) : []), [people, query]);
  const showExternal = query.trim() !== "" && !hits.some((h) => normalizeKey(h.name) === normalizeKey(query));
  const optionCount = hits.length + (showExternal ? 1 : 0);

  const add = (r: WorkRequesterDto) => {
    const dup = value.some((v) => (r.userId ? v.userId === r.userId : !v.userId && normalizeKey(v.name) === normalizeKey(r.name)));
    if (!dup) onChange([...value, r]);
    setQuery("");
    setActive(0);
    setOpen(false);
    inputRef.current?.focus();
  };
  const choose = (idx: number) => {
    const p = hits[idx];
    if (p) add({ userId: p.userId, name: p.name, deptName: p.deptName });
    else if (showExternal) add({ userId: null, name: query.trim(), deptName: "외부" });
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {value.map((r, i) => (
        <span
          key={`${r.userId ?? "ext"}-${r.name}-${r.deptName}-${i}`}
          className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-xs text-slate-800"
        >
          {[r.name, r.deptName].filter(Boolean).join(" · ")}
          <button
            type="button"
            aria-label={`${r.name || r.deptName} 빼기`}
            onClick={() => onChange(value.filter((_, j) => j !== i))}
            className="p-0.5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-white cursor-pointer"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="요청자 추가"
          aria-expanded={open && optionCount > 0}
          aria-controls={listId}
          value={query}
          placeholder={value.length === 0 ? "없음 (이름으로 추가)" : "더 추가"}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") setOpen(false);
            if (!open || optionCount === 0) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (a + (e.key === "ArrowDown" ? 1 : optionCount - 1)) % optionCount);
            } else if (e.key === "Enter" && !e.ctrlKey) {
              e.preventDefault();
              choose(active);
            }
          }}
          className="w-40 px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-500"
        />
        {open && optionCount > 0 && (
          <ul
            id={listId}
            role="listbox"
            className="absolute z-30 left-0 top-full mt-1 w-60 max-h-64 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg py-1"
          >
            {hits.map((p, i) => (
              <li key={p.userId} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(i);
                  }}
                  className={`w-full px-2.5 py-1.5 text-left text-xs cursor-pointer ${i === active ? "bg-indigo-50" : "hover:bg-slate-50"}`}
                >
                  <span className="font-semibold text-slate-800">{p.name}</span>
                  <span className="ml-1.5 text-slate-500">{p.deptName || "부서 없음"}</span>
                </button>
              </li>
            ))}
            {showExternal && (
              <li role="option" aria-selected={active === hits.length}>
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(hits.length);
                  }}
                  className={`w-full px-2.5 py-1.5 text-left text-xs cursor-pointer ${
                    active === hits.length ? "bg-indigo-50" : "hover:bg-slate-50"
                  }`}
                >
                  <span className="font-semibold text-slate-800">{query.trim()}</span>
                  <span className="ml-1.5 text-slate-500">외부 요청자로 추가</span>
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
