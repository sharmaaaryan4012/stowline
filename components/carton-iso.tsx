/**
 * An isometric drawing of a carton, to scale. Pass the same `scale` to every carton in a list so
 * their sizes compare honestly; `fitScale` gives the scale at which the biggest one fills the box.
 */
const C = Math.cos(Math.PI / 6);
const S = 0.5;

const extent = (l: number, w: number, h: number) => ({ width: (l + w) * C, height: (l + w) * S + h });

export function fitScale(cartons: Array<{ l: number; w: number; h: number }>, boxW: number, boxH: number): number {
  let s = Infinity;
  for (const c of cartons) {
    const e = extent(c.l, c.w, c.h);
    s = Math.min(s, boxW / e.width, boxH / e.height);
  }
  return Number.isFinite(s) ? s : 1;
}

export function CartonIso({
  l,
  w,
  h,
  scale,
  width = 84,
  height = 64,
  band,
  cross,
  className,
}: {
  l: number;
  w: number;
  h: number;
  scale: number;
  width?: number;
  height?: number;
  /** a light tape band across the top (fragile) */
  band?: boolean;
  /** a light tape cross on the top (high value) */
  cross?: boolean;
  className?: string;
}) {
  const e = extent(l, w, h);
  // Bottom-centre the drawing so cartons stand on a common baseline.
  const ox = (width - e.width * scale) / 2 + w * C * scale;
  const oy = height - 1 - (l + w) * S * scale;
  const pt = (x: number, y: number, z: number) => `${(ox + (x - y) * C * scale).toFixed(2)},${(oy + ((x + y) * S - z) * scale).toFixed(2)}`;
  const poly = (pts: Array<[number, number, number]>) => pts.map((p) => pt(...p)).join(" ");
  const t = Math.min(l, w) * 0.16;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden="true">
      <g stroke="var(--ink)" strokeWidth="0.8" strokeLinejoin="round">
        {/* left face (y = w), right face (x = l), top */}
        <polygon points={poly([[0, w, 0], [l, w, 0], [l, w, h], [0, w, h]])} fill="#c9b89a" />
        <polygon points={poly([[l, 0, 0], [l, w, 0], [l, w, h], [l, 0, h]])} fill="#b5a281" />
        <polygon points={poly([[0, 0, h], [l, 0, h], [l, w, h], [0, w, h]])} fill="#ddd0b6" />
        {band || cross ? (
          <polygon points={poly([[l / 2 - t / 2, 0, h], [l / 2 + t / 2, 0, h], [l / 2 + t / 2, w, h], [l / 2 - t / 2, w, h]])} fill="var(--paper)" strokeWidth="0.5" />
        ) : null}
        {cross ? <polygon points={poly([[0, w / 2 - t / 2, h], [l, w / 2 - t / 2, h], [l, w / 2 + t / 2, h], [0, w / 2 + t / 2, h]])} fill="var(--paper)" strokeWidth="0.5" /> : null}
      </g>
    </svg>
  );
}
