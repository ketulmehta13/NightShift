"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function CopyBlock({ label, text }: { label: string; text: string }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied");
    } catch {
      setMessage("Select the text and copy it yourself.");
    }
  }
  return (
    <div className="mt-2">
      <pre tabIndex={0} aria-label={label} className="max-h-96 overflow-auto rounded-lg border bg-layer p-4 font-mono text-sm">
        {text}
      </pre>
      <div className="mt-2 flex items-center gap-4">
        <Button variant="outline" size="lg" onClick={copy} aria-label={`Copy ${label}`}>
          Copy
        </Button>
        <span role="status" className="text-sm">
          {message}
        </span>
      </div>
    </div>
  );
}
