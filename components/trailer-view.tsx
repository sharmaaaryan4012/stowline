"use client";

import { Edges, OrbitControls } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useState } from "react";
import * as THREE from "three";

import type { Model } from "@/lib/model";
import type { Placement } from "@/lib/packing/pack";
import { ACCENT, INK, stopColor } from "@/lib/palette";

/** Scene units are feet; the packer works in inches. */
const S = 1 / 12;
const unitBox = new THREE.BoxGeometry(1, 1, 1);

function BoxMesh({ p, color, opacity, current, fragile, highValue, L, W }: {
  p: Placement;
  color: string;
  opacity: number;
  current: boolean;
  fragile: boolean;
  highValue: boolean;
  L: number;
  W: number;
}) {
  // Trailer x (nose = 0) maps to scene -X..+X with the door at +X; packer y maps to scene z.
  const cx = (p.x + p.l / 2) * S - (L * S) / 2;
  const cy = (p.z + p.h / 2) * S;
  const cz = (p.y + p.w / 2) * S - (W * S) / 2;
  const transparent = opacity < 1;
  const tape = 2.5 * S;
  return (
    <group position={[cx, cy, cz]}>
      <mesh geometry={unitBox} scale={[p.l * S - 0.02, p.h * S - 0.02, p.w * S - 0.02]}>
        <meshStandardMaterial color={color} transparent={transparent} opacity={opacity} depthWrite={!transparent} roughness={0.9} metalness={0} />
        <Edges color={current ? ACCENT : fragile || highValue ? INK : "#1b1e21"} lineWidth={current ? 2.5 : 1} transparent opacity={transparent ? opacity : current ? 1 : 0.55} />
      </mesh>
      {fragile || highValue ? (
        <group position={[0, (p.h * S) / 2 + 0.006, 0]}>
          {/* Tape band across the top: fragile has one band, high value a cross. */}
          <mesh geometry={unitBox} scale={[tape, 0.01, p.w * S - 0.02]}>
            <meshBasicMaterial color="#efe9dc" transparent={transparent} opacity={opacity} />
          </mesh>
          {highValue ? (
            <mesh geometry={unitBox} scale={[p.l * S - 0.02, 0.012, tape]}>
              <meshBasicMaterial color="#efe9dc" transparent={transparent} opacity={opacity} />
            </mesh>
          ) : null}
        </group>
      ) : null}
    </group>
  );
}

function Shell({ L, W, H, roof }: { L: number; W: number; H: number; roof: boolean }) {
  const l = L * S;
  const w = W * S;
  const h = H * S;
  const frame = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(l, h, w)), [l, h, w]);
  const wall = { color: INK, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide } as const;
  return (
    <group>
      {/* floor */}
      <mesh position={[0, -0.05, 0]}>
        <boxGeometry args={[l, 0.1, w]} />
        <meshStandardMaterial color="#cfc8b9" roughness={1} />
      </mesh>
      {/* nose wall and the far side wall; the near wall is left open as a cut-away */}
      <mesh position={[-l / 2, h / 2, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial {...wall} opacity={0.1} />
      </mesh>
      <mesh position={[0, h / 2, -w / 2]}>
        <planeGeometry args={[l, h]} />
        <meshBasicMaterial {...wall} />
      </mesh>
      {roof ? (
        <mesh position={[0, h, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[l, w]} />
          <meshBasicMaterial {...wall} opacity={0.05} />
        </mesh>
      ) : null}
      <lineSegments geometry={frame} position={[0, h / 2, 0]}>
        <lineBasicMaterial color={INK} transparent opacity={0.6} />
      </lineSegments>
    </group>
  );
}

/** Pull the camera back on narrow (portrait) canvases so the whole trailer stays in frame. */
function CameraFit() {
  const { camera, size, invalidate } = useThree();
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const k = aspect >= 1.6 ? 1 : Math.min(2.2, 1.6 / aspect);
    camera.position.set(30 * k, 22 * k, 34 * k);
    camera.lookAt(0, 3.5, 0);
    invalidate();
  }, [camera, size.width, size.height, invalidate]);
  return null;
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`h-11 rounded-sm border px-3 font-mono text-[11px] uppercase tracking-[0.06em] xl:h-8 ${on ? "border-ink bg-ink text-paper" : "border-rule bg-paper text-ink-2 hover:bg-paper-2"}`}
    >
      {children}
    </button>
  );
}

export const TrailerView = memo(function TrailerView({
  model,
  step,
  selectedStop,
  activeStop,
}: {
  model: Model;
  step: number;
  selectedStop: string | null;
  activeStop: string | null;
}) {
  const [roof, setRoof] = useState(false);
  const [xray, setXray] = useState(false);
  const t = model.plan.trailer;
  const focus = selectedStop ?? (xray ? activeStop : null);
  const focusIndex = focus ? (model.stopIndex.get(focus) ?? 0) + 1 : null;

  return (
    <div className="relative h-full w-full bg-paper">
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ position: [30, 22, 34], fov: 34, near: 0.5, far: 400 }}
        gl={{ antialias: true, preserveDrawingBuffer: true }}
        aria-label="3D view of the trailer interior"
      >
        <color attach="background" args={["#f1eee7"]} />
        <ambientLight intensity={1.6} />
        <directionalLight position={[20, 40, 25]} intensity={1.4} />
        <directionalLight position={[-30, 20, -20]} intensity={0.5} />
        <CameraFit />
        <Shell L={t.length} W={t.width} H={t.height} roof={roof} />
        {model.plan.placements.slice(0, step).map((p, i) => {
          const box = model.boxById.get(p.boxId)!;
          const inFocus = !focus || p.stopId === focus;
          const opacity = inFocus ? 1 : xray ? 0.07 : 0.22;
          return (
            <BoxMesh
              key={p.boxId}
              p={p}
              color={stopColor(model.stopIndex.get(p.stopId) ?? 0)}
              opacity={opacity}
              current={i === step - 1}
              fragile={box.fragile}
              highValue={box.highValue}
              L={t.length}
              W={t.width}
            />
          );
        })}
        <OrbitControls makeDefault target={[0, 3.5, 0]} enablePan={false} minDistance={12} maxDistance={110} maxPolarAngle={Math.PI / 2 - 0.05} />
      </Canvas>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-2">
        <p className="pointer-events-auto bg-paper/90 px-2 py-1 font-mono text-[11px] text-ink-2">
          {focusIndex ? `Showing stop ${focusIndex}` : "All stops"} · door at right · drag to orbit
        </p>
        <div className="pointer-events-auto flex gap-1.5">
          <Toggle on={!roof} onClick={() => setRoof((v) => !v)}>
            Hide roof
          </Toggle>
          <Toggle on={xray} onClick={() => setXray((v) => !v)}>
            X-ray to current stop
          </Toggle>
        </div>
      </div>
      <p className="pointer-events-none absolute bottom-2 left-2 bg-paper/90 px-2 py-1 font-mono text-[10.5px] text-ink-3">
        Light band = fragile · light cross = high value · near wall cut away
      </p>
    </div>
  );
});
