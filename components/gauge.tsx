import { pct } from "@/lib/model";

/**
 * A horizontal measure of demand against one trailer. The bar runs to 100% of one trailer (or
 * further when the day needs more). The planned limit and, past it, one full trailer are marked
 * on the bar itself.
 */
export function Gauge({ label, value, plan, detail }: { label: string; value: number; plan: number; detail: string }) {
  const max = Math.max(1, Math.ceil(value * 10) / 10);
  const over = value > plan;
  const at = (v: number) => `${(Math.min(v, max) / max) * 100}%`;
  const mark = (v: number, text: string, tone: string, below = false) => (
    <div className="absolute top-0 h-full" style={{ left: at(v) }} aria-hidden="true">
      <div className={`absolute -top-0.5 bottom-[-2px] w-px ${tone}`} />
      <span className={`absolute -translate-x-1/2 whitespace-nowrap text-[11px] text-ink-3 ${below ? "top-[16px]" : "-top-[18px]"}`}>{text}</span>
    </div>
  );
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-sm font-medium text-ink">{label}</p>
        <p className={`font-mono text-sm ${over ? "text-warn" : "text-ink"}`}>{pct(value)} of one trailer</p>
      </div>
      <div className="relative mt-6" role="img" aria-label={`${label}: ${pct(value)} of one trailer, planned to ${pct(plan)}`}>
        <div className="relative h-3 border border-rule bg-paper-2">
          <div className={`absolute inset-y-0 left-0 ${over ? "bg-warn" : "bg-ok"}`} style={{ width: at(value) }} />
        </div>
        {mark(plan, `plan ${pct(plan)}`, "bg-ink")}
        {max > 1 ? mark(1, "full trailer", "bg-ink-3", true) : null}
      </div>
      <p className={`text-xs text-ink-3 ${max > 1 ? "mt-5" : "mt-1"}`}>{detail}</p>
    </div>
  );
}
