import { fx } from "./scrollFx";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { prefersReducedMotion } from "@/utils/heroCapabilities";
import { useJourneyProgress } from "./JourneyProgressContext";
import { smooth } from "./layout";
import { mulberry32 } from "./rng";
import { contactSpeed, contactTravel, aboutSpeed, aboutTravel, careerSpeed, careerTransit } from "./transitions";
import { skillsSpeed } from "./warp";

// A single draw call. Project each star's head and tail separately, so
// foreshortening and streak length depend on depth during the lens dive.
const vertex = `
attribute vec4 seed;
uniform float aspect, pixel, distanceZ, time, stretch, weight, bank, cover;
uniform vec2 drift, vanishing;
uniform vec3 silhouette, giant;
varying vec2 point;
varying float power, tint;
void main(){
  float z = fract(seed.z - distanceZ);
  float c = cos(bank), s = sin(bank);
  vec2 xy = mat2(c,-s,s,c) * seed.xy + drift;
  // The tail is the endpoint closest to the vanishing point. Reject a
  // whole quad only when both endpoints miss the same viewport edge,
  // including both diagonal corners of even the widest star.
  float tailZ = z+.09+stretch*(.035+.16*seed.w);
  vec2 bounds = vec2(aspect,1.)+abs(vanishing)+pixel*4.1;
  if(any(greaterThan(abs(xy),bounds*tailZ))){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  vec2 direction = normalize(xy);
  vec2 lateral = vec2(direction.y,-direction.x);
  float w = pixel*(.78+pow(seed.w,8.)*2.1);
  vec2 head = xy / (z+.09);
  vec2 tail = xy / tailZ;
  vec2 center = mix(tail,head,position.x*.5+.5);
  vec2 q = center + vanishing + (direction*position.x + lateral*position.y)*w;
  gl_Position = vec4(q.x/aspect,q.y,.999,1.);
  point = position.xy;
  power = smoothstep(0.,.08,z) * (1.-smoothstep(.82,1.,z));
  power *= (.18+pow(seed.w,5.)*1.3)*(.78+.22*sin(time*1.4+seed.x*37.));
  power *= weight + stretch*(.55+seed.w);
  float altitude = length(q - silhouette.xy) - silhouette.z;
  power *= mix(1.,smoothstep(0.,.10,altitude),cover);
  power *= smoothstep(giant.z,giant.z+.017,length(q-giant.xy));
  tint = seed.w;
}`;
const fragment = `
varying vec2 point;
varying float power, tint;
void main(){
  float core = exp(-dot(point,point)*5.);
  float halo = .09*exp(-dot(point,point)*1.7);
  vec3 color = mix(vec3(.17,.65,.91),vec3(.96,.94,.81),tint);
  gl_FragColor = vec4(color*(core+halo)*power,1.);
}`;

export default function StarFlight({project=false}:{project?:boolean}){
  const {earthRef, progressRef, pointerRef, workIndexRef,expIndexRef} = useJourneyProgress();
  const calm = useMemo(()=>prefersReducedMotion(),[]);
  const seeds = useMemo(()=>{
    const random = mulberry32(385);
    const a = new Float32Array(6500*4);
    for(let i=0;i<a.length;i+=4){
      a[i]=(random()-.5)*4.8;
      a[i+1]=(random()-.5)*2.4;
      a[i+2]=random();
      a[i+3]=random();
    }
    return a;
  },[]);
  const uniforms = useMemo(()=>({
    aspect:{value:1}, pixel:{value:.002}, distanceZ:{value:0}, time:{value:0},
    giant:{value:new THREE.Vector3()}, vanishing:{value:new THREE.Vector2()}, silhouette:{value:new THREE.Vector3()}, cover:{value:1}, weight:{value:1}, stretch:{value:0}, bank:{value:0}, drift:{value:new THREE.Vector2()}
  }),[]);
  const aim = useRef(new THREE.Vector2());
  const mat=useRef<THREE.ShaderMaterial>(null);
  useFrame(({size,clock},frameDt)=>{
    const dt=project ? Math.min(frameDt,1/24) : fx.delta;
    if(!mat.current) return;
    const p=progressRef.current;
    const u=mat.current.uniforms;
    const dive=smooth((p-.038)/.135);
    const crossing = careerTransit(p);
    const speed = calm ? 0 : careerSpeed(p);
    const jump=smooth((p-.416)/.14);
    const chase=calm?0:skillsSpeed(p);
    const glide=calm?0:aboutSpeed(p);
    const signal=calm?0:contactSpeed(p);
    const t=calm ? 0 : project ? clock.elapsedTime : fx.time;
    u.aspect.value=size.width/size.height;
    u.pixel.value=2.6/size.height;
    u.time.value=t;
    u.distanceZ.value=t*.0022+dive*.76+crossing*.59+jump*.88+aboutTravel(p)*.64+contactTravel(p)*.68+p*.63+workIndexRef.current*.022+expIndexRef.current*.18;
    u.bank.value=.3*dive+.12*speed*Math.sin(2*Math.PI*crossing)+.16*chase*Math.sin(2*Math.PI*jump)-.14*glide*Math.sin(2*Math.PI*aboutTravel(p))+.15*signal*Math.sin(2*Math.PI*contactTravel(p))+.06*expIndexRef.current;
    const earth = earthRef.current;
    const aimDelta=project ? dt : fx.cameraDelta;
    u.vanishing.value.lerp(aim.current.set(earth.vanishX,earth.vanishY),1-Math.exp(-aimDelta*18));
    u.giant.value.set(earth.giantX,earth.giantY,earth.giantRadius);
    u.silhouette.value.set(earth.centerX, earth.centerY, earth.radius);
    u.cover.value=1-smooth((p-.06)/.035);
    u.weight.value=.49+speed*.29+chase*.38+glide*.32+signal*.34-.39*smooth((p-.12)/.06);
    u.stretch.value=fx.travel*(Math.sin(Math.PI*dive)*.31+speed*.21+chase*.28+glide*.22+signal*.24);
    const v=u.drift.value;
    v.x=THREE.MathUtils.damp(v.x,calm?0:pointerRef.current.x*.012,4,dt);
    v.y=THREE.MathUtils.damp(v.y,calm?0:pointerRef.current.y*.009,4,dt);
  });
  return <mesh frustumCulled={false} renderOrder={-80}>
    <instancedBufferGeometry>
      <bufferAttribute attach="index" args={[new Uint16Array([0,1,2,0,2,3]),1]}/>
      <bufferAttribute attach="attributes-position" args={[new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]),3]}/>
      <instancedBufferAttribute attach="attributes-seed" args={[seeds,4]}/>
    </instancedBufferGeometry>
    <shaderMaterial ref={mat} uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment}
      transparent blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} forceSinglePass/>
  </mesh>;
}

