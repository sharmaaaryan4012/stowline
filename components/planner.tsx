"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { generateDay } from "@/lib/generate";
import { approximateDispatch } from "@/lib/dispatch";
import { buildModel, type DayModel } from "@/lib/model";
import { TRUCK_COLORS } from "@/lib/palette";
import { randomSeed } from "@/lib/rng";
import type { RoutePlan } from "@/lib/types";

import { FloorView } from "./floor-view";
import { Header } from "./header";
import { Panel, Skeleton } from "./panel";
import { StatsPanel } from "./stats-panel";
import { StepList } from "./step-list";
import { StopList } from "./stop-list";
import { Timeline } from "./timeline";
import { ViewTabs, type View } from "./view-tabs";

const TrailerView = dynamic(() => import("./trailer-view").then((m) => m.TrailerView), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" label="Loading 3D trailer" />,
});
const RouteMap = dynamic(() => import("./route-map").then((m) => m.RouteMap), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" label="Loading map" />,
});

function useMedia(query: string, fallback = false): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => fallback,
  );
}

/** Panel ids used by the menu to scroll to a view on the multi-column layouts. */
const VIEW_ANCHOR: Record<View, string> = { trailer: "trailer", floor: "floor", load: "plan", route: "route" };

/** Milliseconds one box takes to travel from its lane into the trailer at 1x. */
const STEP_MS = 900;

export function Planner({ initialSeed, initialStep, initialTruck = 0 }: { initialSeed: number; initialStep: number | null; initialTruck?: number }) {
  const [seed, setSeed] = useState(initialSeed);
  const [dayModel, setDayModel] = useState<DayModel | null>(null);
  const [truck, setTruck] = useState(initialTruck);
  const pendingTruck = useRef<number>(initialTruck);
  const model = dayModel ? (dayModel.trucks[truck] ?? dayModel.trucks[0]) : null;
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [t, setT] = useState(0);
  const [selectedStop, setSelectedStop] = useState<string | null>(null);
  const [view, setView] = useState<View>("trailer");
  const [roof, setRoof] = useState(false);
  const [xray, setXray] = useState(false);
  const reducedMotion = useMedia("(prefers-reduced-motion: reduce)");
  const pendingStep = useRef<number | null>(initialStep);

  // Generate the day, fetch its route, pack the trailer.
  useEffect(() => {
    let cancelled = false;
    const day = generateDay(seed);
    const finish = (route: RoutePlan) => {
      if (cancelled) return;
      const m = buildModel(day, route);
      const tk = Math.min(pendingTruck.current, m.trucks.length - 1);
      pendingTruck.current = 0;
      const n = m.trucks[tk].plan.placements.length;
      const wanted = pendingStep.current;
      pendingStep.current = null;
      setDayModel(m);
      setTruck(tk);
      setStep(wanted == null ? n : Math.min(Math.max(0, wanted), n));
      setT(0);
    };
    fetch(`/api/route?day=${seed}`)
      .then((r) => (r.ok ? (r.json() as Promise<RoutePlan>) : Promise.reject(new Error(String(r.status)))))
      .then(finish)
      .catch(() => finish(approximateDispatch(day, "Approximate route (routing service unavailable)")));
    return () => {
      cancelled = true;
    };
  }, [seed]);

  const total = model?.plan.placements.length ?? 0;

  // Playback clock: advance t; each time it passes 1 a box lands.
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);
  useEffect(() => {
    if (!playing || !model) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number) => {
      acc += ((now - last) * speed) / STEP_MS;
      last = now;
      if (acc >= 1) {
        const advance = Math.floor(acc);
        acc -= advance;
        const next = Math.min(total, stepRef.current + advance);
        setStep(next);
        if (next >= total) {
          setPlaying(false);
          setT(0);
          return;
        }
      }
      setT(acc);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, model, total]);

  // Keep the URL shareable: day + step (written when paused).
  useEffect(() => {
    if (playing || !model) return;
    const id = window.setTimeout(() => {
      const url = new URL(window.location.href);
      url.searchParams.set("day", String(seed));
      url.searchParams.set("step", String(step));
      if (truck > 0) url.searchParams.set("truck", String(truck + 1));
      else url.searchParams.delete("truck");
      window.history.replaceState(null, "", `${url.pathname}?${url.searchParams.toString()}`);
    }, 250);
    return () => window.clearTimeout(id);
  }, [seed, step, playing, model, truck]);

  const goTo = useCallback(
    (n: number) => {
      setPlaying(false);
      setT(0);
      setStep(Math.min(Math.max(0, n), total));
    },
    [total],
  );

  const togglePlay = useCallback(() => {
    if (playing) {
      setPlaying(false);
      setT(0);
      return;
    }
    if (step >= total) setStep(0);
    setPlaying(true);
  }, [playing, step, total]);

  const loadDay = useCallback((next: number) => {
    setPlaying(false);
    setDayModel(null);
    setSelectedStop(null);
    setT(0);
    pendingStep.current = null;
    setSeed(next);
  }, []);

  const pickTruck = useCallback(
    (t: number) => {
      if (!dayModel || t === truck || !dayModel.trucks[t]) return;
      setPlaying(false);
      setT(0);
      setTruck(t);
      setStep(dayModel.trucks[t].plan.placements.length);
    },
    [dayModel, truck],
  );

  const onSelectStop = useCallback(
    (id: string | null) => {
      // Selecting a stop on the other truck brings that truck into view.
      const t = id && dayModel ? dayModel.truckOf.get(id) : undefined;
      if (t != null && t !== truck) pickTruck(t);
      setSelectedStop((cur) => (cur === id ? null : id));
    },
    [dayModel, truck, pickTruck],
  );

  const pickView = useCallback((v: View) => {
    setView(v);
    if (window.matchMedia("(min-width: 1024px)").matches) {
      document.getElementById(VIEW_ANCHOR[v])?.scrollIntoView({ block: "start" });
    } else {
      window.scrollTo({ top: 0 });
    }
  }, []);

  // Keyboard: Space plays or pauses, arrows step, Home / End jump. Ignored while typing or on a control that uses the key.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!model || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) return;
      if (e.key === " " && (tag === "BUTTON" || el?.getAttribute("role") === "button")) return;
      if (e.key === " " || e.key === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goTo(step + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goTo(step - 1);
      } else if (e.key === "Home") {
        e.preventDefault();
        goTo(0);
      } else if (e.key === "End") {
        e.preventDefault();
        goTo(total);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [model, step, total, togglePlay, goTo]);

  // Stop whose freight is moving right now (or was loaded last), for x-ray.
  const activeStop = useMemo(() => {
    if (!model) return null;
    const p = model.plan.placements[playing ? Math.min(step, total - 1) : step - 1];
    return p?.stopId ?? null;
  }, [model, step, playing, total]);

  // Under 1024 px one view fills the screen; from 1024 every panel is shown.
  const show = (v: View | View[]) => ((Array.isArray(v) ? v : [v]).includes(view) ? "" : "max-lg:hidden");
  const animate = playing && !reducedMotion;

  const toggleBtn = (on: boolean) =>
    `tap h-7 rounded-sm border px-2 font-mono text-[10.5px] uppercase tracking-[0.06em] ${on ? "border-ink bg-ink text-paper" : "border-rule bg-paper text-ink-2 hover:bg-paper-3"}`;
  const truckTabs =
    dayModel && dayModel.trucks.length > 1 ? (
      <div role="group" aria-label="Truck" className="flex gap-1.5">
        {dayModel.trucks.map((m) => (
          <button key={m.truck} type="button" aria-pressed={truck === m.truck} onClick={() => pickTruck(m.truck)} className={`${toggleBtn(truck === m.truck)} inline-flex items-center gap-1.5`}>
            <span className="h-0.5 w-3" style={{ background: truck === m.truck ? "currentColor" : TRUCK_COLORS[m.truck] }} aria-hidden="true" />
            Trailer {m.truck + 1}
          </button>
        ))}
      </div>
    ) : null;
  const trailerActions = (
    <div className="flex flex-wrap justify-end gap-1.5">
      {truckTabs}
      <button type="button" aria-pressed={!roof} onClick={() => setRoof((v) => !v)} className={toggleBtn(!roof)}>
        Hide roof
      </button>
      <button type="button" aria-pressed={xray} onClick={() => setXray((v) => !v)} className={toggleBtn(xray)}>
        X-ray stop
      </button>
    </div>
  );

  return (
    <>
      <Header
        key={seed}
        seed={seed}
        onNewDay={() => loadDay(randomSeed())}
        onGoToDay={loadDay}
        onPickView={pickView}
        tabs={<ViewTabs view={view} onChange={pickView} className="hidden min-w-0 max-w-[360px] flex-1 sm:grid lg:hidden" />}
      />
      <main id="main" className="planner mx-auto w-full max-w-[1760px] px-3 pb-[calc(var(--dock)+12px)] pt-3 sm:px-4 lg:pb-4">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_340px] xl:h-[calc(100vh-85px)] xl:grid-cols-[320px_minmax(0,1fr)_340px] xl:grid-rows-[minmax(0,1fr)]">
          {/* Trailer, timeline, floor */}
          <div
            id={view === "trailer" ? "view-trailer" : "view-floor"}
            role="tabpanel"
            aria-labelledby={`tab-${view === "floor" ? "floor" : "trailer"}`}
            className={`flex ${view === "trailer" || view === "floor" ? "" : "max-lg:contents"} compact-fill min-h-0 min-w-0 flex-col gap-3 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:flex xl:col-start-2 xl:row-span-1 xl:h-full`}
          >
            <Panel
              id="trailer"
              title="Trailer"
              actions={model ? trailerActions : null}
              className={`${show("trailer")} min-h-0 flex-1 lg:h-[min(560px,62vh)] lg:flex-none xl:h-auto xl:min-h-0 xl:flex-[1.15]`}
              bodyClassName="relative h-full"
            >
              {model ? (
                <TrailerView model={model} step={step} selectedStop={selectedStop} activeStop={activeStop} roof={roof} xray={xray} />
              ) : (
                <Skeleton className="h-full w-full" label="Packing trailer" />
              )}
            </Panel>
            <Timeline
              model={model}
              step={step}
              total={total}
              playing={playing}
              speed={speed}
              onSpeed={setSpeed}
              onTogglePlay={togglePlay}
              onGoTo={goTo}
              tabs={<ViewTabs view={view} onChange={pickView} className="border-x-0 border-b-0 sm:hidden" />}
            />
            <Panel
              id="floor"
              title="Warehouse floor"
              actions={truckTabs}
              className={`${show("floor")} min-h-0 flex-1 lg:h-[440px] lg:flex-none xl:h-auto xl:min-h-0 xl:flex-1`}
              bodyClassName="relative h-full"
            >
              {model ? (
                <FloorView model={model} step={step} t={animate ? t : 0} moving={animate} selectedStop={selectedStop} onSelect={onSelectStop} />
              ) : (
                <Skeleton className="h-full w-full" label="Laying out staging lanes" />
              )}
            </Panel>
          </div>

          {/* Load plan and sequence */}
          <div
            id="view-load"
            role="tabpanel"
            aria-labelledby="tab-load"
            className={`flex ${show("load")} compact-fill min-h-0 min-w-0 flex-col gap-3 sm:flex-row lg:col-start-2 lg:row-start-1 lg:flex lg:flex-col xl:col-start-3 xl:h-full`}
          >
            <Panel id="plan" title="Load plan" className="max-h-[48%] shrink-0 overflow-y-auto sm:max-h-none sm:w-[320px] sm:shrink-0 lg:w-auto lg:overflow-visible">
              {model ? <StatsPanel model={model} step={step} /> : <div className="grid grid-cols-2 gap-2 p-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>}
            </Panel>
            <Panel id="sequence" title="Load sequence" className="flex min-h-0 min-w-0 flex-1 flex-col lg:h-[440px] lg:flex-none xl:h-auto xl:flex-1" bodyClassName="flex flex-col">
              {model ? (
                <StepList model={model} step={step} playing={playing} onGoTo={goTo} selectedStop={selectedStop} />
              ) : (
                <div className="space-y-1.5 p-3">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
              )}
            </Panel>
          </div>

          {/* Route and map */}
          <div
            id="view-route"
            role="tabpanel"
            aria-labelledby="tab-route"
            className={`flex ${show("route")} compact-fill min-h-0 min-w-0 flex-col gap-3 sm:flex-row lg:col-start-2 lg:row-start-2 lg:flex lg:flex-col xl:col-start-1 xl:row-start-1 xl:h-full`}
          >
            <Panel id="route" title="Route" className="flex min-h-0 flex-col max-sm:flex-[1.1] sm:w-[320px] sm:shrink-0 lg:w-auto lg:max-h-[460px] xl:max-h-none xl:flex-1" bodyClassName="flex flex-col">
              {model ? (
                <StopList day={dayModel!} truck={truck} selectedStop={selectedStop} onSelect={onSelectStop} onPickTruck={pickTruck} />
              ) : (
                <div className="space-y-2 p-3">
                  {Array.from({ length: 7 }, (_, i) => (
                    <Skeleton key={i} className="h-11 w-full" />
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="Map" className="min-h-0 min-w-0 flex-1 lg:h-[320px] lg:flex-none xl:h-[300px] xl:flex-none" bodyClassName="relative h-full">
              {model ? (
                <RouteMap model={dayModel!} truck={truck} selectedStop={selectedStop} onSelect={onSelectStop} />
              ) : (
                <Skeleton className="h-full w-full" label="Planning route" />
              )}
            </Panel>
          </div>
        </div>
      </main>
    </>
  );
}
