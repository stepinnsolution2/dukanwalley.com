// After the photo restore: drops photo rows whose file is missing, and hides products left with no
// photo (marked metadata.hiddenNoPhotos so an importer's --restore-photos shows them again).
// Dry run unless --apply.
//
//   npx tsx scripts/hide-missing-photos.ts [--apply] [--source=borjan]
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { mediaFileExists } from "./lib/photo-restore";

const arg = (n: string) => process.argv.find((a) => a.startsWith(`--${n}`));
const APPLY = !!arg("apply");
const SOURCE = arg("source=")?.split("=")[1];

async function main() {
  const products = await prisma.product.findMany({
    where: { displayOnStorefront: true, ...(SOURCE ? { source: SOURCE } : {}) },
    select: { id: true, source: true, metadata: true, images: { select: { id: true, url: true } } },
  });
  const counts = new Map<string, { checked: number; brokenRows: number; hidden: number }>();
  for (const p of products) {
    const c = counts.get(p.source ?? "(manual)") ?? { checked: 0, brokenRows: 0, hidden: 0 };
    counts.set(p.source ?? "(manual)", c);
    c.checked += 1;
    const broken = p.images.filter((i) => !mediaFileExists(i.url));
    if (!broken.length) continue;
    c.brokenRows += broken.length;
    const hide = broken.length === p.images.length;
    if (hide) c.hidden += 1;
    if (!APPLY) continue;
    await prisma.$transaction(async (tx) => {
      await tx.productImage.deleteMany({ where: { id: { in: broken.map((b) => b.id) } } });
      if (hide) {
        const meta = { ...((p.metadata ?? {}) as Record<string, unknown>), hiddenNoPhotos: true };
        await tx.product.update({ where: { id: p.id }, data: { displayOnStorefront: false, metadata: meta } });
      }
    });
  }
  console.table([...counts.entries()].map(([source, c]) => ({ source, ...c })));
  console.log(APPLY ? "applied" : "dry run: nothing changed (add --apply)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
