"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/shared/lib/cn";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectMenuProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<SelectOption<T>>;
  onChange: (value: T) => void;
  className?: string;
}

/**
 * Custom minimalist black-and-white dropdown replacing native browser <select>
 * to prevent OS clipping and keep consistent monochrome styling.
 */
export function SelectMenu<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: SelectMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;

    function handleOutside(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const active = options.find((opt) => opt.value === value) ?? options[0];

  return (
    <div ref={rootRef} className={cn("relative inline-block", className)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex min-w-[140px] max-w-[230px] items-center justify-between gap-2 rounded-lg border border-white/20 bg-black px-3 py-1.5 text-left text-xs text-white transition hover:border-white focus:border-white focus:outline-none"
      >
        <span className="truncate">{active?.label ?? value}</span>
        <ChevronDown
          className={cn("h-3.5 w-3.5 shrink-0 text-muted transition", open && "rotate-180")}
        />
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute left-0 z-50 mt-1.5 max-h-60 min-w-full w-max max-w-[280px] overflow-y-auto rounded-lg border border-white/25 bg-[#0A0A0A] p-1 shadow-2xl"
        >
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <li key={opt.value} role="option" aria-selected={selected}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-xs transition",
                    selected
                      ? "bg-white font-medium text-black"
                      : "text-neutral-200 hover:bg-white/10 hover:text-white"
                  )}
                >
                  <span className="truncate">{opt.label}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
