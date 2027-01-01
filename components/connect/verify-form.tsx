"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";

type Action = (previous: string | null, form: FormData) => Promise<string | null>;

export function VerifyForm({ action }: { action: Action }) {
  const [message, submit, isChecking] = useActionState(action, null);
  return (
    <form action={submit} className="mt-6">
      <Button type="submit" size="lg" disabled={isChecking}>
        {isChecking ? "Looking for the code…" : "Check the code"}
      </Button>
      <p role="alert" className="mt-4 font-semibold text-problem empty:hidden">
        {message}
      </p>
    </form>
  );
}
