"use client";

import { LoadErrorCard } from "@/components/load-error-card";

export default function CityError(props: { error: unknown; retry: () => void }) {
  return <LoadErrorCard what="city" {...props} />;
}
