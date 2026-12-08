import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDatabaseReady } from "@/db";
import { manualRevisions, manuals } from "@/db/schema";
import { getServerSession } from "@/features/auth/server/session";
import { productManualSchema } from "@/features/manual/schemas/manual.schema";

const saveRevisionSchema = z.object({
  id: z.string().min(1).max(120),
  version: z.number().int().positive(),
  timestamp: z.number().int().positive(),
  source: z.enum(["initial", "sample", "upload", "edit", "ai-chat", "restore"]),
  summary: z.string().trim().min(1).max(240),
  changedFields: z.array(z.string().max(64)).max(30),
  snapshot: productManualSchema,
});

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await ensureDatabaseReady();
  const manualId = `manual-${session.sub}`;
  const rows = await db
    .select()
    .from(manualRevisions)
    .where(eq(manualRevisions.manualId, manualId))
    .orderBy(desc(manualRevisions.version))
    .limit(40);

  return NextResponse.json({
    revisions: rows
      .map((r) => ({
        id: r.id,
        version: r.version,
        timestamp: r.createdAt,
        source: r.source,
        summary: r.summary,
        changedFields: JSON.parse(r.changedFieldsJson) as string[],
        snapshot: JSON.parse(r.snapshotJson),
      }))
      .reverse(),
  });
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

  const parsed = saveRevisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid revision payload." },
      { status: 400 }
    );
  }

  const db = await ensureDatabaseReady();
  const manualId = `manual-${session.sub}`;
  const rev = parsed.data;
  const now = Date.now();

  await db
    .insert(manuals)
    .values({
      id: manualId,
      ownerId: session.sub,
      productName: rev.snapshot.productName,
      brandName: rev.snapshot.brandName,
      layout: rev.snapshot.layout,
      currentVersion: rev.version,
      dataJson: JSON.stringify(rev.snapshot),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: manuals.id,
      set: {
        productName: rev.snapshot.productName,
        brandName: rev.snapshot.brandName,
        layout: rev.snapshot.layout,
        currentVersion: rev.version,
        dataJson: JSON.stringify(rev.snapshot),
        updatedAt: now,
      },
    });

  await db
    .insert(manualRevisions)
    .values({
      id: rev.id,
      manualId,
      version: rev.version,
      source: rev.source,
      summary: rev.summary,
      changedFieldsJson: JSON.stringify(rev.changedFields),
      snapshotJson: JSON.stringify(rev.snapshot),
      createdAt: rev.timestamp,
    })
    .onConflictDoNothing();

  return NextResponse.json({ ok: true, version: rev.version }, { status: 201 });
}
