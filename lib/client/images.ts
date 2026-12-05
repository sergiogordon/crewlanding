/**
 * Browser-side photo prep for the quote form. Phones produce 4 to 12 MB photos;
 * a vision model needs about 1600 px. Resizing here makes uploads fast on a
 * weak signal and keeps model input small. Videos never leave the device: we
 * pull three still frames out of them and upload those.
 */
const MAX_EDGE = 1600;

async function toJpeg(source: CanvasImageSource, w: number, h: number): Promise<Blob> {
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't prepare photos.");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't prepare that photo."))), "image/jpeg", 0.84));
}

export async function prepareImage(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("We couldn't read that photo. Try a JPEG or PNG.");
  }
  try {
    return await toJpeg(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

export async function videoFrames(file: File, count = 3): Promise<Blob[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error("We couldn't read that video. Try photos instead."));
      setTimeout(() => reject(new Error("That video took too long to load. Try photos instead.")), 15_000);
    });
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const frames: Blob[] = [];
    for (let i = 0; i < count; i++) {
      const at = duration * ((i + 0.5) / count);
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
        video.currentTime = Math.min(at, Math.max(0, duration - 0.05));
        setTimeout(resolve, 2500);
      });
      frames.push(await toJpeg(video, video.videoWidth || 1280, video.videoHeight || 720));
    }
    return frames;
  } finally {
    URL.revokeObjectURL(url);
    video.removeAttribute("src");
  }
}
