import { useMemo, useRef } from "react";
import { projects } from "@/data/portfolio";
import { chapters } from "@/data/chapters";
import { fx } from "./scrollFx";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { createRibbonCurve, getWorkPanelData, panelPose } from "./workPath";
import MotionPoints from "./MotionPoints";
import { prefersReducedMotion } from "@/utils/heroCapabilities";
import { scrollNav } from "./scrollNav";
import { useJourneyProgress } from "./JourneyProgressContext";
import WorkPanel from "./WorkPanel";
import StationGroup from "./StationGroup";
import SoftPoints from "./SoftPoints";
import { ndcToLocal, smooth } from "./layout";
import { getCloud } from "./panelFx";
import { WORK_EVENT } from "./workScroll";

// A single strip carries both the bright centre and its feathered glow.
// WorkPanel draws later, so the light always passes behind the screens.
function ProjectPath() {
  const { workIndexRef, progressRef } = useJourneyProgress();
  const curve = useMemo(() => createRibbonCurve(), []);
  const beam = useRef<THREE.MeshBasicMaterial>(null);
  const tints = useMemo(()=>projects.map(p=>new THREE.Color(chapters[p.slug].accent)),[]);
  useFrame(()=>{
    const mat=beam.current;
    if(!mat)return;
    const position=workIndexRef.current;
    const a=Math.floor(position);
    mat.color.copy(tints[a]).lerp(tints[Math.min(a+1,tints.length-1)],smooth(position-a));
  });
  const {geometry, wave} = useMemo(() => {
    const positions: number[] = [], colors: number[] = [], indices: number[] = [];
    const point = new THREE.Vector3(), side = new THREE.Vector3();
    const teal = new THREE.Color("#a6dcf6"), core = new THREE.Color("#ffffff").multiplyScalar(1.32);
    const profile = [[-1,0],[-.45,.09],[-.15,.42],[0,1],[.15,.42],[.45,.09],[1,0]];
    const steps = 360;
    // Measure from the precise point where the incoming light meets
    // the first queued project, in both directions along the gallery.
    const join = panelPose(3.2,{x:0,y:0,z:0,rotY:0,bright:0,fade:0,front:0,scale:1});
    let start = 0;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      curve.getPoint(u, point);
      if(point.z < join.z) start = i;
      curve.getTangent(u, side).cross(point).normalize();
      const width = .23 + .0025 * -point.z;
      const fade = smooth(u / .08) * smooth((1-u) / .04) * (.52 + .48 * smooth((u-.18)/.34));
      for (let j = 0; j < profile.length; j++) {
        const [offset, intensity] = profile[j];
        const dist = offset * width;
        positions.push(point.x + side.x * dist, point.y + side.y * dist, point.z);
        const c = offset === 0 ? core : teal;
        const value = intensity * fade;
        colors.push(c.r * value, c.g * value, c.b * value);
        if (i === 0 || j === 0) continue;
        const b = positions.length / 3 - 1, a = b - profile.length;
        indices.push(a-1, b-1, a, a, b-1, b);
      }
    }
    const strip = new THREE.BufferGeometry();
    strip.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    strip.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    strip.setIndex(indices);
    const attr = strip.getAttribute("color") as THREE.BufferAttribute;
    attr.setUsage(THREE.DynamicDrawUsage);
    const stride = profile.length*3;
    const wave = (reach:number) => {
      for(let i=0; i<=steps; i++) {
        const distance = Math.abs(i-start)/(i<start ? start : steps-start);
        const front = 1.16*reach - distance;
        const strength = smooth(front/.085)*(1+1.16*smooth((.16-front)/.1));
        for(let j=i*stride;j<(i+1)*stride;j++) attr.array[j] = colors[j]*strength;
      }
      attr.needsUpdate = true;
    };
    return {geometry:strip,wave};
  }, [curve]);
  const lastReach = useRef(-1);
  useFrame(()=>{
    const reach = smooth((progressRef.current-.135)/.045);
    if (lastReach.current === reach) return;
    lastReach.current = reach;
    wave(reach);
  });
  const pulse = useMemo(() => {
    const p = new THREE.Vector3();
    return (time: number, positions: Float32Array, count: number) => {
      if (progressRef.current < .163) {
        positions.fill(1000);
        return;
      }
      for (let i = 0; i < count; i++) {
        // Lead the panels along the same curve, including in reverse.
        curve.getPoint((time * .017 + workIndexRef.current * .075 + i / count) % 1, p);
        p.toArray(positions, i * 3);
      }
    };
  }, [curve, workIndexRef, progressRef]);
  return <>
    <mesh geometry={geometry} renderOrder={-3}>
      <meshBasicMaterial ref={beam} vertexColors transparent depthWrite={false} side={THREE.DoubleSide}
        blending={THREE.AdditiveBlending} fog={false} toneMapped={false}/>
    </mesh>
    {!prefersReducedMotion() && <MotionPoints count={10} update={pulse} size={.35} opacity={.85}/>}
  </>;
}

const SMOKE: Array<[number, number, number, number, number]> = [
  // ndc x, ndc y, depth, size, opacity
  [0.1, -0.35, 16, 16, 0.16],
  [-0.25, 0.0, 22, 20, 0.14],
  [0.55, -0.5, 12, 12, 0.12],
  [-0.4, 0.3, 28, 24, 0.13],
  [0.3, 0.35, 20, 16, 0.1],
  [0.8, 0.1, 15, 11, 0.1],
  [0.35, 0.05, 26, 24, 0.14],
  [0.05, 0.4, 30, 22, 0.12],
  [-0.2, -0.3, 24, 20, 0.12],
  [0.7, 0.45, 24, 18, 0.1],
  [0.2, -0.6, 18, 16, 0.12],
];
const SMOKE_COL = ["#1d7f96", "#14606e", "#2a6fa0"];

/** Layered, noise-textured fog puffs drifting slowly behind and between the panels. */
function Smoke() {
  const refs = useRef<(THREE.Sprite | null)[]>([]);
  const items = useMemo(
    () => SMOKE.map(([x, y, d, s, o]) => ({ p: ndcToLocal(x, y, d), s, o })),
    [],
  );
  useFrame(() => {
    const t = fx.t;
    refs.current.forEach((sp, i) => {
      if (!sp) return;
      const b = items[i].p;
      sp.position.set(b.x + Math.sin(t * 0.08 + i) * 0.9, b.y + Math.cos(t * 0.07 + i * 2) * 0.4, b.z);
      (sp.material as THREE.SpriteMaterial).rotation = Math.sin(t * 0.04 + i * 1.7) * 0.7 + i;
    });
  });
  return (
    <>
      {items.map((it, i) => (
        <sprite
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          position={it.p}
          scale={[it.s, it.s * 0.62, 1]}
        >
          <spriteMaterial map={getCloud(i)} color={SMOKE_COL[i % 3]} transparent opacity={it.o} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
        </sprite>
      ))}
    </>
  );
}
export default function WorkPanels() {
  const panels = useMemo(() => getWorkPanelData(), []);
  const { workTargetRef, workIndexRef, flyActiveRef, progressRef } = useJourneyProgress();
  const speed = useRef(0);
  const last = useRef(-1);
  const calm = useMemo(() => prefersReducedMotion(), []);
  useFrame((_, dt) => {
    if (flyActiveRef.current) return;
    const returning = progressRef.current > .203 && progressRef.current < .4 && !calm && performance.now() >= scrollNav.cutUntil;
    const target = returning ? panels.length-1 : workTargetRef.current;
    const error = workIndexRef.current - target;
    if (calm || performance.now() < scrollNav.cutUntil || last.current === -1 || dt > .35 ||
        (Math.abs(error) < .0001 && Math.abs(speed.current) < .002)) {
      workIndexRef.current = calm ? Math.round(target) : target;
      speed.current = 0;
    } else {
      // Exact critical damping. Preserve velocity between frames, but never
      // coast beyond the destination when the user changes direction.
      const rate = 19;
      const decay = Math.exp(-rate * dt);
      const impulse = (speed.current + rate * error) * dt;
      const next = (error + impulse) * decay;
      const crossed = next * error <= 0;
      speed.current = crossed ? 0 : (speed.current - rate * impulse) * decay;
      workIndexRef.current = THREE.MathUtils.clamp(target + (crossed ? 0 : next), 0, panels.length-1);
    }
    // Keep the case-study link and copy on the *displayed* panel. A small
    // margin prevents flicker when a trackpad rests between two projects.
    const shown = workIndexRef.current;
    const idx = Math.round(shown);
    if (last.current !== idx && (Math.abs(shown - last.current) > .53 || Math.abs(shown - target) < .001)) {
      last.current = idx;
      window.dispatchEvent(new CustomEvent(WORK_EVENT, { detail: idx }));
    }
  }, -1);
  return (
    <StationGroup id="work">
      <Smoke />
      <ProjectPath />
      <SoftPoints count={700} box={[16, 8, 22]} center={[1.5, 0, -14]} size={0.02} sizeVar={0.02} opacity={0.45} seed={21} />
      <SoftPoints count={9} box={[14, 7, 12]} center={[1, 0, -10]} size={0.5} sizeVar={0.5} opacity={0.14} bokeh seed={5} depthFade={0.005} />
      {panels.map((data) => (
        <WorkPanel key={data.slug} data={data} />
      ))}
    </StationGroup>
  );
}
