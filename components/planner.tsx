"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { approximateDispatch } from "@/lib/dispatch";
import { FLOW, flowQuery, type FlowParams, type FlowStep } from "@/lib/flow";
import { generateDay } from "@/lib/generate";
import { buildModel, type DayModel } from "@/lib/model";
import { explainPlacements } from "@/lib/reasons";
import { randomSeed } from "@/lib/rng";
import type { RoutePlan } from "@/lib/types";

import { Stepper } from "./flow-ui";
import { Header } from "./header";
import { CargoStep } from "./steps/cargo-step";
import { ExplainStep } from "./steps/explain-step";
import { LoadStep } from "./steps/load-step";
import { RouteStep } from "./steps/route-step";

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

/** Milliseconds one box takes to travel from its lane into the trailer at 1x. */
const STEP_MS = 900;

export function Planner({ initialSeed, initial }: { initialSeed: number; initial: FlowParams }) {
  const [seed, setSeed] = useState(initialSeed);
  const [screen, setScreen] = useState<FlowStep>(initial.step);
  const [dayModel, setDayModel] = useState<DayModel | null>(null);
  const [truck, setTruck] = useState(initial.truck);
  const pendingTruck = useRef<number>(initial.truck);
  const pendingStep = useRef<number | null>(initial.t);
  const model = dayModel ? (dayModel.trucks[truck] ?? dayModel.trucks[0]) : null;
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [t, setT] = useState(0);
  const [selectedStop, setSelectedStop] = useState<string | null>(null);
  const reducedMotion = useMedia("(prefers-reduced-motion: reduce)");

  // Generate the day, fetch its route, pack the trailers.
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
  const reasons = useMemo(() => (model ? explainPlacements(model) : []), [model]);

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

  // Keep the URL shareable (written when paused): day, screen, load step, truck.
  useEffect(() => {
    if (playing) return;
    const id = window.setTimeout(() => {
      const q = flowQuery(seed, { step: screen, t: model ? step : null, truck });
      window.history.replaceState(null, "", `${window.location.pathname}?${q}`);
    }, 250);
    return () => window.clearTimeout(id);
  }, [seed, screen, step, playing, model, truck]);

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

  const go = useCallback((s: FlowStep) => {
    setPlaying(false);
    setT(0);
    setScreen(s);
    window.scrollTo({ top: 0 });
  }, []);

  /** "Pack the trailer": open the Load screen and play the load from empty (or show it full under reduced motion). */
  const packTrailer = useCallback(() => {
    go("load");
    if (!model) return;
    if (reducedMotion) {
      setStep(total);
      return;
    }
    setStep(0);
    setPlaying(true);
  }, [go, model, reducedMotion, total]);

  const openAt = useCallback(
    (n: number) => {
      go("load");
      setStep(Math.min(Math.max(0, n), total));
    },
    [go, total],
  );

  const loadDay = useCallback((next: number) => {
    setPlaying(false);
    setDayModel(null);
    setSelectedStop(null);
    setT(0);
    pendingStep.current = null;
    pendingTruck.current = 0;
    setSeed(next);
  }, []);

  const pickTruck = useCallback(
    (tk: number) => {
      if (!dayModel || tk === truck || !dayModel.trucks[tk]) return;
      setPlaying(false);
      setT(0);
      setTruck(tk);
      setSelectedStop(null);
      setStep(dayModel.trucks[tk].plan.placements.length);
    },
    [dayModel, truck],
  );

  const onSelectStop = useCallback(
    (id: string | null) => {
      // Selecting a stop on the other truck brings that truck into view.
      const tk = id && dayModel ? dayModel.truckOf.get(id) : undefined;
      if (tk != null && tk !== truck) pickTruck(tk);
      setSelectedStop((cur) => (cur === id ? null : id));
    },
    [dayModel, truck, pickTruck],
  );

  // Keyboard on the Load screen: Space plays or pauses, arrows step, Home / End jump. Ignored while typing or on a control that uses the key.
  useEffect(() => {
    if (screen !== "load") return;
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
  }, [screen, model, step, total, togglePlay, goTo]);

  // Stop whose freight is moving right now (or was loaded last), for x-ray.
  const activeStop = useMemo(() => {
    if (!model) return null;
    const p = model.plan.placements[playing ? Math.min(step, total - 1) : step - 1];
    return p?.stopId ?? null;
  }, [model, step, playing, total]);

  const at = FLOW.findIndex((f) => f.id === screen);
  const back = at > 0 ? () => go(FLOW[at - 1].id) : () => {};

  return (
    <>
      <div className="sticky top-0 z-40">
        <Header key={seed} seed={seed} onNewDay={() => loadDay(randomSeed())} onGoToDay={loadDay} />
        <Stepper current={screen} onGo={go} />
      </div>
      <main id="main" className="mx-auto w-full max-w-[1760px] px-3 pl-[max(12px,env(safe-area-inset-left))] pr-[max(12px,env(safe-area-inset-right))] sm:px-4">
        {screen === "route" ? (
          <RouteStep day={dayModel} truck={truck} selectedStop={selectedStop} onSelectStop={onSelectStop} onPickTruck={pickTruck} onNext={() => go("cargo")} />
        ) : screen === "cargo" ? (
          <CargoStep day={dayModel} onBack={back} onNext={packTrailer} />
        ) : screen === "load" ? (
          <LoadStep
            day={dayModel}
            model={model}
            truck={truck}
            step={step}
            t={t}
            playing={playing}
            speed={speed}
            reasons={reasons}
            selectedStop={selectedStop}
            activeStop={activeStop}
            onSelectStop={onSelectStop}
            onPickTruck={pickTruck}
            onSpeed={setSpeed}
            onTogglePlay={togglePlay}
            onGoTo={goTo}
            onBack={back}
            onNext={() => go("explain")}
            reducedMotion={reducedMotion}
          />
        ) : (
          <ExplainStep day={dayModel} model={model} truck={truck} reasons={reasons} onPickTruck={pickTruck} onOpenStep={openAt} onBack={back} onRestart={() => {
              loadDay(randomSeed());
              go("route");
            }}
          />
        )}
      </main>
    </>
  );
}
