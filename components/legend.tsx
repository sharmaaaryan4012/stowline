"use client";

import { useState, type ReactNode } from "react";

import type { Model } from "@/lib/model";
import { ACCENT, INK, stopColor } from "@/lib/palette";

import { CartonIso } from "./carton-iso";

function Row({ swatch, label, note }: { swatch: ReactNode; label: string; note?: string }) {
  return (
    <li className="flex min-h-9 items-center gap-3 py-1">
      <span className="flex w-10 shrink-0 items-center justify-center">{swatch}</span>
      <span className="min-w-0 text-sm leading-tight">
        {label}
        {note ? <span className="block text-xs text-ink-3">{note}</span> : null}
      </span>
    </li>
  );
}

/** What the marks in the 3D trailer mean. Stops double as filters: pick one to show only its freight. */
export function Legend({
  model,
  selectedStop,
  onSelectStop,
  defaultOpen,
}: {
  model: Model;
  selectedStop: string | null;
  onSelectStop: (id: string | null) => void;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section aria-label="Legend" className="border border-rule">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="legend-body"
        className="flex h-11 w-full items-center justify-between bg-paper-2 px-3 text-left"
      >
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-2">Legend</span>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className={open ? "rotate-180" : ""}>
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open ? (
        <div id="legend-body" className="space-y-3 border-t border-rule px-3 py-2">
          <div>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-3">Stops · pick one to show only its freight</p>
            <ul className="mt-1">
              {model.stops.map((s) => {
                const i = model.stopIndex.get(s.id) ?? 0;
                const on = selectedStop === s.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => onSelectStop(s.id)}
                      className={`flex min-h-11 w-full items-center gap-3 px-1 text-left text-sm lg:min-h-9 ${on ? "bg-paper-3" : "hover:bg-paper-2"}`}
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center font-mono text-[10px] text-paper" style={{ background: stopColor(i) }}>
                        {i + 1}
                      </span>
                      <span className="min-w-0 truncate">{s.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <div>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-3">Marks</p>
            <ul className="mt-1">
              <Row swatch={<CartonIso l={24} w={18} h={14} scale={0.8} width={36} height={30} band />} label="Fragile" note="one light band across the top" />
              <Row swatch={<CartonIso l={24} w={18} h={14} scale={0.8} width={36} height={30} cross />} label="High value" note="a light cross on the top" />
              <Row
                swatch={
                  <svg width="28" height="20" viewBox="0 0 28 20" aria-hidden="true">
                    <rect x="2" y="2" width="24" height="16" fill="#c9b89a" stroke={ACCENT} strokeWidth="2.5" />
                  </svg>
                }
                label="Box just loaded"
                note="rust outline"
              />
              <Row
                swatch={
                  <svg width="28" height="20" viewBox="0 0 28 20" aria-hidden="true">
                    <rect x="4" y="2" width="20" height="16" fill="#e6dfcf" stroke="var(--rule)" />
                  </svg>
                }
                label="Airbag"
                note="pale block filling a gap of 3 to 18 in"
              />
              <Row
                swatch={
                  <svg width="28" height="20" viewBox="0 0 28 20" aria-hidden="true">
                    <rect x="12" y="1" width="4" height="18" fill={INK} />
                  </svg>
                }
                label="Load bar"
                note="dark bar across the open face"
              />
              <Row
                swatch={
                  <svg width="36" height="22" viewBox="0 0 36 22" aria-hidden="true">
                    <rect x="8" y="1.5" width="26" height="12" fill={INK} fillOpacity="0.08" stroke={INK} />
                    <path d="M8 13.5L2 20.5M34 13.5l-6 7M8 1.5L2 8.5M34 1.5l-6 7" stroke={INK} />
                    <rect x="2" y="8.5" width="26" height="12" fill="none" stroke={INK} strokeDasharray="2 2" />
                  </svg>
                }
                label="Near wall cut away"
                note="so you can see in; the roof can be hidden too"
              />
              <Row
                swatch={
                  <svg width="36" height="16" viewBox="0 0 36 16" aria-hidden="true">
                    <rect x="1" y="3" width="30" height="10" fill="none" stroke={INK} />
                    <rect x="30" y="3" width="2" height="10" fill={ACCENT} />
                  </svg>
                }
                label="Door at the right"
                note="nose at the left, behind the cab"
              />
            </ul>
          </div>
        </div>
      ) : null}
    </section>
  );
}
