// Measure submitted WebGL frames separately from the animation callbacks.
// Run after "npm run preview" with node benchmark.cjs 5195 [width].
const fs=require("node:fs");
(async()=>{
  const browser=await (await import("./browser.mjs")).launch();
  const port=process.argv[2]||5195, w=Number(process.argv[3]||1280);
  const page=await browser.newPage({viewport:{width:w,height:Math.round(w*9/16)}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,600))});
  try{
    await page.addInitScript(()=>{
      const proto=WebGL2RenderingContext.prototype, clear=proto.clear;
      let marked=false;
      window.draws=[];
      function tick(){marked=false;requestAnimationFrame(tick)}
      tick();
      proto.clear=function(...args){
        if(!marked && this.canvas?.closest?.(".journey-canvas")){
          marked=true;
          window.draws.push(performance.now());
        }
        return clear.apply(this,args);
      };
    });
    await page.goto("http://127.0.0.1:"+port+"/");
    await page.waitForSelector(".journey-canvas canvas[data-ready]");
    await page.waitForFunction(()=>!document.documentElement.dataset.loader&&typeof window.__snapPoints==="function");
    const gpu=await page.evaluate(()=>{
      const gl=document.querySelector(".journey-canvas canvas").getContext("webgl2");
      const ext=gl.getExtension("WEBGL_debug_renderer_info");
      return [gl.getParameter(gl.VERSION),ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),gl.drawingBufferWidth,gl.drawingBufferHeight]
    });
    console.log(gpu);
    await page.waitForTimeout(1800);
    await page.mouse.move(470,350);await page.mouse.down();
    const stops=["hero","work:0","work:7","exp:0","exp:2","skills","about","contact"];
    if(process.env.REVERSE)stops.push(...stops.slice(0,-1).reverse());
    const rows=[];
    for(let i=1;i<stops.length;i++){
      const result=await page.evaluate(async([from,to])=>{
        const at=id=>window.__snapPoints().find(a=>a.id===id).y;
        const a=at(from),z=at(to),frame=()=>new Promise(requestAnimationFrame);
        let start=await frame(),last=start;
        window.draws=[];
        const raf=[];
        while(last-start<3050){
          const f=Math.min(1,(last-start)/2200);
          scrollTo({top:a+(z-a)*f*f*(3-2*f),behavior:"instant"});
          const now=await frame();raf.push(now-last);last=now;
        }
        const times=window.draws.slice(1).map((x,j)=>x-window.draws[j]).sort((a,b)=>a-b);
        const rank=q=>+times[Math.floor(times.length*q)]?.toFixed(1);
        return {from,to,submitted:Math.round(window.draws.length*1000/(last-start)),median:rank(.5),p95:rank(.95),max:rank(.999),over50:times.filter(x=>x>50).length,rafMax:Math.round(Math.max(...raf))}
      },stops.slice(i-1,i+1));
      rows.push(result);
      console.log(JSON.stringify(result));
      await page.waitForTimeout(600);
    }
    await page.mouse.up();
    fs.mkdirSync("review",{recursive:true});
    fs.writeFileSync("review/bench-"+port+"-"+w+".json",JSON.stringify({gpu,rows,errors},null,2));
    if(errors.length)throw Error(errors.join("\n"));
  }finally{await browser.close()}
})();
