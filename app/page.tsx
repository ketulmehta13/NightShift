import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { WorkedExample } from "@/components/city/worked-example";
import { Levels } from "@/components/connect/levels";
import { layerClass } from "@/components/layers/layer-class";
import { LayerStack } from "@/components/layers/layered-card";
import { MeasuredResults } from "@/components/measured-results";
import { QuickCheck } from "@/components/quick-check/quick-check";
import { LatestReport } from "@/components/report/latest-report";
import { SampleLabel } from "@/components/report/sample-label";
import { buttonVariants } from "@/components/ui/button";
import { getCity } from "@/lib/city/get-city";
import { getDb } from "@/lib/db/client";
import { SAMPLE_RUN_ID, siteConfig } from "@/lib/site-config";

const heading = "mt-8 border-t pt-8 text-[28px] leading-9";

export default function HomePage() {
  return (
    <LayerStack>
      <section className={layerClass}>
        <h1 className="text-4xl sm:text-[52px] sm:leading-[56px]">{siteConfig.tagline}</h1>
        <p className="mt-4 mb-8 max-w-prose text-lg">
          Every night, {siteConfig.name} uses your live site the way a visitor does. When something breaks, it tests a fix
          and explains it all in a morning report. You decide what gets merged.
        </p>
        <QuickCheck headingLevel={3} />

        <h2 className={heading}>One night, replayed</h2>
        <p className="mt-2 mb-4 max-w-prose text-muted-foreground">
          The Save button of a small notes site breaks. The first fix fails its tests, and the second one passes.
        </p>
        <SampleLabel />
        <Suspense fallback={<p className="mt-4 text-muted-foreground">Loading the replay…</p>}>
          <Example />
        </Suspense>
        <Link
          href={`/reports/${SAMPLE_RUN_ID}`}
          className={buttonVariants({ variant: "outline", size: "lg", className: "mt-4" })}
        >
          Read the sample report
        </Link>

        <h2 className={heading}>Three levels</h2>
        <Levels />
        <Link href="/connect" className={buttonVariants({ size: "lg", className: "mt-6" })}>
          Connect your site
        </Link>

        <h2 className={heading}>Measured results</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">
          We plant known bugs in a demo app and count what happens, including failures.
        </p>
        <MeasuredResults />
        <Link href="/how-we-measure" className="mt-4 inline-flex min-h-12 items-center text-primary underline">
          How we measure, and the limits
        </Link>

        <h2 className={heading}>Latest real report</h2>
        <div className="mt-2">
          <Suspense fallback={<p className="text-muted-foreground">Loading the latest report…</p>}>
            <LatestReport />
          </Suspense>
        </div>
      </section>
    </LayerStack>
  );
}

async function loadExample() {
  try {
    return (await getCity(getDb(), new Date())).find((building) => building.isSample) ?? null;
  } catch (error) {
    console.error("Could not load the worked example:", error);
    return null;
  }
}

async function Example() {
  await connection();
  const building = await loadExample();
  return building ? (
    <WorkedExample building={building} reportPath={`/reports/${SAMPLE_RUN_ID}`} />
  ) : (
    <p className="mt-4 text-muted-foreground">The replay could not be loaded.</p>
  );
}
