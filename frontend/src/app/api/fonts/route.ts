import { NextResponse } from "next/server";
import { getServerSession } from "@/features/auth/server/session";
import { getGoogleFontsCatalog } from "@/features/manual/server/google-fonts";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const fonts = await getGoogleFontsCatalog();
  return NextResponse.json({
    total: fonts.length,
    fonts,
  });
}
