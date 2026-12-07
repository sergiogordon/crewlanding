import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { getSession, tenantForSession } from "@/lib/auth";

// WALKTHROUGH: signed-in dashboard users only (not the public quote flow). The file goes from the browser
// straight to Vercel Blob; this route only decides who may upload, where, what type and how big.
/** Issues short-lived client-upload tokens for logos, only to the org that owns the tenant. */
export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const session = await getSession();
        if (!session) throw new Error("Sign in to upload.");
        const { tenantId } = JSON.parse(clientPayload || "{}") as { tenantId?: string };
        const t = tenantId ? await tenantForSession(tenantId, session) : null;
        if (!t || !pathname.startsWith(`logos/${t.id}/`)) throw new Error("Not allowed.");
        return {
          allowedContentTypes: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"],
          maximumSizeInBytes: 2 * 1024 * 1024,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({ tenantId: t.id }),
        };
      },
      onUploadCompleted: async () => {
        // Saved by the dashboard's saveLogo action after upload; nothing to do here.
      },
    });
    return NextResponse.json(json);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
