import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { siteConfig } from "@/lib/site-config";

export function SiteHeader() {
  return (
    <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4 print:hidden">
      <Link href="/" className="flex min-h-12 items-center rounded-lg text-xl font-bold">
        {siteConfig.name}
      </Link>
      <nav aria-label="Main" className="flex items-center gap-2">
        <Link href="/check" className="flex min-h-12 items-center rounded-lg px-3 font-semibold">
          Check
        </Link>
        <Link href="/city" className="flex min-h-12 items-center rounded-lg px-3 font-semibold">
          City
        </Link>
        <ThemeToggle />
      </nav>
    </header>
  );
}
