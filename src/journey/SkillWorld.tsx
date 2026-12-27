import { fx } from "./scrollFx";
import { useMemo, useRef, type RefCallback } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { prefersReducedMotion } from "@/utils/heroCapabilities";
import { skillsFocus } from "./skillsFocus";

// Keep the name facing the visitor while the topography turns underneath it.
const vertex = `
varying vec3 local, normalV, lightV;
uniform vec3 star;
void main(){
  local = position;
  normalV = normalMatrix*normal;
  vec3 toStar = star-modelMatrix[3].xyz;
  lightV = mat3(viewMatrix)*toStar;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragment = `
varying vec3 local, normalV, lightV;
uniform vec3 mineral;
uniform sampler2D mark;
uniform float seed, time, uFade, selected;
float hash(vec3 v){
  v=fract(v*.1031);
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
float rock(vec3 p){
  vec3 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  vec2 k=vec2(1.,0.);
  return mix(mix(mix(hash(i),hash(i+k.xyy),f.x),mix(hash(i+k.yxy),hash(i+k.xxy),f.x),f.y),
             mix(mix(hash(i+k.yyx),hash(i+k.xyx),f.x),mix(hash(i+k.yxx),hash(i+k.xxx),f.x),f.y),f.z);
}
void main(){
  vec3 n=normalize(normalV);
  float turn=time*.115+seed;
  vec3 q=normalize(local);
  q.xz=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*q.xz;
  float terrain=rock(q*4.+seed)*.55+rock(q*13.)*.29+rock(q*40.)*.16;
  float bands=sin(37.*q.y+7.*terrain+sin(q.z*6.))* .17 + .47;
  float relief=mix(terrain,bands,step(.5,fract(seed*.618)));
  vec3 L=normalize(normalize(lightV)+vec3(.07,.25,.24));
  float diffuse=smoothstep(-.34,.94,dot(n,L));
  float edge=pow(1.-max(n.z,0.),2.);
  vec3 base=mix(mineral*.08,mineral*1.4,smoothstep(.28,.8,relief));
  vec3 col=base*(.09+.86*diffuse)+mineral*edge*(.75+2.25*diffuse+selected);
  col+=vec3(1.,.9,.76)*pow(max(dot(n,normalize(L+vec3(0.,0.,1.))),0.),38.)*.28;
  vec2 uv=local.xy*.97+.5;
  vec4 logo=texture2D(mark,uv);
  col=mix(col,vec3(.94,1.,1.09),logo.a);
  gl_FragColor=vec4(col,uFade);
  #include <colorspace_fragment>
}`;
const palette = ["#3f95c2","#379988","#6891be","#2b73ad","#d98a45","#2bbba5","#859cc8","#74aa99","#ad9471","#df966a"];

export default function SkillWorld({texture,index,register,core}:{
  texture:THREE.Texture;index:number;register:RefCallback<THREE.Mesh>;core:THREE.Vector3;
}) {
  const material=useRef<THREE.ShaderMaterial>(null);
  const calm=useMemo(()=>prefersReducedMotion(),[]);
  const uniforms=useMemo(()=>({
    mark:{value:texture},mineral:{value:new THREE.Color(palette[index])},
    time:{value:0},seed:{value:index+1},uFade:{value:1},selected:{value:0},star:{value:new THREE.Vector3()}
  }),[index,texture]);
  useFrame(()=>{
    const m=material.current;
    if(!m || !m.visible)return;
    m.uniforms.time.value=calm?0:fx.time;
    m.uniforms.selected.value=skillsFocus.idx===index?1:0;
    m.uniforms.star.value.copy(core);
  });
  return <mesh ref={register}>
    <sphereGeometry args={[.53,40,28]}/>
    <shaderMaterial ref={material} uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment}
      transparent depthWrite={false}/>
  </mesh>;
}
