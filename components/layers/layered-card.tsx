"use client";

import { ArrowLeftIcon } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { layerClass } from "@/components/layers/layer-class";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const layerMotion = { duration: 0.36, ease: [0.2, 0, 0, 1] } as const;

/** Page background, one layer behind, and the front card on top. */
export function LayerStack({
  children,
  hideBackLayer = false,
}: {
  children: React.ReactNode;
  hideBackLayer?: boolean;
}) {
  return (
    <div className="relative isolate">
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-x-4 -top-4 -z-10 h-24 rounded-lg border bg-layer transition-opacity duration-[360ms] max-sm:hidden print:hidden",
          hideBackLayer && "opacity-0",
        )}
      />
      {children}
    </div>
  );
}

/**
 * Shows `base` in front until `detail` opens. The base then slides back and
 * stays partly visible, and takes the place of the layer behind.
 */
export function LayeredCard({
  base,
  detail,
  detailLabel,
  backLabel = "Back to the report",
  onClose,
}: {
  base: React.ReactNode;
  detail: React.ReactNode | null;
  detailLabel: string;
  backLabel?: string;
  onClose: () => void;
}) {
  const isOpen = detail !== null;
  // Without this, the card would jump into place instead of only fading.
  const slide = useReducedMotion() ? 0 : 32;
  const detailRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement;
    detailRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      // The base is inert until React commits, so wait one frame.
      requestAnimationFrame(() => {
        if (opener instanceof HTMLElement) opener.focus();
      });
    };
  }, [isOpen, onClose]);

  return (
    <LayerStack hideBackLayer={isOpen}>
      <div className="grid">
        <motion.div
          data-layer="base"
          inert={isOpen}
          initial={false}
          animate={isOpen ? { scale: 0.95, y: -16 } : { scale: 1, y: 0 }}
          transition={layerMotion}
          style={{ transformOrigin: "top center" }}
          className={cn(
            layerClass,
            "min-w-0 [grid-area:1/1]",
            isOpen && "bg-layer shadow-none max-sm:hidden print:block print:transform-none!",
          )}
        >
          {base}
        </motion.div>
        <AnimatePresence>
          {isOpen ? (
            <motion.section
              key="detail"
              ref={detailRef}
              tabIndex={-1}
              aria-label={detailLabel}
              data-layer="detail"
              initial={{ opacity: 0, y: slide }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: slide }}
              transition={layerMotion}
              className={cn(
                layerClass,
                "z-10 min-w-0 self-start outline-none print:hidden [grid-area:1/1] sm:mt-12",
              )}
            >
              <Button variant="outline" size="lg" onClick={onClose}>
                <ArrowLeftIcon aria-hidden="true" /> {backLabel}
              </Button>
              <div className="mt-8">{detail}</div>
            </motion.section>
          ) : null}
        </AnimatePresence>
      </div>
    </LayerStack>
  );
}
