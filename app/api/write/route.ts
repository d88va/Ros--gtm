// Step 3: Writer (AI). ONE call per channel (plus one repair attempt if the Cut finds problems).
// The AI writes {{tracking_link}} and {{brand}}; code fills them in later. The AI never writes a real URL.
import { NextResponse } from "next/server";
import { HOOK_TYPES, OBJECTIVES, getChannel } from "@/lib/config";
import { runCut } from "@/lib/cut";
import { generateJson } from "@/lib/gemini";
import { readStore, updateStore, type Asset } from "@/lib/store";

const WRITER_SYSTEM = `You are a senior B2B copywriter who writes platform-native posts that read like a person wrote them.
Rules:
- Change the FORM, never the FACTS. Use only facts, numbers and quotes in the brief. Never add a claim, statistic, name or result that is not in the brief.
- Never write a number, percentage or quote that is not in the brief, including in the call to action (no "15-minute", no "3 steps").
- Copy numbers and quotes exactly as given.
- Never write a real URL. Write the placeholder {{tracking_link}} exactly once, where a link belongs. Use {{brand}} for the brand name.
- No filler such as "excited to share", "game-changer", "in today's world". No ALL CAPS words. No hashtag walls.
- Return JSON only.`;

// How each channel's playbook structure maps onto the three fields: hook, body, cta.
const FIELD_MAP: Record<string, string> = {
  linkedin: `hook = the first line alone. body = the middle: core idea, the proof point copied exactly, the so-what. Separate paragraphs with a blank line and keep every paragraph to 2 lines at most. cta = the final CTA line containing {{tracking_link}}.`,
  email: `hook = the subject line. body = first line "Preview: <text that adds new information and does not repeat the subject>", then the opener, then exactly 3 bullet lines each starting with "- ", then the proof point copied exactly. cta = the button line containing {{tracking_link}}, then a blank line, then the sign-off.`,
  community: `hook = the opening insight or question to the group (no brand name). body = 2 to 3 short takeaways useful without clicking, then the proof point copied exactly. cta = the soft link line containing {{tracking_link}}, then a blank line, then "Curious what others are seeing."`,
  short_video: `hook = the first script row. Every script row has the form "0-3s | spoken words | on-screen text", with rows for 0-3s (hook), 3-15s (the problem), then at most 3 beats between 15s and 45s, then 45-60s (spoken call to action, without the link). Put each row on its own line. body = all rows after the hook row. cta = "Caption: " plus 1 to 2 lines containing {{tracking_link}}.`,
  whatsapp: `hook = the one-line hook. body = 2 to 3 key points, one line each. cta = the CTA line containing {{tracking_link}}, then a blank line, then "Reply STOP to stop these updates."`,
};

// Models tend to write short, so aim 70% of the way from the minimum to the maximum.
const aim = (min: number, max: number) => Math.round(min + (max - min) * 0.7);

function lengthLine(c: Record<string, unknown>): string {
  if (typeof c.min_spoken_words === "number") return `${c.min_spoken_words} to ${c.max_spoken_words} SPOKEN words in total across all script rows (count only the spoken column). Aim for about ${aim(c.min_spoken_words as number, c.max_spoken_words as number)}.`;
  if (typeof c.min_words === "number") return `${c.min_words} to ${c.max_words} words in total across hook, body and cta. Aim for about ${aim(c.min_words as number, c.max_words as number)}. Too short fails the check just like too long.`;
  return "Keep it concise.";
}

// For "too short" flags, say exactly how many more words to add (using only facts already in the brief).
function shortfallHint(flags: string[]): string {
  for (const f of flags) {
    const m = f.match(/(\d+) (?:spoken )?words?, the minimum is (\d+)|Only (\d+) spoken words\. The minimum is (\d+)/);
    if (m) {
      const have = Number(m[1] ?? m[3]);
      const need = Number(m[2] ?? m[4]);
      return `\n\nLENGTH FIX: you wrote ${have} words and the minimum is ${need}. Write at least ${need + 15} words by expanding the so-what and the explanation of the core idea. Do not add new facts, numbers or claims.`;
    }
  }
  return "";
}

// If the CTA already holds the tracking link and an earlier line repeats it, drop those repeated lines.
// This only deletes a duplicate line; it never adds or rewrites any words.
function dropDuplicateLinkLines(d: Draft): Draft {
  const P = "{{tracking_link}}";
  if (!d.cta.includes(P)) return d;
  const keep = (text: string) => text.split("\n").filter((l) => !l.includes(P)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const body = keep(d.body);
  const hook = d.hook.includes(P) ? d.hook : d.hook; // the hook line is never edited
  return body ? { hook, body, cta: d.cta } : d;
}

type Draft = { hook: string; body: string; cta: string };

// Models sometimes return a list of lines instead of one string. Join them; never invent text.
const asText = (v: unknown): string => (Array.isArray(v) ? v.map(String).join("\n") : typeof v === "string" ? v : "");
const tidy = (d: Partial<Record<keyof Draft, unknown>>): Draft => ({ hook: asText(d?.hook), body: asText(d?.body), cta: asText(d?.cta) });
const missing = (d: Draft) => (["hook", "body", "cta"] as const).filter((k) => !d[k].trim());

export const maxDuration = 60; // seconds: writing can take a few AI calls

export async function POST(req: Request) {
  try {
    const { channelId } = (await req.json()) as { channelId: string };
    const channel = getChannel(channelId);
    if (!channel) throw new Error("Unknown channel.");

    const store = await readStore();
    const { submission, brief } = store;
    if (!submission || !brief) throw new Error("Build the brief first (step 2).");
    const objective = OBJECTIVES[submission.objective];
    const pick = store.picks.find((p) => p.channelId === channelId);
    const hookType = pick?.hookType ?? channel.allowed_hooks[0];
    const hook = HOOK_TYPES[hookType];
    const template = channel.cta[submission.objective];
    const cadence = submission.cadence?.trim();

    const basePrompt = `Brand: ${submission.brand}
Audience: ${submission.audience}
Objective: ${objective.label}${submission.voice?.trim() ? `\nBRAND VOICE: ${submission.voice.trim()}. This is tone only. It never changes a fact.` : ""}${submission.neverSay?.trim() ? `\nNEVER write this phrase: "${submission.neverSay.trim()}"` : ""}

BRIEF (the only source of facts):
Core idea: ${brief.coreIdea}
Audience pain: ${brief.audiencePain}
Proof points (source quotes are exact sentences from the source):
${brief.proofPoints.map((p, i) => `${i + 1}. ${p.text}  [source quote: "${p.sourceQuote}"]`).join("\n")}

CHANNEL: ${channel.name} (${channel.format})
HOOK TYPE for this channel: ${hookType}: ${hook?.pattern}. Other channels in this run use different hook types, so make this hook clearly its own.
STRUCTURE, in this order:
${channel.structure.map((l, i) => `${i + 1}. ${l}`).join("\n")}
"One proof point copied exactly" means: copy ONE source quote above word for word, unchanged.
CTA TEMPLATE: ${template}
Fill the template's slots: {{pain}} = a short phrase for the buyer's pain taken from the brief; {{cta_label}} = a short action label such as "book a walkthrough" or "start your trial" (no numbers); {{content_type}} = what the source is (report, article, post, transcript); {{cadence}} = ${cadence ? `"${cadence}"` : "NOT PROVIDED: rewrite that sentence so it does not mention how often"}; {{tracking_link}} stays exactly as written; {{brand}} stays as the placeholder.
Sign-off for email: "The {{brand}} team". Never invent a person's name.

LENGTH: ${lengthLine(channel.checks)}
LINK: write {{tracking_link}} exactly once in total, and only inside the cta field. Do not put it in hook or body.

FIELD MAPPING: ${FIELD_MAP[channelId] ?? "hook = first line, body = the rest, cta = the call to action."}
Return JSON: { "hook": "...", "body": "...", "cta": "..." }`;

    const otherHooks = store.assets.filter((a) => a.channelId !== channelId).map((a) => a.hook);
    const check = (d: Draft) => runCut(d, channel, submission.content, { brand: submission.brand, otherHooks, neverSay: submission.neverSay });
    const valid = (d: Draft) => missing(d).length === 0;

    // If a field comes back empty, ask once more (a second attempt, never filler text).
    let draft = dropDuplicateLinkLines(tidy(await generateJson<Draft>(WRITER_SYSTEM, basePrompt)));
    if (!valid(draft)) draft = tidy(await generateJson<Draft>(WRITER_SYSTEM, `${basePrompt}\n\nYour last answer was missing: ${missing(draft).join(", ")}. Return all three fields: hook, body and cta.`));
    if (!valid(draft)) throw new Error(`The writer returned an incomplete draft (missing: ${missing(draft).join(", ")}). Try again.`);
    let flags = check(draft);

    // Up to two repair attempts: the AI is told exactly which checks failed. If problems remain, the flags stay visible.
    for (let attempt = 0; attempt < 2 && flags.length > 0; attempt++) {
      const repaired = tidy(
        await generateJson<Draft>(
          WRITER_SYSTEM,
          `${basePrompt}\n\nYOUR PREVIOUS DRAFT:\n${JSON.stringify(draft)}\n\nIT FAILED THESE CHECKS. Fix every one and return the full corrected JSON:\n${flags.map((f) => `- ${f}`).join("\n")}${shortfallHint(flags)}`
        )
      );
      if (!valid(repaired)) continue;
      const repairedFlags = check(dropDuplicateLinkLines(repaired));
      if (repairedFlags.length <= flags.length) {
        draft = dropDuplicateLinkLines(repaired);
        flags = repairedFlags;
      }
    }

    const asset: Asset = { channelId, hook: String(draft.hook), body: String(draft.body), cta: String(draft.cta), flags, status: "draft" };
    await updateStore((s) => {
      s.assets = [...s.assets.filter((a) => a.channelId !== channelId), asset];
    });
    return NextResponse.json({ asset });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 500 });
  }
}
