import { layerClass } from "@/components/layers/layer-class";
import { LayerStack } from "@/components/layers/layered-card";

export default function Loading() {
  return (
    <LayerStack>
      <section className={layerClass} role="status">
        <p className="text-muted-foreground">Loading the report…</p>
        <div aria-hidden="true" className="mt-8 space-y-4">
          <div className="h-10 w-3/4 rounded-lg bg-layer" />
          <div className="h-24 rounded-lg bg-layer" />
          <div className="h-16 rounded-lg bg-layer" />
        </div>
      </section>
    </LayerStack>
  );
}
