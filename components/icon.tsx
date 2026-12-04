import {
  Leaf, Sprout, Trees, Shovel, Droplets, Wrench, Hammer, Home, Shield, Sparkles, Sun, Snowflake, Truck, Flame, Zap,
  Paintbrush, Ruler, Calendar, type LucideIcon,
} from "lucide-react";

const MAP: Record<string, LucideIcon> = {
  leaf: Leaf, sprout: Sprout, trees: Trees, shovel: Shovel, droplets: Droplets, wrench: Wrench, hammer: Hammer, home: Home,
  shield: Shield, sparkles: Sparkles, sun: Sun, snowflake: Snowflake, truck: Truck, flame: Flame, zap: Zap,
  paintbrush: Paintbrush, ruler: Ruler, calendar: Calendar,
};

export function ServiceIcon({ name, className }: { name: string; className?: string }) {
  const I = MAP[name] ?? Wrench;
  return <I className={className} aria-hidden />;
}
