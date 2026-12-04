"use client";

export type View = "trailer" | "floor" | "load" | "route";

export const VIEWS: Array<{ id: View; label: string }> = [
  { id: "trailer", label: "Trailer" },
  { id: "floor", label: "Floor" },
  { id: "load", label: "Load" },
  { id: "route", label: "Route" },
];

/** Segmented control for the one-view-at-a-time layout under 1024 px. */
export function ViewTabs({ view, onChange, className = "" }: { view: View; onChange: (v: View) => void; className?: string }) {
  return (
    <div role="tablist" aria-label="View" className={`grid grid-cols-4 border border-rule ${className}`}>
      {VIEWS.map((v, i) => {
        const on = v.id === view;
        return (
          <button
            key={v.id}
            type="button"
            role="tab"
            id={`tab-${v.id}`}
            aria-selected={on}
            aria-controls={`view-${v.id}`}
            onClick={() => onChange(v.id)}
            className={`h-11 min-w-0 px-2 text-sm ${i > 0 ? "border-l border-rule" : ""} ${on ? "bg-ink font-medium text-paper" : "bg-paper text-ink-2 hover:bg-paper-2"}`}
          >
            {v.label}
          </button>
        );
      })}
    </div>
  );
}
