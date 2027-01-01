"use client";

import { useEffect } from "react";
import { MessageCard } from "@/components/message-card";
import { Button } from "@/components/ui/button";

export default function ReportError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <MessageCard
      title="The report could not be loaded"
      action={
        <Button size="lg" onClick={() => retry()}>
          Try again
        </Button>
      }
    >
      We could not read it from the database. This is usually temporary.
    </MessageCard>
  );
}
