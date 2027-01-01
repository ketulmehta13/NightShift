"use client";

import { useRouter } from "next/navigation";
import { Street } from "@/components/city/city-view";
import type { Building } from "@/lib/city/get-city";

/** The invented Demo Notes night, for the landing page. */
export function WorkedExample({ building, reportPath }: { building: Building; reportPath: string }) {
  const router = useRouter();
  return <Street buildings={[building]} night="the sample night" onOpen={() => router.push(reportPath)} isCovered={false} />;
}
