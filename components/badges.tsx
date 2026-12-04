import clsx from "clsx";

const LEAD: Record<string, string> = {
  new: "bg-blue-50 text-blue-700 ring-blue-200",
  contacted: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  overdue: "bg-amber-50 text-amber-800 ring-amber-200",
  stale: "bg-zinc-100 text-zinc-600 ring-zinc-200",
};
const CRM: Record<string, string> = {
  pending: "text-zinc-500",
  synced: "text-emerald-700",
  retrying: "text-amber-700",
  failed: "text-red-700",
  skipped: "text-zinc-500",
};

export function LeadBadge({ status }: { status: string }) {
  return <span className={clsx("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", LEAD[status] ?? LEAD.stale)}>{status}</span>;
}

export function CrmBadge({ status }: { status: string }) {
  const label = { pending: "CRM pending", synced: "In CRM", retrying: "CRM retrying", failed: "CRM failed", skipped: "No CRM" }[status] ?? status;
  return <span className={clsx("text-xs font-medium", CRM[status])}>{label}</span>;
}

export function ago(iso: string | Date) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.max(s, 0)}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

export function windowLabel(min: number) {
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.round(min / 60)} h`;
  return `${Math.round(min / 1440)} day${min >= 2880 ? "s" : ""}`;
}
