// Approval step. Edit, approve or reject one asset. The server re-runs the Cut, so a flagged asset can never be approved.
import { NextResponse } from "next/server";
import { getChannel } from "@/lib/config";
import { runCut } from "@/lib/cut";
import { textKey, verdictFor } from "@/lib/review";
import { readStore, updateStore, type Asset } from "@/lib/store";

export async function POST(req: Request) {
  try {
    const { channelId, action, hook, body, cta } = (await req.json()) as {
      channelId: string;
      action: "edit" | "approve" | "reject";
      hook?: string;
      body?: string;
      cta?: string;
    };
    const channel = getChannel(channelId);
    if (!channel) throw new Error("Unknown channel.");
    const store = await readStore();
    const existing = store.assets.find((a) => a.channelId === channelId);
    if (!existing || !store.submission) throw new Error("There is no draft for this channel yet.");

    const asset: Asset = { ...existing };
    if (action === "edit") {
      if ([hook, body, cta].some((v) => typeof v !== "string")) throw new Error("Edit needs a hook, body and call to action.");
      asset.hook = hook!;
      asset.body = body!;
      asset.cta = cta!;
      asset.status = "draft"; // any edit sends it back for approval
      delete asset.review; // and the rubric review must be done again on the new text
    }
    asset.flags = runCut(asset, channel, store.submission.content, {
      brand: store.submission.brand,
      neverSay: store.submission.neverSay,
      otherHooks: store.assets.filter((a) => a.channelId !== channelId).map((a) => a.hook),
      otherTexts: store.assets.filter((a) => a.channelId !== channelId).map((a) => `${a.hook}\n${a.body}`),
    });

    if (action === "approve") {
      if (asset.flags.length > 0) throw new Error("Fix the flagged problems before approving.");
      // The rubric review must be saved for exactly this text, and its decision (worked out by code) must be Approve.
      if (!asset.review || asset.review.textKey !== textKey(asset)) throw new Error("Run the approval review on this draft first.");
      const verdict = verdictFor(asset, asset.review, asset.flags, store.links.find((l) => l.channelId === channelId)?.targetUrl);
      if (verdict.decision !== "approve") throw new Error(`The approval review says "${verdict.decision}", so this draft cannot be approved yet. ${verdict.reasons.join(" ")}`);
      asset.status = "approved";
    }
    if (action === "reject") asset.status = "rejected";

    await updateStore((s) => {
      s.assets = s.assets.map((a) => (a.channelId === channelId ? asset : a));
    });
    return NextResponse.json({ asset });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 400 });
  }
}
