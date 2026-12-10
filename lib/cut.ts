// The Cut. Plain code, no AI. Returns a list of plain-English problems; an empty list means the asset can be approved.
import type { Channel } from "./config";

type Draft = { hook: string; body: string; cta: string };

const norm = (s: string) =>
  s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();

const numbersIn = (s: string) =>
  (s.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, "").replace(/\.$/, ""));

const SPAM_PHRASES = ["guaranteed", "100%", "act now", "risk-free", "risk free", "limited time", "don't miss out", "once in a lifetime"];

export function runCut(asset: Draft, channel: Channel, source: string): string[] {
  const flags: string[] = [];
  const text = `${asset.hook}\n${asset.body}\n${asset.cta}`;
  const sourceNorm = norm(source);

  // 1. Numbers must appear in the source.
  const sourceNumbers = new Set(numbersIn(source));
  const missing = [...new Set(numbersIn(text))].filter((n) => !sourceNumbers.has(n));
  for (const n of missing) flags.push(`The number "${n}" does not appear in the source content.`);

  // 2. Quoted text must appear in the source.
  for (const m of text.matchAll(/["“]([^"“”]{3,}?)["”]/g)) {
    if (!sourceNorm.includes(norm(m[1]))) flags.push(`The quoted text "${m[1]}" does not appear in the source content.`);
  }

  // 3. Length.
  const total = asset.hook.length + asset.body.length + asset.cta.length;
  if (total > channel.max_chars) flags.push(`Too long for ${channel.name}: ${total} characters, limit is ${channel.max_chars}.`);

  // 4. Spam patterns.
  const bangs = (text.match(/!/g) ?? []).length;
  if (bangs > 3) flags.push(`Spammy: ${bangs} exclamation marks (the limit is 3).`);
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 20 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.5) {
    flags.push("Spammy: mostly ALL CAPS.");
  }
  const lower = text.toLowerCase();
  for (const phrase of SPAM_PHRASES) {
    if (lower.includes(phrase)) flags.push(`Spammy phrase: "${phrase}".`);
  }

  // 5. CTA present.
  if (!asset.cta.trim()) flags.push("The call to action is missing.");

  return flags;
}
