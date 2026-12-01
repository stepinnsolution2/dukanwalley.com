import { NextResponse } from "next/server";
import { loadDarziCatalog } from "@/lib/darzi/server";

/** Fabrics, stitchers, style options and default stitching price/time for the Online Darzi designer. */
export async function GET() {
  return NextResponse.json(await loadDarziCatalog());
}
