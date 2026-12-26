"use client";

import { useState } from "react";
import type { Lesson } from "@/lib/lessons";
import { mark, problem, slip, unitOf } from "@/lib/practice";

export function Practice({ lesson }: { lesson: Lesson }) {
  const [seed, setSeed] = useState(1), [typed, setTyped] = useState(""), [said, setSaid] = useState<string | null>(null), [shown, setShown] = useState<"" | "hint" | "answer">("");
  const [score, setScore] = useState({ right: 0, tried: 0 }), [done, setDone] = useState(false);
  const p = problem(lesson, seed), unit = unitOf(p);
  function check(e: React.FormEvent) {
    e.preventDefault();
    const ok = mark(p, typed);
    if (ok === null) return setSaid("Type a number.");
    if (!done) setScore({ right: score.right + (ok && shown !== "answer" ? 1 : 0), tried: score.tried + 1 });
    if (ok) setDone(true);
    setSaid(ok ? `Right. It is ${p.shown}.` : slip(p, typed) ? "The figures are right, but the power of ten is not. Check your units." : "Not yet. Look at the hint and try again.");
    if (!ok && !shown) setShown("hint");
  }
  return (
    <div className="panel max-w-3xl space-y-4">
      <p className="text-lg">{p.ask}</p>
      <form onSubmit={check} className="flex flex-wrap items-end gap-3">
        <label className="w-56">Your answer{unit && ` in ${unit}`}<input className="field mt-1" inputMode="decimal" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
        <button className="button button-primary">Check</button>
        <button type="button" className="button" onClick={() => setShown(shown === "answer" ? "answer" : "hint")}>Hint</button>
        <button type="button" className="button" onClick={() => setShown("answer")}>Show the answer</button>
        <button type="button" className="button" onClick={() => { setSeed(seed + 1); setTyped(""); setSaid(null); setShown(""); setDone(false); }}>Next problem</button>
      </form>
      <div role="status" className="space-y-2">{said && <p className="font-medium">{said}</p>}{shown && <p>Use {p.output.rule}.</p>}{shown === "answer" && <p>The answer is <b>{p.shown}</b>.</p>}</div>
      {score.tried > 0 && <p className="text-soft">{score.right} right in {score.tried} {score.tried === 1 ? "try" : "tries"}</p>}
    </div>
  );
}
