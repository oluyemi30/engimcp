"use client";

import { useId, useState } from "react";
import { quantity } from "@/lib/format";
import type { Step } from "@/lib/types";

/** The sum behind a result, one line at a time. A printed report always has it. */
export function Working({ steps, start = false }: { steps: Step[]; start?: boolean }) {
  const [open, setOpen] = useState(start), id = useId();
  return (
    <section>
      <button type="button" className="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{open ? "Hide the working" : "Show the working"}</button>
      <div id={id} className={open ? "" : "hidden print:block"}>
        {steps.some((s) => s.formula && s.value !== null && s.unit) && <p className="mt-3 text-soft">Numbers are in basic units, such as metres, newtons and pascals.</p>}
        <ol className="mt-3 border-l-2 border-line">
          {steps.map((s, i) => (
            <li key={i} className="keep space-y-1 py-3 pl-4 [overflow-wrap:anywhere]">
              <h4 className="font-medium">{s.title}</h4>
              {s.formula && <p className="text-soft">{s.formula}</p>}
              <p className="number">{s.numbers}</p>
              {s.value !== null && <p className="number text-lg font-semibold text-blue">= {quantity(s.value, s.unit)}</p>}
              {s.meaning && <p className="max-w-prose text-soft">{s.meaning}</p>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
