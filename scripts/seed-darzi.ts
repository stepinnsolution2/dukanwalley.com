// Online Darzi sample data: placeholder fabrics (marked as samples in Admin › Online Darzi) until
// the real fabrics are added. Skips fabrics that already exist by name, so it's safe to re-run.
//   npx tsx scripts/seed-darzi.ts                         sample fabrics
//   npx tsx scripts/seed-darzi.ts --with-sample-stitchers also two test stitchers (local testing only)
import "dotenv/config";
import { prisma } from "../src/lib/db";

const FABRICS = [
  {
    name: "Wash & Wear Classic",
    fabricType: "Wash & Wear",
    quality: "Standard",
    season: "All season",
    pattern: "plain",
    price: 2200,
    boyPrice: 1500,
    description: "Easy-care everyday fabric that keeps its shape and needs little ironing.",
    colors: [
      ["White", "#f5f3ee"],
      ["Off-white", "#ece6d6"],
      ["Sky Blue", "#a9c6de"],
      ["Light Grey", "#c9cbcc"],
      ["Navy", "#1f2a44"],
      ["Black", "#1d1d1f"],
      ["Brown", "#6b4f3a"],
      ["Olive", "#5d6340"],
    ],
  },
  {
    name: "Egyptian Cotton",
    fabricType: "Cotton",
    quality: "Premium",
    season: "Summer",
    pattern: "plain",
    isPremium: true,
    price: 3800,
    boyPrice: 2600,
    description: "Soft, breathable long-staple cotton for hot days.",
    colors: [
      ["White", "#f7f5f0"],
      ["Cream", "#efe6cf"],
      ["Mint", "#c9e2d2"],
      ["Powder Blue", "#c3d4e6"],
    ],
  },
  {
    name: "Karandi",
    fabricType: "Karandi",
    quality: "Premium",
    season: "Winter",
    pattern: "textured",
    isPremium: true,
    price: 4200,
    boyPrice: 2900,
    description: "Warm, slightly textured winter fabric.",
    colors: [
      ["Charcoal", "#3b3d40"],
      ["Camel", "#b08a5e"],
      ["Maroon", "#5e1f26"],
      ["Bottle Green", "#1f3d2e"],
      ["Navy", "#232c45"],
    ],
  },
  {
    name: "Khaddar",
    fabricType: "Khaddar",
    quality: "Standard",
    season: "Winter",
    pattern: "textured",
    price: 2600,
    boyPrice: 1800,
    description: "Hand-feel slub weave, comfortable in cooler weather.",
    colors: [
      ["Beige", "#d8c7a4"],
      ["Grey", "#8c8f92"],
      ["Dark Brown", "#4a3628"],
      ["Black", "#222222"],
    ],
  },
  {
    name: "Boski Blend",
    fabricType: "Boski",
    quality: "Premium",
    season: "All season",
    pattern: "plain",
    isPremium: true,
    price: 5200,
    boyPrice: 3600,
    description: "Rich silk-blend with a soft sheen for Eid and weddings.",
    colors: [
      ["Golden Cream", "#e6d3a3"],
      ["Ivory", "#f1ead6"],
    ],
  },
  {
    name: "Striped Lawn",
    fabricType: "Cotton Lawn",
    quality: "Standard",
    season: "Summer",
    pattern: "stripes",
    price: 2400,
    boyPrice: 1600,
    description: "Light lawn with fine pin stripes.",
    colors: [
      ["Blue Stripe", "#9fb8d4"],
      ["Grey Stripe", "#b9bcbf"],
    ],
  },
];

const STITCHERS = [
  { name: "Test Tailor Lahore (sample)", city: "Lahore", stitchingPrice: 2500, boyStitchingPrice: 1800, deliveryDays: 7, description: "Sample stitcher for testing. Delete before going live." },
  { name: "Test Master Tailor (sample)", city: "Lahore", stitchingPrice: 3500, boyStitchingPrice: 2400, deliveryDays: 5, description: "Sample stitcher for testing. Delete before going live." },
];

async function main() {
  let sort = 0;
  for (const f of FABRICS) {
    sort += 10;
    if (await prisma.fabric.findFirst({ where: { name: f.name } })) continue;
    await prisma.fabric.create({
      data: {
        ...f,
        colors: f.colors.map(([name, hex]) => ({ name, hex })),
        isSample: true,
        sortOrder: sort,
      },
    });
    console.log(`fabric: ${f.name}`);
  }
  if (process.argv.includes("--with-sample-stitchers")) {
    for (const s of STITCHERS) {
      if (await prisma.stitcher.findFirst({ where: { name: s.name } })) continue;
      await prisma.stitcher.create({ data: s });
      console.log(`stitcher: ${s.name}`);
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
