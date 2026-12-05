import type { StepBar } from "./secure";
import type { TrailerSpec } from "./trailer";

interface Block {
  x: number;
  y: number;
  z: number;
  l: number;
  w: number;
  h: number;
}

export interface BoxFace {
  boxId: string;
  side: "door" | "nose" | "left" | "right";
  /** widest free gap found over the lower half of that face, inches */
  gap: number;
}

const EPS = 1e-6;

/** Points spread over a side of `len` inches, kept off the edges so they never sit on a neighbour's corner. */
function samples(start: number, len: number): number[] {
  const n = Math.max(2, Math.ceil(len / 2));
  return Array.from({ length: n }, (_, k) => start + ((k + 0.5) / n) * len + 0.0137);
}

/**
 * Faces of loaded boxes that nothing holds, checked independently of how the packer and the
 * securement placed things, on the load as it leaves the dock. From points spread over the lower
 * half of each side face, the distance to the nearest box, dunnage block, sidewall, nose wall or
 * load face (where the door bar sits). A face is held when every point is within `tight` inches of
 * something, or when a load bar runs across the trailer within `tight` inches of the face at a
 * height on it (bars only brace the nose and door sides). Holding the lower half is enough for a
 * box not to slide or tip toward that side.
 */
export function unbracedFaces(
  boxes: ReadonlyArray<Block & { boxId: string }>,
  dunnage: readonly Block[],
  trailer: TrailerSpec,
  bars: readonly StepBar[] = [],
  tight = 3,
): BoxFace[] {
  const all: Block[] = [...boxes, ...dunnage];
  const face = boxes.reduce((m, b) => Math.max(m, b.x + b.l), 0);
  const out: BoxFace[] = [];
  for (const b of boxes) {
    const sides: Array<[BoxFace["side"], (u: number, v: number) => number]> = [
      [
        "door",
        (y, z) => {
          let d = face - (b.x + b.l);
          for (const o of all) if (o !== b && o.y < y && o.y + o.w > y && o.z < z && o.z + o.h > z && o.x >= b.x + b.l - EPS) d = Math.min(d, o.x - (b.x + b.l));
          return d;
        },
      ],
      [
        "nose",
        (y, z) => {
          let d = b.x;
          for (const o of all) if (o !== b && o.y < y && o.y + o.w > y && o.z < z && o.z + o.h > z && o.x + o.l <= b.x + EPS) d = Math.min(d, b.x - (o.x + o.l));
          return d;
        },
      ],
      [
        "right",
        (x, z) => {
          let d = trailer.width - (b.y + b.w);
          for (const o of all) if (o !== b && o.x < x && o.x + o.l > x && o.z < z && o.z + o.h > z && o.y >= b.y + b.w - EPS) d = Math.min(d, o.y - (b.y + b.w));
          return d;
        },
      ],
      [
        "left",
        (x, z) => {
          let d = b.y;
          for (const o of all) if (o !== b && o.x < x && o.x + o.l > x && o.z < z && o.z + o.h > z && o.y + o.w <= b.y + EPS) d = Math.min(d, b.y - (o.y + o.w));
          return d;
        },
      ],
    ];
    for (const [side, gapAt] of sides) {
      if (side === "door" || side === "nose") {
        // A bar across the trailer at this face, at a height on it.
        const at = side === "door" ? b.x + b.l : b.x;
        const barred = bars.some((r) => (side === "door" ? r.x >= at - EPS && r.x - at <= tight + EPS : r.x + 2 <= at + EPS && at - (r.x + 2) <= tight + EPS) && r.z > b.z && r.z < b.z + b.h);
        if (barred) continue;
      }
      const us = side === "door" || side === "nose" ? samples(b.y, b.w) : samples(b.x, b.l);
      let worst = 0;
      for (const u of us) for (const z of samples(b.z, b.h / 2)) worst = Math.max(worst, gapAt(u, z));
      if (worst > tight + EPS) out.push({ boxId: b.boxId, side, gap: worst });
    }
  }
  return out;
}

/** Boxes taller than three times their narrowest side, which tip over too easily to load on their own. */
export function tippyBoxes(boxes: ReadonlyArray<{ boxId: string; l: number; w: number; h: number }>): string[] {
  return boxes.filter((b) => b.h > 3 * Math.min(b.l, b.w) + EPS).map((b) => b.boxId);
}
