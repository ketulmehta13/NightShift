"use client";

import { LoadErrorCard } from "@/components/load-error-card";

export default function ReportError(props: { error: unknown; retry: () => void }) {
  return <LoadErrorCard what="report" {...props} />;
}
