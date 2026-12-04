import Link from "next/link";
import { Suspense } from "react";
import { Inbox, LayoutGrid, LogOut, Plus } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { signOut } from "@/lib/actions";

export const metadata = { title: "Dashboard · LocalSiteKit" };

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-panel">
      <Suspense fallback={<TopBar />}>
        <SessionBar />
      </Suspense>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <Suspense fallback={<div className="space-y-3"><div className="h-8 w-48 animate-pulse rounded bg-black/5" /><div className="card h-64 animate-pulse" /></div>}>
          {children}
        </Suspense>
      </div>
    </div>
  );
}

async function SessionBar() {
  const s = await requireSession();
  return <TopBar orgName={s.orgName} kind={s.kind} />;
}

function TopBar({ orgName, kind }: { orgName?: string; kind?: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <Link href="/dashboard" className="mr-2 flex items-center gap-2 font-semibold tracking-tight">
          <span className="grid size-7 place-items-center rounded-md bg-ink text-[11px] text-white">LS</span>
          <span className="hidden sm:inline">LocalSiteKit</span>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          <Link href="/dashboard" aria-label="Sites" className="flex min-h-11 min-w-11 items-center justify-center sm:justify-start gap-1.5 rounded-md px-3 py-1.5 text-muted hover:bg-panel hover:text-ink"><LayoutGrid className="size-4" aria-hidden /> <span className="hidden sm:inline">Sites</span></Link>
          <Link href="/dashboard/inbox" aria-label="Owner inbox" className="flex min-h-11 min-w-11 items-center justify-center sm:justify-start gap-1.5 rounded-md px-3 py-1.5 text-muted hover:bg-panel hover:text-ink"><Inbox className="size-4" aria-hidden /> <span className="hidden sm:inline">Owner inbox</span></Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {orgName && <span className="hidden max-w-[16rem] truncate text-sm text-muted md:inline">{orgName}{kind === "sandbox" ? " · sandbox" : ""}</span>}
          <Link href="/dashboard/new" aria-label="New site" className="btn-primary min-w-11 justify-center px-3 py-1.5"><Plus className="size-4" aria-hidden /> <span className="hidden sm:inline">New site</span></Link>
          {orgName && (
            <form action={signOut}>
              <button className="grid size-11 place-items-center rounded-md text-muted hover:bg-panel hover:text-ink" aria-label="Sign out" title="Sign out"><LogOut className="size-4" aria-hidden /></button>
            </form>
          )}
        </div>
      </div>
    </header>
  );
}
