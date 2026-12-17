import { scrollNav } from "./scrollNav";
import { skillsFocus } from "./skillsFocus";
import { useRef } from "react";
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

/**
 * Glides the camera between station poses (dwell + smoothstep), or flies
 * toward a panel on click. All easing is time-based so it converges the same
 * at any frame rate.
 */
export default function CameraRig({crossing}:{crossing:CareerFlight}) {
  const momentum = useRef(0);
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
  const aboutCue = useRef(-1);
  const portraitPath = useRef(crossing.about);
  const skillsCaption = useRef(-1);
  const homeVisible = useRef(true);
  const reduced = useRef(prefersReducedMotion());

  useFrame(({ camera, clock, size }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.25);
    fx.update(delta);

    if (!initialized.current) {
      cameraAt(progressRef.current, pos.current, look.current);
      camera.position.copy(pos.current);
      camera.lookAt(look.current);
      initialized.current = true;
    }

    const fly = flyTargetRef.current;
    if (flyActiveRef.current && fly) {
      const k = 1 - Math.exp(-delta * 3.2);
      pos.current.lerp(fly.position, k);
      look.current.lerp(fly.lookAt, k);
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

    const target = targetProgressRef.current;
    const cutting = performance.now() < scrollNav.cutUntil;
    if (cutting || reduced.current) momentum.current = 0;
    if (cutting) progressRef.current = target;
    else if (reduced.current) progressRef.current = Math.round(target * 5) / 5;
    else {
      // Limit the speed of a large wheel flick along each light path.
      const step = (target-progressRef.current)*(1-Math.exp(-delta*6.4));
      const flight = Math.max(target,progressRef.current) <= .205;
      const toCareer = Math.min(target,progressRef.current)>=.199 && Math.max(target,progressRef.current)<=.401;
      const toSkills = Math.min(target,progressRef.current)>=.399 && Math.max(target,progressRef.current)<=.601;
      const toAbout = Math.min(target,progressRef.current)>=.599 && Math.max(target,progressRef.current)<=.801;
      const toContact = Math.min(target,progressRef.current)>=.799;
      // Ease into the speed limit after a flick. Small movements still track directly.
      const dt = Math.min(delta,.075);
      const inFlight = flight || toCareer || toSkills || toAbout || toContact;
      const limit = inFlight ? Math.min(.124, momentum.current + dt*.86) * dt : 1;
      const travel = THREE.MathUtils.clamp(step,-limit,limit);
      momentum.current = Math.min(.124,Math.abs(travel)/Math.max(.001,dt));
      progressRef.current += travel;
    }
    if (Math.abs(target - progressRef.current) < 0.0004) progressRef.current = target;

    cameraAt(progressRef.current, desired.current, desiredLook.current);
    desired.current.x += pointerRef.current.x * PARALLAX;
    desired.current.y += pointerRef.current.y * PARALLAX * 0.6;
    const pNow = progressRef.current;
    const reveal = easeIO((pNow-.162)/.035)*(1-easeIO((pNow-.2)/.022));
    const role = reduced.current ? 1 : easeIO((pNow-.37)/.03)*easeIO((expIndexRef.current-.075)/.064)*(1-easeIO((pNow-.4)/.029));
    const skills = reduced.current ? 1 : easeIO((pNow-.563)/.035)*(1-easeIO((pNow-.6)/.033));
    const contact = reduced.current ? 1 : easeIO((pNow-.978)/.022);
    if (contactCaption.current !== contact) {
      const el = document.getElementById("contact");
      el?.style.setProperty("--contact-reveal",contact.toFixed(4));
      el?.classList.toggle("in-flight",contact<.05);
      contactCaption.current = contact;
    }
    const cue = reduced.current ? .8 : THREE.MathUtils.clamp(pNow,.743,.847);
    if (cue !== aboutCue.current || portraitPath.current !== crossing.about) {
      const about = document.getElementById("about");
      const depart = 1-easeIO((cue-.801)/.031);
      const copy = easeIO((cue-.782)/.018)*depart;
      portraitPath.current = crossing.about;
      crossing.about.alignPortrait(cue);
      about?.style.setProperty("--heading-reveal",(easeIO((cue-.777)/.021)*depart).toFixed(4));
      about?.style.setProperty("--photo-reveal",(easeIO((cue-.743)/.024)*(1-easeIO((cue-.817)/.03))).toFixed(4));
      about?.style.setProperty("--about-reveal",copy.toFixed(4));
      about?.classList.toggle("in-flight",copy<.05);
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
    const ct = clock.elapsedTime;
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
    const k = cutting || reduced.current || guided ? 1 : 1 - Math.exp(-delta * 8.5);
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
    if (Math.abs(vo - viewOff.current) > 0.5) {
      viewOff.current = vo;
      if (vo > 0.5) pc.setViewOffset(size.width, size.height, 0, vo, size.width, size.height);
      else pc.clearViewOffset();
    }
    if (Math.abs(rollT) > 0.0005) camera.rotateZ(rollT);
  }, -3);

  return null;
}
