import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { storefrontProductWhere } from "@/lib/catalog";
import { DEFAULT_MARKET, isMarketCode, MARKET_CODES, MARKET_COOKIE, type MarketCode } from "@/lib/markets";

const OPEN_TTL_MS = 5 * 60 * 1000;
let openCache: { at: number; markets: MarketCode[] } | null = null;

/**
 * Markets that have at least one product on sale. The default market always counts, so the
 * shop never ends up with none. Rechecked every few minutes.
 */
export async function getOpenMarkets(): Promise<MarketCode[]> {
  if (openCache && Date.now() - openCache.at < OPEN_TTL_MS) return openCache.markets;
  const checks = await Promise.all(
    MARKET_CODES.map(async (code) =>
      code === DEFAULT_MARKET || (await prisma.product.findFirst({ where: storefrontProductWhere(code), select: { id: true } }))
        ? code
        : null,
    ),
  );
  const markets = checks.filter((c): c is MarketCode => c !== null);
  openCache = { at: Date.now(), markets };
  return markets;
}

/**
 * The storefront the shopper is browsing, from the market cookie. A cookie for a market with
 * nothing on sale yet (e.g. UAE before any UAE seller lists) falls back to the default market,
 * so a shopper who once tapped it doesn't see an empty shop.
 */
export async function getCurrentMarket(): Promise<MarketCode> {
  const value = (await cookies()).get(MARKET_COOKIE)?.value;
  if (!isMarketCode(value) || value === DEFAULT_MARKET) return DEFAULT_MARKET;
  return (await getOpenMarkets()).includes(value) ? value : DEFAULT_MARKET;
}
