import type { Metadata } from "next";
import { auth } from "@/auth";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { peekCartOwner } from "@/lib/cart-session";
import { prisma } from "@/lib/db";
import type { DesignChoice } from "@/lib/darzi/catalog";
import { designOwnerWhere } from "@/lib/darzi/designs";
import type { Measurements, Unit } from "@/lib/darzi/measurements";
import { loadDarziCatalog } from "@/lib/darzi/server";
import { CONTAINER } from "@/lib/page-layout";
import { DarziDesigner, type DesignerProfile, type DesignerStart } from "./darzi-designer";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Online Darzi: Design Your Own Shalwar Kameez",
  description:
    "Design a custom shalwar kameez for men and boys: choose the fabric, collar, cuffs, pockets and shalwar style, give your measurements, pick a tailor and see it in 3D.",
  alternates: { canonical: "/darzi" },
};

type Props = { searchParams: Promise<{ design?: string; for?: string; fabric?: string; color?: string }> };

export default async function DarziPage({ searchParams }: Props) {
  const { design: designId, for: forWho, fabric: fabricParam, color: colorParam } = await searchParams;
  const session = await auth();
  const catalog = await loadDarziCatalog();

  const profiles: DesignerProfile[] = session?.user?.id
    ? (await prisma.measurementProfile.findMany({ where: { userId: session.user.id }, orderBy: { updatedAt: "desc" } })).map((p) => ({
        id: p.id,
        name: p.name,
        wearer: p.wearer,
        unit: p.unit === "cm" ? "cm" : "in",
        values: p.values as Measurements,
      }))
    : [];

  // Opening an earlier design (from the cart or My Darzi) to change it or order it again.
  let start: DesignerStart | null = null;
  const owner = designId ? await peekCartOwner() : null;
  if (designId && owner) {
    const d = await prisma.customDesign.findFirst({ where: { id: designId, ...designOwnerWhere(owner) } });
    if (d) {
      const stored = d.options as { options?: Record<string, string>; extras?: string[] };
      start = {
        id: d.id,
        wearer: d.wearer,
        fabricId: d.fabricId,
        colorName: d.colorName,
        stitcherId: d.stitcherId,
        choice: { options: stored.options ?? {}, extras: stored.extras ?? [] } satisfies DesignChoice,
        measurements: d.measurements as Measurements,
        unit: (d.unit === "cm" ? "cm" : "in") as Unit,
        notes: d.notes,
        photoUrl: d.photoKey ? `/api/darzi/files/${d.photoKey}` : null,
      };
    }
  }

  return (
    <>
      <SiteHeader />
      <main className={`${CONTAINER} flex-1 bg-zinc-50 py-4`}>
        <div className="mb-3">
          <h1 className="text-2xl font-semibold text-zinc-900">Online Darzi</h1>
          <p className="text-sm text-zinc-600">
            Design your own shalwar kameez, stitched to your measurements by the tailor you choose. For men and boys.
          </p>
        </div>
        <DarziDesigner
          catalog={catalog}
          profiles={profiles}
          signedIn={!!session?.user?.id}
          start={start}
          initialWearer={forWho === "boy" ? "BOY" : "MAN"}
          initialFabric={fabricParam ? { fabricId: fabricParam, colorName: colorParam ?? "" } : null}
        />
      </main>
      <SiteFooter />
    </>
  );
}
