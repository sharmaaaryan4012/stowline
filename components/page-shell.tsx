import Link from "next/link";
import type { ReactNode } from "react";

import { SiteFooter } from "./site-footer";

/** Header and footer for the plain pages (terms, privacy, 404). */
export function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-rule">
        <div className="mx-auto flex h-14 max-w-[1760px] items-center justify-between gap-4 px-3 sm:px-4">
          <Link href="/" className="flex h-11 items-center gap-2 text-ink no-underline" aria-label="Stowline home">
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
              <rect x="1" y="5" width="20" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <rect x="3.5" y="10" width="5" height="5" fill="var(--accent)" />
              <rect x="9" y="10" width="5" height="5" fill="currentColor" />
              <rect x="9" y="7" width="5" height="3" fill="currentColor" opacity="0.55" />
            </svg>
            <span className="text-[15px] font-semibold tracking-tight">Stowline</span>
          </Link>
          <Link href="/" className="inline-flex h-11 items-center rounded-sm border border-rule px-3 text-sm text-ink no-underline hover:bg-paper-2">
            Open the planner
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-[720px] flex-1 px-4 py-10">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
