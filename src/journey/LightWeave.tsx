import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { fx } from "./scrollFx";
import { useJourneyProgress } from "./JourneyProgressContext";
import { prefersReducedMotion } from "@/utils/heroCapabilities";

// A fan of fine filaments. Shared vertices are animated on the GPU,
// so the entire field takes one draw call.
function strands() {
  const positions = [];
  const steps = 160;
  for (let row = 0; row < 52; row++) {
    for (let i = 0; i < steps; i++) {
      for (let end = i; end <= i+1; end++) {
        positions.push(end/steps * 2 - 1, row/51, 0);
      }
    }
  }
  return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(positions,3));
}

const vertex = `
uniform float t, portrait;
uniform vec2 pointer;
varying vec4 ink;
void main() {
  float u = position.x, v = position.y;
  float x = 13. * u;
  float z = -4.7 + v * 3.1 + 1.4 * sin(3.2*u + t*.29 + 1.2*v);
  float phase = 4.6*u + v*1.86 + t*.32;
  float amp = .92 + .63*cos(u*3.4+t*.16);
  float y = -1.15 + 2.35 * smoothstep(.10,.94,abs(u))
    + amp * sin(phase) + .62 * cos(7.*u-2.*v-t*.27) + (v-.5)*1.32;
  y += pointer.y*.4 + pointer.x*u*.4;
  float edge = smoothstep(.09,.68,abs(u));
  float peak = pow(max(0.,cos(5.4*u + v*2.8-t*.6)),12.);
  float line = .14 + .86*pow(1.-v,3.) + .64*pow(v,9.);
  float glow = (.12 + .26*peak) * line * (.06+.94*edge);
  ink = vec4(mix(vec3(.014,.56,.76),vec3(.08,1.,.74),v),glow);
  gl_Position = projectionMatrix*modelViewMatrix*vec4(x,y * (1.-.54*portrait),z,1.);
}`;
const fragment = `
uniform float uFade;
varying vec4 ink;
void main() { gl_FragColor=vec4(ink.rgb,ink.a*uFade); }`;

export default function LightWeave(){
  const geometry = useMemo(()=>strands(),[]);
  const calm = useMemo(()=>prefersReducedMotion(),[]);
  const {pointerRef} = useJourneyProgress();
  const material = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(()=>({t:{value:0},portrait:{value:0},uFade:{value:1},pointer:{value:new THREE.Vector2()}}),[]);
  useFrame(({size},dt)=>{
    if (!material.current) return;
    const u = material.current.uniforms;
    u.portrait.value = THREE.MathUtils.smoothstep(1.4-size.width/size.height,0,1);
    if (calm) return;
    u.t.value = fx.t;
    const v = u.pointer.value as THREE.Vector2;
    v.x = THREE.MathUtils.damp(v.x,pointerRef.current.x,4,dt);
    v.y = THREE.MathUtils.damp(v.y,pointerRef.current.y,4,dt);
  });
  return <lineSegments geometry={geometry} frustumCulled={false}>
    <shaderMaterial ref={material} uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment}
      transparent depthWrite={false} blending={THREE.AdditiveBlending}/>
  </lineSegments>;
}
