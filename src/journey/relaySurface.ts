import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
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
    g.fillStyle="#95adbd";g.fillRect(0,0,512,512);
    for(let j=0;j<8;j++)for(let i=0;i<6;i++){
      const x=i*512/6+1,y=j*64+1;
      const grad=g.createLinearGradient(x,y,x+76,y+64);
      grad.addColorStop(0,rand()>.5?"#244997":"#183777");
      grad.addColorStop(.52,"#0d2052");
      grad.addColorStop(1,"#080f2a");
      g.fillStyle=grad;g.beginPath();g.roundRect(x,y,83,62,5);g.fill();
      g.fillStyle="#93b7f26b";
      for(let k=0;k<13;k++)g.fillRect(x+3,y+4+k*4.4,77,.75);
      g.fillStyle="#dae8f4b5";
      for(const k of [21,60])g.fillRect(x+k,y,1.25,62);
    }
  }
  const tex=new THREE.CanvasTexture(c);
  if(type==="solar")tex.colorSpace=THREE.SRGBColorSpace;
  tex.anisotropy=4;
  return tex;
}
// One upload per finish. Prepare the solar array and the foil on
// separate frames before the camera arrives at the contact scene.
export function useSurface(type:"foil"|"solar"){
  const renderer=useThree(s=>s.gl);
  const map=useMemo(()=>surface(type),[type]);
  useEffect(()=>{
    const timer=window.setTimeout(()=>renderer.initTexture(map),type==="solar"?2260:2410);
    return ()=>{window.clearTimeout(timer);map.dispose()};
  },[renderer,map,type]);
  return map;
}
export function useSolarArray(){
  return useSurface("solar");
}
