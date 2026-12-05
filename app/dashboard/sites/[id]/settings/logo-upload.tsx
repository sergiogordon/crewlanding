"use client";

import { useState, useTransition } from "react";
import { upload } from "@vercel/blob/client";
import { ImageUp, Loader2 } from "lucide-react";
import { saveLogo } from "@/lib/actions";

export function LogoUpload({ tenantId, current, blobReady }: { tenantId: string; current: string | null; blobReady: boolean }) {
  const [url, setUrl] = useState(current);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  async function onFile(file: File) {
    setMsg("");
    if (!file.type.startsWith("image/")) return setMsg("Choose an image file.");
    if (file.size > 2 * 1024 * 1024) return setMsg("Keep logos under 2 MB.");
    start(async () => {
      try {
        // Client upload: the browser sends the file straight to Blob; our route only issues a scoped token.
        const blob = await upload(`logos/${tenantId}/${file.name}`, file, {
          access: "public",
          handleUploadUrl: "/api/blob",
          clientPayload: JSON.stringify({ tenantId }),
        });
        const r = await saveLogo(tenantId, blob.url);
        if (r?.error) setMsg(r.error);
        else { setUrl(blob.url); setMsg("Logo updated on the live site."); }
      } catch (err) {
        setMsg(err instanceof Error ? err.message : "Upload failed.");
      }
    });
  }

  return (
    <div className="card h-fit space-y-4 p-5">
      <div>
        <h2 className="font-semibold">Logo</h2>
        <p className="text-sm text-muted-foreground">Square images look best. PNG, JPG, WebP or SVG up to 2 MB.</p>
      </div>
      <div className="grid aspect-square w-28 place-items-center overflow-hidden rounded-xl border border-line bg-panel">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="Current logo" className="size-full object-cover" /> : <ImageUp className="size-6 text-muted-foreground" aria-hidden />}
      </div>
      {blobReady ? (
        <label className="btn-ghost w-full cursor-pointer">
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImageUp className="size-4" aria-hidden />} {pending ? "Uploading…" : "Upload logo"}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" disabled={pending}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
        </label>
      ) : (
        <p className="text-sm text-muted-foreground">Uploads turn on when a Blob store is connected to this deployment.</p>
      )}
      {msg && <p className="text-sm" role="status">{msg}</p>}
    </div>
  );
}
