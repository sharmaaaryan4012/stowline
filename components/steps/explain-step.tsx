"use client";

import { useDeferredValue, useMemo, useState } from "react";

import { cartonLabel, ftIn, kg, pct, type DayModel, type Model } from "@/lib/model";
import { unbracedFaces } from "@/lib/packing/audit";
import { stopColor } from "@/lib/palette";
import { RULE_LABEL, RULES, ruleExamples, type Reason } from "@/lib/reasons";

import { Section, StepHead, TruckTabs } from "../flow-ui";
import { Skeleton } from "../panel";
import { RuleFigure } from "../rule-figure";

function Outcomes({ model }: { model: Model }) {
  const { plan } = model;
  const t = plan.trailer;
  const overflowKg = plan.overflow.reduce((s, o) => s + (model.boxById.get(o.boxId)?.weight ?? 0), 0);
  const rows: Array<{ label: string; value: string; note: string; warn?: boolean }> = [
    { label: "Space used", value: pct(plan.volumeUtil), note: "of the 53 ft trailer's interior" },
    { label: "Payload", value: pct(plan.weightUtil), note: `${kg(plan.totalWeightKg)} of ${kg(t.maxPayloadKg)} legal payload` },
    {
      label: "Centre of gravity",
      value: ftIn(plan.cogX),
      note: `from the nose (${pct(plan.cogFraction)} of the length); safe range 40 to 60%`,
      warn: !plan.cogInBand,
    },
    { label: "Axle split", value: `${pct(1 - plan.tandemShare)} / ${pct(plan.tandemShare)}`, note: "cargo weight on the front / rear axles" },
    {
      label: "Boxes loaded",
      value: `${plan.placements.length} / ${plan.placements.length + plan.overflow.length}`,
      note: plan.overflow.length ? `${plan.overflow.length} left at the dock, ${kg(overflowKg)}` : "everything is on",
      warn: plan.overflow.length > 0,
    },
    {
      label: "Limited by",
      value: plan.binding === "payload" ? "Payload" : plan.binding === "space" ? "Space" : "Nothing",
      note:
        plan.binding === "payload"
          ? "weight ran out before space did"
          : plan.binding === "space"
            ? "no reachable slot was left"
            : model.truckCount > 1
              ? "this truck's stops all fit"
              : "the whole day fits one trailer",
    },
  ];
  return (
    <dl className="grid grid-cols-1 border-t border-rule md:grid-cols-2">
      {rows.map((r, i) => (
        <div key={r.label} className={`grid grid-cols-[140px_minmax(0,1fr)] gap-x-3 border-b border-rule py-2.5 md:grid-cols-[150px_minmax(0,1fr)] ${i % 2 === 0 ? "md:pr-6" : "md:border-l md:pl-6"}`}>
          <dt className="text-sm text-ink-2">{r.label}</dt>
          <dd className="min-w-0">
            <span className={`font-mono text-[17px] ${r.warn ? "text-warn" : "text-ink"}`}>{r.value}</span>
            <span className="block text-xs text-ink-3">{r.note}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Securement({ model }: { model: Model }) {
  const { airbags, voidFill, loadBars, stepBars, voidVolume } = model.plan.securement;
  const door = loadBars.find((b) => b.afterStopId === null);
  const stopBars = loadBars.filter((b) => b.afterStopId !== null);
  const t = model.plan.trailer;
  // Checked here from the finished plan, independently of how the securement was worked out.
  const loose = useMemo(() => unbracedFaces(model.plan.placements, [...airbags, ...voidFill], t, stepBars).length, [model, airbags, voidFill, t, stepBars]);
  const faces = model.plan.placements.length * 4;
  return (
    <div className="max-w-[760px] space-y-2 text-sm leading-relaxed text-ink-2">
      <ul className="space-y-1 text-ink">
        <li className={loose ? "text-warn" : undefined}>
          {loose ? (
            <>
              <span className="font-mono">{loose}</span> of <span className="font-mono">{faces.toLocaleString("en-US")}</span> box sides not held within 3 in
            </>
          ) : (
            <>
              All <span className="font-mono">{faces.toLocaleString("en-US")}</span> box sides held within 3 in, so no box can slide or tip
            </>
          )}
        </li>
        <li>
          <span className="font-mono">{airbags.length}</span> airbag{airbags.length === 1 ? "" : "s"} in gaps of 3 to 18 in
        </li>
        <li>
          <span className="font-mono">{voidFill.length}</span> void fill block{voidFill.length === 1 ? "" : "s"} in wider gaps,{" "}
          <span className="font-mono">{Math.round(voidVolume / 1728).toLocaleString("en-US")} cu ft</span> or{" "}
          <span className="font-mono">{pct(voidVolume / (t.length * t.width * t.height))}</span> of the trailer
        </li>
        {stepBars.length ? (
          <li>
            <span className="font-mono">{stepBars.length}</span> load bar{stepBars.length === 1 ? "" : "s"} across steps, where a wall ends higher than the freight next to it
          </li>
        ) : null}
        {door ? (
          <li>
            Load bar at the open face, <span className="font-mono">{ftIn(door.x)}</span> from the nose
            {stopBars.length ? `, moved up after ${stopBars.length === 1 ? "one stop" : `${stopBars.length} stops`} so the rest stays braced` : ""}
          </li>
        ) : null}
      </ul>
      <p className="text-ink-3">
        FMCSA cargo securement rules (49 CFR 393.100 to 393.136) require that cargo cannot shift in a way that hurts the truck&apos;s stability. In a closed van that can be met by
        freight touching the walls or each other, and by dunnage and shoring bars that hold it against 0.8 g of braking and 0.5 g sideways (393.102, 393.106(b)). Here a side counts
        as held when a box, dunnage, a wall or a bar stands within 3 in of at least its lower half.
      </p>
    </div>
  );
}

function SequenceTable({ model, reasons, onOpen }: { model: Model; reasons: Reason[]; onOpen: (t: number) => void }) {
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query.trim().toLowerCase());
  const rows = useMemo(
    () =>
      model.plan.placements.map((p, i) => {
        const box = model.boxById.get(p.boxId)!;
        const si = model.stopIndex.get(p.stopId) ?? 0;
        const tag = box.fragile ? "fragile" : box.highValue ? "high value" : "";
        const where = `${ftIn(p.x)} from nose, ${p.z > 0 ? `${p.z} in up` : "on floor"}`;
        const r = reasons[i];
        return { i, p, box, si, tag, where, r, hay: `${i + 1} ${box.id} ${cartonLabel(box)} ${tag} stop ${si + 1} ${RULE_LABEL[r.rule]} ${r.text}`.toLowerCase() };
      }),
    [model, reasons],
  );
  const shown = q ? rows.filter((r) => r.hay.includes(q)) : rows;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="seq-search" className="sr-only">
          Search the load sequence
        </label>
        <input
          id="seq-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search box, carton, stop or rule"
          className="h-11 w-full max-w-[360px] rounded-sm border border-rule bg-paper px-3 text-base placeholder:text-ink-3 lg:text-sm"
        />
        <p className="font-mono text-xs text-ink-3" aria-live="polite">
          {shown.length} of {rows.length}
        </p>
      </div>
      <div className="mt-3 border-t border-rule">
        <div className="hidden grid-cols-[48px_190px_56px_150px_minmax(0,1fr)] gap-x-3 border-b border-rule py-1.5 text-xs text-ink-3 md:grid" aria-hidden="true">
          <span>#</span>
          <span>Box</span>
          <span>Stop</span>
          <span>Position</span>
          <span>Why there</span>
        </div>
        <ol aria-label="Load sequence">
          {shown.map(({ i, box, si, tag, where, r }) => (
            <li key={box.id} className="border-b border-rule">
              <button
                type="button"
                onClick={() => onOpen(i + 1)}
                className="grid w-full grid-cols-[40px_minmax(0,1fr)] gap-x-3 py-2 text-left hover:bg-paper-2 md:grid-cols-[48px_190px_56px_150px_minmax(0,1fr)]"
                aria-label={`Box ${i + 1}, ${box.id}: open it in the 3D trailer`}
              >
                <span className="font-mono text-xs text-ink-3">{String(i + 1).padStart(3, "0")}</span>
                <span className="min-w-0 text-sm">
                  {cartonLabel(box)}
                  {tag ? <span className="text-ink-2">, {tag}</span> : null}
                  <span className="block font-mono text-[11px] text-ink-3">
                    {Math.round(box.weight)} kg · {box.id}
                  </span>
                </span>
                <span className="col-start-2 flex items-center gap-1.5 font-mono text-xs text-ink-2 md:col-start-auto md:items-start">
                  <span className="mt-px h-3 w-3 shrink-0" style={{ background: stopColor(si) }} aria-hidden="true" />
                  {si + 1}
                  <span className="text-ink-3 md:hidden">· {where}</span>
                </span>
                <span className="hidden font-mono text-xs text-ink-2 md:block">{where}</span>
                <span className="col-start-2 min-w-0 text-sm text-ink-2 md:col-start-auto">
                  <span className="font-medium text-ink">{RULE_LABEL[r.rule]}.</span>{" "}
                  {r.text}
                </span>
              </button>
            </li>
          ))}
        </ol>
        {!shown.length ? <p className="py-4 text-sm text-ink-2">No box matches &quot;{query}&quot;.</p> : null}
        {model.plan.overflow.length ? (
          <div className="border-b border-rule bg-paper-2 px-3 py-2">
            <p className="text-sm font-medium text-warn">Left at the dock</p>
            <ul className="mt-1 space-y-0.5">
              {model.plan.overflow.map((o) => {
                const box = model.boxById.get(o.boxId)!;
                const si = model.stopIndex.get(o.stopId) ?? 0;
                return (
                  <li key={o.boxId} className="font-mono text-[11px] text-ink-2">
                    {cartonLabel(box)} for stop {si + 1}, {Math.round(box.weight)} kg: {o.reason === "payload" ? "over payload" : "no room"}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ExplainStep({
  day,
  model,
  truck,
  reasons,
  onPickTruck,
  onOpenStep,
  onBack,
  onRestart,
}: {
  day: DayModel | null;
  model: Model | null;
  truck: number;
  reasons: Reason[];
  onPickTruck: (t: number) => void;
  onOpenStep: (t: number) => void;
  onBack: () => void;
  onRestart: () => void;
}) {
  const examples = useMemo(() => ruleExamples(reasons), [reasons]);
  const multi = (day?.trucks.length ?? 0) > 1;
  return (
    <div className="mx-auto max-w-[1100px] pb-8">
      <StepHead
        title={multi ? `Explain truck ${truck + 1}` : "Explain"}
        lead={model ? `How the load came out, and the rules that placed every box.` : "Packing the trailer"}
        onBack={onBack}
        next="Plan another day"
        onNext={model ? onRestart : undefined}
      >
        {multi ? <TruckTabs count={day!.trucks.length} truck={truck} onPick={onPickTruck} /> : null}
      </StepHead>

      {!model ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full" label="Packing trailer" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : (
        <div className="space-y-8">
          <Section title="Outcome">
            <Outcomes model={model} />
            {model.plan.shiftIn > 0 ? (
              <p className="mt-2 text-sm text-ink-2">
                The load is set {ftIn(model.plan.shiftIn)} back from the nose to bring the centre of gravity into the band. The void at the nose is braced.
              </p>
            ) : null}
          </Section>

          <Section title="The rules">
            <ol className="divide-y divide-rule border-y border-rule">
              {RULES.map((r, i) => {
                const at = examples[r.id];
                return (
                  <li key={r.id} className="grid grid-cols-1 gap-x-5 gap-y-2 py-3 sm:grid-cols-[112px_minmax(0,1fr)_auto] sm:items-center">
                    <RuleFigure rule={r.id} />
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-medium">
                        <span className="mr-2 font-mono text-xs text-ink-3">{i + 1}</span>
                        {r.title}
                      </h3>
                      <p className="mt-0.5 max-w-[640px] text-sm leading-relaxed text-ink-2">{r.text}</p>
                    </div>
                    {at ? (
                      <button type="button" onClick={() => onOpenStep(at)} className="h-11 whitespace-nowrap rounded-sm border border-rule px-3 text-sm hover:bg-paper-2 max-sm:w-full">
                        See it at box {at}
                      </button>
                    ) : (
                      <p className="text-xs text-ink-3 sm:w-[120px]">{r.id === "balance" ? "Not needed on this load" : "No example on this load"}</p>
                    )}
                  </li>
                );
              })}
            </ol>
          </Section>

          <Section title="Securement">
            <Securement model={model} />
          </Section>

          <Section title="Load sequence">
            <SequenceTable model={model} reasons={reasons} onOpen={onOpenStep} />
          </Section>
        </div>
      )}
    </div>
  );
}
