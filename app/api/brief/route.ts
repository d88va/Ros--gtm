// Saves an edited core idea. The writer reads the brief from the store, so the drafts will follow the new wording.
// Proof points are not touched here, and the Cut still checks every number and quote in the drafts against the source.
import { NextResponse } from "next/server";
import { updateStore } from "@/lib/store";

export async function POST(req: Request) {
  try {
    const { coreIdea } = (await req.json()) as { coreIdea?: string };
    const text = (coreIdea ?? "").trim();
    if (!text) throw new Error("The core idea can't be empty. Write one sentence, or leave it as it was.");
    if (text.length > 400) throw new Error("The core idea is too long. Keep it to one or two sentences (under 400 characters).");
    let found = true;
    await updateStore((s) => {
      if (!s.brief) found = false;
      else s.brief.coreIdea = text;
    });
    if (!found) throw new Error("There is no brief yet. Go back to the Input step and build one first.");
    return NextResponse.json({ coreIdea: text });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 400 });
  }
}
