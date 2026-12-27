import * as THREE from "three";
import { mulberry32 } from "./rng";

// Each path sample carries three faceted grains. Only the camera-space
// centre line is streamed, all spin and radial motion live on the GPU.
export function makeWake(samples:number){
  const base=new THREE.OctahedronGeometry(1,0);
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position",base.attributes.position);
  geometry.setAttribute("normal",base.attributes.normal);
  const track=new THREE.InstancedBufferAttribute(new Float32Array(samples*3),3,false,3);
  track.setUsage(THREE.DynamicDrawUsage);
  const rnd=mulberry32(650);
  const grains=new THREE.InstancedBufferAttribute(new Float32Array(samples*12),4);
  for(let i=0;i<grains.count;i++)grains.setXYZW(i,rnd(),rnd(),rnd(),Math.floor(i/3)/(samples-1));
  geometry.setAttribute("track",track);
  geometry.setAttribute("grain",grains);
  geometry.instanceCount=grains.count;
  const uniforms={time:{value:0},push:{value:0},hue:{value:0}};
  const material=new THREE.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,depthTest:false,
    vertexShader:`
      attribute vec3 track;
      attribute vec4 grain;
      uniform float time,push,hue;
      varying vec3 surface;
      void main(){
        float s=grain.w;
        float angle=grain.x*6.283185+s*8.+time*(.38+grain.y);
        vec2 ray=vec2(cos(angle),sin(angle));
        float spread=sin(s*3.14159)*(.055+grain.z*grain.z*.48)*push;
        float depth=clamp(track.z,2.2,19.);
        vec2 focal=vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
        vec3 middle=vec3(track.xy*depth/focal,-depth);
        middle+=vec3(ray*spread,spread*sin(angle*2.));
        float spin=angle*2.3;
        mat2 turn=mat2(cos(spin),sin(spin),-sin(spin),cos(spin));
        vec3 shard=position*vec3(.51,1.,.52);
        shard.xy=turn*shard.xy;
        float size=(.003+.013*grain.y*grain.y)*push*sin(s*3.14159);
        vec3 n=vec3(turn*normal.xy,normal.z);
        float rim=pow(abs(dot(n,normalize(vec3(.29,.62,.73)))),8.);
        surface=mix(vec3(.04,.54,.76),vec3(.9,.42,.12),hue)*(.32+.68*grain.y);
        surface+=vec3(1.,1.3,1.6)*rim;
        gl_Position=projectionMatrix*vec4(middle+size*shard,1.);
      }`,
    fragmentShader:`
      varying vec3 surface;
      void main(){
        gl_FragColor=vec4(surface,1.);
        #include <colorspace_fragment>
      }`
  });
  function update(time:number,hue:number,push:number){
    track.needsUpdate=true;
    uniforms.time.value=time;
    uniforms.hue.value=hue;
    uniforms.push.value=push;
  }
  return {geometry,material,track,update};
}
