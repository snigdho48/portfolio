import * as THREE from "three";
import { halfH, smooth, STATION_Z } from "./layout";
import { stationScale } from "./portrait";
import { contactSpeed } from "./transitions";

/** A signal leaves the About portrait and is picked up by the moving dish. */
export function contactFlight(width: number, height: number) {
  const aspect = width / height;
  const bend = Math.min(1, aspect*.78);
  const departureZ = STATION_Z.about - 11;
  const end = new THREE.Vector3(0, 0, STATION_Z.contact);
  const focus = new THREE.Vector3(0, 0, end.z - 10);
  const destination = new THREE.Vector3(0, 0, end.z - 11*stationScale("contact", aspect));
  const depth = (t: number) => THREE.MathUtils.lerp(departureZ, destination.z, t);
  const points: THREE.Vector3[] = [];
  const arc = 18;
  for (let i=0; i<=arc; i++) {
    const theta = .24 - 2.36*i/arc;
    points.push(new THREE.Vector3(
      halfH(11)*(.6*aspect + .31*bend*Math.cos(theta)),
      halfH(11)*(.18 + .31*bend*Math.sin(theta)),
      departureZ
    ));
  }
  points.push(
    new THREE.Vector3(2.55*bend,-1.55,depth(.09)),
    new THREE.Vector3(-1.8*bend,-2.55,depth(.24)),
    new THREE.Vector3(-4.25*bend,-.2,depth(.4)),
    new THREE.Vector3(.65*bend,1.9,depth(.58)),
    new THREE.Vector3(3.45*bend,.92,depth(.73)),
    new THREE.Vector3(2*bend,1.52+.83*bend,depth(.88)),
    new THREE.Vector3(.72*bend,1.2+.46*bend,depth(.955)),
    destination,
  );
  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
  curve.arcLengthDivisions = (points.length-1)*24;
  const leave = curve.getLengths()[arc*24]/curve.getLength();

  // Progress on the small portrait arc and the long approach share a tangent.
  function travel(p: number) {
    const a = THREE.MathUtils.clamp((p-.801)/.034,0,1);
    const b = THREE.MathUtils.clamp((p-.835)/.128,0,1);
    return leave*a*a*(2-a) + (1-leave)*smooth(b) + leave*(.128/.034)*b*(1-b)*(1-b);
  }

  const head = new THREE.Vector3(), back = new THREE.Vector3();
  const dolly = new THREE.Vector3(), aim = new THREE.Vector3();
  function steer(p: number, position: THREE.Vector3, look: THREE.Vector3) {
    const weight = smooth((p-.82)/.038)*(1-smooth((p-.965)/.034));
    if (!weight) return;
    const t = travel(p);
    curve.getPointAt(t,head);
    curve.getPointAt(Math.max(0,t-.15),back);
    const settle = smooth((p-.922)/.04);
    dolly.set(.78*back.x, .7*back.y + 2.55, head.z+9.8).lerp(end,settle);
    aim.set(.73*head.x,head.y+.36,head.z).lerp(focus,settle);
    position.lerp(dolly,weight);
    look.lerp(aim,weight);
  }

  const source = { x: .6, y: .18, radius: .31*bend, offscreen: 0 };
  let portrait: Element | null = null;
  function measureSource() {
    if (!portrait?.isConnected) portrait = document.querySelector(".portrait-orbit");
    const rect = portrait?.getBoundingClientRect();
    if (!rect?.width) return;
    const centerY = rect.top + rect.height*.5;
    // On a tall About page the portrait is above the viewport by launch.
    // Let its last arc enter along the right edge instead of jumping back.
    const offscreen = 1-smooth(centerY/(rect.height*.68));
    source.offscreen = offscreen;
    source.x = (2*rect.left+rect.width)/width-1;
    source.y = 1-2*centerY/height;
    source.radius = rect.width*1.12/height;
  }
  function launchPoint(v: THREE.Vector3, t: number, p: number) {
    // Continue along the tangent of the portrait rim, then blend into
    // the projected track. Both axes share the same smooth weighting.
    const q = t/leave;
    const blend = (1-smooth((t-leave)/.106))*(1-smooth((p-.833)/.024));
    if (!blend) return;
    const theta = .26-1.68*Math.min(q,1);
    const tangent = 1.68*Math.tanh(Math.max(0,q-1));
    const rimX = source.x + source.radius*(Math.cos(theta)+tangent*Math.sin(theta))/aspect;
    const rimY = source.y + source.radius*(Math.sin(theta)-tangent*Math.cos(theta));
    const x = THREE.MathUtils.lerp(rimX, .97-.23*q-.07*q*q, source.offscreen);
    const y = THREE.MathUtils.lerp(rimY, .8-.39*q+.07*q*q, source.offscreen);
    v.x = THREE.MathUtils.lerp(v.x,x,blend);
    v.y = THREE.MathUtils.lerp(v.y,y,blend);
  }

  // ContactPortal writes the actual antenna tip after the satellite rotates.
  const receiver = destination.clone();
  const offset = new THREE.Vector3();
  function prepare(p: number) {
    if (p<.857) measureSource();
    offset.subVectors(receiver,destination).multiplyScalar(smooth((p-.907)/.04));
  }
  function receive(v: THREE.Vector3, t: number) {
    v.addScaledVector(offset,smooth((t-.8)/.2));
  }
  function tail(p: number) {
    return (leave+.036 + .29*contactSpeed(p))*(1-smooth((p-.94)/.023));
  }
  return {curve, travel, steer, launchPoint, prepare, receive, receiver, tail};
}
export type ContactFlight = ReturnType<typeof contactFlight>;
