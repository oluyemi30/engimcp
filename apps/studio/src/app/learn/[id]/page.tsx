import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Lesson } from "@/components/lesson";
import { get } from "@/lib/api";
import { LESSONS } from "@/lib/lessons";
import type { Project } from "@/lib/types";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: LESSONS.find((l) => l.id === id)?.title };
}

export default async function LessonPage({ params }: Props) {
  const [{ id }, projects] = await Promise.all([params, get<Project[]>("/api/projects")]);
  const at = LESSONS.findIndex((l) => l.id === id), lesson = LESSONS[at], next = LESSONS[at + 1];
  if (!lesson) notFound();
  return (
    <div className="space-y-6">
      <h1 className="max-w-[20ch]">{lesson.title}</h1>
      <Lesson key={id} id={id} projectId={projects[0]?.id ?? ""} />
      <p>{next ? <Link href={`/learn/${next.id}`}>Next lesson: {next.title}</Link> : <Link href="/learn">All lessons</Link>}</p>
    </div>
  );
}
