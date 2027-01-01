import type { Metadata } from "next";
import { layerClass } from "@/components/layers/layer-class";
import { LayerStack } from "@/components/layers/layered-card";
import { QuickCheck } from "@/components/quick-check/quick-check";
import { DAILY_LIMITS } from "@/lib/quick-check/daily-limits";

export const metadata: Metadata = {
  title: "Quick check",
  description: "Paste a link and see whether the page opens, how fast it answers, and whether links or labels are broken.",
};

export default function CheckPage() {
  return (
    <LayerStack>
      <section className={layerClass}>
        <h1 className="text-4xl sm:text-5xl">Quick check</h1>
        <p className="mt-4 mb-6 max-w-prose text-muted-foreground">
          Paste a link to see whether the page opens, how fast it answers, and whether it has broken links or missing
          labels. No account is needed.
        </p>
        <QuickCheck />
        <p className="mt-8 border-t pt-4 text-sm text-muted-foreground">
          Up to {DAILY_LIMITS.visitor} checks a day. We keep the site’s name and three totals: status, response time and
          number of broken links. Your address is used only to count checks, as a scrambled code that changes daily.
        </p>
      </section>
    </LayerStack>
  );
}
