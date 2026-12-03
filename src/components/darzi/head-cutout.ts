// Cuts the customer's head (face and hair, no neck, clothes or background) out of their photo,
// in the browser, so the 3D figure can wear their real head. Uses MediaPipe's selfie multiclass
// segmenter (served from /mediapipe, loaded only when a photo is chosen). The photo never leaves
// the device for this.

/** Classes of the selfie multiclass model used here (0 background, 2 body skin, 4 clothes are dropped). */
const HAIR = 1, FACE = 3, OTHER = 5;

export type HeadCutout = {
  /** The head as seen in the photo, transparent around it. */
  front: HTMLCanvasElement;
  /** Same outline in the hair colour: the back of the head. */
  back: HTMLCanvasElement;
  /** width / height of both canvases. */
  aspect: number;
  /** Face (skin) box inside the canvas, as fractions of its width and height from the top-left. */
  face: { cx: number; top: number; bottom: number };
  /** Average face and hair colours, for the neck and hands and the back of the head. */
  skin: string;
  hair: string;
};

type Segmenter = { segment: (img: HTMLCanvasElement) => { categoryMask?: { getAsUint8Array(): Uint8Array; close(): void }; confidenceMasks?: { getAsFloat32Array(): Float32Array; close(): void }[]; close(): void } };

let segmenter: Promise<Segmenter> | null = null;

function loadSegmenter(): Promise<Segmenter> {
  segmenter ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import("@mediapipe/tasks-vision");
    const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
    const make = (delegate: "GPU" | "CPU") =>
      ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: "/mediapipe/selfie_multiclass_256x256.tflite", delegate },
        runningMode: "IMAGE",
        outputCategoryMask: true,
        outputConfidenceMasks: true,
      });
    // GPU is faster but not available everywhere.
    return (await make("GPU").catch(() => make("CPU"))) as unknown as Segmenter;
  })().catch((e) => {
    segmenter = null;
    throw e;
  });
  return segmenter;
}

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;

/** Value at the given fraction of a sorted copy (robust bounds that ignore stray pixels). */
function quantile(values: number[], q: number) {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
}

/**
 * Finds and cuts out the head. Null when no face can be found (then the preview falls back to
 * putting the photo on the default head). Throws if the model can't be loaded.
 */
export async function cutOutHead(img: HTMLImageElement): Promise<HeadCutout | null> {
  const seg = await loadSegmenter();

  // Work at a moderate size: plenty for the preview and fast on phones.
  const scale = Math.min(1, 768 / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const W = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const H = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
  const src = document.createElement("canvas");
  src.width = W;
  src.height = H;
  const sctx = src.getContext("2d", { willReadFrequently: true })!;
  sctx.drawImage(img, 0, 0, W, H);

  const result = seg.segment(src);
  const cats = result.categoryMask!.getAsUint8Array().slice();
  const conf = result.confidenceMasks!.map((m) => m.getAsFloat32Array().slice());
  result.close();

  // The face: the largest connected patch of face skin (stray "face" pixels on hands or in the
  // background would otherwise stretch the box), then a robust box of that patch.
  const fx: number[] = [];
  const fy: number[] = [];
  {
    const seen = new Uint8Array(W * H);
    const stack = new Int32Array(W * H);
    let best: number[] = [];
    for (let start = 0; start < cats.length; start++) {
      if (cats[start] !== FACE || seen[start]) continue;
      const patch: number[] = [];
      let top = 0;
      stack[top++] = start;
      seen[start] = 1;
      while (top) {
        const i = stack[--top];
        patch.push(i);
        const x = i % W;
        for (const n of [i - W, i + W, x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1]) {
          if (n >= 0 && n < cats.length && !seen[n] && cats[n] === FACE) {
            seen[n] = 1;
            stack[top++] = n;
          }
        }
      }
      if (patch.length > best.length) best = patch;
    }
    for (const i of best) {
      fx.push(i % W);
      fy.push((i / W) | 0);
    }
  }
  if (fx.length < W * H * 0.002) return null;
  const f0x = quantile(fx, 0.01), f1x = quantile(fx, 0.99);
  const f0y = quantile(fy, 0.005), f1y = quantile(fy, 0.995);
  const fw = f1x - f0x, fh = f1y - f0y;
  if (fw < 12 || fh < 12) return null;

  // Keep hair, face and accessories (glasses, caps) in a box around the face: above it for the
  // hair, a little below the chin for a beard. The neck and shoulders are left to the 3D figure.
  const rx0 = Math.max(0, Math.floor(f0x - fw * 0.65));
  const rx1 = Math.min(W - 1, Math.ceil(f1x + fw * 0.65));
  const ry0 = Math.max(0, Math.floor(f0y - fh * 1.1));
  const ry1 = Math.min(H - 1, Math.ceil(f1y + fh * 0.3));
  const alpha = new Float32Array(W * H);
  let bx0 = W, by0 = H, bx1 = 0, by1 = 0;
  for (let y = ry0; y <= ry1; y++) {
    for (let x = rx0; x <= rx1; x++) {
      const i = y * W + x;
      // Below the chin only hair (a beard) counts.
      const keep = conf[HAIR][i] + (y <= f1y ? conf[FACE][i] + conf[OTHER][i] : 0);
      const a = Math.min(1, Math.max(0, (keep - 0.35) / 0.3));
      if (a <= 0) continue;
      alpha[i] = a;
      if (a > 0.5) {
        if (x < bx0) bx0 = x;
        if (x > bx1) bx1 = x;
        if (y < by0) by0 = y;
        if (y > by1) by1 = y;
      }
    }
  }
  const pad = Math.round(Math.max(fw, fh) * 0.04);
  bx0 = Math.max(0, bx0 - pad);
  by0 = Math.max(0, by0 - pad);
  bx1 = Math.min(W - 1, bx1 + pad);
  by1 = Math.min(H - 1, by1 + pad);
  const cw = bx1 - bx0 + 1, ch = by1 - by0 + 1;
  if (cw < 16 || ch < 16) return null;

  // Colours: cheeks for skin (middle band of the face), all hair pixels for hair.
  const pixels = sctx.getImageData(0, 0, W, H).data;
  let sr = 0, sg = 0, sb = 0, sn = 0, hr = 0, hg = 0, hb = 0, hn = 0;
  for (let y = ry0; y <= ry1; y++) {
    for (let x = rx0; x <= rx1; x++) {
      const i = y * W + x;
      const p = i * 4;
      if (cats[i] === FACE && y > f0y + fh * 0.45 && y < f0y + fh * 0.7) {
        sr += pixels[p]; sg += pixels[p + 1]; sb += pixels[p + 2]; sn++;
      } else if (cats[i] === HAIR) {
        hr += pixels[p]; hg += pixels[p + 1]; hb += pixels[p + 2]; hn++;
      }
    }
  }
  const skin = sn ? hex(sr / sn, sg / sn, sb / sn) : "#c68e67";
  // Little or no hair (bald, or a cap that was kept as "other"): the back of the head in skin colour.
  const hair = hn > fx.length * 0.15 ? hex(hr / hn, hg / hn, hb / hn) : skin;

  // Front: the photo's pixels with the soft mask.
  const front = document.createElement("canvas");
  front.width = cw;
  front.height = ch;
  const fctx = front.getContext("2d")!;
  const out = fctx.createImageData(cw, ch);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = (y + by0) * W + (x + bx0);
      const o = (y * cw + x) * 4;
      out.data[o] = pixels[i * 4];
      out.data[o + 1] = pixels[i * 4 + 1];
      out.data[o + 2] = pixels[i * 4 + 2];
      out.data[o + 3] = Math.round(alpha[i] * 255);
    }
  }
  fctx.putImageData(out, 0, 0);

  // Back: the outline in the hair colour, a little lighter at the crown, darker at the nape.
  const back = document.createElement("canvas");
  back.width = cw;
  back.height = ch;
  const bctx = back.getContext("2d")!;
  const g = bctx.createLinearGradient(0, 0, 0, ch);
  g.addColorStop(0, shadeHex(hair, 0.12));
  g.addColorStop(0.6, hair);
  g.addColorStop(1, shadeHex(hair, -0.18));
  bctx.fillStyle = g;
  bctx.fillRect(0, 0, cw, ch);
  bctx.globalCompositeOperation = "destination-in";
  bctx.drawImage(front, 0, 0);
  bctx.globalCompositeOperation = "source-over";

  return {
    front,
    back,
    aspect: cw / ch,
    face: { cx: ((f0x + f1x) / 2 - bx0) / cw, top: (f0y - by0) / ch, bottom: (f1y - by0) / ch },
    skin,
    hair,
  };
}

function shadeHex(h: string, amount: number) {
  const n = parseInt(h.slice(1), 16);
  const f = (v: number) => (amount >= 0 ? v + (255 - v) * amount : v * (1 + amount));
  return hex(f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255));
}
