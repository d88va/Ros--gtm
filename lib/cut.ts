// The Cut. Plain code, no AI. Returns plain-English problems; an empty list means the asset can be approved.
// Rules come from config/playbook.json (global_checks plus each channel's checks).
import { GLOBAL, type Channel } from "./config";

type Draft = { hook: string; body: string; cta: string };
type Ctx = { brand: string; otherHooks: string[]; neverSay?: string };

const norm = (s: string) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
const numbersIn = (s: string) => (s.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, "").replace(/\.$/, ""));
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
const STOP = new Set("the a an and or of to in on for is are was were your you it this that with as at by be how what do does not no if".split(" "));
const tokens = (s: string) => (s.toLowerCase().match(/[a-z0-9%']+/g) ?? []).filter((w) => !STOP.has(w));

// Word overlap between two lines: shared words divided by all distinct words (0 to 1).
function overlap(a: string, b: string): number {
  const A = new Set(tokens(a));
  const B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let shared = 0;
  A.forEach((w) => B.has(w) && shared++);
  return shared / (A.size + B.size - shared);
}

export const TRACKING_PLACEHOLDER = "{{tracking_link}}";

export function runCut(asset: Draft, channel: Channel, source: string, ctx: Ctx): string[] {
  const flags: string[] = [];
  const c = channel.checks;
  const num = (k: string) => (typeof c[k] === "number" ? (c[k] as number) : undefined);

  const raw = `${asset.hook}\n${asset.body}\n${asset.cta}`;
  const linkCount = raw.split(TRACKING_PLACEHOLDER).length - 1;
  // Text with the brand filled in and the link removed. Link codes are not content, so they are never number-checked.
  const text = raw.replaceAll("{{brand}}", ctx.brand).replaceAll(TRACKING_PLACEHOLDER, "");
  const lower = text.toLowerCase();
  const sourceNorm = norm(source);

  // ---- Global checks ----
  // Exactly one tracking link.
  if (linkCount !== 1) flags.push(`There must be exactly one tracking link, and this has ${linkCount}.`);
  const unfilled = [...new Set(text.match(/\{\{[^}]+\}\}/g) ?? [])];
  for (const u of unfilled) flags.push(`An unfilled placeholder is left in the text: ${u}`);

  // Numbers must appear in the source (script time marks like 0-3s are not content).
  const sourceNumbers = new Set(numbersIn(source));
  const forNumbers = text.replace(/\b\d+\s*-\s*\d+\s*s\b/gi, "");
  for (const n of new Set(numbersIn(forNumbers))) {
    if (!sourceNumbers.has(n)) flags.push(`The number "${n}" does not appear in the source content.`);
  }

  // Quoted text must appear in the source.
  for (const m of text.matchAll(/["“]([^"“”]{3,}?)["”]/g)) {
    if (!sourceNorm.includes(norm(m[1]))) flags.push(`The quoted text "${m[1]}" does not appear in the source content.`);
  }

  // Banned phrases (global, then this channel's extras).
  const banned = [...GLOBAL.banned_phrases, ...((c.extra_banned_phrases as string[]) ?? []), ...((c.banned_phrases as string[]) ?? []), ...(ctx.neverSay?.trim() ? [ctx.neverSay.trim()] : [])];
  for (const phrase of new Set(banned)) {
    if (lower.includes(phrase.toLowerCase())) flags.push(`Banned phrase: "${phrase}".`);
  }

  // Spam patterns.
  const bangs = (text.match(/!/g) ?? []).length;
  if (bangs > 3) flags.push(`Spammy: ${bangs} exclamation marks (the limit is 3).`);

  // ALL CAPS words (the brand name and text this channel requires are exempt).
  const exempt = [ctx.brand, typeof c.requires_text === "string" ? c.requires_text : "", "SIMULATED"].filter(Boolean);
  let capsText = text;
  for (const e of exempt) capsText = capsText.split(e).join(" ");
  const caps = [...new Set(capsText.match(new RegExp(`\\b[A-Z]{${GLOBAL.no_all_caps_words_min_length},}\\b`, "g")) ?? [])];
  for (const w of caps) flags.push(`Spammy: the word "${w}" is in ALL CAPS.`);

  // Hook must differ from the other channels' hooks.
  for (const other of ctx.otherHooks) {
    if (other && overlap(asset.hook, other) > GLOBAL.hook_max_word_overlap) {
      flags.push(`The hook is too close to another channel's hook ("${other.slice(0, 50)}"). Each channel needs its own hook.`);
      break;
    }
  }

  // CTA present.
  if (!asset.cta.trim()) flags.push("The call to action is missing.");

  // ---- This channel's checks ----
  const words = wordCount(text);
  const minW = num("min_words");
  const maxW = num("max_words");
  if (minW !== undefined && words < minW) flags.push(`Too short for ${channel.name}: ${words} words, the minimum is ${minW}.`);
  if (maxW !== undefined && words > maxW) flags.push(`Too long for ${channel.name}: ${words} words, the maximum is ${maxW}.`);

  const firstMax = num("first_line_max_words");
  if (firstMax !== undefined && wordCount(asset.hook) > firstMax) {
    flags.push(`The first line is ${wordCount(asset.hook)} words. The maximum is ${firstMax}.`);
  }

  const maxLines = num("max_lines_per_paragraph");
  if (maxLines !== undefined) {
    asset.body.split(/\n\s*\n/).forEach((p) => {
      const lines = p.split("\n").filter((l) => l.trim()).length;
      if (lines > maxLines) flags.push(`A paragraph has ${lines} lines. The maximum is ${maxLines}.`);
    });
  }

  const maxTags = num("max_hashtags");
  const tags = text.match(/#\w+/g) ?? [];
  if (maxTags !== undefined && tags.length > maxTags) flags.push(`${tags.length} hashtags. The maximum is ${maxTags}.`);
  if (c.hashtags_only_at_end && tags.length > 0) {
    if (/#\w+/.test(asset.hook)) flags.push("Hashtags must go at the end, not in the first line.");
    asset.body.split("\n").forEach((line) => {
      if (/#\w+/.test(line) && line.replace(/#\w+/g, "").trim()) flags.push("Hashtags must sit on their own line at the end.");
    });
  }
  if (c.mentions_only_if_in_source) {
    for (const m of new Set(text.match(/@\w+/g) ?? [])) {
      if (!sourceNorm.includes(m.toLowerCase())) flags.push(`The mention ${m} does not appear in the source content.`);
    }
  }

  // Email
  const subjectMax = num("subject_max_words");
  if (subjectMax !== undefined && wordCount(asset.hook) > subjectMax) flags.push(`The subject line is ${wordCount(asset.hook)} words. The maximum is ${subjectMax}.`);
  if (c.subject_no_exclamation && asset.hook.includes("!")) flags.push("The subject line must not contain an exclamation mark.");
  const previewMax = num("preview_max_overlap_with_subject");
  if (previewMax !== undefined) {
    const preview = asset.body.split("\n").find((l) => /^preview:/i.test(l.trim()));
    if (!preview) flags.push('The email needs a line starting "Preview:".');
    else if (overlap(asset.hook, preview.replace(/^preview:/i, "")) > previewMax) flags.push("The preview line repeats too much of the subject line.");
  }
  const bulletsExact = num("bullets_exact");
  if (bulletsExact !== undefined) {
    const bullets = asset.body.split("\n").filter((l) => /^\s*[-•*]\s+/.test(l)).length;
    if (bullets !== bulletsExact) flags.push(`The email needs exactly ${bulletsExact} bullet points and has ${bullets}.`);
  }

  // Community
  const maxBrand = num("max_brand_mentions");
  if (maxBrand !== undefined && ctx.brand) {
    const n = text.toLowerCase().split(ctx.brand.toLowerCase()).length - 1;
    if (n > maxBrand) flags.push(`The brand name appears ${n} times. The maximum is ${maxBrand}.`);
  }
  if (c.brand_not_in_first_line && ctx.brand && asset.hook.toLowerCase().includes(ctx.brand.toLowerCase())) {
    flags.push("The brand name must not appear in the first line.");
  }

  // Short video: script rows look like "0-3s | spoken words | on-screen text"
  if (num("min_spoken_words") !== undefined) {
    const rows = `${asset.hook}\n${asset.body}`
      .split("\n")
      .filter((l) => l.includes("|") && !/^[\s|:-]+$/.test(l)) // skip markdown separator rows like |---|---|
      .map((l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((s) => s.trim()));
    if (rows.length < 3) flags.push('The script must be rows in the form "0-3s | spoken | on-screen text".');
    else {
      const spoken = rows.reduce((n, r) => n + wordCount((r[1] ?? "").replaceAll("{{brand}}", ctx.brand)), 0);
      if (spoken < num("min_spoken_words")!) flags.push(`Only ${spoken} spoken words. The minimum is ${num("min_spoken_words")}.`);
      if (spoken > num("max_spoken_words")!) flags.push(`${spoken} spoken words. The maximum is ${num("max_spoken_words")}.`);
      const beats = rows.filter((r) => {
        const m = r[0].match(/(\d+)\s*-\s*(\d+)\s*s/);
        return m && Number(m[1]) >= 15 && Number(m[2]) <= 45;
      }).length;
      if (num("max_beats") !== undefined && beats > num("max_beats")!) flags.push(`${beats} beats between 15s and 45s. The maximum is ${num("max_beats")}.`);
      if (c.hook_requires_onscreen_text && !(rows[0][2] ?? "").trim()) flags.push("The hook needs on-screen text.");
    }
  }

  // WhatsApp
  const maxEmoji = num("max_emoji");
  if (maxEmoji !== undefined) {
    const emoji = (text.match(/\p{Extended_Pictographic}/gu) ?? []).length;
    if (emoji > maxEmoji) flags.push(`${emoji} emoji. The maximum is ${maxEmoji}.`);
  }
  if (typeof c.requires_text === "string" && !text.includes(c.requires_text)) flags.push(`The message must include: "${c.requires_text}"`);

  // One proof point copied exactly from the source (written channels).
  if (["linkedin", "email", "community"].includes(channel.id)) {
    const sentences = source.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => wordCount(s) >= 6);
    const textNorm = norm(text);
    if (!sentences.some((s) => textNorm.includes(norm(s)))) flags.push("No proof point is copied exactly from the source. Include one sentence from the source word for word.");
  }

  return [...new Set(flags)];
}
