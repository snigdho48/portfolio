import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { skillsFocus } from "./skillsFocus";
import { useJourneyProgress } from "./JourneyProgressContext";
import { fx } from "./scrollFx";
import { prefersReducedMotion } from "@/utils/heroCapabilities";

// Each hop connects two actual orbiting bodies. Route changes retrace
// from the selected client or runtime through its downstream services.
const areas=[[2,1,6],[0,1,6],[2,1],[5,9],[1,6],[7,3,8,4],[]];
const routes=[[0,1,6],[1,0],[2,1,6],[3,8,4],[4,8,3],[5,9],[6,1],[7,3,8],[8,3],[9,5]];
const segments=96;
const vertexShader=`
uniform vec3 nodes[4];
uniform float legs,phase,reach;
varying float intensity;
void main(){
  int i=int(position.y);
  float u=position.x;
  vec3 start=nodes[i],end=nodes[i+1];
  vec3 d=end-start;
  vec3 side=normalize(vec3(-d.y,d.x,.001));
  vec3 pos=mix(start,end,u)+4.*u*(1.-u)*(.36*length(d)*side+vec3(0.,.26,.48));
  float f=(float(i)+u)/max(legs,1.);
  float head=fract(f-phase);
  float pulse=exp(-22.*min(head,1.-head));
  intensity=(.18+1.6*pulse)*smoothstep(.04,.21,u)*(1.-smoothstep(.79,.96,u));
  intensity*=1.-smoothstep(reach-.1,reach,f);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
  gl_PointSize=1.75+3.85*pulse;
}`;
const fragmentShader=`
varying float intensity;
uniform float uFade;
void main(){
  vec2 xy=gl_PointCoord*2.-1.;
  gl_FragColor=vec4(vec3(.29,1.,.86)*intensity*exp(-dot(xy,xy)*2.4)*uFade,1.);
  #include <colorspace_fragment>
}`;

export default function StackSignal({positions,hovered}:{positions:THREE.Vector3[];hovered:RefObject<number>}){
  const {progressRef}=useJourneyProgress();
  const dots=useRef<THREE.Points<THREE.BufferGeometry,THREE.ShaderMaterial>>(null);
  const last=useRef<number[]>([]);
  const calm=useMemo(()=>prefersReducedMotion(),[]);
  const path=useMemo(()=>{
    const a=new Float32Array(segments*9);
    for(let j=0;j<segments*3;j++){
      a[j*3]=(j%segments)/segments;
      a[j*3+1]=Math.floor(j/segments);
    }
    return a;
  },[]);
  const uniforms=useMemo(()=>({
    nodes:{value:Array.from({length:4},()=>new THREE.Vector3())},
    phase:{value:0},legs:{value:0},reach:{value:0},uFade:{value:0},
  }),[]);
  useFrame(() =>{
    const dt=fx.delta;
    const obj=dots.current;
    if(!obj)return;
    const idx=hovered.current>=0?hovered.current:skillsFocus.idx;
    const route=idx>=0?routes[idx]:areas[skillsFocus.area];
    const p=progressRef.current;
    obj.visible=p>.565 && p<.637 && route.length>1;
    if(!obj.visible)return;
    const u=obj.material.uniforms;
    if(last.current!==route){
      last.current=route;
      u.reach.value=0;
    }
    for(let i=0;i<route.length;i++)u.nodes.value[i].copy(positions[route[i]]);
    u.legs.value=route.length-1;
    u.phase.value=calm?.34:fx.time*.44;
    u.reach.value=calm?1.1:Math.min(1.1,u.reach.value+dt*1.62);
    obj.geometry.setDrawRange(0,segments*u.legs.value);
  });
  return <points ref={dots} frustumCulled={false} renderOrder={1.5} raycast={()=>null}>
    <bufferGeometry><bufferAttribute attach="attributes-position" args={[path,3]}/></bufferGeometry>
    <shaderMaterial uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader}
      transparent depthWrite={false} blending={THREE.AdditiveBlending}/>
  </points>;
}
