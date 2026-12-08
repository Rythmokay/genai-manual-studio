"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import {
  FALLBACK_GOOGLE_FONTS,
  type GoogleFontMeta,
} from "@/features/manual/data/fallback-fonts";
import { cn } from "@/shared/lib/cn";

const MAX_RESULTS = 60;
const MAX_FONT_LINKS = 25;
const loadedLinks = new Map<string, HTMLLinkElement>();

/**
 * Loads a Google Font CSS2 stylesheet dynamically into <head> with a bounded
 * LRU cap so switching fonts never leaks unbounded <link> nodes.
 */
export function ensureGoogleFontStylesheet(family: string): void {
  if (typeof document === "undefined" || !family.trim()) return;
  const normalized =
    family.toLowerCase() === "sans"
      ? "Inter"
      : family.toLowerCase() === "serif"
        ? "Merriweather"
        : family.toLowerCase() === "mono"
          ? "JetBrains Mono"
          : family.trim();

  const key = normalized.toLowerCase();
  const existing = loadedLinks.get(key);
  if (existing) {
    loadedLinks.delete(key);
    loadedLinks.set(key, existing);
    return;
  }

  if (loadedLinks.size >= MAX_FONT_LINKS) {
    const oldestKey = loadedLinks.keys().next().value;
    if (oldestKey) {
      const oldestNode = loadedLinks.get(oldestKey);
      oldestNode?.remove();
      loadedLinks.delete(oldestKey);
    }
  }

  const encoded = encodeURIComponent(normalized).replace(/%20/g, "+");
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${encoded}:wght@400;600;700&display=swap`;
  document.head.appendChild(link);
  loadedLinks.set(key, link);
}

interface FontPickerProps {
  value: string;
  onChange: (family: string) => void;
}

const CATEGORIES = ["All", "Sans Serif", "Serif", "Display", "Monospace", "Handwriting"] as const;

export function FontPicker({ value, onChange }: FontPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");
  const [fonts, setFonts] = useState<GoogleFontMeta[]>(FALLBACK_GOOGLE_FONTS);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const listId = useId();

  useEffect(() => {
    ensureGoogleFontStylesheet(value);
  }, [value]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/fonts", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { fonts?: GoogleFontMeta[] } | null) => {
        if (data?.fonts && data.fonts.length > 0) {
          setFonts(data.fonts);
        }
      })
      .catch(() => {});
    return () => {
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return fonts
      .filter((f) => category === "All" || f.category === category)
      .filter((f) => !q || f.family.toLowerCase().includes(q))
      .slice(0, MAX_RESULTS);
  }, [fonts, category, query]);

  const displayValue =
    value === "sans" ? "Inter" : value === "serif" ? "Merriweather" : value === "mono" ? "JetBrains Mono" : value;

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        aria-label="Google Font family"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex min-w-[155px] max-w-[220px] items-center justify-between gap-2 rounded-lg border border-white/20 bg-black px-3 py-1.5 text-left text-xs text-white transition hover:border-white focus:border-white focus:outline-none"
      >
        <span className="truncate">Font: {displayValue}</span>
        <ChevronDown
          className={cn("h-3.5 w-3.5 shrink-0 text-muted transition", open && "rotate-180")}
        />
      </button>

      {open && (
        <div className="absolute left-0 z-50 mt-1.5 w-72 rounded-xl border border-white/25 bg-[#0A0A0A] p-2 shadow-2xl">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${fonts.length} Google Fonts...`}
              className="w-full rounded-lg border border-white/15 bg-black py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-neutral-600 focus:border-white focus:outline-none"
            />
          </div>

          <div className="mb-2 flex gap-1 overflow-x-auto pb-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={cn(
                  "shrink-0 rounded px-2 py-0.5 text-[10px] transition",
                  category === cat
                    ? "bg-white font-medium text-black"
                    : "border border-white/15 bg-black text-muted hover:text-white"
                )}
              >
                {cat}
              </button>
            ))}
          </div>

          <ul
            id={listId}
            role="listbox"
            aria-label="Google Fonts list"
            className="max-h-60 space-y-0.5 overflow-y-auto"
          >
            {filtered.map((item) => {
              const selected = item.family.toLowerCase() === displayValue.toLowerCase();
              return (
                <li key={item.family} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    onClick={() => {
                      ensureGoogleFontStylesheet(item.family);
                      onChange(item.family);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition",
                      selected
                        ? "bg-white font-medium text-black"
                        : "text-neutral-200 hover:bg-white/10 hover:text-white"
                    )}
                  >
                    <span className="truncate">{item.family}</span>
                    <span
                      className={cn(
                        "shrink-0 font-mono text-[9px]",
                        selected ? "text-neutral-700" : "text-muted"
                      )}
                    >
                      {selected ? <Check className="h-3.5 w-3.5" /> : item.category}
                    </span>
                  </button>
                </li>
              );
            })}

            {filtered.length === 0 && query.trim().length > 1 && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    const custom = query.trim();
                    ensureGoogleFontStylesheet(custom);
                    onChange(custom);
                    setOpen(false);
                  }}
                  className="w-full rounded-md border border-white/20 bg-black px-2.5 py-2 text-left text-xs text-white hover:border-white"
                >
                  Use Google Font &ldquo;{query.trim()}&rdquo;
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
