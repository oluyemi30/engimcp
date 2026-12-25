import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ServerDetails } from "@/components/hub-parts";
import { ApiError, get } from "@/lib/api";
import type { Listing } from "@/lib/hub";

type Props = { params: Promise<{ id: string }> };
const find = async (id: string) => get<Listing>(`/api/hub/servers/${encodeURIComponent(id)}`).catch((e: unknown) => {
  if (e instanceof ApiError && e.status === 404) return null;
  throw e;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await find((await params).id))?.name };
}

export default async function Server({ params }: Props) {
  const listing = await find((await params).id);
  if (!listing) notFound();
  return <div className="space-y-4"><p><Link href="/hub">All servers</Link></p><ServerDetails s={listing} known /></div>;
}
