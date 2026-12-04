import { ftIn, pct, type Model } from "./model";

/** The packing rules a newcomer needs, in the order they apply. */
export type RuleId = "stop-order" | "heavy-low" | "stacked" | "delicate-top" | "braced" | "balance";

export const RULES: Array<{ id: RuleId; title: string; text: string }> = [
  {
    id: "stop-order",
    title: "Last stop in, first stop out",
    text: "Freight for the last delivery goes in first, at the nose. Each stop's boxes are loaded after the stops delivered later, so at every stop the driver reaches that stop's freight from the door without moving anyone else's.",
  },
  {
    id: "heavy-low",
    title: "Heavy on the floor",
    text: "Heavy cartons go on the trailer floor, where they keep the weight low and carry what is stacked above them.",
  },
  {
    id: "stacked",
    title: "Stack only on firm support",
    text: "A box goes on top of others only when at least 75% of its base is supported and every box below can carry the added weight.",
  },
  {
    id: "delicate-top",
    title: "Fragile and high value on top",
    text: "Fragile and high-value cartons are loaded last for their stop, and nothing is ever stacked on them.",
  },
  {
    id: "braced",
    title: "Walls built tight",
    text: "Freight is built in walls, tight to the sidewalls and to each other, so the load braces itself. Airbags fill the gaps that are left and a load bar holds the open face.",
  },
  {
    id: "balance",
    title: "Balanced over the axles",
    text: "The centre of gravity has to land between 40% and 60% of the trailer's length from the nose. When it would not, the whole load is set back from the nose.",
  },
];

export const RULE_LABEL: Record<RuleId, string> = {
  "stop-order": "Stop order",
  "heavy-low": "Heavy low",
  stacked: "Supported stack",
  "delicate-top": "Nothing on top",
  braced: "Braced",
  balance: "Balance",
};

export interface Reason {
  rule: RuleId;
  /** one sentence: why this box is where it is */
  text: string;
}

const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
};

/**
 * Why each box ended up where it is, read from the finished plan (the packer is not changed).
 * One rule per box, picked in this order: the balance shift (first box only), the first box of
 * a stop (stop order), delicate cartons, stacked boxes, heavy floor boxes, everything else (braced).
 */
export function explainPlacements(model: Model): Reason[] {
  const { plan } = model;
  const W = plan.trailer.width;
  const deliveries = model.stops.length;
  const rank = new Map(model.stops.map((s, i) => [s.id, i]));
  const weights = plan.placements.map((p) => p.weight).sort((a, b) => a - b);
  // The heaviest 30% of this trailer's boxes count as heavy.
  const heavyKg = weights.length ? weights[Math.floor(weights.length * 0.7)] : Infinity;

  return plan.placements.map((p, i): Reason => {
    const box = model.boxById.get(p.boxId)!;
    const stopNo = (model.stopIndex.get(p.stopId) ?? 0) + 1;
    const r = rank.get(p.stopId) ?? 0;

    if (i === 0 && plan.shiftIn > 0)
      return {
        rule: "balance",
        text: `First box, set ${ftIn(plan.shiftIn)} back from the nose so the load's centre of gravity lands at ${pct(plan.cogFraction)} of the length, inside the 40 to 60% band.`,
      };

    if (i === 0 || plan.placements[i - 1].stopId !== p.stopId)
      return {
        rule: "stop-order",
        text:
          r === deliveries - 1
            ? `First box for stop ${stopNo}. It is the last delivery, so its freight goes in first, at the nose.`
            : `First box for stop ${stopNo}, the ${ordinal(r + 1)} of ${deliveries} deliveries. It goes in after every stop delivered later, so it sits nearer the door and comes off without moving them.`,
      };

    if (box.fragile || box.highValue)
      return {
        rule: "delicate-top",
        text: `${box.fragile ? "Fragile" : "High value"}: loaded after the stop's sturdy cartons, ${p.z > 0 ? `on top at ${p.z} in up,` : "on the floor,"} and nothing is stacked on it.`,
      };

    if (p.z > 0)
      return {
        rule: "stacked",
        text: `Stacked ${p.z} in up on ${p.restsOn.length === 1 ? p.restsOn[0] : `${p.restsOn.length} boxes`}, with ${pct(p.support)} of its base supported and within what the boxes below can carry.`,
      };

    if (p.weight >= heavyKg)
      return {
        rule: "heavy-low",
        text: `Heavy at ${p.weight} kg, so it goes on the floor, where the weight stays low and it can carry the boxes above.`,
      };

    const atWall = p.y < 0.5 || p.y + p.w > W - 0.5;
    return {
      rule: "braced",
      text: atWall ? "On the floor, tight to a sidewall, which braces it." : "On the floor, tight against the boxes beside it, so the wall braces itself.",
    };
  });
}

/** The first box that shows each rule, as a load step (boxes loaded), for "see it in 3D" links. */
export function ruleExamples(reasons: Reason[]): Partial<Record<RuleId, number>> {
  const out: Partial<Record<RuleId, number>> = {};
  reasons.forEach((r, i) => {
    if (out[r.rule] == null) out[r.rule] = i + 1;
  });
  return out;
}
