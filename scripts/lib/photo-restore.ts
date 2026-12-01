// Shared by the importers' --restore-photos mode (after the 2026-12 server loss, when the product
// rows came back from the database restore but the photo files on the old server's disk did not).
import { existsSync } from "fs";
import path from "path";
import { prisma } from "../../src/lib/db";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

const uploadRoot = () => path.resolve(process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads"));

/** True when a stored media URL (/api/media/<key>) has its file on disk. External URLs count as present. */
export function mediaFileExists(url: string) {
  if (!url.startsWith("/api/media/")) return true;
  const key = decodeURIComponent(url.slice("/api/media/".length).split("?")[0]);
  if (key.includes("..")) return false;
  return existsSync(path.join(uploadRoot(), key));
}

/** A product needs its photos restored when it has none, or none of its photo files exist. */
export async function photosMissing(productId: string) {
  const images = await prisma.productImage.findMany({ where: { productId }, select: { url: true } });
  return !images.some((i) => mediaFileExists(i.url));
}

/** Replaces all of a product's photos, and shows it again if it was hidden for having none. */
export async function replacePhotos(tx: Tx, productId: string, urls: string[]) {
  await tx.productImage.deleteMany({ where: { productId } });
  await tx.productImage.createMany({ data: urls.map((url, i) => ({ productId, url, sortOrder: i })) });
  const p = await tx.product.findUnique({ where: { id: productId }, select: { metadata: true } });
  const meta = (p?.metadata ?? {}) as Record<string, unknown>;
  if (meta.hiddenNoPhotos) {
    delete meta.hiddenNoPhotos;
    await tx.product.update({ where: { id: productId }, data: { metadata: meta as object, displayOnStorefront: true } });
  }
}
