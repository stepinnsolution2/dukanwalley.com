// Profit per product for Admin › Profit (owner only). Profit on a line = the selling price less the
// sales tax inside it, less the cost price. Each order line uses the cost copied onto it when it was
// ordered; lines from before a cost was set fall back to the product's current cost ("estimated").
import { prisma } from "@/lib/db";
import { rangeBounds, STATUS_GROUPS, type ReportQuery } from "@/lib/commission-report";
import type { MarketCode } from "@/lib/markets";
import { includedTaxCents, toCents } from "@/lib/money";

export type ProfitRow = {
  productId: string;
  name: string;
  slug: string;
  source: string | null;
  units: number;
  salesCents: number;
  /** Sales less the sales tax inside the prices. */
  netCents: number;
  costCents: number;
  profitCents: number;
  /** Units sold with no cost known at all; their profit is left out. */
  unitsWithoutCost: number;
  /** Some units are costed with today's cost price (no cost was set when they were ordered). */
  estimated: boolean;
};

export async function profitReport(q: ReportQuery) {
  const { start, end } = rangeBounds(q);
  const items = await prisma.orderItem.findMany({
    where: {
      order: {
        market: q.market,
        status: { in: [...STATUS_GROUPS[q.status].statuses] },
        ...(start || end ? { createdAt: { ...(start ? { gte: start } : {}), ...(end ? { lt: end } : {}) } } : {}),
      },
      ...(q.vendorId ? { vendorId: q.vendorId } : {}),
    },
    select: {
      productId: true,
      unitPrice: true,
      quantity: true,
      taxBps: true,
      unitCost: true,
      customDesignId: true,
      product: { select: { name: true, slug: true, source: true, costPrice: true } },
    },
  });

  const rows = new Map<string, ProfitRow>();
  for (const it of items) {
    const row =
      rows.get(it.productId) ??
      ({
        productId: it.productId,
        name: it.product.name,
        slug: it.product.slug,
        source: it.product.source,
        units: 0,
        salesCents: 0,
        netCents: 0,
        costCents: 0,
        profitCents: 0,
        unitsWithoutCost: 0,
        estimated: false,
      } satisfies ProfitRow);
    const gross = toCents(it.unitPrice) * it.quantity;
    const net = gross - includedTaxCents(gross, it.taxBps, q.market);
    // Online Darzi lines are priced per design, so the product's cost doesn't apply to them.
    const unitCost = it.unitCost ?? (it.customDesignId ? null : it.product.costPrice);
    row.units += it.quantity;
    row.salesCents += gross;
    row.netCents += net;
    if (unitCost === null) {
      row.unitsWithoutCost += it.quantity;
    } else {
      const cost = toCents(unitCost) * it.quantity;
      row.costCents += cost;
      row.profitCents += net - cost;
      if (it.unitCost === null) row.estimated = true;
    }
    rows.set(it.productId, row);
  }

  const all = [...rows.values()];
  const sum = (f: (r: ProfitRow) => number) => all.reduce((s, r) => s + f(r), 0);
  return {
    start,
    end,
    // Costed products first, by profit; then the ones still missing a cost, by sales.
    rows: all.sort((a, b) => {
      const aCosted = a.units > a.unitsWithoutCost;
      const bCosted = b.units > b.unitsWithoutCost;
      if (aCosted !== bCosted) return aCosted ? -1 : 1;
      return aCosted ? b.profitCents - a.profitCents : b.salesCents - a.salesCents;
    }),
    totals: {
      units: sum((r) => r.units),
      salesCents: sum((r) => r.salesCents),
      costCents: sum((r) => r.costCents),
      profitCents: sum((r) => r.profitCents),
      unitsWithoutCost: sum((r) => r.unitsWithoutCost),
    },
  };
}

export type MarginRow = {
  id: string;
  name: string;
  slug: string;
  source: string | null;
  price: string;
  cost: string;
  /** Profit on one item, before sales tax is taken out where the seller charges it. */
  profitPerItem: number;
  marginPct: number;
};

/**
 * Products for sale with the highest profit per item, from their cost price. Useful before there
 * are enough orders to rank by real profit.
 */
export async function bestMargins(market: MarketCode, limit = 20): Promise<MarginRow[]> {
  const rows = await prisma.$queryRaw<
    { id: string; name: string; slug: string; source: string | null; price: string; cost: string; profit: number; margin: number }[]
  >`
    SELECT p.id, p.name, p.slug, p.source, p."basePrice"::text AS price, p."costPrice"::text AS cost,
           (net - p."costPrice")::float AS profit,
           CASE WHEN net > 0 THEN ((net - p."costPrice") / net * 100)::float ELSE 0 END AS margin
    FROM "Product" p
    JOIN "VendorProfile" v ON v.id = p."vendorId"
    CROSS JOIN LATERAL (
      SELECT CASE WHEN v."taxRegNo" IS NOT NULL THEN p."basePrice" * 10000 / (10000 + p."salesTaxBps") ELSE p."basePrice" END AS net
    ) n
    WHERE p."costPrice" IS NOT NULL AND v.market = ${market}::"Market"
      AND p."approvalStatus" = 'APPROVED' AND p."availableForSale" = true
    ORDER BY profit DESC
    LIMIT ${limit}`;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    source: r.source,
    price: r.price,
    cost: r.cost,
    profitPerItem: Math.round(r.profit),
    marginPct: Math.round(r.margin),
  }));
}

/** Per supplier ("source"; null = listed here): products for sale, and how many have a cost price. */
export async function costCoverage(market: MarketCode) {
  const rows = await prisma.$queryRaw<{ source: string | null; total: number; costed: number }[]>`
    SELECT p.source, count(*)::int AS total, count(p."costPrice")::int AS costed
    FROM "Product" p JOIN "VendorProfile" v ON v.id = p."vendorId"
    WHERE v.market = ${market}::"Market" AND p."approvalStatus" = 'APPROVED' AND p."availableForSale" = true
    GROUP BY p.source ORDER BY total DESC`;
  return rows;
}
