"use client";

import { useMemo } from "react";

import { CARTON_CODES, CATALOG } from "@/lib/data/catalog";
import { PLAN_CUBE_SHARE, PLAN_PAYLOAD_SHARE } from "@/lib/dispatch";
import { kg, lb, pct, type DayModel } from "@/lib/model";
import { TRAILER_53 } from "@/lib/packing/trailer";
import { stopColor, TRUCK_COLORS } from "@/lib/palette";

import { CartonIso, fitScale } from "../carton-iso";
import { Section, StepHead } from "../flow-ui";
import { Gauge } from "../gauge";
import { Skeleton } from "../panel";

const T = TRAILER_53;
const TRAILER_CUBE = T.length * T.width * T.height;
const cuFt = (in3: number) => `${Math.round(in3 / 1728).toLocaleString("en-US")} cu ft`;

export function CargoStep({ day, onBack, onNext }: { day: DayModel | null; onBack: () => void; onNext: () => void }) {
  const data = useMemo(() => {
    if (!day) return null;
    const boxes = day.day.boxes;
    const cube = boxes.reduce((s, b) => s + b.l * b.w * b.h, 0);
    const weight = boxes.reduce((s, b) => s + b.weight, 0);
    const cartons = CARTON_CODES.map((code) => {
      const of = boxes.filter((b) => b.code === code);
      return { c: CATALOG[code], count: of.length, kg: of.reduce((s, b) => s + b.weight, 0) };
    }).filter((r) => r.count > 0 || r.c.code !== "PLT");
    const stops = day.stops.map((s) => {
      const of = boxes.filter((b) => b.stopId === s.id);
      const c = of.reduce((t, b) => t + b.l * b.w * b.h, 0);
      return {
        stop: s,
        i: day.stopIndex.get(s.id) ?? 0,
        truck: day.truckOf.get(s.id) ?? 0,
        boxes: of.length,
        kg: of.reduce((t, b) => t + b.weight, 0),
        cube: c,
        fragile: of.filter((b) => b.fragile).length,
        high: of.filter((b) => b.highValue).length,
      };
    });
    return {
      cube,
      weight,
      cubeShare: cube / TRAILER_CUBE,
      kgShare: weight / T.maxPayloadKg,
      cartons,
      stops,
      maxStopCube: Math.max(...stops.map((s) => s.cube), 1),
      fragile: boxes.filter((b) => b.fragile).length,
      high: boxes.filter((b) => b.highValue).length,
      scale: fitScale(
        cartons.map((r) => r.c),
        92,
        64,
      ),
    };
  }, [day]);

  const trucks = day?.trucks.length ?? 1;
  let verdict = "";
  let why = "";
  if (data) {
    const cubeOver = data.cubeShare > PLAN_CUBE_SHARE;
    const kgOver = data.kgShare > PLAN_PAYLOAD_SHARE;
    if (trucks > 1) {
      verdict = "Needs 2 trucks";
      why = cubeOver && kgOver
        ? `The cartons fill ${pct(data.cubeShare)} of one trailer's space and weigh ${pct(data.kgShare)} of its legal payload, past the ${pct(PLAN_CUBE_SHARE)} and ${pct(PLAN_PAYLOAD_SHARE)} a trailer is planned to.`
        : cubeOver
        ? `The cartons fill ${pct(data.cubeShare)} of one trailer's space. A trailer is planned to ${pct(PLAN_CUBE_SHARE)}: keeping every stop reachable from the door, stacking only on firm support and leaving room for airbags takes the rest.`
        : kgOver
          ? `The cartons weigh ${pct(data.kgShare)} of one trailer's legal payload, past the ${pct(PLAN_PAYLOAD_SHARE)} a trailer is planned to.`
          : "The routing service split the stops between two trucks.";
    } else {
      verdict = "Fits in 1 truck";
      why = `The cartons fill ${pct(data.cubeShare)} of the trailer's space and ${pct(data.kgShare)} of its payload, under the ${pct(PLAN_CUBE_SHARE)} and ${pct(PLAN_PAYLOAD_SHARE)} a trailer is planned to.`;
    }
  }

  return (
    <div className="mx-auto max-w-[1100px] pb-8">
      <StepHead
        title="Cargo"
        lead={day && data ? `${day.day.boxes.length} cartons in ${day.day.orders.length} orders, ${kg(data.weight)}. Checked against a 53 ft dry van before packing.` : "Counting the day's cartons"}
        onBack={onBack}
        next="Pack the trailer"
        onNext={day ? onNext : undefined}
      />

      {!data || !day ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full" label="Counting cartons" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <div className="space-y-8">
          <Section title="Does it fit?">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="space-y-4">
                <Gauge label="Space" value={data.cubeShare} plan={PLAN_CUBE_SHARE} detail={`${cuFt(data.cube)} of cartons in ${cuFt(TRAILER_CUBE)}`} />
                <Gauge label="Weight" value={data.kgShare} plan={PLAN_PAYLOAD_SHARE} detail={`${kg(data.weight)} of ${kg(T.maxPayloadKg)} legal payload`} />
              </div>
              <div className="border border-rule bg-paper-2 p-4" role="status">
                <p className="text-lg font-semibold">{verdict}</p>
                <p className="mt-1 text-sm text-ink-2">{why}</p>
                {trucks > 1 ? (
                  <ul className="mt-3 space-y-1 font-mono text-xs text-ink-2">
                    {day.trucks.map((m) => {
                      const c = m.day.boxes.reduce((s, b) => s + b.l * b.w * b.h, 0);
                      const w = m.day.boxes.reduce((s, b) => s + b.weight, 0);
                      return (
                        <li key={m.truck} className="flex items-center gap-2">
                          <span className="h-0.5 w-4 shrink-0" style={{ background: TRUCK_COLORS[m.truck] }} aria-hidden="true" />
                          Truck {m.truck + 1}: {m.stops.length} stops · {pct(c / TRAILER_CUBE)} space · {pct(w / T.maxPayloadKg)} weight
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            </div>
          </Section>

          <Section title="Cartons" aside={<p className="text-xs text-ink-3">Drawn to scale · {data.fragile} fragile · {data.high} high value</p>}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-rule text-left font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-3">
                  <th scope="col" className="w-[108px] py-1.5 font-normal">
                    <span className="sr-only">Drawing</span>
                  </th>
                  <th scope="col" className="py-1.5 font-normal">Carton</th>
                  <th scope="col" className="w-20 py-1.5 text-right font-normal">Today</th>
                  <th scope="col" className="hidden w-40 py-1.5 text-right font-normal sm:table-cell">Weight</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {data.cartons.map((r) => (
                  <tr key={r.c.code} className={r.count ? "" : "text-ink-3"}>
                    <td className="py-1">
                      <CartonIso l={r.c.l} w={r.c.w} h={r.c.h} scale={data.scale} width={96} height={68} />
                    </td>
                    <td className="py-1 pr-2">
                      <p>{r.c.label}</p>
                      <p className="font-mono text-xs text-ink-3">
                        {r.c.l} x {r.c.w} x {r.c.h} in
                        <span className="block sm:hidden">{kg(r.kg)}</span>
                      </p>
                    </td>
                    <td className="py-1 text-right font-mono">{r.count}</td>
                    <td className="hidden py-1 text-right font-mono sm:table-cell">{kg(r.kg)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-ink font-mono">
                  <td />
                  <td className="py-2 text-sm">Total</td>
                  <td className="py-2 text-right">{day.day.boxes.length}</td>
                  <td className="hidden py-2 text-right sm:table-cell">
                    {kg(data.weight)} <span className="text-ink-3">· {lb(data.weight)}</span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </Section>

          <Section title="By stop" aside={<p className="text-xs text-ink-3">In delivery order · % of the day&apos;s carton space</p>}>
            <ol className="divide-y divide-rule border-y border-rule">
              {data.stops.map((s) => (
                <li key={s.stop.id} className="grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[24px_minmax(0,1fr)_160px_auto]">
                  <span className="flex h-6 w-6 items-center justify-center font-mono text-[11px] text-paper" style={{ background: stopColor(s.i) }}>
                    {s.i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate">{s.stop.label}</span>
                    <span className="block font-mono text-[11px] text-ink-3">
                      {trucks > 1 ? `truck ${s.truck + 1} · ` : ""}
                      {s.boxes} boxes · {kg(s.kg)}
                      {s.fragile ? ` · ${s.fragile} fragile` : ""}
                      {s.high ? ` · ${s.high} high value` : ""}
                    </span>
                  </span>
                  <span className="col-span-3 col-start-2 h-1.5 bg-paper-2 sm:col-span-1 sm:col-start-auto" aria-hidden="true">
                    <span className="block h-full" style={{ width: `${(s.cube / data.maxStopCube) * 100}%`, background: stopColor(s.i) }} />
                  </span>
                  <span className="row-start-1 col-start-3 text-right font-mono text-xs text-ink-2 sm:col-start-4">{pct(s.cube / data.cube)}</span>
                </li>
              ))}
            </ol>
          </Section>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
            <p className="text-sm text-ink-2">Next, each box goes into the trailer, last stop first.</p>
            <button type="button" onClick={onNext} className="h-11 rounded-sm bg-accent px-5 text-sm font-medium text-paper hover:bg-accent-2 max-sm:w-full">
              Pack the trailer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
