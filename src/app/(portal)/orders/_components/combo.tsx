"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

// The portal's popover and Input looks, for a list that isn't a shadcn component (it allows adding new entries).
export const popupClass =
  "dark relative z-50 overflow-y-auto rounded-lg bg-popover/70 p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 backdrop-blur-2xl backdrop-saturate-150";
export const popupItemClass =
  "flex w-full cursor-default items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left text-sm outline-hidden select-none";
const popupItemActive = "bg-foreground/10";
const inputClass =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30";

/** Every typed word appears in the option (any order, any case). */
const keywordMatch = (option: string, query: string) => {
  const o = option.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => o.includes(w));
};

/**
 * "pick": choose one from a searchable list, or add a new one (item types).
 * "suggest": free text, with past entries offered as you type (designs).
 */
export function Combo({
  value,
  onChange,
  options,
  placeholder,
  mode,
  onAdd,
  required,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  mode: "pick" | "suggest";
  onAdd?: (v: string) => void;
  required?: boolean;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listId = useId();

  const query = mode === "pick" ? q : value;
  const matches = useMemo(() => {
    const m = query.trim() ? options.filter((o) => keywordMatch(o, query)) : options;
    return mode === "suggest" ? m.filter((o) => o.toLowerCase() !== value.trim().toLowerCase()).slice(0, 8) : m;
  }, [options, query, mode, value]);
  const canAdd = mode === "pick" && !!onAdd && q.trim() !== "" && !options.some((o) => o.toLowerCase() === q.trim().toLowerCase());

  useEffect(() => {
    const close = (e: MouseEvent | TouchEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
    };
  }, []);
  useEffect(() => {
    if (open && mode === "pick") search.current?.focus();
  }, [open, mode]);

  const choose = (v: string) => {
    onChange(v);
    setOpen(false);
    setQ("");
  };
  const add = () => {
    const v = q.trim();
    onAdd?.(v);
    choose(v);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setHi((h) => Math.min(h + 1, matches.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((h) => Math.max(h - 1, 0));
    } else if (e.key === "Escape") setOpen(false);
    else if (e.key === "Enter" && open) {
      if (matches[hi]) {
        e.preventDefault();
        choose(matches[hi]);
      } else if (canAdd) {
        e.preventDefault();
        add();
      }
    }
  };

  const list = open && (mode === "pick" || matches.length > 0) && (
    <ul id={listId} role="listbox" aria-label={label} className={cn(popupClass, "absolute! mt-1 max-h-64 w-full")}>
      {matches.map((o, i) => (
        <li
          key={o}
          role="option"
          aria-selected={i === hi}
          onMouseDown={(e) => {
            e.preventDefault();
            choose(o);
          }}
          onMouseEnter={() => setHi(i)}
          className={cn(popupItemClass, "cursor-pointer", i === hi && popupItemActive, o === value && "font-semibold")}
        >
          {o}
        </li>
      ))}
      {mode === "pick" && matches.length === 0 && !canAdd && <li className="px-1.5 py-1.5 text-sm text-muted-foreground">No match</li>}
      {canAdd && (
        <li
          onMouseDown={(e) => {
            e.preventDefault();
            add();
          }}
          className={cn(popupItemClass, "mt-1 cursor-pointer border-t border-border font-medium hover:bg-foreground/10")}
        >
          + Add “{q.trim()}”
        </li>
      )}
    </ul>
  );

  if (mode === "suggest") {
    return (
      <div ref={box} className="relative">
        <input
          className={inputClass}
          value={value}
          placeholder={placeholder}
          required={required}
          autoComplete="off"
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={listId}
          onChange={(e) => {
            onChange(e.target.value);
            setHi(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={keys}
        />
        {list}
      </div>
    );
  }

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        className={cn(inputClass, "flex items-center justify-between text-left")}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={value ? "" : "text-muted-foreground"}>{value || placeholder || "Choose…"}</span>
        <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
      </button>
      {/* Lets the browser's required check cover the picker. */}
      {required && (
        <input
          tabIndex={-1}
          className="pointer-events-none absolute inset-0 opacity-0"
          required
          value={value}
          onChange={() => {}}
          aria-hidden
        />
      )}
      {open && (
        <div className="absolute z-30 mt-1 w-full">
          <input
            ref={search}
            className={cn(inputClass, "rounded-b-none")}
            placeholder={onAdd ? "Search or add new…" : "Search…"}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setHi(0);
            }}
            onKeyDown={keys}
            aria-label={`Search ${label}`}
          />
          <div className="relative -mt-1">{list}</div>
        </div>
      )}
    </div>
  );
}
