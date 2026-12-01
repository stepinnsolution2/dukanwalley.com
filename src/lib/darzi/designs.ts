// Saving Online Darzi designs: everything the customer sent is checked against the database
// (active fabric and colour, stitcher, options, measurements) and the price is worked out here.
import sharp from "sharp";
import { z } from "zod";
import { prisma } from "@/lib/db";
import type { CartOwner } from "@/lib/cart-session";
import { deletePrivateFile, savePrivateImage } from "@/lib/private-files";
import { GROUPS_BY_KEY, OPTION_GROUPS, priceDesign } from "./catalog";
import { checkMeasurements, cleanMeasurements, type MeasurementIssue } from "./measurements";
import { darziDefaults, fabricRow, stitcherRow } from "./server";

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export const designInputSchema = z.object({
  wearer: z.enum(["MAN", "BOY"]),
  fabricId: z.string().min(1),
  colorName: z.string().min(1).max(60),
  stitcherId: z.string().min(1).nullable(),
  options: z.record(z.string(), z.string()),
  extras: z.array(z.string()).max(20),
  measurements: z.record(z.string(), z.number()),
  unit: z.enum(["in", "cm"]),
  notes: z.string().trim().max(1000).optional(),
  /** Customer agreed to their photo being stored and used for this order. Required with a photo. */
  photoConsent: z.boolean().optional(),
  /** Reorder: keep the photo of this earlier design of theirs instead of uploading again. */
  keepPhotoFrom: z.string().optional(),
  /** Signed-in customers: also save the measurements under this name. */
  saveProfileName: z.string().trim().min(1).max(60).optional(),
});

export type DesignInput = z.infer<typeof designInputSchema>;

export class DesignError extends Error {
  constructor(
    message: string,
    public issues?: MeasurementIssue[],
  ) {
    super(message);
  }
}

/** Designs belong to the signed-in user, or to the guest cart session that made them. */
export function designOwnerWhere(owner: CartOwner) {
  return "userId" in owner ? { userId: owner.userId } : { sessionId: owner.sessionId };
}

/** The photo, cleaned: turned upright, location and camera data removed, resized, re-encoded. */
async function processPhoto(file: File) {
  if (file.size > MAX_PHOTO_BYTES) throw new DesignError("The photo is larger than 10 MB");
  try {
    return await sharp(Buffer.from(await file.arrayBuffer()))
      .rotate()
      .resize(1200, 1200, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new DesignError("We couldn't read that photo. Please upload a JPG or PNG picture.");
  }
}

async function processPreview(file: File) {
  if (file.size > 8 * 1024 * 1024) return null;
  return sharp(Buffer.from(await file.arrayBuffer()))
    .resize(900, 900, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer()
    .catch(() => null);
}

export async function createDesign(input: DesignInput, owner: CartOwner, files: { photo: File | null; preview: File | null }) {
  const [fabric, stitcher, optionRows, defaults] = await Promise.all([
    prisma.fabric.findFirst({ where: { id: input.fabricId, isActive: true } }),
    input.stitcherId ? prisma.stitcher.findFirst({ where: { id: input.stitcherId, isActive: true } }) : null,
    prisma.darziOption.findMany({ where: { isActive: true } }),
    darziDefaults(),
  ]);
  if (!fabric) throw new DesignError("That fabric is no longer available. Please choose another.");
  const f = fabricRow(fabric);
  const color = f.colors.find((c) => c.name === input.colorName);
  if (!color) throw new DesignError("Please choose a colour for the fabric.");
  if (input.stitcherId && !stitcher) throw new DesignError("That stitcher is no longer available. Please choose another.");

  // Every style group needs an offered choice; extras must be offered too.
  const offered = (group: string, key: string) => optionRows.some((r) => r.group === group && r.key === key);
  const options: Record<string, string> = {};
  for (const g of OPTION_GROUPS) {
    if (g.multi) continue;
    const key = input.options[g.group];
    const available = optionRows.filter((r) => r.group === g.group);
    if (!available.length) continue;
    if (!key || !offered(g.group, key)) throw new DesignError(`Please choose: ${g.label}`);
    options[g.group] = key;
  }
  const extras = [...new Set(input.extras)].filter((k) => offered("extras", k));
  if (extras.length !== new Set(input.extras).size) throw new DesignError("One of the extras is no longer offered. Please review them.");

  const measurements = cleanMeasurements(input.measurements);
  const issues = checkMeasurements(measurements, input.wearer);
  if (issues.some((i) => i.level === "error")) {
    throw new DesignError("Please check your measurements.", issues.filter((i) => i.level === "error"));
  }

  const rows = optionRows.map((r) => ({ group: r.group, key: r.key, label: r.label, description: r.description, price: Number(r.price) }));
  const price = priceDesign({
    wearer: input.wearer,
    fabric: f,
    color,
    stitcher: stitcher ? stitcherRow(stitcher) : null,
    defaults,
    choice: { options, extras },
    optionRows: rows,
  });

  let photoKey: string | null = null;
  let photoConsentAt: Date | null = null;
  if (files.photo) {
    if (!input.photoConsent) throw new DesignError("Please agree to how we use your photo, or remove it.");
    photoKey = await savePrivateImage(await processPhoto(files.photo), "webp");
    photoConsentAt = new Date();
  } else if (input.keepPhotoFrom) {
    const earlier = await prisma.customDesign.findFirst({
      where: { id: input.keepPhotoFrom, ...designOwnerWhere(owner), photoKey: { not: null } },
      select: { photoKey: true, photoConsentAt: true },
    });
    if (earlier) {
      photoKey = earlier.photoKey;
      photoConsentAt = earlier.photoConsentAt;
    }
  }
  const previewData = files.preview ? await processPreview(files.preview) : null;
  const previewKey = previewData ? await savePrivateImage(previewData, "webp") : null;

  const design = await prisma.customDesign.create({
    data: {
      ...designOwnerWhere(owner),
      wearer: input.wearer,
      fabricId: fabric.id,
      colorName: color.name,
      colorHex: color.hex,
      stitcherId: stitcher?.id ?? null,
      options: { options, extras },
      measurements,
      unit: input.unit,
      notes: input.notes || null,
      photoKey,
      photoConsentAt,
      previewKey,
      price: price.total,
      priceBreakdown: price.lines,
      stitchingDays: stitcher?.deliveryDays ?? defaults.deliveryDays,
    },
  });

  if (input.saveProfileName && "userId" in owner) {
    const existing = await prisma.measurementProfile.findFirst({ where: { userId: owner.userId, name: input.saveProfileName } });
    const data = { wearer: input.wearer, unit: input.unit, values: measurements };
    if (existing) await prisma.measurementProfile.update({ where: { id: existing.id }, data });
    else await prisma.measurementProfile.create({ data: { ...data, userId: owner.userId, name: input.saveProfileName } });
  }
  return design;
}

/**
 * Removes the customer's photo from their designs. The photo file is shared by designs copied
 * from each other (reorders), so it's deleted from all of this owner's designs together.
 */
export async function deleteDesignPhoto(designId: string, owner: CartOwner) {
  const design = await prisma.customDesign.findFirst({ where: { id: designId, ...designOwnerWhere(owner) } });
  if (!design?.photoKey) return false;
  // The preview pictures show the face too, so they go as well.
  const sharing = await prisma.customDesign.findMany({
    where: { photoKey: design.photoKey, ...designOwnerWhere(owner) },
    select: { previewKey: true },
  });
  await prisma.customDesign.updateMany({
    where: { photoKey: design.photoKey, ...designOwnerWhere(owner) },
    data: { photoKey: null, previewKey: null, photoDeletedAt: new Date() },
  });
  await deletePrivateFile(design.photoKey);
  for (const d of sharing) if (d.previewKey) await deletePrivateFile(d.previewKey);
  return true;
}

export function groupTitle(group: string) {
  return GROUPS_BY_KEY.get(group)?.label ?? group;
}
