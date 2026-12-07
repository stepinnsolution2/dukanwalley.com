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
