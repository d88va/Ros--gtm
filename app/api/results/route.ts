import { NextResponse } from "next/server";
import { getChannel, TRACKING } from "@/lib/config";
import { computeResults } from "@/lib/results";
import { listEvents, readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const store = await readStore();
    const approved = new Set(store.assets.filter((a) => a.status === "approved").map((a) => a.channelId));
    const links = store.links.filter((l) => approved.has(l.channelId));
    const { clicks, leads } = await listEvents();
    const rows = computeResults(links, clicks, leads);
    const notes = rows.flatMap((r) => {
      const note = getChannel(r.channelId)?.results_note;
      return note ? [`${r.channelName}: ${note}`] : [];
    });
    return NextResponse.json({ rows, notes, untrackable: TRACKING.untrackable_note });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 500 });
  }
}
