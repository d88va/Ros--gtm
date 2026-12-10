"use client";
// Small motion helpers. Everything here is decorative: no animation hides information or blocks a button.
// framer-motion's MotionConfig (set in page.tsx) turns off movement when the system asks for reduced motion.
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Copy, CheckCircle2 } from "lucide-react";

/** Three bouncing dots for loading text. */
export function Dots() {
  return (
    <span className="dots" aria-hidden="true">
      <span /><span /><span />
    </span>
  );
}

/** A check icon that pops in with a small bounce. */
export function PopCheck({ size = 16 }: { size?: number }) {
  return (
    <motion.span
      className="pop-check"
      aria-hidden="true"
      initial={{ scale: 0.3, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 500, damping: 14 }}
    >
      <CheckCircle2 size={size} />
    </motion.span>
  );
}

/** Copies a tracking link. The icon becomes a tick with the word "Copied" for 1.5 seconds. */
export function CopyLink({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: do nothing rather than claim it worked */
    }
  }
  return (
    <button type="button" className="copy-btn" aria-label={label} onClick={copy}>
      {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      {copied && <span className="copied" role="status">Copied</span>}
    </button>
  );
}

/** A results bar that grows from zero to its value in 400ms. */
export function GrowBar({ pct, kind }: { pct: number; kind: "real" | "sim" }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={`bar ${kind}`}
      initial={{ width: reduce ? `${pct}%` : "0%" }}
      animate={{ width: `${pct}%` }}
      transition={{ duration: reduce ? 0 : 0.4, ease: "easeOut" }}
    />
  );
}
