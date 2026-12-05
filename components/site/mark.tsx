import { Droplets, Leaf, Mountain, Wrench, Zap } from "lucide-react";
import type { Treatment } from "@/lib/trades";

export function SiteMark({ treatment, className }: { treatment: Treatment; className?: string }) {
  const Icon = treatment === "landscaping" ? Leaf : treatment === "plumbing" ? Droplets : treatment === "roofing" ? Mountain : treatment === "electrical" ? Zap : Wrench;
  return <Icon className={className} strokeWidth={1.75} aria-hidden />;
}
