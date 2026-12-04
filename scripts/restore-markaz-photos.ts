// Restores Markaz product photos from the photo links saved with each Markaz import (ImportJob
// .products[].imageUrls), so the original Excel files aren't needed. Watermarked photos are
// skipped, as on import. Only products whose photo files are missing are touched; a product hidden
// for lack of photos is shown again. Re-runnable.
//
//   npx tsx scripts/restore-markaz-photos.ts [--limit=N]
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { saveUpload } from "../src/lib/storage";
import { isWatermarked, SOURCE } from "../src/lib/importers/markaz";
import { photosMissing, replacePhotos } from "./lib/photo-restore";

const LIMIT = Number(process.argv.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? 0);
const CONCURRENCY = 4;

async function download(url: string, attempts = 3): Promise<string> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(45_000) });
    if (!res.ok || !res.body) throw Object.assign(new Error(`HTTP ${res.status}`), { final: res.status < 500 });
    return (await saveUpload(res.body, "image")).url;
  } catch (e) {
    if (attempts <= 1 || (e as { final?: boolean }).final) throw e;
    await new Promise((r) => setTimeout(r, 2000));
    return download(url, attempts - 1);
  }
}

async function main() {
  // Photo links per Markaz product; a later import of the same product wins.
  const links = new Map<string, string[]>();
  const jobs = await prisma.importJob.findMany({ where: { source: SOURCE }, orderBy: { createdAt: "asc" }, select: { products: true } });
  for (const job of jobs) {
    for (const p of (Array.isArray(job.products) ? job.products : []) as { ref?: string; imageUrls?: string[] }[]) {
      if (p?.ref && p.imageUrls?.length) links.set(String(p.ref), p.imageUrls);
    }
  }
  console.log(`${links.size} Markaz products with saved photo links`);

  let products = await prisma.product.findMany({ where: { source: SOURCE }, select: { id: true, name: true, sourceRef: true }, orderBy: { createdAt: "asc" } });
  if (LIMIT) products = products.slice(0, LIMIT);
  const counts = { restored: 0, alreadyOk: 0, noLinks: 0, nothingDownloaded: 0, photos: 0, failed: 0 };
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < products.length) {
        const p = products[next++];
        const urls = (links.get(String(p.sourceRef)) ?? []).filter((u) => !isWatermarked(u));
        if (!urls.length) {
          counts.noLinks += 1;
          continue;
        }
        if (!(await photosMissing(p.id))) {
          counts.alreadyOk += 1;
          continue;
        }
        const saved: string[] = [];
        for (const u of urls) {
          try {
            saved.push(await download(u));
          } catch (e) {
            counts.failed += 1;
            console.log(`  photo failed (${(e as Error).message}): ${u.split("?")[0]}`);
          }
        }
        if (!saved.length) {
          counts.nothingDownloaded += 1;
          console.log(`no photo for ${p.name}`);
          continue;
        }
        await prisma.$transaction((tx) => replacePhotos(tx, p.id, saved));
        counts.restored += 1;
        counts.photos += saved.length;
        if (counts.restored % 100 === 0) console.log(`… ${counts.restored} restored (${counts.photos} photos)`);
      }
    }),
  );
  console.log(`done: ${JSON.stringify(counts)}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
