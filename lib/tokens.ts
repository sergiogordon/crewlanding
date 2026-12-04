/** Hook token the quote workflow waits on; the dashboard resumes it. Pure, so the workflow bundle can import it. */
export function contactedToken(quoteId: string) {
  return `quote:${quoteId}:contacted`;
}
