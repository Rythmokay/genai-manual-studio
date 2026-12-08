import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { getServerSession } from "@/features/auth/server/session";
import { SAMPLE_MANUALS } from "@/features/manual/data/sample-manuals";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspaceRoot = path.resolve(process.cwd(), "..");
  const samples = SAMPLE_MANUALS.map((sample) => {
    const filePath = path.join(workspaceRoot, sample.fileName);
    let sizeBytes: number | null = null;
    try {
      const stat = fs.statSync(filePath);
      sizeBytes = stat.size;
    } catch {
      sizeBytes = null;
    }
    return {
      ...sample,
      existsInWorkspace: sizeBytes !== null,
      sizeBytes,
    };
  });

  return NextResponse.json({ samples });
}
