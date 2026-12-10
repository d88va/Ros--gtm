"use client";
// Playful headline: every letter can be clicked or tapped to pop. Purely decorative.
// - The heading has one aria-label with the whole sentence; the letters are aria-hidden and not focusable.
// - Words stay together (inline-block), so the line still wraps between words.
// - The animations are plain Web Animations on the letter itself, so fast clicks on many letters never queue up.
// - With "reduce motion" on, nothing moves.
import { useRef } from "react";

const SENTENCE = "Turn one piece of content into posts for every channel.";

function Letter({ ch }: { ch: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const running = useRef<Animation | null>(null);

  function pop() {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    running.current?.cancel(); // a second click on the same letter restarts it cleanly
    const tilt = (Math.random() * 10 - 5).toFixed(1);
    running.current = el.animate(
      [
        { transform: "translateY(0) scale(1) rotate(0deg)" },
        { transform: `translateY(-18px) scale(1.6) rotate(${tilt}deg)`, offset: 0.35 },
        { transform: "translateY(2px) scale(0.95) rotate(0deg)", offset: 0.7 },
        { transform: "translateY(0) scale(1) rotate(0deg)" },
      ],
      { duration: 480, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
    );
    // Six tiny berry dots fly out and fade in under half a second, then remove themselves.
    for (let i = 0; i < 6; i++) {
      const dot = document.createElement("span");
      dot.className = "burst-dot";
      el.appendChild(dot);
      const angle = (Math.PI * 2 * i) / 6 + Math.random() * 0.6;
      const dist = 20 + Math.random() * 14;
      const a = dot.animate(
        [
          { transform: "translate(-50%, -50%) scale(1)", opacity: 1 },
          { transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist - 8}px)) scale(0.3)`, opacity: 0 },
        ],
        { duration: 420, easing: "ease-out", fill: "forwards" }
      );
      a.onfinish = () => dot.remove();
    }
  }

  return (
    <span ref={ref} className="ch" aria-hidden="true" onPointerDown={pop}>
      {ch}
    </span>
  );
}

export default function Headline() {
  return (
    <h2 className="hero" aria-label={SENTENCE}>
      {SENTENCE.split(" ").map((word, w, all) => (
        <span key={w} aria-hidden="true">
          <span className="word">
            {[...word].map((ch, i) => (
              <Letter key={i} ch={ch} />
            ))}
          </span>
          {w < all.length - 1 ? " " : ""}
        </span>
      ))}
    </h2>
  );
}
