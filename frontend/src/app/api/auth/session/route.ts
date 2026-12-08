import { NextResponse } from "next/server";
import { getServerSession } from "@/features/auth/server/session";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    user: {
      id: session.sub,
      loginId: session.loginId,
      displayName: session.displayName,
      role: session.role,
      expiresAt: session.exp,
    },
  });
}
