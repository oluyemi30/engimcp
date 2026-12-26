import type { Metadata } from "next";
import { BeamBoard } from "@/components/beam-board";
import { get } from "@/lib/api";
import type { Project } from "@/lib/types";

export const metadata: Metadata = { title: "Draw a beam" };

export default async function BeamPage() {
  const projects = await get<Project[]>("/api/projects");
  return <div className="space-y-6"><h1>Draw a beam</h1><BeamBoard projectId={projects[0]?.id ?? ""} /></div>;
}
