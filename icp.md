# icp.md

ICP = Ideal Customer Profile. The companies, and the people inside them, most likely to use and pay for our tool.
Project: Mesa GTM Buildathon, Quest 4. Content distribution engine.

Source tags used in this file:
[Brief] = from the Quest 4 brief on the event page
[Team] = decided by our team
[Assumption] = our reasoning, not yet tested with real companies. Confirm before relying on it.

---

# PART 1: SUMMARY

# who
B2B teams that already create original content but publish it once and move on. [Brief]
Demo scope: Indian B2B companies, 25 to 50 employees, 2 to 3 people in marketing. [Team]
This scope picks our demo example. It is not a limit on what the engine accepts (see Part 6).

# trigger
Two moments, both from the brief: [Brief]
- A piece of content went out once and nothing more was done with it.
- The team can't tell which channel brought a lead.
Example phrasing (not real customer quotes): "We published it and nothing happened." / "We don't know which channel brought this lead." [Assumption]

# where they are
Depends on the audience input. Common B2B channels: LinkedIn, email newsletters, founder and industry communities, YouTube, WhatsApp (opted-in contacts only). [Assumption]
The engine must explain why each channel fits the audience. [Brief]

# not a fit
- B2C companies. [Team]
- Teams with no original content to distribute. [Brief]
- Teams already distributing every piece across many channels with per-channel tracking. [Team]
- Anyone who wants posting with no human approval. [Brief: unapproved publishing is out]
Demo scope only (not engine limits): non-Indian companies, under 25 or over 50 employees. [Team]

---

# PART 2: FIT CHECK (quick yes/no, not a score)

All five must be YES for a company to be a target.

| # | Check | Source | How to check |
|---|-------|--------|--------------|
| M1 | Sells to businesses | [Brief: B2B teams] | Website: "for teams", "book a demo", client logos |
| M2 | Creates original content | [Brief: tool needs one original asset] | Blog, resources page, YouTube, LinkedIn page |
| M3 | Can capture leads | [Brief: goal is inbound leads] | Demo form, contact form, trial or newsletter signup |
| M4 | Has a live distribution gap | [Brief] | Content on 1 to 2 channels, no sign of repurposing |
| M5 | Fits demo scope (India, 25 to 50, 2 to 3 marketers) | [Team] | LinkedIn employee count, labelled as a proxy |

Rules:
1. Every YES needs a link as evidence. No link means "unknown". Don't guess.
2. Keep facts and assumptions on separate lines.
3. Never state team size or results unless a public source shows it.
4. LinkedIn headcount is a proxy, not an official size. Always label it.

---

# PART 3: HOW THE ICP FEEDS THE ENGINE

The brief names four inputs: content, brand, target audience, campaign objective. [Brief]
The ICP must supply the last two. They are separate inputs, and objective is chosen by the user, not fixed by company type.

## 3.1 input fields

| Input | Source | What the engine does with it |
|-------|--------|------------------------------|
| Content | User pastes an article, transcript, report or post | Finds the one core idea. Keeps numbers and quotes exact |
| Brand | User | Voice and name on every asset |
| Target audience | User (a role plus an industry) | Decides channels and tone |
| Campaign objective | User picks one | Decides the hook, CTA, metric and channel mix |

## 3.2 objectives (the user picks)

| Objective | Hook leads with | CTA | Metric tracked |
|-----------|-----------------|-----|----------------|
| Get leads (demo, trial, call) | The buyer's pain | Book or start | Clicks and sign-ups per tracking link |
| Build awareness | The core idea | Read the full piece | Clicks and engagement per tracking link |
| Grow an owned list | The reader's gain | Subscribe | Sign-ups per tracking link |

Test: the same content with two different objectives must produce visibly different output. [Assumption: this shows strategy]

---

# PART 4: ICP TYPES (presets, not a closed list)

Types are shortcuts for audience and channel defaults. If a company doesn't match any type, the engine builds channels from the audience input alone.
Everything in Part 4 is [Assumption] unless tagged.

| # | ICP type | Typical lead | Default channels | Priority |
|---|----------|--------------|------------------|----------|
| A | B2B SaaS startup | Trial or demo booking | LinkedIn, email newsletter, communities, short video | Main demo |
| C | Professional services or consulting | Consultation booking | Partner LinkedIn, email newsletter, WhatsApp (opted-in) | Second demo |
| B | Marketing or digital agency | Discovery call | LinkedIn, Instagram, email to past leads | Later |
| D | IT services or tech firm | Project enquiry | LinkedIn, tech communities, prospect email | Later |
| E | B2B manufacturer or supplier | Quote request | WhatsApp (opted-in), YouTube, LinkedIn, dealer email | Later |

## ICP A: B2B SaaS startup (main demo)

# who
Software startups selling to businesses (sales, HR, finance, operations tools).
| Role | Titles | Cares about |
|------|--------|-------------|
| Decision-maker | Founder, CEO, Head of Growth | Pipeline, cost per lead |
| Daily user | Content or Marketing Manager | Saving time, posting consistently, proving the work |
| Influencer | Sales or SDR lead | Which content a lead saw |

# pain points
1. A piece goes up, gets shared once on LinkedIn, then is forgotten. [Brief]
2. Can't tell if trials came from LinkedIn, email or a community. [Brief]
3. 2 to 3 marketers can't rewrite every piece for every channel.

# channels and why
| Channel | Why this audience is there | Format |
|---------|---------------------------|--------|
| LinkedIn | B2B buyers read it for work | Short post with one stat |
| Email newsletter | Owned list, direct reach | Summary and link |
| Communities (Slack, founder groups) | Buyers ask peers for tools | Helpful post, soft link. Check each community's self-promotion rules |
| Short video | Quick explainers | 30 to 60 second script |

# objections
"AI content sounds generic." Answer: brand voice from their input, plus human approval.
"We already use a scheduler." Answer: we choose channels, rewrite for each and track leads, not just schedule.

# demo content
An industry benchmark report. Matches the brief's example. [Brief]

## ICP C: Professional services or consulting (second demo)

# who
HR, compliance, tax, legal or management consulting firms. Content comes from partners and senior consultants.

# pain points
1. Expert content is written once and sent only to the existing mailing list. [Brief]
2. No view of which channel brings consultation requests. [Brief]

# channels and why
| Channel | Why | Format |
|---------|-----|--------|
| Partner LinkedIn | Buyers trust named experts | Short explainer post |
| Email newsletter | Existing clients and leads | Summary and "what it means for you" |
| WhatsApp (opted-in contacts only) | Business owners share updates there | 3-line summary and link |

# special care
Rewrites must not change facts or add new advice. Nothing goes out without approval.

# demo content
An explainer on a recent business regulation.

## ICP B, D, E (later)
Kept in the earlier version of this file. Build them only after A and C work end to end.

---

# PART 5: CHANNEL GUARDRAILS

These come from the brief: respect platform rules and content rights, avoid spam, avoid fabricated performance figures, avoid unapproved publishing. [Brief]

| Rule | What it means for the engine |
|------|------------------------------|
| Human approval | Nothing is published or scheduled until a person approves each asset |
| Opt-in only | WhatsApp and email assets are drafts for contacts who opted in. The engine never builds a contact list |
| Platform rules | Community and forum posts carry a note: check the community's self-promotion rules |
| No invented numbers | Numbers in assets must match the source. Metrics come only from tracking links |
| Label simulation | If publishing is simulated, every output says so |
| Tracking limits | A tracking link records clicks. A phone call or walk-in can't be traced to a channel. Say this plainly |
| No new facts | Rewrites change form, not facts |

---

# PART 6: INPUT SCOPE AND FRESH-INPUT TEST

## 6.1 what the engine accepts
Text: an article, transcript, report or post. [Brief]
Video or audio: only as a transcript. Spec sheets, catalogues and photos need text extracted first.
Language: English for the build. Regional languages are out of scope for Q4. [Assumption]

## 6.2 fresh-input test (the brief's "test on a script, company list or product you have never used")
Run the engine on content from a company that fits no type in Part 4.
Pass if: channels still come from the audience input, each channel has a stated reason, and nothing is invented.

---

# PART 7: DEMO PLAN [Assumption]

1. Main demo (ICP A): a benchmark report, objective set to leads. Show three channel assets, the approval step, tracking links.
2. Switch the objective to awareness on the same report. Show the hook, CTA and metric change.
3. Second demo, 30 seconds (ICP C or a fresh input): same engine, different channels and tone.
Don't demo all five types.

---

# PART 8: STATUS AND OPEN ITEMS

Confirmed by team:
- Demo scope: Indian, B2B, 25 to 50 employees, 2 to 3 marketers
- No industry restriction; fit is based on need

Changed in this version:
- Objective is a separate user input (Part 3)
- Types A to E are presets, not a closed list (Part 4)
- Scoring sheet and MSME table removed, since Q4 asks us to build the engine, not rank companies
- Channel guardrails added (Part 5)
- Input scope limited to text or transcript (Part 6)

Not yet confirmed:
- [ ] Keep demo scope as "demo only", or keep it as an engine limit
- [ ] Main and second demo ICP (A and C proposed)
- [ ] Which two objectives we demo (leads and awareness proposed)
- [ ] Whether types B, D and E stay in the file

Not tested:
- All of Part 4 is assumption. Validate with anyone who has worked at such a company.
- Trigger quotes are example phrasing, not real customer quotes.
