import * as THREE from "three";
import { careerRig, sample } from "./careerPath";
import { clamp01, smooth } from "./layout";
import { stationOrigin, stationScale, sunPosition } from "./portrait";
import { ORBITS, orbitQ, SQ } from "./skillOrbits";
import { orbitCapture } from "./warp";

/** One arc-length track from the last timeline node to the inner Skills ring. */
export function skillsFlight(width: number, height: number) {
  const aspect = width / height;
  const scale = stationScale("experience", aspect);
  const origin = stationOrigin("experience", width, height, scale, new THREE.Vector3());
  const core = sunPosition(width, height, new THREE.Vector3());
  const orbitScale = stationScale("skills", aspect);
  const bend = Math.min(1, aspect * .76);
  const node = careerRig.nodeU[careerRig.nodeU.length - 1];
  const points = Array.from({ length: 17 }, (_, i) => {
    const v = sample(careerRig, node + i * .012, new THREE.Vector3());
    v.y += .12;
    return v.multiplyScalar(scale).add(origin);
  });
  const last = points[points.length - 1];
  const depth = (t: number) => THREE.MathUtils.lerp(last.z, core.z, t);
  points.push(
    new THREE.Vector3(last.x + 2.6*bend, last.y + 1.1, depth(.16)),
    new THREE.Vector3(4.6*bend, 3.45, depth(.32)),
    new THREE.Vector3(-2.8*bend, 2.1, depth(.56)),
    new THREE.Vector3(core.x - 2.1*bend, core.y - .85, depth(.76)),
    new THREE.Vector3(core.x - orbitScale, core.y - 2.25*orbitScale, core.z + 5*orbitScale),
  );
  const entry = points.length;
  const r = ORBITS[0].r * orbitScale;
  for (let i = 0; i <= 36; i++) {
    const theta = 2.6 + i * .095;
    points.push(new THREE.Vector3(Math.cos(theta)*r*SQ, 0, Math.sin(theta)*r)
      .applyQuaternion(orbitQ[0]).add(core));
  }
  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
  curve.arcLengthDivisions = (points.length - 1)*16;
  const lengths = curve.getLengths();
  const join = lengths[entry*16] / curve.getLength();

  // Match the velocity at the join, even on a phone where the physical
  // orbit is much smaller and the approach spans more world units.
  function travel(p: number) {
    const a = clamp01((p-.405)/.14);
    const b = clamp01((p-.545)/.048);
    const speed = (1-join)/.048;
    return join*smooth(a) + .14*speed*a*a*(a-1) + (1-join)*b*(1+b-b*b);
  }

  const head = new THREE.Vector3(), back = new THREE.Vector3();
  const dolly = new THREE.Vector3(), look = new THREE.Vector3();
  function steer(p: number, position: THREE.Vector3, aim: THREE.Vector3) {
    const weight = smooth((p-.406)/.05) * (1-smooth((p-.546)/.05));
    if (!weight) return;
    const t = travel(p);
    const capture = orbitCapture(p);
    curve.getPointAt(t, head);
    curve.getPointAt(Math.max(0, t-.17), back);
    dolly.set(back.x*.83, back.y*.76 + 2.8, head.z + 9.6);
    look.set(head.x*.78, head.y+.36, head.z);
    // Stop chasing before the light rounds the far side of the well.
    // Hold the core in view, then ease out to the normal reading pose.
    dolly.lerp(core, capture);
    dolly.z += capture * (10.8 + 1.2*bend);
    look.lerp(core, capture);
    position.lerp(dolly, weight);
    aim.lerp(look, weight);
  }
  return { curve, travel, steer, join };
}
