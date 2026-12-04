"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { cartonLabel, type Model } from "@/lib/model";

const SPEEDS = [1, 4, 16];

function Glyph({ kind }: { kind: "back" | "fwd" | "play" | "pause" | "start" | "end" }) {
  const paths: Record<typeof kind, string> = {
    back: "M11 3v10L4 8zM3 3h1.6v10H3z",
    fwd: "M5 3v10l7-5zM11.4 3H13v10h-1.6z",
    play: "M4 2.5v11l9-5.5z",
    pause: "M4 3h3v10H4zM9 3h3v10H9z",
    start: "M3 3h1.6v10H3zM13 3v10L6 8z",
    end: "M11.4 3H13v10h-1.6zM3 3v10l7-5z",
  };
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d={paths[kind]} fill="currentColor" />
    </svg>
  );
}

export function Timeline({
  model,
  step,
  total,
  playing,
  speed,
  onSpeed,
  onTogglePlay,
  onGoTo,
  tabs,
}: {
  model: Model | null;
  step: number;
  total: number;
  playing: boolean;
  speed: number;
  onSpeed: (s: number) => void;
  onTogglePlay: () => void;
  onGoTo: (n: number) => void;
  /** View tabs, shown in the dock on narrow phones. */
  tabs?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Under 1024 px the timeline is a fixed dock: publish its height so the views fit above it.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty("--dock", getComputedStyle(el).position === "fixed" ? `${el.offsetHeight}px` : "0px");
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    update();
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
      root.style.setProperty("--dock", "0px");
    };
  }, []);

  const disabled = !model;
  const current = model && step > 0 ? model.plan.placements[step - 1] : null;
  const box = current ? model!.boxById.get(current.boxId) : null;
  const base = "flex h-11 w-11 items-center justify-center rounded-sm border disabled:opacity-40 xl:h-10 xl:w-10";
  const btn = `${base} border-rule text-ink hover:bg-paper-2`;

  const nextSpeed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
  const status = (
    <p className="min-w-0 truncate font-mono text-[11px] text-ink-2" aria-live="polite">
      {model ? (
        <>
          <span className="text-ink">
            {String(step).padStart(3, "0")} / {String(total).padStart(3, "0")}
          </span>
          {box && current ? ` · ${box.id} ${cartonLabel(box).toLowerCase()} · stop ${(model.stopIndex.get(current.stopId) ?? 0) + 1}` : " · empty trailer"}
        </>
      ) : (
        "Planning the day"
      )}
    </p>
  );

  return (
    <div
      ref={ref}
      className="dock fixed inset-x-0 bottom-0 z-30 shrink-0 border-t border-rule bg-paper pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] lg:static lg:border lg:p-0"
      role="group"
      aria-label="Load timeline"
    >
      <div className="mx-auto flex max-w-[1760px] flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 sm:px-4 lg:px-3">
        <div className="flex items-center gap-1 lg:gap-1.5">
          <button type="button" className={btn} onClick={() => onGoTo(0)} disabled={disabled || step === 0} aria-label="Go to empty trailer" aria-keyshortcuts="Home">
            <Glyph kind="start" />
          </button>
          <button type="button" className={btn} onClick={() => onGoTo(step - 1)} disabled={disabled || step === 0} aria-label="Step back" aria-keyshortcuts="ArrowLeft">
            <Glyph kind="back" />
          </button>
          <button
            type="button"
            className={`${base} border-accent bg-accent text-paper hover:bg-accent-2`}
            onClick={onTogglePlay}
            disabled={disabled || total === 0}
            aria-label={playing ? "Pause" : step >= total ? "Replay load from empty" : "Play"}
            aria-keyshortcuts="Space"
          >
            <Glyph kind={playing ? "pause" : "play"} />
          </button>
          <button type="button" className={btn} onClick={() => onGoTo(step + 1)} disabled={disabled || step >= total} aria-label="Step forward" aria-keyshortcuts="ArrowRight">
            <Glyph kind="fwd" />
          </button>
          <button type="button" className={btn} onClick={() => onGoTo(total)} disabled={disabled || step >= total} aria-label="Go to fully loaded" aria-keyshortcuts="End">
            <Glyph kind="end" />
          </button>
        </div>

        {/* Narrow phones: one button cycles the speed. */}
        <button
          type="button"
          onClick={() => onSpeed(nextSpeed)}
          className="ml-auto h-11 min-w-11 rounded-sm border border-ink bg-ink px-2 font-mono text-xs text-paper sm:hidden"
          aria-label={`Playback speed ${speed}x, change to ${nextSpeed}x`}
        >
          {speed}x
        </button>

        <label className="order-last flex w-full min-w-0 items-center sm:order-none sm:w-auto sm:min-w-[120px] sm:flex-1">
          <span className="sr-only">Load step</span>
          <input
            type="range"
            min={0}
            max={Math.max(total, 1)}
            value={step}
            disabled={disabled}
            onChange={(e) => onGoTo(Number(e.target.value))}
            className="h-11 w-full min-w-0 flex-1 xl:h-8"
          />
        </label>

        <div className="hidden items-center gap-1 sm:flex" role="radiogroup" aria-label="Playback speed">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={speed === s}
              onClick={() => onSpeed(s)}
              className={`h-11 min-w-11 rounded-sm border px-2 font-mono text-xs xl:h-10 xl:min-w-10 ${speed === s ? "border-ink bg-ink text-paper" : "border-rule text-ink-2 hover:bg-paper-2"}`}
            >
              {s}x
            </button>
          ))}
        </div>

        <div className="order-last w-full min-w-0">{status}</div>
      </div>
      {tabs}
    </div>
  );
}
