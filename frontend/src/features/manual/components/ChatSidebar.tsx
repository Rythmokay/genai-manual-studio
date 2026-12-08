"use client";

import { useEffect, useRef, useState } from "react";
import anime from "animejs";
import gsap from "gsap";
import { Paperclip, RotateCcw, Send, Sparkles, Trash2 } from "lucide-react";
import type { ProductManual } from "@/features/manual/schemas/manual.schema";
import { useAbortableRequest } from "@/features/studio/hooks/useAbortableRequest";
import { cn } from "@/shared/lib/cn";
import { cleanupAnime, prefersReducedMotion } from "@/shared/lib/motion";

const MAX_CHAT_MESSAGES = 40;

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: string;
  suggestedPatch?: Partial<ProductManual>;
  appliedVersion?: number;
}

interface ChatSidebarProps {
  loginId: string;
  manual: ProductManual;
  uploadedFileName: string | null;
  uploadedText: string;
  onApplyPatch: (patch: Partial<ProductManual>, summary: string) => number;
  onUndo: () => void;
  onUploadFile: (file: File) => Promise<void>;
}

const QUICK_PROMPTS = [
  { label: "Fill from text", prompt: "Place uploaded text into all template panels and auto-fit font" },
  { label: "Serif font", prompt: "Change font to serif and adjust scale" },
  { label: "Blue theme", prompt: "Change the color to blue" },
  { label: "Compact fit", prompt: "Make font scale compact for dense text" },
] as const;

export function ChatSidebar({
  loginId,
  manual,
  uploadedFileName,
  uploadedText,
  onApplyPatch,
  onUndo,
  onUploadFile,
}: ChatSidebarProps) {
  const { createSignal } = useAbortableRequest();
  const listRef = useRef<HTMLDivElement | null>(null);
  const loaderRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<"chat" | "agent">("chat");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "init",
      role: "assistant",
      content:
        "Tell me what to change or paste product content here. Every edit is recorded in Version History.",
      meta: "ready",
    },
  ]);

  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    container.scrollTop = container.scrollHeight;

    if (prefersReducedMotion()) return;
    const last = container.lastElementChild;
    if (!last) return;

    const ctx = gsap.context(() => {
      gsap.from(last, {
        y: 6,
        opacity: 0,
        duration: 0.22,
        ease: "power2.out",
        clearProps: "transform",
      });
    }, listRef);

    return () => {
      ctx.revert();
    };
  }, [messages.length]);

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

  function pushMessage(msg: ChatMessage) {
    setMessages((prev) => [...prev.slice(-(MAX_CHAT_MESSAGES - 1)), msg]);
  }

  async function sendPrompt(promptText: string) {
    const trimmed = promptText.trim();
    if (!trimmed || busy) return;
    setError(null);
    setInput("");

    pushMessage({ id: crypto.randomUUID(), role: "user", content: trimmed });

    const signal = createSignal();
    setBusy(true);
    try {
      const res = await fetch("/api/genai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          prompt: trimmed,
          manual,
          uploadedExcerpt: uploadedText.slice(0, 7500),
        }),
        signal,
      });

      const data = (await res.json()) as {
        reply?: string;
        meta?: string;
        suggestedPatch?: Partial<ProductManual>;
        autoApply?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Chat request failed.");
        return;
      }

      let appliedVersion: number | undefined;
      if (data.suggestedPatch && data.autoApply) {
        const shortPrompt = trimmed.length > 42 ? `${trimmed.slice(0, 42)}...` : trimmed;
        appliedVersion = onApplyPatch(data.suggestedPatch, `AI: ${shortPrompt}`);
      }

      pushMessage({
        id: crypto.randomUUID(),
        role: "assistant",
        content: data.reply ?? "(empty response)",
        meta: data.meta,
        suggestedPatch: data.suggestedPatch,
        appliedVersion,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("Network error contacting chatbot.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    try {
      await onUploadFile(file);
      pushMessage({
        id: crypto.randomUUID(),
        role: "assistant",
        content: `Loaded "${file.name}". Ask me to apply or rewrite any section.`,
        meta: "context",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    }
  }

  return (
    <aside
      aria-label="Manual assistant chatbot sidebar"
      className="flex h-[540px] flex-col overflow-hidden border-t border-white/15 bg-[#050505] lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] lg:border-l lg:border-t-0"
    >
      {/* Fixed Top Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/15 px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-xs font-medium text-white">AI Assistant</p>
          <p className="truncate font-mono text-[10px] text-muted">
            {uploadedFileName ?? manual.productName}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex rounded border border-white/15 bg-black p-0.5 text-[10px]">
            {(["chat", "agent"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={cn(
                  "rounded px-2 py-0.5 uppercase transition",
                  mode === m ? "bg-white font-medium text-black" : "text-muted hover:text-white"
                )}
              >
                {m}
              </button>
            ))}
          </div>
          <button
            type="button"
            title="Clear chat"
            aria-label="Clear chat"
            onClick={() =>
              setMessages([
                {
                  id: "cleared",
                  role: "assistant",
                  content: "Chat cleared. Your manual and version history are intact.",
                  meta: "ready",
                },
              ])
            }
            className="rounded border border-white/15 bg-black p-1 text-muted transition hover:border-white hover:text-white"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Compact Single-Row Quick Prompts */}
      <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-white/10 px-3 py-2">
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp.label}
            type="button"
            disabled={busy}
            onClick={() => void sendPrompt(qp.prompt)}
            className="shrink-0 rounded border border-white/15 bg-black px-2 py-1 text-[10px] text-neutral-300 transition hover:border-white hover:text-white disabled:opacity-50"
          >
            {qp.label}
          </button>
        ))}
      </div>

      {/* Scrollable Chatting Area */}
      <div ref={listRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={cn(
              "rounded-lg border px-3 py-2 text-xs leading-relaxed",
              msg.role === "user"
                ? "ml-6 border-white/30 bg-white/10 text-white"
                : "mr-3 border-white/10 bg-black text-neutral-200"
            )}
          >
            <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-muted">
              <span>{msg.role === "user" ? loginId : "assistant"}</span>
              {msg.meta && <span>{msg.meta}</span>}
            </div>
            <p className="whitespace-pre-wrap break-words">{msg.content}</p>
            {msg.suggestedPatch && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {msg.appliedVersion ? (
                  <>
                    <span className="rounded border border-white/25 px-2 py-0.5 font-mono text-[10px] text-white">
                      Recorded v{msg.appliedVersion}
                    </span>
                    <button
                      type="button"
                      onClick={onUndo}
                      className="inline-flex items-center gap-1 rounded border border-white/20 bg-black px-2 py-0.5 text-[10px] text-white hover:border-white"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Undo
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onApplyPatch(msg.suggestedPatch!, "AI: Applied suggestion")}
                    className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[10px] font-medium text-black hover:bg-neutral-200"
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    Apply
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {busy && (
          <div ref={loaderRef} className="flex items-center gap-1 px-2 py-1" aria-label="Thinking">
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
          </div>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="mx-3 mb-2 shrink-0 rounded border border-white/25 bg-white/5 px-2.5 py-1.5 text-[11px] text-white"
        >
          {error}
        </p>
      )}

      {/* Pinned Bottom Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className="flex shrink-0 items-end gap-2 border-t border-white/15 p-3"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.cdr,.txt,.md,.json"
          onChange={handleFileSelect}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Attach PDF, CDR, or text"
          aria-label="Attach reference document"
          className="rounded-lg border border-white/15 bg-black p-2 text-muted transition hover:border-white hover:text-white"
        >
          <Paperclip className="h-4 w-4" />
        </button>
        <textarea
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void sendPrompt(input);
            }
          }}
          placeholder="Message or paste content (Enter to send)..."
          className="max-h-28 min-h-[36px] flex-1 resize-y rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white placeholder:text-neutral-600 focus:border-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          aria-label="Send message"
          className="rounded-lg bg-white p-2 text-black transition hover:bg-neutral-200 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </aside>
  );
}
