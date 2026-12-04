"use client";

import type { ReactNode } from "react";

import { FLOW, type FlowStep } from "@/lib/flow";
import { TRUCK_COLORS } from "@/lib/palette";

/** The four steps, always on screen under the header. */
export function Stepper({ current, onGo }: { current: FlowStep; onGo: (s: FlowStep) => void }) {
  const at = FLOW.findIndex((f) => f.id === current);
  return (
    <nav aria-label="Steps" className="border-b border-rule bg-paper pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <ol className="mx-auto grid max-w-[1760px] grid-cols-4 px-3 sm:flex sm:gap-1 sm:px-4">
        {FLOW.map((f, i) => {
          const on = i === at;
          return (
            <li key={f.id} className="min-w-0">
              <button
                type="button"
                onClick={() => onGo(f.id)}
                aria-current={on ? "step" : undefined}
                className={`relative flex h-11 w-full min-w-0 items-center justify-center gap-2 px-1 text-sm sm:justify-start sm:px-3 ${on ? "font-medium text-ink" : i < at ? "text-ink-2 hover:text-ink" : "text-ink-3 hover:text-ink"}`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center font-mono text-[11px] max-[359px]:hidden ${on ? "bg-ink text-paper" : "border border-rule"}`}
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <span className="truncate">{f.label}</span>
                {on ? <span className="absolute inset-x-1 bottom-0 h-0.5 bg-accent sm:inset-x-3" aria-hidden="true" /> : null}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Title, one sentence of what happened, and the way back and forward. */
export function StepHead({
  title,
  lead,
  back,
  next,
  onBack,
  onNext,
  children,
}: {
  title: string;
  lead: ReactNode;
  back?: string;
  next?: string;
  onBack?: () => void;
  onNext?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start gap-x-6 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-[260px]">
        <h1 className="text-lg font-semibold leading-tight tracking-tight">{title}</h1>
        <p className="mt-0.5 text-sm text-ink-2">{lead}</p>
      </div>
      {children}
      <div className="flex shrink-0 gap-2 max-sm:w-full">
        {onBack ? (
          <button type="button" onClick={onBack} className="h-11 rounded-sm border border-rule px-4 text-sm text-ink hover:bg-paper-2 max-sm:flex-1">
            {back ?? "Back"}
          </button>
        ) : null}
        {onNext && next ? (
          <button type="button" onClick={onNext} className="h-11 rounded-sm bg-accent px-4 text-sm font-medium text-paper hover:bg-accent-2 max-sm:flex-[2]">
            {next}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** A titled block on a page: hairline rule, mono heading. */
export function Section({ title, aside, children, className = "" }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={`border-t border-rule pt-3 ${className}`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-2">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Segmented control: one choice of a few. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ id: T; label: ReactNode }>;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex border border-rule">
      {options.map((o, i) => (
        <button
          key={String(o.id)}
          type="button"
          aria-pressed={o.id === value}
          onClick={() => onChange(o.id)}
          className={`tap inline-flex h-11 items-center gap-1.5 whitespace-nowrap px-3 text-sm xl:h-9 ${i ? "border-l border-rule" : ""} ${o.id === value ? "bg-ink text-paper" : "bg-paper text-ink-2 hover:bg-paper-2"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function TruckTabs({ count, truck, onPick }: { count: number; truck: number; onPick: (t: number) => void }) {
  if (count < 2) return null;
  return (
    <Segmented
      label="Truck"
      value={truck}
      onChange={onPick}
      options={Array.from({ length: count }, (_, t) => ({
        id: t,
        label: (
          <>
            <span className="h-0.5 w-3" style={{ background: truck === t ? "currentColor" : TRUCK_COLORS[t] }} aria-hidden="true" />
            Truck {t + 1}
          </>
        ),
      }))}
    />
  );
}

/** On / off button for view options. */
export function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`tap h-11 whitespace-nowrap rounded-sm border px-3 text-sm xl:h-9 ${on ? "border-ink bg-ink text-paper" : "border-rule bg-paper text-ink-2 hover:bg-paper-2"}`}
    >
      {children}
    </button>
  );
}

export const hm = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);
