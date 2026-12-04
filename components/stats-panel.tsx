"use client";

import { memo } from "react";

import { ftIn, kg, lb, pct, type Model } from "@/lib/model";

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "warn" | "ok" }) {
  return (
    <div className="min-w-0 border-rule px-3 py-2.5">
      <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-3">{label}</dt>
      <dd className={`mt-0.5 font-mono text-[17px] leading-tight ${tone === "warn" ? "text-warn" : "text-ink"}`}>{value}</dd>
      {sub ? <dd className="mt-0.5 truncate text-[11px] text-ink-3">{sub}</dd> : null}
    </div>
  );
}

/** How the load is held in place: airbags in the gaps, a load bar at the doors and after each stop. */
function Securing({ model }: { model: Model }) {
  const { airbags, loadBars, wideGaps } = model.plan.securement;
  const door = loadBars.find((b) => b.afterStopId === null);
  const stopBars = loadBars.filter((b) => b.afterStopId !== null);
  return (
    <div className="border-b border-rule px-3 py-2 text-xs text-ink-2">
      <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-3">How the load is secured</p>
      <p className="mt-1">
        Freight is loaded in walls, tight to the sidewalls and to each other.{" "}
        {airbags.length ? `${airbags.length} airbag${airbags.length === 1 ? "" : "s"} fill the gaps of 3 to 18 in. ` : "No gap needs an airbag. "}
        {door ? `A load bar goes across the open face at ${ftIn(door.x)} from the nose` : ""}
        {stopBars.length ? `; after ${stopBars.length === 1 ? "one stop" : `${stopBars.length} of the stops`} the driver moves it up to the new face so the rest stays braced.` : door ? "." : ""}
        {wideGaps ? ` ${wideGaps} box face${wideGaps === 1 ? "" : "s"} border a gap wider than 18 in, which takes void fill or blocking.` : ""}
      </p>
      <p className="mt-1 text-ink-3">
        FMCSA cargo securement rules (49 CFR 393.100 to 393.136) require that cargo cannot shift in a way that hurts the truck&apos;s stability.
        In a closed trailer that can be met by freight touching the walls or each other, and by dunnage bags and shoring bars that hold
        it against 0.8 g of braking and 0.5 g sideways (393.102, 393.106(b)). No cargo net is drawn: in a closed van the walls, bags and load bars do that job.
      </p>
    </div>
  );
}

export const StatsPanel = memo(function StatsPanel({ model, step }: { model: Model; step: number }) {
  const { plan } = model;
  const t = plan.trailer;
  const loaded = plan.placements.slice(0, step);
  const loadedKg = loaded.reduce((s, p) => s + p.weight, 0);
  const overflowKg = plan.overflow.reduce((s, o) => s + (model.boxById.get(o.boxId)?.weight ?? 0), 0);

  return (
    <div>
      <dl className="grid grid-cols-2 divide-x divide-y divide-rule border-b border-rule [&>*:nth-child(2n+1)]:border-l-0">
        <Stat label="Cube used" value={pct(plan.volumeUtil)} sub={`of ${t.length} x ${t.width} x ${t.height} in`} />
        <Stat label="Payload" value={pct(plan.weightUtil)} sub={`${kg(plan.totalWeightKg)} · ${lb(plan.totalWeightKg)}`} />
        <Stat
          label="Centre of gravity"
          value={ftIn(plan.cogX)}
          sub={`from nose · ${pct(plan.cogFraction)} of length${plan.cogInBand ? ", in band" : ", outside band"}`}
          tone={plan.cogInBand ? undefined : "warn"}
        />
        <Stat label="Axle split" value={`${pct(1 - plan.tandemShare)} / ${pct(plan.tandemShare)}`} sub="kingpin / trailer tandems" />
        <Stat label="Loaded" value={`${step} / ${plan.placements.length}`} sub={`${kg(loadedKg)} on board`} />
        <Stat
          label="Left at the dock"
          value={plan.overflow.length ? `${plan.overflow.length} boxes` : "None"}
          sub={plan.overflow.length ? `${kg(overflowKg)} for a later truck` : "everything is on"}
          tone={plan.overflow.length ? "warn" : undefined}
        />
      </dl>
      <p className="flex items-baseline gap-2 border-b border-rule px-3 py-2 text-xs text-ink-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-3">Binding limit</span>
        <span>
          {plan.binding === "payload"
            ? `Payload. Weight ran out at ${pct(plan.weightUtil)} with ${pct(plan.volumeUtil)} of the cube used.`
            : plan.binding === "space"
              ? `Cube. No reachable slot was left at ${pct(plan.volumeUtil)} of the cube and ${pct(plan.weightUtil)} of payload.`
              : model.truckCount > 1
                ? `None. This truck's stops fit; the day was split across ${model.truckCount} trucks.`
                : "None. The whole order fits on one trailer."}
        </span>
      </p>
      <Securing model={model} />
      {plan.shiftIn > 0 ? (
        <p className="px-3 py-2 text-xs text-ink-2">
          Load set {ftIn(plan.shiftIn)} back from the nose to bring the centre of gravity into the {pct(t.cogBand[0])} to {pct(t.cogBand[1])} band. Brace the void at the nose.
        </p>
      ) : (
        <p className="px-3 py-2 text-xs text-ink-3">
          Target band for the centre of gravity: {pct(t.cogBand[0])} to {pct(t.cogBand[1])} of length from the nose.
        </p>
      )}
    </div>
  );
});
