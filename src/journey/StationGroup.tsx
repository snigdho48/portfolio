import { useRef, useLayoutEffect, type ReactNode } from "react";
import { extend, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useJourneyProgress } from "./JourneyProgressContext";
import { stationActive, type StationKey } from "./stationVisibility";
import { STATION_Z, REF_ASPECT, smooth } from "./layout";
import { stationScale, portraitAmount, stationOrigin } from "./portrait";

type Fadeable = {
  mat: THREE.Material;
  base: number;
};

type StationLight = { l: THREE.Light; base: number };

// Three traverses invisible subtrees for matrix updates even though the
// renderer will skip their draw calls. A station owns all its children.
// Its first visible render (including warm-up) refreshes the whole subtree.
const StationRoot = extend(class extends THREE.Group {
  override updateMatrixWorld(force?: boolean) {
    if (this.visible) super.updateMatrixWorld(force);
  }
});

function applyVisibility(materials:Fadeable[],lights:StationLight[],active:number){
  for (const {mat,base} of materials){
    const uniforms=(mat as THREE.ShaderMaterial).uniforms;
    if(uniforms?.uFade)uniforms.uFade.value=active;
    else {
      mat.opacity=base*active*(mat.userData.mul ?? 1);
      // Only opt in for additive materials with no depth writes. Use
      // the final opacity so the echo can reappear on a reversal.
      if(mat.userData.omitAtZero)mat.visible=mat.opacity!==0;
    }
  }
  for(const {l,base} of lights)l.intensity=base*active;
}

/**
 * Wraps one station's 3D content: exclusive visibility (visible=false outside
 * the range so scenes never overlap), cross-fade via cached material opacity /
 * `uFade` uniforms, and a responsive uniform scale for narrow aspect ratios.
 * Children must never write material.opacity themselves.
 */
export default function StationGroup({
  id,
  children,
}: {
  id: StationKey;
  children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  const { progressRef, flyActiveRef } = useJourneyProgress();
  const list = useRef<Fadeable[]>([]);
  const lights = useRef<StationLight[]>([]);
  const strength=useRef(0);
  const size = useThree((s) => s.size);

  useLayoutEffect(()=>{list.current=[];},[children]);

  // Resolve visibility after the camera, before the child poses. Otherwise
  // entering a station draws every panel at its initial pose for one frame.
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    let active = stationActive(progressRef.current, id);
    if (id === "work" && progressRef.current < .16) active *= smooth((progressRef.current-.12)/.04);
    if (id === "work") active *= 1-smooth((progressRef.current-.233)/.037);
    if (id === "experience") active *= smooth((progressRef.current-.325)/.045) * (1-smooth((progressRef.current-.437)/.051));
    if (id === "skills") active *= 1-smooth((progressRef.current-.642)/.032);
    if (id === "work" && flyActiveRef.current) active = 1;
    const vis = active > 0.001;
    if (g.visible !== vis) g.visible = vis;
    strength.current=active;
    if(!vis)return;

    const aspect = size.width / size.height;
    if (id === "hero") {
      // portrait hero: keep the particle wave filling the whole screen (squeeze x to the width, stretch y to the height)
      const kr = Math.min(1, aspect / REF_ASPECT);
      g.scale.set(Math.min(1, kr * 1.3), 1 + 2.0 * portraitAmount(aspect), 1);
    } else {
      g.scale.setScalar(stationScale(id, aspect));
    }
    stationOrigin(id, size.width, size.height, g.scale.z, g.position);

    if (list.current.length === 0) {
      const mats = new Set<THREE.Material>();
      const ls: StationLight[] = [];
      g.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => mats.add(x));
        if ((o as THREE.Light).isLight) {
          const l = o as THREE.Light;
          if (l.userData.baseI === undefined) l.userData.baseI = l.intensity;
          ls.push({ l, base: l.userData.baseI });
        }
      });
      list.current = [...mats].map((mat) => {
        if (mat.userData.baseOpacity === undefined) {
          mat.userData.baseOpacity = mat.opacity;
          if (!(mat as THREE.ShaderMaterial).uniforms) mat.transparent = true;
        }
        return { mat, base: mat.userData.baseOpacity as number };
      });
      lights.current = ls;
    }
  },-5);

  // Children write the current frame's local opacity multipliers at
  // priority zero. Apply them once, after those child callbacks.
  useFrame(()=>{
    if(!ref.current?.visible)return;
    applyVisibility(list.current,lights.current,strength.current);
  });

  return (
    <StationRoot name={id} ref={ref} position={[0, 0, STATION_Z[id]]} visible={id === "hero"}>
      {children}
    </StationRoot>
  );
}
