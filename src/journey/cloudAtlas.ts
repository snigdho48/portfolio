import * as THREE from "three";
import { useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";

// Bake the five octaves and domain warp once. The sky and the two moving
// weather layers can then each use a single filtered lookup. The height
// samples of the atmospheric shell are still integrated at screen resolution.
export function useCloudAtlas(lattice:THREE.Texture){
  const gl=useThree(state=>state.gl);
  const atlas=useMemo(()=>new THREE.WebGLRenderTarget(2048,2048,{
    format:THREE.RedFormat,depthBuffer:false,
    minFilter:THREE.LinearMipmapLinearFilter,generateMipmaps:true,
    wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping
  }),[]);
  useLayoutEffect(()=>{
    const plane=new THREE.PlaneGeometry(2,2);
    // Octave transforms use integer lattice coordinates so every edge tiles.
    const material=new THREE.ShaderMaterial({
      uniforms:{ lattice:{value:lattice} },
      vertexShader:`
        varying vec2 q;
        void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:`
        uniform sampler2D lattice;
        varying vec2 q;
        float noise(vec2 p, float period){
          vec2 i=floor(p*period),f=fract(p*period);
          vec2 lo=(mod(i,period)+.5)/256.;
          vec2 hi=(mod(i+1.,period)+.5)/256.;
          // Linear interpolation on the interior, wrap at the tile boundary.
          // The 2048px bake magnifies every octave. Explicit level zero also
          // avoids taking implicit derivatives across the wrap branch.
          float sampleValue = 0.;
          if(all(greaterThan(hi,lo))){
            sampleValue = textureLod(lattice,mix(lo,hi,f),0.).r;
          }else{
            sampleValue = mix(
              mix(textureLod(lattice,lo,0.).r,textureLod(lattice,vec2(hi.x,lo.y),0.).r,f.x),
              mix(textureLod(lattice,vec2(lo.x,hi.y),0.).r,textureLod(lattice,hi,0.).r,f.x),f.y);
          }
          return sampleValue;
        }
        void main(){
          vec2 p=q+.031*(vec2(noise(q,16.),noise(q+.42,16.))-.5);
          float f=noise(p,64.)*.43+noise(p+.27,133.)*.27+noise(p,251.)*.16;
          f+=texture2D(lattice,p*2.).y*.09+texture2D(lattice,p*4.).x*.05;
          gl_FragColor=vec4(smoothstep(.24,.84,f),0.,0.,1.);
        }`,
    });
    const previous=gl.getRenderTarget();
    gl.setRenderTarget(atlas);
    gl.render(new THREE.Mesh(plane,material),new THREE.Camera());
    gl.setRenderTarget(previous);
    plane.dispose();
    material.dispose();
    return ()=>atlas.dispose();
  },[gl,atlas,lattice]);
  return atlas.texture;
}
