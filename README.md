# Content Distribution Engine

Mesa GTM Buildathon, Quest 04. Turns ONE original piece of content into channel-native assets, with an approval step, simulated publishing and click tracking.

**All publishing is SIMULATED. Nothing is ever posted to any platform.**

Who it is for: see `icp.md`. How it is judged: see `RUBRIC.md`.

## Run it

1. Install Node.js 20 or newer (https://nodejs.org).
2. In this folder:
   ```bash
   npm install
   ```
3. Copy the env file and add ONE AI key (Gemini from Google AI Studio, or OpenAI):
   ```bash
   cp .env.example .env.local
   ```
   Then open `.env.local` and set `GEMINI_API_KEY` or `OPENAI_API_KEY`. If both are set, Gemini is used.
4. Start the app:
   ```bash
   npm run dev
   ```
5. Open http://localhost:3000

## Folders

- `app/` the page (Next.js)
- `config/objectives.json` the three objectives (leads, awareness, list)
- `config/channels.json` the channel playbooks. Edit these to change behaviour, no code needed
- `lib/store.ts` reads and writes `data/store.json` (the only storage)
- `samples/` two FICTIONAL sample articles for testing (a SaaS report and a logistics article)

## Status

Phase 0 (setup) done. Levels reached so far: none. Planned: Lv 1 Adapt, Lv 2 Approve and publish, Lv 3 Track.
