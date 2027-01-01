import Link from "next/link";
import { layerClass } from "@/components/layers/layer-class";
import { LayerStack } from "@/components/layers/layered-card";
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
          It is not checking real sites yet. You can read a sample report with invented details.
        </p>
        <Link
          href={`/reports/${SAMPLE_RUN_ID}`}
          className={buttonVariants({ size: "lg", className: "mt-8" })}
        >
          Read the sample report
        </Link>
      </section>
    </LayerStack>
  );
}
