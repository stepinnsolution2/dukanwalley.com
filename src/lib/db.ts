import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  pool: Pool | undefined;
  prisma: ReturnType<typeof createPrisma> | undefined;
};

function createPrisma() {
  const pool =
    globalForPrisma.pool ??
    new Pool({ connectionString: process.env.DATABASE_URL });
  if (process.env.NODE_ENV !== "production") globalForPrisma.pool = pool;
  const adapter = new PrismaPg(pool);
  // Cost prices are owner-only. Leaving them out of every query by default means a route that
  // returns whole product rows (vendor, staff or shop pages) can't leak them; the profit report
  // and owner screens ask for them with `omit: { costPrice: false }` / `select`.
  return new PrismaClient({ adapter, omit: COST_OMIT });
}

const COST_OMIT = { product: { costPrice: true }, orderItem: { unitCost: true } } as const;

export const prisma = globalForPrisma.prisma ?? createPrisma();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
