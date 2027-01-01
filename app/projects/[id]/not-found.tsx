import Link from "next/link";
import { MessageCard } from "@/components/message-card";
import { buttonVariants } from "@/components/ui/button";

export default function ProjectNotFound() {
  return (
    <MessageCard
      title="Project not found"
      action={
        <Link href="/" className={buttonVariants({ size: "lg" })}>
          Go to the home page
        </Link>
      }
    >
      This project does not exist, or its owner has not made it public.
    </MessageCard>
  );
}
