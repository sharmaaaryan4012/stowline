import { pct } from "@/lib/model";

/**
 * A horizontal measure of demand against one trailer. The bar runs to 100% of one trailer (or
 * further when the day needs more), with a tick at the share a trailer is planned to.
 */
export function Gauge({ label, value, plan, detail }: { label: string; value: number; plan: number; detail: string }) {
  const max = Math.max(1, Math.ceil(value * 10) / 10);
  const over = value > plan;
  const at = (v: number) => `${(Math.min(v, max) / max) * 100}%`;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-sm text-ink">{label}</p>
        <p className={`font-mono text-sm ${over ? "text-warn" : "text-ink"}`}>{pct(value)} of one trailer</p>
      </div>
      <div className="relative mt-1.5 h-3 border border-rule bg-paper-2" role="img" aria-label={`${label}: ${pct(value)} of one trailer, planned to ${pct(plan)}`}>
        <div className={`absolute inset-y-0 left-0 ${over ? "bg-warn" : "bg-ok"}`} style={{ width: at(value) }} />
        <div className="absolute -inset-y-1 w-px bg-ink" style={{ left: at(plan) }} aria-hidden="true" />
        {max > 1 ? <div className="absolute -inset-y-1 w-px bg-ink-3" style={{ left: at(1) }} aria-hidden="true" /> : null}
      </div>
      <p className="mt-1 text-xs text-ink-3">
        {detail}. Tick: planned limit, {pct(plan)}
        {max > 1 ? "; grey tick: one full trailer" : ""}
      </p>
    </div>
  );
}
