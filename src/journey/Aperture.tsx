import { fx } from "./scrollFx";
import { directBRDF } from "./alloy";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { useJourneyProgress } from "./JourneyProgressContext";
import { smooth } from "./layout";
import { prefersReducedMotion } from "@/utils/heroCapabilities";

// A continuous annular mesh. Each blade slides tangentially, leaving
// a nine-sided opening, then retracts into the machined outer sleeve.
const vertex = `
varying vec2 p;
void main(){
  p = position.xy / .407;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`;
const fragment = `
${directBRDF}
varying vec2 p;
uniform float opening;
void main() {
  float radius = length(p);
  float theta = atan(p.y,p.x) + opening * .6;
  float sector = 6.2831853 / 9.;
  float blade = fract((theta + radius * (.83 - .29 * opening)) / sector);
  float edge = radius * cos((blade - .5) * sector) - mix(.41,1.02,opening);
  if (edge < 0.) discard;
  vec2 radial = p / max(radius,.001);
  vec2 tangent = vec2(-radial.y,radial.x);
  vec3 N = normalize(vec3(tangent*(.12+.42*blade)+radial*(radius-.72)*.6,1.));
  vec3 alloy = vec3(.14,.28,.34);
  vec3 metal = .28*alloy + directSurface(alloy,.86,.46-.09*blade,N,normalize(vec3(-.65,.84,1.)))*1.45;
  metal *= (.28 + .72 * blade) * smoothstep(0.,.12,blade);
  metal += vec3(.28,.51,.56) * smoothstep(.968,1.,blade);
  metal += vec3(.08,.97,.87) * exp(-edge * 48.);
  metal *= 1.-.8*smoothstep(.76,.99,radius);
  gl_FragColor=vec4(metal,1.);
}`;

export default function Aperture({ hover }: { hover: RefObject<boolean> }) {
  const plate = useRef<THREE.Mesh<THREE.RingGeometry, THREE.ShaderMaterial>>(null);
  const { progressRef } = useJourneyProgress();
  const uniforms = useMemo(() => ({ opening: { value: 0 } }), []);
  const calm = useRef(prefersReducedMotion());
  useFrame(() => {
    const dt=fx.delta;
    if (!plate.current || progressRef.current > .12) return;
    const travel = smooth((progressRef.current - .013) / .049);
    const aperture = plate.current.material.uniforms.opening;
    const target = hover.current && !calm.current ? .44 : 0;
    aperture.value = Math.max(travel, THREE.MathUtils.damp(aperture.value, target, 8, dt));
    plate.current.visible = aperture.value < .97;
  });
  return <mesh ref={plate} position={[0,0,.063]}>
    <ringGeometry args={[.16,.407,112]}/>
    <shaderMaterial vertexShader={vertex} fragmentShader={fragment} uniforms={uniforms}/>
  </mesh>;
}
