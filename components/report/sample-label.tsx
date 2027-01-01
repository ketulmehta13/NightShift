import { FlaskConicalIcon } from "lucide-react";

export function SampleLabel() {
  return (
    <p className="inline-flex items-center gap-2 rounded-lg border border-input px-3 py-1 text-sm font-semibold">
      <FlaskConicalIcon aria-hidden="true" className="size-4" />
      Sample: all details are invented
    </p>
  );
}
