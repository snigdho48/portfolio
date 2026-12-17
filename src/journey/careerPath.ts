import * as THREE from "three";

/**
 * Long path in station-local space (camera looks down -Z). The ribbon is a flat road
 * strip: it starts where the ball lands, then snakes forward (left, right, left)
 * with a node at each milestone. Smooth wide curves, so the ribbon never folds.
 */
const NODES: Array<[number, number, number]> = [
  [-1.6, -1.0, -17],
  [3.4, -0.6, -33],
  [-2.4, 0.0, -49],
];
const PATH: Array<[number, number, number]> = [
  [0.0, -1.2, -6],
  [0.5, -1.2, -9.5],
  [-0.6, -1.1, -13.2],
  NODES[0],
  [-0.4, -0.9, -21.5],
  [1.9, -0.8, -27],
  NODES[1],
  [2.2, -0.4, -38],
  [-0.2, -0.2, -43.5],
  NODES[2],
  [-1.6, 0.2, -55],
  [0.4, 0.5, -62],
];

/** Runway behind the landing point (extends behind the camera) and continuation past Present to the horizon. Never visible as an end. */
const PRE: Array<[number, number, number]> = [
  [0.9, -1.3, 26],
  [0.2, -1.3, 15],
  [-0.4, -1.25, 6],
  [-0.1, -1.2, -1],
];
const POST: Array<[number, number, number]> = [
  [1.4, 0.8, -69],
  [0.6, 1.0, -77],
  [-0.9, 1.2, -86],
  [-0.2, 1.3, -97],
  [1.4, 1.4, -110],
  [0.6, 1.5, -125],
  [-0.6, 1.5, -142],
];
const PATH_EXT = [...PRE, ...PATH, ...POST];
const I0 = PRE.length;
const I1 = PRE.length + PATH.length - 1;

/** Ripple sits on the ground where the ball lands. */
export const LAND: [number, number, number] = PATH[0];
const SAMPLES = 900;

export type Rig = {
  curve: THREE.CatmullRomCurve3;
  /** u range covered by pts: 0 = landing point, 1 = end of the milestone path; the rest is runway / continuation. */
  u0: number;
  u1: number;
  /** Arc-length spaced samples (xyz), index / SAMPLES = ribbon u. */
  pts: Float32Array;
  nodePos: THREE.Vector3[];
  nodeU: number[];
  /** Ball stops: landing point then each node (u along the ribbon). */
  uList: number[];
};
function makeRig(): Rig {
  const curve = new THREE.CatmullRomCurve3(
    PATH_EXT.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    false,
    "centripetal",
  );
  const sp = curve.getSpacedPoints(SAMPLES);
  const nearest = (v: THREE.Vector3) => {
    let best = 0;
    let bd = Infinity;
    sp.forEach((q, i) => {
      const d = q.distanceToSquared(v);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };
  const s0 = nearest(new THREE.Vector3(...PATH_EXT[I0]));
  const s1 = nearest(new THREE.Vector3(...PATH_EXT[I1]));
  const toU = (i: number) => (i - s0) / (s1 - s0);
  const pts = new Float32Array(sp.length * 3);
  sp.forEach((p, i) => {
    pts[i * 3] = p.x;
    pts[i * 3 + 1] = p.y;
    pts[i * 3 + 2] = p.z;
  });
  const nodePos = NODES.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  let from = s0;
  const nodeU = nodePos.map((np) => {
    let best = from;
    let bd = Infinity;
    for (let i = from; i < sp.length; i++) {
      const d = sp[i].distanceToSquared(np);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    from = best;
    return toU(best);
  });
  return { curve, u0: toU(0), u1: toU(SAMPLES), pts, nodePos, nodeU, uList: [0, ...nodeU] };
}

export function sample(rig: Rig, u: number, out: THREE.Vector3) {
  const x = Math.min(SAMPLES - 0.001, Math.max(0, ((u - rig.u0) / (rig.u1 - rig.u0)) * SAMPLES));
  const i = Math.floor(x);
  const f = x - i;
  const a = i * 3;
  const p = rig.pts;
  return out.set(
    p[a] + (p[a + 3] - p[a]) * f,
    p[a + 1] + (p[a + 4] - p[a + 1]) * f,
    p[a + 2] + (p[a + 5] - p[a + 2]) * f,
  );
}
export const careerRig = makeRig();
