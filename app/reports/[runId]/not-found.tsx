import Link from "next/link";
import { MessageCard } from "@/components/message-card";
import { buttonVariants } from "@/components/ui/button";

export default function ReportNotFound() {
  return (
    <MessageCard
      title="Report not found"
      action={
        <Link href="/" className={buttonVariants({ size: "lg" })}>
          Go to the home page
        </Link>
      }
    >
      This report does not exist, or its owner has not made it public.
    </MessageCard>
  );
}
