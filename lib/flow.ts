/** The four screens of the planner, in the order the problem is solved. */
export type FlowStep = "route" | "cargo" | "load" | "explain";

export const FLOW: Array<{ id: FlowStep; label: string }> = [
  { id: "route", label: "Route" },
  { id: "cargo", label: "Cargo" },
  { id: "load", label: "Load" },
  { id: "explain", label: "Explain" },
];

export interface FlowParams {
  step: FlowStep;
  /** boxes loaded on the Load step; null = not given */
  t: number | null;
  /** 0-based truck */
  truck: number;
}

const one = (v: string | string[] | undefined | null) => (Array.isArray(v) ? v[0] : v) ?? null;
const boxCount = (v: string | null) => (v && /^\d{1,4}$/.test(v) ? Number(v) : null);

/**
 * Read the flow from URL params. `step` is a screen id; an older link with a number in `step`
 * (from the one-screen planner) opens the Load screen at that box.
 */
export function parseFlow(params: Record<string, string | string[] | undefined>): FlowParams {
  const rawStep = one(params.step);
  const truck = one(params.truck) === "2" ? 1 : 0;
  if (rawStep && /^\d+$/.test(rawStep)) return { step: "load", t: boxCount(rawStep), truck };
  const step = FLOW.some((f) => f.id === rawStep) ? (rawStep as FlowStep) : "route";
  return { step, t: step === "load" ? boxCount(one(params.t)) : null, truck };
}

/** Query string for a flow state. `t` is kept only on the Load screen, `truck` only for truck 2. */
export function flowQuery(seed: number, f: FlowParams): string {
  const q = new URLSearchParams({ day: String(seed), step: f.step });
  if (f.step === "load" && f.t != null) q.set("t", String(f.t));
  if (f.truck > 0) q.set("truck", String(f.truck + 1));
  return q.toString();
}
