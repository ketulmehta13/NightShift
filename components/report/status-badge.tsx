import {
  CircleCheckIcon,
  CircleDashedIcon,
  CircleHelpIcon,
  LoaderIcon,
  GitPullRequestIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const statuses = {
  passed: { label: "Passed", icon: CircleCheckIcon, colour: "text-fixed" },
  failed: { label: "Failed", icon: TriangleAlertIcon, colour: "text-problem" },
  unstable: { label: "Unstable", icon: CircleHelpIcon, colour: "text-muted-foreground" },
  stopped: { label: "Did not finish", icon: CircleHelpIcon, colour: "text-muted-foreground" },
  working: { label: "All working", icon: CircleCheckIcon, colour: "text-fixed" },
  problem: { label: "Problem found", icon: TriangleAlertIcon, colour: "text-problem" },
  running: { label: "Checking now", icon: LoaderIcon, colour: "text-primary" },
  unchecked: { label: "Not checked yet", icon: CircleDashedIcon, colour: "text-muted-foreground" },
  open: { label: "Not fixed", icon: TriangleAlertIcon, colour: "text-problem" },
  fix_proposed: { label: "Fix ready to review", icon: GitPullRequestIcon, colour: "text-primary" },
  fixed: { label: "Fixed", icon: CircleCheckIcon, colour: "text-fixed" },
  ignored: { label: "Ignored", icon: CircleDashedIcon, colour: "text-muted-foreground" },
} satisfies Record<string, { label: string; icon: LucideIcon; colour: string }>;

export type Status = keyof typeof statuses;

/** Always a word and an icon, never colour alone. */
export function StatusBadge({ status }: { status: Status }) {
  const { label, icon: Icon, colour } = statuses[status];
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm font-semibold", colour)}>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {label}
    </span>
  );
}
