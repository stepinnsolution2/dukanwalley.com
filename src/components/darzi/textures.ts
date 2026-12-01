// Canvas-drawn textures for the 3D preview: fabric weave/patterns in the chosen colour, and the
// face (the customer's photo, or a default face when they don't upload one).
import * as THREE from "three";

const SIZE = 256;

function canvas(size = SIZE) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return c;
}

/** Small deterministic noise so the weave looks the same on every render. */
function rng(seed: number) {
  let x = seed || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 10000) / 10000;
  };
}

function shade(hex: string, amount: number) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amount)));
  return `#${c.getHexString()}`;
}

/** Height map of the weave (and slub for textured fabric), used for the colour and the normal map. */
function weaveHeights(pattern: string) {
  const rand = rng(pattern.length * 7919 + 17);
  const h = new Float32Array(SIZE * SIZE);
  const threads = 64; // threads per tile in each direction
  const cell = SIZE / threads;
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      const fx = (x % cell) / cell;
      const fy = (y % cell) / cell;
      // Plain weave: warp over weft on alternating cells.
      const over = (cx + cy) % 2 === 0;
      const v = over ? Math.sin(Math.PI * fx) : Math.sin(Math.PI * fy);
      h[y * SIZE + x] = 0.55 * v;
    }
  // Slubs: short thicker runs along the weft, strong for "textured" (khaddar-like) fabric.
  const slubs = pattern === "textured" ? 140 : 25;
  for (let k = 0; k < slubs; k++) {
    const y0 = Math.floor(rand() * SIZE);
    const x0 = Math.floor(rand() * SIZE);
    const len = 10 + rand() * 40;
    for (let d = 0; d < len; d++) {
      const x = (x0 + d) % SIZE;
      for (let w = -1; w <= 1; w++) {
        const y = (y0 + w + SIZE) % SIZE;
        h[y * SIZE + x] += (pattern === "textured" ? 0.5 : 0.25) * Math.sin((Math.PI * d) / len) * (w === 0 ? 1 : 0.5);
      }
    }
  }
  return h;
}

function normalFromHeights(h: Float32Array, strength: number) {
  const c = canvas();
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(SIZE, SIZE);
  const at = (x: number, y: number) => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const n = new THREE.Vector3(-dx, -dy, 1).normalize();
      const i = (y * SIZE + x) * 4;
      img.data[i] = (n.x * 0.5 + 0.5) * 255;
      img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return c;
}

export type FabricTextures = { map: THREE.Texture; normalMap: THREE.Texture; dispose: () => void };

/** The fabric in this colour: plain weave, slubbed, striped or checked. */
export function fabricTextures(pattern: string, hex: string): FabricTextures {
  const heights = weaveHeights(pattern);
  const c = canvas();
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, SIZE, SIZE);
  if (pattern === "stripes") {
    ctx.fillStyle = shade(hex, -0.12);
    for (let x = 0; x < SIZE; x += 32) ctx.fillRect(x, 0, 4, SIZE);
    ctx.fillStyle = shade(hex, 0.1);
    for (let x = 16; x < SIZE; x += 32) ctx.fillRect(x, 0, 2, SIZE);
  } else if (pattern === "checks") {
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = shade(hex, -0.18);
    for (let x = 0; x < SIZE; x += 64) ctx.fillRect(x, 0, 14, SIZE);
    for (let y = 0; y < SIZE; y += 64) ctx.fillRect(0, y, SIZE, 14);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = shade(hex, 0.14);
    for (let x = 32; x < SIZE; x += 64) ctx.fillRect(x, 0, 2, SIZE);
    for (let y = 32; y < SIZE; y += 64) ctx.fillRect(0, y, SIZE, 2);
    ctx.globalAlpha = 1;
  }
  // Weave shading on top of the colour.
  const img = ctx.getImageData(0, 0, SIZE, SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const k = 0.9 + 0.16 * heights[i];
    img.data[i * 4] = Math.min(255, img.data[i * 4] * k);
    img.data[i * 4 + 1] = Math.min(255, img.data[i * 4 + 1] * k);
    img.data[i * 4 + 2] = Math.min(255, img.data[i * 4 + 2] * k);
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = new THREE.CanvasTexture(normalFromHeights(heights, pattern === "textured" ? 2.2 : 1.4));
  for (const t of [map, normalMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  return { map, normalMap, dispose: () => (map.dispose(), normalMap.dispose()) };
}

/** Where and how much of the photo to show on the face (set by the customer). */
export type PhotoCrop = { zoom: number; x: number; y: number };

export const DEFAULT_CROP: PhotoCrop = { zoom: 1, x: 0, y: 0 };

/** Feathered oval so the picture blends into the head. */
function ovalMask(ctx: CanvasRenderingContext2D, size: number) {
  ctx.globalCompositeOperation = "destination-in";
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size * 0.5);
  g.addColorStop(0, "rgba(0,0,0,1)");
  g.addColorStop(0.8, "rgba(0,0,0,1)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(0.86, 1);
  ctx.translate(-size / 2, -size / 2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
}

/** Average colour of the cheeks in the photo, so the neck and hands match the face. */
export function skinFromPhoto(img: HTMLImageElement, crop: PhotoCrop) {
  const c = canvas(64);
  const ctx = c.getContext("2d")!;
  drawPhoto(ctx, img, crop, 64);
  const data = ctx.getImageData(18, 34, 28, 10).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    n++;
  }
  return `#${new THREE.Color(r / n / 255, g / n / 255, b / n / 255).getHexString()}`;
}

function drawPhoto(ctx: CanvasRenderingContext2D, img: HTMLImageElement, crop: PhotoCrop, size: number) {
  // Cover the square, then zoom and move as the customer set it.
  const scale = (Math.max(size / img.width, size / img.height) * crop.zoom);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, (size - w) / 2 + crop.x * size, (size - h) / 2 + crop.y * size, w, h);
}

/** The face picture: the customer's photo, or a friendly default face in this skin tone. */
export function faceTexture(skin: string, photo: HTMLImageElement | null, crop: PhotoCrop, wearer: "MAN" | "BOY") {
  const size = 512;
  const c = canvas(size);
  const ctx = c.getContext("2d")!;
  if (photo) {
    drawPhoto(ctx, photo, crop, size);
  } else {
    drawDefaultFace(ctx, size, skin, wearer);
  }
  ovalMask(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function drawDefaultFace(ctx: CanvasRenderingContext2D, size: number, skin: string, wearer: "MAN" | "BOY") {
  const s = size / 512;
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, size, size);
  // Soft shading: cheeks and the sides of the face a little darker.
  const g = ctx.createRadialGradient(256 * s, 250 * s, 60 * s, 256 * s, 260 * s, 260 * s);
  g.addColorStop(0, "rgba(255,255,255,0.06)");
  g.addColorStop(1, "rgba(0,0,0,0.18)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const dark = shade(skin, -0.38);
  const brow = "#2b1d14";
  // Eyebrows
  ctx.strokeStyle = brow;
  ctx.lineCap = "round";
  ctx.lineWidth = 9 * s;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(256 * s + side * 30 * s, 205 * s);
    ctx.quadraticCurveTo(256 * s + side * 62 * s, 190 * s, 256 * s + side * 95 * s, 204 * s);
    ctx.stroke();
  }
  // Eyes
  for (const side of [-1, 1]) {
    const x = 256 * s + side * 62 * s;
    ctx.fillStyle = "#f4efe8";
    ctx.beginPath();
    ctx.ellipse(x, 236 * s, 24 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3b2414";
    ctx.beginPath();
    ctx.arc(x, 236 * s, 10 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0d0805";
    ctx.beginPath();
    ctx.arc(x, 236 * s, 5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.beginPath();
    ctx.arc(x + 3 * s, 233 * s, 2.5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = shade(skin, -0.25);
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.ellipse(x, 236 * s, 25 * s, 12 * s, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
  }
  // Nose
  ctx.strokeStyle = dark;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 4 * s;
  ctx.beginPath();
  ctx.moveTo(250 * s, 250 * s);
  ctx.quadraticCurveTo(244 * s, 300 * s, 236 * s, 312 * s);
  ctx.quadraticCurveTo(256 * s, 324 * s, 276 * s, 312 * s);
  ctx.stroke();
  ctx.globalAlpha = 1;
  // Moustache for men
  if (wearer === "MAN") {
    ctx.fillStyle = "rgba(35,22,14,0.85)";
    ctx.beginPath();
    ctx.moveTo(206 * s, 352 * s);
    ctx.quadraticCurveTo(256 * s, 322 * s, 306 * s, 352 * s);
    ctx.quadraticCurveTo(256 * s, 340 * s, 206 * s, 352 * s);
    ctx.fill();
  }
  // Mouth
  ctx.strokeStyle = shade(skin, -0.3);
  ctx.lineWidth = 6 * s;
  ctx.beginPath();
  ctx.moveTo(222 * s, 364 * s);
  ctx.quadraticCurveTo(256 * s, 380 * s, 290 * s, 364 * s);
  ctx.stroke();
}

export const SKIN_TONES = [
  { name: "Fair", hex: "#e8c4a0" },
  { name: "Wheatish", hex: "#d1a077" },
  { name: "Medium", hex: "#b47e55" },
  { name: "Brown", hex: "#8a5a3a" },
];
