import * as THREE from "three";
import { contactFlight } from "./contactFlight";
import { aboutFlight } from "./aboutFlight";
import { skillsFlight } from "./skillsFlight";
import { galleryPoint } from "./departure";
import { careerRig, sample } from "./careerPath";
import { smooth } from "./layout";
import { stationOrigin, stationScale } from "./portrait";
import { careerTransit } from "./transitions";

/** A continuous world-space track between the two existing paths. */
export function careerFlight(width:number,height:number) {
  const aspect = width / height;
  const bend = Math.min(1,aspect*.73);
  const scale = stationScale("experience",aspect);
  const origin = stationOrigin("experience",width,height,scale,new THREE.Vector3());
  const panel = galleryPoint(width,height);
  const points = Array.from({length:19},(_,i)=>panel(i*.125,new THREE.Vector3()));
  const last = points[points.length-1];
  const landing = sample(careerRig,-.12,new THREE.Vector3()).multiplyScalar(scale).add(origin);
  // Use fractions of the available depth so the arc clears the raised
  // gallery on small screens as well as the full-width desktop gallery.
  const depth = (t:number) => THREE.MathUtils.lerp(last.z, landing.z, t);
  points.push(
    new THREE.Vector3(last.x-1.5*bend,last.y+.45,depth(.16)),
    new THREE.Vector3(-1.75*bend,2.55,depth(.34)),
    new THREE.Vector3(3.95*bend,1.06,depth(.58)),
    new THREE.Vector3(2.6*bend,-.55,depth(.79)),
  );
  for (let i=0;i<=12;i++) {
    const v = sample(careerRig,(i-12)*.01,new THREE.Vector3());
    v.y += .12;
    points.push(v.multiplyScalar(scale).add(origin));
  }
  const curve = new THREE.CatmullRomCurve3(points,false,"centripetal");
  curve.arcLengthDivisions = 640;
  curve.updateArcLengths();
  const head = new THREE.Vector3(), dolly = new THREE.Vector3(), back = new THREE.Vector3();
  const look = new THREE.Vector3();
  function steer(p:number, pos:THREE.Vector3, aim:THREE.Vector3) {
    const t = careerTransit(p);
    const engage = smooth((p-.207)/.061)*(1-smooth((p-.33)/.065));
    if (!engage) return;
    curve.getPointAt(t,head);
    curve.getPointAt(Math.max(0,t-.22),back);
    const altitude = 2.65 + 1.05*Math.sin(Math.PI*t);
    dolly.set(.77*back.x,back.y*.7+altitude,head.z+9.3);
    look.copy(head);
    look.y += .35;
    look.x *= .73;
    pos.lerp(dolly,engage);
    aim.lerp(look,engage);
  }
  return {curve,steer,skills:skillsFlight(width,height),about:aboutFlight(width,height),contact:contactFlight(width,height)};
}
export type CareerFlight = ReturnType<typeof careerFlight>;

