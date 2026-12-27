import { fx } from "./scrollFx";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useMemo,useRef } from "react";
import { prefersReducedMotion } from "@/utils/heroCapabilities";
import { useJourneyProgress } from "./JourneyProgressContext";
import { orbitCapture } from "./warp";
import { saCollapse } from "./transitions";

// The camera-facing light field uses a warped polar mapping to show
// both sides of a tilted accretion disc around a dark centre.
const vertex = `
varying vec2 point;
void main(){
  point = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`;
const fragment = `
varying vec2 point;
uniform float uTime, uFade;
void main(){
  float tilt = .24 + .065*sin(uTime*.29);
  vec2 p = mat2(cos(tilt),-sin(tilt),sin(tilt),cos(tilt))*point;
  float r = length(p);
  float theta = atan(p.y,p.x);
  float rim = abs(r-.81);
  float shadow = 1.-smoothstep(.77,.83,r);
  float deflection = .83*exp(-p.x*p.x*1.28);
  float y = p.y + .1;
  float lens = smoothstep(-.05,.42,y)*deflection;
  float underside = y+.89*deflection;
  float lower = exp(-abs(underside+.05)*45.)*smoothstep(.05,.62,-y);
  float shift = smoothstep(-1.8,1.9,p.x);
  float ring = length(vec2(p.x,(y-lens)*5.8));
  float a = atan((y-lens)*5.8,p.x);
  float phase = a*3. - uTime*2.17/pow(max(1.,ring),1.5) + ring*7.;
  float plasma = .6+.2*sin(phase)+.11*sin(phase*3. + cos(ring*13.))+.09*sin(phase*7.);
  float thread = .68+.32*cos(ring*53.+1.4*sin(phase));
  float disk = exp(-abs(ring-1.24)*2.3)*plasma*thread;
  disk *= (1.-smoothstep(1.3,2.4,ring))*(1.-shadow*smoothstep(.0,.25,y));
  float hot = .5+.5*cos(theta+uTime*.34);
  vec3 color = mix(vec3(.06,.42,.74),vec3(.14,.92,1.),hot);
  vec3 light = color * (.17*exp(-rim*4.) + 1.4*exp(-rim*54.));
  light += vec3(.32,.88,1.)*exp(-abs(r-.88)*86.)*hot;
  light += vec3(.02,.1,.23)*exp(-rim*2.8)*(1.-shadow);
  light += mix(vec3(.4,.82,1.),vec3(1.,.52,.19),smoothstep(-1.6,.6,p.x))*disk*2.65;
  light += vec3(1.,.8,.53)*exp(-abs(y-lens)*41.-abs(p.x-.67)*1.75);
  light += vec3(.6,.71,1.)*lower*(1.-shadow)*.7;
  light += vec3(.92,.72,.45)*exp(-abs(r-.834)*148.)*(1.-shift*.73);
  light += vec3(.0002,.0004,.001)*shadow;
  gl_FragColor = vec4(light*uFade,shadow*uFade);
  #include <colorspace_fragment>
}`;

export default function GravityWell({center}:{center:THREE.Vector3}){
  const {progressRef} = useJourneyProgress();
  const body = useRef<THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>>(null);
  const uniforms=useMemo(()=>({uTime:{value:0},uFade:{value:0}}),[]);
  const calm=useMemo(()=>prefersReducedMotion(),[]);
  useFrame(({camera})=>{
    const mesh=body.current;
    if(!mesh?.parent?.visible)return;
    const p=progressRef.current;
    const growth=orbitCapture(p);
    mesh.scale.setScalar((.4+.6*growth)*(1-.65*saCollapse(p)));
    mesh.quaternion.copy(camera.quaternion);
    mesh.material.uniforms.uTime.value=calm?0:fx.time;
  });
  return <mesh position={center} ref={body} renderOrder={4}>
    <planeGeometry args={[5.2,5.2]}/>
    <shaderMaterial transparent premultipliedAlpha depthWrite={false} vertexShader={vertex} fragmentShader={fragment} uniforms={uniforms}/>
  </mesh>;
}

