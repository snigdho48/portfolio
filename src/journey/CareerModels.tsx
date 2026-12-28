import { fx } from "./scrollFx";
import { useGrain } from "./alloy";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { useJourneyProgress } from "./JourneyProgressContext";
import { smooth } from "./layout";
import { getSoftShadowTex } from "./softShadow";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getRadialGlow } from "./glow";
import { prefersReducedMotion } from "@/utils/heroCapabilities";
import { ROTATE_MODEL_EVENT } from "./expScroll";

type XYZ = [number, number, number];
type Finish = "titanium" | "graphite" | "panel" | "ice" | "mint" | "blue" | "ink";
const finishes = {
  titanium: {color:"#c8d5dc",metalness:.94,roughness:.41,envMapIntensity:.89},
  graphite: {color:"#213540",metalness:.22,roughness:.48,envMapIntensity:.78},
};
const lights = { mint:"#4cf3d2", ice:"#c4faff", blue:"#44b7ec", ink:"#0b2c39" };

function FinishMaterial({kind}:{kind:Finish}) {
  const grain = useGrain();
  if (kind === "panel")
    return <meshPhysicalMaterial color="#08202c" metalness={0} roughness={.22} ior={1.5}
      clearcoat={.72} clearcoatRoughness={.16} envMapIntensity={.72}/>;
  if (kind === "titanium" || kind === "graphite")
    return <meshStandardMaterial {...finishes[kind]} roughnessMap={grain}/>;
  return <meshBasicMaterial color={lights[kind]} toneMapped={false}/>;
}

function Part({ size, at, finish, radius=.04, angle=0 }: {
  size:XYZ; at:XYZ; finish:Finish; radius?:number; angle?:number;
}) {
  const [w,h,d]=size;
  const geo = useMemo(()=> new RoundedBoxGeometry(w,h,d,2,radius),[w,h,d,radius]);
  return <mesh position={at} rotation-z={angle} geometry={geo}>
    <FinishMaterial kind={finish}/>
  </mesh>;
}

function Band({ y, r, thickness=.012, finish="mint" }: {
  y:number; r:number; thickness?:number; finish?:Finish;
}) {
  return <mesh rotation-x={Math.PI/2} position-y={y}>
    <torusGeometry args={[r,thickness,8,88]}/>
    <FinishMaterial kind={finish}/>
  </mesh>;
}

function Disc({ y, r, h, finish }: { y:number;r:number;h:number;finish:Finish }) {
  return <mesh position-y={y}>
    <cylinderGeometry args={[r,r,h,80]}/>
    <FinishMaterial kind={finish}/>
  </mesh>;
}

// Machined turntable with an illuminated index around its circumference.
function Plinth(){
  const ticks=useMemo(()=>{
    const pts=[];
    for(let j=0;j<96;j++){
      const a=j*Math.PI/48;
      for(const r of [j%8===0 ? .98:1.066,1.11])
        pts.push(r*Math.cos(a),.155,r*Math.sin(a));
    }
    return new THREE.BufferGeometry().setAttribute("position",new THREE.Float32BufferAttribute(pts,3));
  },[]);
  return <>
    <Disc y={.012} r={1.21} h={.15} finish="graphite"/>
    <Band y={-.052} r={1.19} thickness={.033} finish="titanium"/>
    <Band y={.044} r={1.212}/>
    <Disc y={.105} r={1.16} h={.085} finish="panel"/>
    <Band y={.145} r={1.15} thickness={.021} finish="titanium"/>
    <Band y={.154} r={.9} thickness={.009}/>
    <lineSegments geometry={ticks}><lineBasicMaterial color="#60c7cd"/></lineSegments>
    <mesh rotation-x={-Math.PI/2} position-y={.165}>
      <planeGeometry args={[2.3,2.3]}/>
      <meshBasicMaterial transparent map={getRadialGlow()} color="#00e5cf" opacity={.54}
        depthWrite={false} blending={THREE.AdditiveBlending}/>
    </mesh>
    <mesh position-y={.169} rotation-x={-Math.PI/2}>
      <planeGeometry args={[1.94,1.67]}/>
      <meshBasicMaterial map={getSoftShadowTex()} transparent opacity={.81} depthWrite={false}/>
    </mesh>
  </>;
}

// Batch the repeating metalwork so the contacts and vents cost one draw each.
function Machining({pins=false}:{pins?:boolean}){
  const geo=useMemo(()=>{
    const cuts:THREE.BufferGeometry[]=[];
    if(pins){
      for(let j=0;j<4;j++) for(let k=-4;k<=4;k++)
        cuts.push(new THREE.BoxGeometry(.027,.025,.166).translate(k*.057,.13,.34).rotateY(j*Math.PI/2));
    }else{
      for(let k=-6;k<=6;k++)
        cuts.push(new THREE.BoxGeometry(.019,.178,.015).rotateZ(-.28).rotateY(Math.PI/2).translate(-.756,0,k*.064));
    }
    const result=mergeGeometries(cuts);
    cuts.forEach(c=>c.dispose());
    return result;
  },[pins]);
  return <mesh geometry={geo}>
    <meshStandardMaterial color={pins?"#ffcc82":"#07202a"} roughness={pins ? .22 : .51} metalness={pins ? .97 : .19}/>
  </mesh>;
}

// 2018. Support messages float just in front of the phone's glass.
function ChatPhone(){
  return <group rotation={[-.1,-.36,-.10]}>
    <Part size={[1.17,2.16,.17]} at={[0,0,0]} radius={.085} finish="titanium"/>
    <Part size={[1.10,2.07,.032]} at={[0,0,-.085]} finish="graphite"/>
    <Part size={[.32,.46,.06]} at={[.34,.69,-.12]} finish="panel"/>
    {[.79,.62].map(y=><mesh key={y} position={[.34,y,-.159]} rotation-x={Math.PI/2}>
      <cylinderGeometry args={[.067,.067,.027,24]}/><FinishMaterial kind="graphite"/>
    </mesh>)}
    <Part size={[1.10,2.09,.08]} at={[0,0,.075]} finish="panel"/>
    <Part size={[.29,.046,.024]} at={[0,.948,.12]} finish="graphite"/>
    <Part size={[.34,.026,.015]} at={[0,-.94,.12]} finish="ice"/>
    <Part size={[.035,.32,.052]} at={[.59,.38,0]} finish="titanium"/>
    <group name="answer" position={[-.33,.43,.24]}>
      <Part size={[1.18,.52,.15]} at={[0,0,0]} radius={.075} finish="mint"/>
      <Part size={[.78,.043,.018]} at={[-.06,.07,.08]} finish="ink"/>
      <Part size={[.51,.043,.018]} at={[-.195,-.066,.08]} finish="ink"/>
    </group>
    <group name="question" position={[.41,-.15,.32]}>
      <Part size={[1.04,.46,.13]} at={[0,0,0]} finish="graphite" radius={.065}/>
      <Part size={[.72,.036,.02]} at={[.015,.065,.068]} finish="ice"/>
      <Part size={[.44,.036,.02]} at={[.155,-.054,.068]} finish="blue"/>
    </group>
    <group position={[-.34,-.605,.22]}>
      <Part size={[.62,.27,.115]} at={[0,0,0]} finish="graphite"/>
      {[-1,0,1].map(i=><mesh key={i} name="typing" position={[i*.147,0,.064]}>
        <sphereGeometry args={[.042,16,12]}/><FinishMaterial kind="mint"/>
      </mesh>)}
    </group>
  </group>;
}

// 2023. The interface, data and service layers separate in depth.
function AppLayers(){
  return <group rotation={[.33,-.58,.1]}>
    {[0,1,2].map(i=><group name="layer" key={i} position-y={(i-1)*.61}>
      <Part size={[1.42,.121,1.58]} at={[0,0,0]} finish="titanium"/>
      <Part size={[1.435,.024,1.59]} at={[0,-.02,0]} finish={i===1?"mint":"blue"}/>
      <Part size={[1.37,.06,1.53]} at={[0,.065,0]} finish="panel"/>
      {i===1 && <Machining pins/>}
      {i===1 && <group position-y={.116}>
        <Part size={[.55,.09,.55]} at={[0,0,0]} finish="graphite"/>
        {[-1,0,1].map(n=><group key={n} position-x={n*.15}>
          <Part size={[.03,.019,1.18]} at={[0,-.016,0]} finish="blue"/>
        </group>)}
        <Part size={[.41,.025,.41]} at={[0,.048,0]} finish="titanium"/>
      </group>}
      {i<2 && [-1,1].map(x=><group key={x} name="bus" position-x={x*.49}>
        <mesh name="packet" position-z={.52}>
          <sphereGeometry args={[.038,10,8]}/><FinishMaterial kind="ice"/>
        </mesh>
        <Part size={[.025,.48,.025]} at={[0,.32,.52]} finish="mint"/>
        <Part size={[.025,.48,.025]} at={[0,.32,-.52]} finish="blue"/>
      </group>)}
      {i===2 && <group rotation-x={-Math.PI/2} position-y={.11}>
        <Part size={[.87,.082,.02]} at={[-.10,.48,0]} finish="ice"/>
        <Part size={[.53,.052,.02]} at={[-.27,.31,0]} finish="blue"/>
        {[.21,.35,.26,.54,.45,.71].map((h,j)=>
          <Part key={j} size={[.114,h,.04]} at={[j*.187-.47,-.55+h/2,0]} finish={j%2?"mint":"blue"}/>)}
      </group>}
    </group>)}
  </group>;
}

// Present. Independent compute trays, status lamps and a storage column.
function Infrastructure(){
  return <group rotation={[.09,.46,-.025]}>
    {[-1,0,1].map(i=><group name="tray" key={i} position={[-.19,i*.53,-.1]}>
      <Part size={[1.51,.415,1.12]} at={[0,0,0]} radius={.062} finish="titanium"/>
      <Part size={[1.426,.318,.056]} at={[0,0,.56]} finish="panel"/>
      <Part size={[1.27,.022,.02]} at={[0,.138,.59]} finish="mint"/>
      {[-1,0,1].map(j=>
        <Part key={j} size={[.08,.055,.022]} at={[-.47+j*.127,0,.59]} finish={j===1?"blue":"mint"}/>)}
      <Part size={[.64,.054,.028]} at={[.25,0,.59]} finish="graphite"/>
      <Machining/>
      <mesh name="activity" position={[.25,0,.605]}>
        <boxGeometry args={[.074,.016,.007]}/><FinishMaterial kind="mint"/>
      </mesh>
      <Part size={[.85,.18,.02]} at={[-.2,0,-.56]} finish="panel"/>
      {[-.62,.62].map(x=><mesh key={x} position={[x,-.087,.598]} rotation-x={Math.PI/2}>
        <cylinderGeometry args={[.017,.017,.009,8]}/><FinishMaterial kind="titanium"/>
      </mesh>)}
      <Part size={[.041,.042,.55]} at={[.746,0,0]} finish="blue"/>
    </group>)}
    <group position={[.844,-.38,.345]}>
      {[0,.295,.59].map(y=><group key={y} position-y={y}>
        <Disc r={.365} h={.27} y={0} finish="graphite"/>
        <Band r={.36} y={.106} finish="mint"/>
        <Band r={.35} y={-.102} finish="titanium" thickness={.021}/>
      </group>)}
      <Disc r={.35} h={.04} y={.725} finish="titanium"/>
      <Band r={.255} y={.75} finish="ink"/>
    </group>
  </group>;
}

const models = [ChatPhone, AppLayers, Infrastructure];
export default function CareerModel({index,point,live}:{
  index:number;point:THREE.Vector3;live:{q:number;warp:number;zoom:number[]};
}) {
  const root=useRef<THREE.Group>(null);
  const body=useRef<THREE.Group>(null);
  const {pointerRef,progressRef}=useJourneyProgress();
  const calm=useMemo(()=>prefersReducedMotion(),[]);
  const Model=models[index];
  const state=useRef({x:0,y:0,angle:0,target:0});
  useEffect(()=>{
    const turn=(event:Event)=>{
      if ((event as CustomEvent<number>).detail===index) state.current.target += Math.PI/2;
    };
    const drag=(e:Event)=>{
      const change=(e as CustomEvent<{index:number;radians:number}>).detail;
      if(change.index===index)state.current.target+=change.radians;
    };
    window.addEventListener(ROTATE_MODEL_EVENT,turn);
    window.addEventListener("career-drag",drag);
    return ()=>{
      window.removeEventListener(ROTATE_MODEL_EVENT,turn);
      window.removeEventListener("career-drag",drag);
    };
  },[index]);
  const pieces=useRef<THREE.Object3D[]>([]);
  useFrame(() =>{
    const dt=fx.delta;
    const g=root.current, assembly=body.current;
    if(!g || !assembly || progressRef.current<.30 || progressRef.current>.50) return;
    const open=smooth((live.zoom[index]-.06)/.9)*(1-live.warp);
    g.visible=open>.002;
    if(!g.visible) return;
    if(!pieces.current.length) assembly.traverse(part=>{if(part.name)pieces.current.push(part)});
    const t=calm ? 0 : fx.time;
    const tilt=state.current;
    tilt.angle = calm ? tilt.target : THREE.MathUtils.damp(tilt.angle,tilt.target,9,dt);
    tilt.x=THREE.MathUtils.damp(tilt.x,calm ? 0:pointerRef.current.x,5,dt);
    tilt.y=THREE.MathUtils.damp(tilt.y,calm ? 0:pointerRef.current.y,5,dt);
    g.scale.setScalar(smooth(open/.61));
    const rise=smooth((open-.15)/.85);
    assembly.scale.setScalar(Math.max(.001,smooth(open/.82)));
    assembly.position.y=.14 + rise*(1.25 + .042*Math.sin(t*1.28));
    assembly.rotation.set(-.09*tilt.y, tilt.angle+(1-rise)*1.8+.24*tilt.x+.16*Math.sin(t*.62),.027*Math.cos(t*.65));
    for(const part of pieces.current) {
      if(part.name==="typing") part.position.y=.043*Math.sin(t*5-part.position.x*12);
      if(part.name==="answer" || part.name==="question"){
        const reply=part.name==="answer";
        const pop=smooth((rise-(reply?.43:.14))/.5);
        part.scale.setScalar(Math.max(.001,pop));
        part.position.z=.12+pop*(reply?.145+.046*Math.sin(t*1.5):.2+.05*Math.cos(t*1.5));
        part.position.x=pop*(reply?-.33:.41);
      }
      if(part.name==="packet")part.position.y=.1+.46*((t*.67+(part.parent!.position.x>0?.5:0))%1);
      if(part.name==="activity")part.position.x=.25+.246*Math.sin(t*3+part.parent!.position.y*4);
      if(part.name==="layer" || part.name==="tray") {
        const i=part.parent!.children.indexOf(part)-1;
        const progress=smooth((open-.06-.115*(i+1))/.71);
        const latch=Math.sin(progress*Math.PI*2)*Math.pow(progress,3)*(1-progress);
        if(part.name==="layer"){
          const gap=.24+smooth(rise)*(.38+.063*Math.sin(t));
          part.position.y=i*(gap-latch*.22);
          part.position.x=(1-progress)*i*.44;
          part.position.z=(1-progress)*.43;
          part.rotation.y=i*(1-progress)*.77;
          for(const child of part.children) if(child.name==="bus")child.scale.y=(gap-.079)/.56;
        } else {
          part.position.y=i*(.421+rise*(.132+.022*Math.cos(t*1.3)));
          part.position.z=-.1+(1-progress)*1.12+.68*latch;
          part.rotation.x=-(1-progress)*.16;
          part.position.x=-.19+(1-progress)*.19*i;
        }
      }
    }
  });
  return <group ref={root} position={point} visible={false}>
    <Plinth/>
    <group ref={body}><Model/></group>
  </group>;
}
