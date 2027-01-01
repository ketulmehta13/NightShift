"use client";

import { LoadErrorCard } from "@/components/load-error-card";

export default function ProjectError(props: { error: unknown; retry: () => void }) {
  return <LoadErrorCard what="project" {...props} />;
}
