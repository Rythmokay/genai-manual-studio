import { NextResponse } from "next/server";
import { getServerSession } from "@/features/auth/server/session";
import { ragRequestSchema } from "@/features/studio/schemas/studio.schema";

const GENAI_API_URL = process.env.GENAI_API_URL ?? "http://127.0.0.1:8080";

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

  const parsed = ragRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid RAG request." },
      { status: 400 }
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    if (parsed.data.action === "ingest") {
      const upstream = await fetch(`${GENAI_API_URL}/v1/rag/ingest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_id: parsed.data.sourceId,
          text: parsed.data.text,
          metadata: { owner: session.loginId },
        }),
        signal: controller.signal,
      });

      if (!upstream.ok) {
        return NextResponse.json(
          { error: `Rust RAG ingest failed (${upstream.status}).` },
          { status: 502 }
        );
      }

      const data = (await upstream.json()) as { chunks_indexed: number };
      return NextResponse.json({
        message: `Indexed ${data.chunks_indexed} chunk(s) into Rust vector store.`,
      });
    }

    const upstream = await fetch(`${GENAI_API_URL}/v1/rag/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: parsed.data.question }),
      signal: controller.signal,
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Rust RAG query failed (${upstream.status}).` },
        { status: 502 }
      );
    }

    const data = (await upstream.json()) as {
      answer: string;
      citations: Array<{ source_id: string; score: number }>;
    };
    return NextResponse.json({
      answer: data.answer,
      meta: `citations: ${data.citations.length}`,
    });
  } catch {
    return NextResponse.json({
      message: `[bff-offline-preview] Start Rust server via "cargo run -p genai-cli -- serve" at ${GENAI_API_URL}.`,
      answer: `[bff-offline-preview] Rust genai-server is not listening at ${GENAI_API_URL}. Start it to run live RAG queries.`,
      meta: "offline-preview",
    });
  } finally {
    clearTimeout(timeout);
  }
}
