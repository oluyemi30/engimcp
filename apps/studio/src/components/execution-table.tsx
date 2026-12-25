import Link from "next/link";
import { STATUS_WORDS, when, words } from "@/lib/format";
import type { Execution } from "@/lib/types";

const TONE: Record<string, string> = { success: "text-green", error: "text-red", approval_required: "text-amber" };

export const StatusWord = ({ status }: { status: string }) => (
  <span className={`font-medium ${TONE[status] ?? "text-soft"}`}>{STATUS_WORDS[status] ?? status}</span>
);

export function ExecutionTable({ rows, empty }: { rows: Execution[]; empty: React.ReactNode }) {
  if (!rows.length) return <p className="text-soft">{empty}</p>;
  return (
    <table className="w-full">
      <thead className="text-soft max-sm:sr-only"><tr><th className="py-1 font-normal">Tool</th><th className="font-normal">Status</th><th className="font-normal">From</th><th className="font-normal">Time</th></tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} className="border-t border-line max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:py-1">
            <td className="py-1"><Link className="inline-flex min-h-9 items-center underline decoration-edge underline-offset-4 hover:decoration-blue" href={`/executions/${row.id}`}>{words(row.tool)}</Link></td>
            <td className="py-2"><StatusWord status={row.status} /></td>
            <td className="py-2 text-soft max-sm:hidden">{{ mcp: "AI client", api: "Studio", cli: "Command line", workflow: "Workflow" }[row.source] ?? row.source}</td>
            <td className="number py-2 text-soft max-sm:col-span-2 max-sm:pt-0">{when(row.created_at)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
