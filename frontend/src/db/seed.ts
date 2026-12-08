import { eq } from "drizzle-orm";
import { DEFAULT_USER, ensureDatabaseReady } from "@/db";
import { manualRevisions, manuals } from "@/db/schema";
import { SAMPLE_MANUALS } from "@/features/manual/data/sample-manuals";

async function seed() {
  const db = await ensureDatabaseReady();
  const base = SAMPLE_MANUALS[0]!.manual;
  const now = Date.now();

  const existingManual = await db
    .select({ id: manuals.id })
    .from(manuals)
    .where(eq(manuals.ownerId, DEFAULT_USER.id))
    .limit(1);

  if (existingManual.length === 0) {
    const manualId = "manual-default-01";
    await db.insert(manuals).values({
      id: manualId,
      ownerId: DEFAULT_USER.id,
      productName: base.productName,
      brandName: base.brandName,
      layout: base.layout,
      currentVersion: 1,
      dataJson: JSON.stringify(base),
      createdAt: now,
      updatedAt: now,
    });

    await db.insert(manualRevisions).values({
      id: "rev-seed-1",
      manualId,
      version: 1,
      source: "initial",
      summary: `Seeded ${base.productName}`,
      changedFieldsJson: "[]",
      snapshotJson: JSON.stringify(base),
      createdAt: now,
    });
  }

  console.log("Database schema ready and seeded for:", DEFAULT_USER.loginId);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
