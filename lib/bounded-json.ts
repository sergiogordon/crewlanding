type ReadResult = { status: "ok"; value: unknown } | { status: "invalid" | "too_large" };

/** Read no more than the allowed number of bytes, including streamed HTTP requests. */
export async function readBoundedJson(request: Request, maxBytes: number): Promise<ReadResult> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) return { status: "too_large" };
  if (!request.body) return { status: "invalid" };
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => undefined);
        return { status: "too_large" };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return { status: "ok", value: JSON.parse(text) as unknown };
  } catch {
    return { status: "invalid" };
  } finally {
    reader.releaseLock();
  }
}
