"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

/** Shows an icon only. CSS picks it, so the server and browser render the same HTML. */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="outline"
      size="lg"
      className="w-12 px-0"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <span className="dark:hidden">
        <MoonIcon aria-hidden="true" className="size-5" />
        <span className="sr-only">Switch to Night theme</span>
      </span>
      <span className="hidden dark:inline">
        <SunIcon aria-hidden="true" className="size-5" />
        <span className="sr-only">Switch to Morning theme</span>
      </span>
    </Button>
  );
}
