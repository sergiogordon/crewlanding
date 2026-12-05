import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <div className="max-w-sm text-center">
        <p className="font-mono text-sm text-muted-foreground">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">No site lives at this address</h1>
        <p className="mt-2 text-muted-foreground">The business may not have launched yet, or the address is mistyped.</p>
        <Link href="/" className="btn-ghost mt-6">Go to LocalSiteKit</Link>
      </div>
    </main>
  );
}
