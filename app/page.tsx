"use client";

import { useState } from "react";
import { CHANNELS, OBJECTIVES } from "@/lib/config";
import { CRITERIA } from "@/lib/review";
import { runCut } from "@/lib/cut";
import { resolveText } from "@/lib/render";
import type { Asset, Brief, LogRow } from "@/lib/store";
import Marked, { flagTerms } from "./Marked";
import ReviewPanel, { type Outcome } from "./ReviewPanel";
import ChannelIcon, { GoalIcon } from "./ChannelIcon";
import Headline from "./Headline";
import { hookLabel } from "@/lib/labels";
import { CheckCircle2, AlertTriangle, Lock } from "lucide-react";
import { motion, MotionConfig } from "framer-motion";
import { Dots, PopCheck, CopyLink, GrowBar } from "./Motion";

type Plan = {
  brief: Brief;
  picks: { channelId: string; why: string; hookType: string }[];
  dropped: number;
  noAudienceMatch: boolean;
  hooksRepeat: boolean;
  links: { channelId: string; code: string; url: string }[];
};
type Draft = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; asset: Asset };
type Edit = { hook: string; body: string; cta: string };
type Result = { channelId: string; channelName: string; code: string; slot?: string; realClicks: number; simulatedClicks: number; realLeads: number; simulatedLeads: number };
type Advice = { noData: true; message: string } | { noData?: false; action: string; reason: string; basedOnSimulatedOnly: boolean };
type Row = { channelId: string; channelName: string; slot: string; code: string; url: string; targetUrl: string; requiresOptIn: boolean; labels: string[] };

const STEPS = ["Input", "Brief and channels", "Drafts", "Schedule", "Results"];
const emptyForm = { content: "", brand: "", audience: "", objective: "", sourceUrl: "", cadence: "", contentType: "", voice: "", neverSay: "" };

async function callApi<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data as T;
}

export default function Home() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(emptyForm);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [edits, setEdits] = useState<Record<string, Edit | undefined>>({});
  const [rows, setRows] = useState<Row[] | null>(null);
  const [review, setReview] = useState("");
  const [notes, setNotes] = useState<{ notes: string[]; untrackable: string }>({ notes: [], untrackable: "" });
  const [results, setResults] = useState<Result[] | null>(null);
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome | undefined>>({});
  const [log, setLog] = useState<LogRow[]>([]);
  const [sampleLoaded, setSampleLoaded] = useState(false);
  const [exclude, setExclude] = useState<string[]>([]); // channels left out in "More options"
  const [removed, setRemoved] = useState<string[]>([]); // channels switched off on the Brief step
  const [idea, setIdea] = useState(""); // the core idea while it is being edited
  const [stage, setStage] = useState(1); // wording shown on the button while the plan is being built
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState<string | null>(null);
  const [error, setError] = useState("");

  const set = (k: keyof typeof emptyForm, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const assets = Object.values(drafts).flatMap((d) => (d.state === "ready" ? [d.asset] : []));
  const approvedCount = assets.filter((a) => a.status === "approved").length;

  async function loadSample(id: string) {
    setError("");
    const res = await fetch(`/api/sample?id=${id}`);
    const data = await res.json();
    if (!res.ok) return setError(data.error || "Could not load the sample.");
    setForm((f) => ({ ...f, ...data }));
    setSampleLoaded(true);
  }

  async function buildPlan() {
    setBusy(true);
    setStage(1);
    setError("");
    const timer = setTimeout(() => setStage(2), 6000); // the same request reads the content first, then picks channels
    try {
      const result = await callApi<Plan>("/api/plan", { ...form, exclude });
      setPlan(result);
      setRemoved([]);
      setIdea(result.brief.coreIdea);
      setDrafts({});
      setEdits({});
      setRows(null);
      setStep(2);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }

  async function writeOne(channelId: string) {
    setDrafts((d) => ({ ...d, [channelId]: { state: "loading" } }));
    try {
      const { asset } = await callApi<{ asset: Asset }>("/api/write", { channelId });
      setDrafts((d) => ({ ...d, [channelId]: { state: "ready", asset } }));
    } catch (e) {
      setDrafts((d) => ({ ...d, [channelId]: { state: "error", message: e instanceof Error ? e.message : "Failed." } }));
    }
  }

  async function confirmIdea() {
    setError("");
    try {
      const { coreIdea } = await callApi<{ coreIdea: string }>("/api/brief", { coreIdea: idea });
      setIdea(coreIdea);
      setPlan((p) => (p ? { ...p, brief: { ...p.brief, coreIdea } } : p));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  function writeAll() {
    if (!plan) return;
    setStep(3);
    setRows(null);
    plan.picks.filter((p) => !removed.includes(p.channelId)).forEach((p) => writeOne(p.channelId)); // one separate call per channel
  }

  async function act(channelId: string, action: "edit" | "approve" | "reject", extra?: Edit) {
    setError("");
    try {
      const { asset } = await callApi<{ asset: Asset }>("/api/asset", { channelId, action, ...extra });
      setDrafts((d) => ({ ...d, [channelId]: { state: "ready", asset } }));
      setEdits((e) => ({ ...e, [channelId]: undefined }));
      if (action === "edit") setOutcomes((o) => ({ ...o, [channelId]: undefined })); // an edit needs a new review
      setRows(null); // the schedule must be rebuilt after any change
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  async function loadLog() {
    const res = await fetch("/api/review", { cache: "no-store" });
    if (res.ok) setLog((await res.json()).log);
  }

  async function buildSchedule() {
    setBusy(true);
    setError("");
    try {
      const res = await callApi<{ rows: Row[]; review: string }>("/api/schedule", {});
      setRows(res.rows);
      setReview(res.review);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function loadResults() {
    setError("");
    try {
      const res = await fetch("/api/results", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load results.");
      setResults(data.rows);
      setNotes({ notes: data.notes ?? [], untrackable: data.untrackable ?? "" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  async function goResults() {
    setStep(5);
    setAdvice(null);
    await loadResults();
  }

  async function simulate(code: string, kind: "clicks" | "lead") {
    setError("");
    try {
      await callApi("/api/simulate", { code, kind });
      setAdvice(null);
      await loadResults();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  async function getAdvice() {
    setBusy(true);
    setError("");
    try {
      setAdvice(await callApi<Advice>("/api/advise", {}));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const objective = OBJECTIVES[form.objective];
  const totalClicks = (results ?? []).reduce((n, r) => n + r.realClicks + r.simulatedClicks, 0);
  // The first thing still missing, in plain words. The button stays off until nothing is missing.
  const missing = !form.content.trim() ? "Add your content to continue" : !form.brand.trim() ? "Add your brand name to continue" : !form.audience.trim() ? "Add your audience to continue" : !form.objective ? "Pick a goal to continue" : "";
  const wordCount = form.content.trim() ? form.content.trim().split(/\s+/).length : 0;

  return (
    <MotionConfig reducedMotion="user">
    <main className="page">
      <header className="top">
        <h1>Content Distribution Engine</h1>
        <p className="banner"><span className="dot" aria-hidden="true" />SIMULATED: nothing is ever posted to any platform.</p>
      </header>

      <ol className="steps" aria-label="Steps">
        {STEPS.map((name, i) => {
          const n = i + 1;
          const reachable =
            n === 1 || (n === 2 && !!plan) || (n === 3 && !!plan && Object.keys(drafts).length > 0) || (n === 4 && approvedCount > 0) || (n === 5 && !!rows);
          const finished = [!!plan, Object.keys(drafts).length > 0, approvedCount > 0, !!rows, false][i];
          const current = step === n;
          return (
            <li key={name} className={`${current ? "current" : ""} ${reachable ? "" : "off"} ${finished && !current ? "done" : ""}`}>
              {current && <motion.span layoutId="step-pill" className="step-pill" aria-hidden="true" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
              <button type="button" aria-disabled={!reachable} aria-current={current ? "step" : undefined} onClick={() => reachable && setStep(n)}>
                {!reachable && <Lock size={14} aria-hidden="true" />}
                {finished && !current && <CheckCircle2 size={14} aria-hidden="true" />}
                {n} {name}
                {!reachable && <span className="tip" role="tooltip">Finish the previous step</span>}
              </button>
            </li>
          );
        })}
      </ol>

      {error && <div className="error" role="alert">{error}</div>}

      <motion.div key={step} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: "easeOut" }}>
      {step === 1 && (
        <div className="input-layout">
        <section className="panel">
          <Headline />
          <h2 className="step-title">1. Input</h2>
          <div className="row sample-row">
            <button className="ghost" onClick={() => loadSample("saas")}>Load sample 1 (SaaS report)</button>
            <button className="ghost" onClick={() => loadSample("logistics")}>Load sample 2 (logistics study)</button>
            {sampleLoaded && <span className="tag sample-tag">Sample loaded, fictional data</span>}
          </div>
          <label>
            Content (article, transcript, report or post)
            <textarea
              rows={12}
              className="content-box"
              value={form.content}
              onChange={(e) => {
                set("content", e.target.value);
                setSampleLoaded(false);
              }}
              placeholder="Paste the original content here"
            />
          </label>
          <p className="wordcount" aria-live="polite">
            {wordCount} {wordCount === 1 ? "word" : "words"}
            {wordCount > 0 && wordCount < 150 && <span className="warn"> · Short content gives thin drafts</span>}
            {wordCount > 6000 && <span className="warn"> · Very long, the AI may miss detail</span>}
          </p>
          <div className="grid2">
            <label>
              Brand
              <input value={form.brand} onChange={(e) => set("brand", e.target.value)} placeholder="Your company name" />
            </label>
            <label>
              Audience
              <input value={form.audience} onChange={(e) => set("audience", e.target.value)} placeholder="Role and industry, for example: operations heads at mid-size logistics firms" />
            </label>
          </div>
          <label>
            Link to the original content
            <input value={form.sourceUrl} onChange={(e) => set("sourceUrl", e.target.value)} placeholder="https://" inputMode="url" />
            <span className="help">Tracking links will point here. Leave blank to use a placeholder.</span>
          </label>
          {form.objective === "list" && (
            <label>
              How often you publish (optional, for example &quot;month&quot;)
              <input value={form.cadence} onChange={(e) => set("cadence", e.target.value)} placeholder="If empty, the drafts won't mention a schedule" />
            </label>
          )}
          <details className="more">
            <summary>More options</summary>
            <p className="muted small">All optional. Leave them empty and nothing changes.</p>
            <label>
              Content type
              <select value={form.contentType} onChange={(e) => set("contentType", e.target.value)}>
                <option value="">Not sure</option>
                <option value="article">Article</option>
                <option value="transcript">Transcript</option>
                <option value="report">Report</option>
                <option value="post">Post</option>
              </select>
            </label>
            <label>
              Brand voice, in up to 3 words
              <input value={form.voice} onChange={(e) => set("voice", e.target.value)} placeholder="For example: plain, warm, direct" />
              {form.voice.trim().split(/\s+/).filter(Boolean).length > 3 && <span className="help warn">That is more than 3 words. Shorter works better.</span>}
            </label>
            <label>
              One thing the drafts must never say
              <input value={form.neverSay} onChange={(e) => set("neverSay", e.target.value)} placeholder="For example: game-changing" />
              <span className="help">A draft containing this phrase gets flagged and can't be approved.</span>
            </label>
            <fieldset className="exclude">
              <legend>Channels to leave out</legend>
              {CHANNELS.map((c) => (
                <label key={c.id} className="switch">
                  <input type="checkbox" checked={exclude.includes(c.id)} onChange={() => setExclude((x) => (x.includes(c.id) ? x.filter((i) => i !== c.id) : [...x, c.id]))} />
                  {c.name}
                </label>
              ))}
            </fieldset>
          </details>
          <fieldset className="goals">
            <legend>Goal</legend>
            <div className="goal-row" role="radiogroup" aria-label="Goal">
              {Object.values(OBJECTIVES).map((o) => (
                <label key={o.id} className="goal">
                  <input type="radio" name="goal" value={o.id} checked={form.objective === o.id} onChange={() => set("objective", o.id)} />
                  <span className="goal-title"><GoalIcon id={o.id} />{o.ui.title}</span>
                  <span className="goal-text">{o.ui.hook}. CTA: {o.ui.cta.toLowerCase()}.</span>
                  <svg className="tick" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="currentColor" /><path d="M5.5 10.5l3 3 6-6.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </label>
              ))}
            </div>
            <p className="goal-live" aria-live="polite">
              {objective ? `${objective.ui.hook} · CTA: ${objective.ui.live_cta} · Metric: ${objective.ui.live_metric}` : "Pick a goal to see how the drafts will be written."}
            </p>
          </fieldset>
          <div className="row">
            <button className="primary" disabled={busy || !!missing} aria-describedby="why-disabled" onClick={buildPlan}>
              {busy ? <>{stage === 1 ? "Reading your content…" : "Picking channels…"}<Dots /></> : "Build brief and pick channels"}
            </button>
            {missing && !busy && <span id="why-disabled" className="muted">{missing}</span>}
          </div>
        </section>
        <aside className="next-panel" aria-labelledby="next-title">
          <h2 id="next-title">What happens next</h2>
          <ol>
            <li>
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M15 15l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              <span>We read your content and find the one idea</span>
            </li>
            <li>
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M5 4v6a4 4 0 004 4h6M15 10l4 4-4 4M5 4h0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <span>We pick channels and say why</span>
            </li>
            <li>
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
              <span>We write one native post per channel, you approve each</span>
            </li>
            <li>
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              <span>We add tracking links and recommend the next move</span>
            </li>
          </ol>
          <p className="muted small">Nothing is posted. You approve every draft first.</p>
        </aside>
        </div>
      )}

      {step === 2 && plan && (
        <section className="panel">
          <h2>2. Brief and channels</h2>
          <div className="idea">
            <label htmlFor="idea">Core idea</label>
            <textarea id="idea" rows={3} value={idea} onChange={(e) => setIdea(e.target.value)} />
            <div className="row">
              <button className="ghost" disabled={idea.trim() === plan.brief.coreIdea.trim()} onClick={confirmIdea}>Confirm</button>
              <span className="muted small">
                {idea.trim() === plan.brief.coreIdea.trim() ? "Edit the idea if it is not quite right. The drafts follow what you confirm." : "Not confirmed yet. Click Confirm so the drafts use your wording."}
              </span>
            </div>
          </div>
          <div className="pair">
            <div><h3>Audience pain</h3><p>{plan.brief.audiencePain}</p></div>
            <div><h3>Goal</h3><p>{plan.brief.goal}</p></div>
          </div>
          <h3>Proof points</h3>
          <p className="muted small">Each one was found word for word in your source. Hover or focus the chip to see the exact quote.</p>
          <div className="proofs">
            {plan.brief.proofPoints.map((p, i) => (
              <div key={i} className="proof">
                <p>{p.text}</p>
                <button type="button" className="chip" aria-describedby={`quote-${i}`}>from your text</button>
                <span id={`quote-${i}`} role="tooltip" className="quote-tip">“{p.sourceQuote}”</span>
              </div>
            ))}
          </div>
          {plan.dropped > 0 && (
            <p className="muted">{plan.dropped} proof point(s) were dropped because their quote was not found in the source.</p>
          )}
          <h3>Channels</h3>
          {plan.noAudienceMatch && (
            <p className="note">No audience keyword matched any channel bonus, so channels were chosen from the objective&apos;s base scores alone.</p>
          )}
          {plan.hooksRepeat && (
            <p className="note">These channels could not all get a different hook type for this objective, so one hook type repeats.</p>
          )}
          <div className="picks">
            {plan.picks.map((p) => {
              const off = removed.includes(p.channelId);
              const name = CHANNELS.find((c) => c.id === p.channelId)?.name;
              return (
                <div key={p.channelId} className={`pick ${off ? "off" : ""}`}>
                  <div className="row">
                    <span className="chan-head"><ChannelIcon channelId={p.channelId} /><strong>{name}</strong></span>
                    <span className="tag">Hook: {hookLabel(p.hookType)}</span>
                  </div>
                  <p className="muted">{p.why}</p>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={!off}
                      onChange={() => setRemoved((r) => (off ? r.filter((x) => x !== p.channelId) : [...r, p.channelId]))}
                    />
                    {off ? "Left out. Tick to include again" : "Included. Untick to remove"}
                  </label>
                </div>
              );
            })}
          </div>
          <div className="row">
            <button className="ghost" onClick={() => setStep(1)}>Back</button>
            <button className="primary" disabled={plan.picks.length === removed.length || idea.trim() !== plan.brief.coreIdea.trim()} onClick={writeAll}>
              Write {plan.picks.length - removed.length} {plan.picks.length - removed.length === 1 ? "draft" : "drafts"}
            </button>
            {plan.picks.length === removed.length && <span className="muted">Include at least one channel to continue</span>}
            {plan.picks.length > removed.length && idea.trim() !== plan.brief.coreIdea.trim() && <span className="muted">Confirm your edited idea first</span>}
          </div>
        </section>
      )}

      {step === 3 && plan && (
        <section>
          <div className="row">
            <h2>3. Drafts</h2>
            <span className="spacer" />
            <span className="muted">Objective: {objective?.label}</span>
            <button className="ghost" onClick={() => setStep(2)}>Back</button>
          </div>
          <p className="muted">Nothing moves on until you approve it. A draft with a red flag cannot be approved.</p>
          <div className="cards">
            {plan.picks.filter((p) => !removed.includes(p.channelId)).map((p) => {
              const channel = CHANNELS.find((c) => c.id === p.channelId)!;
              const d = drafts[p.channelId];
              const asset = d?.state === "ready" ? d.asset : null;
              const editing = edits[p.channelId];
              const shown = editing ?? asset;
              const url = plan.links.find((l) => l.channelId === p.channelId)?.url;
              const otherHooks = Object.entries(drafts).flatMap(([id, d]) => (id !== p.channelId && d.state === "ready" ? [d.asset.hook] : []));
              const otherTexts = Object.entries(drafts).flatMap(([id, d]) => (id !== p.channelId && d.state === "ready" ? [`${d.asset.hook}\n${d.asset.body}`] : []));
              const flags = shown ? runCut(shown, channel, form.content, { brand: form.brand, otherHooks, neverSay: form.neverSay, otherTexts }) : [];
              const show = (t: string) => resolveText(t, form.brand, url);
              const terms = flagTerms(flags);
              const status = asset?.status ?? "draft";
              const approveWhy =
                status === "approved" ? "" :
                flags.length > 0 ? `Fix the ${flags.length === 1 ? "flag" : flags.length + " flags"} above first.` :
                !(outcomes[p.channelId]?.saved && outcomes[p.channelId]?.verdict.decision === "approve") ? "Run and save the approval review first. It must say Approve." : "";
              return (
                <article key={p.channelId} className={`card ${status}`}>
                  <div className="row">
                    <span className="chan-head"><ChannelIcon channelId={p.channelId} /><h3>{channel.name}</h3></span>
                    <span className="spacer" />
                    <span className="tag">Hook: {hookLabel(p.hookType)}</span>
                    <span className={`tag ${status}`}>{status === "approved" && <PopCheck size={14} />}{status === "draft" ? "Draft" : status === "approved" ? "Approved" : "Rejected"}</span>
                  </div>
                  <p className="muted small">{p.why}</p>
                  {(!d || d.state === "loading") && <p className="muted">Writing drafts…<Dots /></p>}
                  {d?.state === "error" && (
                    <div className="error">
                      {d.message}
                      <div><button className="ghost" onClick={() => writeOne(p.channelId)}>Try again</button></div>
                    </div>
                  )}
                  {asset && shown && (
                    <>
                      {editing ? (
                        <>
                          <label className="small">
                            {channel.id === "email" ? "Subject line" : "Hook"}
                            <input value={editing.hook} onChange={(e) => setEdits((x) => ({ ...x, [p.channelId]: { ...editing, hook: e.target.value } }))} />
                          </label>
                          <label className="small">
                            Body
                            <textarea rows={8} value={editing.body} onChange={(e) => setEdits((x) => ({ ...x, [p.channelId]: { ...editing, body: e.target.value } }))} />
                          </label>
                          <p className="muted small">Placeholders like {"{{tracking_link}}"} and {"{{brand}}"} are filled in automatically. Keep exactly one {"{{tracking_link}}"}.</p>
                          <label className="small">
                            Call to action
                            <input value={editing.cta} onChange={(e) => setEdits((x) => ({ ...x, [p.channelId]: { ...editing, cta: e.target.value } }))} />
                          </label>
                        </>
                      ) : (
                        <>
                          <div className="label">{channel.id === "email" ? "Subject line" : "Hook"}</div>
                          <p className="hook"><Marked text={show(shown.hook)} terms={terms} /></p>
                          <div className="label">Body</div>
                          <p className="body"><Marked text={show(shown.body)} terms={terms} /></p>
                          <div className="label">Call to action</div>
                          <p className="cta"><Marked text={show(shown.cta)} terms={terms} /></p>
                        </>
                      )}
                      {(() => {
                        const text = (shown.hook + " " + shown.body + " " + shown.cta).replaceAll("{{tracking_link}}", "");
                        const words = text.split(/\s+/).filter(Boolean).length;
                        const lo = (channel.checks.min_words ?? channel.checks.min_spoken_words) as number | undefined;
                        const hi = (channel.checks.max_words ?? channel.checks.max_spoken_words) as number | undefined;
                        const outside = (lo !== undefined && words < lo) || (hi !== undefined && words > hi);
                        return (
                          <p className={`counter ${outside ? "out" : ""}`}>
                            {words} words{hi !== undefined && ` of ${hi} allowed`}{lo !== undefined && ` (aim for ${lo} to ${hi})`} · {text.length} characters
                          </p>
                        );
                      })()}
                      <p className={`status ${flags.length ? "warn" : "ok"}`}>
                        {flags.length ? <AlertTriangle size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}{" "}
                        {flags.length ? `${flags.length} ${flags.length === 1 ? "flag" : "flags"}` : "Passed"}
                      </p>
                      {flags.length > 0 && (
                        <ul className="flags" aria-label="Reasons this draft is flagged">
                          {flags.map((f, i) => <li key={i}>{f}</li>)}
                        </ul>
                      )}
                      {!editing && status !== "approved" && (
                        <ReviewPanel
                          asset={asset}
                          outcome={outcomes[p.channelId]}
                          onError={setError}
                          onChange={(a, o) => {
                            setDrafts((x) => ({ ...x, [p.channelId]: { state: "ready", asset: a } }));
                            setOutcomes((x) => ({ ...x, [p.channelId]: o }));
                            if (o.saved) loadLog();
                          }}
                        />
                      )}
                      <div className="row actions">
                        {editing ? (
                          <>
                            <button className="ghost" onClick={() => act(p.channelId, "edit", editing)}>Save edit</button>
                            <button className="ghost" onClick={() => setEdits((x) => ({ ...x, [p.channelId]: undefined }))}>Cancel</button>
                          </>
                        ) : (
                          <>
                            <motion.div
                              className="approve-wrap"
                              animate={shake === p.channelId ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
                              transition={{ duration: 0.35 }}
                            >
                              <button
                                className="primary small-btn"
                                disabled={status === "approved"}
                                aria-disabled={approveWhy ? true : undefined}
                                title={approveWhy}
                                aria-describedby={approveWhy ? `why-${p.channelId}` : undefined}
                                onClick={() => {
                                  if (approveWhy) {
                                    // Blocked: nothing is approved. Shake once so the reason beside the button gets noticed.
                                    setShake(p.channelId);
                                    setTimeout(() => setShake(null), 400);
                                    return;
                                  }
                                  act(p.channelId, "approve");
                                }}
                              >
                                {status === "approved" ? <><PopCheck size={16} />Approved</> : "Approve"}
                              </button>
                              {approveWhy && <span id={`why-${p.channelId}`} className="why small">{approveWhy}</span>}
                            </motion.div>
                            <button className="ghost" onClick={() => setEdits((x) => ({ ...x, [p.channelId]: { hook: asset.hook, body: asset.body, cta: asset.cta } }))}>Edit</button>
                            <button className="ghost danger" disabled={status === "rejected"} onClick={() => act(p.channelId, "reject")}>Reject</button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                  {channel.labels.map((l) => <p key={l} className="note small">{l}</p>)}
                </article>
              );
            })}
          </div>
          {log.length > 0 && (
            <details className="log">
              <summary>Approval log ({log.length})</summary>
              <table>
                <thead><tr><th>Asset</th><th>Channel</th><th>Reviewer</th>{CRITERIA.map((c) => <th key={c.id}>{c.id}</th>)}<th>Total</th><th>Decision</th><th>Reason</th><th>Date</th></tr></thead>
                <tbody>
                  {log.map((r, i) => (
                    <tr key={i}>
                      <td>{r.assetId}</td><td>{CHANNELS.find((c) => c.id === r.channelId)?.name ?? r.channelId}</td><td>{r.reviewer}</td>
                      {CRITERIA.map((c) => <td key={c.id}>{r.scores[c.id]}</td>)}
                      <td>{r.total}/18</td><td>{r.decision}</td><td>{r.reason}</td><td>{r.date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
          <div className="row footer">
            <span className="muted">{approvedCount} approved</span>
            <button className="primary" disabled={approvedCount === 0} onClick={() => setStep(4)}>
              Continue to schedule
            </button>
          </div>
        </section>
      )}

      {step === 4 && (
        <section className="panel">
          <div className="row">
            <h2>4. Schedule</h2>
            <span className="spacer" />
            <button className="ghost" onClick={() => setStep(3)}>Back to drafts</button>
          </div>
          <p className="sim-banner">SIMULATED: nothing was posted. These are suggested posting slots and tracking links only.</p>
          <p className="muted">
            {approvedCount} approved asset(s). Slots are one post per weekday starting tomorrow (India time), at a typical time for each channel.
            {!form.sourceUrl.trim() && " No link to the original content was entered, so every tracking link points to a PLACEHOLDER demo page, not your real content. Add your link on the Input step to replace it."}
          </p>
          <button className="primary" disabled={busy || approvedCount === 0} onClick={buildSchedule}>
            {busy ? <>Creating…<Dots /></> : rows ? "Refresh schedule" : "Create tracking links and schedule"}
          </button>
          {rows && (
            <>
              <table className="calendar">
                <thead>
                  <tr><th>Channel</th><th>Suggested slot</th><th>Tracking link</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.code}>
                      <td data-label="Channel">
                        <span className="chan-name"><ChannelIcon channelId={r.channelId} size={18} />{r.channelName}</span>
                        {r.labels.map((l) => <div key={l} className="muted small">{l}</div>)}
                      </td>
                      <td data-label="Suggested slot">{r.slot}</td>
                      <td data-label="Tracking link"><span className="link-cell"><code>{r.url}</code><CopyLink text={r.url} label={`Copy tracking link for ${r.channelName}`} /></span></td>
                      <td data-label="Status">Simulated: not posted</td>
                    </tr>
                  ))}
                  <tr>
                    <td data-label="Channel">Advisor review</td>
                    <td data-label="Suggested slot">{review}</td>
                    <td colSpan={2} className="muted">Open the Results step and ask for a recommendation. Posting days are planning defaults, not proven best times.</td>
                  </tr>
                </tbody>
              </table>
              <p className="muted small">Opening a link above records a REAL click and redirects. Results are on the next step.</p>
              <button className="primary" onClick={goResults}>See results</button>
            </>
          )}
        </section>
      )}
      {step === 5 && (
        <section className="panel">
          <div className="row">
            <h2>5. Results</h2>
            <span className="spacer" />
            <button className="ghost" onClick={loadResults}>Refresh</button>
            <button className="ghost" onClick={() => setStep(4)}>Back to schedule</button>
          </div>
          <p className="sim-banner">Real and simulated numbers are counted and shown separately. Simulated numbers are demo data, not real results.</p>
          {!results && <p className="muted">Loading…</p>}
          {results && results.length === 0 && <p className="muted">No tracking links yet. Create the schedule in step 4 first.</p>}
          {results && results.length > 0 && (
            <>
              <div className="bars" role="list" aria-label="Clicks per channel">
                {results.map((r) => {
                  const top = Math.max(1, ...results.flatMap((x) => [x.realClicks, x.simulatedClicks]));
                  return (
                    <div key={r.code} className="bar-block" role="listitem">
                      <div className="bar-name"><ChannelIcon channelId={r.channelId} size={18} /> {r.channelName}</div>
                      <div className="bar-line">
                        <span className="bar-label">Real clicks</span>
                        <div className="bar-track"><GrowBar kind="real" pct={(r.realClicks / top) * 100} /></div>
                        <strong className="bar-num">{r.realClicks}</strong>
                      </div>
                      <div className="bar-line">
                        <span className="bar-label">Simulated clicks</span>
                        <div className="bar-track"><GrowBar kind="sim" pct={(r.simulatedClicks / top) * 100} /></div>
                        <strong className="bar-num">{r.simulatedClicks}</strong>
                        <span className="tag sim-tag">simulated</span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <table className="calendar">
                <thead>
                  <tr>
                    <th>Channel (lead source)</th><th>Tracking link</th>
                    <th>Real clicks</th><th>Simulated clicks</th><th>Real leads</th><th>Simulated leads</th><th>Demo tools</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r) => {
                    const url = rows?.find((x) => x.code === r.code)?.url;
                    return (
                      <tr key={r.code}>
                        <td data-label="Channel">{r.channelName}</td>
                        <td data-label="Tracking link">{url ? <a href={url} target="_blank" rel="noreferrer"><code>/r/{r.code}</code></a> : <code>/r/{r.code}</code>}</td>
                        <td data-label="Real clicks"><strong>{r.realClicks}</strong></td>
                        <td className="sim" data-label="Simulated clicks">{r.simulatedClicks} <span className="tag">simulated</span></td>
                        <td data-label="Real leads"><strong>{r.realLeads}</strong></td>
                        <td className="sim" data-label="Simulated leads">{r.simulatedLeads} <span className="tag">simulated</span></td>
                        <td data-label="Demo tools">
                          <button className="ghost" onClick={() => simulate(r.code, "clicks")}>Simulate 10 clicks</button>{" "}
                          <button className="ghost" onClick={() => simulate(r.code, "lead")}>Log a lead (simulated)</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="muted small">
                Clicking a tracking link above records a real click. Links record clicks only: a phone call, a WhatsApp reply or a walk-in
                can&apos;t be traced to a channel.
              </p>
              {notes.notes.map((n) => <p key={n} className="muted small">{n}</p>)}
              {notes.untrackable && <p className="muted small">{notes.untrackable}</p>}
              <div className="advisor">
                <h3>Advisor</h3>
                {totalClicks === 0 ? (
                  <p>No clicks yet, nothing to recommend. Open a tracking link, or use the demo tools above, then ask again.</p>
                ) : (
                  <>
                    {!advice && <p className="muted">One recommendation, based only on the click counts above.</p>}
                    <button className="primary" disabled={busy} onClick={getAdvice}>{busy ? <>Thinking…<Dots /></> : "Recommend next action"}</button>
                  </>
                )}
                {advice && advice.noData && <p className="note">{advice.message}</p>}
                {advice && !advice.noData && (
                  <div className="advice">
                    {advice.basedOnSimulatedOnly && <p className="sim-banner">Based on SIMULATED data only. Illustrative, not a real result.</p>}
                    <p><strong>{advice.action}</strong></p>
                    <p>{advice.reason}</p>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}
      </motion.div>
    </main>
    </MotionConfig>
  );
}
