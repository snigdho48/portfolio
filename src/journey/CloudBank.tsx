import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { getCloudArray } from "./panelFx";
import { fx } from "./scrollFx";

type Layer={ p:[number,number,number]; s:number; c:string; o:number; k:number; w:number };

// One draw for all camera-facing clouds. Each instance keeps its original
// depth, mask, size and independent rotation. Only transparent corners
// outside the circular masks are culled.
const vertex=/* glsl */`
attribute vec3 centre;
attribute vec4 motion, tint;
uniform float seconds;
uniform bool drifting;
varying vec2 coord;
flat varying vec4 dye;
flat varying float mask;
void main(){
  float i=float(gl_InstanceID);
  vec3 p=centre;
  float angle=i+motion.z*seconds;
  if(drifting){
    p.xy+=vec2(.9*sin(.08*seconds+i),.4*cos(.07*seconds+2.*i));
    angle+=.7*sin(.04*seconds+1.7*i);
  }
  float c=cos(angle),s=sin(angle);
  vec4 view=modelViewMatrix*vec4(p,1.);
  vec2 size=motion.xy*vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz));
  view.xy+=mat2(c,s,-s,c)*(position.xy*size);
  gl_Position=projectionMatrix*view;
  coord=position.xy+.5;
  mask=motion.w;
  dye=tint;
}`;
const fragment=/* glsl */`
uniform highp sampler2DArray clouds;
uniform float uFade;
varying vec2 coord;
flat varying vec4 dye;
flat varying float mask;
void main(){
  vec2 cloud=texture(clouds,vec3(coord,mask)).rg;
  gl_FragColor=vec4(dye.rgb*cloud.r,dye.a*cloud.g*uFade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export default function CloudBank({layers,drifting=false}:{layers:Layer[];drifting?:boolean}){
  const mat=useRef<THREE.ShaderMaterial>(null);
  const data=useMemo(()=>{
    const disk=new THREE.CircleGeometry(.51,24);
    const attribute=(values:number[],size:number)=>new THREE.InstancedBufferAttribute(new Float32Array(values),size);
    const centre=attribute(layers.flatMap(n=>n.p),3);
    const tint=attribute(layers.flatMap(n=>[...new THREE.Color(n.c).toArray(),n.o]),4);
    const motion=attribute(layers.flatMap(n=>[n.s,n.s*(drifting ? .62 : 1),n.w,n.k]),4);
    return {disk,centre,tint,motion};
  },[layers,drifting]);
  const uniforms=useMemo(()=>({
    uFade:{value:1},seconds:{value:0},drifting:{value:drifting},
    clouds:{value:getCloudArray()}
  }),[drifting]);
  useFrame(()=>{
    if(mat.current)mat.current.uniforms.seconds.value=fx.t;
  });
  return <mesh frustumCulled={false} raycast={()=>null}>
    <instancedBufferGeometry instanceCount={layers.length} index={data.disk.index}
      attributes-position={data.disk.attributes.position} attributes-centre={data.centre}
      attributes-tint={data.tint} attributes-motion={data.motion}/>
    <shaderMaterial ref={mat} vertexShader={vertex} fragmentShader={fragment} uniforms={uniforms}
      transparent depthWrite={false} blending={THREE.AdditiveBlending}/>
  </mesh>;
}
