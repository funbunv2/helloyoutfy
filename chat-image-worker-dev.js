// Dev-only worker: preserve the existing JPEG/WebP limits and alpha handling.
self.onmessage = async ({ data: { file, maxDim, maxBytes, square = false } }) => {
  let img;
  try {
    img = await createImageBitmap(file);
    const sw = img.width, sh = img.height;
    if (!sw || !sh) throw Error("Empty image");
    let scale = 1, quality = .82;
    for (let pass = 0; pass < 6; pass++) {
      const limit = maxDim * scale;
      const ratio = Math.min(1, limit / Math.max(sw, sh));
      const w = Math.max(1, Math.round(square ? limit : sw * ratio));
      const h = Math.max(1, Math.round(square ? limit : sh * ratio));
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw Error("Canvas unavailable");
      ctx.imageSmoothingQuality = "high";
      if (square) {
        const crop = Math.min(sw, sh);
        ctx.drawImage(img, (sw - crop) / 2, (sh - crop) / 2, crop, crop, 0, 0, w, h);
      } else ctx.drawImage(img, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h).data;
      let alpha = false;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 255) { alpha = true; break; }
      const type = alpha ? "image/webp" : "image/jpeg";
      let blob = await canvas.convertToBlob({ type, quality });
      while (blob.type === type && blob.size > maxBytes && quality > .4) {
        quality -= .12; blob = await canvas.convertToBlob({ type, quality });
      }
      if (blob.size <= maxBytes) {
        self.postMessage({ dataUrl: new FileReaderSync().readAsDataURL(blob) });
        return;
      }
      scale *= .72; quality = .75;
    }
    throw Error("Couldn't get that picture small enough");
  } catch (err) { self.postMessage({ error: err?.message || "Image compression failed" }); }
  finally { img?.close(); }
};
