import type { Metadata } from "next";
import { CadDesk } from "@/components/cad-desk";

export const metadata: Metadata = { title: "CAD files" };

export default async function CadPage({ searchParams }: { searchParams: Promise<{ file?: string; name?: string }> }) {
  const { file, name } = await searchParams, made = typeof file === "string" && /^[0-9a-f-]{36}$/i.test(file) && typeof name === "string";
  return <div className="space-y-6"><h1>CAD files</h1><CadDesk key={made ? file : ""} artifact={made ? { id: file, name } : null} /></div>;
}
