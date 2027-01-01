"use client";

import { LoadErrorCard } from "@/components/load-error-card";

export default function StoryError(props: { error: unknown; retry: () => void }) {
  return <LoadErrorCard what="story" {...props} />;
}
