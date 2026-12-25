import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ServerDetails } from "@/components/hub-parts";
import { get } from "@/lib/api";
import type { Listing } from "@/lib/hub";

export const metadata: Metadata = { title: "From the MCP Registry" };

/** A server from the public registry. It is looked up again, so the address holds nothing that could be faked. */
export default async function Found({ searchParams }: { searchParams: Promise<{ q?: string; id?: string }> }) {
  const { q = "", id } = await searchParams;
  if (q.length < 2) notFound();
  const listing = (await get<Listing[]>(`/api/hub/registry?q=${encodeURIComponent(q)}`)).find((s) => s.id === id);
  if (!listing) notFound();
  return <div className="space-y-4"><p><Link href={`/hub?q=${encodeURIComponent(q)}&more=1`}>Back to the search</Link></p><ServerDetails s={listing} known={false} /></div>;
}
