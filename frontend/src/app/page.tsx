import { redirect } from "next/navigation";
import { AuthCard } from "@/features/auth/components/AuthCard";
import { getServerSession } from "@/features/auth/server/session";

export const dynamic = "force-dynamic";

/**
 * Minimalist black-and-white login home page (Server Component).
 */
export default async function HomePage() {
  const session = await getServerSession();
  if (session) {
    redirect("/workspace");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-black px-4">
      <AuthCard redirectTo="/workspace" />
    </main>
  );
}
