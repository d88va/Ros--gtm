// Step 3: Writer (AI). ONE call per channel. The page calls this once for each picked channel.
import { NextResponse } from "next/server";
import { OBJECTIVES, getChannel } from "@/lib/config";
import { generateJson } from "@/lib/gemini";
import { runCut } from "@/lib/cut";
import { readStore, updateStore, type Asset } from "@/lib/store";

const WRITER_SYSTEM = `You are a senior B2B copywriter who writes platform-native posts that read like a person wrote them.
Rules:
- Change the FORM, never the FACTS. Use only the facts, numbers and quotes in the brief. Never add a claim, statistic, name or result that is not in the brief.
- Copy numbers and quotes exactly as given.
- Never write a number, percentage or quote that is not in the brief, including in the call to action (no "20-minute", no "3 steps").
- Do not include any URL. A tracking link is added later.
- No filler like "In today's fast-paced world", no emoji walls, no hashtag walls.
- Each channel must have its own hook. Do not reuse wording from other channels.
Return JSON only.`;

export async function POST(req: Request) {
  try {
    const { channelId } = (await req.json()) as { channelId: string };
    const channel = getChannel(channelId);
    if (!channel) throw new Error("Unknown channel.");

    const store = await readStore();
    const { submission, brief } = store;
    if (!submission || !brief) throw new Error("Build the brief first (step 2).");
    const objective = OBJECTIVES[submission.objective];

    // Each channel gets a DIFFERENT lead proof point, so hooks can't collapse into one sentence.
    const position = Math.max(0, store.picks.findIndex((p) => p.channelId === channelId));
    const lead = brief.proofPoints[position % brief.proofPoints.length];

    const draft = await generateJson<{ hook: string; body: string; cta: string }>(
      WRITER_SYSTEM,
      `Brand: ${submission.brand}
Audience: ${submission.audience}
Objective: ${objective.label}
Hook focus for this objective: ${objective.hook_focus}
HOOK RULE (must follow): ${objective.hook_rule}
Call to action for this objective: ${objective.cta}

BRIEF (the only source of facts):
Core idea: ${brief.coreIdea}
Audience pain: ${brief.audiencePain}
Proof points:
${brief.proofPoints.map((p, i) => `${i + 1}. ${p.text}  [source quote: "${p.sourceQuote}"]`).join("\n")}

LEAD PROOF POINT FOR THIS CHANNEL: ${lead.text}
Build the hook around this one proof point. Use at most two proof points in the whole piece, this one plus at most one more. Do not list every statistic. The hook rule above decides the hook's style; the lead proof point supplies its substance. If this channel's format rules require a question as the hook, phrase the objective's hook rule as a question (for awareness: a question that surfaces the core idea, not the reader's problem). Do not open with a generic question like "Are you losing leads?".

CHANNEL: ${channel.name}
Format rules: ${channel.structure}
CTA style for this objective: ${channel.cta_style[submission.objective] ?? objective.cta}
Maximum length: ${channel.max_chars} characters in total (hook + body + cta).

Return JSON: { "hook": "...", "body": "...", "cta": "..." }
For email, "hook" is the subject line. For short video, "hook" is the opening question and "body" is the rest of the script.`
    );

    if (!draft.hook || !draft.body || !draft.cta) throw new Error("The writer returned an incomplete draft. Try again.");

    const asset: Asset = {
      channelId,
      hook: String(draft.hook),
      body: String(draft.body),
      cta: String(draft.cta),
      flags: [],
      status: "draft",
    };
    asset.flags = runCut(asset, channel, submission.content);
    await updateStore((s) => {
      s.assets = [...s.assets.filter((a) => a.channelId !== channelId), asset];
    });
    return NextResponse.json({ asset });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 500 });
  }
}
