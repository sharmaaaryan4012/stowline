export function Skeleton({ className = "", label }: { className?: string; label?: string }) {
  return (
    <div className={`skeleton rounded-sm ${className}`} role={label ? "status" : undefined} aria-label={label}>
      {label ? <span className="sr-only">{label}</span> : null}
    </div>
  );
}
