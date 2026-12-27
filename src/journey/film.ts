import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

// Keep the source at the renderer's full resolution and linear HDR precision.
// The only downsample is the wide glow. Depth stays attached to the original
// scene instead of being copied between multiple full-resolution passes.
const vertexShader = `
varying vec2 coord;
void main(){
  coord=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`;
const highlights = `
varying vec2 coord;
uniform sampler2D frame;
uniform vec2 pixel;
vec3 highlight(vec2 uv){
  vec3 c=texture2D(frame,uv).rgb;
  float lum=dot(c,vec3(.2126,.7152,.0722));
  return c*smoothstep(.48,.98,lum);
}
void main(){
  // Compute the first *used* glow level directly. Apply the threshold
  // before averaging the same four half-size taps to retain pinpoint lights.
  vec2 d=vec2(pixel.x,-pixel.y);
  vec3 c=highlight(coord-pixel)+highlight(coord+pixel)
        +highlight(coord-d)+highlight(coord+d);
  gl_FragColor=vec4(.25*c,1.);
}`;
const finish = `
varying vec2 coord;
uniform sampler2D frame, depthMap, glow;
uniform vec2 pixel, origin, hole;
uniform float ratio, lensRadius, shutter, focal;
// Every frame sample uses the source level. Explicit LOD also makes
// these reads valid inside the non-uniform silhouette test.
vec3 sceneRGB(vec2 uv){return textureLod(frame,uv,0.).rgb;}
float luma(vec3 x){return dot(x,vec3(.299,.587,.114));}
// Follow high-contrast edges instead of blurring the entire picture.
vec3 antialias(vec2 uv,vec3 base){
  vec2 a=pixel*.5;
  vec3 c0=sceneRGB(uv+vec2(-a.x,a.y));
  vec3 c1=sceneRGB(uv+a);
  vec3 c2=sceneRGB(uv-a);
  vec3 c3=sceneRGB(uv+vec2(a.x,-a.y));
  float nw=luma(c0),ne=luma(c1),sw=luma(c2),se=luma(c3);
  float l=luma(base);
  float lo=min(l,min(min(nw,sw),min(ne,se)));
  float hi=max(l,max(max(nw,sw),max(ne,se)));
  if(hi-lo<max(.021,hi*.096))return base;
  vec2 edge=vec2(nw+ne-sw-se,ne+se-nw-sw);
  float reduce=max(.008,(nw+ne+sw+se)*.032);
  vec2 stepUV=clamp(edge/(min(abs(edge.x),abs(edge.y))+reduce),-7.,7.)*pixel;
  vec3 pair=.5*(sceneRGB(uv+stepUV/6.)+sceneRGB(uv-stepUV/6.));
  vec3 full=.5*pair+.25*(sceneRGB(uv+stepUV*.5)+sceneRGB(uv-stepUV*.5));
  vec3 filtered=luma(full)<lo||luma(full)>hi?pair:full;
  vec3 local=(c0+c1+c2+c3)*.25;
  float narrow=abs(l-luma(local))/max(.001,hi-lo);
  return mix(filtered,local,.08+.46*smoothstep(.45,1.,narrow));
}
vec3 bloom(vec2 uv){
  return textureLod(glow,uv,0.).rgb*.12+textureLod(glow,uv,1.).rgb*.24
        +textureLod(glow,uv,3.).rgb*.41+textureLod(glow,uv,4.).rgb*.23;
}
void main(){
  vec2 uv=coord;
  vec2 direction=uv-origin;
  #ifdef SETTLING
  // The lens is inactive and the shutter is below the edge-only range.
  // Keep full antialiasing and the six aperture taps until it closes.
  vec3 col=sceneRGB(uv);
  vec3 haze=bloom(uv);
  col=antialias(uv,col);
  if(shutter>.022){
  #elif defined(OPEN_SHUTTER)
  // Start the depth read before bloom and edge detection. The portrait
  // and gallery program never needs to bind or sample scene depth.
  #ifndef LAYERED_FOCUS
  float d=textureLod(depthMap,uv,0.).r;
  #endif
  // Issue the filtered centre read before bloom so its result is
  // available for the silhouette test. Keep fractional UV rounding.
  vec3 col=sceneRGB(uv);
  vec3 haze=bloom(uv);
  if(fwidth(luma(col))>.008)col=antialias(uv,col);
  {
  #else
  if(lensRadius>.001){
    float r=length((uv-hole)*vec2(ratio,1.))/lensRadius;
    float bend=.133*smoothstep(.96,1.15,r)*(1.-smoothstep(1.2,2.8,r))/max(1.,r);
    uv+=(uv-hole)*bend;
  }
  vec3 col=sceneRGB(uv);
  // The shutter already samples adjacent pixels. Spend the extra edge
  // searches on silhouettes, retaining full FXAA when movement settles.
  float contrast=fwidth(luma(col));
  if(shutter<.12 || contrast>.008)col=antialias(uv,col);
  if(shutter>.022){
  #endif
    #ifdef LAYERED_FOCUS
    // This variant is selected only for a zero focal uniform. Keeping the
    // zero as a uniform preserves the aperture math and rounding.
    float coc=focal;
    #else
    #ifndef OPEN_SHUTTER
    float d=focal>0. ? textureLod(depthMap,uv,0.).r : 1.;
    #endif
    float z=8./(80.-d*79.9);
    float coc=d<=0. || d>.99995 ? 0. : min(1.,abs(z-focal)/max(z,.5));
    #endif
    vec2 blur=vec2(1./ratio,1.)*coc*shutter*.0027;
    vec2 stride=direction*shutter*.0042;
    // Fixed six-tap aperture at every load. The directions are the
    // original cos/sin pairs evaluated at 2.4, 4.8 and 7.2 radians.
    vec2 a=stride+blur*vec2(-.737393716,.675463181);
    vec2 b=2.*stride+blur*vec2(.087498983,-.996164609);
    vec2 c=3.*stride+blur*vec2(.608351315,.793667864);
    vec3 sum=(2.*col + sceneRGB(uv+a)+sceneRGB(uv-a)
                      +sceneRGB(uv+b)+sceneRGB(uv-b)
                      +sceneRGB(uv+c)+sceneRGB(uv-c))*.125;
    col=mix(col,sum,smoothstep(.025,.32,length(direction*vec2(ratio,1.))+coc));
  }
  #if !defined(OPEN_SHUTTER) && !defined(SETTLING)
  vec3 haze=bloom(uv);
  #endif
  col+=haze*.54*(1.-clamp(col,0.,1.));
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;

export function createFilm(packed:boolean){
  // The final compositor reads RGB only. A packed HDR buffer removes
  // the unused alpha channel and halves bandwidth at the same resolution.
  const hdr=packed?{
    format:THREE.RGBFormat,internalFormat:"R11F_G11F_B10F" as const,
    type:THREE.HalfFloatType
  }:{type:THREE.HalfFloatType};
  const sceneTarget=new THREE.WebGLRenderTarget(1,1,{
    ...hdr, depthTexture:new THREE.DepthTexture(1,1)
  });
  const glow=new THREE.WebGLRenderTarget(1,1,{
    ...hdr,generateMipmaps:true,
    minFilter:THREE.LinearMipmapNearestFilter,depthBuffer:false
  });
  // bloom() samples levels 0, 1, 3 and 4. WebGL still generates level 2
  // on the way to 3, but can stop before the unused tail of the chain.
  let glowHandle:WebGLTexture | undefined;
  function limitGlowLevels(gl:THREE.WebGLRenderer,gpu:WebGL2RenderingContext){
    // Three r187 allocates the native texture at setRenderTarget. A resize
    // or context restore replaces it. Avoid synchronous GL state queries.
    const {__webglTexture:handle}=gl.properties.get(glow.texture) as {__webglTexture?:WebGLTexture};
    if(!handle || handle===glowHandle)return;
    gl.state.bindTexture(gpu.TEXTURE_2D,handle);
    try {
      gpu.texParameteri(gpu.TEXTURE_2D,gpu.TEXTURE_MAX_LEVEL,4);
      glowHandle=handle;
    } finally {
      gl.state.unbindTexture();
    }
  }
  const frame = new THREE.Uniform(sceneTarget.texture);
  const lens = {
    origin:new THREE.Uniform(new THREE.Vector2()),hole:new THREE.Uniform(new THREE.Vector2()),
    ratio:new THREE.Uniform(1),lensRadius:new THREE.Uniform(0),
    shutter:new THREE.Uniform(0),focal:new THREE.Uniform(10)
  };
  const pixel = new THREE.Uniform(new THREE.Vector2());
  const exposure = new THREE.ShaderMaterial({vertexShader,fragmentShader:highlights,uniforms:{frame,pixel},depthWrite:false,depthTest:false});
  const composite = {
    vertexShader,fragmentShader:finish,depthWrite:false,depthTest:false,
    uniforms:{...lens,pixel,frame,glow:new THREE.Uniform(glow.texture),depthMap:new THREE.Uniform(sceneTarget.depthTexture)}
  };
  const output = new THREE.ShaderMaterial(composite);
  const settling = new THREE.ShaderMaterial({...composite,defines:{SETTLING:1}});
  const flight = new THREE.ShaderMaterial({...composite,defines:{OPEN_SHUTTER:1}});
  const layered = new THREE.ShaderMaterial({...composite,defines:{OPEN_SHUTTER:1,LAYERED_FOCUS:1}});
  const finishes=[output,flight,layered,settling];
  const quad = new FullScreenQuad(output);
  const size=new THREE.Vector2();
  const viewport=new THREE.Vector4();
  let primed=false;
  // Bound the amount of work waiting on the driver. Poll the oldest
  // fence without blocking. Camera integration continues on busy frames.
  const pending:WebGLSync[]=[];
  const discardDepth=[WebGL2RenderingContext.DEPTH_ATTACHMENT];
  let context:WebGL2RenderingContext | null=null;
  return {
    ...lens,
    // Called once before the trail is built. The head still drives sound
    // and camera aim on ticks when there is no room for a draw.
    canSubmit(gl:THREE.WebGLRenderer){
      const gpu=gl.getContext() as WebGL2RenderingContext;
      context=gpu;
      while(pending.length){
        if(gpu.clientWaitSync(pending[0],0,0)===gpu.TIMEOUT_EXPIRED)break;
        gpu.deleteSync(pending.shift()!);
      }
      return pending.length<3;
    },
    render(gl:THREE.WebGLRenderer,scene:THREE.Scene,camera:THREE.Camera){
      const gpu=gl.getContext() as WebGL2RenderingContext;
      gl.getDrawingBufferSize(size);
      sceneTarget.setSize(size.x,size.y);
      glow.setSize(Math.max(1,size.x>>2),Math.max(1,size.y>>2));
      pixel.value.set(1/size.x,1/size.y);
      const previous=gl.getRenderTarget();
      gl.setRenderTarget(sceneTarget);
      gl.render(scene,camera);
      // Only defocus reads scene depth. After all depth tests are done,
      // allow WebGL 2 to drop this attachment before switching targets.
      // The next scene pass always clears it, including after a reversal.
      if(primed && (lens.focal.value===0 || lens.shutter.value<=.022)){
        gpu.invalidateFramebuffer(gpu.FRAMEBUFFER,discardDepth);
      }
      // Both compositors replace every pixel. Don't clear either surface
      // or the default depth/stencil buffers between full-screen draws.
      const auto=gl.autoClear;
      gl.autoClear=false;
      try {
        gl.setRenderTarget(glow);
        limitGlowLevels(gl,gpu);
        quad.material=exposure;
        quad.render(gl);
        gl.setRenderTarget(previous);
        gl.getCurrentViewport(viewport);
        const fullSize=previous===null && viewport.x===0 && viewport.y===0 &&
          viewport.z===size.x && viewport.w===size.y;
        let finish=output;
        if(fullSize && lens.lensRadius.value===0){
          if(lens.shutter.value>=.12)finish=lens.focal.value===0 ? layered : flight;
          // Match the shader's float comparison even just below .12
          // where a JS double may round up when sent as a GL uniform.
          else if(Math.fround(lens.shutter.value)<Math.fround(.12))finish=settling;
        }
        if(!primed && fullSize){
          // Prime both alternate programs once behind the first full draw.
          // No compilation, texture upload or extra draw at a reversal.
          const scissor=gl.getScissor(new THREE.Vector4());
          const enabled=gl.getScissorTest();
          try {
            gl.setScissor(0,0,1,1);
            gl.setScissorTest(true);
            for(const material of finishes){
              if(material===finish)continue;
              quad.material=material;
              quad.render(gl);
            }
            primed=true;
          } finally {
            gl.setScissor(scissor);
            gl.setScissorTest(enabled);
          }
        }
        quad.material=finish;
        quad.render(gl);
      } finally {
        gl.autoClear=auto;
        if(gl.getRenderTarget()!==previous)gl.setRenderTarget(previous);
      }
      const fence=gpu.fenceSync(gpu.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(fence)pending.push(fence);
      // If the previous frame is still outstanding, issue this batch
      // before the browser starts laying out the scrolling text. Never
      // wait synchronously or grow the queue to mask a missed deadline.
      if(pending.length>=2)gpu.flush();
    },
    dispose(){
      for(const fence of pending)context?.deleteSync(fence);
      pending.length=0;
      sceneTarget.dispose();
      glow.dispose();
      glowHandle=undefined;
      quad.dispose();
      exposure.dispose();
      for(const material of finishes)material.dispose();
    }
  };
}
