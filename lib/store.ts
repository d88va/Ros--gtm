// Tiny JSON-file store. One file: data/store.json. No database.
import { promises as fs } from "fs";
import path from "path";
import type { Review } from "./review";

export type Submission = {
  content: string;
  brand: string;
  audience: string;
  objective: string;
  sourceUrl?: string;
  cadence?: string; // how often the brand publishes (used only by the "grow a list" objective)
  // "More options" on the Input page. All optional: left empty, the pipeline behaves exactly as before.
  contentType?: string; // article, transcript, report or post
  voice?: string; // up to 3 words that describe the brand voice
  neverSay?: string; // one phrase the drafts must never contain
  exclude?: string[]; // channel ids to leave out
};
export type Brief = {
  coreIdea: string;
  proofPoints: { text: string; sourceQuote: string }[];
  audiencePain: string;
  goal: string;
};
export type ChannelPick = { channelId: string; why: string; hookType?: string };
export type Asset = {
  channelId: string;
  hook: string;
  body: string;
  cta: string;
  flags: string[];
  status: "draft" | "approved" | "rejected";
  review?: Review; // the approval rubric result for the current text
  revisionKeys?: string[]; // texts that were sent back for revision (two means: escalate to a human owner)
};
export type LogRow = {
  assetId: string; channelId: string; reviewer: string; gates: string; scores: Record<string, number>;
  total: number; decision: string; reason: string; date: string;
};
export type Link = { code: string; channelId: string; targetUrl: string; slot?: string };
export type Click = { code: string; at: string; simulated: boolean };
export type Lead = { code: string; at: string; simulated: boolean };

export type Store = {
  submission: Submission | null;
  brief: Brief | null;
  picks: ChannelPick[];
  assets: Asset[];
  links: Link[];
  clicks: Click[];
  leads: Lead[];
  approvalLog: LogRow[];
};

const FILE = path.join(process.cwd(), "data", "store.json");

export const emptyStore = (): Store => ({
  submission: null,
  brief: null,
  picks: [],
  assets: [],
  links: [],
  clicks: [],
  leads: [],
  approvalLog: [],
});

// If DATABASE_URL is set, state lives in Neon Postgres (needed on Vercel, where files don't persist).
// Otherwise it lives in data/store.json for simple local runs.
const useDb = () => Boolean(process.env.DATABASE_URL);

let tablesReady = false;

async function sql() {
  const { neon } = await import("@neondatabase/serverless");
  const q = neon(process.env.DATABASE_URL!);
  if (!tablesReady) {
    await q`CREATE TABLE IF NOT EXISTS app_store (id integer PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`;
    // Clicks and leads are separate rows, so many clicks at once can never overwrite each other.
    await q`CREATE TABLE IF NOT EXISTS events (id bigserial PRIMARY KEY, kind text NOT NULL, code text NOT NULL, simulated boolean NOT NULL, at timestamptz NOT NULL DEFAULT now())`;
    tablesReady = true;
  }
  return q;
}

export async function readStore(): Promise<Store> {
  if (useDb()) {
    const q = await sql();
    const rows = await q`SELECT data FROM app_store WHERE id = 1`;
    return { ...emptyStore(), ...(rows[0]?.data ?? {}) };
  }
  try {
    const raw = await fs.readFile(FILE, "utf8");
    return { ...emptyStore(), ...JSON.parse(raw) };
  } catch {
    return emptyStore(); // file doesn't exist yet
  }
}

export async function writeStore(store: Store): Promise<void> {
  if (useDb()) {
    const q = await sql();
    await q`INSERT INTO app_store (id, data) VALUES (1, ${JSON.stringify(store)}::jsonb)
            ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
    return;
  }
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(store, null, 2), "utf8");
}

// Updates run one at a time, so three drafts saved in parallel can't overwrite each other.
// (Phase 3 will store clicks and leads as separate rows so they can't collide either.)
let queue: Promise<unknown> = Promise.resolve();

export function updateStore(fn: (s: Store) => Store | void): Promise<Store> {
  const run = queue.then(async () => {
    const current = await readStore();
    const next = fn(current) ?? current;
    await writeStore(next);
    return next;
  });
  queue = run.catch(() => undefined);
  return run;
}

// ---- Clicks and leads (the tracking log). Metrics come ONLY from here. ----

export async function addEvents(kind: "click" | "lead", code: string, simulated: boolean, count = 1): Promise<void> {
  if (useDb()) {
    const q = await sql();
    await q`INSERT INTO events (kind, code, simulated) SELECT ${kind}, ${code}, ${simulated} FROM generate_series(1, ${count}::int)`;
    return;
  }
  const at = new Date().toISOString();
  await updateStore((s) => {
    for (let i = 0; i < count; i++) (kind === "click" ? s.clicks : s.leads).push({ code, at, simulated });
  });
}

export async function listEvents(): Promise<{ clicks: Click[]; leads: Lead[] }> {
  if (useDb()) {
    const q = await sql();
    const rows = await q`SELECT kind, code, simulated, at FROM events`;
    const toEvent = (r: Record<string, unknown>) => ({ code: String(r.code), simulated: Boolean(r.simulated), at: new Date(String(r.at)).toISOString() });
    return {
      clicks: rows.filter((r) => r.kind === "click").map(toEvent),
      leads: rows.filter((r) => r.kind === "lead").map(toEvent),
    };
  }
  const s = await readStore();
  return { clicks: s.clicks, leads: s.leads };
}
