"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { kg, type Model } from "@/lib/model";
import { ACCENT, AIRBAG, INK, stopColor, VOID_FILL } from "@/lib/palette";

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

const sw = (w: number, h: number, children: ReactNode) => (
  <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
    {children}
  </svg>
);

/** The 3D viewer's key: a button in its toolbar that opens what each mark means and how to move the view. */
export function ViewerKey() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="viewer-key"
        className={`tap inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-sm border px-3 text-sm xl:h-9 ${open ? "border-ink bg-ink text-paper" : "border-rule bg-paper text-ink-2 hover:bg-paper-2"}`}
      >
        Key
        <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true" className={open ? "rotate-180" : ""}>
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open ? (
        <div id="viewer-key" role="dialog" aria-label="Key to the 3D trailer" className="absolute left-0 top-full z-30 mt-1.5 sm:left-auto sm:right-0 w-[min(300px,calc(100vw-32px))] border border-ink bg-paper px-3 py-2">
          <ul>
            <Row swatch={<CartonIso l={24} w={18} h={14} scale={0.8} width={36} height={30} band />} label="Fragile" note="light band across the top" />
            <Row swatch={<CartonIso l={24} w={18} h={14} scale={0.8} width={36} height={30} cross />} label="High value" note="light cross on the top" />
            <Row swatch={sw(28, 20, <rect x="2" y="2" width="24" height="16" fill="#c9b89a" stroke={ACCENT} strokeWidth="2.5" />)} label="Box just loaded" />
            <Row swatch={sw(28, 20, <rect x="4" y="2" width="20" height="16" fill={AIRBAG} stroke={INK} strokeOpacity="0.35" />)} label="Airbag" note="fills a gap of 3 to 18 in" />
            <Row swatch={sw(28, 20, <rect x="4" y="2" width="20" height="16" fill={VOID_FILL} stroke={INK} strokeOpacity="0.35" />)} label="Void fill" note="blocks a wider gap" />
            <Row swatch={sw(28, 20, <rect x="2" y="8" width="24" height="4" fill={INK} />)} label="Load bar" note="across the trailer at a face or step" />
            <Row
              swatch={sw(
                36,
                22,
                <>
                  <rect x="8" y="1.5" width="26" height="12" fill={INK} fillOpacity="0.08" stroke={INK} />
                  <path d="M8 13.5L2 20.5M34 13.5l-6 7M8 1.5L2 8.5M34 1.5l-6 7" stroke={INK} />
                  <rect x="2" y="8.5" width="26" height="12" fill="none" stroke={INK} strokeDasharray="2 2" />
                </>,
              )}
              label="Near wall cut away"
            />
            <Row
              swatch={sw(
                36,
                16,
                <>
                  <rect x="1" y="3" width="30" height="10" fill="none" stroke={INK} />
                  <rect x="30" y="3" width="2" height="10" fill={ACCENT} />
                </>,
              )}
              label="Door at the right"
              note="nose at the left, behind the cab"
            />
          </ul>
          <p className="mt-2 border-t border-rule pt-2 text-xs text-ink-2">Drag to turn the trailer. Scroll or pinch to zoom.</p>
        </div>
      ) : null}
    </div>
  );
}

/** This truck's deliveries in order. Picking one shows only its freight. */
export function Deliveries({ model, selectedStop, onSelectStop }: { model: Model; selectedStop: string | null; onSelectStop: (id: string | null) => void }) {
  return (
    <section aria-labelledby="deliveries-h" className="border border-rule">
      <div className="flex min-h-11 items-center justify-between gap-2 border-b border-rule bg-paper-2 px-3">
        <h2 id="deliveries-h" className="text-sm font-semibold">
          Deliveries
        </h2>
        {selectedStop ? (
          <button type="button" onClick={() => onSelectStop(null)} className="tap h-8 rounded-sm border border-rule bg-paper px-2.5 text-sm hover:bg-paper-3">
            Show all
          </button>
        ) : null}
      </div>
      <ul>
        {model.stops.map((s) => {
          const i = model.stopIndex.get(s.id) ?? 0;
          const on = selectedStop === s.id;
          const [customer, town] = s.label.includes(" · ") ? s.label.split(" · ") : ["", s.label];
          const boxes = model.day.boxes.filter((b) => b.stopId === s.id);
          return (
            <li key={s.id} className="border-b border-rule last:border-b-0">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onSelectStop(s.id)}
                className={`flex min-h-12 w-full items-center gap-3 px-3 py-1.5 text-left ${on ? "bg-paper-3" : selectedStop ? "text-ink-3 hover:bg-paper-2" : "hover:bg-paper-2"}`}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center font-mono text-[11px] text-paper" style={{ background: stopColor(i), opacity: selectedStop && !on ? 0.45 : 1 }}>
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm ${on ? "font-medium" : ""}`}>{town}</span>
                  {customer ? <span className="block text-xs text-ink-3">{customer}</span> : null}
                </span>
                <span className="shrink-0 text-right font-mono text-xs text-ink-3">
                  {boxes.length} boxes
                  <span className="block">{kg(boxes.reduce((t, b) => t + b.weight, 0))}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
