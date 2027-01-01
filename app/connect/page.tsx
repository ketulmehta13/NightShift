import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ConnectForm } from "@/components/connect/connect-form";
import { Levels } from "@/components/connect/levels";
import { SubmitButton } from "@/components/connect/submit-button";
import { layerClass } from "@/components/layers/layer-class";
import { LayerStack } from "@/components/layers/layered-card";
import { getAuth } from "@/lib/auth/auth";
import { getViewer } from "@/lib/auth/viewer";
import { connectSite, signIn } from "./actions";

export const metadata: Metadata = {
  title: "Connect your site",
  description: "Choose how closely your live site is watched: a quick check, a nightly watch, or tests and fixes from your repository.",
};

export default function ConnectPage() {
  return (
    <LayerStack>
      <section className={layerClass}>
        <h1 className="text-4xl sm:text-5xl">Connect your site</h1>
        <h2 className="mt-8 text-[28px] leading-9">Three levels</h2>
        <Levels />
        <Suspense fallback={<p className="mt-8 text-muted-foreground">Loading…</p>}>
          <Start />
        </Suspense>
      </section>
    </LayerStack>
  );
}

async function Start() {
  const viewer = await getViewer();
  if (viewer) {
    return (
      <>
        <h2 className="mt-8 text-[28px] leading-9">Add a site</h2>
        <p className="mt-2 text-muted-foreground">
          Reports are private until you choose to publish them.{" "}
          <Link href="/account" className="text-primary underline">
            See my sites
          </Link>
        </p>
        <ConnectForm action={connectSite} />
      </>
    );
  }
  return (
    <>
      <h2 className="mt-8 text-[28px] leading-9">Sign in</h2>
      {getAuth() ? (
        <>
          <p className="mt-2 max-w-prose text-muted-foreground">
            Levels 2 and 3 need an account. We read your GitHub name and email address, and nothing else. We do not keep
            access to your GitHub account.
          </p>
          <form action={signIn} className="mt-6">
            <SubmitButton>Sign in with GitHub</SubmitButton>
          </form>
        </>
      ) : (
        <p className="mt-2 max-w-prose">
          Login is not open yet. You can already{" "}
          <Link href="/check" className="text-primary underline">
            run a quick check
          </Link>{" "}
          without an account.
        </p>
      )}
    </>
  );
}
