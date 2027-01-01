import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getDb } from "@/lib/db/client";
import { listPublicPages } from "@/lib/public-pages";
import { siteConfig } from "@/lib/site-config";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const pages = await listPublicPages(getDb());
  return pages.map(({ path, ...rest }) => ({ url: `${siteConfig.url}${path}`, ...rest }));
}
