// Optional competing WebGL2 work for pacing.cjs. A separate browser page
// paints a procedural field at 1280 x 720 on each of its own display ticks.
// Keep the queue bounded so an overloaded machine can recover immediately.
module.exports = function runLoad(passes) {
  const canvas=document.createElement('canvas');
  canvas.width=1280;
  canvas.height=720;
  document.body.style.margin="0";
  document.body.append(canvas);
  const gl=canvas.getContext("webgl2",{alpha:false,depth:false,antialias:false});
  if(!gl)throw new Error("No WebGL2 context for competing workload");
  const program=gl.createProgram();
  function attach(kind,src){
    const s=gl.createShader(kind);
    gl.shaderSource(s,src);
    gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(program,s);
    gl.deleteShader(s);
  }
  attach(gl.VERTEX_SHADER,`#version 300 es
    void main(){
      vec2 xy=vec2(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0);
      gl_Position=vec4(xy,0,1);
    }`);
  attach(gl.FRAGMENT_SHADER,`#version 300 es
    precision highp float;
    uniform float tick;
    out vec4 pixel;
    void main(){
      vec2 p=gl_FragCoord.xy/720.;
      for(int i=0;i<6;i++)p+=sin(p.yx*float(i+1)+tick)*.16;
      pixel=vec4(.025+.025*cos(vec3(p,p.x+p.y)*6.0),1.);
    }`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const tick=gl.getUniformLocation(program,"tick");
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE,gl.ONE);
  const times=[],pending=[];
  let raf;
  function render(t){
    while(pending.length && gl.clientWaitSync(pending[0],0,0)!==gl.TIMEOUT_EXPIRED)
      gl.deleteSync(pending.shift());
    if(pending.length<3){
      gl.clear(gl.COLOR_BUFFER_BIT);
      for(let i=0;i<passes;i++){
        gl.uniform1f(tick,t*.0003+i*.3);
        gl.drawArrays(gl.TRIANGLES,0,3);
      }
      pending.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0));
      times.push(performance.timeOrigin+t);
    }
    raf=requestAnimationFrame(render);
  }
  raf=requestAnimationFrame(render);
  window.stopLoad=()=>{
    cancelAnimationFrame(raf);
    for(const sync of pending)gl.deleteSync(sync);
    gl.deleteProgram(program);
    return {passes,times,error:gl.getError(),lost:gl.isContextLost()};
  };
};
