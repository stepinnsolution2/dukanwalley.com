import { NextResponse } from "next/server";
import { getOrCreateCartOwner } from "@/lib/cart-session";
import { createDesign, designInputSchema, DesignError } from "@/lib/darzi/designs";
import { ensureDarziSetup } from "@/lib/darzi/server";

/**
 * Saves a custom shalwar kameez design (multipart):
 *   design  JSON (see designInputSchema)
 *   photo   optional face/full-body photo for the 3D preview (needs photoConsent)
 *   preview optional PNG of the 3D preview, shown in the cart and to the tailor
 * Returns { designId, productId } — add it to the cart with POST /api/cart { productId, customDesignId }.
 */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  let raw: unknown = null;
  try {
    raw = JSON.parse(String(form?.get("design") ?? ""));
  } catch {
    // reported below
  }
  const parsed = designInputSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Please complete your design" }, { status: 400 });
  const photo = form?.get("photo");
  const preview = form?.get("preview");
  try {
    const { productId } = await ensureDarziSetup();
    const design = await createDesign(parsed.data, await getOrCreateCartOwner(), {
      photo: photo instanceof File && photo.size ? photo : null,
      preview: preview instanceof File && preview.size ? preview : null,
    });
    return NextResponse.json({ designId: design.id, productId, price: Number(design.price) });
  } catch (e) {
    if (e instanceof DesignError) return NextResponse.json({ error: e.message, issues: e.issues }, { status: 400 });
    throw e;
  }
}
