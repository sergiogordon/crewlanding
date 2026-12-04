import { one } from "@/lib/db";

/** Serves photos and renderings stored in Postgres (local development, no Blob token). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z]+_[A-Za-z0-9_]+$/.test(id)) return new Response("Not found", { status: 404 });
  const row = await one<{ data: string | null; content_type: string }>("select data, content_type from media where id = $1", [id]);
  if (!row?.data) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(row.data, "base64"), {
    headers: { "content-type": row.content_type, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}
