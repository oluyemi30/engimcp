import type { Metadata } from "next";
import { PartDeskHere } from "@/components/part-desk-here";

export const metadata: Metadata = { title: "Design a part" };

export default function DesignPage() {
  return <div className="space-y-5"><div className="max-w-prose space-y-2"><h1>Design a part</h1><p>Build a part in steps. Change any number later and the part follows. Then save it for a workshop or a 3D printer.</p></div><PartDeskHere /></div>;
}
