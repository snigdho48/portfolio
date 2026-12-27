import { follow } from "./motion";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import CareerModel from "./CareerModels";
import { prefersReducedMotion } from "@/utils/heroCapabilities";
import { scrollNav } from "./scrollNav";
import { EXP_EVENT } from "./expScroll";
import { launch } from "./warp";
import { fx, expCam } from "./scrollFx";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import StationGroup from "./StationGroup";
import SoftPoints from "./SoftPoints";
import { getRadialGlow } from "./glow";
import { TEAL, CYAN, TEAL_LIGHT } from "./layout";
import { useJourneyProgress } from "./JourneyProgressContext";

import { portraitAmount } from "./portrait";
import MotionPoints from "./MotionPoints";
import { careerRig, LAND, sample, type Rig } from "./careerPath";
import { expBall, expImpact, expZoom, expTravel, expIndexAt, EXP_PLATEAU } from "./expTimeline";

const _p = new THREE.Vector3();

const UP = new THREE.Vector3(0, 1, 0);
const PULSES = 8;
const TRAIL = 4;

const _ta = new THREE.Vector3();
const _tb = new THREE.Vector3();
function tangentAt(rig: Rig, u: number, out: THREE.Vector3) {
  sample(rig, u + 0.012, _ta);
  sample(rig, u - 0.012, _tb);
  return out.subVectors(_ta, _tb).normalize();
}

/** Mutable animation state shared by the ball, trail, ribbon, nodes and effects (no React state). */
type Live = {
  q: number;
  zoom: number[];
  f: number;
  u: number;
  prevU: number;
  vel: number;
  dir: number;
  ball: THREE.Vector3;
  arrival: number;
  age: number;
  travel: number;
  speed: number;
  /** 0..1 push-in toward the light at the end of the journey. */
  warp: number;
};
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Smooths the pinned scroll progress, then derives ball position, node ignition and the
 * follow-cam (written to expCam, applied by CameraRig). Zoom-ins, fov and banking are
 * pure functions of progress, so scrolling back rewinds the whole shot.
 */
function Driver({ rig, live, rigRef }: { rig: Rig; live: Live; rigRef: RefObject<THREE.Group | null> }) {
  const { expTargetRef, expIndexRef, progressRef } = useJourneyProgress();
  const calm = useMemo(()=>prefersReducedMotion(),[]);
  const previousRole = useRef(-1);
  const cam = useRef({
    init: false,
    pos: new THREE.Vector3(),
    look: new THREE.Vector3(),
    fov: 45,
    roll: 0,
  });
  const tmp = useMemo(
    () => ({
      path: new THREE.Vector3(),
      tan: new THREE.Vector3(),
      tan2: new THREE.Vector3(),
      side: new THREE.Vector3(),
      fp: new THREE.Vector3(),
      fl: new THREE.Vector3(),
      np: new THREE.Vector3(),
      nl: new THREE.Vector3(),
      w: new THREE.Vector3(),
    }),
    [],
  );
  const velocity = useRef(0);
  useFrame(({ size }) => {
    if(progressRef.current<.27 || progressRef.current>.51){
      expCam.on=0;
      cam.current.init=false;
      velocity.current=0;
      expIndexRef.current=progressRef.current<.27?0:1;
      return;
    }
    const dt=fx.delta;
    const pa = size.width<=size.height ? 1 : portraitAmount(size.width / size.height);
    const cutting = performance.now() < scrollNav.cutUntil;
    // A large wheel flick can cross the entire gap before the camera
    // reaches the ribbon. Start the first model only as the light arrives.
    const arrival = calm || cutting ? 1 : THREE.MathUtils.smoothstep(progressRef.current,.382,.4);
    const target = expTargetRef.current * arrival;
    if(cutting || calm) velocity.current=0;
    expIndexRef.current = cutting ? target : calm ? EXP_PLATEAU[expIndexAt(target)] :
      THREE.MathUtils.clamp(follow(expIndexRef.current,target,velocity,dt,18,.75),0,1);
    const q = expIndexRef.current;
    const role = expIndexAt(q);
    if (role !== previousRole.current) {
      previousRole.current = role;
      window.dispatchEvent(new CustomEvent(EXP_EVENT,{detail:role}));
    }
    // eslint-disable-next-line react-hooks/immutability -- three.js objects are mutated per frame by design
    live.q = q;
    const f = expBall(q) - 1;
    live.f = f;
    const n = rig.nodeU.length;
    const g = Math.min(n, Math.max(0, f + 1));
    const i = Math.min(n - 1, Math.floor(g));
    const t = g - i;
    live.u = rig.uList[i] + (rig.uList[i + 1] - rig.uList[i]) * t;
    live.arrival = THREE.MathUtils.smoothstep(progressRef.current,.372,.393);
    live.age = expImpact(q);
    live.travel = expTravel(q);
    const v = dt > 0 ? (live.u - live.prevU) / dt : 0;
    live.prevU = live.u;
    live.vel += (v - live.vel) * (1-Math.exp(-dt*8));
    if (Math.abs(live.vel) > 0.004) live.dir += (Math.sign(live.vel) - live.dir) * (1-Math.exp(-dt*10));
    live.warp = launch(progressRef.current);
    live.speed += (live.travel * (0.4 + 0.6 * fx.boost) - live.speed) * (1-Math.exp(-dt*4));
    sample(rig, live.u, tmp.path);
    live.ball.copy(tmp.path);

    // ---- follow-cam: behind, above and slightly offset, looking ahead along the path ----
    tangentAt(rig, live.u, tmp.tan);
    tmp.side.crossVectors(tmp.tan, UP).normalize();
    tmp.fp.copy(tmp.path).addScaledVector(tmp.tan, -6.4).addScaledVector(tmp.side, 1.1);
    // eslint-disable-next-line react-hooks/immutability -- three.js objects are mutated per frame by design
    tmp.fp.y += 2.6;
    tmp.fl.copy(tmp.path).addScaledVector(tmp.tan, 5.2);
    tmp.fl.y += 0.15;
    const z = expZoom(q);
    live.zoom = z;
    let zs = 0;
    for (let k = 0; k < 3; k++) {
      if (z[k] < 0.0005) continue;
      const distance = 6.72 + pa * (size.height<745 ? 4.65 : 3.65);
      const aspect = size.width / size.height;
      // Leave a column of negative space for the story. On phones frame the
      // whole object above the copy, keeping the optical axis on the model.
      const shift = -.43 * distance * Math.tan(39 * Math.PI / 360) * Math.min(2.4, aspect) * (1-pa);
      tmp.np.copy(rig.nodePos[k]);
      tmp.nl.copy(tmp.np);
      tmp.np.x += .42 + shift;
      tmp.np.y += 2.22;
      tmp.np.z += distance;
      tmp.nl.x += shift;
      tmp.nl.y += .99;
      tmp.fp.lerp(tmp.np, z[k]);
      tmp.fl.lerp(tmp.nl, z[k]);
      zs += z[k];
    }
    // banking from how much the path turns ahead
    tangentAt(rig, live.u + 0.05, tmp.tan2);
    let dAng = Math.atan2(tmp.tan2.x, -tmp.tan2.z) - Math.atan2(tmp.tan.x, -tmp.tan.z);
    if (dAng > Math.PI) dAng -= 2 * Math.PI;
    if (dAng < -Math.PI) dAng += 2 * Math.PI;
    const rollT = calm ? 0 : Math.max(-.075, Math.min(.075, -dAng*.6)) * (1-zs);
    const fovT = 45 - 6 * zs + (3 * live.travel + fx.boost * live.travel) * (1 - zs);
    const c = cam.current;
    if (!c.init || cutting) {
      c.init = true;
      c.pos.copy(tmp.fp);
      c.look.copy(tmp.fl);
      c.fov = fovT;
      c.roll = rollT;
    } else {
      const k = calm ? 1 : 1 - Math.exp(-dt * 12);
      c.pos.lerp(tmp.fp, k);
      c.look.lerp(tmp.fl, k);
      c.fov += (fovT - c.fov) * k;
      c.roll += (rollT - c.roll) * k;
    }
    const grp = rigRef.current;
    if (grp) {
      grp.updateWorldMatrix(true,false);
      tmp.w.copy(c.pos).applyMatrix4(grp.matrixWorld);
      expCam.px = tmp.w.x;
      expCam.py = tmp.w.y;
      expCam.pz = tmp.w.z;
      tmp.w.copy(c.look).applyMatrix4(grp.matrixWorld);
      expCam.lx = tmp.w.x;
      expCam.ly = tmp.w.y;
      expCam.lz = tmp.w.z;
    }
    expCam.fov = c.fov;
    expCam.roll = c.roll;
    expCam.on = 1;
  },-4);
  return null;
}

/** Small light pulses flowing along the part of the path just ahead of the ball. */
function Pulses({ rig, live }: { rig: Rig; live: Live }) {
  const update = useMemo(
    () => (t: number, pos: Float32Array) => {
      for (let j = 0; j < PULSES; j++) {
        for (let k = 0; k < TRAIL; k++) {
          const fr = (((t * 0.045 + j / PULSES - k * 0.01) % 1) + 1) % 1;
          const u = live.u + fr * 0.2 - 0.02;
          sample(rig, u, _p);
          const i = (j * TRAIL + k) * 3;
          pos[i] = _p.x;
          pos[i + 1] = _p.y + 0.06;
          pos[i + 2] = _p.z;
        }
      }
    },
    [rig, live],
  );
  return <MotionPoints count={PULSES * TRAIL} update={update} size={0.16} opacity={0.7} />;
}

/** Flat road strip along the path (side = tangent x up). uv.x = across (-1.4..1.4, band edges at +-1), uv.y = along (0..1). */
function buildRibbon(rig: Rig) {
  const curve = rig.curve;
  const N = 480;
  const K = 7;
  const EXT = 1.4;
  const W = .42;
  const pos: number[] = [];
  const uvs: number[] = [];
  const ctr: number[] = [];
  const idx: number[] = [];
  const side = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const v = rig.u0 + s * (rig.u1 - rig.u0);
    curve.getPointAt(s, p);
    curve.getTangentAt(s, tan);
    side.crossVectors(tan, UP).normalize();
    for (let j = 0; j < K; j++) {
      const off = (j / (K - 1)) * 2 * EXT - EXT;
      pos.push(p.x + side.x * off * W, p.y + side.y * off * W + 0.01, p.z + side.z * off * W);
      uvs.push(off, v);
      ctr.push(p.x, p.y + 0.01, p.z);
    }
  }
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < K - 1; j++) {
      const a = i * K + j;
      const b = a + K;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute("aCtr", new THREE.Float32BufferAttribute(ctr, 3));
  g.setIndex(idx);
  return g;
}

const RIB_VERT = /* glsl */ `
attribute vec3 aCtr;
uniform float uHead;
varying vec2 vUv;
varying float vDist;
void main(){
  vUv = uv;
  // width taper toward the far end so the road narrows into the horizon instead of ending flat
  float tp = smoothstep(uHead - 0.2, uHead + 0.9, uv.y);
  vec3 pp = mix(position, aCtr, tp * 0.8);
  vec4 mv = modelViewMatrix * vec4(pp, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

/**
 * Crisp band that grows forward: only the part up to uHead is drawn, with a bright
 * leading edge. Behind the ball it recedes (dimmer), and everything fades with distance (fog).
 */
const RIB_FRAG = /* glsl */ `
uniform float uTime;
uniform float uFade;
uniform float uBall;
uniform float uHead;
varying vec2 vUv;
varying float vDist;
void main(){
  float a = abs(vUv.x);
  float s = vUv.y;
  float inside = 1.0 - smoothstep(0.975, 1.0, a);
  float body = (0.17 + 0.09 * (1.0 - a * a)) * inside;
  float edge = exp(-pow((a - 0.95) / 0.04, 2.0)) * inside;
  float glow = (1.0 - inside) * 0.16 * exp(-pow((a - 1.0) / 0.13, 2.0));
  float flow = s * 120.0 - uTime * 2.4;
  float st1 = pow(0.5 + 0.5 * sin(vUv.x * 7.5 + sin(s * 50.0 - uTime * 1.1) * 1.6 + flow * 0.35), 5.0);
  float st2 = pow(0.5 + 0.5 * sin(vUv.x * 13.0 - sin(s * 36.0 + uTime * 0.8) * 1.2 + flow * 0.6), 8.0);
  float streak = (st1 * 0.34 + st2 * 0.24) * inside * (1.0 - a * a * 0.6);
  float p = fract(s * 9.0 - uTime * 0.16);
  float packet = exp(-pow((p - 0.5) / 0.04, 2.0)) * inside * (0.32 - 0.2 * a);
  float headFade = 1.0 - smoothstep(uHead - 0.3, uHead + 0.9, s);
  float behind = mix(0.16, 1.0, smoothstep(uBall - 0.24, uBall - 0.01, s));
  float ahead = mix(1.0, 0.5, smoothstep(uBall, uHead, s));
  float fog = exp(-vDist * 0.03);
  float near = exp(-pow((s - uBall) / 0.012, 2.0)) * inside;
  vec3 teal = vec3(0.1, 0.78, 0.68);
  vec3 hot = vec3(0.72, 1.0, 0.95);
  vec3 col = teal * body + hot * (edge * 0.72 + streak * 0.48 + packet) + teal * glow * 1.3 + hot * near * 0.4;
  col *= headFade * behind * ahead * fog * smoothstep(0.4, 3.2, vDist) * 0.82;
  gl_FragColor = vec4(col, uFade);
}
`;

/** Ribbon road that grows ahead of the ball. */
function Path({ rig, live }: { rig: Rig; live: Live }) {
  const geom = useMemo(() => buildRibbon(rig), [rig]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: RIB_VERT,
        fragmentShader: RIB_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uTime: { value: 0 }, uFade: { value: 1 }, uBall: { value: 0 }, uHead: { value: 0.2 } },
      }),
    [],
  );
  useEffect(() => () => geom.dispose(), [geom]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(() => {
    // eslint-disable-next-line react-hooks/immutability -- three.js objects are mutated per frame by design
    mat.uniforms.uTime.value = fx.t;
    mat.uniforms.uBall.value = live.u;
    mat.uniforms.uHead.value = live.u + 0.4 + 0.12 * live.travel;
  });
  return <mesh geometry={geom} material={mat} renderOrder={2} frustumCulled={false} />;
}

const TRAIL_N = 44;
const TRAIL_VERT = /* glsl */ `
attribute float aK;
uniform float uPx;
uniform float uLen;
varying float vK;
void main(){
  vK = aK;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float sz = mix(1.0, 0.18, pow(aK, 0.7)) * 62.0 * (0.7 + uLen * 2.0);
  gl_PointSize = clamp(sz * uPx * (5.5 / max(1.0, -mv.z)), 1.0, 90.0 * uPx);
}
`;
const TRAIL_FRAG = /* glsl */ `
uniform float uFade;
uniform float uLen;
uniform float uArrival;
varying float vK;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float soft = pow(1.0 - d, 1.6);
  vec3 c = mix(vec3(0.85, 1.0, 0.97), vec3(0.08, 0.7, 0.62), pow(vK, 0.6));
  float a = soft * pow(1.0 - vK, 1.5) * (0.35 + uLen * 1.6);
  gl_FragColor = vec4(c, a * uFade * uArrival);
}
`;

/** Bright orb with halo and a comet-like trail: following the career path in both directions. */
function Ball({ rig, live }: { rig: Rig; live: Live }) {
  const gl = useThree((s) => s.gl);
  const glow = getRadialGlow();
  const group = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Sprite>(null);
  const core = useRef<THREE.Sprite>(null);
  const ring = useRef<THREE.Mesh>(null);
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL_N * 3), 3));
    const k = new Float32Array(TRAIL_N);
    for (let i = 0; i < TRAIL_N; i++) k[i] = i / (TRAIL_N - 1);
    g.setAttribute("aK", new THREE.BufferAttribute(k, 1));
    return g;
  }, []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: TRAIL_VERT,
        fragmentShader: TRAIL_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uFade: { value: 1 }, uPx: { value: 1 }, uLen: { value: 0 }, uArrival: {value:0} },
      }),
    [],
  );
  useEffect(() => () => geom.dispose(), [geom]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(() => {
    const t = fx.t;
    const g = group.current;
    if (!g || !g.parent?.visible) return;
    g.position.copy(live.ball);
    g.position.y += 0.12;
    const parked = Math.max(...live.zoom);
    g.scale.setScalar(live.arrival * (1 - .89 * parked) * (1-live.warp));
    const pulse = Math.sin(t * 2.2) * 0.5 + 0.5;
    halo.current?.scale.setScalar(1.5 + pulse * 0.3);
    core.current?.scale.setScalar(0.4 + pulse * 0.05);
    if (ring.current) ring.current.scale.setScalar(1 + ((t * 0.7) % 1) * 0.9);
    const len = 0.008 + Math.min(0.04, Math.abs(live.vel) * 0.05);
    // eslint-disable-next-line react-hooks/immutability -- three.js objects are mutated per frame by design
    mat.uniforms.uPx.value = gl.getPixelRatio();
    mat.uniforms.uLen.value = Math.min(1, len / 0.048);
    mat.uniforms.uArrival.value = live.arrival * (1-live.warp) * THREE.MathUtils.smoothstep(live.u,0,.026);
    const attr = geom.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < TRAIL_N; i++) {
      const k = i / (TRAIL_N - 1);
      const u = clamp01(live.u - live.dir * len * Math.pow(k, 1.15));
      sample(rig, u, _p);
      arr[i * 3] = _p.x;
      arr[i * 3 + 1] = _p.y + 0.12;
      arr[i * 3 + 2] = _p.z;
    }
    attr.needsUpdate = true;
  });
  return (
    <>
      <points geometry={geom} material={mat} frustumCulled={false} renderOrder={6} />
      <group ref={group} renderOrder={7}>
        <sprite ref={halo} scale={[1.5, 1.5, 1]} renderOrder={7}>
          <spriteMaterial map={glow} color={TEAL} transparent opacity={0.6} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
        </sprite>
        <mesh ref={ring} renderOrder={7}>
          <torusGeometry args={[0.2, 0.008, 8, 64]} />
          <meshBasicMaterial color={TEAL_LIGHT} transparent opacity={0.45} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} toneMapped={false} />
        </mesh>
        <sprite ref={core} scale={[0.4, 0.4, 1]} renderOrder={8}>
          <spriteMaterial map={glow} color="#ffffff" transparent opacity={1} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
        </sprite>
      </group>
    </>
  );
}

const SPARKS = 56;
const SPARK_VERT = /* glsl */ `
attribute vec4 aDir;
uniform float uAge;
uniform float uPx;
uniform vec3 uStart;
varying float vA;
void main(){
  float a = uAge;
  vec3 p = uStart + aDir.xyz * aDir.w * a;
  p.y -= 5.0 * a * a * 0.6;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(16.0 * uPx * (5.5 / max(1.0, -mv.z)) * (1.0 - a * 0.55), 1.0, 60.0 * uPx);
  vA = pow(max(0.0, 1.0 - a), 1.6);
}
`;
const SPARK_FRAG = /* glsl */ `
uniform float uFade;
varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float s = pow(1.0 - d, 1.5);
  gl_FragColor = vec4(mix(vec3(0.1, 0.8, 0.7), vec3(0.9, 1.0, 0.97), s), s * vA * uFade * .64);
}
`;

/** Landing: flash, two expanding ripples on the ground and a spray of sparks. All driven by scrubbed `live.age`. */
function Impact({ live }: { live: Live }) {
  const glow = getRadialGlow();
  const ring1 = useRef<THREE.Mesh>(null);
  const ring2 = useRef<THREE.Mesh>(null);
  const m1 = useRef<THREE.MeshBasicMaterial>(null);
  const m2 = useRef<THREE.MeshBasicMaterial>(null);
  const flash = useRef<THREE.Sprite>(null);
  const fm = useRef<THREE.SpriteMaterial>(null);
  const gl = useThree((s) => s.gl);
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    const d = new Float32Array(SPARKS * 4);
    for (let i = 0; i < SPARKS; i++) {
      const a = (i / SPARKS) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.4;
      const up = 0.35 + 0.65 * Math.abs(Math.sin(i * 78.233));
      const sp = 1.4 + 3.2 * Math.abs(Math.sin(i * 37.719));
      d[i * 4] = Math.cos(a) * (1 - up * 0.5);
      d[i * 4 + 1] = up * 1.6;
      d[i * 4 + 2] = Math.sin(a) * (1 - up * 0.5);
      d[i * 4 + 3] = sp;
    }
    g.setAttribute("aDir", new THREE.BufferAttribute(d, 4));
    return g;
  }, []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SPARK_VERT,
        fragmentShader: SPARK_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uFade: { value: 1 },
          uAge: { value: 0 },
          uPx: { value: 1 },
          uStart: { value: new THREE.Vector3(LAND[0], LAND[1] + 0.1, LAND[2]) },
        },
      }),
    [],
  );
  useEffect(() => () => geom.dispose(), [geom]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(() => {
    const landed = live.age > .001 && live.arrival > .999;
    const a = landed ? live.age : 0;
    // eslint-disable-next-line react-hooks/immutability -- three.js objects are mutated per frame by design
    mat.uniforms.uAge.value = landed ? a : 1;
    mat.uniforms.uPx.value = gl.getPixelRatio();
    const a2 = clamp01((a - 0.14) / 0.86);
    ring1.current?.scale.setScalar(0.2 + a * 1.7);
    ring2.current?.scale.setScalar(0.2 + a2 * 1.25);
    if (m1.current) m1.current.userData.mul = landed && a < 1 ? Math.pow(1 - a, 1.5) : 0;
    if (m2.current) m2.current.userData.mul = landed && a2 > 0 && a2 < 1 ? Math.pow(1 - a2, 1.5) * 0.8 : 0;
    flash.current?.scale.setScalar(2.6 * (1 - a * 0.5));
    if (fm.current) fm.current.userData.mul = landed ? .54*Math.sin(Math.PI*clamp01(a*2.7)) : 0;
  });
  const [lx, ly, lz] = LAND;
  return (
    <>
      <mesh ref={ring1} position={[lx, ly + 0.03, lz]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
        <ringGeometry args={[0.9, 1, 96]} />
        <meshBasicMaterial ref={m1} color={TEAL_LIGHT} transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} toneMapped={false} side={THREE.DoubleSide} forceSinglePass />
      </mesh>
      <mesh ref={ring2} position={[lx, ly + 0.03, lz]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
        <ringGeometry args={[0.93, 1, 96]} />
        <meshBasicMaterial ref={m2} color={TEAL} transparent opacity={0.8} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} toneMapped={false} side={THREE.DoubleSide} forceSinglePass />
      </mesh>
      <sprite ref={flash} position={[lx, ly + 0.2, lz]} scale={[2.6, 2.6, 1]} renderOrder={7}>
        <spriteMaterial ref={fm} map={glow} color="#d8fff8" transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
      </sprite>
      <points geometry={geom} material={mat} frustumCulled={false} renderOrder={7} />
    </>
  );
}

const LINES = 150;
/** Streaks flying past the camera on the fast travel segments; strength follows travel x scroll boost. */
/** Deterministic PRNG so render stays pure (same streak layout every mount). */
function seededRandom(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function SpeedLines({ live }: { live: Live }) {
  const lineRef = useRef<THREE.LineSegments>(null);
  const matRef = useRef<THREE.LineBasicMaterial>(null);
  const params = useMemo(() => {
    const a = new Float32Array(LINES * 4);
    const rnd = seededRandom(1337);
    for (let i = 0; i < LINES; i++) {
      a[i * 4] = rnd() * Math.PI * 2;
      a[i * 4 + 1] = 1.7 + Math.pow(rnd(), 0.7) * 7.5;
      a[i * 4 + 2] = rnd();
      a[i * 4 + 3] = 0.6 + rnd() * 0.8;
    }
    return a;
  }, []);
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(LINES * 6), 3));
    return g;
  }, []);
  useEffect(() => () => geom.dispose(), [geom]);
  useFrame(({ camera }) => {
    const ls = lineRef.current;
    if (!ls || !ls.parent?.visible) return;
    const strength = live.speed;
    if (matRef.current) matRef.current.userData.mul = strength > 0.02 ? Math.min(1, strength * .46) : 0;
    if (strength <= 0.02) return;
    const e = camera.matrixWorld.elements;
    const rx = e[0], ry = e[1], rz = e[2];
    const ux = e[4], uy = e[5], uz = e[6];
    const fx_ = -e[8], fy = -e[9], fz = -e[10];
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    const arr = geom.getAttribute("position") as THREE.BufferAttribute;
    const p = arr.array as Float32Array;
    const t = fx.t;
    for (let i = 0; i < LINES; i++) {
      const ang = params[i * 4], rad = params[i * 4 + 1], ph = params[i * 4 + 2], sp = params[i * 4 + 3];
      const d = 3 + (((ph + t * 0.55 * sp) % 1) + 1) % 1 * 30;
      const ca = Math.cos(ang) * rad, sa = Math.sin(ang) * rad;
      const bx = cx + fx_ * d + rx * ca + ux * sa;
      const by = cy + fy * d + ry * ca + uy * sa;
      const bz = cz + fz * d + rz * ca + uz * sa;
      const L = 0.5 + 5.5 * strength * sp;
      p[i * 6] = bx;
      p[i * 6 + 1] = by;
      p[i * 6 + 2] = bz;
      p[i * 6 + 3] = bx + fx_ * L;
      p[i * 6 + 4] = by + fy * L;
      p[i * 6 + 5] = bz + fz * L;
    }
    arr.needsUpdate = true;
  });
  return (
    <lineSegments ref={lineRef} geometry={geom} frustumCulled={false} renderOrder={5}>
      <lineBasicMaterial ref={matRef} color={TEAL_LIGHT} transparent opacity={0.55} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} toneMapped={false} />
    </lineSegments>
  );
}

export default function ExperienceTimeline() {
  const rig = careerRig;
  const rigRef = useRef<THREE.Group>(null);
  const live = useMemo<Live>(
    () => ({
      q: 0,
      zoom: [0,0,0],
      f: -1,
      u: 0,
      prevU: 0,
      vel: 0,
      dir: 1,
      ball: new THREE.Vector3(...LAND),
      arrival: 0,
      age: 0,
      travel: 0,
      speed: 0,
      warp: 0,
    }),
    [],
  );
  const gen = useMemo(
    () => (r: () => number) => {
      const p = rig.curve.getPointAt(r());
      return [p.x + (r() - 0.5) * 6, p.y + (r() - 0.5) * 3.2 + 0.4, p.z + (r() - 0.5) * 3] as [number, number, number];
    },
    [rig],
  );
  return (
    <StationGroup id="experience">
      <group ref={rigRef}>
        <Driver rig={rig} live={live} rigRef={rigRef} />
        {/* parallax particles hugging the path, plus deep dust and bokeh along the whole journey */}
        <SoftPoints count={600} box={[1, 1, 1]} gen={gen} size={0.02} sizeVar={0.026} opacity={0.9} drift={1.3} depthFade={0.012} seed={31} />
        <SoftPoints count={700} box={[34, 14, 74]} center={[0, 1, -32]} size={0.03} sizeVar={0.04} opacity={0.65} seed={41} depthFade={0.01} />
        <SoftPoints count={18} box={[26, 11, 70]} center={[0, 1.5, -32]} size={0.55} sizeVar={0.8} opacity={0.1} bokeh seed={43} depthFade={0.006} />
        <SoftPoints count={20} box={[30, 13, 70]} center={[0, 2, -34]} size={0.4} sizeVar={0.5} opacity={0.12} bokeh seed={47} depthFade={0.006} colors={[CYAN, TEAL]} />
        <Path rig={rig} live={live} />
        <Pulses rig={rig} live={live} />
        {rig.nodePos.map((p,i)=><CareerModel key={i} index={i} point={p} live={live}/>)}
        <Ball rig={rig} live={live} />
        <Impact live={live} />
        <SpeedLines live={live} />
      </group>
    </StationGroup>
  );
}
