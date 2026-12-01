// Builds the Online Darzi fabric list from the shop's men's unstitched fabric products: one darzi
// fabric per fabric type (Karandi, Khaddar, Wool…), one colour per product colour, each colour
// priced as its product and linked to it (staff see which product to order). For a colour sold by
// several products the cheapest is used. Products whose colour isn't known are listed and left out.
// Re-runnable: fabrics are matched by name and their colours rebuilt.
//
//   npx tsx scripts/darzi-fabrics-from-products.ts [--dry-run] [--deactivate-samples]
// --deactivate-samples: hides the placeholder fabrics from scripts/seed-darzi.ts.
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { mediaFileExists } from "./lib/photo-restore";

const CATEGORY = "mens-fashion-unstitched-fabric";
const DRY = process.argv.includes("--dry-run");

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
    const data = {
      name: type.name,
      description: type.description,
      fabricType: type.name,
      quality: "Standard",
      season: type.season,
      pattern: type.pattern,
      isPremium: false,
      imageUrl: list.find((c) => c.image)?.image ?? null,
      colors: list.map((c) => ({ name: c.colour.name, hex: c.colour.hex, price: c.price, productId: c.productId })),
      price: Math.min(...list.map((c) => c.price)),
      boyPrice: null,
      isSample: false,
      isActive: true,
      sortOrder: (i + 1) * 10,
    };
    console.log(`\n${type.name}: ${list.length} colours, from Rs ${data.price}`);
    for (const c of list) console.log(`  ${c.colour.name.padEnd(12)} Rs ${String(c.price).padEnd(5)} ← ${c.product}`);
    if (DRY) continue;
    const existing = await prisma.fabric.findFirst({ where: { name: type.name, isSample: false } });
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
