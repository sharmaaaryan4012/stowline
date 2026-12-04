import Link from "next/link";

import { AUTHOR, REPO_URL } from "@/lib/site";

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-rule">
      <div className="mx-auto flex max-w-[1760px] flex-col gap-3 px-3 py-4 text-sm text-ink-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <p>
          © {year} Stowline. Built by{" "}
          <a href={AUTHOR.url} className="text-ink-2 underline">
            Aaryan Sharma
          </a>
          .
        </p>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-1">
            <li>
              <Link href="/terms" className="inline-flex h-11 items-center px-2 text-ink-2 underline">
                Terms
              </Link>
            </li>
            <li>
              <Link href="/privacy" className="inline-flex h-11 items-center px-2 text-ink-2 underline">
                Privacy
              </Link>
            </li>
            <li>
              <a href={REPO_URL} className="inline-flex h-11 items-center px-2 text-ink-2 underline">
                Source
              </a>
            </li>
            <li>
              <a href={AUTHOR.url} className="inline-flex h-11 items-center px-2 text-ink-2 underline">
                saaryan.com
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
