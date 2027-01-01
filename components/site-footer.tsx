import Link from "next/link";
import { siteConfig } from "@/lib/site-config";

const linkClass = "flex min-h-12 items-center text-primary underline";

export function SiteFooter() {
  return (
    <footer className="mx-auto max-w-3xl px-4 pb-8 print:hidden">
      <nav aria-label="More" className="flex flex-wrap gap-x-6 border-t pt-4 text-sm">
        <Link href="/connect" className={linkClass}>
          Connect your site
        </Link>
        <Link href="/how-we-measure" className={linkClass}>
          How we measure
        </Link>
        <a href={`https://github.com/${siteConfig.repository}`} className={linkClass}>
          Code on GitHub
        </a>
      </nav>
    </footer>
  );
}
