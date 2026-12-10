// Tracking link. Logs a REAL click (simulated: false), then sends the visitor on to the target.
import { NextResponse } from "next/server";
import { addEvents, readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const store = await readStore();
  const link = store.links.find((l) => l.code === code);
  if (!link) return new NextResponse("This tracking link does not exist.", { status: 404 });
  await addEvents("click", code, false);
  return NextResponse.redirect(link.targetUrl, 302);
}
