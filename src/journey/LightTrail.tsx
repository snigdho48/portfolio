import { makeWake } from "./signalWake";
import { fx } from "./scrollFx";
import * as THREE from "three";
import { trackSignal } from "@/utils/sfx";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useJourneyProgress } from "./JourneyProgressContext";
import { chase, trailEnd, type Departure } from "./departure";
import { skillsSpeed, orbitCapture } from "./warp";
import { smooth } from "./layout";
import type { CareerFlight } from "./careerFlight";
import { contactSpeed, aboutSpeed, careerTransit, careerSpeed, hwFan } from "./transitions";

// Project the 3D line before extruding it. This keeps a fine luminous core
// even where the camera is looking almost straight down the ribbon.
const N = 160;
function makeTrail() {
  const positions = new Float32Array((N+1)*6);
  const uv = new Float32Array((N+1)*4);
  const indices = [];
  for (let i=0; i<=N; i++) {
    uv.set([i/N,-1,i/N,1],4*i);
    const j = i*2;
    if (i) indices.push(j-2,j-1,j,j,j-1,j+1);
  }
  const strip = new THREE.BufferGeometry();
  const vertices = new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage);
  strip.setAttribute("position",vertices);
  strip.setAttribute("uv",new THREE.BufferAttribute(uv,2));
  strip.setIndex(indices);
  return {
    strip, vertices, upload:()=>{ vertices.needsUpdate = true; },
    points:Array.from({length:N+1},()=>new THREE.Vector3()),
    uniforms:{head:{value:new THREE.Vector2()}, fade:{value:0}, aspect:{value:1}, career:{value:0}, phase:{value:0}, warmth:{value:0}, width:{value:1}},
  };
}

const ribbon = `
varying vec2 line;
uniform float fade, phase, warmth, career;
void main() {
  float x = abs(line.y);
  float hot = exp(-48.*x);
  float wave = .78+.22*cos(20.*line.x-phase);
  float edge = exp(-5.8*x)*wave + .17*exp(-x*x*4.5);
  vec3 color = mix(vec3(.025,.57,1.),vec3(1.,.37,.12),warmth);
  color = mix(color,vec3(.76,.28,.72),smoothstep(1.,1.65,phase*.025));
  color = mix(color,mix(vec3(.025,.97,.83),vec3(1.,.55,.13),warmth),career);
  // The narrow travelling wake resolves independently of the hot core.
  float packets = pow(max(0.,cos(line.x*38.-phase*1.8)),14.);
  float wake = exp(-abs(x-.31-.12*sin(phase+line.x*13.))*31.)*packets;
  float energy = smoothstep(.0,.2,line.x)*fade;
  edge += wake*.64 + packets*exp(-x*7.)*.56;
  gl_FragColor=vec4((vec3(1.6,1.9,2.)*hot + color*edge*.54)*energy,1.);
  #include <colorspace_fragment>
}`;

const beacon = `
varying vec2 ray;
uniform float fade, warmth, career;
void main() {
  float r = length(ray);
  float glare = exp(-r*9.)*.94 + exp(-r*3.)*.095;
  float flare = exp(-abs(ray.y)*180.-abs(ray.x)*5.);
  vec3 hue = mix(vec3(.055,.65,1.),vec3(1.,.52,.23),warmth);
  hue = mix(hue,vec3(.04,.97,.85),career*(1.-warmth));
  vec3 white = vec3(2.7)*exp(-r*r*920.);
  gl_FragColor=vec4((white+hue*(glare+flare))*(1.-smoothstep(.64,1.,r))*fade,1.);
  #include <colorspace_fragment>
}`;

export default function LightTrail({path,crossing}:{path:Departure;crossing:CareerFlight}) {
  const {progressRef, earthRef} = useJourneyProgress();
  const group = useRef<THREE.Group>(null);
  const beam = useRef<THREE.ShaderMaterial>(null);
  const flare = useRef<THREE.ShaderMaterial>(null);
  const relay = useMemo(()=>new THREE.Vector3(),[]);
  const {strip, vertices, points, uniforms, upload} = useMemo(()=>makeTrail(),[]);
  const wake=useMemo(()=>makeWake(N+1),[]);
  useEffect(()=>()=>{wake.geometry.dispose();wake.material.dispose()},[wake]);
  const audio = useRef({p:0,active:false});
  useEffect(()=>{
    const silence=()=>trackSignal(0,0);
    document.addEventListener("visibilitychange",silence);
    return ()=>{document.removeEventListener("visibilitychange",silence);silence()};
  },[]);
  useFrame(({camera,size})=>{
    const dt=fx.cameraDelta;
    const g = group.current;
    if(!g || !beam.current || !flare.current) return;
    const p = progressRef.current;
    const career = p>.201 && p<.393;
    const skills = p>.401 && p<.593;
    const about = p>.602 && p<.796;
    const contact = p>.801 && p<.978;
    const downlink = p>.963 && p<.995;
    g.visible = downlink || contact || about || skills || career || (p>.001 && p<.184);
    const travel = p - audio.current.p;
    const speed = Math.abs(travel)/Math.max(.001,dt);
    audio.current.p=p;
    if (!g.visible) {
      if(audio.current.active) trackSignal(0,0);
      audio.current.active=false;
      earthRef.current.vanishX = earthRef.current.vanishY = 0;
      return;
    }
    const sun = earthRef.current;
    const aspect = size.width/size.height;
    camera.updateMatrixWorld();
    const light = flare.current.uniforms;
    const line = beam.current.uniforms;
    const focus = light.head.value;
    // When the three GPU slots are occupied, only the head contributes
    // to persistent state (audio and the vanishing point). Each rendered
    // tick reconstructs the entire ribbon from the current camera pose.
    const firstSample = fx.skipped ? N : 0;
    const tilt = Math.min(1,aspect);
    const flight = contact ? contactSpeed(p) : about ? aboutSpeed(p) : skills ? skillsSpeed(p) : career ? careerSpeed(p) : smooth((p-.055)/.029);
    if (downlink) {
      // Send the same light back to the surface after the dish receives it.
      relay.copy(crossing.contact.receiver).project(camera);
      const t = smooth((p-.963)/.024);
      const start = smooth((p-.967)/.028);
      // Leave the dish above the array and clear the longer wing in portrait.
      const arc = aspect < .95 ? -.64 : .395;
      for(let i=firstSample;i<=N;i++){
        const u=start+(t-start)*i/N;
        const bend=Math.sin(Math.PI*u);
        const x=THREE.MathUtils.lerp(relay.x,sun.groundX,u)+arc*bend;
        const y=THREE.MathUtils.lerp(relay.y,sun.groundY,u)+.39*bend*(1.5-u);
        points[i].set(x,y,10+u*5);
      }
      focus.set(points[N].x,points[N].y);
    } else if (career || skills || about || contact) {
      if (contact) crossing.contact.prepare(p,crossing.about.frame);
      const leg = contact ? crossing.contact : about ? crossing.about : null;
      const curve = leg ? leg.curve : skills ? crossing.skills.curve : crossing.curve;
      const t = leg ? leg.travel(p) : skills ? crossing.skills.travel(p) : careerTransit(p);
      const length = leg ? leg.tail(p) : skills
        ? THREE.MathUtils.lerp(.45, (1-crossing.skills.join)*.75, orbitCapture(p))
        : .56 - .36*smooth((p-.31)/.067);
      const start = Math.max(0,t-length);
      const sweep = contact ? smooth((p-.836)/.012)*(1-smooth((p-.851)/.018)) : 0;
      const climb = contact ? smooth((p-.843)/.024)*(1-smooth((p-.912)/.029))
        : about ? smooth((p-.643)/.031)*(1-smooth((p-.709)/.035))
        : skills ? smooth((p-.424)/.033)*(1-orbitCapture(p))
        : smooth((p-.243)/.044)*(1-smooth((p-.312)/.064));
      // Project the world-space samples along the selected flight, including
      // the vertical camera offset used to leave space on mobile.
      let headDepth = 0;
      for(let i=N; i>=firstSample; i--) {
        const u = i/N;
        const sample = start+(t-start)*u;
        const v = contact ? crossing.contact.sampleTrail(sample,points[i]) : curve.getPointAt(sample,points[i]);
        if (contact) crossing.contact.receive(v,sample);
        v.applyMatrix4(camera.matrixWorldInverse);
        const depth = Math.max(.15,-v.z);
        v.z = -depth;
        v.applyMatrix4(camera.projectionMatrix);
        if (contact && p<.857) crossing.contact.launchPoint(v,sample,p);
        if (about) crossing.about.dockPoint(v,sample,p);
        if (i===N) {
          focus.set(v.x,v.y);
          headDepth = depth;
        }
        // Only bend the foreground. The tip always stays on the true
        // track, even when portrait scaling puts the orb close to us.
        const near = smooth((depth-.32)/Math.min(4.7,headDepth*.65));
        const x = THREE.MathUtils.lerp(.18,v.x,near);
        const y = THREE.MathUtils.lerp(-1.6,v.y,near);
        // Let the tail pass below the camera as it overtakes each bend.
        if (about || contact) {
          // Keep the foreground ordered vertically on the descending bend.
          const guide = focus.y - (t-sample)*10;
          // As the camera passes the portrait, carry the foreground
          // around the right side before bringing it under the lens.
          const dx = THREE.MathUtils.lerp(x,focus.x+1.24*(1-u),sweep);
          const dy = THREE.MathUtils.lerp(y,focus.y+.26*(1-u)*(1-u),sweep);
          v.set(dx, THREE.MathUtils.lerp(dy,guide,climb),depth);
        } else {
          v.set(x, THREE.MathUtils.lerp(y,focus.y-1.84*(1-u),.65*climb*(career ? 1 : near)),depth);
        }
      }
      sun.vanishX = focus.x*aspect*flight*.50;
      sun.vanishY = focus.y*flight*.50;
    } else {
      const exit = chase(p);
      const head = trailEnd(p);
      const launch = smooth(p/.045);
      const fan = hwFan(p);
      const first = Math.min(head,exit*.75);
      const m = camera.projectionMatrix.elements;
      for (let i=firstSample; i<=N; i++) {
        const point = points[i];
        const u = i/N;
        const t = u*launch;
        // The first bend lifts from the moving solar disc into the O.
        // Once through it, the pilot light runs out along the shared track.
        const q = first + (head-first + fan*.42)*u;
        if(q<=1) path.curve.getPoint(q,point);
        else path.panel(3.2*(1-(q-1)/.42), point);
        point.applyMatrix4(camera.matrixWorldInverse);
        const depth = Math.max(.1,-point.z);
        const x = point.x*m[0]/depth;
        const y = point.y*m[5]/depth;
        // Pull the near end down below the view before it can clip the lens.
        const near = smooth((depth-.15)/3.7);
        const root = (1-flight)*sun.sunX + flight*.32;
        const tx = THREE.MathUtils.lerp(root, x, near);
        const ty = THREE.MathUtils.lerp(-1.55, y, Math.max(near,u*u));
        const arc = Math.sin(t*Math.PI);
        const a = THREE.MathUtils.lerp(sun.sunX,x,smooth(t)) + arc*(.22-.52*t);
        const b = THREE.MathUtils.lerp(sun.sunY,y,t);
        point.set(THREE.MathUtils.lerp(a,tx,flight), THREE.MathUtils.lerp(b,ty,flight), depth);
      }
      focus.set(points[N].x,points[N].y);
      // Preserve separation between near and far stretches even when
      // foreshortening would fold them over one another on a tight turn.
      const sweep = smooth((p-.051)/.034)*(1-smooth((p-.133)/.022));
      for(let i=firstSample; i<N; i++) {
        points[i].setY(THREE.MathUtils.lerp(points[i].y,focus.y-1.88*(1-i/N),.73*sweep));
      }
      const guide = smooth((p-.032)/.055)*(1-smooth((p-.132)/.04));
      sun.vanishX = focus.x * aspect * guide * .42;
      sun.vanishY = focus.y * guide * .42;
    }
    if(speed>0 || audio.current.active) trackSignal(focus.x, speed*7, p, Math.sign(travel));
    audio.current.active=speed>0;
    if(fx.skipped)return;
    const ribbonScale = tilt**.3;
    for(let i=0; i<=N; i++){
      const a=points[Math.max(0,i-1)], b=points[Math.min(i+1,N)], v=points[i];
      wake.track.setXYZ(i,v.x,v.y,v.z);
      const dx = (b.x-a.x)*aspect, dy=b.y-a.y;
      const width = (.041+.092*flight/(1+v.z*.23)) * ribbonScale;
      const k = width / Math.sqrt(Math.max(1e-12,dx*dx+dy*dy));
      vertices.setXYZ(i*2,v.x-dy*k/aspect,v.y+dx*k,0);
      vertices.setXYZ(i*2+1,v.x+dy*k/aspect,v.y-dx*k,0);
    }
    upload();
    light.career.value = line.career.value = contact ? 1 : about ? smooth((p-.655)/.08) : skills ? 1-smooth((p-.47)/.085) : career ? 1 : 0;
    light.fade.value = line.fade.value = contact
      ? smooth((p-.801)/.015)*(1-smooth((p-.963)/.015))
      : about
      ? smooth((p-.602)/.016)*(1-smooth((p-.779)/.017))
      : skills
      ? smooth((p-.401)/.019)*(1-smooth((p-.564)/.029))
      : career
      ? smooth((p-.201)/.023)*(1-smooth((p-.369)/.024))
      : smooth((p-.001)/.016)*(1-smooth((p-.144)/.04));
    light.warmth.value = line.warmth.value = contact ? .47*(1-smooth((p-.836)/.096)) : about ? .47*smooth((p-.69)/.055) : skills ? 0 : career ? 1-smooth((p-.236)/.1) : 1-smooth(p/.057);
    line.phase.value = contact ? (p-.8)*175 : about ? (p-.6)*175 : skills ? (p-.4)*180 : p*365;
    light.aspect.value = aspect;
    light.width.value = .32 * tilt**.36;
    if(downlink){
      line.phase.value=(p-.963)*480;
      light.career.value=line.career.value=1;
      light.warmth.value=line.warmth.value=smooth((p-.971)/.016);
      light.fade.value=line.fade.value=1-smooth((p-.987)/.008);
    }
    line.phase.value+=fx.time*1.65;
    wake.update(fx.time+12*p,line.warmth.value,line.fade.value*(.31+.69*fx.travel));
  });
  return <group name="trail" ref={group} visible={false}>
    <mesh geometry={wake.geometry} material={wake.material} frustumCulled={false} renderOrder={4.5} raycast={()=>null}/>
    <mesh geometry={strip} renderOrder={5} frustumCulled={false}>
      <shaderMaterial ref={beam} transparent depthTest={false} depthWrite={false} blending={THREE.AdditiveBlending}
        side={THREE.DoubleSide} forceSinglePass uniforms={uniforms} fragmentShader={ribbon}
        vertexShader={`varying vec2 line;
          void main(){line=uv;gl_Position=vec4(position.xy,0.,1.);}`}/>
    </mesh>
    <mesh frustumCulled={false} renderOrder={6}>
      <planeGeometry args={[2,2]}/>
      <shaderMaterial ref={flare} transparent depthTest={false} depthWrite={false} blending={THREE.AdditiveBlending}
        uniforms={uniforms} fragmentShader={beacon}
        vertexShader={`varying vec2 ray;
          uniform vec2 head;
          uniform float aspect, width;
          void main(){ray=position.xy;gl_Position=vec4(head+ray*vec2(width/aspect,width),0.,1.);}`}/>
    </mesh>
  </group>;
}
