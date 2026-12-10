"use client";

import { useState } from "react";
import { CHANNELS, OBJECTIVES } from "@/lib/config";
import type { Asset, Brief } from "@/lib/store";

type Plan = { brief: Brief; picks: { channelId: string; why: string }[]; usedDefault: boolean; dropped: number };
type Draft = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; asset: Asset };

const STEPS = ["Input", "Brief and channels", "Drafts", "Schedule", "Results"];
const emptyForm = { content: "", brand: "", audience: "", objective: "leads", sourceUrl: "" };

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const set = (k: keyof typeof emptyForm, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function loadSample(id: string) {
    setError("");
    const res = await fetch(`/api/sample?id=${id}`);
    const data = await res.json();
    if (!res.ok) return setError(data.error || "Could not load the sample.");
    setForm((f) => ({ ...f, ...data }));
  }

  async function buildPlan() {
    setBusy(true);
    setError("");
    try {
      const result = await callApi<Plan>("/api/plan", form);
      setPlan(result);
      setDrafts({});
      setStep(2);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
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

  function writeAll() {
    if (!plan) return;
    setStep(3);
    plan.picks.forEach((p) => writeOne(p.channelId)); // one separate call per channel
  }

  const objective = OBJECTIVES[form.objective];

  return (
    <main className="page">
      <header className="top">
        <h1>Content Distribution Engine</h1>
        <p className="banner">SIMULATED: nothing is ever posted to any platform.</p>
      </header>

      <ol className="steps">
        {STEPS.map((name, i) => {
          const n = i + 1;
          const reachable = n === 1 || (n === 2 && plan) || (n === 3 && plan && Object.keys(drafts).length > 0);
          return (
            <li key={name} className={`${step === n ? "current" : ""} ${reachable ? "" : "off"}`}>
              <button disabled={!reachable} onClick={() => setStep(n)}>
                {n} {name}
              </button>
            </li>
          );
        })}
      </ol>

      {error && <div className="error" role="alert">{error}</div>}

      {step === 1 && (
        <section className="panel">
          <div className="row">
            <h2>1. Input</h2>
            <span className="spacer" />
            <button className="ghost" onClick={() => loadSample("saas")}>Load sample: SaaS report</button>
            <button className="ghost" onClick={() => loadSample("logistics")}>Load sample: logistics article</button>
          </div>
          <label>
            Content (article, transcript, report or post)
            <textarea rows={12} value={form.content} onChange={(e) => set("content", e.target.value)} placeholder="Paste the original content here" />
          </label>
          <div className="grid2">
            <label>
              Brand
              <input value={form.brand} onChange={(e) => set("brand", e.target.value)} placeholder="Company name" />
            </label>
            <label>
              Target audience (role plus industry)
              <input value={form.audience} onChange={(e) => set("audience", e.target.value)} placeholder="e.g. Heads of Sales at B2B SaaS startups" />
            </label>
            <label>
              Campaign objective
              <select value={form.objective} onChange={(e) => set("objective", e.target.value)}>
                {Object.values(OBJECTIVES).map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
            </label>
            <label>
              Link to the original content (optional)
              <input value={form.sourceUrl} onChange={(e) => set("sourceUrl", e.target.value)} placeholder="https://" />
            </label>
          </div>
          <p className="muted">Hook leads with: {objective.hook_focus}</p>
          <button className="primary" disabled={busy} onClick={buildPlan}>
            {busy ? "Reading your content…" : "Build brief and pick channels"}
          </button>
        </section>
      )}

      {step === 2 && plan && (
        <section className="panel">
          <h2>2. Brief and channels</h2>
          <h3>Core idea</h3>
          <p>{plan.brief.coreIdea}</p>
          <h3>Audience pain</h3>
          <p>{plan.brief.audiencePain}</p>
          <h3>Goal</h3>
          <p>{plan.brief.goal}</p>
          <h3>Proof points (each checked against the source text)</h3>
          <ul>
            {plan.brief.proofPoints.map((p, i) => (
              <li key={i}>
                {p.text}
                <div className="muted quote">Source: “{p.sourceQuote}”</div>
              </li>
            ))}
          </ul>
          {plan.dropped > 0 && (
            <p className="muted">{plan.dropped} proof point(s) were dropped because their quote was not found in the source.</p>
          )}
          <h3>Chosen channels</h3>
          {plan.usedDefault && (
            <p className="note">No channel matched this audience closely, so the default set (LinkedIn, email, short video) was used.</p>
          )}
          <ul>
            {plan.picks.map((p) => (
              <li key={p.channelId}>
                <strong>{CHANNELS.find((c) => c.id === p.channelId)?.name}</strong>: {p.why}
              </li>
            ))}
          </ul>
          <div className="row">
            <button className="ghost" onClick={() => setStep(1)}>Back</button>
            <button className="primary" onClick={writeAll}>Write 3 drafts</button>
          </div>
        </section>
      )}

      {step === 3 && plan && (
        <section>
          <div className="row">
            <h2>3. Drafts</h2>
            <span className="spacer" />
            <span className="muted">Objective: {objective.label}</span>
            <button className="ghost" onClick={() => setStep(2)}>Back</button>
          </div>
          <p className="muted">Drafts only. Approval and publishing arrive in Phase 2.</p>
          <div className="cards">
            {plan.picks.map((p) => {
              const channel = CHANNELS.find((c) => c.id === p.channelId)!;
              const d = drafts[p.channelId];
              return (
                <article key={p.channelId} className="card">
                  <div className="row">
                    <h3>{channel.name}</h3>
                    <span className="spacer" />
                    <span className="tag">Draft</span>
                  </div>
                  <p className="muted small">{p.why}</p>
                  {(!d || d.state === "loading") && <p className="muted">Writing…</p>}
                  {d?.state === "error" && (
                    <div className="error">
                      {d.message}
                      <div><button className="ghost" onClick={() => writeOne(p.channelId)}>Try again</button></div>
                    </div>
                  )}
                  {d?.state === "ready" && (
                    <>
                      <div className="label">{channel.id === "email" ? "Subject line" : "Hook"}</div>
                      <p className="hook">{d.asset.hook}</p>
                      <div className="label">Body</div>
                      <p className="body">{d.asset.body}</p>
                      <div className="label">Call to action</div>
                      <p className="cta">{d.asset.cta}</p>
                      <p className="muted small">
                        {(d.asset.hook + d.asset.body + d.asset.cta).length} / {channel.max_chars} characters
                      </p>
                    </>
                  )}
                  <p className="muted small">{channel.platform_note}</p>
                  {channel.requires_opt_in && <p className="note small">Draft for opted-in contacts only.</p>}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
