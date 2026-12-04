import type { Metadata } from "next";
import Link from "next/link";

import { PageShell } from "@/components/page-shell";

export const metadata: Metadata = {
  title: "Page not found",
  description: "This page does not exist. Open the Stowline planner to load today's trailer.",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <PageShell>
      <div className="doc">
        <p className="meta">404</p>
        <h1>This page is not on the manifest</h1>
        <p>The address may be mistyped, or the page has moved. The planner itself is always at the home page.</p>
        <p>
          <Link href="/" className="inline-flex h-11 items-center rounded-sm bg-accent px-4 text-sm font-medium text-paper no-underline hover:bg-accent-2">
            Open today&apos;s plan
          </Link>
        </p>
      </div>
    </PageShell>
  );
}
