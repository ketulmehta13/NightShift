"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

/** CSS picks the label, so the server and browser always render the same HTML. */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="outline"
      size="lg"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <span className="sr-only">Switch to </span>
      <span className="flex items-center gap-2 dark:hidden">
        <MoonIcon aria-hidden="true" /> Night
      </span>
      <span className="hidden items-center gap-2 dark:flex">
        <SunIcon aria-hidden="true" /> Morning
      </span>
    </Button>
  );
}
