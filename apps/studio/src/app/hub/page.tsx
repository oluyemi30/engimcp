import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { HubNav, ServerList } from "@/components/hub-parts";
import { ApiError, get } from "@/lib/api";
import { CATEGORIES, categoryName, type Listing } from "@/lib/hub";

export const metadata: Metadata = { title: "MCP Hub" };

async function Registry({ query }: { query: string }) {
  const found = await get<Listing[]>(`/api/hub/registry?q=${encodeURIComponent(query)}`).catch((e: unknown) => {
    if (e instanceof ApiError) return e.message;
    throw e;
  });
  if (typeof found === "string") return <p role="alert" className="text-amber">{found.charAt(0).toUpperCase() + found.slice(1)}.</p>;
  if (!found.length) return <p className="text-soft">Nothing there matches “{query}”.</p>;
  return <ServerList servers={found} link={(s) => `/hub/found?q=${encodeURIComponent(query)}&id=${s.id}`} />;
}

export default async function Hub({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; more?: string }> }) {
  const { q = "", category = "", more } = await searchParams, query = q.trim().slice(0, 100);
  const known = CATEGORIES.some(([, list]) => list.some(([id]) => id === category)) ? category : "";
  const servers = await get<Listing[]>(`/api/hub/servers?${new URLSearchParams({ q: query, ...(known ? { category: known } : {}) })}`);
  return (
    <div className="space-y-6">
      <div className="max-w-prose space-y-2"><h1>MCP Hub</h1><p>Find MCP servers for engineering and development, then connect them to your AI client.</p></div>
      <HubNav here="/hub" />
      <form className="flex flex-wrap items-end gap-3" role="search">
        <div className="min-w-56 grow"><label htmlFor="q" className="mb-1 block font-medium">Search</label><input id="q" name="q" type="search" defaultValue={query} maxLength={100} className="field" placeholder="A task, tool, field or publisher" /></div>
        <div className="min-w-48"><label htmlFor="category" className="mb-1 block font-medium">Category</label>
          <select id="category" name="category" defaultValue={known} className="field"><option value="">Every category</option>{CATEGORIES.map(([group, list]) => <optgroup key={group} label={group}>{list.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</optgroup>)}</select></div>
        <button className="button button-primary">Search</button>
      </form>
      <section className="space-y-3" aria-labelledby="ours">
        <h2 id="ours">{query || known ? `${servers.length} in our list` : "Our list"}{known && `, ${categoryName(known)}`}</h2>
        {servers.length ? <ServerList servers={servers} link={(s) => `/hub/${s.id}`} /> : <p className="text-soft">Nothing here matches yet. {query.length > 1 && "Try the public registry below."} <Link href="/hub">See every server</Link></p>}
      </section>
      <section className="space-y-3 border-t border-line pt-6" aria-labelledby="public">
        <h2 id="public">The public MCP Registry</h2>
        {query.length < 2 ? <p className="text-soft">Search for something above to look there too.</p> : more ? (
          <Suspense key={query} fallback={<p role="status" className="text-soft">Searching the MCP Registry</p>}><Registry query={query} /></Suspense>
        ) : <>
          <p className="max-w-prose">Thousands of servers that anyone can publish. Nobody reviews what they do. Searching sends “{query}” to registry.modelcontextprotocol.io.</p>
          <Link className="button" scroll={false} href={`/hub?${new URLSearchParams({ q: query, category: known, more: "1" })}#public`}>Search there for “{query}”</Link>
        </>}
      </section>
    </div>
  );
}
