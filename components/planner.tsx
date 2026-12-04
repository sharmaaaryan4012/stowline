"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { generateDay } from "@/lib/generate";
import { buildModel, type Model } from "@/lib/model";
import { randomSeed } from "@/lib/rng";
import { approximateRoute } from "@/lib/route/fallback";
import type { RoutePlan } from "@/lib/types";

import { FloorView } from "./floor-view";
import { Header } from "./header";
import { Panel, Skeleton } from "./panel";
import { StatsPanel } from "./stats-panel";
import { StepList } from "./step-list";
import { StopList } from "./stop-list";
import { Timeline } from "./timeline";

const TrailerView = dynamic(() => import("./trailer-view").then((m) => m.TrailerView), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" label="Loading 3D trailer" />,
});
const RouteMap = dynamic(() => import("./route-map").then((m) => m.RouteMap), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" label="Loading map" />,
});

/** Milliseconds one box takes to travel from its lane into the trailer at 1x. */
const STEP_MS = 900;

export function Planner({ initialSeed, initialStep }: { initialSeed: number; initialStep: number | null }) {
  const [seed, setSeed] = useState(initialSeed);
  const [model, setModel] = useState<Model | null>(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [t, setT] = useState(0);
  const [selectedStop, setSelectedStop] = useState<string | null>(null);
  const pendingStep = useRef<number | null>(initialStep);

  // Generate the day, fetch its route, pack the trailer.
  useEffect(() => {
    let cancelled = false;
    const day = generateDay(seed);
    const finish = (route: RoutePlan) => {
      if (cancelled) return;
      const m = buildModel(day, route);
      const n = m.plan.placements.length;
      const wanted = pendingStep.current;
      pendingStep.current = null;
      setModel(m);
      setStep(wanted == null ? n : Math.min(Math.max(0, wanted), n));
      setT(0);
    };
    fetch(`/api/route?day=${seed}`)
      .then((r) => (r.ok ? (r.json() as Promise<RoutePlan>) : Promise.reject(new Error(String(r.status)))))
      .then(finish)
      .catch(() => finish(approximateRoute(day.depot, day.stops, "Approximate route (routing service unavailable)")));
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
      window.history.replaceState(null, "", `${url.pathname}?${url.searchParams.toString()}`);
    }, 250);
    return () => window.clearTimeout(id);
  }, [seed, step, playing, model]);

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
    setModel(null);
    setSelectedStop(null);
    setT(0);
    pendingStep.current = null;
    setSeed(next);
  }, []);

  const onSelectStop = useCallback((id: string | null) => setSelectedStop((cur) => (cur === id ? null : id)), []);

  // Stop whose freight is moving right now (or was loaded last), for x-ray.
  const activeStop = useMemo(() => {
    if (!model) return null;
    const p = model.plan.placements[playing ? Math.min(step, total - 1) : step - 1];
    return p?.stopId ?? null;
  }, [model, step, playing, total]);

  return (
    <>
      <Header key={seed} seed={seed} onNewDay={() => loadDay(randomSeed())} onGoToDay={loadDay} />
      <main id="main" className="mx-auto w-full max-w-[1760px] px-3 pb-24 pt-3 sm:px-4 xl:pb-4">
        <div className="grid grid-cols-1 gap-3 xl:h-[calc(100vh-85px)] xl:grid-cols-[320px_minmax(0,1fr)_340px] xl:grid-rows-[minmax(0,1fr)]">
          {/* Left: route */}
          <div className="order-3 flex min-h-0 min-w-0 flex-col gap-3 xl:order-1 xl:h-full">
            <Panel id="route" title="Route" className="flex min-h-0 flex-col xl:flex-1" bodyClassName="flex flex-col">
              {model ? (
                <StopList model={model} selectedStop={selectedStop} onSelect={onSelectStop} />
              ) : (
                <div className="space-y-2 p-3">
                  {Array.from({ length: 7 }, (_, i) => (
                    <Skeleton key={i} className="h-11 w-full" />
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="Map" className="h-[320px] shrink-0 xl:h-[300px]" bodyClassName="relative h-full">
              {model ? (
                <RouteMap model={model} selectedStop={selectedStop} onSelect={onSelectStop} />
              ) : (
                <Skeleton className="h-full w-full" label="Planning route" />
              )}
            </Panel>
          </div>

          {/* Centre: trailer, timeline, floor */}
          <div className="order-1 flex min-h-0 min-w-0 flex-col gap-3 xl:order-2 xl:h-full">
            <Panel id="trailer" title="Trailer" className="h-[360px] shrink-0 sm:h-[440px] xl:h-auto xl:min-h-0 xl:shrink xl:flex-[1.15]" bodyClassName="relative h-full">
              {model ? (
                <TrailerView model={model} step={step} selectedStop={selectedStop} activeStop={activeStop} />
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
            />
            <Panel id="floor" title="Warehouse floor" className="shrink-0 xl:min-h-0 xl:shrink xl:flex-1" bodyClassName="relative h-full">
              {model ? (
                <FloorView model={model} step={step} t={playing ? t : 0} moving={playing} selectedStop={selectedStop} onSelect={onSelectStop} />
              ) : (
                <Skeleton className="aspect-[15/8] w-full xl:aspect-auto xl:h-full" label="Laying out staging lanes" />
              )}
            </Panel>
          </div>

          {/* Right: load plan + sequence */}
          <div className="order-2 flex min-h-0 min-w-0 flex-col gap-3 xl:order-3 xl:h-full">
            <Panel id="plan" title="Load plan" className="shrink-0">
              {model ? <StatsPanel model={model} step={step} /> : <div className="grid grid-cols-2 gap-2 p-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>}
            </Panel>
            <Panel id="sequence" title="Load sequence" className="flex h-[480px] min-h-0 flex-col xl:h-auto xl:flex-1" bodyClassName="flex flex-col">
              {model ? (
                <StepList model={model} step={step} playing={playing} onGoTo={goTo} selectedStop={selectedStop} />
              ) : (
                <div className="space-y-1.5 p-3">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
              )}
            </Panel>
          </div>
        </div>
      </main>
    </>
  );
}
