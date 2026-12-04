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
          label="Trailer 2"
          value={plan.overflow.length ? `${plan.overflow.length} boxes` : "None"}
          sub={plan.overflow.length ? `${kg(overflowKg)} overflow` : "everything fits"}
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
              : "None. The whole order fits on one trailer."}
        </span>
      </p>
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
