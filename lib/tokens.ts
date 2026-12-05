/** Hook token the quote workflow waits on; the dashboard resumes it. Pure, so the workflow bundle can import it. */
export function contactedToken(quoteId: string) {
  return `quote:${quoteId}:contacted`;
}

/** Public, unguessable id for the customer's estimate page (/e/<token>). */
export function newEstimateToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
}
