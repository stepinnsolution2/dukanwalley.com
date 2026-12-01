// Adds or updates Online Darzi stitchers (tailors) from a JSON file kept out of git (phone numbers
// are private): [{ "name", "city", "phone", "stitchingPrice", "boyStitchingPrice"?, "deliveryDays"?, "description"? }].
// Matched by name, so it's safe to re-run after editing the file.
//
//   npx tsx scripts/add-stitchers.ts private/darzi-stitchers.json [--deactivate-samples]
// --deactivate-samples: hides the "(sample)" test stitchers from scripts/seed-darzi.ts.
import "dotenv/config";
import { readFileSync } from "fs";
import { prisma } from "../src/lib/db";

type Row = { name: string; city?: string; phone?: string; stitchingPrice: number; boyStitchingPrice?: number; deliveryDays?: number; description?: string };

async function main() {
  const file = process.argv[2];
  if (!file || file.startsWith("--")) throw new Error("Usage: npx tsx scripts/add-stitchers.ts <stitchers.json> [--deactivate-samples]");
  const rows = JSON.parse(readFileSync(file, "utf8")) as Row[];
  for (const [i, r] of rows.entries()) {
    if (!r.name?.trim() || !(r.stitchingPrice > 0)) throw new Error(`row ${i + 1}: name and stitchingPrice are required`);
    const data = {
      name: r.name.trim(),
      city: r.city?.trim() || null,
      phone: r.phone?.trim() || null,
      stitchingPrice: r.stitchingPrice,
      boyStitchingPrice: r.boyStitchingPrice ?? null,
      deliveryDays: r.deliveryDays ?? 7,
      description: r.description?.trim() || null,
      isActive: true,
      sortOrder: (i + 1) * 10,
    };
    const existing = await prisma.stitcher.findFirst({ where: { name: data.name } });
    if (existing) await prisma.stitcher.update({ where: { id: existing.id }, data });
    else await prisma.stitcher.create({ data });
    console.log(`${existing ? "updated" : "added"} stitcher: ${data.name} (${data.city ?? "-"}, Rs ${data.stitchingPrice}, ${data.deliveryDays} days)`);
  }
  if (process.argv.includes("--deactivate-samples")) {
    const { count } = await prisma.stitcher.updateMany({ where: { name: { endsWith: "(sample)" } }, data: { isActive: false } });
    console.log(`sample stitchers hidden: ${count}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
