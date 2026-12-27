import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// One small architectural model per project. Batch each into one lit mesh
// including the differently coloured glass, inlaid strips and aluminium.
export function projectStage(slug:string,accent:string) {
  const parts: THREE.BufferGeometry[] = [];
  const steel = new THREE.Color("#597887");
  const dark = new THREE.Color("#243d4b");
  const light = new THREE.Color(accent).multiplyScalar(1.65);
  const add=(g:THREE.BufferGeometry,x:number,y:number,z:number,c:THREE.Color)=>{
    const rgb=new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    const module=new THREE.BufferAttribute(new Float32Array(rgb.count*3),3);
    for(let i=0;i<rgb.count;i++){
      rgb.setXYZ(i,c.r,c.g,c.b);
      module.setXYZ(i,x,parts.length<2?0:1,c===light?1:0);
    }
    g.setAttribute("partInfo",module);
    g.setAttribute("color",rgb);
    parts.push(g.translate(x,y,z));
  };
  const block=(x:number,y:number,z:number,w:number,h:number,d:number,c=steel,angle=0)=>{
    add(new THREE.BoxGeometry(w,h,d).rotateY(angle),x,y,z,c);
  };
  const link=(a:THREE.Vector3,b:THREE.Vector3)=>{
    const centre=a.clone().lerp(b,.5);
    const rod=new THREE.CylinderGeometry(.009,.009,a.distanceTo(b),6);
    rod.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),b.clone().sub(a).normalize()));
    add(rod,centre.x,centre.y,centre.z,light);
  };
  block(0,0,0,3.1,.038,.49,dark);
  block(0,0,.25,2.94,.013,.01,light);
  if (slug==="braincount") {
    for(let j=0;j<19;j++){
      const x=(j-9)*.15;
      const h=.06+.205*Math.pow(Math.cos(j*15.1),2);
      block(x,h*.5,-.1,.121,h,.15,j%2?dark:steel);
      for(let k=.05;k<h-.025;k+=.049) block(x,k,-.02,.078,.009,.01,light);
    }
    for(const x of [-.87,.57]){
      block(x,.08,.14,.036,.16,.04);
      block(x,.22,.14,.34,.15,.035,dark);
      block(x,.22,.16,.316,.123,.01,light);
    }
  } else if(slug==="papercable" || slug==="reachable" || slug==="omnichannel"){
    let prev:THREE.Vector3 | undefined;
    for(let j=0;j<15;j++){
      const x=(j-7)*.19;
      const h=.14+.074*Math.sin(j*1.3)+j*.005;
      if(slug==="papercable")block(x,h*.5,-.06,.126,h,.14);
      if(slug==="omnichannel")block(x,.103,-.06,.15,.17,.014,j%3?steel:light,-.3);
      const node=new THREE.Vector3(x,h+.047,.06*Math.sin(j)+.09);
      if(prev)link(prev,node);
      add(new THREE.SphereGeometry(.032,10,8),x,node.y,node.z,light);
      if(slug==="reachable")link(node,new THREE.Vector3(x*.6,.02,-.17));
      prev=node;
    }
  } else if(slug==="dbid" || slug==="authentiqa"){
    for(let j=-27;j<=27;j++){
      const h=slug==="dbid"?.17+.108*Math.sin(j*.47)*Math.cos(j*.11):.211;
      block(j*.05,h*.5,0,j%3?.014:.032,h,.06,j%4?light:steel);
    }
    block(0,.095,.069,2.93,.008,.016,light);
  } else {
    const box=slug==="maaty";
    for(let j=-4;j<=4;j++){
      if(box){
        block(j*.32,.125,0,.227,.211,.221,steel,.24);
        block(j*.32,.125,0,.055,.216,.228,light,.24);
      } else {
        for(let k=0;k<4;k++)
          block(j*.31,.04+k*.042,0,.236,.017,.33,k===3?light:steel,.2-k*.12);
      }
    }
  }
  const model=mergeGeometries(parts);
  parts.forEach(part=>part.dispose());
  return model;
}

// Keep a single material for the entire diorama. The base remains fixed
// while the buildings, screens, data nodes and rails extend in sequence.
export function stageMotion(){
  const lift=new THREE.Uniform(0);
  const scan=new THREE.Uniform(0);
  const inspect=new THREE.Uniform(0);
  function compile(shader:THREE.WebGLProgramParametersWithUniforms){
    Object.assign(shader.uniforms,{lift,scan,inspect});
    shader.vertexShader=`
      attribute vec3 partInfo;
      uniform float lift,scan,inspect;
      varying float energy;
    `+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      float start=.32*(partInfo.x+1.55)/3.1;
      float growth=smoothstep(start,start+.68,lift);
      float raised=partInfo.y*growth;
      float distanceToWave=abs(position.x-scan);
      float wave=exp(-distanceToWave*6.);
      transformed.y*=mix(1.,growth*(1.+.15*inspect),partInfo.y);
      transformed.z+=raised*(.07*inspect+.09*(1.-growth));
      energy=partInfo.z*(.24+1.75*wave)+raised*wave*.54;
    `);
    shader.fragmentShader="varying float energy;\n"+shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n totalEmissiveRadiance+=energy*(vColor.rgb+vec3(.05,.11,.14));"
    );
  }
  return {lift,scan,inspect,compile};
}

