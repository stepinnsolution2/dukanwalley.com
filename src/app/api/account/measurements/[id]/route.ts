import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { cleanMeasurements } from "@/lib/darzi/measurements";
import { profileSchema } from "@/lib/darzi/profiles";

type Params = { params: Promise<{ id: string }> };

async function ownProfile(id: string) {
  const session = await auth();
  if (!session?.user?.id) return null;
  return prisma.measurementProfile.findFirst({ where: { id, userId: session.user.id } });
}

export async function PATCH(req: Request, { params }: Params) {
  const profile = await ownProfile((await params).id);
  if (!profile) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const parsed = profileSchema.partial().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the values entered" }, { status: 400 });
  const { values, ...rest } = parsed.data;
  const updated = await prisma.measurementProfile.update({
    where: { id: profile.id },
    data: { ...rest, ...(values ? { values: cleanMeasurements(values) } : {}) },
  });
  return NextResponse.json({ profile: updated });
}

export async function DELETE(_req: Request, { params }: Params) {
  const profile = await ownProfile((await params).id);
  if (!profile) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.measurementProfile.delete({ where: { id: profile.id } });
  return NextResponse.json({ ok: true });
}
