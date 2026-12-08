import { redirect } from "next/navigation";
import { LogoutButton } from "@/features/auth/components/LogoutButton";
import { getServerSession } from "@/features/auth/server/session";
import { DynamicManualWorkbench } from "@/features/manual/components/DynamicManualWorkbench";

export const dynamic = "force-dynamic";

export default async function WorkspacePage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/");
  }

  return (
    <div className="min-h-screen bg-black text-white">
      <header className="sticky top-0 z-30 border-b border-white/15 bg-black">
        <div className="flex h-14 items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs font-semibold tracking-wider text-white">
              MANUAL STUDIO
            </span>
            <span className="font-mono text-xs text-muted">{session.loginId}</span>
          </div>
          <LogoutButton />
        </div>
      </header>

      <DynamicManualWorkbench session={session} />
    </div>
  );
}
