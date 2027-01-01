"use client";

import "./globals.css";

export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <title>Something went wrong</title>
        <main className="mx-auto max-w-3xl p-8">
          <h1 className="text-[28px] leading-9">Something went wrong</h1>
          <p className="mt-4">The page could not be loaded. Please try again.</p>
          <button
            type="button"
            onClick={() => retry()}
            className="mt-8 min-h-12 rounded-lg bg-primary px-6 font-semibold text-primary-foreground"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
