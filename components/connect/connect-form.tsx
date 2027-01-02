"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";

const inputClass = "mt-2 block h-12 w-full rounded-lg border border-input bg-transparent px-4 text-base placeholder:text-muted-foreground";

const levels = [
  { value: "2", name: "Nightly watch", text: "Opens your page and follows its links every night. You only need the link." },
  {
    value: "3",
    name: "Test and fix",
    text: "Uses your site like a visitor and tests fixes. This needs your GitHub repository, because the cause is in your code.",
  },
];

type Action = (previous: string | null, form: FormData) => Promise<string | null>;

export function ConnectForm({ action }: { action: Action }) {
  const [level, setLevel] = useState("2");
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, submit, isSaving] = useActionState(action, null);
  const field = (name: string) => ({
    name,
    id: `connect-${name}`,
    value: values[name] ?? "",
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setValues({ ...values, [name]: event.target.value }),
    className: inputClass,
    "aria-describedby": error ? "connect-error" : undefined,
  });
  return (
    <form action={submit} className="mt-6 space-y-6">
      <fieldset>
        <legend className="font-semibold">Level</legend>
        {levels.map((item) => (
          <label key={item.value} className="mt-2 flex cursor-pointer gap-4 rounded-lg border border-input p-4">
            <input
              type="radio"
              name="level"
              value={item.value}
              checked={level === item.value}
              onChange={() => setLevel(item.value)}
              className="mt-1 size-5 shrink-0 accent-primary"
            />
            <span>
              <span className="block font-semibold">{item.name}</span>
              <span className="text-muted-foreground">{item.text}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="block font-semibold">
        Live address
        <input {...field("url")} required maxLength={500} inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="https://example.com" />
      </label>
      <label className="block font-semibold">
        Name (optional)
        <input {...field("name")} maxLength={80} autoComplete="off" placeholder="My site" />
      </label>
      {level === "3" ? (
        <>
          <label className="block font-semibold">
            GitHub repository
            <input {...field("repo")} required autoCapitalize="none" spellCheck={false} placeholder="owner/name" />
          </label>
          <label className="block font-semibold">
            Main branch
            <input {...field("branch")} autoCapitalize="none" spellCheck={false} placeholder="main" />
          </label>
        </>
      ) : null}
      <div>
        <Button type="submit" size="lg" disabled={isSaving}>
          {level === "2" ? (isSaving ? "Checking your site…" : "Start watching") : isSaving ? "Saving…" : "Continue"}
        </Button>
        <p id="connect-error" role="alert" className="mt-4 font-semibold text-problem empty:hidden">
          {error}
        </p>
      </div>
    </form>
  );
}
