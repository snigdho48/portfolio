import { fx } from "./scrollFx";
import { useGrain } from "./alloy";
import { useFrame } from "@react-three/fiber";
import { useMemo,useRef,type RefObject } from "react";
import * as THREE from "three";
import { getRadialGlow } from "./glow";
import { halfH, smooth } from "./layout";
import type { ContactFlight } from "./contactFlight";
import { Avionics, RigidParts, SolarGlass } from "./RelayFinish";
import { useSolarArray } from "./relaySurface";
import { relayArrival, relayPulse } from "./transitions";
import { useJourneyProgress } from "./JourneyProgressContext";
import { prefersReducedMotion } from "@/utils/heroCapabilities";
import StationGroup from "./StationGroup";

const silver={color:"#d3dee7",roughness:.29,metalness:.95,envMapIntensity:1.12};
const gold={...silver,color:"#ffcc7e",metalness:.97,envMapIntensity:1.04,roughness:.24};
const carbon={color:"#1b2c3a",metalness:.08,roughness:.55};

function ArrayWing({side,solar}:{side:number;solar:THREE.Texture}){
  return <group position-x={side*1.26} rotation-x={-.28}>
    <RigidParts>
      <mesh rotation-z={Math.PI/2}><cylinderGeometry args={[.062,.062,2.83,8]}/><meshStandardMaterial name="frame" {...silver}/></mesh>
      {[-.585,.585].map(x=><group key={x} position-x={x}>
        <mesh><boxGeometry args={[1.14,1.35,.085]}/><meshStandardMaterial name="frame" {...silver}/></mesh>
        <SolarGlass solar={solar}/>
      </group>)}
    </RigidParts>
  </group>;
}

function Antenna({tip}:{tip:RefObject<THREE.Mesh | null>}){
  const grain=useGrain();
  const dish=useMemo(()=>Array.from({length:18},(_,i)=>{
    const r=i/17;
    return new THREE.Vector2(.6*r,.26*r*r);
  }),[]);
  return <group rotation={[.9,0,-.29]} position={[.03,.36,.42]}>
    <mesh><latheGeometry args={[dish,56]}/><meshStandardMaterial {...silver} roughnessMap={grain} roughness={.43} side={THREE.DoubleSide}/></mesh>
    <mesh rotation-x={Math.PI/2} position-y={.26}><torusGeometry args={[.6,.021,8,56]}/><meshStandardMaterial {...silver} roughness={.17}/></mesh>
    <RigidParts>
      {[0,1,2].map(i=><group key={i} rotation-y={i*Math.PI*2/3}>
        <mesh position={[.29,.45,0]} rotation-z={1.01}>
          <cylinderGeometry args={[.009,.012,.673,8]}/><meshStandardMaterial name="support" {...silver}/>
        </mesh>
      </group>)}
    </RigidParts>
    <mesh position-y={.32}><cylinderGeometry args={[.018,.049,.69,12]}/><meshStandardMaterial {...gold}/></mesh>
    <mesh position-y={.65}><cylinderGeometry args={[.09,.064,.17,12]}/><meshStandardMaterial {...carbon}/></mesh>
    <mesh ref={tip} position-y={.75}><sphereGeometry args={[.044,12,8]}/><meshBasicMaterial color="#75fff4"/></mesh>
    <sprite position-y={.78} scale={[.52,.52,1]}>
      <spriteMaterial map={getRadialGlow()} color="#49ffe6" blending={THREE.AdditiveBlending} transparent depthWrite={false}/>
    </sprite>
  </group>;
}

// Project the contact illustration into the empty part of the layout, including
// when the form wraps or the mobile keyboard changes the viewport.
export default function ContactPortal({flight}:{flight:ContactFlight}){
  const {progressRef,pointerRef}=useJourneyProgress();
  const solar=useSolarArray();
  const tip=useRef<THREE.Mesh>(null);
  const right=useRef<THREE.Group>(null);
  const left=useRef<THREE.Group>(null);
  const echo=useRef<THREE.Mesh<THREE.TorusGeometry,THREE.MeshBasicMaterial>>(null);
  const body=useRef<THREE.Group>(null);
  const rig=useRef<THREE.Group>(null);
  const waves=useRef<THREE.Group>(null);
  const calm=useMemo(()=>prefersReducedMotion(),[]);
  useFrame(({size})=>{
    const dt=fx.delta;
    const parent=rig.current,unit=body.current;
    if(!parent||!unit||!parent.parent?.visible||!waves.current)return;
    const p=progressRef.current;
    const rect=flight.relay.rect;
    if(!rect || (!calm && p<.904)){parent.visible=false;return;}
    parent.visible=true;
    const arrival=calm?1:relayArrival(p);
    const settle=calm?1:smooth((p-.957)/.032);
    const pulse=calm?1:relayPulse(p);
    const units=2*halfH(11)/size.height;
    const resting=Math.min(rect.width/7.45,rect.height/3.72);
    const approach=Math.min(size.width*.116,size.height*.117);
    const scale=THREE.MathUtils.lerp(approach,resting,settle)*units;
    const t=calm?0:fx.time;
    parent.position.set(
      (rect.x+rect.width*.5-size.width*.5)*units*settle,
      THREE.MathUtils.lerp(-size.height*.115,size.height*.5-rect.top-rect.height*.5,settle)*units,
      -11
    );
    parent.scale.setScalar(Math.max(.001,scale*arrival));
    unit.position.y=.095*Math.sin(t*.83);
    unit.rotation.x=THREE.MathUtils.damp(unit.rotation.x,-.24+.08*Math.cos(t*.36)-(calm?0:pointerRef.current.y*.16),5,dt);
    unit.rotation.y=THREE.MathUtils.damp(unit.rotation.y,-.25+.21*Math.sin(t*.31)+(calm?0:pointerRef.current.x*.38),5,dt);
    unit.rotation.z=.26+.08*Math.cos(t*.4)-(1-arrival)*.84;
    const fold=calm?0:1.34*(1-smooth((p-.919)/.04));
    if(right.current)right.current.rotation.y=fold;
    if(left.current)left.current.rotation.y=-fold;
    if(tip.current && echo.current){
      // Slew the dish before sampling the receiver so the beam always
      // meets the moving feed horn, including during a backwards scrub.
      const dish=tip.current.parent!;
      const lock=smooth((p-.931)/.039);
      const scan=(1-lock)*.79;
      dish.rotation.x=THREE.MathUtils.damp(dish.rotation.x,.9-scan+.075*Math.cos(t*.55),9,dt);
      dish.rotation.z=THREE.MathUtils.damp(dish.rotation.z,-.29+scan*.7+.058*Math.sin(t*.8),9,dt);
      const ping=(t*.35)%1;
      tip.current.scale.setScalar(1+lock*.55*Math.pow(1-ping,7));
      tip.current.getWorldPosition(flight.receiver);
      const ring=echo.current;
      ring.visible=pulse>0 && pulse<1;
      if(ring.visible){
        ring.position.copy(flight.receiver);
        parent.worldToLocal(ring.position);
        ring.scale.setScalar(.11+3.25*pulse);
        ring.material.userData.mul=.82*smooth(pulse/.12)*(1-smooth(pulse/.85));
      }
    }
    // The rings are fully transparent outside the pulse.
    waves.current.visible=pulse>0;
    if(!waves.current.visible)return;
    waves.current.children.forEach((mesh,i)=>{
      const phase=(t*.35+i/3)%1;
      mesh.scale.setScalar(.62+phase*2.66);
      const material=(mesh as THREE.Mesh<THREE.TorusGeometry,THREE.MeshBasicMaterial>).material;
      material.userData.mul=.42*smooth(phase/.16)*(1-smooth(phase))*pulse;
    });
  });
  return <StationGroup id="contact">
    <group ref={rig}>
      <group ref={waves} position={[0,.13,-1.4]} rotation={[.72,.1,.22]}>
        {[0,1,2].map(i=><mesh key={i}>
          <torusGeometry args={[1,.006,6,128]}/>
          <meshBasicMaterial transparent color="#78ddd5" depthWrite={false} blending={THREE.AdditiveBlending}/>
        </mesh>)}
      </group>
      <mesh ref={echo} visible={false} rotation={[.54,0,.18]}>
        <torusGeometry args={[1,.009,8,128]}/>
        <meshBasicMaterial transparent color="#80fff4" depthWrite={false}
          blending={THREE.AdditiveBlending} userData={{omitAtZero:true}}/>
      </mesh>
      <group ref={body}>
        <group ref={right} position-x={.57}><ArrayWing solar={solar} side={1}/></group>
        <group ref={left} position-x={-.57}><ArrayWing solar={solar} side={-1}/></group>
        <RigidParts>
          <Avionics/>
          {[-.52,.52].map(y=><mesh key={y} position-y={y}>
            <boxGeometry args={[1.12,.12,.98]}/><meshStandardMaterial name="frame" {...silver}/>
          </mesh>)}
          <mesh position={[0,-.2,.48]}><boxGeometry args={[.81,.32,.1]}/><meshStandardMaterial {...carbon}/></mesh>
          {[-.25,0,.25].map(x=><mesh key={x} position={[x,-.2,.54]}>
            <boxGeometry args={[.15,.034,.018]}/><meshBasicMaterial name="status" color="#89fff8"/>
          </mesh>)}
        </RigidParts>
        <Antenna tip={tip}/>
      </group>
    </group>
  </StationGroup>;
}

