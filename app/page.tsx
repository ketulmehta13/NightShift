import Link from "next/link";
import { Suspense } from "react";
import { layerClass } from "@/components/layers/layer-class";
import { LayerStack } from "@/components/layers/layered-card";
import { LatestReport } from "@/components/report/latest-report";
import { buttonVariants } from "@/components/ui/button";
import { SAMPLE_RUN_ID, siteConfig } from "@/lib/site-config";

export default function HomePage() {
  return (
    <LayerStack>
      <section className={layerClass}>
        <h1 className="text-4xl sm:text-[52px] sm:leading-[56px]">{siteConfig.tagline}</h1>
        <p className="mt-4 max-w-prose text-muted-foreground">
          {siteConfig.name} is being built to use your live sites each night the way a visitor
          does, test fixes for what broke, and explain it all in a morning report.
        </p>
        <p className="mt-4 max-w-prose text-muted-foreground">
          For now it checks only this website. Fixes come later, and the sample report shows what they will look like.
        </p>
        <Link
          href={`/reports/${SAMPLE_RUN_ID}`}
          className={buttonVariants({ variant: "outline", size: "lg", className: "mt-8" })}
        >
          Read the sample report
        </Link>
        <h2 className="mt-8 border-t pt-8 text-[28px] leading-9">Latest real report</h2>
        <div className="mt-2">
          <Suspense fallback={<p className="text-muted-foreground">Loading the latest report…</p>}>
            <LatestReport />
          </Suspense>
        </div>
      </section>
    </LayerStack>
  );
}
