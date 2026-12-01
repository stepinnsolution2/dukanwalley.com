import { Readable } from "stream";
import { auth } from "@/auth";
import { peekCartOwner } from "@/lib/cart-session";
import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { openPrivateFile } from "@/lib/private-files";

type Params = { params: Promise<{ key: string[] }> };

/**
 * An Online Darzi photo or preview picture: for the customer who made the design, and for staff
 * who can see orders. Never public.
 */
export async function GET(_req: Request, { params }: Params) {
  const key = (await params).key.join("/");
  const design = await prisma.customDesign.findFirst({
    where: { OR: [{ photoKey: key }, { previewKey: key }] },
    select: { userId: true, sessionId: true },
  });
  if (!design) return new Response("Not found", { status: 404 });
  const session = await auth();
  const owner = await peekCartOwner();
  const allowed =
    can(session?.user?.role, "orders:view") ||
    (owner && ("userId" in owner ? design.userId === owner.userId : design.sessionId === owner.sessionId));
  const file = allowed ? await openPrivateFile(key) : null;
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(Readable.toWeb(file.stream()) as ReadableStream, {
    headers: {
      "Content-Type": key.endsWith(".png") ? "image/png" : "image/webp",
      "Content-Length": String(file.size),
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
