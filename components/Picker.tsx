"use client";

/**
 * A level chip that opens a small menu (the landing's "Current level" and
 * "Targeting"). White chip, grey label until a level is picked, then black.
 * Keyboard: Enter or Space opens it, arrows move, Escape closes and returns
 * focus to the chip. A click outside closes it.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

export function Picker<T extends string>({ id, label, picked, options, value, onChange, menuLabel, disabled = false }: {
  id: string;
  /** Shown while nothing is picked. */
  label: string;
  /** Shown once a value is picked, e.g. "Targeting mid-level". */
  picked: (optionLabel: string) => string;
  options: { value: T; label: string }[];
  value: T | "";
  onChange: (value: T) => void;
  menuLabel: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const chipRef = useRef<HTMLButtonElement>(null);
  const optRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = options.find((o) => o.value === value) ?? null;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    const at = Math.max(0, options.findIndex((o) => o.value === value));
    optRefs.current[at]?.focus();
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, options, value]);

  function onMenuKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = optRefs.current.findIndex((el) => el === document.activeElement);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      chipRef.current?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (i + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      optRefs.current[next]?.focus();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div className="picker" ref={wrapRef}>
      <button
        ref={chipRef}
        type="button"
        className={`chip-btn${current ? " picked" : ""}${open ? " open" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-menu`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}
        disabled={disabled}
      >
        {current ? picked(current.label) : label}
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d={open ? "M2.5 7.5L6 4l3.5 3.5" : "M2.5 4.5L6 8l3.5-3.5"} stroke="#6E6E73" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="menu" id={`${id}-menu`} role="listbox" aria-label={menuLabel} onKeyDown={onMenuKey}>
          {options.map((o, i) => (
            <button
              key={o.value}
              ref={(el) => { optRefs.current[i] = el; }}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className="opt"
              onClick={() => { onChange(o.value); setOpen(false); chipRef.current?.focus(); }}
            >
              {o.label}
              {o.value === value && (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3 7.2l2.6 2.6L11 4.4" stroke="#000" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
