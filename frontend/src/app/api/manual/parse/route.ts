import { NextResponse } from "next/server";
import { getServerSession } from "@/features/auth/server/session";
import { parseUploadedDocument } from "@/features/manual/server/document-parser";

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
      }
      const arrayBuf = await file.arrayBuffer();
      const result = await parseUploadedDocument(new Uint8Array(arrayBuf), file.name);
      return NextResponse.json(result);
    }

    const body = (await request.json()) as { fileName?: string; content?: string };
    const text = typeof body.content === "string" ? body.content : "";
    if (!text.trim()) {
      return NextResponse.json({ error: "Content cannot be empty." }, { status: 400 });
    }
    const bytes = new TextEncoder().encode(text);
    const result = await parseUploadedDocument(bytes, body.fileName ?? "product-notes.txt");
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to parse uploaded document.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
