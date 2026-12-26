"use client";

import { useState } from "react";
import { LESSONS } from "@/lib/lessons";
import { problem } from "@/lib/practice";

/** For a teacher: any mix of topics, and the marking scheme on its own page. */
export function Worksheet() {
  const [topics, setTopics] = useState<string[]>(["beam", "led"]), [count, setCount] = useState(6), [version, setVersion] = useState(1), [title, setTitle] = useState("Practice problems");
  const chosen = LESSONS.filter((l) => topics.includes(l.id));
  const list = chosen.length ? Array.from({ length: count }, (_, i) => problem(chosen[i % chosen.length]!, version * 100 + i)) : [];
  return (
    <div className="space-y-8">
      <form className="panel space-y-5 print:hidden" onSubmit={(e) => { e.preventDefault(); window.print(); }}>
        <fieldset><legend className="mb-2 font-medium">Topics</legend><div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">{LESSONS.map((l) => <label key={l.id} className="flex min-h-9 items-center gap-3"><input type="checkbox" className="size-5 accent-orange" checked={topics.includes(l.id)} onChange={(e) => setTopics(e.target.checked ? [...topics, l.id] : topics.filter((t) => t !== l.id))} />{l.title}</label>)}</div></fieldset>
        <div className="flex flex-wrap items-end gap-3">
          <label className="w-72">Title<input className="field mt-1" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="w-36">Problems<select className="field mt-1" value={count} onChange={(e) => setCount(Number(e.target.value))}>{[4, 6, 8, 10, 15, 20].map((n) => <option key={n}>{n}</option>)}</select></label>
          <label className="w-36">Version<select className="field mt-1" value={version} onChange={(e) => setVersion(Number(e.target.value))}>{Array.from({ length: 20 }, (_, i) => <option key={i}>{i + 1}</option>)}</select></label>
          <button className="button button-primary" disabled={!list.length}>Print or save as PDF</button>
        </div>
        <p className="text-soft">Each version has other numbers, so neighbours can have different sheets. The same version always comes out the same.</p>
      </form>
      {list.length ? <>
        <section aria-label="Questions" className="panel space-y-5"><h2>{title}</h2><p className="text-soft">Version {version}. Name: ______________________________</p>
          <ol className="list-decimal space-y-6 pl-6">{list.map((p, i) => <li key={i} className="keep pb-10 print:pb-24">{p.ask}</li>)}</ol></section>
        <section aria-label="Marking scheme" className="panel space-y-5 break-before-page"><h2>Marking scheme</h2><p className="text-soft">{title}, version {version}. Accept answers within 2%.</p>
          <ol className="list-decimal space-y-3 pl-6">{list.map((p, i) => <li key={i} className="keep"><b className="number">{p.shown}</b><span className="block text-soft">{p.output.rule}</span></li>)}</ol></section>
      </> : <p>Choose at least one topic.</p>}
    </div>
  );
}
