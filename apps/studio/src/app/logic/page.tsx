import type { Metadata } from "next";
import { LogicBoard } from "@/components/logic-board";
import { get } from "@/lib/api";
import type { Project } from "@/lib/types";

export const metadata: Metadata = { title: "Logic gates" };

export default async function LogicPage() {
  const projects = await get<Project[]>("/api/projects");
  return <div className="space-y-6"><h1>Logic gates</h1><LogicBoard projectId={projects[0]?.id ?? ""} /></div>;
}
