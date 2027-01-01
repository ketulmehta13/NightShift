"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { QuickCheckReport } from "@/components/quick-check/quick-check-report";
import { Button } from "@/components/ui/button";
import { quickCheckResultSchema, type QuickCheckResult } from "@/lib/quick-check/result";

type State =
  | { kind: "empty" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "done"; result: QuickCheckResult };

const offline = "The check could not be reached. Look at your connection and try again.";

export function QuickCheck({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const [state, setState] = useState<State>({ kind: "empty" });
  const inputId = useId();
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.kind === "done") resultRef.current?.focus();
  }, [state]);

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = new FormData(event.currentTarget).get("url");
    setState({ kind: "loading" });
    try {
      const response = await fetch("/api/quick-check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const body: unknown = await response.json();
      if (response.ok) return setState({ kind: "done", result: quickCheckResultSchema.parse(body) });
      const message = (body as { error?: unknown }).error;
      setState({ kind: "error", message: typeof message === "string" ? message : offline });
    } catch {
      setState({ kind: "error", message: offline });
    }
  }

  const isLoading = state.kind === "loading";
  const isError = state.kind === "error";
  return (
    <>
      <form onSubmit={check} className="print:hidden">
        <label htmlFor={inputId} className="font-semibold">
          Website address
        </label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input
            id={inputId}
            name="url"
            type="text"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={2000}
            placeholder="example.com"
            aria-invalid={isError}
            aria-describedby={`${inputId}-message`}
            className="h-12 min-w-0 grow rounded-lg border border-input bg-transparent px-4 text-base placeholder:text-muted-foreground"
          />
          <Button type="submit" size="lg" disabled={isLoading}>
            {isLoading ? "Checking…" : "Check this site"}
          </Button>
        </div>
        <p id={`${inputId}-message`} role="status" className={isError ? "mt-2 font-semibold text-problem" : "mt-2 text-muted-foreground"}>
          {isError ? state.message : isLoading ? "Reading the page and its links. This can take 20 seconds." : ""}
        </p>
      </form>
      {state.kind === "done" ? (
        <div ref={resultRef} tabIndex={-1} className="mt-6 outline-none">
          <QuickCheckReport result={state.result} headingLevel={headingLevel} />
        </div>
      ) : null}
    </>
  );
}
