import type { Metadata } from "next";
import { connection } from "next/server";
import { CityView } from "@/components/city/city-view";
import { MessageCard } from "@/components/message-card";
import { getCity, type Building } from "@/lib/city/get-city";
import { getDb } from "@/lib/db/client";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = {
  title: "The city",
  description: "Every public website as a building. Lit windows are steps that worked in the last night check.",
};

export default async function CityPage() {
  await connection();
  const now = new Date();
  const buildings = await getCity(getDb(), now);
  if (buildings.length === 0) {
    return <MessageCard title="The city is empty">No public project has been added yet.</MessageCard>;
  }
  return <CityView buildings={buildings} night={nameNight(buildings, now)} />;
}

/** Says "last night" only when that is true. */
function nameNight(buildings: Building[], now: Date): string {
  const times = buildings.flatMap((building) => building.run?.startedAt.getTime() ?? []);
  if (times.length === 0) return "last night";
  const newest = Math.max(...times);
  return now.getTime() - newest < 36 * 60 * 60 * 1000 ? "last night" : formatDate(new Date(newest));
}
