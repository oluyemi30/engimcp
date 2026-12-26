import type { Metadata } from "next";
import Link from "next/link";
import { AskForm } from "@/components/ask-form";
import { Glyph } from "@/components/glyph";
import { get } from "@/lib/api";
import { ask } from "@/lib/ask";
import type { Tool } from "@/lib/types";

export const metadata: Metadata = { title: "Ask" };
const TRY = ["Beam 6 m with 10 kN", "Teach me logic gates", "Cable for 32 A over 40 m", "Concrete for a slab 5 m by 4 m by 150 mm", "How does a transistor work?", "Solar for my house"];

export default async function AskPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q, q = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
  const a = q ? ask(q, await get<Tool[]>("/api/tools")) : null, filled = a && Object.keys(a.fill).length > 0;
  const open = a?.tool && `/tools/${a.tool.name}${filled ? `?fill=${encodeURIComponent(JSON.stringify(a.fill))}` : ""}`;
  const lesson = a?.lesson && <section className="panel space-y-3"><h2>{a.lesson.title}</h2><p className="max-w-prose">{a.lesson.idea[0]}</p><Link href={`/learn/${a.lesson.id}`} className={`button ${a.intent === "learn" ? "button-primary" : ""}`}>Start the lesson</Link></section>;
  const idea = a?.concept && (a.intent === "learn" || !a.tool) && <section className="panel space-y-3"><h2>{a.concept.name}</h2><p className="max-w-prose">{a.concept.plain}</p>{a.concept.formula && <p className="font-display text-2xl font-semibold text-blue">{a.concept.formula}</p>}{a.concept.symbols && <p className="text-soft">{a.concept.symbols}</p>}</section>;
  const work = a?.tool && open && (
    <section className="panel space-y-4">
      <div className="flex items-start gap-4"><Glyph tool={a.tool.name} className="mt-1 h-8 w-12" /><div className="max-w-prose"><h2>{a.tool.title}</h2><p>{a.tool.description}</p></div></div>
      {a.read.length > 0 && <div><h3 className="font-medium">From your question</h3><dl className="mt-1 grid w-fit grid-cols-[auto_1fr] gap-x-6">{a.read.map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{k}</dt><dd className="number">{v}</dd></div>)}</dl></div>}
      {a.missing.length > 0 && <p><span className="font-medium">It still needs:</span> {a.missing.join(", ").toLowerCase()}.</p>}
      <div className="flex flex-wrap gap-3"><Link href={open} className={`button ${a.intent === "work" ? "button-primary" : ""}`}>{filled ? "Open with these values" : "Open the tool"}</Link>{a.board && <Link href={a.board[0]} className="button">{a.board[1]}</Link>}</div>
    </section>);
  return (
    <div className="space-y-6">
      <h1>Ask</h1>
      <AskForm key={q} question={q} />
      {a?.cannot && <section className="space-y-2 rounded-panel border border-amber p-4"><p className="max-w-prose">{a.cannot.why}</p><p><Link href={a.cannot.href}>{a.cannot.link}</Link></p></section>}
      {a && (a.intent === "learn" ? <>{idea}{lesson}{work}</> : <>{work}{idea}{lesson}</>)}
      {a && a.others.length > 0 && <section><h2>Also close</h2><ul className="mt-2 space-y-1">{a.others.map((t) => <li key={t.name}><Link href={`/tools/${t.name}`}>{t.title}</Link></li>)}</ul></section>}
      {a && !a.tool && !a.concept && !a.cannot && <p className="max-w-prose">Nothing matched that. Try the name of a part, such as beam, pipe, gear or cable, or <Link href="/tools">see every tool</Link>.</p>}
      {!a && <section className="space-y-2"><h2>Try one of these</h2><ul className="flex flex-wrap gap-2">{TRY.map((t) => <li key={t}><Link href={`/ask?q=${encodeURIComponent(t)}`} className="button">{t}</Link></li>)}</ul></section>}
      <p className="max-w-prose text-soft">This matches your words with fixed rules on this computer. It is not an AI, it costs nothing, and your question goes nowhere.</p>
    </div>
  );
}
