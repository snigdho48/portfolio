import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useJourneyProgress } from "./JourneyProgressContext";
import { stationActive } from "./stationVisibility";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { useSurface } from "./relaySurface";

// Group only explicitly named, identical finishes on a rigid assembly.
// Retain the original separate meshes while the station is translucent:
// blending then depends on each part's camera distance. Both sets of
// buffers are primed during loading, never allocated at the handoff.
export function RigidParts({children}:{children:ReactNode}){
  const pieces=useRef<THREE.Group>(null);
  const batches=useRef<THREE.Group>(null);
  const {progressRef}=useJourneyProgress();
  const selectBatch=useRef<((solid:boolean)=>void)|null>(null);
  useLayoutEffect(()=>{
    const source=pieces.current!,target=batches.current!;
    const byFinish=new Map<string,THREE.Mesh<THREE.BufferGeometry,THREE.Material>[]>();
    source.updateWorldMatrix(true,true);
    const inverse=source.matrixWorld.clone().invert();
    source.traverse(node=>{
      if(!(node instanceof THREE.Mesh) || !node.material.name)return;
      const name=node.material.name;
      const list=byFinish.get(name)??[];
      list.push(node);
      byFinish.set(name,list);
    });
    const originals:THREE.Mesh[]=[];
    for(const parts of byFinish.values()){
      if(parts.length<2)continue;
      const shapes=parts.map(part=>part.geometry.clone().applyMatrix4(
        new THREE.Matrix4().multiplyMatrices(inverse,part.matrixWorld)));
      const geometry=mergeGeometries(shapes);
      for(const shape of shapes)shape.dispose();
      target.add(new THREE.Mesh(geometry,parts[0].material));
      originals.push(...parts);
    }
    selectBatch.current=solid=>{
      if(target.visible===solid)return;
      target.visible=solid;
      for(const part of originals)part.visible=!solid;
    };
    return ()=>{
      for(const part of originals)part.visible=true;
      for(const mesh of target.children)(mesh as THREE.Mesh).geometry.dispose();
      target.clear();
      selectBatch.current=null;
    };
  },[]);
  useFrame(()=>{
    selectBatch.current?.(stationActive(progressRef.current,"contact")===1);
  });
  return <><group ref={pieces}>{children}</group><group ref={batches} visible={false}/></>;
}

export function SolarGlass({solar}:{solar:THREE.Texture}){
  return <mesh>
    <boxGeometry args={[1.098,1.308,.103]}/>
    <meshPhysicalMaterial name="solar" map={solar} metalness={.32} roughness={.45} clearcoat={.17}
      clearcoatRoughness={.38} envMapIntensity={.47} emissive="#030815"/>
  </mesh>;
}

const casing={name:"casing",color:"#a4b2bb",roughness:.34,metalness:.86};
export function Avionics(){
  const foil=useSurface("foil");
  const box=useMemo(()=>new RoundedBoxGeometry(1.035,1.05,.91,3,.052),[]);
  useEffect(()=>()=>box.dispose(),[box]);
  return <>
    <mesh geometry={box}>
      <meshStandardMaterial color="#d99942" metalness={.79} roughness={.38}
        bumpMap={foil} bumpScale={.21} envMapIntensity={1.25}/>
    </mesh>
    {[-1,1].map(i=><group key={i}>
      <mesh position={[.459*i,0,.46]}>
        <boxGeometry args={[.046,.97,.026]}/><meshStandardMaterial {...casing}/>
      </mesh>
      <mesh position={[.55*i,0,0]} rotation-z={Math.PI/2}>
        <cylinderGeometry args={[.155,.155,.17,24]}/><meshStandardMaterial {...casing}/>
      </mesh>
      <mesh position={[i*.32,.125,.47]}>
        <boxGeometry args={[.18,.19,.08]}/><meshStandardMaterial {...casing}/>
      </mesh>
      <mesh position={[i*.32,.125,.536]} rotation-x={Math.PI/2}>
        <cylinderGeometry args={[.068,.074,.09,24]}/><meshStandardMaterial name="lens" color="#0a1931" metalness={.58} roughness={.13}/>
      </mesh>
      {[-.4,-.07,.33].map(y=><mesh key={y} position={[i*.459,y,.477]} rotation-x={Math.PI/2}>
        <cylinderGeometry args={[.019,.019,.016,6]}/><meshStandardMaterial name="fastener" color="#25384d"/>
      </mesh>)}
    </group>)}
    <mesh position={[0,-.595,0]}><boxGeometry args={[.77,.045,.68]}/><meshStandardMaterial color="#263b4d" metalness={.6}/></mesh>
    {[-2,-1,0,1,2].map(i=><mesh key={i} position={[i*.132,-.638,0]}>
      <boxGeometry args={[.027,.048,.55]}/><meshStandardMaterial {...casing}/>
    </mesh>)}
  </>;
}
