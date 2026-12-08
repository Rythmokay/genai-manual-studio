import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/features/auth/server/session";
import { productManualSchema } from "@/features/manual/schemas/manual.schema";
import {
  buildManualSystemPrompt,
  extractJsonPatchFromLlm,
  interpretManualInstruction,
} from "@/features/manual/server/manual-assistant";

const GENAI_API_URL = process.env.GENAI_API_URL ?? "http://127.0.0.1:8080";

const manualChatRequestSchema = z.object({
  mode: z.enum(["chat", "agent"]).default("chat"),
  prompt: z.string().trim().min(1, "Prompt cannot be empty.").max(12000),
  temperature: z.number().min(0).max(2).optional(),
  manual: productManualSchema,
  uploadedExcerpt: z.string().max(8000).optional(),
});

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = manualChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid chat request." },
      { status: 400 }
    );
  }

  const { mode, prompt, temperature, manual, uploadedExcerpt = "" } = parsed.data;
  const systemPrompt = buildManualSystemPrompt(manual, uploadedExcerpt);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);

  try {
    const isAgent = mode === "agent";
    const endpoint = isAgent ? "/v1/agent/run" : "/v1/chat";
    const upstreamPayload = isAgent
      ? { prompt: `${systemPrompt}\n\nUser instruction: ${prompt}` }
      : {
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: prompt },
          ],
          temperature: temperature ?? 0.25,
        };

    const upstream = await fetch(`${GENAI_API_URL}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(upstreamPayload),
      signal: controller.signal,
    });

    if (!upstream.ok) {
      const resolved = await interpretManualInstruction(prompt, manual, uploadedExcerpt);
      return NextResponse.json({
        reply: resolved.reply,
        meta: "manual-ai",
        suggestedPatch: resolved.patch,
        autoApply: Boolean(resolved.patch),
      });
    }

    const rawText = isAgent
      ? ((await upstream.json()) as { answer: string }).answer
      : ((await upstream.json()) as { message: { content: string }; model: string }).message
          .content;

    // When Rust backend is in mock mode, use our trained local manual interpreter
    if (rawText.startsWith("[mock:")) {
      const resolved = await interpretManualInstruction(prompt, manual, uploadedExcerpt);
      return NextResponse.json({
        reply: resolved.reply,
        meta: "manual-ai",
        suggestedPatch: resolved.patch,
        autoApply: Boolean(resolved.patch),
      });
    }

    // Real LLM response: parse structured { reply, patch } JSON if returned
    const structured = extractJsonPatchFromLlm(rawText);
    if (structured) {
      return NextResponse.json({
        reply: structured.reply,
        meta: isAgent ? "rust:agent" : "rust:llm",
        suggestedPatch: structured.patch,
        autoApply: Boolean(structured.patch),
      });
    }

    return NextResponse.json({
      reply: rawText,
      meta: isAgent ? "rust:agent" : "rust:llm",
      autoApply: false,
    });
  } catch {
    const resolved = await interpretManualInstruction(prompt, manual, uploadedExcerpt);
    return NextResponse.json({
      reply: resolved.reply,
      meta: "manual-ai",
      suggestedPatch: resolved.patch,
      autoApply: Boolean(resolved.patch),
    });
  } finally {
    clearTimeout(timeout);
  }
}
