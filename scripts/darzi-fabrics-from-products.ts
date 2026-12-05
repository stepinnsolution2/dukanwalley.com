// Builds the Online Darzi fabric list from the shop's men's unstitched fabric products: one darzi
// fabric per fabric type (Karandi, Khaddar, Wool…), one colour per product colour, each colour
// priced as its product and linked to it (staff see which product to order). For a colour sold by
// several products the cheapest is used. A product whose listing has no colour gets its colours
// from COLOURS_BY_PRODUCT (set by hand from its photos); otherwise it is listed and left out.
// Re-runnable: fabrics are matched by name and their colours rebuilt.
//
// Each colour also gets a close-up of the real cloth for the 3D preview, so the suit shows the
// cloth's own weave, slubs and flecks: the cleanest patch of cloth across its product photos (away
// from labels, buttons, folds and backgrounds), made seamless. It is kept on later runs (while its
// product and file stay the same), and made as soon as a colour's product has a photo, so re-run
// after photos are added or restored; --rebuild-textures makes them all again.
//
//   npx tsx scripts/darzi-fabrics-from-products.ts [--dry-run] [--deactivate-samples] [--rebuild-textures]
// --deactivate-samples: hides the placeholder fabrics from scripts/seed-darzi.ts.
import "dotenv/config";
import { prisma } from "../src/lib/db";
import path from "path";
import sharp from "sharp";
import { saveProcessedImage } from "../src/lib/storage";
import { slugify } from "../src/lib/slug";
import type { FabricColor } from "../src/lib/darzi/catalog";
import { mediaFileExists } from "./lib/photo-restore";

const uploadRoot = () => path.resolve(process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads"));

/**
 * Products whose listing doesn't say the colour (no colour in the name, no colour option). Named
 * from the shade printed on the photo (Gul Ahmed wool) or by eye; `hex` is the shade in the photo.
 * `photos` (0-based) limits a colour to those photos: one product sold in several colours.
 */
const COLOURS_BY_PRODUCT: Record<string, { name: string; hex: string; photos?: number[] }[]> = {
  cmvxfsbh50052xkfeimtua8s4: [{ name: "Sky", hex: "#b7c3d0" }],
  cmvxfsdfa005hxkfez8jqxbfa: [{ name: "Corn Flower", hex: "#a9b2d6" }],
  cmvxfsd0q005exkfeie2ukiog: [{ name: "Sun Fly", hex: "#b5a98a" }],
  cmvxfsftt005zxkfe3caiq18o: [{ name: "Ash Grey", hex: "#b4b4b8" }],
  cmvxfsdtk005kxkfe2x9ksfvr: [{ name: "Moss", hex: "#a0a0a2" }],
  cmvxfsc800058xkfe420zrvgu: [{ name: "Light Sea Green", hex: "#a8aea6" }],
  cmvxfsb03004zxkfe81dl89av: [{ name: "Off-white", hex: "#d0d4dc" }],
  cmvxfscmg005bxkfeylrutwht: [{ name: "Sunlight", hex: "#b8ac7c" }],
  cmvxfselc005qxkfem6mosksu: [{ name: "Pista", hex: "#a9c2a6" }],
  cmvxfsfff005wxkfe4jlsefcv: [{ name: "Aqua", hex: "#b4cad8" }],
  cmvxfsezr005txkfen4848p8d: [{ name: "Royal X", hex: "#b5bb98" }],
  cmvxfsbtf0055xkfe99n8izdz: [{ name: "Texture White", hex: "#c0c8d4" }],
  cmvxfse77005nxkfes7hhykwg: [{ name: "Green Beige", hex: "#b0a682" }],
  cmvxkx6ku00rw67feg1exbfvo: [{ name: "Maroon", hex: "#6b1f2a" }],
  cmvxfsxrv0078xkfed9uxqrxj: [{ name: "Light Grey", hex: "#c4cacc" }],
  cmvp95ou6000n51fe86crmrwl: [{ name: "Camel", hex: "#c8a67a" }],
  // "Original Wool Suit": five colours, a model photo and a cloth photo each.
  cmvxfsn8d0062xkfetaskjkbk: [
    { name: "Olive", hex: "#4f5136", photos: [0, 1] },
    { name: "Bottle Green", hex: "#1f4a40", photos: [2, 3] },
    { name: "Chocolate", hex: "#4a3a2a", photos: [4, 5] },
    { name: "Charcoal", hex: "#3a3638", photos: [6, 7] },
    { name: "Coffee", hex: "#4a3330", photos: [8, 9] },
  ],
};

/** Products whose photo shows another shade than their colour name: the close-up looks for this one. */
const PHOTO_SHADE: Record<string, string> = {
  cmvxfsvgt0070xkfehzz2g2v9: "#2e3034", // Pashmina "Grey": charcoal
  cmvp9fijh005051fe2kwzvqlp: "#4a2a22", // Wool "Orange": dark rust
  cmvxfso91006exkfehfdv4zv2: "#5a5030", // Wool "Golden": olive gold
  cmvp9fwyw006051fe4bllsp1j: "#3d434e", // Khaddar "Grey": dark blue-grey
  cmvp9fund005v51feh5ga5bjg: "#c4c4c4", // Khaddar "Grey": light grey
  cmvp9m3e1006v51fei21v7ika: "#b08c62", // Khaddar "Brown": tan
  cmvp9fk0o005451feue5qsuea: "#967065", // Karandi "Mustard": rose brown
  cmvp9m4r4007051feof2iacil: "#e6bcd4", // Cotton "Pink": light pink
  cmvp9fgzk004w51feh60r7wb1: "#e6bcd4",
  cmvxfswir0074xkfebdcc277q: "#9fb0d6", // Oxford Wool "Blue": light blue
  cmvp9fncl005c51fecey993sv: "#26301f", // Khaddar "Green": very dark green
  cmvp9lzu0006m51femke5huo1: "#26301f",
};

type Spot = { x: number; y: number; win: number; score: number; low: number; fine: number; away: number };

/**
 * Patches of one photo (on a 400px copy) ranked by how well they show just the cloth. Each window
 * is split into 4×4 blocks: cloth, plain or with a weave, slubs or flecks, looks the same in every
 * block, while a label, button, fold edge or the photo's background makes some block differ in
 * brightness or busyness. Windows far from the cloth's shade are ranked down too.
 */
async function rankPatches(file: string, expectedHex: string) {
  const want = [1, 3, 5].map((i) => parseInt(expectedHex.slice(i, i + 2), 16));
  /** Rough perceptual distance (0–255) from the cloth's shade. */
  const away = (r: number, g: number, b: number) => Math.sqrt((2 * (r - want[0]) ** 2 + 4 * (g - want[1]) ** 2 + 3 * (b - want[2]) ** 2) / 9);
  const meta = await sharp(file).metadata();
  const W0 = meta.width ?? 0, H0 = meta.height ?? 0;
  if (Math.min(W0, H0) < 200) return null;
  const k = 400 / Math.max(W0, H0);
  const { data, info } = await sharp(file).resize(Math.round(W0 * k), Math.round(H0 * k)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  // Summed-area tables of brightness, brightness² and colour, for fast block sums.
  const table = () => new Float64Array((W + 1) * (H + 1));
  const L = table(), L2 = table(), R = table(), G = table(), B = table();
  for (let y = 0; y < H; y++) {
    let l = 0, l2 = 0, r = 0, g = 0, b = 0;
    for (let x = 0; x < W; x++) {
      const j = (y * W + x) * 3;
      const v = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
      l += v; l2 += v * v; r += data[j]; g += data[j + 1]; b += data[j + 2];
      const o = (y + 1) * (W + 1) + x + 1, up = y * (W + 1) + x + 1;
      L[o] = L[up] + l; L2[o] = L2[up] + l2; R[o] = R[up] + r; G[o] = G[up] + g; B[o] = B[up] + b;
    }
  }
  const sum = (t: Float64Array, x: number, y: number, w: number, h: number) =>
    t[(y + h) * (W + 1) + x + w] - t[y * (W + 1) + x + w] - t[(y + h) * (W + 1) + x] + t[y * (W + 1) + x];
  const spread = (a: number[]) => {
    const m = a.reduce((t, v) => t + v, 0) / a.length;
    return Math.sqrt(a.reduce((t, v) => t + (v - m) ** 2, 0) / a.length);
  };
  const spots: Spot[] = [];
  // Big windows first; a smaller one helps where folds leave little flat cloth.
  for (const frac of [0.16, 0.11, 0.075]) {
    const win = Math.round(Math.min(W, H) * frac);
    const bs = Math.floor(win / 4);
    const step = Math.max(2, Math.round(win / 6));
    const margin = Math.round(Math.min(W, H) * 0.03);
    for (let y = margin; y + win <= H - margin; y += step) {
      for (let x = margin; x + win <= W - margin; x += step) {
        const means: number[] = [], stds: number[] = [];
        for (let by = 0; by < 4; by++) {
          for (let bx = 0; bx < 4; bx++) {
            const n = bs * bs, s = sum(L, x + bx * bs, y + by * bs, bs, bs), s2 = sum(L2, x + bx * bs, y + by * bs, bs, bs);
            means.push(s / n);
            stds.push(Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)));
          }
        }
        const n = win * win;
        const mean = sum(L, x, y, win, win) / n;
        const low = spread(means); // shading, folds, labels
        const het = spread(stds); // texture busier in some blocks than others
        const fine = stds.reduce((t, v) => t + v, 0) / 16; // the weave itself
        const d = away(sum(R, x, y, win, win) / n, sum(G, x, y, win, win) / n, sum(B, x, y, win, win) / n);
        const exposure = mean < 12 || mean > 248 ? 40 : 0;
        const blank = fine < 1.5 ? 6 : 0; // printed backgrounds have no weave
        const score = low * 1.6 + het * 1.4 + d * 0.6 + exposure + blank + fine * 0.15 - frac * 20;
        spots.push({ x, y, win, score, low, fine, away: d });
      }
    }
  }
  spots.sort((a, b) => a.score - b.score);
  // Too far from the shade, folded, or with no weave at all (a flat graphic): not the cloth.
  return { k, spots: spots.filter((s) => s.away <= 45 && s.low <= 4 && s.fine >= 1) };
}

/**
 * Cuts a patch from the full-size photo and makes a seamless 512px tile of it, keeping the cloth's
 * own weave, slubs and flecks. Lighting is evened out (subtracting a heavy blur) so folds and
 * shading don't repeat across the suit. Null when the weave isn't even across the patch: a spot,
 * seam or stray object there would repeat visibly.
 */
async function patchTile(file: string, spot: Spot, k: number) {
  const N = 512;
  const side = Math.round(spot.win / k);
  const cut = await sharp(file).extract({ left: Math.round(spot.x / k), top: Math.round(spot.y / k), width: side, height: side }).resize(N, N).removeAlpha().raw().toBuffer();
  const blur = await sharp(cut, { raw: { width: N, height: N, channels: 3 } }).blur(40).raw().toBuffer();
  const avg = [0, 1, 2].map((ch) => {
    let t = 0;
    for (let i = ch; i < cut.length; i += 3) t += cut[i];
    return t / (cut.length / 3);
  });
  const even = Buffer.alloc(cut.length);
  for (let i = 0; i < cut.length; i++) even[i] = Math.max(0, Math.min(255, Math.round(cut[i] - blur[i] + avg[i % 3])));

  // Busyness of the texture in 4×4 blocks: about the same everywhere for real cloth.
  const busy: number[] = [];
  for (let by = 0; by < 4; by++) {
    for (let bx = 0; bx < 4; bx++) {
      let s = 0, s2 = 0, n = 0;
      for (let y = by * (N / 4); y < (by + 1) * (N / 4); y++) {
        for (let x = bx * (N / 4); x < (bx + 1) * (N / 4); x++) {
          const j = (y * N + x) * 3;
          const v = 0.299 * even[j] + 0.587 * even[j + 1] + 0.114 * even[j + 2];
          s += v; s2 += v * v; n++;
        }
      }
      busy.push(Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)));
    }
  }
  busy.sort((a, b) => a - b);
  if (busy[15] > busy[8] * 1.7 + 3) return null;

  // Seamless: blend the patch with itself shifted by half, so its edges come from its middle.
  const H = N / 2, RAMP = N * 0.22;
  const ramp = (u: number) => {
    const t = Math.min(1, Math.min(u, N - 1 - u) / RAMP);
    return t * t * (3 - 2 * t);
  };
  const seam = Buffer.alloc(even.length);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const w = Math.min(ramp(x), ramp(y));
      const j = (y * N + x) * 3, s = (((y + H) % N) * N + ((x + H) % N)) * 3;
      for (let c = 0; c < 3; c++) seam[j + c] = Math.round(even[j + c] * w + even[s + c] * (1 - w));
    }
  }
  // One patch per tile (FABRIC_TILE, 9 cm on the suit): about the real size of the weave and
  // flecks in the photo, so the cloth's design stays visible in the 3D view.
  const tile = await sharp(seam, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 90 }).toBuffer();
  return { tile, hex: `#${avg.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}` };
}

/**
 * Close-up of the real cloth for the 3D preview, from the best patch across the product's photos,
 * and the cloth's colour for the swatch. Null when no photo shows a clean piece of the cloth.
 */
async function clothTexture(imageUrls: string[], name: string, expectedHex: string): Promise<{ url: string; hex: string } | null> {
  let best: { score: number; tile: Buffer; hex: string } | null = null;
  for (const url of imageUrls) {
    const file = path.join(uploadRoot(), decodeURIComponent(url.replace(/^\/api\/media\//, "").split("?")[0]));
    const ranked = await rankPatches(file, expectedHex).catch(() => null);
    if (!ranked) continue;
    // The best few patches of this photo, until one makes a clean tile.
    for (const spot of ranked.spots.slice(0, 6)) {
      if (best && spot.score >= best.score) break;
      const made = await patchTile(file, spot, ranked.k);
      if (made) {
        best = { score: spot.score, ...made };
        break;
      }
    }
  }
  if (!best) return null;
  return { url: await saveProcessedImage(best.tile, `cloth-${slugify(name)}`, "webp"), hex: best.hex };
}

const CATEGORY = "mens-fashion-unstitched-fabric";
const DRY = process.argv.includes("--dry-run");
/** Make every cloth close-up again (e.g. after improving how they are cut). */
const REBUILD = process.argv.includes("--rebuild-textures");

/** Fabric types in display order, matched against the product name and description. */
const TYPES: { name: string; test: RegExp; season: string; pattern: string; description: string }[] = [
  { name: "Karandi", test: /karandi/i, season: "Winter", pattern: "textured", description: "Soft, slightly textured winter fabric with a rich, matt finish." },
  { name: "Khaddar", test: /khaddar/i, season: "Winter", pattern: "textured", description: "Thick hand-loom style cotton with a coarse texture, warm for winter." },
  { name: "Pashmina Wool", test: /pashmina/i, season: "Winter", pattern: "plain", description: "Fine, warm wool blend for formal winter wear." },
  { name: "Wool", test: /\bwool\b/i, season: "Winter", pattern: "plain", description: "Warm wool suiting for office and wedding wear in winter." },
  { name: "Boski", test: /boski/i, season: "All season", pattern: "plain", description: "Silky boski with a natural sheen, for formal occasions." },
  { name: "Wash & Wear", test: /wash\s*&?\s*(and\s*)?wear/i, season: "All season", pattern: "plain", description: "Easy-care fabric that keeps its shape and needs little ironing." },
  { name: "Cotton", test: /cotton/i, season: "All season", pattern: "plain", description: "Breathable cotton for everyday comfort." },
];

/** Colour names as shoppers see them, with the shade the 3D preview uses. */
const COLOURS: { name: string; test: RegExp; hex: string }[] = [
  { name: "Off-white", test: /off[\s-]?white/i, hex: "#ece6d6" },
  { name: "Ivory", test: /ivory/i, hex: "#efe7d2" },
  { name: "White", test: /\bwhite\b/i, hex: "#f5f3ee" },
  { name: "Golden", test: /golden|\bgold\b/i, hex: "#c9a45c" },
  { name: "Mustard", test: /mustard/i, hex: "#c89b2c" },
  { name: "Yellow", test: /yellow/i, hex: "#d9b84a" },
  { name: "Peach", test: /peach/i, hex: "#e8b394" },
  { name: "Orange", test: /orange/i, hex: "#d9822b" },
  { name: "Brick Red", test: /brick/i, hex: "#9c4a35" },
  { name: "Maroon", test: /maroon/i, hex: "#6b1f2a" },
  { name: "Pink", test: /pink/i, hex: "#e4a5b4" },
  { name: "Sea Green", test: /sea\s*green/i, hex: "#3f8f7a" },
  { name: "Light Green", test: /light\s*green/i, hex: "#a7bf8a" },
  { name: "Green", test: /green/i, hex: "#4f6b45" },
  { name: "Zinc Blue", test: /zinc/i, hex: "#5b6f86" },
  { name: "Blue", test: /blue/i, hex: "#2f4f7f" },
  { name: "Grey", test: /gr[ae]y/i, hex: "#8d9093" },
  { name: "Brown", test: /brown/i, hex: "#6b4f3a" },
  { name: "Black", test: /black/i, hex: "#1d1d1f" },
];

const colourOf = (text: string) => COLOURS.find((c) => c.test.test(text)) ?? null;

async function main() {
  const products = await prisma.product.findMany({
    // Not displayOnStorefront: a fabric product hidden only for lack of photos is still ordered from.
    where: { category: { slug: CATEGORY }, availableForSale: true, approvalStatus: "APPROVED" },
    select: {
      id: true,
      name: true,
      description: true,
      basePrice: true,
      variants: { select: { options: true } },
      images: { select: { url: true }, orderBy: { sortOrder: "asc" } },
    },
  });
  console.log(`${products.length} fabric products on sale`);

  type Colour = { name: string; hex: string };
  type Pick = { productId: string; product: string; price: number; images: string[]; colour: Colour; shade: string };
  const byType = new Map<string, Map<string, Pick>>();
  const left: string[] = [];
  for (const p of products) {
    const type = TYPES.find((t) => t.test.test(p.name)) ?? TYPES.find((t) => t.test.test(p.description ?? ""));
    // Colour from the name (often more precise: "Sea Green"), else the product's colour option,
    // else set by hand from its photos.
    const option = p.variants.map((v) => (v.options as Record<string, string>)?.color).find(Boolean);
    const named = colourOf(p.name) || (option ? colourOf(option) : null);
    const colours: (Colour & { photos?: number[] })[] = named ? [named] : (COLOURS_BY_PRODUCT[p.id] ?? []);
    if (!type || !colours.length) {
      left.push(`${p.name} (${!type ? "fabric type" : "colour"} unknown)`);
      continue;
    }
    const price = Math.round(Number(p.basePrice));
    const ofType = byType.get(type.name) ?? new Map<string, Pick>();
    byType.set(type.name, ofType);
    const photos = p.images.map((i) => i.url);
    for (const colour of colours) {
      const current = ofType.get(colour.name);
      if (current && price >= current.price) continue;
      const images = (colour.photos ? colour.photos.map((n) => photos[n]) : photos).filter((u) => u && mediaFileExists(u));
      ofType.set(colour.name, {
        productId: p.id,
        product: p.name,
        price,
        images,
        colour: { name: colour.name, hex: colour.hex },
        shade: named ? (PHOTO_SHADE[p.id] ?? colour.hex) : colour.hex,
      });
    }
  }

  for (const [i, type] of TYPES.entries()) {
    const colours = byType.get(type.name);
    if (!colours?.size) continue;
    // Named colours in the usual order, then those set by hand.
    const order = (c: Pick) => {
      const n = COLOURS.findIndex((k) => k.name === c.colour.name);
      return n < 0 ? COLOURS.length : n;
    };
    const list = [...colours.values()].sort((a, b) => order(a) - order(b));
    const key = (c: { productId?: string; name: string }) => `${c.productId}|${c.name}`;
    const existing = DRY ? null : await prisma.fabric.findFirst({ where: { name: type.name, isSample: false } });
    const before = new Map(((existing?.colors ?? []) as FabricColor[]).map((c) => [key(c), c]));
    // product + colour → cloth close-up and the swatch colour measured from it.
    const textures = new Map<string, { url: string; hex: string }>();
    for (const c of list) {
      const k = key({ productId: c.productId, name: c.colour.name });
      const kept = before.get(k);
      if (!REBUILD && kept?.textureUrl && mediaFileExists(kept.textureUrl)) textures.set(k, { url: kept.textureUrl, hex: kept.hex });
      else if (c.images.length && !DRY) {
        const made = await clothTexture(c.images, `${type.name} ${c.colour.name}`, c.shade).catch((e) => {
          console.log(`  texture failed for ${c.colour.name}: ${(e as Error).message}`);
          return null;
        });
        if (made) textures.set(k, made);
      }
    }
    const tex = (c: Pick) => textures.get(key({ productId: c.productId, name: c.colour.name }));
    const data = {
      name: type.name,
      description: type.description,
      fabricType: type.name,
      quality: "Standard",
      season: type.season,
      pattern: type.pattern,
      isPremium: false,
      // The card shows the clean cloth close-up, never the product photo (labels, packaging).
      imageUrl: list.map((c) => tex(c)?.url).find(Boolean) ?? null,
      colors: list.map((c) => ({
        name: c.colour.name,
        // The swatch shows the real cloth's colour when we have a close-up of it.
        hex: tex(c)?.hex ?? c.shade,
        price: c.price,
        productId: c.productId,
        ...(tex(c) ? { textureUrl: tex(c)!.url } : {}),
      })),
      price: Math.min(...list.map((c) => c.price)),
      boyPrice: null,
      isSample: false,
      isActive: true,
      sortOrder: (i + 1) * 10,
    };
    console.log(`\n${type.name}: ${list.length} colours, from Rs ${data.price}`);
    for (const c of list) console.log(`  ${c.colour.name.padEnd(15)} Rs ${String(c.price).padEnd(5)} ${tex(c) ? "cloth photo" : DRY ? "" : "colour only"} ← ${c.product}`);
    if (DRY) continue;
    if (existing) await prisma.fabric.update({ where: { id: existing.id }, data });
    else await prisma.fabric.create({ data });
  }

  if (left.length) console.log(`\nleft out (${left.length}):\n  ${left.join("\n  ")}`);
  if (!DRY && process.argv.includes("--deactivate-samples")) {
    const { count } = await prisma.fabric.updateMany({ where: { isSample: true }, data: { isActive: false } });
    console.log(`\nsample fabrics hidden: ${count}`);
  }
  if (DRY) console.log("\ndry run: nothing saved");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
