// Demo buttons. Everything written here is marked simulated: true and shown separately from real data.
import { NextResponse } from "next/server";
import { addEvents, readStore } from "@/lib/store";

export async function POST(req: Request) {
  try {
    const { code, kind } = (await req.json()) as { code: string; kind: "clicks" | "lead" };
    const store = await readStore();
    if (!store.links.some((l) => l.code === code)) throw new Error("Unknown tracking link.");
    if (kind === "clicks") await addEvents("click", code, true, 10);
    else if (kind === "lead") await addEvents("lead", code, true, 1);
    else throw new Error("Unknown action.");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 400 });
  }
}
