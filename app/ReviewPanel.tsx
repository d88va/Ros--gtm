"use client";
// The approval rubric for one draft: gates, scores, and the decision worked out by code.
import { useState } from "react";
import { CRITERIA, GATES, type Verdict } from "@/lib/review";
import type { Asset } from "@/lib/store";

export type Outcome = { verdict: Verdict; escalate: boolean; saved: boolean };
type Props = { asset: Asset; outcome?: Outcome; onChange: (asset: Asset, outcome: Outcome) => void; onError: (m: string) => void };

async function call(body: unknown) {
  const res = await fetch("/api/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data as { asset: Asset; verdict: Verdict; escalate: boolean };
}

const WORDS = ["Poor", "OK", "Strong"];
const DECISION: Record<string, string> = { approve: "Approve", revise: "Revise", reject: "Reject", pending: "Not decided yet" };

export default function ReviewPanel({ asset, outcome, onChange, onError }: Props) {
  const [busy, setBusy] = useState(false);
  const [ticks, setTicks] = useState<Record<string, boolean>>(asset.review?.humanGates ?? {});
  const [scores, setScores] = useState<Record<string, number>>({});
  const review = asset.review;

  async function run(action: "suggest" | "save") {
    setBusy(true);
    try {
      const r = await call({ channelId: asset.channelId, action, humanGates: ticks, scores });
      if (action === "suggest") setScores({});
      onChange(r.asset, { verdict: r.verdict, escalate: r.escalate, saved: action === "save" });
    } catch (e) {
      onError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (!review) {
    return (
      <div className="review">
        <p className="muted small">Before Approve: the rubric checks the gates and scores the draft. You confirm the rest.</p>
        <button className="ghost" disabled={busy} onClick={() => run("suggest")}>{busy ? "Reviewing…" : "Review for approval"}</button>
      </div>
    );
  }

  const gates = outcome?.verdict.gates;
  return (
    <div className="review">
      <div className="label">Approval review</div>
      <ul className="gates">
        {GATES.map((g) => {
          const r = gates?.find((x) => x.id === g.id);
          return (
            <li key={g.id} className={r?.status ?? ""}>
              {g.kind === "human" ? (
                <label>
                  <input type="checkbox" checked={ticks[g.id] === true} onChange={(e) => setTicks((t) => ({ ...t, [g.id]: e.target.checked }))} /> {g.id} {g.label}: {g.ask}
                </label>
              ) : (
                <span>{r?.status === "fail" ? "✗" : "✓"} {g.id} {g.label}{r?.note ? `: ${r.note}` : ""}</span>
              )}
            </li>
          );
        })}
      </ul>
      <table className="scores">
        <tbody>
          {CRITERIA.map((c) => {
            const s = review.scores[c.id];
            const by = s.by === "code" ? "checked by code" : s.by === "ai" ? "AI suggestion" : "set by you";
            return (
              <tr key={c.id}>
                <td>{c.id} {c.label}</td>
                <td>
                  <select disabled={s.by === "code"} value={scores[c.id] ?? s.score} onChange={(e) => setScores((x) => ({ ...x, [c.id]: Number(e.target.value) }))}>
                    {WORDS.map((w, i) => <option key={i} value={i}>{i} {w}</option>)}
                  </select>
                </td>
                <td className="muted small">{by}: {s.reason}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="row actions">
        <button className="primary small-btn" disabled={busy} onClick={() => run("save")}>{busy ? "Saving…" : "Save review"}</button>
        <button className="ghost" disabled={busy} onClick={() => run("suggest")}>Redo AI suggestions</button>
        {outcome?.saved && (
          <strong className={`decision ${outcome.verdict.decision}`}>
            {DECISION[outcome.verdict.decision]} · {outcome.verdict.total}/18
          </strong>
        )}
      </div>
      {outcome?.saved && <p className="muted small">{outcome.verdict.reasons.join(" ")}</p>}
      {outcome?.escalate && <p className="note small">This draft has been sent back for revision twice. Hand it to a human owner instead of looping.</p>}
      <p className="muted small">Scores marked AI are suggestions. You can change them. Only you can click Approve, and only when the decision is Approve.</p>
    </div>
  );
}
