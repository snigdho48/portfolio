import * as THREE from "three";
import { clamp01, halfH, smooth, STATION_Z } from "./layout";
import { stationScale, sunPosition } from "./portrait";
import { orbitQ, ORBITS, SQ } from "./skillOrbits";
import { portraitAnchor } from "./screenAnchors";
import { aboutSpeed } from "./transitions";

/** The Skills orbit unwinds into a flight over Earth and a loop around the portrait. */
export function aboutFlight(width: number, height: number) {
  const aspect = width / height;
  const core = sunPosition(width, height, new THREE.Vector3());
  const radius = stationScale("skills", aspect) * ORBITS[0].r;
  const bend = Math.min(1, aspect * .8);
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const angle = 6.02 + i * .134;
    points.push(new THREE.Vector3(Math.cos(angle)*radius*SQ, 0, Math.sin(angle)*radius)
      .applyQuaternion(orbitQ[0]).add(core));
  }

  const end = new THREE.Vector3(0, 0, STATION_Z.about);
  const focus = new THREE.Vector3(0, 0, end.z - 10);
  const depth = (u: number) => THREE.MathUtils.lerp(core.z, focus.z, u);
  const ring = Math.min(.34, aspect*.62);
  const r = halfH(10)*ring;
  points.push(
    new THREE.Vector3(core.x-3.7*bend, core.y+1.55, depth(.11)),
    new THREE.Vector3(-4*bend, 2.65, depth(.29)),
    new THREE.Vector3(.6*bend, -.87, depth(.50)),
    new THREE.Vector3(3.3*bend, -1.65, depth(.64)),
    new THREE.Vector3(.5*bend, -2.4, depth(.81)),
    new THREE.Vector3(-.95*r, -1.45*r, depth(.945)),
  );
  const arrival = points.length;
  for (let i = 0; i <= 54; i++) {
    const angle = 3.48 - i * .112;
    points.push(new THREE.Vector3(r*Math.cos(angle), r*Math.sin(angle), focus.z));
  }
  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
  curve.arcLengthDivisions = (points.length-1)*16;
  const lengths = curve.getLengths();
  const leave = lengths[24*16]/curve.getLength();
  const join = lengths[arrival*16]/curve.getLength();

  // Match speeds at each end of the longer, faster middle stretch.
  function travel(p: number) {
    const a = clamp01((p-.602)/.039);
    const b = clamp01((p-.641)/.105);
    const c = clamp01((p-.746)/.05);
    const v0 = leave * .105/.039;
    const v1 = (1-join) * .105/.05;
    return leave*a*a*(2-a) + (join-leave)*smooth(b)
      + b*(1-b)*((1-b)*v0-b*v1) + (1-join)*c*(1+c-c*c);
  }

  const head = new THREE.Vector3(), back = new THREE.Vector3();
  const dolly = new THREE.Vector3(), aim = new THREE.Vector3();
  function steer(p: number, position: THREE.Vector3, look: THREE.Vector3) {
    const weight = smooth((p-.608)/.05)*(1-smooth((p-.772)/.028));
    if (!weight) return;
    const t = travel(p);
    curve.getPointAt(t, head);
    curve.getPointAt(Math.max(0, t-.135), back);
    const settle = smooth((p-.707)/.037);
    dolly.set(back.x*.83, back.y*.65+2.4, head.z+9.7).lerp(end,settle);
    aim.set(head.x*.72, head.y+.25, head.z).lerp(focus,settle);
    position.lerp(dolly, weight);
    look.lerp(aim, weight);
  }

  // The portrait lives in the scrolling HTML grid. Its resting frame can
  // change with text wrapping, resizing and the expanded About details.
  // Share one measurement with the tiles and the outbound light. Reading
  // the transformed child again would force style resolution mid-frame.
  const frame = { x:0, y:0, scale:1, width:0, reveal:0 };
  let anchor:HTMLElement|null=null;
  let moving=false;
  function alignPortrait(p: number,reveal:number) {
    frame.reveal=reveal;
    if (!anchor?.isConnected) {
      anchor=document.querySelector<HTMLElement>("#about .portrait-orbit");
      // A resize can replace this flight while the old pose is still set.
      moving=!!anchor?.style.getPropertyValue("--portrait-dock");
    }
    if (!anchor) return;
    const style = anchor.style;
    const rect=p>.743 && p<.863 ? portraitAnchor.rect : null;
    // The shadow needs a transform only during the docking move. A
    // permanent identity transform repaints it throughout the return trip.
    const dock = smooth((p-.749)/.04);
    if(moving && (p<=.743 || dock===1)){
      style.removeProperty("--portrait-dock");
      moving=false;
    }
    if (p<=.743 || p>=.8) {
      frame.width=rect?.width ?? 0;
      if(rect){
        frame.x=(2*rect.left+rect.width)/width-1;
        frame.y=1-(2*rect.top+rect.height)/height;
      }
      return;
    }
    if (!rect?.width) return;
    const x = rect.left + rect.width*.5 - width*.5;
    const y = rect.top + rect.height*.5 - height*.5;
    const scale = THREE.MathUtils.lerp(ring*height/(rect.width*1.12), 1, dock);
    if(dock<1){
      moving=true;
      style.setProperty("--portrait-dock",
        "translate3d("+((dock-1)*x)+"px,"+((dock-1)*y)+"px,0) scale("+scale+")");
    }
    frame.x = dock*x*2/width;
    frame.y = -dock*y*2/height;
    frame.width=scale*rect.width;
    frame.scale = frame.width*1.12/(ring*height);
  }

  // Move the projected ring with the photo during the final camera release.
  function dockPoint(v: THREE.Vector3, t: number, p: number) {
    const k = smooth((t-join+.10)/.10)*smooth((p-.745)/.01);
    v.x = THREE.MathUtils.lerp(v.x, frame.x + v.x*frame.scale, k);
    v.y = THREE.MathUtils.lerp(v.y, frame.y + v.y*frame.scale, k);
  }

  function tail(p: number) {
    const speed = aboutSpeed(p);
    return THREE.MathUtils.lerp(leave*.88 + .34*speed, (1-join)*.72, smooth((p-.716)/.049));
  }
  return { curve, travel, steer, alignPortrait, frame, dockPoint, tail };
}

export type PortraitFrame=ReturnType<typeof aboutFlight>["frame"];
