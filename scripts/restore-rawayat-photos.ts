// Restores Rawla (rawayat) photos from metadata.photoSources: the supplier photos that passed the
// logo review, in display order. Only products whose photo files are missing are touched; a photo
// the supplier no longer serves is left out, and a product left with none stays as it is (run
// scripts/hide-missing-photos.ts afterwards). Re-runnable.
//
//   npx tsx scripts/restore-rawayat-photos.ts [--limit=N]
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { saveUpload } from "../src/lib/storage";
import { photosMissing, replacePhotos } from "./lib/photo-restore";

const LIMIT = Number(process.argv.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? 0);
const CONCURRENCY = 4;

async function download(src: string, attempts = 3): Promise<string> {
  try {
    const res = await fetch(`${src}?width=1400`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await saveUpload(new Blob([new Uint8Array(await res.arrayBuffer())]).stream(), "image")).url;
  } catch (e) {
    if (attempts <= 1) throw e;
    await new Promise((r) => setTimeout(r, 2000));
    return download(src, attempts - 1);
  }
}

async function main() {
  let products = await prisma.product.findMany({
    where: { source: "rawayat", displayOnStorefront: true },
    select: { id: true, name: true, metadata: true },
    orderBy: { createdAt: "asc" },
  });
  if (LIMIT) products = products.slice(0, LIMIT);
  const counts = { restored: 0, alreadyOk: 0, noSources: 0, nothingDownloaded: 0, photos: 0, failed: 0 };
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < products.length) {
        const p = products[next++];
        const sources = ((p.metadata ?? {}) as { photoSources?: string[] }).photoSources ?? [];
        if (!sources.length) {
          counts.noSources += 1;
          continue;
        }
        if (!(await photosMissing(p.id))) {
          counts.alreadyOk += 1;
          continue;
        }
        const urls: string[] = [];
        for (const src of sources) {
          try {
            urls.push(await download(src));
          } catch (e) {
            counts.failed += 1;
            console.log(`  photo failed (${(e as Error).message}): ${src}`);
          }
        }
        if (!urls.length) {
          counts.nothingDownloaded += 1;
          continue;
        }
        await prisma.$transaction((tx) => replacePhotos(tx, p.id, urls));
        counts.restored += 1;
        counts.photos += urls.length;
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
