import type { Metadata } from "next";
import { Worksheet } from "@/components/worksheet";

export const metadata: Metadata = { title: "Worksheets" };

export default function WorksheetPage() {
  return <div className="space-y-6"><div className="max-w-prose space-y-2 print:hidden"><h1>Worksheets</h1><p>Problems for a class, with a marking scheme on a separate page.</p></div><Worksheet /></div>;
}
