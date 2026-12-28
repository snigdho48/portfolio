import { cameraPressure, displayInterval, flightInterval, trackCamera } from "./motion";
import { arrive } from "@/utils/sfx";
import { scrollNav } from "./scrollNav";
import { skillsFocus } from "./skillsFocus";
import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { fx, expCam } from "./scrollFx";
import { stationActive } from "./stationVisibility";
import { skillsSpeed } from "./warp";
import { portraitAmount } from "./portrait";
import { cameraAt } from "./stations";
import type { CareerFlight } from "./careerFlight";
import { contactSpeed, contactTravel, aboutSpeed, aboutTravel, careerTransit, careerSpeed, hwBell } from "./transitions";
import { useJourneyProgress } from "./JourneyProgressContext";
import { prefersReducedMotion } from "@/utils/heroCapabilities";

const PARALLAX = 0.22;
const ARRIVE_DIST = 0.25;
const tmpP = new THREE.Vector3();
const tmpL = new THREE.Vector3();
const tgtP = new THREE.Vector3();
const tgtL = new THREE.Vector3();
const easeIO = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

// The panel structure stays fixed while the camera crosses this chapter.
// Resolve it again after navigation or a remount, never on each opacity step.
function aboutLayers() {
  const panel = document.querySelector<HTMLElement>("#about .journey-about");
  if (!panel) return null;
  return {
    panel,
    photo: panel.querySelector<HTMLElement>(".portrait-frame"),
    heading: panel.querySelector<HTMLElement>(".profile-heading"),
    body: panel.querySelectorAll<HTMLElement>(":scope > :not(.portrait-orbit,.profile-heading)"),
    photoOpacity: "", headingOpacity: "", bodyOpacity: "", hidden: null as boolean | null,
  };
}

/**
 * Glides the camera between station poses (dwell + smoothstep), or flies
 * toward a panel on click. All easing is time-based so it converges the same
 * at any frame rate.
 */
export default function CameraRig({crossing}:{crossing:CareerFlight}) {
  const momentum = useRef(0);
  const pointer = useRef(new THREE.Vector2());
  const flyTime = useRef(0);
  const flyStart = useRef(new THREE.Vector3());
  const flyLook = useRef(new THREE.Vector3());
  const {
    progressRef,
    expIndexRef,
    targetProgressRef,
    pointerRef,
    flyTargetRef,
    flyActiveRef,
    flyArrivePendingRef,
    onFlyArriveRef,
  } = useJourneyProgress();
  const pos = useRef(new THREE.Vector3());
  const look = useRef(new THREE.Vector3());
  const desired = useRef(new THREE.Vector3());
  const desiredLook = useRef(new THREE.Vector3());
  const initialized = useRef(false);
  const viewOff = useRef(0);
  const caption = useRef(-1);
  const careerCaption = useRef(-1);
  const contactCaption = useRef(-1);
  const contactPanel = useRef<HTMLElement | null>(null);
  const aboutPanel = useRef<ReturnType<typeof aboutLayers>>(null);
  const aboutCue = useRef(-1);
  const portraitPath = useRef(crossing.about);
  const skillsCaption = useRef(-1);
  const homeVisible = useRef(true);
  const reduced = useRef(prefersReducedMotion());
  const lastPaint=useRef<number | null>(null);
  const lastInput=useRef<number | null>(null);
  const stalled=useRef(false);
  const pressure=useRef(0);
  const recovery=useRef(0);

  useEffect(() => {
    const reset = () => {
      stalled.current = false;
      pressure.current = 0;
      recovery.current = 0;
      lastPaint.current = null;
      fx.skipped = false;
    };
    document.addEventListener("visibilitychange", reset);
    return () => document.removeEventListener("visibilitychange", reset);
  }, []);

  // Resolve this display tick before station placement (-5) and
  // gallery / career poses (-4). Camera composition follows at -3.
  useFrame((_, rawDelta) => {
    const stamp=document.timeline.currentTime;
    const prev=lastPaint.current;
    lastPaint.current=typeof stamp==="number"?stamp:null;
    const elapsed=prev!==null && typeof stamp==="number" ? (stamp-prev)*.001 : rawDelta;
    const dt=displayInterval(elapsed,stalled);
    fx.update(dt);
    const target = targetProgressRef.current;
    const from=lastInput.current??target;
    lastInput.current=target;
    if(flyActiveRef.current && flyTargetRef.current){
      recovery.current=0;
      return;
    }
    const cutting = performance.now() < scrollNav.cutUntil;
    const relay = Math.min(from,target,progressRef.current)>=.8 && !cutting && !reduced.current;
    // Only travel and its matching optics recover lost time. Ambient
    // animation stays on the original display clock.
    const moving=from!==target || progressRef.current!==target;
    const delta=Math.min(.125,flightInterval(elapsed,dt,relay && moving && prev!==null,recovery));
    fx.cameraDelta=delta;
    pressure.current=relay ? cameraPressure(pressure.current,delta,fx.skipped) : 0;
    fx.skipped=false;
    if (cutting || reduced.current) momentum.current = 0;
    if (cutting) progressRef.current = target;
    else if (reduced.current) progressRef.current = Math.round(target * 5) / 5;
    else progressRef.current=trackCamera(progressRef.current,from,target,momentum,delta,pressure.current);

    // Play the arrival when the camera reaches each station, after scroll damping.
    if (moving || prev === null) {
      const near = Math.round(progressRef.current * 5);
      if (Math.abs(progressRef.current - near / 5) < .012) arrive(near);
    }
    const scrollRate=Math.abs(progressRef.current-fx.last)/Math.max(.001,delta);
    fx.travel=cutting || reduced.current ? 0 : THREE.MathUtils.damp(fx.travel,Math.min(1,scrollRate*8.5),scrollRate>.02?18:10,delta);
    fx.last=progressRef.current;
  },-6);

  useFrame(({camera,size})=>{
    const delta=fx.delta;
    const target=targetProgressRef.current;
    const cutting=performance.now()<scrollNav.cutUntil;
    if (!initialized.current) {
      cameraAt(progressRef.current, pos.current, look.current);
      camera.position.copy(pos.current);
      camera.lookAt(look.current);
      initialized.current = true;
    }

    const fly = flyTargetRef.current;
    if (flyActiveRef.current && fly) {
      if(flyTime.current===0){
        flyStart.current.copy(pos.current);
        flyLook.current.copy(look.current);
      }
      flyTime.current+=Math.min(.075,delta);
      const k = reduced.current ? 1 : easeIO(flyTime.current/.94);
      pos.current.lerpVectors(flyStart.current,fly.position,k);
      look.current.lerpVectors(flyLook.current,fly.lookAt,k);
      camera.position.copy(pos.current);
      camera.lookAt(look.current);
      if (
        flyArrivePendingRef.current &&
        pos.current.distanceTo(fly.position) < ARRIVE_DIST
      ) {
        flyArrivePendingRef.current = false;
        const slug = fly.slug;
        flyActiveRef.current = false;
        flyTargetRef.current = null;
        onFlyArriveRef.current?.(slug);
      }
      return;
    }

    flyTime.current=0;
    cameraAt(progressRef.current, desired.current, desiredLook.current);
    pointer.current.x=THREE.MathUtils.damp(pointer.current.x,pointerRef.current.x,6.8,delta);
    pointer.current.y=THREE.MathUtils.damp(pointer.current.y,pointerRef.current.y,6.8,delta);
    desired.current.x += pointer.current.x * PARALLAX;
    desired.current.y += pointer.current.y * PARALLAX * .6;
    const pNow = progressRef.current;
    const reveal = easeIO((pNow-.162)/.035)*(1-easeIO((pNow-.2)/.022));
    const role = reduced.current ? 1 : easeIO((pNow-.37)/.03)*easeIO((expIndexRef.current-.075)/.064)*(1-easeIO((pNow-.4)/.029));
    const skills = reduced.current ? 1 : easeIO((pNow-.563)/.035)*(1-easeIO((pNow-.6)/.033));
    const contact = reduced.current ? 1 : easeIO((pNow-.978)/.022);
    const cue = reduced.current ? .8 : THREE.MathUtils.clamp(pNow,.743,.847);
    const changed = cue!==aboutCue.current || portraitPath.current!==crossing.about;
    const ring=easeIO((cue-.743)/.024)*(1-easeIO((cue-.817)/.03));
    if((pNow>.743 && pNow<.863) || changed)
      crossing.about.alignPortrait(pNow,ring);
    // A full GPU queue leaves the last 3D image on screen. Keep the
    // paired reveals with that image until the next admitted pose.
    // Integrate travel and alignment every tick, including skipped ones.
    const present=!fx.skipped || cutting || reduced.current;
    if (!contactPanel.current?.isConnected) {
      contactPanel.current=document.querySelector<HTMLElement>("#contact .journey-contact");
      contactCaption.current=-1;
    }
    if (present && contactCaption.current !== contact) {
      const panel=contactPanel.current;
      // The opacity belongs to the composited panel. An inherited variable
      // here would restyle the whole form and every heading glyph per frame.
      if(panel)panel.style.opacity=contact.toFixed(4);
      if((contactCaption.current<.05)!==(contact<.05) || contactCaption.current<0){
        panel?.closest("#contact")?.classList.toggle("in-flight",contact<.05);
        panel?.toggleAttribute("inert",contact<.05);
      }
      contactCaption.current = contact;
    }
    if (!aboutPanel.current?.panel.isConnected) {
      aboutPanel.current=aboutLayers();
      aboutCue.current=-1;
    }
    const layers=aboutPanel.current;
    if (present && layers && (changed || aboutCue.current<0)) {
      const depart = 1-easeIO((cue-.801)/.031);
      const copy = easeIO((cue-.782)/.018)*depart;
      portraitPath.current = crossing.about;
      const photo=ring.toFixed(4);
      const heading=(easeIO((cue-.777)/.021)*depart).toFixed(4);
      const body=copy<.05 ? "0" : copy.toFixed(4);
      if(layers.photo && photo!==layers.photoOpacity){
        layers.photo.style.opacity=photo;
        layers.photoOpacity=photo;
      }
      if(layers.heading && heading!==layers.headingOpacity){
        layers.heading.style.opacity=heading;
        layers.headingOpacity=heading;
      }
      if(body!==layers.bodyOpacity){
        for(const child of layers.body)child.style.opacity=body;
        layers.bodyOpacity=body;
      }
      // Keep the layers painted while transparent. Hidden controls must
      // still stay out of keyboard navigation until their copy appears.
      if(layers.hidden!==(copy<.05)){
        layers.hidden=copy<.05;
        layers.panel.closest("#about")?.classList.toggle("in-flight",layers.hidden);
        layers.panel.toggleAttribute("inert",layers.hidden);
      }
      aboutCue.current = cue;
    }
    if (skillsCaption.current !== skills) {
      const el = document.getElementById("skills");
      el?.style.setProperty("--skills-reveal",skills.toFixed(4));
      el?.classList.toggle("in-flight",skills<.05);
      skillsCaption.current = skills;
    }
    if (careerCaption.current !== role) {
      const experience = document.getElementById("experience");
      experience?.style.setProperty("--career-reveal",role.toFixed(4));
      experience?.classList.toggle("in-flight",role<.05);
      careerCaption.current = role;
    }
    if (caption.current !== reveal) {
      const work = document.getElementById("work");
      work?.style.setProperty("--arrival",reveal.toFixed(4));
      work?.classList.toggle("in-flight",reveal<.05);
      caption.current = reveal;
    }
    const home = pNow < .018 && target < .018;
    if (home !== homeVisible.current) {
      document.getElementById("hero")?.classList.toggle("in-flight",!home);
      homeVisible.current = home;
    }
    const ea = stationActive(pNow, "experience");
    if (ea > 0 && expCam.on > 0) {
      const w = ea * expCam.on;
      tmpP.set(expCam.px, expCam.py, expCam.pz);
      tmpL.set(expCam.lx, expCam.ly, expCam.lz);
      desired.current.lerp(tmpP, w);
      desiredLook.current.lerp(tmpL, w);
    }
    // Signature steers the lens passage. This rig supplies the base pose.
    const hwB = hwBell(pNow);
    const ct = reduced.current ? 0 : fx.time;
    desired.current.x += Math.sin(ct * 0.31) * 0.09;
    desired.current.y += Math.cos(ct * 0.23) * 0.05;
    // Skills: slow camera drift so the planets and the backdrop shift against each other
    const sa = stationActive(pNow, "skills");
    if (sa > 0) {
      desired.current.x += Math.sin(ct * 0.17) * 0.5 * sa;
      desired.current.y += Math.sin(ct * 0.13 + 1.0) * 0.28 * sa;
      desiredLook.current.x += Math.sin(ct * 0.11) * 0.4 * sa;
    }
    // Skills: click a planet to focus the camera on it (Esc / click-away / leaving the station returns)
    if (skillsFocus.idx >= 0 && (sa < 0.5 || pNow < .582 || pNow > .607)) skillsFocus.idx = -1;
    skillsFocus.w += ((skillsFocus.idx >= 0 ? 1 : 0) - skillsFocus.w) * (1 - Math.exp(-delta * 4));
    if (skillsFocus.w > 0.002) {
      tgtP.set(skillsFocus.pos.x, skillsFocus.pos.y + 0.05, skillsFocus.pos.z + 5.2);
      tgtL.copy(skillsFocus.pos);
      desired.current.lerp(tgtP, skillsFocus.w);
      desiredLook.current.lerp(tgtL, skillsFocus.w);
    }

    if (!reduced.current && pNow>.2 && pNow<.4) crossing.steer(pNow,desired.current,desiredLook.current);
    if (!reduced.current && pNow>.4 && pNow<.6) crossing.skills.steer(pNow,desired.current,desiredLook.current);
    if (!reduced.current && pNow>.6 && pNow<.8) crossing.about.steer(pNow,desired.current,desiredLook.current);
    if (!reduced.current && pNow>.8 && pNow<1) crossing.contact.steer(pNow,desired.current,desiredLook.current);
    const guided = (pNow > .14 && pNow < .4) || (pNow > .401 && pNow < .596) || (pNow > .608 && pNow < .8) || (pNow > .82 && pNow < .999);
    const k = cutting || reduced.current ? 1 : 1 - Math.exp(-fx.cameraDelta * (guided ? 48 : 12));
    pos.current.lerp(desired.current, k);
    look.current.lerp(desiredLook.current, k);
    camera.position.copy(pos.current);
    camera.lookAt(look.current);
    // Experience journey: fov change and gentle banking (weighted by station activity)
    const pc = camera as THREE.PerspectiveCamera;
    const w2 = ea * expCam.on * (1-easeIO((pNow-.402)/.054));
    let fovT = 45 + (expCam.fov - 45) * w2;
    let rollT = w2 > 0.001 ? expCam.roll * w2 : 0;
    const speed = reduced.current ? 0 : skillsSpeed(pNow);
    fovT += 10 * speed;
    rollT += .105 * speed * Math.sin(2*Math.PI*easeIO((pNow-.422)/.126));
    const glide = reduced.current ? 0 : aboutSpeed(pNow);
    fovT += 8.5*glide;
    rollT -= .105*glide*Math.sin(2*Math.PI*aboutTravel(pNow));
    const signal = reduced.current ? 0 : contactSpeed(pNow);
    fovT += 9*signal;
    rollT += .11*signal*Math.sin(2*Math.PI*contactTravel(pNow));
    const transit = reduced.current ? 0 : careerSpeed(pNow);
    rollT += .095 * transit * Math.sin(2*Math.PI*careerTransit(pNow));
    fovT += 11 * hwB + transit*9;
    if (Math.abs(pc.fov - fovT) > 0.01) {
      pc.fov = fovT;
      pc.updateProjectionMatrix();
    }
    // phone portrait: lift the Experience scene into the free area above the bottom text card
    const lift = size.width<=size.height ? 1 : portraitAmount(size.width/size.height);
    const vo = lift * w2 * easeIO((pNow-.341)/.057) * (size.height<745 ? .18 : .20) * size.height;
    if (Math.abs(vo - viewOff.current) > .01) {
      viewOff.current = vo;
      if (vo > 0.5) pc.setViewOffset(size.width, size.height, 0, vo, size.width, size.height);
      else pc.clearViewOffset();
    }
    if (Math.abs(rollT) > 0.0005) camera.rotateZ(rollT);
  }, -3);

  return null;
}
