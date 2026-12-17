import * as THREE from "three";
import { Effect, EffectAttribute, BlendFunction } from "postprocessing";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { useJourneyProgress } from "./JourneyProgressContext";
import { stationScale, sunPosition } from "./portrait";
import { smooth } from "./layout";
import { skillsFocus } from "./skillsFocus";
import { prefersReducedMotion } from "@/utils/heroCapabilities";
import { scrollNav } from "./scrollNav";

// Full-resolution optical pass. The DOM stays sharp and the shutter closes
// immediately after settling. No history buffer to ghost on scroll reversal.
const shader = `
uniform vec2 origin, hole;
uniform float ratio, lensRadius, shutter, focal;
void mainImage(const in vec4 inputColor,const in vec2 uv,const in float depth,out vec4 outputColor) {
  vec2 direction = uv-origin;
  vec2 metric = vec2(ratio,1.);
  vec2 d = (uv-hole)*metric;
  float r=length(d)/max(.0001,lensRadius);
  vec3 col = inputColor.rgb;
  if(lensRadius>.001 && r>.96 && r<2.8){
    float bend=.133*smoothstep(.96,1.15,r)*(1.-smoothstep(1.2,2.8,r))/r;
    col=texture2D(inputBuffer,uv+(uv-hole)*bend).rgb;
  }
  if(shutter>.001){
    float dist=0.1*80./(80.-depth*79.9);
    float coc=depth>.99995?0.:min(1.,abs(dist-focal)/max(dist,.5));
    vec2 stepUV=direction*shutter*.006;
    vec2 blur=vec2(1./ratio,1.)*coc*shutter*.003;
    vec3 sum=col*2.;
    for(int i=1;i<=3;i++){
      float f=float(i);
      vec2 tap=stepUV*f+blur*vec2(cos(f*2.4),sin(f*2.4));
      sum+=texture2D(inputBuffer,uv+tap).rgb+texture2D(inputBuffer,uv-tap).rgb;
    }
    col=mix(col,sum*.125,smoothstep(.025,.32,length(direction*metric)+coc));
  }
  outputColor=vec4(col,inputColor.a);
}`;

export default function Optics(){
  const {progressRef,earthRef,expIndexRef,workIndexRef}=useJourneyProgress();
  const v=useMemo(()=>new THREE.Vector3(),[]);
  const calm=useMemo(()=>prefersReducedMotion(),[]);
  const state=useRef({p:0,speed:0});
  const lens=useMemo(()=>{
    const origin = new THREE.Uniform(new THREE.Vector2());
    const hole = new THREE.Uniform(new THREE.Vector2());
    const ratio = new THREE.Uniform(1);
    const lensRadius = new THREE.Uniform(0);
    const shutter = new THREE.Uniform(0);
    const focal = new THREE.Uniform(10);
    const effect=new Effect("OrbitalLens",shader,{
      blendFunction:BlendFunction.NORMAL,
      attributes:EffectAttribute.DEPTH,
      uniforms:new Map<string, THREE.Uniform>(Object.entries({origin,hole,ratio,lensRadius,shutter,focal}))
    });
    return {effect,origin,hole,ratio,lensRadius,shutter,focal};
  },[]);
  useFrame(({camera,size},dt)=>{
    const p=progressRef.current;
    const aspect=size.width/size.height;
    const s=state.current;
    const position=p+workIndexRef.current*.012+expIndexRef.current*.104;
    const speed=Math.min(1,Math.abs(position-s.p)/Math.max(.001,dt)*7);
    s.p=position;
    s.speed=calm || performance.now()<scrollNav.cutUntil ? 0 : THREE.MathUtils.damp(s.speed,speed,11,dt);
    const u=lens;
    // eslint-disable-next-line react-hooks/immutability -- uniforms belong to the live postprocessing pass
    u.shutter.value=s.speed*.84;
    u.ratio.value=aspect;
    u.origin.value.set(.5+.5*earthRef.current.vanishX/aspect,.5+.5*earthRef.current.vanishY);
    u.focal.value=p>.33 && p<.45?7.1*stationScale("experience",aspect):10;
    const visibility=smooth((p-.533)/.035)*(1-smooth((p-.624)/.023))*(1-skillsFocus.w);
    u.lensRadius.value=0;
    if(visibility>0){
      camera.updateMatrixWorld();
      sunPosition(size.width,size.height,v).applyMatrix4(camera.matrixWorldInverse);
      const radius=.405*stationScale("skills",aspect)*camera.projectionMatrix.elements[5]/Math.max(.1,-v.z);
      v.applyMatrix4(camera.projectionMatrix);
      u.hole.value.set(.5+.5*v.x,.5+.5*v.y);
      u.lensRadius.value=visibility*radius;
    }
  });
  return <primitive object={lens.effect}/>;
}
