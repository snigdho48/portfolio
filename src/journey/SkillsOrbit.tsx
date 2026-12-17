import { skillsFocus } from "./skillsFocus";
import { skillsTip } from "./skillsTip";
import { getSoftShadowTex } from "./softShadow";
import { isLowTier } from "@/utils/heroCapabilities";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { fx } from "./scrollFx";
import StationGroup from "./StationGroup";
import SoftPoints from "./SoftPoints";
import MotionPoints from "./MotionPoints";
import GravityWell from "./GravityWell";
import { getRadialGlow } from "./glow";
import { getCloud } from "./panelFx";
import { TEAL, TEAL_DEEP, TEAL_LIGHT, CYAN, ndcToLocal, SUN_NDC, SUN_D } from "./layout";
import { TECH_ICONS } from "./techIcons";
import SkillWorld from "./SkillWorld";
import { useJourneyProgress } from "./JourneyProgressContext";
import { ORBITS, SQ, orbitQ } from "./skillOrbits";
import { orbitReveal } from "./warp";
import { saCollapse } from "./transitions";

/**
 * Planets share a single angular speed to keep the labels separated.
 * The selected world can pull the camera in as its terrain rotates.
 */

/** Sun centre (NDC at depth 12) - right half of the frame, like the reference. */
const CORE = ndcToLocal(SUN_NDC[0], SUN_NDC[1], SUN_D);
const DIST = SUN_D;

const W0 = 0.3;


type Item = {
  key?: string;
  label: string;
  size: number;
  /** orbit index (planets) */
  orbit: number;
  phase: number;
  ring?: boolean;
  /** moons: index of the parent item, orbit radius around it, angular speed */
  parent?: number;
  mr?: number;
  mw?: number;
};

const PLANETS: Item[] = [
  { key: "python", label: "Python", size: 1.0, orbit: 0, phase: 0 },
  { key: "django", label: "Django", size: 1.1, orbit: 0, phase: Math.PI },
  { key: "react", label: "React", size: 1.1, orbit: 1, phase: 4.24, ring: true },
  { key: "docker", label: "Docker", size: 1.1, orbit: 1, phase: 4.24 + Math.PI },
  { key: "aws", label: "AWS", size: 1.1, orbit: 2, phase: 5.27 },
  { key: "flutter", label: "Flutter", size: 1.1, orbit: 2, phase: 5.27 + Math.PI },
];
const MOONS: Item[] = [
  { key: "postgresql", label: "PostgreSQL", size: 0.65, orbit: -1, phase: 0.3, parent: 1, mr: 0.78, mw: 1.5 },
  { label: "Nginx", size: 0.65, orbit: -1, phase: 2.0, parent: 3, mr: 0.85, mw: 1.2 },
  { label: "Linux", size: 0.65, orbit: -1, phase: 4.0, parent: 4, mr: 1.0, mw: 1.0 },
  { label: "Firebase", size: 0.65, orbit: -1, phase: 1.0, parent: 5, mr: 1.0, mw: 0.85 },
];
const ITEMS: Item[] = [...PLANETS, ...MOONS];
const N = ITEMS.length;

/** Shared quaternions / vectors (module level => no per-frame allocation). */
const tv = new THREE.Vector3();
const qSway = new THREE.Quaternion();
const eSway = new THREE.Euler();
const sk = { e: 1, c: 0 };
const condR = (c: number) => Math.pow(1 - c, 1.4);
const condSpin = (c: number) => c * 1.4;
const smooth01 = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

function makeWorldMark(c: Item): THREE.CanvasTexture {
  const icon = c.key ? TECH_ICONS[c.key] : undefined;
  const S = c.size > 1 ? 512 : 384;
  const k = S / 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(k, k);
  const W = 512;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  (ctx as unknown as { letterSpacing: string }).letterSpacing = "2px";
  if (icon) {
    const L = 214;
    ctx.save();
    ctx.translate(W / 2 - L / 2, 106);
    ctx.scale(L / 24, L / 24);
    ctx.fillStyle = "rgba(240,246,247,0.96)";
    ctx.shadowColor = "rgba(150,255,240,0.55)";
    ctx.shadowBlur = 18;
    ctx.fill(new Path2D(icon.path));
    ctx.restore();
    ctx.fillStyle = "rgba(244,248,249,0.96)";
    ctx.font = "700 58px 'IBM Plex Sans', Arial, sans-serif";
    ctx.fillText(icon.label.toUpperCase(), W / 2, 368, W - 164);
  } else {
    // text-only chip for CV skills without a bundled logo: label large and centred
    ctx.fillStyle = "rgba(244,248,249,0.97)";
    let fs = 118;
    ctx.font = `700 ${fs}px 'IBM Plex Sans', Arial, sans-serif`;
    const wmax = W - 110;
    const w = ctx.measureText(c.label.toUpperCase()).width;
    if (w > wmax) {
      fs = Math.floor((fs * wmax) / w);
      ctx.font = `700 ${fs}px 'IBM Plex Sans', Arial, sans-serif`;
    }
    ctx.shadowColor = "rgba(150,255,240,0.5)";
    ctx.shadowBlur = 16;
    ctx.fillText(c.label.toUpperCase(), W / 2, W / 2 + 6, wmax);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Orbit paths: thin glowing ellipses on the tilted orbital planes. */
function OrbitLines() {
  const groups = useRef<(THREE.Group | null)[]>([]);
  const mats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const halos = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  useFrame(() => {
    const e = 1 - Math.pow(1 - sk.e, 2.2);
    for (let i = 0; i < ORBITS.length; i++) {
      const g = groups.current[i];
      if (!g || !g.parent?.parent?.visible) continue;
      g.scale.setScalar(Math.max(1e-4, e * condR(sk.c)));
      g.rotation.z = ORBITS[i].zeta + condSpin(sk.c);
      const m = mats.current[i];
      const h = halos.current[i];
      if (m) m.userData.mul = e;
      if (h) h.userData.mul = e;
    }
  });
  return (
    <group position={CORE}>
      {ORBITS.map((o, i) => (
        <group
          key={i}
          ref={(el) => {
            groups.current[i] = el;
          }}
          rotation={[o.tau, 0, o.zeta]}
        >
          <mesh rotation={[Math.PI / 2, 0, 0]} scale={[SQ, 1, 1]} renderOrder={3}>
            <torusGeometry args={[o.r, 0.011, 6, 260]} />
            <meshBasicMaterial
              ref={(el) => {
                mats.current[i] = el;
              }}
              color={i % 2 ? TEAL_LIGHT : CYAN}
              transparent
              opacity={0.62 - i * 0.05}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              fog={false}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} scale={[SQ, 1, 1]} renderOrder={3}>
            <torusGeometry args={[o.r, 0.07, 6, 260]} />
            <meshBasicMaterial
              ref={(el) => {
                halos.current[i] = el;
              }}
              color={TEAL_DEEP}
              transparent
              opacity={0.13}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              fog={false}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Asteroid-belt dust drifting on the same orbits (Kepler speeds). */
const DUST = 110;
function dustUpdate(t: number, pos: Float32Array) {
  const e = 1 - Math.pow(1 - sk.e, 2.2);
  for (let i = 0; i < DUST; i++) {
    const o = i % ORBITS.length;
    const r = ORBITS[o].r + (((i * 37) % 17) / 17 - 0.5) * 0.5;
    const th = i * 2.399 + W0 * t - (1 - e) * 2.4 + condSpin(sk.c);
    tv.set(Math.cos(th) * r * SQ, 0, Math.sin(th) * r).applyQuaternion(orbitQ[o]).multiplyScalar(e * condR(sk.c));
    const k = i * 3;
    pos[k] = CORE.x + tv.x;
    pos[k + 1] = CORE.y + tv.y;
    pos[k + 2] = CORE.z + tv.z;
  }
}

function Planets() {
  const root = useRef<THREE.Group>(null);
  const { progressRef } = useJourneyProgress();
  const grp = useRef<(THREE.Group | null)[]>([]);
  const pieces = useRef<(THREE.Object3D | null)[][]>(ITEMS.map(() => []));
  const P = useMemo(() => ITEMS.map(() => new THREE.Vector3()), []);
  const [fontsReady, setFontsReady] = useState(0);
  const glow = getRadialGlow();
  const hoverIdx = useRef(-1);
  const tipKey = useRef("");
  const ptr = useRef({ x: 0, y: 0 });
  const tipV = useRef(new THREE.Vector3());
  const hov = useRef<number[]>(ITEMS.map(() => 0));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skillsFocus.idx = -1;
    };
    const onClick = () => {
      if (skillsFocus.idx >= 0 && performance.now() - skillsFocus.setAt > 80) skillsFocus.idx = -1;
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onClick);
      skillsFocus.idx = -1;
      skillsTip.hide();
      document.body.style.cursor = "";
    };
  }, []);

  useEffect(() => {
    let live = true;
    void document.fonts
      ?.load("700 52px 'IBM Plex Sans'")
      .then(() => live && setFontsReady(1))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const textures = useMemo(() => {
    void fontsReady;
    return ITEMS.map(makeWorldMark);
  }, [fontsReady]);
  useEffect(() => () => textures.forEach((t) => t.dispose()), [textures]);
  const coreWorld = useMemo(()=>new THREE.Vector3(),[]);
  const connections = useMemo(()=>new THREE.BufferAttribute(new Float32Array(MOONS.length*6),3),[]);
  const fadeV = useMemo(() => new THREE.Vector3(), []);
  const tbRef = useRef({ v: 0, n: 0 });
  useFrame((state) => {
    const r = root.current;
    const active = r?.parent?.visible;
    if (!active || progressRef.current > .613 || progressRef.current < .582) {
      skillsFocus.idx = -1;
      if (tipKey.current) {
        tipKey.current = "";
        skillsTip.hide();
      }
      if (hoverIdx.current >= 0) {
        hoverIdx.current = -1;
        skillsTip.hide();
        document.body.style.cursor = "";
      }
      if (!active) return;
    }
    const t = fx.t;
    if (!r) return;
    r.localToWorld(coreWorld.copy(CORE));
    const em = orbitReveal(progressRef.current);
    const cc = saCollapse(progressRef.current);
    sk.e = em;
    sk.c = cc;
    const eR = 1 - Math.pow(1 - em, 2.2);
    const eS = smooth01((em - 0.15) / 0.7) * (1 - 0.85 * smooth01(cc));
    const camQ = state.camera.quaternion;
    const tbs = tbRef.current;
    if (state.size.width / state.size.height < 0.9) {
      if (++tbs.n % 20 === 1) {
        const copy = document.querySelector("#skills .journey-eyebrow");
        tbs.v = copy ? copy.getBoundingClientRect().top : 0;
      }
    } else tbs.v = 0;
    for (let i = 0; i < N; i++) {
      const it = ITEMS[i];
      const g = grp.current[i];
      if (!g) continue;
      const p = P[i];
      if (it.parent === undefined) {
        const o = ORBITS[it.orbit];
        const th = it.phase + W0 * t - (1 - eR) * 2.4 + condSpin(cc);
        p.set(Math.cos(th) * o.r * SQ, 0, Math.sin(th) * o.r).applyQuaternion(orbitQ[it.orbit]).multiplyScalar(eR * condR(cc));
        // eslint-disable-next-line react-hooks/immutability -- three.js objects are mutated per frame by design
        p.x += CORE.x;
        p.y += CORE.y;
        p.z += CORE.z;
      } else {
        const pp = P[it.parent];
        const th = it.phase + (it.mw ?? 1) * t;
        // Keep the moon on the trailing side, with a shallow depth orbit.
        // This leaves both marks legible even at the far end of the ellipse.
        const bearing = Math.atan2(pp.y-CORE.y,pp.x-CORE.x);
        const tangent = bearing + 1.65 + .28*Math.cos(th);
        const mr = (1.04 + .17*(it.mr ?? 1)) * eR * condR(cc)
          * Math.pow(Math.max(.5,-pp.z/DIST),.6);
        tv.set(Math.cos(tangent)*mr, Math.sin(tangent)*mr, .24*mr*Math.sin(th));
        p.copy(pp).add(tv);
        const start = 2*(i-PLANETS.length);
        connections.setXYZ(start,pp.x,pp.y,pp.z);
        connections.setXYZ(start+1,p.x,p.y,p.z);
      }
      const persp = Math.pow(Math.min(1.6, Math.max(0.5, -p.z / DIST)), 0.6);
      const sc = Math.max(1e-4, it.size * persp * eS);
      const hTarget = hoverIdx.current === i || skillsFocus.idx === i ? 1 : 0;
      hov.current[i] += (hTarget - hov.current[i]) * 0.15;
      g.position.copy(p);
      let tf = 1;
      if (tbs.v > 0) {
        // On phones the copy sits below the orbit.
        g.getWorldPosition(fadeV);
        fadeV.project(state.camera);
        const py = (1 - fadeV.y) * 0.5 * state.size.height;
        tf = smooth01((tbs.v - py) / 64);
      }
      g.scale.setScalar(Math.max(1e-4, sc * tf * (1 + hov.current[i] * 0.14)));
      if (skillsFocus.idx === i) g.getWorldPosition(skillsFocus.pos);
      // Keep the mark facing the camera as the surface turns.
      const ph = i * 1.7;
      eSway.set(0.09 * Math.sin(t * 0.37 + ph * 1.3), 0.12 * Math.sin(t * 0.45 + ph), 0.07 * Math.sin(t * 0.3 + ph));
      qSway.setFromEuler(eSway);
      g.quaternion.copy(camQ).multiply(qSway);
      const base = (p.z < CORE.z ? 3.1 : 8) + (p.z + 40) * 0.01;
      const ps = pieces.current[i];
      for (let j = 0; j < ps.length; j++) {
        const o = ps[j];
        if (o) o.renderOrder = base + j * 0.0001;
      }
    }
    // eslint-disable-next-line react-hooks/immutability -- upload the dynamic moon positions
    connections.needsUpdate = true;
    // Tooltip follows the hovered planet (pointer) or, when none, the focused planet (projected); hidden otherwise.
    const hi = hoverIdx.current;
    const fi = skillsFocus.idx;
    const ti = hi >= 0 ? hi : fi;
    const key = hi >= 0 ? `h${hi}` : fi >= 0 ? `f${fi}` : "";
    if (key !== tipKey.current) {
      tipKey.current = key;
      if (ti >= 0) skillsTip.show(ITEMS[ti].label, ptr.current.x, ptr.current.y);
      else skillsTip.hide();
    }
    if (hi >= 0) {
      skillsTip.move(ptr.current.x, ptr.current.y);
    } else if (fi >= 0) {
      const gf = grp.current[fi];
      if (gf) {
        const v = tipV.current;
        gf.getWorldPosition(v);
        v.project(state.camera);
        const rc = state.gl.domElement.getBoundingClientRect();
        skillsTip.move(rc.left + (v.x * 0.5 + 0.5) * rc.width + 70, rc.top + (-v.y * 0.5 + 0.5) * rc.height - 30);
      }
    }
  });

  const reg = (i: number, j: number) => (el: THREE.Object3D | null) => {
    pieces.current[i][j] = el;
  };
  return (
    <group ref={root}>
      <lineSegments frustumCulled={false} renderOrder={1}>
        <bufferGeometry><primitive attach="attributes-position" object={connections}/></bufferGeometry>
        <lineBasicMaterial color="#99def2" transparent opacity={.42} depthWrite={false}/>
      </lineSegments>
      {ITEMS.map((it, i) => (
        <group
          key={it.label}
          ref={(el) => {
            grp.current[i] = el;
          }}
          onPointerOver={(e) => {
            if (!root.current?.parent?.visible || progressRef.current < .582 || progressRef.current > .613) return;
            e.stopPropagation();
            hoverIdx.current = i;
            document.body.style.cursor = "pointer";
            ptr.current.x = e.nativeEvent.clientX;
            ptr.current.y = e.nativeEvent.clientY;
          }}
          onPointerMove={(e) => {
            if (hoverIdx.current === i) {ptr.current.x = e.nativeEvent.clientX; ptr.current.y = e.nativeEvent.clientY;}
          }}
          onPointerOut={() => {
            if (hoverIdx.current === i) {
              hoverIdx.current = -1;
              document.body.style.cursor = "";
              skillsTip.hide();
            }
          }}
          onClick={(e) => {
            if (!root.current?.parent?.visible || progressRef.current < .582 || progressRef.current > .613) return;
            e.stopPropagation();
            hoverIdx.current = -1;
            document.body.style.cursor = "";
            skillsFocus.idx = skillsFocus.idx === i ? -1 : i;
            window.dispatchEvent(new CustomEvent("skill:select", { detail: i }));
            skillsFocus.setAt = performance.now();
          }}
        >
          <sprite raycast={()=>null} position={[0, -0.6, -0.08]} scale={[1.55, 0.5, 1]} visible={!isLowTier()}>
            <spriteMaterial map={getSoftShadowTex()} transparent opacity={0.3} depthWrite={false} fog={false} />
          </sprite>
          <sprite raycast={()=>null} ref={reg(i, 0)} position={[0, 0, -0.05]} scale={[2.1, 2.1, 1]}>
            <spriteMaterial map={glow} color={TEAL} transparent opacity={it.parent === undefined ? 0.2 : 0.14} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
          </sprite>
          {it.ring && (
            <group rotation={[1.0, 0, 0.3]}>
              <mesh ref={reg(i, 1)}>
                <torusGeometry args={[0.92, 0.014, 8, 120, Math.PI]} />
                <meshBasicMaterial color={TEAL_LIGHT} transparent opacity={0.6} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} toneMapped={false} />
              </mesh>
              <mesh ref={reg(i, 3)} rotation={[0, 0, Math.PI]}>
                <torusGeometry args={[0.92, 0.014, 8, 120, Math.PI]} />
                <meshBasicMaterial color={TEAL_LIGHT} transparent opacity={0.3} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} toneMapped={false} />
              </mesh>
            </group>
          )}
          <SkillWorld register={reg(i,2)} texture={textures[i]} index={i} core={coreWorld}/>
          {it.ring && (
            <group rotation={[1.0, 0, 0.3]}>
              <mesh ref={reg(i, 4)}>
                <torusGeometry args={[0.92, 0.018, 8, 120, Math.PI]} />
                <meshBasicMaterial color="#d8fff8" transparent opacity={0.85} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} toneMapped={false} />
              </mesh>
            </group>
          )}
        </group>
      ))}
    </group>
  );
}

/** Faint nebula clouds far behind the system (parallax against the stars and planets as the camera drifts). */
const NEB: Array<{ p: [number, number, number]; s: number; c: string; o: number; k: number; w: number }> = [
  { p: [-3, 2.5, -30], s: 26, c: TEAL_DEEP, o: 0.26, k: 0, w: 0.012 },
  { p: [10, -2, -34], s: 30, c: "#1d4a9a", o: 0.2, k: 1, w: -0.009 },
  { p: [3, 5, -40], s: 38, c: "#3a2f8f", o: 0.15, k: 2, w: 0.007 },
  { p: [-9, -4, -27], s: 20, c: TEAL, o: 0.12, k: 1, w: -0.014 },
  { p: [13, 3.5, -27], s: 18, c: "#0a6e8f", o: 0.18, k: 0, w: 0.011 },
  { p: [4, -6, -36], s: 28, c: "#17607a", o: 0.14, k: 2, w: -0.008 },
];
function Nebula() {
  const refs = useRef<(THREE.Sprite | null)[]>([]);
  useFrame(() => {
    const t = fx.t;
    for (let i = 0; i < NEB.length; i++) {
      const s = refs.current[i];
      if (s && s.parent?.visible) s.material.rotation = t * NEB[i].w + i;
    }
  });
  return (
    <>
      {NEB.map((n, i) => (
        <sprite
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          position={n.p}
          scale={[n.s, n.s, 1]}
          renderOrder={0}
        >
          <spriteMaterial map={getCloud(n.k)} color={n.c} transparent opacity={n.o} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
        </sprite>
      ))}
    </>
  );
}

export default function SkillsOrbit() {
  return (
    <StationGroup id="skills">
      <Nebula />
      {/* starfield layers at different depths => parallax */}
      <SoftPoints count={520} box={[26, 12, 12]} center={[2, 0, -13]} size={0.02} sizeVar={0.02} opacity={0.5} seed={51} />
      <SoftPoints count={1100} box={[70, 36, 30]} center={[3, 0, -26]} size={0.03} sizeVar={0.05} opacity={0.75} seed={61} colors={["#d6ecff", "#8fd8ff"]} depthFade={0.004} />
      <SoftPoints count={260} box={[16, 9, 6]} center={[CORE.x, CORE.y, CORE.z]} size={0.028} sizeVar={0.03} opacity={0.8} seed={57} />
      <SoftPoints count={10} box={[18, 9, 8]} center={[2, 0, -9]} size={0.55} sizeVar={0.7} opacity={0.12} bokeh seed={53} depthFade={0.004} />
      <OrbitLines />
      <GravityWell center={CORE} />
      <Planets />
      <MotionPoints count={DUST} update={dustUpdate} size={0.1} opacity={0.65} />
    </StationGroup>
  );
}
