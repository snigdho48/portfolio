import * as THREE from "three";
import { useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";

// Bake the five octaves, domain warp and edge erosion once. The sky and the two moving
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
          f=f*f*(3.-2.*f);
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
        // Periodic Worley noise with compact support. Beyond these four
        // corners the nearest possible site is 1 - .38 = .62 cells away.
        // Fade out before that radius for seamless, irregular billows.
        float cellDistance(vec2 site, vec2 delta){
          vec2 jitter=(textureLod(lattice,(site+.5)/256.,0.).rg-.5)*.76;
          vec2 d=delta-jitter;
          return dot(d,d);
        }
        float gaps(vec2 p){
          vec2 i=floor(p), f=fract(p);
          vec2 x=vec2(1.,0.), y=x.yx;
          float a=min(cellDistance(i,f),cellDistance(i+x,f-x));
          float b=min(cellDistance(i+y,f-y),cellDistance(i+1.,f-1.));
          return smoothstep(.018,.38,min(a,b));
        }
        void main(){
          vec2 p=q+.031*(vec2(noise(q,16.),noise(q+.42,16.))-.5);
          float large=noise(p,64.), mid=noise(p+.27,133.);
          float f=large*.43+mid*.27+noise(p,251.)*.16;
          vec2 fine=texture2D(lattice,p*2.).rg;
          f+=fine.y*.09+texture2D(lattice,p*4.).x*.05;
          // Stretch the cells with the parent weather system. Break the
          // thin edges into wisps while preserving the dense cloud cores.
          vec2 flow=mat2(1.,0.,1.,1.)*p*256.+.82*(vec2(mid,large)-.5);
          vec2 eddy=mat2(1.,1.,-1.,1.)*flow+.34*(fine-.5)+37.;
          float erosion=.63*gaps(flow)+.37*gaps(eddy);
          float density=smoothstep(.24,.84,f);
          float edge=4.*density*(1.-density);
          // Centre the erosion around the field's mean gap coverage.
          density+=edge*(.08*(density-.5)+.33*(.45-erosion));
          gl_FragColor=vec4(clamp(density,0.,1.),0.,0.,1.);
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
