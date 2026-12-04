"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { MAX_SEED } from "@/lib/rng";

const NAV = [
  { href: "#trailer", label: "Trailer" },
  { href: "#floor", label: "Floor" },
  { href: "#plan", label: "Load plan" },
  { href: "#sequence", label: "Sequence" },
  { href: "#route", label: "Route" },
];

export function Header({ seed, onNewDay, onGoToDay }: { seed: number; onNewDay: () => void; onGoToDay: (seed: number) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(String(seed));
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(draft);
    if (!/^\d{1,9}$/.test(draft) || n < 1 || n > MAX_SEED) {
      setError(`Enter a whole number from 1 to ${MAX_SEED.toLocaleString("en-US")}`);
      return;
    }
    setError(null);
    setOpen(false);
    if (n !== seed) onGoToDay(n);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
    window.setTimeout(() => setCopied(null), 2000);
  };

  const dayForm = (
    <form onSubmit={submit} className="flex items-center gap-2" noValidate>
      <label htmlFor="day-seed" className="font-mono text-xs text-ink-3">
        Day
      </label>
      <input
        id="day-seed"
        inputMode="numeric"
        value={draft}
        onChange={(e) => setDraft(e.target.value.trim())}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "day-seed-error" : undefined}
        className="h-11 w-32 rounded-sm border border-rule bg-paper px-2 font-mono text-sm text-ink xl:h-9"
      />
      <button type="submit" className="h-11 rounded-sm border border-rule px-3 text-sm text-ink hover:bg-paper-2 xl:h-9">
        Open
      </button>
    </form>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-paper">
      <div className="mx-auto flex h-14 max-w-[1760px] items-center gap-4 px-3 sm:px-4">
        <Link href="/" className="flex h-11 shrink-0 items-center gap-2 text-ink no-underline" aria-label="Stowline home">
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
            <rect x="1" y="5" width="20" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <rect x="3.5" y="10" width="5" height="5" fill="var(--accent)" />
            <rect x="9" y="10" width="5" height="5" fill="currentColor" />
            <rect x="9" y="7" width="5" height="3" fill="currentColor" opacity="0.55" />
          </svg>
          <span className="text-[15px] font-semibold tracking-tight">Stowline</span>
        </Link>
        <p className="hidden truncate text-sm text-ink-3 lg:block">Route-aware trailer loading</p>

        <div className="ml-auto hidden items-center gap-3 xl:flex">
          {dayForm}
          <button type="button" onClick={copy} className="h-9 rounded-sm border border-rule px-3 text-sm hover:bg-paper-2" aria-live="polite">
            {copied === "ok" ? "Link copied" : copied === "fail" ? "Copy failed" : "Copy link"}
          </button>
          <button type="button" onClick={onNewDay} className="h-9 rounded-sm bg-accent px-3 text-sm font-medium text-paper hover:bg-accent-2">
            New day
          </button>
        </div>

        <div className="ml-auto flex items-center gap-2 xl:hidden">
          <button type="button" onClick={onNewDay} className="h-11 rounded-sm bg-accent px-3 text-sm font-medium text-paper">
            New day
          </button>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            className="flex h-11 w-11 items-center justify-center rounded-sm border border-rule"
          >
            <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              {open ? (
                <path d="M3 3l12 12M15 3L3 15" stroke="currentColor" strokeWidth="1.6" />
              ) : (
                <path d="M2 4.5h14M2 9h14M2 13.5h14" stroke="currentColor" strokeWidth="1.6" />
              )}
            </svg>
          </button>
        </div>
      </div>
      {error ? (
        <p id="day-seed-error" role="alert" className="mx-auto max-w-[1760px] px-4 pb-2 text-sm text-warn">
          {error}
        </p>
      ) : null}

      {open ? (
        <div id="mobile-menu" className="border-t border-rule bg-paper px-3 pb-4 pt-2 xl:hidden">
          <nav aria-label="Sections">
            <ul className="divide-y divide-rule border-b border-rule">
              {NAV.map((n) => (
                <li key={n.href}>
                  <a href={n.href} onClick={() => setOpen(false)} className="flex h-12 items-center text-[15px] text-ink no-underline">
                    {n.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {dayForm}
            <button type="button" onClick={copy} className="h-11 rounded-sm border border-rule px-3 text-sm">
              {copied === "ok" ? "Link copied" : copied === "fail" ? "Copy failed" : "Copy link"}
            </button>
          </div>
        </div>
      ) : null}
    </header>
  );
}
