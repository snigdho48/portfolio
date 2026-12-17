import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mulberry32 } from "./rng";

function surface(type:"foil"|"solar"){
  const c=document.createElement("canvas");
  c.width=c.height=512;
  const g=c.getContext("2d")!;
  const rand=mulberry32(461);
  if(type==="foil"){
    g.fillStyle="#888";g.fillRect(0,0,512,512);
    for(let i=0;i<570;i++){
      const x=rand()*512,y=rand()*512;
      const d=rand()*64+5;
      const grad=g.createLinearGradient(x,y,x+d*.47,y+d);
      grad.addColorStop(0,"#23232374");
      grad.addColorStop(.48,"#efefefa8");
      grad.addColorStop(1,"#3232326a");
      g.fillStyle=grad;
      g.beginPath();g.moveTo(x,y);g.lineTo(x+d,y+d*.2);
      g.lineTo(x+d*rand(),y+d);g.fill();
    }
  } else {
    g.fillStyle="#698397";g.fillRect(0,0,512,512);
    for(let j=0;j<8;j++)for(let i=0;i<6;i++){
      const x=i*512/6+1,y=j*64+1;
      const grad=g.createLinearGradient(x,y,x+76,y+64);
      grad.addColorStop(0,rand()>.5?"#193479":"#10295c");
      grad.addColorStop(1,"#070f2f");
      g.fillStyle=grad;g.beginPath();g.roundRect(x,y,83,62,5);g.fill();
      g.fillStyle="#5786cf75";
      for(let k=0;k<13;k++)g.fillRect(x+3,y+4+k*4.4,77,.8);
      g.fillStyle="#c7dafa99";
      for(const k of [21,60])g.fillRect(x+k,y,1,62);
    }
  }
  const tex=new THREE.CanvasTexture(c);
  if(type==="solar")tex.colorSpace=THREE.SRGBColorSpace;
  tex.anisotropy=4;
  return tex;
}
export function SolarGlass(){
  const solar=useMemo(()=>surface("solar"),[]);
  useEffect(()=>()=>solar.dispose(),[solar]);
  return <mesh>
    <boxGeometry args={[1.098,1.308,.103]}/>
    <meshPhysicalMaterial map={solar} metalness={.32} roughness={.45} clearcoat={.17}
      clearcoatRoughness={.38} envMapIntensity={.47} emissive="#030815"/>
  </mesh>;
}

const casing={color:"#a4b2bb",roughness:.34,metalness:.86};
export function Avionics(){
  const foil=useMemo(()=>surface("foil"),[]);
  const box=useMemo(()=>new RoundedBoxGeometry(1.035,1.05,.91,3,.052),[]);
  useEffect(()=>()=>{foil.dispose();box.dispose()},[foil,box]);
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
        <cylinderGeometry args={[.068,.074,.09,24]}/><meshStandardMaterial color="#0a1931" metalness={.58} roughness={.13}/>
      </mesh>
      {[-.4,-.07,.33].map(y=><mesh key={y} position={[i*.459,y,.477]} rotation-x={Math.PI/2}>
        <cylinderGeometry args={[.019,.019,.016,6]}/><meshStandardMaterial color="#25384d"/>
      </mesh>)}
    </group>)}
    <mesh position={[0,-.595,0]}><boxGeometry args={[.77,.045,.68]}/><meshStandardMaterial color="#263b4d" metalness={.6}/></mesh>
    {[-2,-1,0,1,2].map(i=><mesh key={i} position={[i*.132,-.638,0]}>
      <boxGeometry args={[.027,.048,.55]}/><meshStandardMaterial {...casing}/>
    </mesh>)}
  </>;
}
