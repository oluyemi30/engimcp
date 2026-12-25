"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError, post, remove } from "./api";
import type { Project, ToolResult } from "./types";

export type Reply<T> = { ok: true; data: T } | { ok: false; message: string };

async function attempt<T>(work: () => Promise<T>): Promise<Reply<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, message: error.message };
    throw error;
  }
}

export async function runTool(tool: string, args: Record<string, unknown>, projectId: string) {
  const reply = await attempt(() =>
    post<ToolResult>(`/api/tools/${encodeURIComponent(tool)}/execute`, { arguments: args, project_id: projectId || null }));
  revalidatePath("/", "layout");
  return reply;
}

export async function decide(executionId: string, choice: "approve" | "reject") {
  const reply = await attempt(() =>
    post<ToolResult>(`/api/executions/${encodeURIComponent(executionId)}/${choice === "approve" ? "approve" : "reject"}`));
  revalidatePath("/", "layout");
  return reply;
}

export async function switchModule(moduleId: string, enabled: boolean) {
  const reply = await attempt(() =>
    post<unknown>(`/api/modules/${encodeURIComponent(moduleId)}/${enabled ? "enable" : "disable"}`));
  revalidatePath("/", "layout");
  return reply.ok ? { ok: true as const } : reply;
}

export async function createProject(_: string, form: FormData): Promise<string> {
  const reply = await attempt(() =>
    post<Project>("/api/projects", { name: String(form.get("name") ?? ""), description: String(form.get("description") ?? "") }));
  if (!reply.ok) return reply.message;
  revalidatePath("/", "layout");
  redirect(`/projects/${reply.data.id}`);
}

export async function addFirmware(_: string, form: FormData): Promise<string> {
  const reply = await attempt(() =>
    post<{ name: string }>("/api/firmware", { folder: String(form.get("folder") ?? "").trim().replace(/^"(.*)"$/, "$1"), name: String(form.get("label") ?? "").trim() || null }));
  if (!reply.ok) return reply.message;
  revalidatePath("/", "layout");
  redirect(`/firmware/${reply.data.name}`);
}

export async function removeFirmware(name: string): Promise<string> {
  const reply = await attempt(() => remove(`/api/firmware/${encodeURIComponent(name)}`));
  if (!reply.ok) return reply.message;
  revalidatePath("/", "layout");
  redirect("/firmware");
}
