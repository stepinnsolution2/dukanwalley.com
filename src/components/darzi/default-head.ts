// The head the 3D figure wears until the customer adds their own photo: a photo cut-out (face and
// hair on a transparent background) in /public/darzi, shown the same way as a customer's photo.
import type { HeadCutout } from "./head-cutout";

/** Measured once on the image (see the commit that added it): where the face sits and its colours. */
export const DEFAULT_HEAD = {
  url: "/darzi/default-head.webp",
  // Face box as fractions of the image: centre across, hairline (under the fringe) and chin.
  face: { cx: 0.4685, top: 0.37, bottom: 0.9819 },
  skin: "#d7a69a",
  hair: "#301f24",
} as const;

/** The back of the head: the cut-out's outline in the hair colour, lighter at the crown, darker at the nape. */
export function hairSilhouette(front: HTMLCanvasElement, hair: string) {
  const back = document.createElement("canvas");
  back.width = front.width;
  back.height = front.height;
  const ctx = back.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, back.height);
  g.addColorStop(0, shadeHex(hair, 0.12));
  g.addColorStop(0.6, hair);
  g.addColorStop(1, shadeHex(hair, -0.18));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, back.width, back.height);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(front, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  return back;
}

export function shadeHex(h: string, amount: number) {
  const n = parseInt(h.slice(1), 16);
  const f = (v: number) => (amount >= 0 ? v + (255 - v) * amount : v * (1 + amount));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(f(v)))).toString(16).padStart(2, "0")).join("")}`;
}

let loading: Promise<HeadCutout> | null = null;

/** Loads the default head once per page; later calls share the same result. */
export function loadDefaultHead(): Promise<HeadCutout> {
  loading ??= new Promise<HeadCutout>((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const front = document.createElement("canvas");
      front.width = img.naturalWidth;
      front.height = img.naturalHeight;
      front.getContext("2d")!.drawImage(img, 0, 0);
      resolve({
        front,
        back: hairSilhouette(front, DEFAULT_HEAD.hair),
        aspect: front.width / front.height,
        face: { ...DEFAULT_HEAD.face },
        skin: DEFAULT_HEAD.skin,
        hair: DEFAULT_HEAD.hair,
      });
    };
    img.onerror = () => {
      loading = null; // let a later render try again
      reject(new Error("default head image failed to load"));
    };
    img.src = DEFAULT_HEAD.url;
  });
  return loading;
}

/**
 * The head cut-out with a neck drawn under the jaw, `extPx` pixels taller, so the photo flows into
 * a neck in the same light and colour instead of ending in a cut-off chin. The jaw overlaps the
 * top of the neck; the neck is shaded round at the sides and darker in the jaw's shadow.
 * `src` is the front (photo) or the back (hair outline) canvas of the cut-out.
 */
export function withNeck(src: HTMLCanvasElement, cut: HeadCutout, extPx: number, skin: string) {
  const cw = src.width;
  const ch = src.height;
  const out = document.createElement("canvas");
  out.width = cw;
  out.height = ch + Math.max(0, Math.round(extPx));
  const ctx = out.getContext("2d")!;

  const faceTop = cut.face.top * ch;
  const fh = Math.max(1, (cut.face.bottom - cut.face.top) * ch);
  const cx = cut.face.cx * cw;
  const top = faceTop + fh * 0.62; // starts behind the jaw, below the ears
  const bottom = out.height;
  // Half-widths: a man's neck is nearly as wide as the jaw (about half the face's height across).
  const wTop = fh * 0.255;
  const wBot = fh * 0.29;

  const neck = document.createElement("canvas");
  neck.width = out.width;
  neck.height = out.height;
  const n = neck.getContext("2d")!;
  n.beginPath();
  n.moveTo(cx - wTop, top);
  n.quadraticCurveTo(cx - wTop * 0.97, (top + bottom) / 2, cx - wBot, bottom);
  n.lineTo(cx + wBot, bottom);
  n.quadraticCurveTo(cx + wTop * 0.97, (top + bottom) / 2, cx + wTop, top);
  n.closePath();
  const base = shadeHex(skin, -0.05);
  const round = n.createLinearGradient(cx - wBot, 0, cx + wBot, 0);
  round.addColorStop(0, shadeHex(base, -0.3));
  round.addColorStop(0.2, shadeHex(base, -0.08));
  round.addColorStop(0.5, base);
  round.addColorStop(0.8, shadeHex(base, -0.08));
  round.addColorStop(1, shadeHex(base, -0.3));
  n.fillStyle = round;
  n.fill();
  // The jaw's shadow on the upper neck.
  n.globalCompositeOperation = "source-atop";
  const jawShadowTo = cut.face.bottom * ch + fh * 0.16;
  const shade = n.createLinearGradient(0, top, 0, jawShadowTo);
  shade.addColorStop(0, "rgba(40,20,10,0.42)");
  shade.addColorStop(0.55, "rgba(40,20,10,0.28)");
  shade.addColorStop(1, "rgba(40,20,10,0)");
  n.fillStyle = shade;
  n.fillRect(0, top, out.width, jawShadowTo - top);

  // Soft edges, then the head on top.
  ctx.filter = `blur(${Math.max(0.6, fh * 0.006).toFixed(1)}px)`;
  ctx.drawImage(neck, 0, 0);
  ctx.filter = "none";
  ctx.drawImage(src, 0, 0);
  return out;
}
