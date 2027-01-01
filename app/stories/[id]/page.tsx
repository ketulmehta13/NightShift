import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { layerClass } from "@/components/layers/layer-class";
import { LayerStack } from "@/components/layers/layered-card";
import { StoryCard } from "@/components/report/story-card";
import { getViewerId } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db/client";
import { formatDate } from "@/lib/format";
import { getStory } from "@/lib/stories/load-stories";

type Props = { params: Promise<{ id: string }> };

const loadStory = cache(async (id: string) => getStory(getDb(), id, await getViewerId()));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await loadStory((await params).id);
  if (!page) return { title: "Story not found" };
  return {
    title: `${page.story.headline}, ${page.projectName}${page.isSample ? " (sample)" : ""}`,
    description: page.story.text,
  };
}

export default async function StoryPage({ params }: Props) {
  const page = await loadStory((await params).id);
  if (!page) notFound();
  const { story, projectId, projectName, isSample, nights } = page;
  return (
    <LayerStack>
      <section className={layerClass}>
        <p className="mb-4 font-semibold">
          A story about{" "}
          <Link href={`/projects/${projectId}`} className="text-primary underline">
            {projectName}
          </Link>
        </p>
        <StoryCard story={story} isSample={isSample} asPage />
        <h2 className="mt-8 text-xl">Nights it was seen</h2>
        <ul className="mt-2 divide-y border-y">
          {nights.map((night) => (
            <li key={night.runId}>
              <Link href={`/reports/${night.runId}`} className="flex min-h-12 items-center text-primary underline">
                Report for {formatDate(night.startedAt)}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </LayerStack>
  );
}
