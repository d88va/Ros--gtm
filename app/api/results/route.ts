import { NextResponse } from "next/server";
import { computeResults } from "@/lib/results";
import { listEvents, readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const store = await readStore();
    const approved = new Set(store.assets.filter((a) => a.status === "approved").map((a) => a.channelId));
    const links = store.links.filter((l) => approved.has(l.channelId));
    const { clicks, leads } = await listEvents();
    return NextResponse.json({ rows: computeResults(links, clicks, leads) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 500 });
  }
}
