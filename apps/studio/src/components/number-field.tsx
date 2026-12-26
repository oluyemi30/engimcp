"use client";

import { useState } from "react";

/** Keeps what is being typed, such as "-" or "2.", until it is a number. */
export function NumberField({ label, value, set }: { label: string; value: number; set: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return <label className="w-40">{label}<input className="field mt-1" inputMode="decimal" value={text ?? String(value)} onChange={(e) => { setText(e.target.value); if (e.target.value.trim() && Number.isFinite(Number(e.target.value))) set(Number(e.target.value)); }} onBlur={() => setText(null)} /></label>;
}
