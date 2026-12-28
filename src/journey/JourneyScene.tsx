import Optics from "./Optics";
import { careerFlight } from "./careerFlight";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { installEnvironment } from "./env";
import { Grain, makeGrain } from "./alloy";
import { warmJourney } from "./warmJourney";

/** Procedural reflection environment for the glass / metal materials. */
function Env({direct}:{direct:boolean}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree(s=>s.camera);
  const warm=useRef<ReturnType<typeof warmJourney>|null>(null);
  useFrame(()=>warm.current?.draw(),-7);
  useEffect(() => {
    // Strict Mode can dispose the first mount before its programs finish
    // linking. Only queue GPU work for the mount that survives this commit.
    let active = true;
    let release: ReturnType<typeof installEnvironment> | undefined;
    queueMicrotask(() => {
      if (!active) return;
      release = installEnvironment(gl,scene);
      warm.current=warmJourney(gl,scene,camera,direct);
    });
    return () => {
      active = false;
      warm.current?.dispose();
      warm.current=null;
      release?.();
    };
  }, [gl, scene, camera, direct]);
  return null;
}


import SignalGate from "./SignalGate";
import Signature from "./Signature";
import CameraRig from "./CameraRig";
import OrbitSky from "./OrbitSky";
import StarFlight from "./StarFlight";
import CursorGlow3D from "./CursorGlow3D";
import WorkPanels from "./WorkPanels";
import ExperienceTimeline from "./ExperienceTimeline";
import SkillsOrbit from "./SkillsOrbit";
import SignalPortrait from "./SignalPortrait";
import AboutCalm from "./AboutCalm";
import ContactPortal from "./ContactPortal";
import { isLowTier } from "@/utils/heroCapabilities";

/**
 * Full journey scene: hero -> work -> experience -> skills -> about -> contact.
 * The 3D world is always the dark charcoal night scene (the HTML overlay is
 * scoped to dark tokens inside the journey track), so it stays readable in
 * both site themes. The procedural sky surrounds lit, reflective hardware.
 */
export default function JourneyScene() {
  const size = useThree(s=>s.size);
  const crossing = useMemo(()=>careerFlight(size.width,size.height),[size.width,size.height]);
  const [low] = useState(isLowTier);
  const grain = useMemo(()=>makeGrain(),[]);
  useEffect(()=>()=>grain.dispose(),[grain]);
  return (
    <Grain.Provider value={grain}>
      <color attach="background" args={["#0a0c0f"]} />
      <fog attach="fog" args={["#080b0e", 12, 52]} />

      <Env direct={low} />
      <directionalLight position={[6,9,4]} color="#fff1d8" intensity={2.1}/>
      <directionalLight position={[-7,2,-5]} color="#88c6ff" intensity={2.7}/>
      <hemisphereLight args={["#c1e5ff","#192333",.34]}/>
      <CameraRig crossing={crossing} />
      {/* Resolve the moving antenna before the light trail projects its tip. */}
      <ContactPortal flight={crossing.contact} />
      <Signature crossing={crossing} />
      <CursorGlow3D />
      <OrbitSky />
      <StarFlight />
      <WorkPanels />
      <ExperienceTimeline />
      <SignalGate path={crossing.skills} />
      <SkillsOrbit />
      <AboutCalm />
      <SignalPortrait frame={crossing.about.frame} />

      {!low && <Optics/>}
    </Grain.Provider>
  );
}
