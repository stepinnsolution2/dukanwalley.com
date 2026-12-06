"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatMoney, type MarketCode } from "@/lib/markets";

const input = "rounded border border-zinc-300 px-2 py-1.5 text-sm";

/** Fill a whole supplier's cost prices as a percentage of the selling price. */
export function BulkCostForm({ market, sources }: { market: MarketCode; sources: string[] }) {
  const router = useRouter();
  const [source, setSource] = useState(sources[0] ?? "");
  const [percent, setPercent] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const label = source || "products listed here";

  async function apply(e: React.FormEvent) {
    e.preventDefault();
    const pct = Number(percent);
    if (!(pct >= 1 && pct <= 100)) {
      setMsg("Enter a percentage from 1 to 100");
      return;
    }
    const what = overwrite ? "all" : "the ones without a cost price";
    if (!window.confirm(`Set the cost of ${what} of ${label} to ${pct}% of their selling price?`)) return;
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/admin/profit/costs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ market, source, percent: pct, overwrite }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? `Cost price set on ${j.count} products.` : (j.error ?? "Could not save"));
    if (res.ok) router.refresh();
  }

  return (
    <form onSubmit={apply} className="space-y-2 rounded-lg bg-zinc-50 p-3 text-sm">
      <p className="font-medium text-zinc-800">Fill costs for a whole supplier</p>
      <p className="text-xs text-zinc-500">
        If you know a supplier&apos;s items cost you about the same share of the price, e.g. you pay 80% of what you sell for, fill
        them all at once. You can still correct single products below.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-zinc-500">Supplier</span>
          <select value={source} onChange={(e) => setSource(e.target.value)} className={input}>
            {sources.map((s) => (
              <option key={s} value={s}>
                {s || "Listed here (no supplier)"}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-zinc-500">Cost = % of selling price</span>
          <input inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value)} placeholder="80" className={`${input} w-24`} />
        </label>
        <label className="flex items-center gap-2 pb-1.5">
          <input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
          Also replace costs already entered
        </label>
        <button disabled={busy || !sources.length} className="rounded bg-teal-700 px-4 py-1.5 font-medium text-white disabled:opacity-50">
          {busy ? "Saving…" : "Fill costs"}
        </button>
      </div>
      {msg ? <p className="text-zinc-700">{msg}</p> : null}
    </form>
  );
}

type Found = { id: string; name: string; sku: string | null; source: string | null; basePrice: string; costPrice: string | null };

/** Search products and type in each one's cost price. */
export function CostEditor({ market }: { market: MarketCode }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [missing, setMissing] = useState(true);
  const [products, setProducts] = useState<Found[] | null>(null);

  useEffect(() => {
    let ignore = false;
    const t = setTimeout(async () => {
      const params = new URLSearchParams({ market, q, ...(missing ? { missing: "1" } : {}) });
      const res = await fetch(`/api/admin/profit/costs?${params}`);
      const j = await res.json().catch(() => ({}));
      if (!ignore) setProducts(j.products ?? []);
    }, 300);
    return () => {
      ignore = true;
      clearTimeout(t);
    };
  }, [q, missing, market]);

  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium text-zinc-800">Enter a product&apos;s cost</p>
      <div className="flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or SKU" className={`${input} w-full max-w-sm`} />
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={missing} onChange={(e) => setMissing(e.target.checked)} />
          Only products without a cost
        </label>
      </div>
      {products === null ? (
        <p className="text-zinc-500">Loading…</p>
      ) : products.length ? (
        <ul className="divide-y divide-zinc-100 rounded border border-zinc-200">
          {products.map((p) => (
            <CostRow key={p.id} market={market} product={p} onSaved={() => router.refresh()} />
          ))}
        </ul>
      ) : (
        <p className="text-zinc-500">No products found.</p>
      )}
    </div>
  );
}

function CostRow({ market, product, onSaved }: { market: MarketCode; product: Found; onSaved: () => void }) {
  const [value, setValue] = useState(product.costPrice ? String(Number(product.costPrice)) : "");
  const [saved, setSaved] = useState(product.costPrice ? String(Number(product.costPrice)) : "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | string>("idle");

  async function save() {
    const v = value.trim();
    if (v === saved) return;
    const cost = v === "" ? null : Number(v.replace(/,/g, ""));
    if (cost !== null && !(cost >= 0)) {
      setState("Enter a number, e.g. 1450");
      return;
    }
    setState("saving");
    const res = await fetch("/api/admin/profit/costs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: product.id, costPrice: cost }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      setState(j.error ?? "Could not save");
      return;
    }
    setSaved(v);
    setState("saved");
    onSaved();
  }

  const price = Number(product.basePrice);
  const cost = Number(value.replace(/,/g, ""));
  const profit = value.trim() && cost >= 0 ? price - cost : null;

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-2 py-2">
      <div className="min-w-0 flex-1">
        <a href={`/admin/products/${product.id}`} className="font-medium text-teal-800 hover:underline">
          {product.name}
        </a>
        <span className="block text-xs text-zinc-500">
          {product.source ?? "listed here"}
          {product.sku ? ` · SKU ${product.sku}` : ""} · sells for {formatMoney(market, product.basePrice)}
          {profit !== null ? ` · profit ${formatMoney(market, profit)} per item` : ""}
        </span>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="flex items-center gap-2"
      >
        <label className="flex items-center gap-1">
          <span className="text-xs text-zinc-500">Cost</span>
          <input
            inputMode="decimal"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setState("idle");
            }}
            onBlur={() => void save()}
            placeholder="not set"
            className={`${input} w-28`}
          />
        </label>
        <span className={`min-w-[4rem] text-xs ${state === "saved" ? "text-teal-700" : state === "saving" || state === "idle" ? "text-zinc-500" : "text-red-600"}`}>
          {state === "saved" ? "Saved" : state === "saving" ? "Saving…" : state === "idle" ? "" : state}
        </span>
      </form>
    </li>
  );
}
