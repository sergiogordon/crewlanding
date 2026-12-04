import Link from "next/link";
import { Suspense } from "react";
import { SignInForms } from "./sign-in-forms";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export const metadata = { title: "Sign in · LocalSiteKit" };

export default function SignInPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-panel px-5 py-10">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex items-center gap-2 font-semibold tracking-tight">
          <span className="grid size-8 place-items-center rounded-lg bg-ink text-xs text-white">LS</span> LocalSiteKit
        </Link>
        <Suspense fallback={<div className="card h-80 animate-pulse" />}>
          <MaybeRedirect />
          <SignInForms />
        </Suspense>
      </div>
    </main>
  );
}

async function MaybeRedirect() {
  if (await getSession()) redirect("/dashboard");
  return null;
}
