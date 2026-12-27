import { fx } from "./scrollFx";
import * as THREE from "three";
import { createFilm } from "./film";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { useJourneyProgress } from "./JourneyProgressContext";
import { stationScale, sunPosition } from "./portrait";
import { smooth } from "./layout";
import { skillsFocus } from "./skillsFocus";
import { prefersReducedMotion } from "@/utils/heroCapabilities";
import { scrollNav } from "./scrollNav";

// Full-resolution optical pass. The DOM stays sharp and the shutter closes
// immediately after settling. No history buffer to ghost on scroll reversal.
export default function Optics(){
  const {progressRef,earthRef,expIndexRef,workIndexRef}=useJourneyProgress();
  const v=useMemo(()=>new THREE.Vector3(),[]);
  const calm=useMemo(()=>prefersReducedMotion(),[]);
  const state=useRef({p:0,speed:0});
  const renderer=useThree(s=>s.gl);
  const lens=useMemo(()=>createFilm(renderer.extensions.has("EXT_color_buffer_float")),[renderer]);
  useEffect(()=>()=>lens.dispose(),[lens]);
  // CameraRig consumes the previous result at -6. Poll once before
  // the -3 camera callback publishes the new pose to the HTML overlay.
  useFrame(({gl})=>{fx.skipped=!lens.canSubmit(gl);},-3.5);
  useFrame(({camera,size,gl,scene})=>{
    const dt=fx.cameraDelta;
    const p=progressRef.current;
    const aspect=size.width/size.height;
    const s=state.current;
    const position=p+workIndexRef.current*.012+expIndexRef.current*.104;
    const speed=Math.min(1,Math.abs(position-s.p)/Math.max(.001,dt)*7);
    s.p=position;
    s.speed=calm || performance.now()<scrollNav.cutUntil ? 0 : THREE.MathUtils.damp(s.speed,speed,11,dt);
    if(fx.skipped)return;
    const u=lens;
    // eslint-disable-next-line react-hooks/immutability -- uniforms belong to the live postprocessing pass
    u.shutter.value=s.speed*.76;
    u.ratio.value=aspect;
    u.origin.value.set(.5+.5*earthRef.current.vanishX/aspect,.5+.5*earthRef.current.vanishY);
    // The gallery and portrait are composited layers without scene depth.
    const layered=(p>.11 && p<.29) || (p>.70 && p<.90);
    u.focal.value=layered ? 0 : p>.33 && p<.45 ? 7.1*stationScale("experience",aspect) : 10;
    const visibility=smooth((p-.533)/.035)*(1-smooth((p-.624)/.023))*(1-skillsFocus.w);
    u.lensRadius.value=0;
    if(visibility>0){
      camera.updateMatrixWorld();
      sunPosition(size.width,size.height,v).applyMatrix4(camera.matrixWorldInverse);
      const radius=.405*stationScale("skills",aspect)*camera.projectionMatrix.elements[5]/Math.max(.1,-v.z);
      v.applyMatrix4(camera.projectionMatrix);
      u.hole.value.set(.5+.5*v.x,.5+.5*v.y);
      u.lensRadius.value=visibility*radius;
    }
    lens.render(gl,scene,camera);
  },1);
  return null;
}
