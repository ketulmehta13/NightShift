import Link from "next/link";
import { MessageCard } from "@/components/message-card";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <MessageCard
      title="Page not found"
      action={
        <Link href="/" className={buttonVariants({ size: "lg" })}>
          Go to the home page
        </Link>
      }
    >
      The address may be wrong, or the page may have moved.
    </MessageCard>
  );
}
