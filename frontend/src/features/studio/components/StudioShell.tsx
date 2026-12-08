"use client";

import { useEffect, useRef, useState } from "react";
import anime from "animejs";
import gsap from "gsap";
import type { SessionPayload } from "@/features/auth/schemas/auth.schema";
import { useAbortableRequest } from "@/features/studio/hooks/useAbortableRequest";
import {
  chatRequestSchema,
  ragIngestSchema,
  ragQuerySchema,
} from "@/features/studio/schemas/studio.schema";
import { cn } from "@/shared/lib/cn";
import { cleanupAnime, prefersReducedMotion } from "@/shared/lib/motion";

const MAX_TIMELINE_ITEMS = 40;

interface TimelineEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: string;
}

interface StudioShellProps {
  session: SessionPayload;
}

type StudioTab = "chat" | "agent" | "rag";

export function StudioShell({ session }: StudioShellProps) {
  const { createSignal } = useAbortableRequest();
  const listRef = useRef<HTMLDivElement | null>(null);
  const loaderRef = useRef<HTMLDivElement | null>(null);

  const [tab, setTab] = useState<StudioTab>("chat");
  const [prompt, setPrompt] = useState("");
  const [sourceId, setSourceId] = useState("notes.md");
  const [docText, setDocText] = useState("");
  const [question, setQuestion] = useState("");
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const container = listRef.current;
    if (!container || prefersReducedMotion()) return;
    const last = container.lastElementChild;
    if (!last) return;

    const ctx = gsap.context(() => {
      gsap.from(last, {
        y: 8,
        opacity: 0,
        duration: 0.25,
        ease: "power2.out",
        clearProps: "transform",
      });
    }, listRef);

    return () => {
      ctx.revert();
    };
  }, [entries.length]);

  useEffect(() => {
    const el = loaderRef.current;
    if (!busy || !el || prefersReducedMotion()) return;
    const dots = el.querySelectorAll("span");
    const anim = anime({
      targets: dots,
      opacity: [0.25, 1, 0.25],
      duration: 750,
      delay: anime.stagger(120),
      easing: "easeInOutSine",
      loop: true,
    });
    return () => {
      cleanupAnime(anim, dots);
    };
  }, [busy]);

  function pushEntry(entry: TimelineEntry) {
    setEntries((prev) => [...prev.slice(-(MAX_TIMELINE_ITEMS - 1)), entry]);
  }

  async function handlePromptSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const parsed = chatRequestSchema.safeParse({
      mode: tab === "agent" ? "agent" : "chat",
      prompt,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid prompt.");
      return;
    }

    const userText = parsed.data.prompt;
    setPrompt("");
    pushEntry({ id: crypto.randomUUID(), role: "user", content: userText });

    const signal = createSignal();
    setBusy(true);
    try {
      const res = await fetch("/api/genai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
        signal,
      });
      const data = (await res.json()) as {
        reply?: string;
        meta?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Request failed.");
        return;
      }
      pushEntry({
        id: crypto.randomUUID(),
        role: "assistant",
        content: data.reply ?? "(empty response)",
        meta: data.meta,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRagIngest(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const parsed = ragIngestSchema.safeParse({
      action: "ingest",
      sourceId,
      text: docText,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid document payload.");
      return;
    }

    const signal = createSignal();
    setBusy(true);
    try {
      const res = await fetch("/api/genai/rag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
        signal,
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Ingestion failed.");
        return;
      }
      pushEntry({
        id: crypto.randomUUID(),
        role: "assistant",
        content: data.message ?? "Indexed.",
        meta: sourceId,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRagQuery(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const parsed = ragQuerySchema.safeParse({
      action: "query",
      question,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid question.");
      return;
    }

    pushEntry({ id: crypto.randomUUID(), role: "user", content: parsed.data.question });
    const signal = createSignal();
    setBusy(true);
    try {
      const res = await fetch("/api/genai/rag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
        signal,
      });
      const data = (await res.json()) as { answer?: string; meta?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Query failed.");
        return;
      }
      pushEntry({
        id: crypto.randomUUID(),
        role: "assistant",
        content: data.answer ?? "(no answer)",
        meta: data.meta,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-white/15 pb-3">
        <div className="flex gap-2">
          {(["chat", "agent", "rag"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-medium uppercase tracking-wider transition",
                tab === item
                  ? "bg-white text-black"
                  : "border border-white/15 bg-black text-muted hover:text-white"
              )}
            >
              {item}
            </button>
          ))}
        </div>
        {busy && (
          <div ref={loaderRef} className="flex items-center gap-1" aria-label="Loading">
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
          </div>
        )}
      </div>

      <div
        ref={listRef}
        className="min-h-[20rem] max-h-[28rem] space-y-3 overflow-y-auto rounded-xl border border-white/15 bg-surface p-4"
      >
        {entries.map((entry) => (
          <div
            key={entry.id}
            className={cn(
              "rounded-lg border px-3.5 py-2.5 text-sm",
              entry.role === "user"
                ? "ml-10 border-white/30 bg-white/5 text-white"
                : "mr-10 border-white/10 bg-black text-neutral-200"
            )}
          >
            <div className="mb-1 flex items-center justify-between font-mono text-[11px] text-muted">
              <span>{entry.role === "user" ? session.loginId : "assistant"}</span>
              {entry.meta && <span>{entry.meta}</span>}
            </div>
            <p className="whitespace-pre-wrap">{entry.content}</p>
          </div>
        ))}
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-white/25 bg-white/5 px-3 py-2 text-xs text-white"
        >
          {error}
        </p>
      )}

      {tab === "rag" ? (
        <div className="space-y-3">
          <form onSubmit={handleRagIngest} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              placeholder="source id"
              className="rounded-lg border border-white/15 bg-black px-3 py-2 font-mono text-xs text-white focus:border-white focus:outline-none sm:w-44"
            />
            <input
              type="text"
              value={docText}
              onChange={(e) => setDocText(e.target.value)}
              placeholder="Document text..."
              className="flex-1 rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg border border-white/20 bg-black px-4 py-2 text-xs font-medium text-white hover:border-white disabled:opacity-50"
            >
              Ingest
            </button>
          </form>

          <form onSubmit={handleRagQuery} className="flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Question..."
              className="flex-1 rounded-lg border border-white/15 bg-black px-3.5 py-2.5 text-sm text-white focus:border-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-black hover:bg-neutral-200 disabled:opacity-50"
            >
              Query
            </button>
          </form>
        </div>
      ) : (
        <form onSubmit={handlePromptSubmit} className="flex gap-2">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Message..."
            className="flex-1 rounded-lg border border-white/15 bg-black px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-600 focus:border-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-black transition hover:bg-neutral-200 disabled:opacity-50"
          >
            Send
          </button>
        </form>
      )}
    </div>
  );
}
