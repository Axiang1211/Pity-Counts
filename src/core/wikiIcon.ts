/** Try the original file without a stale thumbnail revision, then a small copy of the character art. */
export function iconSources(icon?: string, art?: string): string[] {
  const urls = new Set<string>();
  if (icon) {
    urls.add(icon);
    urls.add(icon.replace(/\/revision\/latest(?:\/scale-to-width-down\/\d+)?(?:\?.*)?$/, '/revision/latest'));
  }
  if (art) {
    urls.add(art.replace(/\/revision\/latest(?:\/scale-to-width-down\/\d+)?/, '/revision/latest/scale-to-width-down/128'));
  }
  return [...urls];
}

/** The wiki's missing-image tile can load successfully. It is opaque, pale grey, and has no colour. */
export function isPlaceholderTile(pixels: Uint8ClampedArray): boolean {
  let lightest = 0;
  let darkest = 255;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i]!;
    const g = pixels[i + 1]!;
    const b = pixels[i + 2]!;
    if (pixels[i + 3]! < 250 || Math.max(r, g, b) - Math.min(r, g, b) > 5) return false;
    lightest = Math.max(lightest, r);
    darkest = Math.min(darkest, r);
  }
  return darkest >= 160 && lightest - darkest >= 10;
}

export function isPlaceholderIcon(img: HTMLImageElement): boolean {
  const sample = document.createElement('canvas');
  sample.width = sample.height = 12;
  const ctx = sample.getContext('2d');
  if (!ctx) return false;
  try {
    ctx.drawImage(img, 0, 0, 12, 12);
    return isPlaceholderTile(ctx.getImageData(0, 0, 12, 12).data);
  } catch {
    // A browser that restricts canvas readback can still display the image.
    return false;
  }
}
