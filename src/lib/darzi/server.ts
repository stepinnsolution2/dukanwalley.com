// Online Darzi on the server: the store and product custom suits are sold as, the catalogue the
// designer loads, and the specification copied onto an order for the tailor.
import { prisma } from "@/lib/db";
import { DARZI_STORE_EMAIL, UNLIMITED_STOCK } from "@/lib/catalog";
import { BUSINESS } from "@/lib/seo";
import { uniqueVendorSlug } from "@/lib/vendor-slug";
import { KycStatus, ProductApprovalStatus, UserRole, VendorRestriction } from "@/generated/prisma/enums";
import {
  DARZI_DEFAULTS,
  GROUPS_BY_KEY,
  OPTION_GROUPS,
  WEARER_LABELS,
  type DarziDefaults,
  type FabricColor,
  type FabricRow,
  type OptionRow,
  type PriceLine,
  type StitcherRow,
  type Wearer,
} from "./catalog";
import { MEASUREMENTS, type Measurements } from "./measurements";

/** Custom suits are sold as one product of an internal store, so cart, checkout and payouts just work. */
export const DARZI_SOURCE = "darzi";
const PRODUCT_REF = "custom-shalwar-kameez";
const STORE_EMAIL = DARZI_STORE_EMAIL;
const STORE_NAME = "Online Darzi";
const CATEGORY_SLUG = "mens-fashion-shalwar-kameez";
const SETTINGS_KEY = "DARZI_DEFAULTS";

/** Categories that show the Online Darzi offer (men's and boys' shalwar kameez). */
export const DARZI_CATEGORY_SLUGS = ["mens-fashion", "mens-fashion-shalwar-kameez", "kids-baby-boys-clothing"];

export function isDarziProduct(p: { source: string | null }) {
  return p.source === DARZI_SOURCE;
}

async function ensureStore() {
  const existing = await prisma.vendorProfile.findFirst({ where: { user: { email: STORE_EMAIL } } });
  if (existing) return existing;
  const user = await prisma.user.create({
    data: {
      email: STORE_EMAIL,
      name: STORE_NAME,
      role: UserRole.VENDOR,
      vendorProfile: {
        create: {
          storeName: STORE_NAME,
          slug: await uniqueVendorSlug(STORE_NAME),
          phone: BUSINESS.phone,
          addressLine1: BUSINESS.streetAddress,
          city: BUSINESS.city,
          region: BUSINESS.region,
          market: "PK",
          kycStatus: KycStatus.APPROVED,
          restriction: VendorRestriction.NONE,
          verificationNotes: "Internal store for Online Darzi custom-stitched shalwar kameez.",
        },
      },
    },
    include: { vendorProfile: true },
  });
  return user.vendorProfile!;
}

async function ensureProduct(vendorId: string) {
  const existing = await prisma.product.findUnique({
    where: { source_sourceRef: { source: DARZI_SOURCE, sourceRef: PRODUCT_REF } },
  });
  if (existing) return existing;
  const category =
    (await prisma.category.findUnique({ where: { slug: CATEGORY_SLUG } })) ??
    (await prisma.category.findFirstOrThrow({ where: { slug: { contains: "shalwar" } } }));
  return prisma.product.create({
    data: {
      slug: "online-darzi-custom-shalwar-kameez",
      name: "Custom Stitched Shalwar Kameez (Online Darzi)",
      description:
        "Design your own shalwar kameez: choose the fabric, collar, cuffs, pockets and shalwar style, give your measurements and pick a tailor. See it in 3D before you order.",
      basePrice: DARZI_DEFAULTS.stitchingPrice,
      categoryId: category.id,
      vendorId,
      source: DARZI_SOURCE,
      sourceRef: PRODUCT_REF,
      stock: UNLIMITED_STOCK,
      unlimitedStock: true,
      showStockCount: false,
      approvalStatus: ProductApprovalStatus.APPROVED,
      approvedAt: new Date(),
      displayOnStorefront: true,
      availableForSale: true,
    },
  });
}

let setup: Promise<{ productId: string; vendorId: string }> | null = null;

/**
 * Creates the Online Darzi store, product and style options when missing. Safe to call often;
 * runs once per server process.
 */
export function ensureDarziSetup() {
  setup ??= (async () => {
    await prisma.darziOption.createMany({
      data: OPTION_GROUPS.flatMap((g) =>
        g.choices.map((c, i) => ({ group: g.group, key: c.key, label: c.label, description: c.description, price: c.price, sortOrder: i * 10 })),
      ),
      skipDuplicates: true,
    });
    const store = await ensureStore();
    const product = await ensureProduct(store.id);
    return { productId: product.id, vendorId: store.id };
  })().catch((e) => {
    setup = null;
    throw e;
  });
  return setup;
}

export async function darziDefaults(): Promise<DarziDefaults> {
  const row = await prisma.platformSetting.findUnique({ where: { key: SETTINGS_KEY } });
  return { ...DARZI_DEFAULTS, ...((row?.value as Partial<DarziDefaults> | null) ?? {}) };
}

export async function saveDarziDefaults(value: DarziDefaults) {
  await prisma.platformSetting.upsert({
    where: { key: SETTINGS_KEY },
    create: { key: SETTINGS_KEY, value },
    update: { value },
  });
}

const num = (d: { toString(): string } | null) => (d == null ? null : Number(d.toString()));

export function fabricRow(f: {
  id: string;
  name: string;
  description: string | null;
  fabricType: string;
  quality: string;
  season: string;
  pattern: string;
  isPremium: boolean;
  imageUrl: string | null;
  textureUrl: string | null;
  colors: unknown;
  price: { toString(): string };
  boyPrice: { toString(): string } | null;
}): FabricRow {
  return {
    id: f.id,
    name: f.name,
    description: f.description,
    fabricType: f.fabricType,
    quality: f.quality,
    season: f.season,
    pattern: f.pattern,
    isPremium: f.isPremium,
    imageUrl: f.imageUrl,
    textureUrl: f.textureUrl,
    colors: Array.isArray(f.colors) ? (f.colors as FabricColor[]) : [],
    price: num(f.price)!,
    boyPrice: num(f.boyPrice),
  };
}

export function stitcherRow(s: {
  id: string;
  name: string;
  description: string | null;
  city: string | null;
  stitchingPrice: { toString(): string };
  boyStitchingPrice: { toString(): string } | null;
  deliveryDays: number;
}): StitcherRow {
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    city: s.city,
    stitchingPrice: num(s.stitchingPrice)!,
    boyStitchingPrice: num(s.boyStitchingPrice),
    deliveryDays: s.deliveryDays,
  };
}

/** Active fabrics, stitchers and options with the admin's labels and prices. */
export async function loadDarziCatalog() {
  await ensureDarziSetup();
  const [fabrics, stitchers, options, defaults] = await Promise.all([
    prisma.fabric.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.stitcher.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.darziOption.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }] }),
    darziDefaults(),
  ]);
  return {
    // The shop product behind each colour is for staff only.
    fabrics: fabrics.map(fabricRow).map((f) => ({
      ...f,
      colors: f.colors.map((c) => ({ name: c.name, hex: c.hex, ...(c.price != null ? { price: c.price } : {}), ...(c.textureUrl ? { textureUrl: c.textureUrl } : {}) })),
    })),
    stitchers: stitchers.map(stitcherRow),
    options: options.map(
      (o): OptionRow => ({ group: o.group, key: o.key, label: o.label, description: o.description, price: Number(o.price) }),
    ),
    defaults,
  };
}

export type DarziCatalog = Awaited<ReturnType<typeof loadDarziCatalog>>;

/** The Online Darzi fabric and colour made from this shop product (an unstitched fabric), if any. */
export async function darziFabricForProduct(productId: string) {
  const fabric = await prisma.fabric.findFirst({
    where: { isActive: true, colors: { array_contains: [{ productId }] } },
    select: { id: true, name: true, colors: true },
  });
  const color = fabric && Array.isArray(fabric.colors) ? (fabric.colors as FabricColor[]).find((c) => c.productId === productId) : null;
  return fabric && color ? { fabricId: fabric.id, fabricName: fabric.name, colorName: color.name } : null;
}

/** What the tailor needs, copied onto the order line so later edits to fabrics or stitchers don't change it. */
export type CustomSpec = {
  designId: string;
  wearer: Wearer;
  fabric: {
    id: string;
    name: string;
    fabricType: string;
    quality: string;
    color: string;
    colorHex: string;
    /** Shop product to order this fabric from, when the colour is linked to one. */
    sourceProduct?: { id: string; name: string; slug: string } | null;
  };
  stitcher: { id: string; name: string; city: string | null; phone: string | null } | null;
  /** Group label → chosen option label, in designer order. */
  style: { group: string; label: string; value: string }[];
  extras: string[];
  measurements: Measurements;
  unit: string;
  notes: string | null;
  stitchingDays: number;
  price: number;
  priceBreakdown: PriceLine[];
  hasPhoto: boolean;
};

type DesignForSpec = {
  id: string;
  wearer: Wearer;
  colorName: string;
  colorHex: string;
  options: unknown;
  measurements: unknown;
  unit: string;
  notes: string | null;
  photoKey: string | null;
  stitchingDays: number;
  price: { toString(): string };
  priceBreakdown: unknown;
  fabric: { id: string; name: string; fabricType: string; quality: string; colors?: unknown };
  stitcher: { id: string; name: string; city: string | null; phone: string | null } | null;
};

export async function buildCustomSpec(d: DesignForSpec): Promise<CustomSpec> {
  const rows = await prisma.darziOption.findMany();
  const colors = Array.isArray(d.fabric.colors) ? (d.fabric.colors as FabricColor[]) : [];
  const productId = colors.find((c) => c.name === d.colorName)?.productId;
  const sourceProduct = productId ? await prisma.product.findUnique({ where: { id: productId }, select: { id: true, name: true, slug: true } }) : null;
  const label = (group: string, key: string) => rows.find((r) => r.group === group && r.key === key)?.label ?? key;
  const stored = (d.options ?? {}) as { options?: Record<string, string>; extras?: string[] };
  const style = OPTION_GROUPS.filter((g) => !g.multi && stored.options?.[g.group]).map((g) => ({
    group: g.group,
    label: g.label,
    value: label(g.group, stored.options![g.group]),
  }));
  return {
    designId: d.id,
    wearer: d.wearer,
    fabric: { id: d.fabric.id, name: d.fabric.name, fabricType: d.fabric.fabricType, quality: d.fabric.quality, color: d.colorName, colorHex: d.colorHex, sourceProduct },
    stitcher: d.stitcher ? { id: d.stitcher.id, name: d.stitcher.name, city: d.stitcher.city, phone: d.stitcher.phone } : null,
    style,
    extras: (stored.extras ?? []).map((k) => label("extras", k)),
    measurements: d.measurements as Measurements,
    unit: d.unit,
    notes: d.notes,
    stitchingDays: d.stitchingDays,
    price: Number(d.price.toString()),
    priceBreakdown: d.priceBreakdown as PriceLine[],
    hasPhoto: !!d.photoKey,
  };
}

/** Short line for carts, order titles and emails, e.g. "Man · Wash & Wear Classic, Navy · Stitcher: Ali Tailors". */
export function designSummary(d: {
  wearer: Wearer;
  colorName: string;
  fabric: { name: string };
  stitcher: { name: string } | null;
}) {
  return [
    WEARER_LABELS[d.wearer],
    `${d.fabric.name}, ${d.colorName}`,
    d.stitcher ? `Stitcher: ${d.stitcher.name}` : "No stitcher chosen",
  ].join(" · ");
}

/** Plain-text tailor specification, for emails. */
export function specText(spec: CustomSpec) {
  const lines = [
    `${WEARER_LABELS[spec.wearer]} shalwar kameez, design ${spec.designId}`,
    spec.stitcher ? `Stitcher: ${spec.stitcher.name}${spec.stitcher.city ? ` (${spec.stitcher.city})` : ""}` : "⚠ NO STITCHER SELECTED: the customer did not choose a stitcher. Please assign one.",
    `Fabric: ${spec.fabric.name} (${spec.fabric.fabricType}, ${spec.fabric.quality}), colour ${spec.fabric.color}`,
    spec.fabric.sourceProduct
      ? `Order the fabric from: ${spec.fabric.sourceProduct.name} (${process.env.NEXT_PUBLIC_APP_URL ?? ""}/products/${spec.fabric.sourceProduct.slug})`
      : "",
    ...spec.style.map((s) => `${s.label}: ${s.value}`),
    spec.extras.length ? `Extras: ${spec.extras.join(", ")}` : "",
    "Measurements:",
    ...MEASUREMENTS.filter((m) => spec.measurements[m.key] != null).map((m) => {
      const cm = spec.measurements[m.key]!;
      return m.kg ? `  ${m.label}: ${cm} kg` : `  ${m.label}: ${(cm / 2.54).toFixed(2)} in (${cm} cm)`;
    }),
    spec.notes ? `Customer note: ${spec.notes}` : "",
    `Stitching time: ${spec.stitchingDays} days`,
  ];
  return lines.filter(Boolean).join("\n");
}

export function groupLabel(group: string) {
  return GROUPS_BY_KEY.get(group)?.label ?? group;
}
