import { fx } from "./scrollFx";
import { directBRDF } from "./alloy";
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
${directBRDF}
varying vec3 local, normalV, lightV;
uniform vec3 mineral;
uniform sampler2D mark;
uniform float seed, time, uFade, selected;
float hash(vec3 v){
  v=fract(v*.1031);
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
// Value and analytic gradient from the same eight corners. This stays
// continuous across the poles and rotates with the mineral surface.
vec4 rock(vec3 p){
  vec3 i=floor(p), t=fract(p);
  vec3 f=t*t*(3.-2.*t);
  vec2 k=vec2(1.,0.);
  vec4 a=vec4(hash(i),hash(i+k.yxy),hash(i+k.yyx),hash(i+k.yxx));
  vec4 b=vec4(hash(i+k.xyy),hash(i+k.xxy),hash(i+k.xyx),hash(i+k.xxx));
  vec4 v=mix(a,b,f.x);
  vec2 h=mix(v.xz,v.yw,f.y);
  vec4 dx=b-a;
  vec2 gx=mix(dx.xz,dx.yw,f.y);
  vec3 gradient=vec3(mix(gx.x,gx.y,f.z),mix(v.y-v.x,v.w-v.z,f.z),h.y-h.x);
  return vec4(mix(h.x,h.y,f.z),gradient*(6.*t*(1.-t)));
}
vec3 downhill(vec3 gradient,vec3 radial){
  vec3 slope=gradient-radial*dot(gradient,radial);
  return -slope*inversesqrt(.24+dot(slope,slope));
}
vec2 erodedRock(vec3 q){
  // Advect each smaller octave along the previous slope. The channels
  // deepen on hillsides and taper off on gently sloping plateaus.
  vec4 bed=rock(q*4.+seed);
  vec3 flow=downhill(bed.yzw,q);
  vec4 ridge=rock(q*11.+flow*.83);
  vec3 branch=downhill(bed.yzw+.54*ridge.yzw,q);
  float fine=rock(q*32.+1.47*branch).x;
  float gully=1.-smoothstep(.01,.19,abs(ridge.x-.5));
  float cuts=1.-smoothstep(.01,.18,abs(fine-.5));
  float grade=dot(flow,flow);
  float coarse=.61*bed.x+.29*ridge.x+.05+grade*.22*(.34-gully);
  return vec2(coarse,coarse+.10*(fine-.5)+grade*.13*(.34-cuts));
}
void main(){
  vec3 n=normalize(normalV);
  float turn=time*.115+seed;
  vec3 q=normalize(local);
  q.xz=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*q.xz;
  vec2 terrain=erodedRock(q);
  vec2 bands=sin(37.*q.y+7.*terrain+sin(q.z*6.))*.17+.47;
  vec2 levels=mix(terrain,bands,step(.5,fract(seed*.618)));
  // Filter both height and slope using the projected footprint. Take the
  // two derivatives independently to avoid differentiating a derivative.
  float pixel=max(length(dFdx(q)),length(dFdy(q)));
  float detail=1.-smoothstep(.015,.055,pixel);
  float relief=mix(levels.x,levels.y,detail);
  vec3 L=normalize(normalize(lightV)+vec3(.07,.25,.24));
  float diffuse=smoothstep(-.34,.94,dot(n,L));
  float edge=pow(1.-max(n.z,0.),2.);
  vec3 base=mix(mineral*.08,mineral*1.4,smoothstep(.28,.8,relief));
  // Keep the mineral relief tied to the rotating terrain. Bound slopes
  // near the silhouette so glints cannot obscure the technology mark.
  vec2 dx=dFdx(levels),dy=dFdy(levels);
  vec2 slope=mix(vec2(dx.x,dy.x),vec2(dx.y,dy.y),detail)/max(fwidth(n.xy),vec2(.001));
  vec3 surface=normalize(n-vec3(clamp(slope,-3.,3.)*.067*n.z,0.));
  float rough=mix(.58,.32,smoothstep(.24,.75,relief));
  vec3 col=base*(.11+.19*diffuse)+mineral*edge*(.75+2.25*diffuse+selected);
  col+=directSurface(base,.04,rough,surface,L)*vec3(2.82,2.72,2.61);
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
