import { NextResponse } from "next/server";
import { getServerSession } from "@/features/auth/server/session";
import { manualExportRequestSchema } from "@/features/manual/schemas/manual.schema";
import {
  generateManualEps,
  generateManualPdf,
  generateManualSvg,
} from "@/features/manual/server/manual-exporter";

function safeSlug(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "product-manual";
}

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

  const parsed = manualExportRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid manual export request." },
      { status: 400 }
    );
  }

  const { format, imposeBottomRow, manual } = parsed.data;
  const slug = safeSlug(manual.productName);

  try {
    if (format === "pdf" || format === "curve-pdf") {
      const pdfBytes = await generateManualPdf(
        manual,
        format === "curve-pdf" ? "curve" : "standard",
        imposeBottomRow
      );
      const fileName = format === "curve-pdf" ? `${slug}-curve.pdf` : `${slug}.pdf`;
      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${fileName}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "svg") {
      const svg = await generateManualSvg(manual, imposeBottomRow);
      return new NextResponse(svg, {
        status: 200,
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Content-Disposition": `attachment; filename="${slug}-corel-vector.svg"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const eps = await generateManualEps(manual, imposeBottomRow);
    return new NextResponse(eps, {
      status: 200,
      headers: {
        "Content-Type": "application/postscript; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}-curves.eps"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Manual export failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
