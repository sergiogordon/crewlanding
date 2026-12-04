import { ArrowUpRight } from "lucide-react";
import { crmPublicUrl, crmRequest } from "@/lib/crm";
import { getSession } from "@/lib/auth";
import { CrmOutageToggle } from "./crm-outage-toggle";

/** Shows whether the agency CRM (outside Vercel) is accepting leads, with a demo outage switch. */
export async function CrmPanel() {
  const url = crmPublicUrl();
  if (!url) {
    return (
      <div className="card flex items-center gap-3 px-4 py-3 text-sm">
        <span className="size-2 rounded-full bg-black/20" aria-hidden />
        <span className="text-muted">CRM not configured. Leads stay in this dashboard.</span>
      </div>
    );
  }
  const [res, session] = await Promise.all([crmRequest("/status"), getSession()]);
  const status = res?.ok ? ((await res.json()) as { outage: boolean }) : null;
  const tone = status === null ? "bg-black/30" : status.outage ? "bg-amber-500" : "bg-emerald-500";
  const label = status === null ? "Can't reach the CRM" : status.outage ? "Simulated outage: CRM returns 503, the workflow retries" : "Accepting leads";
  return (
    <div className="card flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
      <span className={`size-2 shrink-0 rounded-full ${tone}`} aria-hidden />
      <span className="min-w-0">
        <span className="font-medium">Agency CRM</span> <span className="text-muted">(Cloudflare Worker) · {label}</span>
      </span>
      <div className="ml-auto flex items-center gap-2">
        {process.env.DEMO_ENABLE_SHARED_OUTAGE === "true" && session?.kind === "demo" && status && <CrmOutageToggle on={status.outage} />}
        <a href={url} target="_blank" rel="noreferrer" className="btn-ghost px-2.5 py-1.5 text-xs">
          Open CRM <ArrowUpRight className="size-3.5" aria-hidden />
        </a>
      </div>
    </div>
  );
}
