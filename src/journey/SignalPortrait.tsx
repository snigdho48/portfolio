import type { PortraitFrame } from "./aboutFlight";
import { portraitAnchor } from "./screenAnchors";
import { stationActive } from "./stationVisibility";
import { fx } from "./scrollFx";
import { directBRDF } from "./alloy";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useJourneyProgress } from "./JourneyProgressContext";
import { portraitBand, portraitTiles } from "./portraitTiles";
import { prefersReducedMotion } from "@/utils/heroCapabilities";

// One indexed quad, instanced over a sampled depth field of the original
// portrait. Adjacent tiles recover the original UVs when locked together.
const vertexShader = `
${directBRDF}
attribute vec4 tile;
uniform vec2 centre, extent, tilt;
uniform float gather, release;
varying vec2 st, face;
varying float drift, glint;
void main(){
  vec2 xy=tile.xy;
  float depth=tile.z;
  float seed=tile.w;
  float r=length(xy);
  float delay=.39*r+.28*seed-.095*depth;
  float lost=1.-smoothstep(delay,delay+.39,gather*1.09);
  lost+=smoothstep(.6-delay*.78,1.-delay*.78,release);
  drift=min(1.,lost);
  // At full drift a tile collapses to a line. Once docked, its spin
  // and the glint on the reverse side have no effect on the image.
  if(drift>=1.){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  vec2 offset=position.xy/72.;
  st=.5+.5*(xy+offset);
  face=position.xy*2.;
  float plane=6.-(depth-.55)*.42;
  vec2 parallax=tilt*(depth-.59)*.014;
  if(drift<=0.){
    glint=0.;
    gl_Position=vec4(((xy+offset*1.018+parallax)*extent+centre)*plane,0.,plane);
    return;
  }
  // Follow the spiral in toward the nose first. Reverse the order as
  // the outer tiles lift away to join the transmission to the satellite.
  float a=drift*(2.4+seed*2.2)*(release>0.?-1.:1.);
  mat2 turn=mat2(cos(a),sin(a),-sin(a),cos(a));
  float b=drift*(seed*18.+4.);
  // Shade only tumbling metal backs. Once the tiles dock the portrait
  // still uses its original, unlit pixels and takes the early return above.
  vec3 N=vec3(turn*vec2(-sin(b),0.),cos(b));
  if(N.z<0.) N=-N;
  vec3 L=normalize(vec3(-.43-xy.x*.34,.58-xy.y*.34,1.));
  glint=min(1.3,directSurface(vec3(.72),.92,.46,N,L).g*.82);
  vec2 shard=vec2(offset.x*cos(b),offset.y);
  vec2 target=turn*(xy*(1.+.93*drift)+vec2(.28*drift,0.));
  target+=turn*shard*mix(1.018,.55,drift)*smoothstep(0.,.19,1.-drift);
  target+=parallax;
  // The projection scale cancels against the docking plane scale.
  // Keep w for perspective and interpolation on each tumbling tile.
  float w=plane-drift*(seed*3.1-1.05)-offset.x*sin(b);
  gl_Position=vec4(target*extent*plane+centre*w,0.,w);
}`;
const fragmentShader = `
uniform sampler2D photo;
varying vec2 st,face;
varying float drift,glint;
void main(){
  float r=length(st*2.-1.);
  if(r>1.)discard;
  vec4 texel=texture2D(photo,st,-.48);
  vec3 c=texel.rgb;
  float lo=min(min(c.r,c.g),c.b);
  float chroma=max(max(c.r,c.g),c.b)-lo;
  float white=smoothstep(.25,.74,lo)*(1.-smoothstep(.06,.23,chroma));
  vec3 backing=mix(vec3(.011,.035,.067),vec3(.034,.20,.27),r*r);
  c=mix(backing,c,texel.a*(1.-white));
  c+=vec3(.14,.67,.76)*smoothstep(.978,1.,r);
  vec3 silver=vec3(.07,.24,.31)+vec3(.64,1.14,1.35)*glint;
  silver+=vec3(.15,.37,.38)*smoothstep(.6,.97,max(abs(face.x),abs(face.y)));
  gl_FragColor=vec4(mix(c,silver,smoothstep(.01,.39,drift)),1.);
  #include <colorspace_fragment>
}`;

// Two counter-rotating arcs share the portrait's projected docking plane.
// Analytic coverage retains a one-CSS-pixel stroke at every pixel ratio.
// The same program renders both tracks without rasterizing DOM borders.
const arcVertex = `
uniform vec2 centre,extent;
varying vec2 local;
void main(){
  local=position.xy*1.30;
  gl_Position=vec4(centre+2.*local*extent,0.,1.);
}`;
const arcFragment = `
uniform vec4 turns;
uniform float stroke,reveal;
varying vec2 local;
void main(){
  float r=length(local);
  float pixel=max(1e-6,length(vec2(dFdx(r),dFdy(r))));
  bool outer=r>.59;
  float radius=outer ? .62 : .56;
  float coverage=clamp(.5+(.5*stroke-abs(r-radius+.5*stroke))/pixel,0.,1.);
  if(coverage<=0.)discard;
  vec2 cs=outer?turns.zw:turns.xy;
  vec2 q=mat2(cs.x,cs.y,-cs.y,cs.x)*local;
  vec4 ink=vec4(156.,231.,255.,74.);
  if(q.y>abs(q.x))ink=outer?vec4(255.,212.,167.,173.):vec4(137.,232.,239.,255.);
  else if(q.x>abs(q.y))ink=vec4(112.,169.,180.,22.);
  gl_FragColor=sRGBTransferEOTF(ink/255.);
  gl_FragColor.a*=coverage*reveal;
  #include <colorspace_fragment>
}`;

export default function SignalPortrait({frame}:{frame:PortraitFrame}){
  const {progressRef,pointerRef,targetProgressRef}=useJourneyProgress();
  const picture=useLoader(THREE.TextureLoader,"/snigdho.png");
  const depth=useLoader(THREE.FileLoader,"/orbit/relief.bin",loader=>loader.setResponseType("arraybuffer"));
  const mesh=useRef<THREE.Group>(null);
  const calm=useMemo(()=>prefersReducedMotion(),[]);
  const tiles=useMemo(()=>portraitTiles(new Uint8Array(depth as ArrayBuffer))
    .map(data=>new THREE.InstancedBufferAttribute(data,4)),[depth]);
  const plane=useMemo(()=>new THREE.PlaneGeometry(1,1),[]);
  const uniforms=useMemo(()=>{
    const photo=picture.clone();
    photo.colorSpace=THREE.SRGBColorSpace;
    photo.needsUpdate=true;
    return {photo:{value:photo},centre:{value:new THREE.Vector2()},extent:{value:new THREE.Vector2()},
      tilt:{value:new THREE.Vector2()},gather:{value:0},release:{value:0}};
  },[picture]);
  const material=useMemo(()=>new THREE.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,side:THREE.DoubleSide,
    forceSinglePass:true,transparent:true,depthWrite:false,depthTest:false
  }),[uniforms]);
  useEffect(()=>()=>material.dispose(),[material]);
  const rings=useRef<THREE.Mesh<THREE.RingGeometry,THREE.ShaderMaterial>>(null);
  const arcs=useMemo(()=>({
    centre:uniforms.centre,extent:uniforms.extent,turns:{value:new THREE.Vector4()},
    reveal:{value:0},stroke:{value:.005}
  }),[uniforms]);
  const renderer=useThree(s=>s.gl);
  useEffect(()=>{
    const timer=window.setTimeout(()=>renderer.initTexture(uniforms.photo.value),2120);
    return ()=>{window.clearTimeout(timer);plane.dispose();uniforms.photo.value.dispose()};
  },[plane,uniforms,renderer]);
  useFrame(({size})=>{
    const dt=fx.delta;
    const p=progressRef.current;
    if(!mesh.current || !rings.current)return;
    const active=stationActive(targetProgressRef.current,"about");
    rings.current.visible=active>=.05 && frame.reveal>0 && frame.width>0 && p>.743 && p<.847;
    if(rings.current.visible){
      const t=calm?0:fx.time*2*Math.PI;
      const a=t/16,b=17*Math.PI/18-t/25;
      const lens=rings.current.material.uniforms;
      lens.turns.value.set(Math.cos(a),Math.sin(a),Math.cos(b),Math.sin(b));
      lens.stroke.value=1/(portraitAnchor.rect?.width||frame.width);
      lens.reveal.value=frame.reveal*active;
    }
    mesh.current.visible=p>.703&&p<.863;
    if(!mesh.current.visible)return;
    // Every band uses the same live material, including the full portrait.
    const children=mesh.current.children as THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>[];
    const u=children[0].material.uniforms;
    const w=size.width,h=size.height;
    let width=Math.min(.34*h,.62*w)/1.12;
    u.centre.value.set(0,0);
    if(frame.width && (p>.743 || calm)){
      width=frame.width;
      u.centre.value.set(frame.x,frame.y);
    }
    u.extent.value.set(width/w,width/h);
    const ptr=pointerRef.current;
    u.tilt.value.x=THREE.MathUtils.damp(u.tilt.value.x,calm?0:ptr.x,5,dt);
    u.tilt.value.y=THREE.MathUtils.damp(u.tilt.value.y,calm?0:ptr.y,5,dt);
    u.gather.value=calm?1:THREE.MathUtils.clamp((p-.703)/.062,0,1);
    u.release.value=calm?0:THREE.MathUtils.clamp((p-.813)/.05,0,1);
    const band=portraitBand(u.gather.value,u.release.value);
    for(let i=0;i<children.length;i++)children[i].visible=i===band;
  });
  return <group name="portrait">
    {/* Warm each static buffer behind the loader. Only one draws during flight. */}
    <group ref={mesh} visible={false}>
      {tiles.map((attr,i)=><mesh key={i} visible={false} renderOrder={9} material={material} frustumCulled={false} raycast={()=>null}>
        <instancedBufferGeometry index={plane.index} attributes-position={plane.attributes.position} attributes-tile={attr} instanceCount={attr.count}/>
      </mesh>)}
    </group>
    <mesh ref={rings} visible={false} renderOrder={10} frustumCulled={false} raycast={()=>null}>
      {/* Bound the two analytic strokes with a padded annulus. The shader
          still determines the exact circular edges and subpixel coverage. */}
      <ringGeometry args={[.37,.5,64]}/>
      <shaderMaterial uniforms={arcs} vertexShader={arcVertex} fragmentShader={arcFragment}
        transparent depthWrite={false} depthTest={false}/>
    </mesh>
  </group>;
}
