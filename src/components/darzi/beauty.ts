/**
 * "Beauty camera" for the customer's photo, done in the browser on a canvas: smooths skin (small
 * blemishes and pores) while keeping eyes, brows, hair and outlines sharp, then adds a soft, warm
 * brightening. Fast enough to run on every camera frame at preview size.
 */

export type BeautyLevel = 0 | 1 | 2;
export const BEAUTY_LEVELS: { level: BeautyLevel; label: string }[] = [
  { level: 0, label: "Off" },
  { level: 1, label: "Natural" },
  { level: 2, label: "Glow" },
];

/** Box blur of one channel-interleaved RGBA buffer, horizontal then vertical (sliding window). */
function boxBlur(src: Uint8ClampedArray, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h * 3);
  const out = new Float32Array(w * h * 3);
  const span = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += src[(y * w + Math.min(w - 1, Math.max(0, k))) * 4 + c];
      for (let x = 0; x < w; x++) {
        tmp[(y * w + x) * 3 + c] = acc / span;
        const add = Math.min(w - 1, x + r + 1), sub = Math.max(0, x - r);
        acc += src[(y * w + add) * 4 + c] - src[(y * w + sub) * 4 + c];
      }
    }
  }
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += tmp[(Math.min(h - 1, Math.max(0, k)) * w + x) * 3 + c];
      for (let y = 0; y < h; y++) {
        out[(y * w + x) * 3 + c] = acc / span;
        const add = Math.min(h - 1, y + r + 1), sub = Math.max(0, y - r);
        acc += tmp[(add * w + x) * 3 + c] - tmp[(sub * w + x) * 3 + c];
      }
    }
  }
  return out;
}

/** How much a pixel looks like skin (0–1), from its YCbCr chroma; works across skin tones. */
function skinness(r: number, g: number, b: number) {
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  const inside = (v: number, lo: number, hi: number, soft: number) => Math.min(1, Math.max(0, Math.min(v - lo, hi - v) / soft + 0.5));
  return inside(cb, 77, 130, 8) * inside(cr, 130, 178, 8);
}

/** Applies the beauty filter in place to the canvas's pixels. */
export function beautifyCanvas(canvas: HTMLCanvasElement, level: BeautyLevel) {
  if (!level) return;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const w = canvas.width, h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const strength = level === 1 ? 0.6 : 0.9;
  const r = Math.max(2, Math.round((Math.min(w, h) / 110) * (level === 1 ? 1 : 1.4)));
  // Two box blurs ≈ a soft Gaussian.
  const once = boxBlur(d, w, h, r);
  const tmp = new Uint8ClampedArray(d.length);
  for (let i = 0, j = 0; i < tmp.length; i += 4, j += 3) {
    tmp[i] = once[j];
    tmp[i + 1] = once[j + 1];
    tmp[i + 2] = once[j + 2];
  }
  const blur = boxBlur(tmp, w, h, r);

  const lift = level === 1 ? 0.05 : 0.1; // brightening
  const sat = level === 1 ? 1.06 : 1.1;
  for (let i = 0, j = 0; i < d.length; i += 4, j += 3) {
    let R = d[i], G = d[i + 1], B = d[i + 2];
    const bR = blur[j], bG = blur[j + 1], bB = blur[j + 2];
    // Small differences from the blur are blemishes and pores: smoothed. Big ones are features
    // (eyes, brows, lips, outlines): kept.
    const diff = Math.abs(0.299 * (R - bR) + 0.587 * (G - bG) + 0.114 * (B - bB));
    const keep = Math.min(1, Math.max(0, (diff - 18) / 24));
    const wgt = strength * skinness(R, G, B) * (1 - keep);
    R += (bR - R) * wgt;
    G += (bG - G) * wgt;
    B += (bB - B) * wgt;
    // Soft brightening (more in the shadows), a touch of warmth and colour.
    R += (255 - R) * lift;
    G += (255 - G) * lift;
    B += (255 - B) * lift * 0.8;
    const L = 0.299 * R + 0.587 * G + 0.114 * B;
    R = L + (R - L) * sat + 2 * level;
    G = L + (G - L) * sat;
    B = L + (B - L) * sat - 2 * level;
    d[i] = R;
    d[i + 1] = G;
    d[i + 2] = B;
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Draws `src` onto `canvas` at most `max` px on the long side (optionally mirrored, as a selfie
 * camera shows it) and applies the filter.
 */
export function drawBeautified(
  canvas: HTMLCanvasElement,
  src: CanvasImageSource,
  srcW: number,
  srcH: number,
  level: BeautyLevel,
  max: number,
  mirror = false,
) {
  const k = Math.min(1, max / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * k)), h = Math.max(1, Math.round(srcH * k));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  ctx.save();
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, 0, 0, w, h);
  ctx.restore();
  beautifyCanvas(canvas, level);
}
