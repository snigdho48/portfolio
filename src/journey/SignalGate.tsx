import * as THREE from "three";
import { machineUV, useGrain } from "./alloy";
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { useJourneyProgress } from "./JourneyProgressContext";
import { smooth } from "./layout";
import { fx } from "./scrollFx";
import type { CareerFlight } from "./careerFlight";

// Two counter-rotating annuli. All the machined pieces of a rotor share
// one draw. The light strips are a separate emissive draw per rotor.
function rotor(inner:boolean){
  const parts:THREE.BufferGeometry[]=[],strips:THREE.BufferGeometry[]=[];
  const count=inner?36:18;
  const repeats=count/3;
  const arcLength=2*Math.PI/repeats;
  const radius=inner?2.61:3.35;
  const add=(g:THREE.BufferGeometry,color:string,lamp=false)=>{
    const c=new THREE.Color(color);
    const tint=new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    for(let j=0;j<tint.count;j++)tint.setXYZ(j,c.r,c.g,c.b);
    g.setAttribute("color",tint);
    (lamp?strips:parts).push(g);
  };
  // RoundedBoxGeometry uses non-indexed triangles throughout.
  const rail=(r:number,z:number,width:number,color:string,lamp=false)=>{
    const arc=new THREE.TorusGeometry(r,width,8,168/repeats,arcLength);
    add(arc.toNonIndexed().translate(0,0,z),color,lamp);
    arc.dispose();
  };
  rail(radius,-.23,.19,"#293e52");
  rail(radius-.22,.03,.034,"#b2e5ee");
  rail(radius+.23,0,.042,"#536772");
  rail(radius-.19,.121,.016,"#31e2d5",true);
  // Only three sectors are unique. Repeat their metalwork and inlays on the GPU.
  for(let i=0;i<3;i++){
    const angle=2*Math.PI*i/count;
    const box=(w:number,h:number,d:number,x:number,y:number,z:number,color:string,lit=false)=>{
      const part=new RoundedBoxGeometry(w,h,d,1,Math.min(.031,d*.36));
      if(inner)part.rotateX(-.37);
      add(part.translate(radius+x,y,z).rotateZ(angle),color,lit);
    };
    if(inner){
      box(.39,.382,.214,0,0,0,i%3?"#6d879c":"#c0d4de");
      box(.24,.019,.02,0,.085,.093,"#102535");
      box(.042,.185,.028,-.128,-.06,.132,"#5af8ee",true);
    }else{
      box(.54,1.023,.47,0,0,-.07,"#283947");
      box(.464,.835,.132,0,0,.184,i%3?"#728693":"#bfd1d6");
      box(.293,.723,.062,0,0,.256,"#102434");
      box(.036,.624,.024,-.064,0,.304,i%3?"#32b1be":"#dcffff",true);
      for(let k=0;k<6;k++)
        box(.093,.034,.046,.065,k*.102-.257,.31,"#829aa6");
      box(.35,.102,.13,0,-.504,.196,"#c2b492");
    }
  }
  // Project the machining pattern after welding the hard edges. The
  // emissive inlays don't need texture coordinates.
  const indexed=(pieces:THREE.BufferGeometry[])=>{
    const raw=mergeGeometries(pieces);
    raw.deleteAttribute("uv");
    const mesh=mergeVertices(raw,1e-6);
    raw.dispose();
    return mesh;
  };
  const metal=indexed(parts),lights=indexed(strips);
  machineUV(metal);
  for(const piece of [...parts,...strips])piece.dispose();
  return {metal,lights,repeats};
}
function Rotor({inner=false}:{inner?:boolean}){
  const grain=useGrain();
  const {metal,lights,repeats}=useMemo(()=>rotor(inner),[inner]);
  const assembly=useRef<THREE.Group>(null);
  useLayoutEffect(()=>{
    const matrix=new THREE.Matrix4();
    for(const part of assembly.current!.children){
      const mesh=part as THREE.InstancedMesh;
      for(let i=0;i<repeats;i++)mesh.setMatrixAt(i,matrix.makeRotationZ(i*2*Math.PI/repeats));
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingSphere();
    }
  },[repeats]);
  useEffect(()=>()=>{metal.dispose();lights.dispose()},[metal,lights]);
  return <group ref={assembly}>
    <instancedMesh args={[metal,undefined,repeats]} raycast={()=>null}>
      <meshStandardMaterial vertexColors roughness={.39} roughnessMap={grain} metalness={.91} envMapIntensity={1.09}/>
    </instancedMesh>
    <instancedMesh args={[lights,undefined,repeats]} raycast={()=>null}>
      <meshBasicMaterial vertexColors toneMapped={false} fog={false}/>
    </instancedMesh>
  </group>;
}

export default function SignalGate({path}:{path:CareerFlight["skills"]}){
  const {progressRef}=useJourneyProgress();
  const root=useRef<THREE.Group>(null);
  const centre=useMemo(()=>path.curve.getPointAt(path.travel(.491)),[path]);
  const ray=useMemo(()=>new THREE.Vector3(),[]);
  useFrame(({camera})=>{
    const gate=root.current;
    if(!gate)return;
    const p=progressRef.current;
    gate.visible=p>.423 && p<.55;
    if(!gate.visible)return;
    const depth=camera.position.z-centre.z;
    if(depth<-.8){gate.visible=false;return}
    // The transmission reaches the hub first. The rotor gimbals toward
    // the camera for the last few metres so its bore clears the lens.
    const catchUp=1-smooth((depth-2.6)/7);
    camera.getWorldDirection(ray);
    ray.multiplyScalar(depth/Math.max(.25,-ray.z)).add(camera.position);
    gate.position.copy(centre).lerp(ray,catchUp);
    gate.rotation.set(-.26,.36,.21);
    gate.quaternion.slerp(camera.quaternion,catchUp);
    const open=smooth((p-.472)/.038);
    const grow=smooth((p-.423)/.033);
    gate.scale.setScalar(Math.max(.0001,grow*(.92+.16*open)));
    const [rim,iris]=gate.children;
    rim.rotation.z=.09*fx.time+.73*open;
    iris.rotation.z=-.22*fx.time-1.28*open;
    iris.scale.setScalar(.61+.39*open);
    iris.position.z=-.94+.81*open;
    iris.rotation.x=(1-open)*.41;
  });
  return <group name="gateway" ref={root} visible={false}>
    <Rotor/>
    <Rotor inner/>
  </group>;
}
