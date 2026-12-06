import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/authz";
import { isMarketCode } from "@/lib/markets";
import { Prisma } from "@/generated/prisma/client";

// Cost prices for the profit report (Admin › Profit). Owner only, like the commission figures.

const MAX_COST = 99_999_999;

/** Find products to enter a cost for: by name, SKU or id. */
export async function GET(req: Request) {
  const authz = await requirePermission("finance:view");
  if (!authz.ok) return authz.response;
  const sp = new URL(req.url).searchParams;
  const q = sp.get("q")?.trim() ?? "";
  const market = isMarketCode(sp.get("market")) ? (sp.get("market") as "PK" | "AE") : "PK";
  const missing = sp.get("missing") === "1";
  const products = await prisma.product.findMany({
    where: {
      vendor: { market },
      approvalStatus: "APPROVED",
      ...(missing ? { costPrice: null } : {}),
      ...(q
        ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { sku: { equals: q, mode: "insensitive" } }, { id: q }, { slug: q }] }
        : {}),
    },
    select: { id: true, name: true, slug: true, sku: true, source: true, basePrice: true, costPrice: true },
    orderBy: { updatedAt: "desc" },
    take: 30,
  });
  return NextResponse.json({ products });
}

const oneSchema = z.object({
  productId: z.string().min(1),
  costPrice: z.number().min(0).max(MAX_COST).nullable(),
});

/** Set (or clear, with null) one product's cost price. */
export async function PATCH(req: Request) {
  const authz = await requirePermission("finance:view");
  if (!authz.ok) return authz.response;
  const parsed = oneSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter the cost as a number, e.g. 1450" }, { status: 400 });
  const { productId, costPrice } = parsed.data;
  const updated = await prisma.product
    .update({
      where: { id: productId },
      data: { costPrice: costPrice === null ? null : new Prisma.Decimal(costPrice.toFixed(2)) },
      select: { id: true, costPrice: true },
    })
    .catch(() => null);
  if (!updated) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  await prisma.auditLog.create({
    data: { userId: authz.session.user.id, action: "PRODUCT_COST_SET", entity: "Product", entityId: productId, meta: { costPrice } },
  });
  return NextResponse.json({ product: updated });
}

const bulkSchema = z.object({
  market: z.enum(["PK", "AE"]),
  /** Supplier the products were imported from; "" = products listed here (no supplier). */
  source: z.string().max(60),
  /** Cost as a percentage of the selling price. */
  percent: z.number().min(1).max(100),
  /** Also replace costs already entered (otherwise only products without a cost are filled). */
  overwrite: z.boolean(),
});

/** Fill cost prices for a whole supplier as a percentage of the selling price. */
export async function POST(req: Request) {
  const authz = await requirePermission("finance:view");
  if (!authz.ok) return authz.response;
  const parsed = bulkSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a supplier and a percentage from 1 to 100" }, { status: 400 });
  const { market, source, percent, overwrite } = parsed.data;
  const count = await prisma.$executeRaw`
    -- "updatedAt" is left alone: a cost isn't a change shoppers or the sitemap should see.
    UPDATE "Product" p SET "costPrice" = round(p."basePrice" * ${percent}::numeric / 100)
    FROM "VendorProfile" v
    WHERE v.id = p."vendorId" AND v.market = ${market}::"Market"
      AND ${source === "" ? Prisma.sql`p.source IS NULL` : Prisma.sql`p.source = ${source}`}
      AND ${overwrite ? Prisma.sql`true` : Prisma.sql`p."costPrice" IS NULL`}`;
  await prisma.auditLog.create({
    data: {
      userId: authz.session.user.id,
      action: "PRODUCT_COST_BULK",
      entity: "Product",
      entityId: source || "(listed here)",
      meta: { market, source, percent, overwrite, count },
    },
  });
  return NextResponse.json({ count });
}
