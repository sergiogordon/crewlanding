// Store a human-readable service summary in the existing quote column so older
// quotes, the lead inbox, and notifications all continue to work.
const separator = " · ";
export const MAX_QUOTE_SERVICES = 6;

export function toggleQuoteService(current: readonly string[], option: string, multiple: boolean): string[] {
  if (!multiple) return [option];
  if (!option) return current.includes("") ? [] : [""];
  if (current.includes(option)) return current.filter((service) => service !== option);
  return [...current.filter(Boolean), option].slice(0, MAX_QUOTE_SERVICES);
}

export function orderedQuoteServices(selected: readonly string[], offered: readonly string[]): string[] {
  const wanted = new Set(selected);
  return [...new Set(offered)].filter((service) => service && wanted.has(service)).slice(0, MAX_QUOTE_SERVICES);
}

export function formatQuoteServices(services: readonly string[]): string {
  return services.filter(Boolean).join(separator);
}

export function splitQuoteServices(summary: string | null): string[] {
  return summary ? summary.split(separator).filter(Boolean) : [];
}
