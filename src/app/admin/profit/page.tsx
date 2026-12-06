import Link from "next/link";
import { prisma } from "@/lib/db";
import { parseReportQuery, RANGES, STATUS_GROUPS, TIME_ZONES } from "@/lib/commission-report";
import { formatMoney, MARKET_CODES, MARKETS } from "@/lib/markets";
import { fromCents } from "@/lib/money";
import { bestMargins, costCoverage, profitReport } from "@/lib/profit-report";
import { BulkCostForm, CostEditor } from "./cost-tools";

export const dynamic = "force-dynamic";

const TOP = 20;

export default async function AdminProfitPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  // All time unless a period is chosen: the point is finding the best products overall.
  const q = parseReportQuery({ range: "all", ...sp });
  const showAll = sp.all === "1";
  const [report, margins, coverage, vendors] = await Promise.all([
    profitReport(q),
    bestMargins(q.market, TOP),
    costCoverage(q.market),
    prisma.vendorProfile.findMany({ where: { market: q.market }, select: { id: true, storeName: true }, orderBy: { storeName: "asc" } }),
  ]);
  const money = (cents: number) => formatMoney(q.market, fromCents(cents));
  const qs = (patch: Record<string, string | undefined>) => {
    const base: Record<string, string | undefined> = {
      market: q.market,
      range: q.range,
      from: q.range === "custom" ? q.from : undefined,
      to: q.range === "custom" ? q.to : undefined,
      vendor: q.vendorId,
      status: q.status,
      ...patch,
    };
    return new URLSearchParams(Object.entries(base).filter((e): e is [string, string] => !!e[1])).toString();
  };
  const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TIME_ZONES[q.market] });
  const period =
    report.start || report.end
      ? `${report.start ? dayFmt.format(report.start) : "the start"} – ${report.end ? dayFmt.format(new Date(report.end.getTime() - 1)) : "today"}`
      : "all time";
  const rows = showAll ? report.rows : report.rows.slice(0, TOP);
  const totalForSale = coverage.reduce((s, c) => s + c.total, 0);
  const costedForSale = coverage.reduce((s, c) => s + c.costed, 0);
  const input = "rounded border border-zinc-300 px-2 py-1.5 text-sm";
  const th = "py-2 pr-4";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Profit</h1>
        <p className="text-sm text-zinc-600">
          Which products make you the most money. Profit = selling price, less any sales tax inside it, less your cost price.
          Enter cost prices below (only you can see them). Each order keeps the cost price in force when it was placed.
        </p>
      </div>

      <form className="flex flex-wrap items-end gap-2 rounded-xl border border-zinc-200 bg-white p-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-zinc-500">Period</span>
          <select name="range" defaultValue={q.range} className={input}>
            {Object.entries(RANGES).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-zinc-500">From (custom)</span>
          <input type="date" name="from" defaultValue={q.from} className={input} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-zinc-500">To (custom)</span>
          <input type="date" name="to" defaultValue={q.to} className={input} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-zinc-500">Seller</span>
          <select name="vendor" defaultValue={q.vendorId ?? ""} className={input}>
            <option value="">All sellers</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.storeName}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-zinc-500">Orders counted</span>
          <select name="status" defaultValue={q.status} className={input}>
            {Object.entries(STATUS_GROUPS).map(([k, g]) => (
              <option key={k} value={k}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-zinc-500">Market</span>
          <select name="market" defaultValue={q.market} className={input}>
            {MARKET_CODES.map((c) => (
              <option key={c} value={c}>
                {MARKETS[c].name} ({MARKETS[c].currency})
              </option>
            ))}
          </select>
        </label>
        <button className="rounded bg-teal-700 px-4 py-1.5 font-medium text-white">Show</button>
      </form>

      <p className="text-sm text-zinc-600">
        {RANGES[q.range]} · {period} · {STATUS_GROUPS[q.status].label.toLowerCase()}
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Items sold", String(report.totals.units)],
          ["Sales", money(report.totals.salesCents)],
          ["Cost", money(report.totals.costCents)],
          ["Profit", money(report.totals.profitCents)],
        ].map(([label, value], i) => (
          <div key={label} className={`rounded-xl border p-4 ${i === 3 ? "border-teal-300 bg-teal-50" : "border-zinc-200 bg-white"}`}>
            <p className="text-xs text-zinc-500">{label}</p>
            <p className={`mt-1 text-xl font-semibold ${i === 3 ? "text-teal-900" : "text-zinc-900"}`}>{value}</p>
          </div>
        ))}
      </div>
      {report.totals.unitsWithoutCost ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {report.totals.unitsWithoutCost} of the items sold have no cost price, so their profit isn&apos;t counted yet. Enter their
          cost below.
        </p>
      ) : null}

      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h2 className="font-semibold">{showAll ? "All products sold" : `Top ${TOP} most profitable products`}</h2>
        <p className="text-xs text-zinc-500">From real orders. Products still missing a cost price are listed last.</p>
        {rows.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-zinc-200 text-xs uppercase text-zinc-500">
                <tr>
                  <th className={th}>#</th>
                  <th className={th}>Product</th>
                  <th className={`${th} text-right`}>Sold</th>
                  <th className={`${th} text-right`}>Sales</th>
                  <th className={`${th} text-right`}>Cost</th>
                  <th className={`${th} text-right`}>Profit</th>
                  <th className={`${th} text-right`}>Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {rows.map((r, i) => {
                  const noCost = r.unitsWithoutCost === r.units;
                  const costedNet = r.netCents * ((r.units - r.unitsWithoutCost) / r.units);
                  return (
                    <tr key={r.productId}>
                      <td className={`${th} text-zinc-500`}>{i + 1}</td>
                      <td className={th}>
                        <Link href={`/admin/products/${r.productId}`} className="font-medium text-teal-800 hover:underline">
                          {r.name}
                        </Link>
                        <span className="block text-xs text-zinc-500">
                          {r.source ?? "listed here"}
                          {r.estimated ? " · estimated with today's cost" : ""}
                          {r.unitsWithoutCost && !noCost ? ` · ${r.unitsWithoutCost} sold without a cost` : ""}
                        </span>
                      </td>
                      <td className={`${th} text-right`}>{r.units}</td>
                      <td className={`${th} text-right`}>{money(r.salesCents)}</td>
                      <td className={`${th} text-right`}>{noCost ? <span className="text-amber-700">not set</span> : money(r.costCents)}</td>
                      <td className={`${th} text-right font-semibold ${r.profitCents < 0 ? "text-red-700" : "text-teal-900"}`}>
                        {noCost ? "—" : money(r.profitCents)}
                      </td>
                      <td className={`${th} text-right`}>{noCost || costedNet <= 0 ? "—" : `${Math.round((r.profitCents / costedNet) * 100)}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!showAll && report.rows.length > TOP ? (
              <Link href={`/admin/profit?${qs({ all: "1" })}`} className="mt-2 inline-block text-sm text-teal-800 hover:underline">
                Show all {report.rows.length} products sold
              </Link>
            ) : null}
          </div>
        ) : (
          <p className="mt-2 text-sm text-zinc-500">No orders in this period yet. Until there are, use the list below.</p>
        )}
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-4">
        <h2 className="font-semibold">Highest profit per item</h2>
        <p className="text-xs text-zinc-500">
          Products for sale ranked by profit on one item, from the cost prices entered. This works before you have orders; once
          orders come in, the table above shows what really sells.
        </p>
        {margins.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-zinc-200 text-xs uppercase text-zinc-500">
                <tr>
                  <th className={th}>#</th>
                  <th className={th}>Product</th>
                  <th className={`${th} text-right`}>Price</th>
                  <th className={`${th} text-right`}>Cost</th>
                  <th className={`${th} text-right`}>Profit per item</th>
                  <th className={`${th} text-right`}>Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {margins.map((m, i) => (
                  <tr key={m.id}>
                    <td className={`${th} text-zinc-500`}>{i + 1}</td>
                    <td className={th}>
                      <Link href={`/admin/products/${m.id}`} className="font-medium text-teal-800 hover:underline">
                        {m.name}
                      </Link>
                      <span className="block text-xs text-zinc-500">{m.source ?? "listed here"}</span>
                    </td>
                    <td className={`${th} text-right`}>{formatMoney(q.market, m.price)}</td>
                    <td className={`${th} text-right`}>{formatMoney(q.market, m.cost)}</td>
                    <td className={`${th} text-right font-semibold ${m.profitPerItem < 0 ? "text-red-700" : "text-teal-900"}`}>
                      {formatMoney(q.market, m.profitPerItem)}
                    </td>
                    <td className={`${th} text-right`}>{m.marginPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-sm text-zinc-500">No cost prices entered yet.</p>
        )}
      </section>

      <section className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4">
        <div>
          <h2 className="font-semibold">Cost prices</h2>
          <p className="text-xs text-zinc-500">
            {costedForSale.toLocaleString("en-PK")} of {totalForSale.toLocaleString("en-PK")} products for sale have a cost price.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-xs uppercase text-zinc-500">
              <tr>
                <th className={th}>Supplier</th>
                <th className={`${th} text-right`}>Products for sale</th>
                <th className={`${th} text-right`}>With a cost price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {coverage.map((c) => (
                <tr key={c.source ?? ""}>
                  <td className={th}>{c.source ?? "Listed here (no supplier)"}</td>
                  <td className={`${th} text-right`}>{c.total.toLocaleString("en-PK")}</td>
                  <td className={`${th} text-right ${c.costed < c.total ? "text-amber-700" : "text-teal-900"}`}>
                    {c.costed.toLocaleString("en-PK")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <BulkCostForm market={q.market} sources={coverage.map((c) => c.source ?? "")} />
        <CostEditor market={q.market} />
      </section>
    </div>
  );
}
