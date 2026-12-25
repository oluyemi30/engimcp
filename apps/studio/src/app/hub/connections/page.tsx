import type { Metadata } from "next";
import Link from "next/link";
import { ConnectionCard } from "@/components/hub";
import { HubNav } from "@/components/hub-parts";
import { get } from "@/lib/api";
import { when } from "@/lib/format";
import type { Connection } from "@/lib/types";

export const metadata: Metadata = { title: "My connections" };

export default async function Connections() {
  const rows = await get<Connection[]>("/api/hub/connections");
  return (
    <div className="space-y-6">
      <div className="max-w-prose space-y-2"><h1>My connections</h1><p>The servers that you use, and whether they answer. Your AI client runs them, not EngiMCP, so turning one off here does not change your client.</p></div>
      <HubNav here="/hub/connections" />
      {rows.length ? <ul className="max-w-4xl space-y-4">{rows.map((r) => <ConnectionCard key={r.id} row={r} when={r.checked_at ? when(r.checked_at) : ""} />)}</ul>
        : <p className="text-soft">Nothing yet. <Link href="/hub">Find a server</Link> and keep it here.</p>}
    </div>
  );
}
