import { layerClass } from "@/components/layers/layer-class";
import { LayerStack } from "@/components/layers/layered-card";

/** A front card for empty, error and not-found states. */
export function MessageCard({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <LayerStack>
      <section className={layerClass}>
        <h1 className="text-[28px] leading-9">{title}</h1>
        <p className="mt-4 max-w-prose text-muted-foreground">{children}</p>
        {action ? <div className="mt-8">{action}</div> : null}
      </section>
    </LayerStack>
  );
}
