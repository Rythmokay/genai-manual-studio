"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import anime from "animejs";
import gsap from "gsap";
import { Eye, EyeOff } from "lucide-react";
import { loginSchema } from "@/features/auth/schemas/auth.schema";
import { cleanupAnime, prefersReducedMotion } from "@/shared/lib/motion";

interface AuthCardProps {
  redirectTo?: string;
}

export function AuthCard({ redirectTo = "/workspace" }: AuthCardProps) {
  const router = useRouter();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const lineRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const el = cardRef.current;
    const lineEl = lineRef.current;
    if (!el || prefersReducedMotion()) {
      return;
    }

    const gsapCtx = gsap.context(() => {
      gsap.from(el, {
        y: 12,
        opacity: 0,
        duration: 0.4,
        ease: "power2.out",
        clearProps: "transform",
      });
    }, cardRef);

    const lineAnim = lineEl
      ? anime({
          targets: lineEl,
          scaleX: [0, 1],
          duration: 550,
          easing: "easeOutExpo",
        })
      : null;

    return () => {
      gsapCtx.revert();
      if (lineEl) {
        cleanupAnime(lineAnim, lineEl);
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  function triggerShake() {
    if (!cardRef.current || prefersReducedMotion()) return;
    gsap.fromTo(
      cardRef.current,
      { x: -5 },
      { x: 0, duration: 0.3, ease: "power2.out", clearProps: "transform" }
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setServerError(null);

    const parsed = loginSchema.safeParse({ loginId, password });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0]?.toString() ?? "form";
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      triggerShake();
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
        signal: controller.signal,
      });

      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setServerError(body.error ?? "Invalid credentials.");
        triggerShake();
        return;
      }

      router.push(redirectTo);
      router.refresh();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setServerError("Unable to reach authentication service.");
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      ref={cardRef}
      className="w-full max-w-sm rounded-xl border border-white/15 bg-surface p-7"
    >
      <div
        ref={lineRef}
        className="mb-6 h-px w-full origin-left bg-white/30"
        aria-hidden="true"
      />

      <h1 className="text-lg font-medium tracking-tight text-white">Sign in</h1>

      {serverError && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-white/25 bg-white/5 px-3 py-2 text-xs text-white"
        >
          {serverError}
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
        <div>
          <label htmlFor="loginId" className="mb-1.5 block text-xs text-muted">
            Login ID
          </label>
          <input
            id="loginId"
            name="loginId"
            type="text"
            autoComplete="username"
            placeholder="rythmjagga@gmail.com"
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            className="w-full rounded-lg border border-white/15 bg-black px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-600 focus:border-white focus:outline-none"
          />
          {fieldErrors.loginId && (
            <p className="mt-1 text-xs text-neutral-300">{fieldErrors.loginId}</p>
          )}
        </div>

        <div>
          <label htmlFor="password" className="mb-1.5 block text-xs text-muted">
            Password
          </label>
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-black px-3.5 py-2.5 pr-10 text-sm text-white placeholder:text-neutral-600 focus:border-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted transition hover:text-white"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.password && (
            <p className="mt-1 text-xs text-neutral-300">{fieldErrors.password}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 w-full rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-black transition hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </div>
  );
}
