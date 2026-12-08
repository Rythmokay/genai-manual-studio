import { NextResponse } from "next/server";
import { registerSchema } from "@/features/auth/schemas/auth.schema";
import { setSessionCookie } from "@/features/auth/server/session";
import { registerUser } from "@/features/auth/server/user-store";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid registration input." },
      { status: 400 }
    );
  }

  const outcome = await registerUser(
    parsed.data.loginId,
    parsed.data.displayName,
    parsed.data.password
  );
  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.message }, { status: 409 });
  }

  const session = await setSessionCookie({
    sub: outcome.user.id,
    loginId: outcome.user.loginId,
    displayName: outcome.user.displayName,
    role: outcome.user.role,
  });

  return NextResponse.json(
    {
      user: {
        id: session.sub,
        loginId: session.loginId,
        displayName: session.displayName,
        role: session.role,
      },
    },
    { status: 201 }
  );
}
