import * as THREE from "three";
import { machineUV } from "./alloy";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

function rrPath(shape: THREE.Shape | THREE.Path, w: number, h: number, r: number, ccw = true) {
  const x = -w / 2;
  const y = -h / 2;
  const rr = Math.min(r, w / 2, h / 2);
  if (ccw) {
    shape.moveTo(x + rr, y);
    shape.lineTo(x + w - rr, y);
    shape.quadraticCurveTo(x + w, y, x + w, y + rr);
    shape.lineTo(x + w, y + h - rr);
    shape.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    shape.lineTo(x + rr, y + h);
    shape.quadraticCurveTo(x, y + h, x, y + h - rr);
    shape.lineTo(x, y + rr);
    shape.quadraticCurveTo(x, y, x + rr, y);
  } else {
    shape.moveTo(x + rr, y);
    shape.quadraticCurveTo(x, y, x, y + rr);
    shape.lineTo(x, y + h - rr);
    shape.quadraticCurveTo(x, y + h, x + rr, y + h);
    shape.lineTo(x + w - rr, y + h);
    shape.quadraticCurveTo(x + w, y + h, x + w, y + h - rr);
    shape.lineTo(x + w, y + rr);
    shape.quadraticCurveTo(x + w, y, x + w - rr, y);
    shape.lineTo(x + rr, y);
  }
}

function withUVs(g: THREE.BufferGeometry, w: number, h: number) {
  const p = g.getAttribute("position");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i) / w + 0.5;
    uv[i * 2 + 1] = p.getY(i) / h + 0.5;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Rounded rectangle plane (UV 0..1 across the rect). */
export function roundedRectGeometry(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  rrPath(s, w, h, r);
  return withUVs(new THREE.ShapeGeometry(s, 10), w, h);
}

// Keep the inner quad last. It is only needed when a transparent panel
// exposes its backing. The perimeter retains the original corner curves.
export function monitorLayer(w:number,h:number,r:number){
  const outline=new THREE.Shape();
  rrPath(outline,w,h,r);
  const hole=new THREE.Path();
  const x=w/2-.22, y=h/2-.22;
  hole.moveTo(-x,-y);
  hole.lineTo(-x,y);
  hole.lineTo(x,y);
  hole.lineTo(x,-y);
  hole.closePath();
  outline.holes.push(hole);
  const layer=new THREE.ShapeGeometry(outline,10);
  const pos=layer.getAttribute("position");
  const corners:number[]=[];
  for(let i=0;i<pos.count;i++){
    const u=pos.getX(i),v=pos.getY(i);
    if(Math.abs(u)===Math.fround(x) && Math.abs(v)===Math.fround(y))
      corners[(u>0?1:0)+(v>0?2:0)]=i;
  }
  const [a,b,c,d]=corners;
  layer.setIndex([...layer.getIndex()!.array,a,b,c,b,d,c]);
  return layer;
}

/** Rounded rectangle outline (rim light). */
export function roundedBorderGeometry(w: number, h: number, r: number, bw: number) {
  const s = new THREE.Shape();
  rrPath(s, w + bw * 2, h + bw * 2, r + bw);
  const hole = new THREE.Path();
  rrPath(hole, w, h, r, false);
  s.holes.push(hole);
  return new THREE.ShapeGeometry(s, 10);
}
// Keep the original curved surfaces. Split the flat front into four
// strips and a final, independently skippable quad. The inset is much
// wider than the parallax between the metal and the opaque panel back.
export function monitorFrame(width:number,height:number){
  const box=new RoundedBoxGeometry(width+.17,height+.17,.152,3,.076);
  const {position,normal}=box.attributes;
  const points:number[]=[],normals:number[]=[];
  let w=0,h=0,z=0;
  for(let i=0;i<position.count;i+=3){
    if(normal.getZ(i)===1 && normal.getZ(i+1)===1 && normal.getZ(i+2)===1){
      w=Math.abs(position.getX(i));
      h=Math.abs(position.getY(i));
      z=position.getZ(i);
      continue;
    }
    for(let j=i;j<i+3;j++){
      points.push(position.getX(j),position.getY(j),position.getZ(j));
      normals.push(normal.getX(j),normal.getY(j),normal.getZ(j));
    }
  }
  if(!w || !h)throw new Error("Missing flat front surface on the monitor");
  const x=w-.21,y=h-.21;
  function quad(ax:number,ay:number,bx:number,by:number,cx:number,cy:number,dx:number,dy:number){
    points.push(ax,ay,z,bx,by,z,cx,cy,z,ax,ay,z,cx,cy,z,dx,dy,z);
    for(let i=0;i<6;i++)normals.push(0,0,1);
  }
  quad(-w,-h,w,-h,x,-y,-x,-y);
  quad(w,-h,w,h,x,y,x,-y);
  quad(w,h,-w,h,-x,y,x,y);
  quad(-w,h,-w,-h,-x,-y,-x,y);
  quad(-x,-y,x,-y,x,y,-x,y);
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  mesh.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
  machineUV(mesh);
  return mesh;
}
