"use client";

import { memo, useEffect, useRef } from "react";

import { cartonLabel, ftIn, type Model } from "@/lib/model";
import { stopColor } from "@/lib/palette";

const ROW = 44;

export const StepList = memo(function StepList({
  model,
  step,
  playing,
  onGoTo,
  selectedStop,
}: {
  model: Model;
  step: number;
  playing: boolean;
  onGoTo: (n: number) => void;
  selectedStop: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { plan } = model;

  // Keep the current row in view without scrolling the page.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rowTop = step * ROW; // row 0 is "empty trailer", row k is box k-1
    if (rowTop < el.scrollTop || rowTop + ROW > el.scrollTop + el.clientHeight) {
      el.scrollTo({ top: Math.max(0, rowTop - el.clientHeight / 2), behavior: playing ? "auto" : "smooth" });
    }
  }, [step, playing]);

  return (
    <div ref={ref} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" role="list" aria-label="Load sequence">
      <button
        type="button"
        role="listitem"
        onClick={() => onGoTo(0)}
        aria-current={step === 0 ? "step" : undefined}
        style={{ height: ROW }}
        className={`flex w-full items-center gap-3 border-b border-rule px-3 text-left text-sm ${step === 0 ? "bg-paper-3" : "hover:bg-paper-2"}`}
      >
        <span className="w-10 font-mono text-[11px] text-ink-3">000</span>
        <span className="text-ink-2">Empty trailer</span>
      </button>
      {plan.placements.map((p, i) => {
        const box = model.boxById.get(p.boxId)!;
        const si = model.stopIndex.get(p.stopId) ?? 0;
        const current = i === step - 1;
        const future = i >= step;
        const dim = selectedStop && selectedStop !== p.stopId;
        return (
          <button
            key={p.boxId}
            type="button"
            role="listitem"
            onClick={() => onGoTo(i + 1)}
            aria-current={current ? "step" : undefined}
            style={{ height: ROW }}
            className={`flex w-full items-center gap-3 border-b border-rule px-3 text-left ${current ? "bg-paper-3" : "hover:bg-paper-2"} ${dim ? "opacity-45" : ""}`}
          >
            <span className={`w-10 font-mono text-[11px] ${current ? "text-accent" : "text-ink-3"}`}>{String(i + 1).padStart(3, "0")}</span>
            <span className="h-3 w-3 shrink-0" style={{ background: stopColor(si) }} aria-hidden="true" />
            <span className={`min-w-0 flex-1 ${future ? "text-ink-3" : "text-ink"}`}>
              <span className="block truncate text-[13px] leading-tight">
                {box.id} · {cartonLabel(box)}
                {box.fragile ? " · fragile" : box.highValue ? " · high value" : ""}
              </span>
              <span className="block truncate font-mono text-[10.5px] leading-tight text-ink-3">
                stop {si + 1} · {box.weight} kg · {ftIn(p.x)} from nose{p.z > 0 ? ` · ${p.z} in up` : " · floor"}
              </span>
            </span>
          </button>
        );
      })}
      {plan.overflow.length ? (
        <div className="border-b border-rule bg-paper-2 px-3 py-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-warn">Overflow for trailer 2</p>
          <ul className="mt-1 space-y-0.5">
            {plan.overflow.map((o) => {
              const box = model.boxById.get(o.boxId)!;
              const si = model.stopIndex.get(o.stopId) ?? 0;
              return (
                <li key={o.boxId} className="font-mono text-[11px] text-ink-2">
                  {box.id} · stop {si + 1} · {box.weight} kg · {o.reason === "payload" ? "over payload" : "no room"}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
});
