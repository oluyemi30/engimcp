import type { Metadata } from "next";
import { PlanBoard } from "@/components/plan-board";
import { get } from "@/lib/api";
import type { Project } from "@/lib/types";

export const metadata: Metadata = { title: "Floor plan" };

export default async function PlanPage() {
  const projects = await get<Project[]>("/api/projects");
  return <div className="space-y-6"><h1>Floor plan</h1><PlanBoard projectId={projects[0]?.id ?? ""} /></div>;
}
