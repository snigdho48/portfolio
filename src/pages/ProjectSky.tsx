import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useState } from "react";
import { JourneyProgressProvider, useJourneyProgress } from "@/journey/JourneyProgressContext";
import OrbitSky from "@/journey/OrbitSky";
import StarFlight from "@/journey/StarFlight";
import { isLowTier, prefersReducedMotion } from "@/utils/heroCapabilities";

function Sky({index,accent}:{index:number;accent:string}){
  const {setPointer}=useJourneyProgress();
  const project=useMemo(()=>({index,accent}),[index,accent]);
  useEffect(()=>{
    if(prefersReducedMotion()) return;
    const move=(e:PointerEvent)=>setPointer(2*e.clientX/window.innerWidth-1,1-2*e.clientY/window.innerHeight);
    window.addEventListener("pointermove",move,{passive:true});
    return ()=>window.removeEventListener("pointermove",move);
  },[setPointer]);
  return <>
    <OrbitSky project={project}/>
    <StarFlight project/>
  </>;
}

export default function ProjectSky({index,accent}:{index:number;accent:string}){
  const [low]=useState(isLowTier);
  const [calm]=useState(prefersReducedMotion);
  const [hidden,setHidden]=useState(document.hidden);
  useEffect(()=>{
    const sync=()=>setHidden(document.hidden);
    document.addEventListener("visibilitychange",sync);
    return ()=>document.removeEventListener("visibilitychange",sync);
  },[]);
  return <div className="project-sky" aria-hidden="true">
    <Canvas dpr={low?1:[1,1.4]} frameloop={hidden?"never":calm?"demand":"always"} gl={{antialias:false,alpha:false}}>
      <Suspense fallback={null}>
        <JourneyProgressProvider><Sky index={index} accent={accent}/></JourneyProgressProvider>
      </Suspense>
    </Canvas>
  </div>;
}

