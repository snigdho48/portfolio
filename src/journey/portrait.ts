import type { Vector3 } from "three";
import { STATION_Z, ndcToLocal, REF_ASPECT, SUN_NDC, SUN_D, halfH, halfW, clamp01 } from "./layout";
import { panelPose, pathAt } from "./workPath";
import type { StationKey } from "./stationVisibility";

/** Narrowest aspect the portrait tuning is authored for (390x844 ~ 0.46). */
const MIN_ASPECT = 0.46;

/** 0 on landscape/desktop, 1 on a tall phone. */
export const portraitAmount = (aspect: number) => clamp01((REF_ASPECT - aspect) / (REF_ASPECT - MIN_ASPECT));

/**
 * Uniform scale for a station's 3D content. Landscape = 1. In portrait the old behaviour
 * (aspect / REF) shrank every scene into a thin middle strip, so we keep more of it.
 */
export const fitK = (aspect: number) => (aspect >= REF_ASPECT ? 1 : Math.pow(aspect / REF_ASPECT, 0.5));

/** 0..1 for narrow landscape windows (4:3 tablets): the fixed-width copy column eats a larger share of the width. */
const narrowQ = (aspect: number) => clamp01((REF_ASPECT - aspect) / 0.6) * clamp01((aspect - 0.9) / 0.3);

/** fitK with a per-station trim (the Work chain and the Skills system read better a little smaller on a phone). */
export function stationScale(id: StationKey, aspect: number) {
  const k = fitK(aspect);
  const p = portraitAmount(aspect);
  if (id === "work") return k * (1 - 0.26 * narrowQ(aspect));
  if (id === "skills") return k * (1 - 0.34 * p);
  return k;
}

const _w = { nx: 0, ny: 0, rotY: 0 };

/**
 * Portrait-only offset (world units, applied to the station group) that recentres the scene in the
 * free area above the bottom text card. Returns [0,0] for landscape.
 */
export function stationShift(id: StationKey, aspect: number, out: [number, number] = [0, 0]): [number, number] {
  const p = portraitAmount(aspect);
  out[0] = 0;
  out[1] = 0;
  if (p <= 0) return out;
  const k = stationScale(id, aspect);
  switch (id) {
    case "hero":
      out[1] = 3.4 * p;
      break;
    case "work": {
      pathAt(8, _w);
      // portrait weight fades out towards square/landscape windows
      const pw = p * clamp01((1.2 - aspect) / 0.4);
      out[0] = -_w.nx * halfW(8) * k * pw;
      out[1] = (.35 * halfH(8 + 5.8 * p) - _w.ny * halfH(8)) * k * pw;
      // narrow landscape (tablet 4:3): push the panel chain right, clear of the fixed-width copy column
      out[0] += narrowQ(aspect) * 0.95 * halfW(8);
      break;
    }
    case "skills": {
      out[0] = -SUN_NDC[0] * halfW(SUN_D) * k * p;
      out[1] = (.33 * halfH(SUN_D + 14 * p) - SUN_NDC[1] * halfH(SUN_D)) * k * p;
      break;
    }
    case "about":
      out[1] = 0.8 * p;
      break;
    default:
      break;
  }
  return out;
}

const workAim=panelPose(0,{x:0,y:0,z:0,rotY:0,bright:0,fade:0,front:0,scale:1});
const skillAim=ndcToLocal(SUN_NDC[0],SUN_NDC[1],SUN_D);


const shift: [number, number] = [0, 0];

// Use the same coordinate transform for the scene, camera and projected flare.
export function stationOrigin(id: StationKey, width: number, height: number, scale: number, out: Vector3) {
  const aspect = width / height;
  const extraDepth = id === "work" ? 5.8 : id === "skills" ? 14 : 0;
  if (width <= 900 && aspect <= 1.16 && (id === "work" || id === "skills")) {
    const aim = id === "work" ? workAim : skillAim;
    return out.set(
      -aim.x * scale,
      (halfH(extraDepth - aim.z) * 0.35 - aim.y) * scale,
      STATION_Z[id] - extraDepth * scale,
    );
  }
  const [x, y] = stationShift(id, aspect, shift);
  return out.set(x, y, STATION_Z[id] - extraDepth * portraitAmount(aspect) * scale);
}

export function sunPosition(width: number, height: number, out: Vector3) {
  const scale = stationScale("skills", width / height);
  return stationOrigin("skills", width, height, scale, out).addScaledVector(skillAim, scale);
}
