"use client";

import { MotionConfig } from "motion/react";

/** With reduced motion on, Motion drops movement and keeps plain fades. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
