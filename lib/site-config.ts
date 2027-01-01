/** The only place the product name is stored. */
export const siteConfig = {
  name: "NightShift",
  /** The public address. Signed reports must name it as their audience. */
  url: "https://nightshift-site-monitor.vercel.app",
  repository: "ketulmehta13/NightShift",
  tagline: "Your sites, checked while you sleep.",
  description:
    "A crew that checks your live websites every night and publishes a clear morning report.",
} as const;

/** Fixed ID of the invented sample run, created by `npm run db:seed`. */
export const SAMPLE_RUN_ID = "00000000-0000-4000-8000-000000000002";
