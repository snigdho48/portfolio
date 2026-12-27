import * as THREE from "three";
import { projects } from "@/data/portfolio";
import { REF_ASPECT, STATION_Z, ndcToLocal, halfH, halfW, smooth } from "./layout";

/**
 * Project panels on a curved path receding to the back-left.
 * Authored in screen space (NDC at depth d) so the front panel reads
 * ~48% of a 1440x900 viewport and the chain stays right of the copy column.
 */
export const PANEL_FADE_START = .67;
export const PANEL_W = 4.4;
export const PANEL_H = 2.75;

const FRONT_DEPTH = 8;

/** Real screenshots first so the nearest panels are always real captures. */
export function ordered() {
  return [...projects].sort(
    (a, b) =>
      Number(!!a.screenshots[0]?.isPlaceholder) -
      Number(!!b.screenshots[0]?.isPlaceholder),
  );
}

export type WorkPanelDatum = {
  slug: string;
  title: string;
  coverSrc: string;
  coverFramed: boolean;
  /** Extra real screenshots, cycled on hover. */
  altSrcs: string[];
  isPlaceholder: boolean;
  /** Station-local position. */
  position: THREE.Vector3;
  /** World-space (for fly-to). */
  flyPosition: THREE.Vector3;
  lookAt: THREE.Vector3;
  width: number;
  height: number;
  rotY: number;
  bright: number;
  index: number;
};

export function getWorkPanelData(): WorkPanelDatum[] {
  const list = ordered();
  return list.map((project, i) => {
    const d = depthForOffset(i);
    pathAt(d, _p);
    const position = ndcToLocal(_p.nx, _p.ny, d);
    const rotY = _p.rotY;
    pathAt(FRONT_DEPTH, _p);
    const front = ndcToLocal(_p.nx, _p.ny, FRONT_DEPTH);
    const rot0 = _p.rotY;
    const world = front.clone().add(new THREE.Vector3(0, 0, STATION_Z.work));
    const normal = new THREE.Vector3(Math.sin(rot0), 0, Math.cos(rot0));
    const cover = project.screenshots[0];
    return {
      slug: project.slug,
      title: project.title,
      coverSrc: cover?.src ?? `/projects/placeholders/${project.slug}-1.svg`,
      coverFramed: !!cover?.framed,
      altSrcs: project.screenshots.slice(1).filter((x) => !x.isPlaceholder).map((x) => x.src),
      isPlaceholder: cover?.isPlaceholder ?? true,
      position,
      flyPosition: world.clone().add(normal.multiplyScalar(4.4)),
      lookAt: world,
      width: PANEL_W,
      height: PANEL_H,
      rotY,
      bright: brightness(i),
      index: i,
    };
  });
}

/**
 * The winding light path (the Round-14 curve, shifted up/left so the front panel sits mid-frame), as NDC + depth:
 * from far back-left it swoops down and across to the front-right. The ends are extended well past both screen
 * edges (and the wider dive field of view). The panels are positioned ON this curve.
 */
const PATH_DX = -0.05;
const PATH_DY = 0.4;
const PATH_NDC: Array<[number, number, number]> = [
  [-3.5, 0.35, 80],
  [-2.2, 0.20, 60],
  [-0.16, 0.33, 50],
  [0.38, 0.34, 46],
  [0.53, 0.28, 42],
  [0.39, 0.21, 38],
  [0.12, 0.17, 34],
  [-0.105, -0.02, 22],
  [0.015, -0.3, 14],
  [0.28, -0.52, 9.6],
  [0.6, -0.7, 7.2],
  [0.8, -0.72, 6.0],
  [1.3, -0.76, 5.4],
  [2.2, -0.8, 4.8],
  [3.5, -0.82, 4.2],
].map(([x, y, d]) => [x + PATH_DX, y + PATH_DY, d] as [number, number, number]);

// Sample the same path the panels follow. Fitting a second spline after
// projecting into world space would let the light drift off the bends.
export function createRibbonCurve() {
  ensureTable();
  const line = new THREE.CatmullRomCurve3(
    Array.from(td, (d, i) => ndcToLocal(tx![i], ty[i], d)),
  );
  line.arcLengthDivisions = TBL;
  return line;
}

/** Lookup table of the path in (ndc x, ndc y, depth), depth strictly decreasing along it. */
const TBL = 600;
let tx: Float32Array | null = null;
let ty: Float32Array;
let td: Float32Array;
const distance = new Float64Array(TBL + 1);
let frontDistance = 0;
function ensureTable() {
  if (tx) return;
  const c = new THREE.CatmullRomCurve3(PATH_NDC.map(([x, y, d]) => new THREE.Vector3(x, y, d)), false, "centripetal");
  tx = new Float32Array(TBL + 1);
  ty = new Float32Array(TBL + 1);
  td = new Float32Array(TBL + 1);
  const v = new THREE.Vector3();
  let last = Infinity;
  for (let i = 0; i <= TBL; i++) {
    c.getPoint(i / TBL, v);
    // keep depth monotone (guards against tiny overshoot)
    const d = Math.min(v.z, last - 1e-4);
    last = d;
    tx[i] = v.x;
    ty[i] = v.y;
    td[i] = d;
    if (!i) continue;
    // Projected arc length keeps the speed even around the bends. Log depth
    // accounts for the change in apparent size when travelling toward us.
    const length = Math.hypot((tx[i]-tx[i-1])*REF_ASPECT, ty[i]-ty[i-1], .48*Math.log(td[i-1]/d));
    distance[i] = distance[i-1] + length;
    if (td[i-1] >= FRONT_DEPTH && d < FRONT_DEPTH) {
      frontDistance = distance[i-1] + length*(td[i-1]-FRONT_DEPTH)/(td[i-1]-d);
    }
  }
}
function lookup(d: number, out: number[]) {
  ensureTable();
  const dd = Math.min(td[0] - 0.01, Math.max(td[TBL] + 0.01, d));
  let lo = 0;
  let hi = TBL;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (td[m] > dd) lo = m;
    else hi = m;
  }
  const f = (td[lo] - dd) / Math.max(1e-6, td[lo] - td[hi]);
  out[0] = tx![lo] + (tx![hi] - tx![lo]) * f;
  out[1] = ty[lo] + (ty[hi] - ty[lo]) * f;
}
const _a = [0, 0];
const _b = [0, 0];
/** Panel centre (NDC) on the path at depth d, and the yaw that follows the path tangent (subtle). */
export function pathAt(d: number, out: { nx: number; ny: number; rotY: number }) {
  lookup(d, _a);
  lookup(d - 0.6, _b);
  out.nx = _a[0];
  out.ny = _a[1];
  const dx = _b[0] * halfW(d - 0.6) - _a[0] * halfW(d);
  const ang = Math.atan2(dx, 0.6);
  out.rotY = -0.35 * Math.min(1.2, Math.max(0, ang));
  return out;
}
const _p = { nx: 0, ny: 0, rotY: 0 };
export type PanelPose = {
  x: number;
  y: number;
  z: number;
  rotY: number;
  bright: number;
  /** 0 hidden .. 1 fully visible */
  fade: number;
  /** 1 when this panel is the active (front) one */
  front: number;
  scale: number;
};

// Queue positions have a shared derivative through zero. Screens spread
// apart near the viewer and continue accelerating along the outgoing arc.
function depthForOffset(offset: number) {
  ensureTable();
  const travel = offset >= 0
    ? .315 * offset + .30 * (1 - Math.exp(-offset))
    : .615 * offset - 1.95 * offset * offset;
  const goal = THREE.MathUtils.clamp(frontDistance - travel, 0, distance[TBL]);
  let lo = 0, hi = TBL;
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1;
    if (distance[mid] < goal) lo = mid;
    else hi = mid;
  }
  return THREE.MathUtils.lerp(td[lo], td[hi], (goal-distance[lo])/(distance[hi]-distance[lo]));
}

const brightness = (s: number) => .28 + .72 / (1 + .44*s*s);

/** A signed, continuous offset: positive behind, negative passing the camera. */
export function panelPose(s: number, o: PanelPose): PanelPose {
  if (s <= -1 || s >= 9.5) {
    o.fade = o.front = 0;
    return o;
  }
  const d = depthForOffset(s);
  pathAt(d, _p);
  const behind = Math.max(0, s);
  const leaving = Math.max(0, -s);
  o.x = _p.nx * halfW(d);
  o.y = _p.ny * halfH(d);
  o.z = -d;
  o.rotY = _p.rotY - .22 * smooth(leaving);
  o.bright = brightness(behind);
  o.front = 1 - smooth(Math.abs(s));
  o.scale = 1 - .025 * behind - .04 * smooth(leaving);
  o.fade = (1 - smooth((leaving-PANEL_FADE_START)/(1-PANEL_FADE_START))) * (1 - smooth((behind-4.5)/5));
  return o;
}
