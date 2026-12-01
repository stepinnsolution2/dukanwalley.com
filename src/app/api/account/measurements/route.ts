import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { cleanMeasurements } from "@/lib/darzi/measurements";
import { profileSchema } from "@/lib/darzi/profiles";

/** The signed-in customer's saved measurement profiles (Online Darzi). */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ profiles: [] });
  const profiles = await prisma.measurementProfile.findMany({
    where: { userId: session.user.id },
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json({ profiles });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Please sign in to save measurements" }, { status: 401 });
  const parsed = profileSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the values entered" }, { status: 400 });
  const count = await prisma.measurementProfile.count({ where: { userId: session.user.id } });
  if (count >= 20) return NextResponse.json({ error: "You can save up to 20 profiles" }, { status: 400 });
  const profile = await prisma.measurementProfile.create({
    data: { ...parsed.data, values: cleanMeasurements(parsed.data.values), userId: session.user.id },
  });
  return NextResponse.json({ profile });
}
