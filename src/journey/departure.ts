import * as THREE from "three";
import { smooth } from "./layout";
import { stationOrigin, stationScale } from "./portrait";
import { panelPose } from "./workPath";

// The optical axis, flight line and gallery share the same world coordinates.
export function galleryPoint(width: number, height: number) {
  const aspect = width / height;
  const scale = stationScale("work", aspect);
  const origin = stationOrigin("work", width, height, scale, new THREE.Vector3());
  const pose = { x:0, y:0, z:0, rotY:0, bright:0, fade:0, front:0, scale:1 };
  return (offset: number, out: THREE.Vector3) => {
    panelPose(offset,pose);
    return out.set(pose.x,pose.y,pose.z).multiplyScalar(scale).add(origin);
  };
}

export function departure(width: number, height: number, lensX: number, centerY: number) {
  const bend = Math.min(1, width / height * .63);
  const panel = galleryPoint(width,height);
  const join = panel(3.2,new THREE.Vector3());
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(lensX, centerY, 0),
    new THREE.Vector3(lensX, centerY-.12, -3.5),
    new THREE.Vector3(lensX-2.8*bend, -.55, -10),
    new THREE.Vector3(-2.8*bend, .45, -18),
    new THREE.Vector3(1.6*bend, 1.75, -26),
    new THREE.Vector3(2.9*bend, -.36, -34),
    new THREE.Vector3(0, 0, -40),
    new THREE.Vector3(join.x*.78-.96*bend, join.y*.53, (join.z-40)*.5),
    join,
  ]);
  return {curve, panel};
}

export type Departure = ReturnType<typeof departure>;
export const chase = (p:number) => smooth((p-.076)/.104);
export const trailEnd = (p:number) => smooth((p-.045)/.103);

