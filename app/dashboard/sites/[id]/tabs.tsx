"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

export function SiteTabs({ id }: { id: string }) {
  const path = usePathname();
  const base = `/dashboard/sites/${id}`;
  const tabs = [
    { href: base, label: "Content" },
    { href: `${base}/leads`, label: "Leads" },
    { href: `${base}/costs`, label: "Cost sheet" },
    { href: `${base}/settings`, label: "Business details" },
  ];
  return (
    <nav className="-mx-4 mt-5 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0" aria-label="Site sections">
      {tabs.map((t) => {
        const active = t.href === base ? path === base : path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
            className={clsx("whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition", active ? "border-ink text-ink" : "border-transparent text-muted-foreground hover:text-ink")}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
