export const MAX_SIDE = 10000;
export const MAX_PIXELS = 50_000_000;

const parse = (v) => (/^\d+$/.test(String(v).trim()) ? Number(v) : NaN);

/**
 * Output size for one image. With the lock on, the side typed last (`driver`)
 * is kept and the other follows each image's own shape.
 */
export function targetSize(source, { width, height, locked, driver }) {
  let w = parse(width);
  let h = parse(height);
  if (locked) {
    if (driver === 'height') w = Math.max(1, Math.round((h * source.width) / source.height));
    else h = Math.max(1, Math.round((w * source.height) / source.width));
  }
  if (!(w >= 1) || !(h >= 1)) return { error: 'Enter a whole number of pixels, 1 or more.' };
  if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) {
    return { error: `${w} × ${h} is too large. Keep each side under ${MAX_SIDE} px and the total under 50 megapixels.` };
  }
  return { width: w, height: h };
}
