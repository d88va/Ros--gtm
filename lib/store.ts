// Tiny JSON-file store. One file: data/store.json. No database.
import { promises as fs } from "fs";
import path from "path";

export type Submission = {
  content: string;
  brand: string;
  audience: string;
  objective: string;
  sourceUrl?: string;
};
export type Brief = {
  coreIdea: string;
  proofPoints: { text: string; sourceQuote: string }[];
  audiencePain: string;
  goal: string;
};
export type ChannelPick = { channelId: string; why: string };
export type Asset = {
  channelId: string;
  hook: string;
  body: string;
  cta: string;
  flags: string[];
  status: "draft" | "approved" | "rejected";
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
});

// If DATABASE_URL is set, state lives in Neon Postgres (needed on Vercel, where files don't persist).
// Otherwise it lives in data/store.json for simple local runs.
const useDb = () => Boolean(process.env.DATABASE_URL);

async function sql() {
  const { neon } = await import("@neondatabase/serverless");
  const q = neon(process.env.DATABASE_URL!);
  await q`CREATE TABLE IF NOT EXISTS app_store (id integer PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`;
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
