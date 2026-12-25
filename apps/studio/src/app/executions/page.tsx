import type { Metadata } from "next";
import Link from "next/link";
import { ExecutionTable } from "@/components/execution-table";
import { get } from "@/lib/api";
import type { Execution } from "@/lib/types";

export const metadata: Metadata = { title: "Executions" };
const FILTERS = [["", "All"], ["approval_required", "Needs approval"], ["success", "Done"], ["error", "Failed"]] as const;
const SIZE = 50;

export default async function Executions({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const query = await searchParams;
  const status = FILTERS.find(([v]) => v === query.status)?.[0] ?? "";
  const page = Math.max(1, Math.min(10_000, Number.parseInt(query.page ?? "1", 10) || 1));
  const rows = await get<Execution[]>(`/api/executions?limit=${SIZE + 1}&offset=${(page - 1) * SIZE}${status ? `&status=${status}` : ""}`);
  const link = (p: number) => `/executions?${new URLSearchParams({ ...(status && { status }), page: String(p) })}`;
  return (
    <div className="space-y-6">
      <h1>Executions</h1>
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {FILTERS.map(([value, label]) => (
          <Link key={value} href={value ? `/executions?status=${value}` : "/executions"} aria-current={value === status ? "page" : undefined}
            className={`button ${value === status ? "bg-line" : "text-soft"}`}>{label}</Link>
        ))}
      </nav>
      <div className="panel"><ExecutionTable rows={rows.slice(0, SIZE)} empty="Nothing here. Tool calls from Studio, the command line and AI clients are all recorded on this page." /></div>
      <div className="flex gap-3">
        {page > 1 && <Link className="button" href={link(page - 1)}>Newer</Link>}
        {rows.length > SIZE && <Link className="button" href={link(page + 1)}>Older</Link>}
      </div>
    </div>
  );
}
