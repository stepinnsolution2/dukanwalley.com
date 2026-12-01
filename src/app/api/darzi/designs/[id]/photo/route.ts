import { NextResponse } from "next/server";
import { getCartOwner } from "@/lib/cart-session";
import { deleteDesignPhoto } from "@/lib/darzi/designs";

type Params = { params: Promise<{ id: string }> };

/** The customer deletes the photo they uploaded (from this design and any copies of it). */
export async function DELETE(_req: Request, { params }: Params) {
  const owner = await getCartOwner();
  if (!owner || !(await deleteDesignPhoto((await params).id, owner))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
