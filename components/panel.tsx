import type { ReactNode } from "react";

export function Panel({
  id,
  title,
  actions,
  children,
  className = "",
  bodyClassName = "",
}: {
  id?: string;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section id={id} aria-label={title} className={`scroll-mt-16 flex flex-col border border-rule bg-paper ${className}`}>
      <div className="flex min-h-9 shrink-0 items-center justify-between gap-2 border-b border-rule bg-paper-2 px-3 py-1">
        <h2 className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-2">{title}</h2>
        {actions}
      </div>
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function Skeleton({ className = "", label }: { className?: string; label?: string }) {
  return (
    <div className={`skeleton rounded-sm ${className}`} role={label ? "status" : undefined} aria-label={label}>
      {label ? <span className="sr-only">{label}</span> : null}
    </div>
  );
}
