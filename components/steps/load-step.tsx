"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { cartonLabel, type DayModel, type Model } from "@/lib/model";
import { stopColor } from "@/lib/palette";
import { RULE_LABEL, type Reason } from "@/lib/reasons";

import { FloorView } from "../floor-view";
import { Segmented, StepHead, Toggle, TruckTabs } from "../flow-ui";
import { Legend } from "../legend";
import { Skeleton } from "../panel";
import { Timeline } from "../timeline";

const TrailerView = dynamic(() => import("../trailer-view").then((m) => m.TrailerView), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" label="Loading 3D trailer" />,
});

/** The box just loaded and the rule that put it there. */
function BoxCaption({ model, step, reasons }: { model: Model; step: number; reasons: Reason[] }) {
  const total = model.plan.placements.length;
  const p = step > 0 ? model.plan.placements[step - 1] : null;
  const box = p ? model.boxById.get(p.boxId) : null;
  const r = p ? reasons[step - 1] : null;
  const si = p ? (model.stopIndex.get(p.stopId) ?? 0) : 0;
  const stop = p ? model.stops.find((s) => s.id === p.stopId) : null;
  // Stop labels read "Customer 19 · White Bear Lake": show the town first, the customer under it.
  const [customer, place] = stop?.label.includes(" · ") ? stop.label.split(" · ") : ["", stop?.label ?? ""];
  return (
    <section aria-label="Current box" className="border border-rule p-3" aria-live="polite">
      <p className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-3">
        Box {step} of {total}
      </p>
      {p && box && r ? (
        <>
          <p className="mt-1 text-[15px] font-medium leading-snug">
            {cartonLabel(box)}
            {box.fragile ? ", fragile" : box.highValue ? ", high value" : ""}
          </p>
          <dl className="mt-2 grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-ink-3">Stop</dt>
            <dd className="flex min-w-0 items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center font-mono text-[10px] text-paper" style={{ background: stopColor(si) }} aria-hidden="true">
                {si + 1}
              </span>
              <span className="min-w-0">
                {place}
                {customer ? <span className="block text-xs text-ink-3">{customer}</span> : null}
              </span>
            </dd>
            <dt className="text-ink-3">Weight</dt>
            <dd>{Math.round(box.weight)} kg</dd>
            <dt className="text-ink-3">Size</dt>
            <dd>
              {box.l} x {box.w} x {box.h} in
            </dd>
            <dt className="text-ink-3">Label</dt>
            <dd className="font-mono text-xs leading-5 text-ink-2">{box.id}</dd>
          </dl>
          <p className="mt-3 border-t border-rule pt-3 font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-3">Why here</p>
          <p className="mt-1 text-sm leading-relaxed text-ink">
            <span className="font-medium">{RULE_LABEL[r.rule]}.</span> {r.text}
          </p>
        </>
      ) : (
        <p className="mt-1 text-sm text-ink-2">Empty trailer. Press play, or step forward, to load the first box.</p>
      )}
    </section>
  );
}

export function LoadStep({
  day,
  model,
  truck,
  step,
  t,
  playing,
  speed,
  reasons,
  selectedStop,
  activeStop,
  onSelectStop,
  onPickTruck,
  onSpeed,
  onTogglePlay,
  onGoTo,
  onBack,
  onNext,
  reducedMotion,
}: {
  day: DayModel | null;
  model: Model | null;
  truck: number;
  step: number;
  t: number;
  playing: boolean;
  speed: number;
  reasons: Reason[];
  selectedStop: string | null;
  activeStop: string | null;
  onSelectStop: (id: string | null) => void;
  onPickTruck: (t: number) => void;
  onSpeed: (s: number) => void;
  onTogglePlay: () => void;
  onGoTo: (n: number) => void;
  onBack: () => void;
  onNext: () => void;
  reducedMotion: boolean;
}) {
  const [view, setView] = useState<"trailer" | "floor">("trailer");
  const [roof, setRoof] = useState(false);
  const [xray, setXray] = useState(false);
  const total = model?.plan.placements.length ?? 0;
  const animate = playing && !reducedMotion;
  const wide = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;

  const lead = model
    ? `${total} boxes, loaded last stop first so each stop's freight is at the door when the truck gets there.`
    : "Packing the trailer";

  return (
    <div className="pb-6">
      <StepHead title={day && day.trucks.length > 1 ? `Load truck ${truck + 1}` : "Load"} lead={lead} onBack={onBack} next="Next: Explain" onNext={model ? onNext : undefined} />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 border border-rule bg-paper-2 p-1.5">
            <Segmented
              label="View"
              value={view}
              onChange={setView}
              options={[
                { id: "trailer", label: "3D trailer" },
                { id: "floor", label: "Warehouse floor" },
              ]}
            />
            <TruckTabs count={day?.trucks.length ?? 1} truck={truck} onPick={onPickTruck} />
            {view === "trailer" ? (
              <div className="flex gap-1.5 sm:ml-auto">
                <Toggle on={!roof} onClick={() => setRoof((v) => !v)}>
                  Hide roof
                </Toggle>
                <Toggle on={xray} onClick={() => setXray((v) => !v)}>
                  X-ray stop
                </Toggle>
              </div>
            ) : null}
          </div>
          <div className="relative h-[52dvh] min-h-[300px] border-x border-rule lg:h-[calc(100dvh-300px)] lg:min-h-[420px]">
            {!model ? (
              <Skeleton className="h-full w-full" label="Packing trailer" />
            ) : view === "trailer" ? (
              <TrailerView model={model} step={step} selectedStop={selectedStop} activeStop={activeStop} roof={roof} xray={xray} />
            ) : (
              <FloorView model={model} step={step} t={animate ? t : 0} moving={animate} selectedStop={selectedStop} onSelect={onSelectStop} />
            )}
          </div>
          <Timeline model={model} step={step} total={total} playing={playing} speed={speed} onSpeed={onSpeed} onTogglePlay={onTogglePlay} onGoTo={onGoTo} />
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          {model ? (
            <>
              <BoxCaption model={model} step={step} reasons={reasons} />
              <Legend key={model.truck} model={model} selectedStop={selectedStop} onSelectStop={onSelectStop} defaultOpen={wide} />
            </>
          ) : (
            <>
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-64 w-full" />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
