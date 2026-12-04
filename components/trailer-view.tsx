"use client";

import { Edges, OrbitControls } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useSyncExternalStore } from "react";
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

/** Dunnage airbags (soft pale blocks) and the load bar across the open face, shown once the load is on. */
function Securement({ model, L, W }: { model: Model; L: number; W: number }) {
  const { airbags, loadBars } = model.plan.securement;
  const door = loadBars.find((b) => b.afterStopId === null);
  return (
    <group>
      {airbags.map((a, i) => (
        <mesh
          key={i}
          geometry={unitBox}
          position={[(a.x + a.l / 2) * S - (L * S) / 2, (a.z + a.h / 2) * S, (a.y + a.w / 2) * S - (W * S) / 2]}
          scale={[Math.max(0.05, a.l * S - 0.04), a.h * S - 0.04, Math.max(0.05, a.w * S - 0.04)]}
        >
          {/* Bags on the open near side would hide the load, so they are drawn fainter. */}
          <meshStandardMaterial color="#e6dfcf" transparent opacity={a.y + a.w >= W - 0.5 ? 0.18 : 0.5} depthWrite={false} roughness={1} />
        </mesh>
      ))}
      {door
        ? door.heights.map((h, i) => (
            <mesh key={i} geometry={unitBox} position={[(door.x + 1) * S - (L * S) / 2, h * S, 0]} scale={[2 * S, 2 * S, W * S - 0.02]}>
              <meshStandardMaterial color={INK} roughness={0.6} metalness={0.2} />
            </mesh>
          ))
        : null}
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

/**
 * Frame the whole trailer for any canvas shape. Tall canvases look down the length from the door end,
 * wide short ones look more from the side; the distance is then solved so every corner of the trailer
 * lands inside the view with a margin.
 */
function CameraFit({ L, W, H }: { L: number; W: number; H: number }) {
  const { camera, size, invalidate, controls } = useThree();
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const tall = new THREE.Vector3(44, 30, 18).normalize();
    const mid = new THREE.Vector3(30, 22, 34).normalize();
    const wide = new THREE.Vector3(14, 13, 40).normalize();
    const dir =
      aspect < 1.4
        ? tall.clone().lerp(mid, THREE.MathUtils.smoothstep(aspect, 0.7, 1.4)).normalize()
        : mid.clone().lerp(wide, THREE.MathUtils.smoothstep(aspect, 1.6, 3.2)).normalize();
    const target = new THREE.Vector3(0, (H * S) / 2 - 1, 0);
    const l = (L * S) / 2;
    const w = (W * S) / 2;
    const h = H * S;
    const corners: THREE.Vector3[] = [];
    for (const x of [-l, l]) for (const y of [0, h]) for (const z of [-w, w]) corners.push(new THREE.Vector3(x, y, z));

    let dist = 60;
    const v = new THREE.Vector3();
    for (let i = 0; i < 6; i++) {
      camera.position.copy(target).addScaledVector(dir, dist);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
      let m = 0;
      for (const c of corners) {
        v.copy(c).project(camera);
        m = Math.max(m, Math.abs(v.x), Math.abs(v.y));
      }
      dist *= m / 0.86;
    }
    camera.position.copy(target).addScaledVector(dir, dist);
    camera.lookAt(target);
    const oc = controls as unknown as { target?: THREE.Vector3; update?: () => void } | null;
    if (oc?.target) {
      oc.target.copy(target);
      oc.update?.();
    }
    invalidate();
  }, [camera, size.width, size.height, invalidate, controls, L, W, H]);
  return null;
}

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/**
 * OrbitControls sets touch-action: none, which traps page scrolling. When the page scrolls
 * (two-column tablets), allow vertical panning so a vertical swipe scrolls the page and a
 * horizontal drag still orbits. When the trailer fills the screen, keep every gesture.
 */
function TouchPolicy({ fills }: { fills: boolean }) {
  // OrbitControls listens on the element R3F connects events to (the canvas wrapper), not the canvas itself.
  const target = useThree((st) => (st.events.connected as HTMLElement | undefined) ?? st.gl.domElement);
  useEffect(() => {
    target.style.setProperty("touch-action", fills ? "none" : "pan-y");
  }, [target, fills]);
  return null;
}

export const TrailerView = memo(function TrailerView({
  model,
  step,
  selectedStop,
  activeStop,
  roof,
  xray,
}: {
  model: Model;
  step: number;
  selectedStop: string | null;
  activeStop: string | null;
  roof: boolean;
  xray: boolean;
}) {
  const coarse = useMedia("(pointer: coarse)");
  const scrollingLayout = useMedia("(min-width: 1024px) and (max-width: 1279.98px)");
  const t = model.plan.trailer;
  const focus = selectedStop ?? (xray ? activeStop : null);
  const focusIndex = focus ? (model.stopIndex.get(focus) ?? 0) + 1 : null;

  return (
    <div className="relative h-full w-full bg-paper">
      <Canvas
        frameloop="demand"
        dpr={coarse ? [1, 1.5] : [1, 2]}
        camera={{ position: [30, 22, 34], fov: 34, near: 0.5, far: 400 }}
        gl={{ antialias: true, preserveDrawingBuffer: true }}
        aria-label="3D view of the trailer interior"
      >
        <color attach="background" args={["#f1eee7"]} />
        <ambientLight intensity={1.6} />
        <directionalLight position={[20, 40, 25]} intensity={1.4} />
        <directionalLight position={[-30, 20, -20]} intensity={0.5} />
        <CameraFit L={t.length} W={t.width} H={t.height} />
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
        {step >= model.plan.placements.length && model.plan.placements.length ? <Securement model={model} L={t.length} W={t.width} /> : null}
        <OrbitControls makeDefault target={[0, 3.5, 0]} enablePan={false} minDistance={12} maxDistance={160} maxPolarAngle={Math.PI / 2 - 0.05} />
        <TouchPolicy fills={!(coarse && scrollingLayout)} />
      </Canvas>

      <p className="pointer-events-none absolute left-2 top-2 bg-paper/90 px-2 py-1 font-mono text-[11px] text-ink-2">
        {focusIndex ? `Showing stop ${focusIndex}` : "All stops"} · door at right · {coarse ? "drag to turn, pinch to zoom" : "drag to orbit, scroll to zoom"}
      </p>
      <p className="pointer-events-none absolute bottom-2 left-2 right-2 bg-paper/90 px-2 py-1 font-mono text-[10.5px] text-ink-3 sm:right-auto">
        Light band = fragile · light cross = high value · pale blocks = airbags · dark bars = load bar · near wall cut away
      </p>
    </div>
  );
});
