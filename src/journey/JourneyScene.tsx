import Optics from "./Optics";
import { careerFlight } from "./careerFlight";
import { Suspense, useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { makeEnvTexture } from "./env";

/** Procedural reflection environment for the glass / metal materials. */
function Env() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const tex = makeEnvTexture(gl);
    // eslint-disable-next-line react-hooks/immutability -- three.js objects are mutated per frame by design
    scene.environment = tex;
    scene.environmentIntensity = 1;
    return () => {
      scene.environment = null;
      tex.dispose();
    };
  }, [gl, scene]);
  return null;
}
import { useState } from "react";
import { EffectComposer, Bloom, FXAA } from "@react-three/postprocessing";
import Signature from "./Signature";
import CameraRig from "./CameraRig";
import OrbitSky from "./OrbitSky";
import StarFlight from "./StarFlight";
import CursorGlow3D from "./CursorGlow3D";
import WorkPanels from "./WorkPanels";
import ExperienceTimeline from "./ExperienceTimeline";
import SkillsOrbit from "./SkillsOrbit";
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
  return (
    <>
      <color attach="background" args={["#0a0c0f"]} />
      <fog attach="fog" args={["#080b0e", 12, 52]} />

      <Env />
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
      <SkillsOrbit />
      <AboutCalm />

      {!low && (
        <Suspense fallback={null}>
          <EffectComposer multisampling={0}>
            <Optics/>
            <FXAA/>
            <Bloom intensity={0.41} luminanceThreshold={0.62} luminanceSmoothing={0.35} mipmapBlur />
          </EffectComposer>
        </Suspense>
      )}
    </>
  );
}
