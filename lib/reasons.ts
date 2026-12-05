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
    text: "A box goes on top of others only on a flat surface: its base rests on boxes of one height, reaches no more than 2.5 in past them, and every box below can carry the added weight.",
  },
  {
    id: "delicate-top",
    title: "Fragile and high value on top",
    text: "Fragile and high-value cartons are loaded last for their stop, or earlier where they top out a column near the wall height, and nothing is ever stacked on them.",
  },
  {
    id: "braced",
    title: "No loose gaps",
    text: "Freight is built in walls across the full width, on 12.5 in lanes that the cartons are sized to, so boxes sit tight to the sidewalls and to each other. Every side of every box is then held within 3 in: by another box, a wall, an airbag (gaps of 3 to 18 in), void fill (wider gaps) or a load bar across a step or the open face.",
  },
  {
    id: "balance",
    title: "Balanced over the axles",
    text: "The centre of gravity has to land between 40% and 60% of the trailer's length from the nose. A light load is built in lower walls so it spreads toward the door; if that is not enough, the whole load is set back from the nose and held by load bars at both ends.",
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
            ? `Stop ${stopNo} is the last delivery, so its freight goes in first, at the nose.`
            : `Stop ${stopNo} is the ${ordinal(r + 1)} of ${deliveries} deliveries. It goes in after the later stops, so it sits nearer the door and comes off without moving them.`,
      };

    if (box.fragile || box.highValue) {
      const early = plan.placements.slice(i + 1).some((o) => o.stopId === p.stopId && !model.boxById.get(o.boxId)?.fragile && !model.boxById.get(o.boxId)?.highValue);
      return {
        rule: "delicate-top",
        text: early
          ? `${box.fragile ? "Fragile" : "High value"}. It tops out this column ${Math.round(plan.wallHeight - (p.z + p.h))} in under the wall height, so little room is lost above it. It goes in before the rest of its stop and nothing is stacked on it.`
          : `${box.fragile ? "Fragile" : "High value"}, so it goes in after the stop's sturdy cartons, ${p.z > 0 ? "on top" : "on the floor"}, and nothing is stacked on it.`,
      };
    }

    if (p.z > 0)
      return {
        rule: "stacked",
        text: `Stacked ${p.z} in off the floor on a flat surface. ${p.support >= 0.995 ? "Its whole base is" : `${pct(p.support)} of its base is`} supported and the boxes below can carry its weight.`,
      };

    if (p.weight >= heavyKg)
      return {
        rule: "heavy-low",
        text: `Heavy (${Math.round(p.weight)} kg), so it stays on the floor, keeps the weight low and carries the boxes above.`,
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
