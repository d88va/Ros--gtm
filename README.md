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
- `config/playbook.json` the channel playbook (v2): channel scores, hook types, structure, checks, CTAs, UTMs, advisor rules. Edit it to change behaviour, no code needed
- `lib/store.ts` reads and writes `data/store.json` (the only storage)
- `samples/` two FICTIONAL sample articles for testing (a SaaS report and a logistics article)

## Status

- Phase 0 setup: done
- Phase 1 (Lv 1 Adapt): done. One asset becomes 3 channel-native drafts. Channels are chosen from the audience and objective.
- Phase 2 (Lv 2 Approve and publish): done. The Cut flags unsupported numbers and quotes, over-length text, spam patterns and a missing CTA. Flagged drafts cannot be approved. Approved drafts get a tracking link and a suggested slot. Publishing is SIMULATED only.
- Playbook v2: integrated. Channels are scored from the playbook (3, or 4 if the 4th is within 1 point). Each channel gets a different hook type. Drafts carry one {{tracking_link}} that code fills in, with UTM tags. The Cut applies each channel's word, structure and style checks.
- Approval rubric (all channels): every draft gets a review before Approve. Code checks the gates it can (source accuracy, engagement bait, 5-hashtag cap, SIMULATED label) and scores Q7 and Q9. The AI only suggests the other scores. You tick the gates only a person can judge (original content, watermarks, rights, disclosure) and can change any suggested score. Code works out Approve / Revise / Reject from `config/approval.json`, and the server refuses to approve unless the saved review says Approve for the exact current text. Every saved review is added to the approval log on the Drafts step.
- Interface (UI pass): rosé theme, goal cards, step nav with locks and ticks, drafts with status and highlighted flags, brief with editable core idea and quote chips, results bars (real solid, simulated hatched), and a collapsed "More options" (content type, brand voice, a never-say phrase, channels to leave out). Left empty, More options changes nothing.
- Phase 3 (Lv 3 Track): done. `/r/{code}` logs a REAL click and redirects. Results show real and simulated clicks and leads separately. The Advisor sees only totals counted in code and recommends one next action. With no clicks it recommends nothing, and with fewer than 5 real clicks it says to change nothing yet.

Storage: Neon Postgres when `DATABASE_URL` is set, otherwise `data/store.json`.
