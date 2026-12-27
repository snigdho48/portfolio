import * as THREE from "three";

// Linking programs alone leaves buffer, texture and vertex-array setup for
// the first draw. Exercise each station once on a small tile before the visible frame.
// Only the renderer can see this temporary visibility change.
function primeDraw(gl:THREE.WebGLRenderer, scene:THREE.Scene, camera:THREE.Camera,
                   chapter:THREE.Object3D, target:THREE.WebGLRenderTarget|null){
  const previous=gl.getRenderTarget();
  const viewport=target ? null : gl.getViewport(new THREE.Vector4());
  const hidden:THREE.Object3D[]=[];
  const shown:THREE.Object3D[]=[];
  const culled:THREE.Object3D[]=[];
  const materials=new Set<THREE.Material>();
  try{
    for(const sibling of scene.children){
      if(sibling===chapter || !sibling.visible || (sibling as THREE.Light).isLight)continue;
      hidden.push(sibling);
      sibling.visible=false;
    }
    chapter.traverse(o=>{
      if(!o.visible){shown.push(o);o.visible=true;}
      if(o.frustumCulled){culled.push(o);o.frustumCulled=false;}
      const m=(o as THREE.Mesh).material;
      if(m && !Array.isArray(m) && !m.visible){
        materials.add(m);
        m.visible=true;
      }
    });
    gl.setRenderTarget(target);
    if(viewport){
      // The direct path uses the output colour space of the browser canvas.
      // R3F clears it again in this same frame before the screen is presented.
      gl.setViewport(0,0,16,16);
    }
    gl.render(scene,camera);
  }finally{
    for(const o of hidden)o.visible=true;
    for(const o of shown)o.visible=false;
    for(const o of culled)o.frustumCulled=true;
    for(const m of materials)m.visible=false;
    if(viewport)gl.setViewport(viewport);
    gl.setRenderTarget(previous);
  }
}

export function warmJourney(gl:THREE.WebGLRenderer,scene:THREE.Scene,camera:THREE.Camera,direct:boolean){
  // Direct rendering needs screen-space shader variants. HDR variants
  // are only used by the desktop film pass.
  const target=direct ? null : new THREE.WebGLRenderTarget(16,16,{type:THREE.HalfFloatType});
  const names=["trail","night","night-sky","return-orbit","return-sky","work","experience","gateway","skills","about","portrait","contact"];
  const view=camera.clone();
  const gpu=gl.getContext() as WebGL2RenderingContext;
  const draws:THREE.Object3D[]=[];
  let fence:WebGLSync|null=null;
  let linked=false;
  let disposed=false;

  // Submit shader work together while the startup animation is running.
  // Waiting for the link promises AND the GPU fence keeps lookups for the
  // first program from blocking behind work for the next chapter.
  const previous=gl.getRenderTarget();
  try{
    gl.setRenderTarget(target);
    for(const name of names){
      const chapter=scene.children.find(o=>o.name===name);
      if(!chapter)continue;
      // The gate opens mechanically. Its solid metal and inlays never
      // fade, so keep them in front of the expensive sky in the depth pass.
      if(name!=="gateway")chapter.traverse(o=>{
        const m=(o as THREE.Mesh).material;
        if(m && !Array.isArray(m) && !(m as THREE.ShaderMaterial).uniforms)m.transparent=true;
      });
      draws.push(chapter);
    }
    void Promise.all(draws.map(o=>gl.compileAsync(o,view,scene))).then(()=>{
      if(disposed)return;
      fence=gpu.fenceSync(gpu.SYNC_GPU_COMMANDS_COMPLETE,0);
      linked=true;
    });
  }finally{
    gl.setRenderTarget(previous);
  }

  function draw(){
    if(!linked || !draws.length)return;
    if(fence){
      if(gpu.clientWaitSync(fence,0,0)===gpu.TIMEOUT_EXPIRED)return;
      gpu.deleteSync(fence);
      fence=null;
    }
    const chapter=draws.shift();
    if(chapter?.parent!==scene)return;
    // Put the test camera in the station. With the live camera the later
    // chapters would be behind the far plane, leaving the fragment path cold.
    view.position.set(0,0,chapter.position.z);
    view.quaternion.identity();
    primeDraw(gl,scene,view,chapter,target);
  }
  function dispose(){
    disposed=true;
    if(fence)gpu.deleteSync(fence);
    draws.length=0;
    target?.dispose();
  }
  return {draw,dispose};
}
