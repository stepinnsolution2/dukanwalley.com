// Builds the Online Darzi fabric list from the shop's men's unstitched fabric products: one darzi
// fabric per fabric type (Karandi, Khaddar, Wool…), one colour per product colour, each colour
// priced as its product and linked to it (staff see which product to order). For a colour sold by
// several products the cheapest is used. Products whose colour isn't known are listed and left out.
// Re-runnable: fabrics are matched by name and their colours rebuilt.
//
// Each colour also gets a close-up of the real cloth for the 3D preview: the most even plain patch
// of its product photo (away from labels and buttons), mirror-tiled. It is kept on later runs (while its product and file stay the same), and
// made as soon as a colour's product has a photo, so re-run after photos are added or restored.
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

/** Products whose cloth close-up passed the checks but showed marks when looked at (2026-12-04). */
const NO_CLOTH_PHOTO = new Set(["Ivory Karandi Plain Suit for Men Winter Wear"]);

/**
 * Close-up of the cloth for the 3D preview, from the product photo: the most even patch of plain
 * cloth (scanned for the lowest brightness spread and edge detail, so labels, printed brand names,
 * buttons and fold edges are avoided), mirror-tiled so it repeats without seams. Also returns the
 * patch's average colour for the swatch. Patches far from the colour the fabric is named for
 * (white backgrounds, packaging cards) are passed over; null when no clean patch of about that
 * colour exists, and the colour is drawn instead.
 */
async function clothTexture(imageUrl: string, name: string, expectedHex: string): Promise<{ url: string; hex: string } | null> {
  const want = [1, 3, 5].map((i) => parseInt(expectedHex.slice(i, i + 2), 16));
  /** Rough perceptual distance (0–255) from the colour the fabric is named for. */
  const away = (r: number, g: number, b: number) => Math.sqrt((2 * (r - want[0]) ** 2 + 4 * (g - want[1]) ** 2 + 3 * (b - want[2]) ** 2) / 9);
  const file = path.join(uploadRoot(), decodeURIComponent(imageUrl.replace(/^\/api\/media\//, "").split("?")[0]));
  const meta = await sharp(file).metadata();
  const W0 = meta.width ?? 0, H0 = meta.height ?? 0;
  if (Math.min(W0, H0) < 200) return null;

  // Analyse a small copy.
  const k = 400 / Math.max(W0, H0);
  const { data, info } = await sharp(file).resize(Math.round(W0 * k), Math.round(H0 * k)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) lum[i] = 0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2];

  const win = Math.round(Math.min(W, H) * 0.16);
  const step = Math.max(2, Math.round(win / 5));
  const margin = Math.round(Math.min(W, H) * 0.04);
  let best: { x: number; y: number; score: number; std: number; away: number } | null = null;
  for (let y = margin; y + win <= H - margin; y += step) {
    for (let x = margin; x + win <= W - margin; x += step) {
      let sum = 0, sq = 0, edge = 0, n = 0, rs = 0, gs = 0, bs = 0;
      for (let yy = y; yy < y + win; yy += 2) {
        for (let xx = x; xx < x + win; xx += 2) {
          const v = lum[yy * W + xx];
          const i3 = (yy * W + xx) * 3;
          rs += data[i3];
          gs += data[i3 + 1];
          bs += data[i3 + 2];
          sum += v;
          sq += v * v;
          edge += Math.abs(v - lum[yy * W + xx + 1]) + Math.abs(v - lum[(yy + 1) * W + xx]);
          n++;
        }
      }
      const mean = sum / n;
      const std = Math.sqrt(Math.max(0, sq / n - mean * mean));
      // Very dark or blown-out patches are shadows or highlights, not the cloth's colour.
      const exposure = mean < 18 || mean > 245 ? 40 : 0;
      const d = away(rs / n, gs / n, bs / n);
      const score = std + (edge / n) * 1.5 + exposure + d * 0.6;
      if (!best || score < best.score) best = { x, y, score, std, away: d };
    }
  }
  if (!best || best.std > 16 || best.away > 70) return null;

  // Average colour of the patch.
  let r = 0, g = 0, b = 0, n = 0;
  for (let yy = best.y; yy < best.y + win; yy++) {
    for (let xx = best.x; xx < best.x + win; xx++) {
      const i = (yy * W + xx) * 3;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n++;
    }
  }
  const hex = `#${[r, g, b].map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join("")}`;

  // Cut the patch from the full-size photo, then even out its lighting (divide by a heavy blur,
  // keep the average colour): folds and shading would otherwise repeat as diamonds once tiled,
  // while the weave stays. Then mirror it 2×2 so the tile repeats without seams.
  const cut = await sharp(file)
    .extract({ left: Math.round(best.x / k), top: Math.round(best.y / k), width: Math.round(win / k), height: Math.round(win / k) })
    .resize(256, 256)
    .removeAlpha()
    .raw()
    .toBuffer();
  const blur = await sharp(cut, { raw: { width: 256, height: 256, channels: 3 } }).blur(24).raw().toBuffer();
  const avg = [0, 1, 2].map((ch) => {
    let t = 0;
    for (let i = ch; i < cut.length; i += 3) t += cut[i];
    return t / (cut.length / 3);
  });
  const even = Buffer.alloc(cut.length);
  for (let i = 0; i < cut.length; i++) even[i] = Math.max(0, Math.min(255, Math.round((cut[i] / Math.max(1, blur[i])) * avg[i % 3])));
  // Quality gate: once evened out, real cloth is a fine, uniform weave. Spots, seams, fold lines
  // or a stray object would repeat visibly across the suit, so then the drawn colour is used.
  // Very dark cloth shows little weave in a photo and its noise is amplified: drawn as well.
  const lums: number[] = [];
  for (let i = 0; i < even.length; i += 3) lums.push(0.299 * even[i] + 0.587 * even[i + 1] + 0.114 * even[i + 2]);
  const m = lums.reduce((t, v) => t + v, 0) / lums.length;
  const tol = Math.max(8, m * 0.07);
  const outliers = lums.filter((v) => Math.abs(v - m) > tol).length / lums.length;
  if (m < 45 || outliers > 0.004) return null;
  const patch = await sharp(even, { raw: { width: 256, height: 256, channels: 3 } }).png().toBuffer();
  const [flop, flip, both] = await Promise.all([sharp(patch).flop().toBuffer(), sharp(patch).flip().toBuffer(), sharp(patch).flip().flop().toBuffer()]);
  const tile = await sharp({ create: { width: 512, height: 512, channels: 3, background: "#000" } })
    .composite([
      { input: patch, left: 0, top: 0 },
      { input: flop, left: 256, top: 0 },
      { input: flip, left: 0, top: 256 },
      { input: both, left: 256, top: 256 },
    ])
    .webp({ quality: 85 })
    .toBuffer();
  return { url: await saveProcessedImage(tile, `cloth-${slugify(name)}`, "webp"), hex };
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

  type Pick = { productId: string; product: string; price: number; image: string | null; colour: (typeof COLOURS)[number] };
  const byType = new Map<string, Map<string, Pick>>();
  const left: string[] = [];
  for (const p of products) {
    const type = TYPES.find((t) => t.test.test(p.name)) ?? TYPES.find((t) => t.test.test(p.description ?? ""));
    // Colour from the name (often more precise: "Sea Green"), else the product's colour option.
    const option = p.variants.map((v) => (v.options as Record<string, string>)?.color).find(Boolean);
    const colour = colourOf(p.name) || (option ? colourOf(option) : null);
    if (!type || !colour) {
      left.push(`${p.name} (${!type ? "fabric type" : "colour"} unknown)`);
      continue;
    }
    const price = Math.round(Number(p.basePrice));
    const colours = byType.get(type.name) ?? new Map<string, Pick>();
    byType.set(type.name, colours);
    const current = colours.get(colour.name);
    if (!current || price < current.price) {
      const image = p.images.map((i) => i.url).find(mediaFileExists) ?? null;
      colours.set(colour.name, { productId: p.id, product: p.name, price, image, colour });
    }
  }

  for (const [i, type] of TYPES.entries()) {
    const colours = byType.get(type.name);
    if (!colours?.size) continue;
    const list = COLOURS.filter((c) => colours.has(c.name)).map((c) => colours.get(c.name)!);
    const existing = DRY ? null : await prisma.fabric.findFirst({ where: { name: type.name, isSample: false } });
    const before = new Map(((existing?.colors ?? []) as FabricColor[]).map((c) => [c.productId, c]));
    // productId → cloth close-up and the swatch colour measured from it.
    const textures = new Map<string, { url: string; hex: string }>();
    for (const c of list) {
      const kept = before.get(c.productId);
      if (!REBUILD && kept?.textureUrl && mediaFileExists(kept.textureUrl)) textures.set(c.productId, { url: kept.textureUrl, hex: kept.hex });
      else if (c.image && !DRY && !NO_CLOTH_PHOTO.has(c.product)) {
        const made = await clothTexture(c.image, `${type.name} ${c.colour.name}`, c.colour.hex).catch((e) => {
          console.log(`  texture failed for ${c.colour.name}: ${(e as Error).message}`);
          return null;
        });
        if (made) textures.set(c.productId, made);
      }
    }
    const data = {
      name: type.name,
      description: type.description,
      fabricType: type.name,
      quality: "Standard",
      season: type.season,
      pattern: type.pattern,
      isPremium: false,
      // The card shows the clean cloth close-up, never the product photo (labels, packaging).
      imageUrl: list.map((c) => textures.get(c.productId)?.url).find(Boolean) ?? null,
      colors: list.map((c) => ({
        name: c.colour.name,
        // The swatch shows the real cloth's colour when we have a close-up of it.
        hex: textures.get(c.productId)?.hex ?? c.colour.hex,
        price: c.price,
        productId: c.productId,
        ...(textures.has(c.productId) ? { textureUrl: textures.get(c.productId)!.url } : {}),
      })),
      price: Math.min(...list.map((c) => c.price)),
      boyPrice: null,
      isSample: false,
      isActive: true,
      sortOrder: (i + 1) * 10,
    };
    console.log(`\n${type.name}: ${list.length} colours, from Rs ${data.price}`);
    for (const c of list) console.log(`  ${c.colour.name.padEnd(12)} Rs ${String(c.price).padEnd(5)} ${textures.has(c.productId) ? "cloth photo" : "colour only"} ← ${c.product}`);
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
