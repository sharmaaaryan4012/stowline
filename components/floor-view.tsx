"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";

import type { Model } from "@/lib/model";
import { ACCENT, stopColor } from "@/lib/palette";

import { along, computeFloorLayout, type FloorLayout, type Orientation } from "./floor-layout";

const MONO = "var(--font-plex-mono), ui-monospace, monospace";

function useOrientation(ref: React.RefObject<HTMLDivElement | null>): Orientation {
  const [o, setO] = useState<Orientation>("landscape");
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Pick the drawing that fits the panel's shape: tall panels get the portrait floor, wide ones the landscape floor.
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width === 0) return;
      setO(height > 0 ? (width / height < 1.15 ? "portrait" : "landscape") : width < 640 ? "portrait" : "landscape");
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return o;
}

/** Lanes, waiting boxes, dock and the trailer footprint. Re-renders per step, not per frame. */
const StaticFloor = memo(function StaticFloor({
  model,
  layout,
  step,
  moving,
  selectedStop,
  onSelect,
}: {
  model: Model;
  layout: FloorLayout;
  step: number;
  moving: boolean;
  selectedStop: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { plan } = model;
  const loaded = useMemo(() => new Set(plan.placements.slice(0, step + (moving ? 1 : 0)).map((p) => p.boxId)), [plan, step, moving]);
  const onBoard = useMemo(
    () =>
      plan.placements
        .slice(0, step)
        .map((p, i) => ({ p, i }))
        .sort((a, b) => a.p.z - b.p.z || a.i - b.i),
    [plan, step],
  );
  const portrait = layout.orientation === "portrait";
  const f = layout.font;
  const tr = layout.trailer;
  const stopLabels = useMemo(() => {
    // Centre of each stop's freight along the trailer, by footprint, in drawing units.
    const acc = new Map<string, { sum: number; area: number }>();
    for (const p of plan.placements) {
      const r = layout.placementRect(p);
      const c = portrait ? r.y + r.h / 2 : r.x + r.w / 2;
      const a = p.l * p.w;
      const e = acc.get(p.stopId) ?? { sum: 0, area: 0 };
      e.sum += c * a;
      e.area += a;
      acc.set(p.stopId, e);
    }
    const labels = [...acc].map(([stopId, e]) => ({ stopId, si: model.stopIndex.get(stopId) ?? 0, at: e.sum / e.area })).sort((a, b) => a.at - b.at);
    const gap = f * 1.1;
    for (let i = 1; i < labels.length; i++) labels[i].at = Math.max(labels[i].at, labels[i - 1].at + gap);
    return labels;
  }, [plan, layout, portrait, model.stopIndex, f]);

  return (
    <g>
      <rect x={0} y={0} width={layout.vbW} height={layout.vbH} fill="var(--paper-2)" />

      {/* Staging lanes */}
      {layout.lanes.map((lane) => {
        const dim = selectedStop && selectedStop !== lane.stopId;
        const color = stopColor(lane.index);
        return (
          <g
            key={lane.stopId}
            opacity={dim ? 0.35 : 1}
            role="button"
            tabIndex={0}
            aria-label={`Staging lane for stop ${lane.index + 1}`}
            aria-pressed={selectedStop === lane.stopId}
            onClick={() => onSelect(lane.stopId)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(lane.stopId))}
            style={{ cursor: "pointer", outline: "none" }}
          >
            <rect x={lane.x} y={lane.y} width={lane.w} height={lane.h} fill="var(--paper)" stroke={selectedStop === lane.stopId ? ACCENT : "var(--rule)"} strokeWidth={selectedStop === lane.stopId ? 2 : 1} />
            {portrait ? (
              <>
                <rect x={lane.labelX - 10} y={lane.labelY - 13} width={20} height={18} fill={color} />
                <text x={lane.labelX} y={lane.labelY} fontSize={f - 2} fontFamily={MONO} fill="var(--paper)" textAnchor="middle">
                  {lane.label}
                </text>
              </>
            ) : (
              <>
                <rect x={lane.labelX} y={lane.labelY - 9} width={10} height={10} fill={color} />
                <text x={lane.labelX + 16} y={lane.labelY} fontSize={f - 1} fontFamily={MONO} fill="var(--ink-2)">
                  {lane.label}
                  {lane.overflow ? `  ·  ${lane.overflow} held for trailer 2` : ""}
                </text>
              </>
            )}
          </g>
        );
      })}

      {/* Boxes still waiting in their lanes */}
      {model.day.boxes.map((b) => {
        if (loaded.has(b.id)) return null;
        const r = layout.laneBox.get(b.id);
        if (!r) return null;
        const si = model.stopIndex.get(b.stopId) ?? 0;
        const over = model.overflowIds.has(b.id);
        const dim = selectedStop && selectedStop !== b.stopId;
        return (
          <rect
            key={b.id}
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            fill={over ? "url(#hatch)" : stopColor(si)}
            stroke={over ? stopColor(si) : b.fragile || b.highValue ? "var(--ink)" : "none"}
            strokeWidth={over ? 1 : 0.8}
            strokeDasharray={b.fragile ? "2 1.5" : undefined}
            opacity={dim ? 0.3 : over ? 0.9 : 0.88}
            pointerEvents="none"
          />
        );
      })}

      {/* Dock wall and door */}
      {layout.wall.map(([x1, y1, x2, y2], i) => (
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--ink)" strokeWidth={4} />
      ))}
      <text
        x={portrait ? layout.door.x : layout.door.x - 8}
        y={portrait ? layout.door.y - 10 : layout.door.y - 60}
        fontSize={f - 2}
        fontFamily={MONO}
        fill="var(--ink-3)"
        textAnchor={portrait ? "middle" : "end"}
      >
        DOCK DOOR
      </text>

      {/* Trailer, top down */}
      <rect x={tr.x} y={tr.y} width={tr.w} height={tr.h} fill="var(--paper)" stroke="var(--ink)" strokeWidth={1.5} />
      {/* Stop numbers along the trailer, at the middle of each stop's freight. Stops can share a
          slice of the trailer (their boundary is a staircase), so labels are nudged apart. */}
      {stopLabels.map(({ stopId, si, at }) => (
        <text
          key={stopId}
          x={portrait ? tr.x + tr.w + 8 : at}
          y={portrait ? at + 4 : tr.y - 6}
          fontSize={portrait ? f - 3 : f - 2}
          fontFamily={MONO}
          fill={stopColor(si)}
          textAnchor={portrait ? "start" : "middle"}
        >
          {si + 1}
        </text>
      ))}
      {onBoard.map(({ p, i }) => {
        const r = layout.placementRect(p);
        const si = model.stopIndex.get(p.stopId) ?? 0;
        const current = i === step - 1;
        const dim = selectedStop && selectedStop !== p.stopId;
        return (
          <rect
            key={p.boxId}
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            fill={stopColor(si)}
            stroke={current ? ACCENT : "var(--paper)"}
            strokeWidth={current ? 2 : 0.5}
            opacity={dim ? 0.25 : 0.55 + Math.min(0.45, (p.z + p.h) / 240)}
          />
        );
      })}
      <text
        x={portrait ? tr.x - 8 : tr.x}
        y={portrait ? tr.y + 12 : tr.y + tr.h + 18}
        fontSize={f - 2}
        fontFamily={MONO}
        fill="var(--ink-3)"
        textAnchor={portrait ? "end" : "start"}
      >
        DOOR
      </text>
      <text
        x={portrait ? tr.x - 8 : tr.x + tr.w}
        y={portrait ? tr.y + tr.h : tr.y + tr.h + 18}
        fontSize={f - 2}
        fontFamily={MONO}
        fill="var(--ink-3)"
        textAnchor="end"
      >
        NOSE
      </text>
      {!portrait ? (
        <text x={tr.x} y={tr.y + tr.h + 36} fontSize={f - 2} fontFamily={MONO} fill="var(--ink-3)">
          53 FT DRY VAN · TOP VIEW · DARKER = TALLER STACK
        </text>
      ) : null}
    </g>
  );
});

function Loader({ x, y, carrying }: { x: number; y: number; carrying: string | null }) {
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none">
      <rect x={-13} y={-10} width={26} height={20} fill="var(--ink)" />
      <rect x={-9} y={-6} width={10} height={12} fill="var(--paper-3)" />
      <line x1={13} y1={-6} x2={20} y2={-6} stroke="var(--ink)" strokeWidth={2} />
      <line x1={13} y1={6} x2={20} y2={6} stroke="var(--ink)" strokeWidth={2} />
      {carrying ? <rect x={-6} y={-7} width={14} height={14} fill={carrying} stroke="var(--paper)" strokeWidth={1} /> : null}
    </g>
  );
}

function Robot({ x, y, carrying }: { x: number; y: number; carrying: string | null }) {
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none">
      <rect x={-7} y={-7} width={14} height={14} fill="var(--paper)" stroke={ACCENT} strokeWidth={2} />
      {carrying ? <rect x={-4} y={-4} width={8} height={8} fill={carrying} /> : null}
    </g>
  );
}

export const FloorView = memo(function FloorView({
  model,
  step,
  t,
  moving,
  selectedStop,
  onSelect,
}: {
  model: Model;
  step: number;
  t: number;
  moving: boolean;
  selectedStop: string | null;
  onSelect: (id: string | null) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const orientation = useOrientation(wrap);
  const layout = useMemo(() => computeFloorLayout(model, orientation), [model, orientation]);

  // Moving parts: the lift carries box `step` from its lane to the door, then the robot sets it.
  const next = moving ? model.plan.placements[step] : undefined;
  let loader: { x: number; y: number; c: string | null } = { ...layout.loaderHome, c: null };
  let robot: { x: number; y: number; c: string | null } = {
    x: layout.orientation === "portrait" ? layout.door.x : layout.door.x + 22,
    y: layout.orientation === "portrait" ? layout.door.y + 24 : layout.door.y,
    c: null,
  };
  if (next) {
    const from = layout.laneBox.get(next.boxId);
    if (from) {
      const color = stopColor(model.stopIndex.get(next.stopId) ?? 0);
      const paths = layout.paths(from, layout.placementRect(next));
      const split = 0.6;
      if (t < split) {
        const [x, y] = along(paths.loader, t / split);
        loader = { x, y, c: color };
      } else {
        const [lx, ly] = paths.loader[paths.loader.length - 1];
        loader = { x: lx - (layout.orientation === "portrait" ? 0 : 26), y: ly - (layout.orientation === "portrait" ? 26 : 0), c: null };
        const [x, y] = along(paths.robot, (t - split) / (1 - split));
        robot = { x, y, c: color };
      }
    }
  }

  return (
    <div ref={wrap} className="h-full w-full">
      <svg
        viewBox={`0 0 ${layout.vbW} ${layout.vbH}`}
        className="block h-full w-full"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Warehouse floor, top view: staging lanes per stop, dock door, and the trailer filling in load order"
      >
        <defs>
          <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="5" height="5" fill="var(--paper)" />
            <line x1="0" y1="0" x2="0" y2="5" stroke="var(--ink-3)" strokeWidth="1.2" />
          </pattern>
        </defs>
        <StaticFloor model={model} layout={layout} step={step} moving={moving} selectedStop={selectedStop} onSelect={onSelect} />
        <Robot x={robot.x} y={robot.y} carrying={robot.c} />
        <Loader x={loader.x} y={loader.y} carrying={loader.c} />
      </svg>
    </div>
  );
});
