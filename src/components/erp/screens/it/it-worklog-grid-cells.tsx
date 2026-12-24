"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * 업무일지 그리드 칸
 * - 칸은 항상 실제 입력 요소입니다. 한글을 바로 쳐도 첫 글자가 빠지지 않습니다.
 * - Enter 아래 칸(새 행은 저장), Tab 다음 칸, Alt+Enter 줄바꿈, Esc 되돌리기: 엑셀과 같게 맞췄습니다.
 */

const CELL_BASE =
  "block w-full rounded-sm border border-transparent bg-transparent px-1.5 py-1 text-xs leading-relaxed text-slate-900 " +
  "hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 " +
  "placeholder:text-slate-400";

type CellElement = HTMLInputElement | HTMLTextAreaElement;

/** 같은 열의 위·아래 칸으로 이동합니다. 읽기 전용 행은 건너뜁니다. */
export function focusSiblingRow(el: HTMLElement, colId: string, direction: 1 | -1): boolean {
  let row = el.closest("tr") as Element | null;
  while (row) {
    row = direction === 1 ? row.nextElementSibling : row.previousElementSibling;
    const cell = row?.querySelector<CellElement>(`[data-grid-col="${colId}"]`);
    if (cell) {
      cell.focus();
      if (cell instanceof HTMLInputElement) cell.select();
      return true;
    }
  }
  return false;
}

type CommonCellProps = {
  colId: string;
  label: string;
  placeholder?: string;
  className?: string;
  /** Enter를 눌렀을 때. 넘기지 않으면 아래 칸으로 이동합니다. */
  onEnter?: () => void;
};

/** 글자를 그대로 적는 칸 (제목, 날짜, 시간) */
export function TextCell({
  colId,
  label,
  value,
  editValue = value,
  placeholder,
  className = "",
  wrap = false,
  onCommit,
  onEnter,
}: CommonCellProps & {
  value: string;
  editValue?: string;
  /** 긴 글을 자르지 않고 여러 줄로 보여 줍니다. 줄바꿈 문자는 넣지 않습니다. */
  wrap?: boolean;
  onCommit: (text: string) => void;
}) {
  const [local, setLocal] = useState<string | null>(null);
  /** 칸에 들어온 때의 값. 쓰는 동안 새로 읽은 값이 와도, 고치지 않았으면 저장하지 않습니다. */
  const start = useRef("");
  const cancelled = useRef(false);
  const Tag = wrap ? "textarea" : "input";
  return (
    <Tag
      {...(wrap ? { rows: 1 } : { type: "text" })}
      data-grid-col={colId}
      aria-label={label}
      title={!wrap && local === null && value.length > 12 ? value : undefined}
      value={local ?? value}
      placeholder={placeholder}
      onFocus={() => {
        cancelled.current = false;
        start.current = editValue;
        setLocal(editValue);
      }}
      onChange={(e: ChangeEvent<CellElement>) => setLocal(wrap ? e.target.value.replace(/\n/g, " ") : e.target.value)}
      onBlur={() => {
        if (local !== null && !cancelled.current && local !== start.current) onCommit(local);
        setLocal(null);
      }}
      onKeyDown={(e: KeyboardEvent<CellElement>) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") {
          cancelled.current = true;
          setLocal(editValue);
          e.currentTarget.blur();
        } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          if (onEnter) {
            e.currentTarget.blur();
            onEnter();
          } else if (!focusSiblingRow(e.currentTarget, colId, 1)) e.currentTarget.blur();
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          if (focusSiblingRow(e.currentTarget, colId, e.key === "ArrowDown" ? 1 : -1)) e.preventDefault();
        }
      }}
      className={cn(CELL_BASE, wrap && "resize-none overflow-hidden [field-sizing:content]", className)}
    />
  );
}

const lineCount = (text: string) => text.split("\n").length;

/** 여러 줄 작업내용 칸. 평소에는 몇 줄만 보이고, 누르면 전체가 펼쳐집니다. */
export function ContentCell({
  colId,
  label,
  value,
  placeholder,
  restLines,
  onCommit,
  onEnter,
}: CommonCellProps & { value: string; restLines: number; onCommit: (text: string) => void }) {
  const [local, setLocal] = useState<string | null>(null);
  /** 칸에 들어온 때의 값. 쓰는 동안 새로 읽은 값이 와도, 고치지 않았으면 저장하지 않습니다. */
  const start = useRef("");
  const cancelled = useRef(false);
  const editing = local !== null;
  const lines = lineCount(local ?? value);
  return (
    <textarea
      data-grid-col={colId}
      aria-label={label}
      value={local ?? value}
      placeholder={placeholder}
      rows={editing ? Math.min(Math.max(lines, 3), 16) : Math.min(lines, restLines)}
      onFocus={() => {
        cancelled.current = false;
        start.current = value;
        setLocal(value);
      }}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={() => {
        if (local !== null && !cancelled.current && local.trimEnd() !== start.current.trimEnd()) onCommit(local);
        setLocal(null);
      }}
      onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.nativeEvent.isComposing) return;
        const el = e.currentTarget;
        if (e.key === "Escape") {
          cancelled.current = true;
          setLocal(value);
          el.blur();
        } else if (e.key === "Enter" && e.altKey) {
          // 브라우저는 Alt+Enter로 줄을 바꾸지 않으므로 직접 넣습니다. Shift+Enter는 기본 동작 그대로입니다.
          e.preventDefault();
          el.setRangeText("\n", el.selectionStart, el.selectionEnd, "end");
          setLocal(el.value);
        } else if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          if (onEnter) {
            el.blur();
            onEnter();
          } else if (!focusSiblingRow(el, colId, 1)) el.blur();
        } else if (e.key === "ArrowDown" && !el.value.slice(el.selectionEnd).includes("\n")) {
          if (focusSiblingRow(el, colId, 1)) e.preventDefault();
        } else if (e.key === "ArrowUp" && !el.value.slice(0, el.selectionStart).includes("\n")) {
          if (focusSiblingRow(el, colId, -1)) e.preventDefault();
        }
      }}
      className={`${CELL_BASE} resize-none ${
        editing ? "[field-sizing:content] max-h-96 overflow-auto" : "overflow-hidden"
      }`}
    />
  );
}

export type ComboOption = { id: string; label: string; sub?: string };

/** 적으면서 목록에서 고르는 칸 (제목, 구분, 요청자, 상태, 검토자) */
export function ComboCell({
  colId,
  label,
  value,
  placeholder,
  className = "",
  getOptions,
  strict = false,
  autoPick = strict,
  openWhenEmpty = false,
  multiple = false,
  onCommit,
  onEnter,
}: CommonCellProps & {
  value: string;
  getOptions: (query: string) => ComboOption[];
  /** 목록에 있는 값만 받습니다. 없는 값을 적으면 원래 값으로 돌아갑니다. */
  strict?: boolean;
  /** 글자를 적으면 첫 후보를 미리 고릅니다. 새 제목처럼 자유로운 칸에서는 끕니다. */
  autoPick?: boolean;
  /** 빈 칸에서 아래 화살표를 누르면 다음 행으로 가지 않고 목록을 엽니다. */
  openWhenEmpty?: boolean;
  /** 쉼표로 여러 값을 적습니다. 후보는 마지막 이름에만 적용합니다. */
  multiple?: boolean;
  onCommit: (text: string, option: ComboOption | null) => void;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [local, setLocal] = useState<string | null>(null);
  const popupRef = useRef<HTMLUListElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const skipBlur = useRef(false);
  const start = useRef("");

  const text = local ?? value;
  const cut = multiple ? text.lastIndexOf(",") + 1 : 0;
  const typed = local !== null && local !== value;
  const query = typed ? text.slice(cut).trim() : "";
  const options = isOpen ? getOptions(query) : [];

  const open = (preselect: boolean) => {
    setOpen(true);
    setActive(preselect ? 0 : -1);
  };
  const close = () => setOpen(false);

  // 저장으로 행이 밀려도 목록이 칸을 따라가도록 그릴 때마다 위치를 맞춥니다.
  useLayoutEffect(() => {
    const list = popupRef.current;
    const r = inputRef.current?.getBoundingClientRect();
    if (!list || !r) return;
    const up = r.bottom + 260 > window.innerHeight && r.top > 280;
    const width = Math.max(r.width, 260);
    list.style.width = `${width}px`;
    list.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`;
    list.style.top = `${up ? r.top - 2 : r.bottom + 2}px`;
    list.style.transform = up ? "translateY(-100%)" : "";
  });

  useEffect(() => {
    if (!isOpen) return;
    const onScroll = (e: Event) => {
      if (!(e.target instanceof Element) || !e.target.closest("[data-grid-popup]")) setOpen(false);
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [isOpen]);

  const pick = (option: ComboOption, leave: boolean) => {
    close();
    if (multiple) {
      const head = text.slice(0, cut).trim();
      const next = head ? `${head} ${option.label}` : option.label;
      setLocal(next);
      start.current = next;
      onCommit(next, option);
      return;
    }
    skipBlur.current = true;
    setLocal(null);
    onCommit(option.label, option);
    if (leave) inputRef.current?.blur();
  };

  const commitTyped = () => {
    if (local === null || local === start.current) return;
    if (!strict) return onCommit(local, null);
    if (local.trim() === "") return onCommit("", null);
    const exact = getOptions(local.trim()).find((o) => o.label.replace(/\s/g, "") === local.replace(/\s/g, ""));
    if (exact) onCommit(exact.label, exact);
  };

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        autoComplete="off"
        data-grid-col={colId}
        aria-label={label}
        aria-expanded={isOpen && options.length > 0}
        aria-controls={listId}
        title={local === null && value.length > 10 ? value : undefined}
        value={text}
        placeholder={placeholder}
        onFocus={(e) => {
          skipBlur.current = false;
          start.current = value;
          setLocal(value);
          e.currentTarget.select();
        }}
        onClick={() => {
          if (!isOpen && (strict || value === "")) open(false);
        }}
        onChange={(e) => {
          skipBlur.current = false;
          setLocal(e.target.value);
          open(autoPick && e.target.value.slice(multiple ? e.target.value.lastIndexOf(",") + 1 : 0).trim() !== "");
        }}
        onBlur={() => {
          close();
          if (!skipBlur.current) commitTyped();
          setLocal(null);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          const el = e.currentTarget;
          const current = options[active];
          if (e.key === "ArrowDown" && !isOpen && (e.altKey || (openWhenEmpty && text === ""))) {
            e.preventDefault();
            open(true);
          } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && options.length > 0) {
            e.preventDefault();
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive((i) => (i < 0 ? (step === 1 ? 0 : options.length - 1) : (i + step + options.length) % options.length));
          } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            if (focusSiblingRow(el, colId, e.key === "ArrowDown" ? 1 : -1)) e.preventDefault();
          } else if (e.key === "Escape") {
            if (isOpen) close();
            else {
              skipBlur.current = true;
              el.blur();
            }
          } else if (e.key === "Tab" && current) {
            pick(current, false);
          } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            if (current) return pick(current, false);
            if (onEnter) {
              el.blur();
              onEnter();
            } else if (!focusSiblingRow(el, colId, 1)) el.blur();
          }
        }}
        className={cn(CELL_BASE, className)}
      />
      {isOpen &&
        options.length > 0 &&
        createPortal(
          <ul
            ref={popupRef}
            id={listId}
            role="listbox"
            data-grid-popup
            data-ds-sheet-portal="true"
            className="fixed z-[80] max-h-64 overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl"
          >
            {options.map((o, i) => (
              <li key={o.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(o, false);
                  }}
                  className={`w-full px-2.5 py-1.5 text-left text-xs cursor-pointer ${i === active ? "bg-indigo-50" : "hover:bg-slate-50"}`}
                >
                  <span className="font-semibold text-slate-800">{o.label}</span>
                  {o.sub && <span className="ml-1.5 text-slate-500">{o.sub}</span>}
                </button>
              </li>
            ))}
          </ul>,
          document.body
        )}
    </>
  );
}
