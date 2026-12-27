// Production test. Collect real GL submissions separately from rAF callbacks,
// plus timings for CPU work, resource uploads and GPU queue backpressure.
const fs=require("node:fs");
const assert=require("node:assert/strict");
const load=Number(process.env.GPU_LOAD||0);
assert(Number.isInteger(load) && load>=0 && load<=24,"GPU_LOAD must be between 0 and 24");
const controlled=process.env.CONTROLLED==="1";
const out=controlled ? "review/controlled" : process.env.REVIEWS ? "review/reversal" : load ? "review/gpu" : "review/pacing";
fs.mkdirSync(out,{recursive:true});
const [tag="run",width="1920",port="5195"]=process.argv.slice(2);
const w=Number(width),mobile=w<=900,h=mobile?844:Math.round(w*9/16);
const continuous=Number(process.env.CONTINUOUS||0);
const wheel=!!process.env.WHEEL;
const cycles=Number(process.env.CYCLES||1);
assert(Number.isInteger(cycles)&&cycles>=1&&cycles<=100);
const reverse=!!process.env.CONTACT && continuous>0;
if(reverse)assert(!process.env.FORWARD,"Contact cycles need both directions");
const stops=process.env.CONTACT ? ["about","contact"] : process.env.FIRST?["hero","work:0"]:process.env.DETAIL?["hero",...Array.from({length:8},(_,i)=>"work:"+i),"exp:0","exp:1","exp:2","skills","about","contact"]:["hero","work:0","work:7","exp:0","exp:2","skills","about","contact"];
if(!process.env.FORWARD)stops.push(...stops.slice(0,-1).reverse());
const flushStudy=Number(process.env.FLUSH_STUDY||0);
assert([0,1,2].includes(flushStudy));
if(flushStudy)assert(controlled&&reverse&&!mobile&&!wheel&&cycles%4===0);
const detail=process.env.STALL_DETAIL==="1";
const loadProbe=({timers,mobile,wheel,controlled,flushStudy,continuous,detail})=>{
  const queue=[];
  let index=0,ext,query;
  function startQuery(gl,pass){
    if(query)gl.endQuery(ext.TIME_ELAPSED_EXT);
    query=null;
    if(!pass)return;
    query=gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
    queue.push({query,pass,frame:current});
  }
  function results(gl){
    if(controlled && gl.getParameter(ext.GPU_DISJOINT_EXT)){
      for(const item of queue) gl.deleteQuery(item.query);
      queue.length=0;
      return;
    }
    while(queue.length&&gl.getQueryParameter(queue[0].query,gl.QUERY_RESULT_AVAILABLE)){
      const {query,pass,frame}=queue.shift();
      frame[pass]=(frame[pass]??0)+gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6;
      gl.deleteQuery(query);
    }
  }
  const frames=[],long=[];
  // Diagnostic only. Age at first successful poll includes the delay
  // until the next browser callback and is an upper bound, not GPU time.
  const submittedAt=timers||flushStudy ? new WeakMap() : null;
  const clock=()=>performance.now();
  const raf=window.requestAnimationFrame.bind(window);
  const proto=WebGL2RenderingContext.prototype;
  let main=null,last,current,contact,about,copy,photo;
  if(timers && controlled){
    // Diagnostic-only program tracking. No synchronous state reads.
    if(wheel){
      const slots=new WeakSet(),location=proto.getUniformLocation,write=proto.uniform1f;
      proto.getUniformLocation=function(program,name){
        const slot=location.call(this,program,name);
        if(name==="shutter" && slot)slots.add(slot);
        return slot;
      };
      proto.uniform1f=function(slot,value){
        if(this===main && current && slots.has(slot))current.shutter=value;
        return write.call(this,slot,value);
      };
    }
    const shaders=new WeakSet(),programs=new WeakSet();
    const source=proto.shaderSource,attach=proto.attachShader,use=proto.useProgram;
    proto.shaderSource=function(shader,text){
      if(text.includes("#define OPEN_SHUTTER 1"))shaders.add(shader);
      return source.call(this,shader,text);
    };
    proto.attachShader=function(program,shader){
      if(shaders.has(shader))programs.add(program);
      return attach.call(this,program,shader);
    };
    proto.useProgram=function(program){
      if(this===main&&current&&programs.has(program))current.openShutter=true;
      return use.call(this,program);
    };
  }
  if(flushStudy){
    // Isolate only the explicit flush after the application fence. Leave
    // all rendering, uploads, other contexts and the competing page alone.
    const issue=proto.flush;
    proto.flush=function(){
      if(this===main && current?.end && current.mode){
        const t=clock();
        if(current.mode==="explicit")issue.call(this);
        current.flushMs=clock()-t;
        return;
      }
      return issue.call(this);
    };
  }
  function tick(ts){
    current={time:clock(),ts,cpu:0,draws:0,upload:0,shaders:0,blocked:0};
    if(flushStudy && window.studyStart!==undefined){
      const trip=Math.ceil((ts-window.studyStart)/(2000*continuous))-1;
      const outside=trip%4===0||trip%4===3;
      current.mode=outside===(flushStudy===1)?"explicit":"browser";
    }
    if(wheel)current.y=window.scrollY;
    // The camera writes these inline cues when it arrives at each scene.
    // Read inline values only, so measuring does not force layout.
    if(main){
      contact??=document.getElementById("contact");
      about??=document.getElementById("about");
      copy??=contact?.querySelector(".journey-contact");
      photo??=about?.querySelector(".portrait-frame");
      // Rejected frames have no fence to sample. Record their final
      // visual cue values before the following camera update instead.
      const previous=frames.at(-1);
      if(controlled && previous?.blocked && !previous.end && copy && photo){
        previous.afterPortrait=Number(photo.style.opacity||0);
        previous.afterContact=Number(copy.style.opacity||0);
      }
      current.contact=Number(copy?.style.opacity||contact?.style.getPropertyValue("--contact-reveal")||0);
      current.portrait=Number(photo?.style.opacity||about?.style.getPropertyValue("--photo-reveal")||0);
    }
    frames.push(current);
    raf(tick);
  }
  raf(tick);
  window.requestAnimationFrame=fn=>raf(ts=>{
    const now=clock();
    try{return fn(ts)}finally{if(current)current.cpu+=clock()-now}
  });
  if(PerformanceObserver.supportedEntryTypes.includes("long-animation-frame"))
    new PerformanceObserver(list=>{
      for(const x of list.getEntries())long.push({t:x.startTime,d:x.duration,layout:x.styleAndLayoutStart,
        tasks:x.scripts.map(s=>[s.sourceURL.split("/").pop(),s.sourceFunctionName,s.duration,s.forcedStyleAndLayoutDuration])});
    }).observe({type:"long-animation-frame",buffered:true});
  for(const key of ["clear","fenceSync","clientWaitSync","drawArrays","drawElements","drawArraysInstanced","drawElementsInstanced","texImage2D","texSubImage2D","compressedTexSubImage2D","shaderSource","bufferData"]){
    const original=proto[key];
    proto[key]=function(...args){
      if(!main&&key==="clear"&&this.canvas?.closest?.(".journey-canvas"))main=this;
      if(!current||this!==main)return original.apply(this,args);
      if(key==="clear" && mobile && !current.begin){
        // Direct rendering uses a single scene pass without HDR fences.
        current.end=clock();current.gap=current.end-(last||current.end);last=current.end;
      }
      if(key==="clear"){
        if(!current.begin){
          current.begin=clock();
          if(timers)ext??=this.getExtension("EXT_disjoint_timer_query_webgl2");
          if(ext && !mobile && performance.getEntriesByName("journey-start").length && !(index++%(controlled?8:32))){
            results(this);
            current.pass=1;
            startQuery(this,"opaque");
          }
        }else if(current.pass){
          startQuery(this,++current.pass===2?"glow":"film");
        }
      }
      if(key==="fenceSync"&&query)startQuery(this,null);
      if(key==="shaderSource"){
        current.shaders++;
        (current.programs??=[]).push([args[1].match(/#define SHADER_TYPE (.*)/)?.[1],args[1].slice(-155)]);
      }
      if(key.startsWith("draw")){
        if(query && key==="drawArrays" && args[2]===3 && current.draws>1)
          startQuery(this,++current.pass===2?"glow":"film");
        // Each of the complementary sky draws has 32 x 16 x 6 vertices.
        const sky=query && key==="drawArrays" && args[2]===3072;
        if(sky && !current.skyTiles)startQuery(this,"sky");
        current.draws++;
        const fog=query && key==="drawElementsInstanced" && args[1]===72 && (args[4]===11 || args[4]===6);
        if(fog)startQuery(this,"fog");
        const r=original.apply(this,args);
        if(fog)startQuery(this,"panels");
        if(sky){
          current.skyTiles=(current.skyTiles||0)+1;
          if(current.skyTiles===2)startQuery(this,"rest");
        }
        return r;
      }
      const start=clock(),res=original.apply(this,args);
      if(key==="fenceSync"){
        current.end=clock();current.gap=current.end-(last||current.end);last=current.end;
        if(submittedAt && res)submittedAt.set(res,current.end);
        // Capture this submission's cues, after the camera writes them.
        if(controlled){
          current.contact=Number(copy?.style.opacity||0);
          current.portrait=Number(photo?.style.opacity||0);
        }
      }
      if(key==="clientWaitSync"&&res===this.TIMEOUT_EXPIRED)current.blocked++;
      if(submittedAt && key==="clientWaitSync" && (res===this.ALREADY_SIGNALED||res===this.CONDITION_SATISFIED)){
        const issued=submittedAt.get(args[0]);
        if(issued!==undefined)(current.retiredMs??=[]).push(clock()-issued);
      }
      if(key.endsWith("2D")||key==="bufferData")current.upload+=clock()-start;
      return res;
    }
  }
  if(detail){
    // Diagnostic runs only. Bound slow WebGL calls separately from JS
    // segments and time during which no animation callback was dispatched.
    let prev=0,prevFrame,prevKey;
    const wrapped=new Set();
    for(let p=proto;p&&p!==Object.prototype;p=Object.getPrototypeOf(p)){
      for(const key of Object.getOwnPropertyNames(p)){
        const method=Object.getOwnPropertyDescriptor(p,key)?.value;
        if(key==="constructor"||typeof method!=="function"||wrapped.has(key))continue;
        wrapped.add(key);
        proto[key]=function(...args){
          if(!main||this!==main||!current)return method.apply(this,args);
          const start=clock();
          if(current===prevFrame && start-prev>=4)
            (current.delays??=[]).push([prevKey+".."+key,prev,start-prev,current.draws]);
          const r=method.apply(this,args);
          prev=clock();prevFrame=current;prevKey=key;
          if(prev-start>=4)(current.delays??=[]).push([key,start,prev-start,current.draws]);
          return r;
        };
      }
    }
  }
  window.profile=()=>({frames,long,origin:performance.timeOrigin});
};
(async()=>{
  const b=await (await import("./browser.mjs")).launch();
  try{
    const competitor=load ? await b.newPage({viewport:{width:1280,height:720}}) : null;
    if(competitor)await competitor.evaluate(require("./gpu-load.cjs"),load);
    const page=await b.newPage({viewport:{width:w,height:h},hasTouch:mobile});
    const errors=[];
    page.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,500))});
    page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(loadProbe,{timers:!!process.env.TIMERS,mobile,wheel,controlled,flushStudy,continuous,detail});
    if(wheel && controlled && process.env.TIMERS){
      await require('./review/controlled/spin-input.cjs')(page);
    }
    await page.goto("http://127.0.0.1:"+port+"/");
    if(controlled && process.env.ORBIT_LAYOUT==="1"){
      await page.addStyleTag({content:"#about h2.is-asm,#contact h2.is-asm{contain:layout}"});
    }
    await page.waitForSelector(".journey-canvas canvas[data-ready]");
    await page.waitForFunction(()=>!document.documentElement.dataset.loader&&!!window.__snapPoints);
    const gpu=await page.evaluate(()=>{
      const canvas=document.querySelector(".journey-canvas canvas[data-ready]");
      const gl=canvas.getContext("webgl2");
      if(!(gl instanceof WebGL2RenderingContext) || gl.isContextLost())throw Error("Expected an active WebGL 2 journey");
      const ext=gl.getExtension("WEBGL_debug_renderer_info");
      return {engine:canvas.dataset.engine,version:gl.getParameter(gl.VERSION),glsl:gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
        device:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,timer:!!gl.getExtension("EXT_disjoint_timer_query_webgl2")}
    });
    console.log(gpu);
    assert.equal(gpu.width,w);
    assert.equal(gpu.height,h);
    await page.waitForTimeout(2600);
    await page.mouse.move(w*.34,h*.45);
    if(!wheel)await page.mouse.down();
    if(process.env.CONTACT){
      await page.evaluate(()=>scrollTo({top:window.__snapPoints().find(i=>i.id==="about").y,behavior:"instant"}));
      await page.waitForTimeout(3200);
    }
    const trace=[];
    if(controlled){
      const cdp=await b.newBrowserCDPSession();
      const {processInfo}=await cdp.send("SystemInfo.getProcessInfo");
      await cdp.detach();
      const pages=b.contexts().flatMap(c=>c.pages());
      gpu.browser=b.version();
      gpu.processes=processInfo.map(p=>p.id);
      gpu.sitePages=pages.filter(p=>p.url()===page.url()).length;
      assert.equal(gpu.sitePages,1);
      assert.equal(pages.length,1+Number(!!load));
      gpu.build=await page.evaluate(()=>performance.getEntriesByType('resource').find(e=>e.name.includes('/JourneyScene-'))?.name.split('/').pop());
      gpu.timers=!!process.env.TIMERS;
      if(flushStudy)gpu.flushStudy=flushStudy;
    }
    const session=process.env.TRACE || detail ? await page.context().newCDPSession(page) : null;
    const beats=[];
    const sampler=detail?setInterval(()=>beats.push(performance.timeOrigin+performance.now()),8):null;
    sampler?.unref();
    if(session){
      session.on("Tracing.dataCollected",x=>trace.push(...x.value));
      const categories=process.env.GPU_TRACE
        ? "blink.user_timing,gpu,disabled-by-default-gpu.service,disabled-by-default-gpu.device,disabled-by-default-gpu.debug,disabled-by-default-gpu.decoder,disabled-by-default-gpu.dawn"
        : "devtools.timeline,blink.user_timing,v8,gpu,cc,blink,renderer.scheduler";
      await session.send("Tracing.start",{categories:detail?"blink.user_timing,devtools.timeline,v8,disabled-by-default-v8.gc":categories});
      await page.waitForTimeout(300);
    }
    const rows=[];
    // Keep one browser animation loop alive for the entire sweep. Never
    // pause, snap at chapter boundaries, or wait on the Node process.
    const run=async({stops,continuous,wheelRange,reversals,flushStudy})=>{
      const points=window.__snapPoints();
      const at=id=>points.find(x=>x.id===id).y;
      const frame=()=>new Promise(requestAnimationFrame);
      const first=await frame();
      const measure=(from,to,start,last)=>{
        const {frames}=window.profile();
        const active=frames.filter(f=>f.ts>start&&f.ts<=last),rendered=active.filter(f=>f.end);
        const rank=(l,q)=>+(l.sort((x,y)=>x-y)[Math.floor(q*(l.length-1))]||0).toFixed(1);
        const gaps=rendered.map(r=>r.gap);
        return {from,to,fps:+(1000*rendered.length/(last-start)).toFixed(1),
          skips:active.length-rendered.length,late:gaps.filter(t=>t>25).length,
          p95:rank(gaps,.95),max:rank(gaps,1),cpu95:rank(active.map(r=>r.cpu),.95),
          cpuMax:rank(active.map(r=>r.cpu),1),drawMax:Math.max(...active.map(r=>r.draws)),
          uploads:rank(active.map(r=>r.upload),1),shaders:active.reduce((s,r)=>s+r.shaders,0),start,last};
      };
      if(wheelRange)return [measure(...wheelRange)];
      let last=first;
      if(flushStudy)window.studyStart=first;
      performance.mark("journey-start");
      if(reversals){
        // Simulate successive quick flicks without resting at either end.
        // Use elapsed time so a missed frame cannot slow the workload.
        const a=at("about"),z=at("contact"),ms=continuous*1000;
        const legs=[];
        for(;;){
          const t=Math.min(2*reversals,(last-first)/ms);
          scrollTo({top:a+(z-a)*(.5-.5*Math.cos(t*Math.PI)),behavior:"instant"});
          last=await frame();
          if(t>=2*reversals)break;
        }
        // Keep the motion independent of statistics collection. A late
        // callback must not move the boundary into the following leg.
        for(let i=0;i<2*reversals;i++){
          const forward=i%2===0;
          legs.push(measure(forward?"about":"contact",forward?"contact":"about",first+i*ms,first+(i+1)*ms));
        }
        return legs;
      }
      if(!continuous){
        const a=at(stops[0]),z=at(stops[1]);
        while(last-first<3050){
          const f=Math.min(1,(last-first)/2200);
          scrollTo({top:a+(z-a)*f*f*(3-2*f),behavior:"instant"});
          last=await frame();
        }
        return [measure(stops[0],stops[1],first,last)];
      }
      const duration=continuous*1000;
      const end=at("contact"),total=stops.at(-1)==="hero" ? 2 : 1;
      const boundaries=stops.map((s,i)=>i<=stops.indexOf("contact")?at(s)/end:2-at(s)/end);
      const result=[];
      let leg=1,prev=first;
      for(;;){
        const t=Math.min(total,(last-first)/duration);
        scrollTo({top:end*(1-Math.abs(1-t)),behavior:"instant"});
        last=await frame();
        if(t>=boundaries[leg]){
          result.push(measure(stops[leg-1],stops[leg],prev,last));
          prev=last;
          if(++leg===stops.length)break;
        }
      }
      return result;
    };
    const routes=continuous?[stops]:stops.slice(1).map((_,i)=>stops.slice(i,i+2));
    if(wheel){
      // Drive Chromium's actual wheel input, through Lenis, without a
      // held pointer or a scripted scrollbar. Include inertial settling.
      const [begin,end]=await page.evaluate(local=>{
        if(!local)return [0,document.documentElement.scrollHeight-innerHeight];
        const points=window.__snapPoints();
        return ["about","contact"].map(id=>points.find(pt=>pt.id===id).y);
      },reverse);
      const steps=Math.ceil((end-begin)/(120*.9));
      const duration=1000*(continuous||14);
      // The scripted route sets this inside run(). Wheel measurements
      // bypass it, so start the diagnostic queries before the first event.
      if(process.env.TIMERS)await page.evaluate(()=>performance.mark('journey-start'));
      const tick=()=>page.evaluate(()=>new Promise(requestAnimationFrame));
      let start=await tick();
      const order=reverse?Array.from({length:cycles*2},(_,i)=>i%2?-1:1):process.env.FORWARD?[1]:[1,-1];
      const source=reverse?"about":"hero";
      for(const sign of order){
        const target=sign===1 ? end : begin;
        const origin=performance.now();
        for(let i=0;i<steps;i++){
          const wait=origin+i*duration/steps-performance.now();
          if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
          // Adjust the last partial detent to return to the same anchor.
          const delta=reverse && i===steps-1?(end-begin)/.9-i*120:120;
          await page.mouse.wheel(0,sign*delta);
        }
        await page.waitForFunction(y=>Math.abs(scrollY-y)<2,target,{timeout:4500});
        const last=await tick();
        const wheelRange=[sign===1?source:"contact",sign===1?"contact":source,start,last];
        const [result]=await page.evaluate(run,{stops,wheelRange});
        rows.push(result);
        console.log("wheel",steps,"events",Object.values(result).slice(0,-2).join(" "));
        start=last;
      }
    }else for(const route of routes){
      const results=await page.evaluate(run,{stops:route,continuous,reversals:reverse?cycles:0,flushStudy});
      rows.push(...results);
      for(const row of results)console.log(Object.values(row).slice(0,-2).join(" "));
      if(!continuous)await page.waitForTimeout(600);
    }
    if(sampler)clearInterval(sampler);
    if(!wheel)await page.mouse.up();
    if(session){
      const done=new Promise(resolve=>session.once("Tracing.tracingComplete",resolve));
      await session.send("Tracing.end");
      await done;
      fs.writeFileSync(out+"/"+tag+".trace.json",JSON.stringify(trace));
    }
    if(process.env.TIMERS)await page.waitForTimeout(1000);
    const stats=await page.evaluate(()=>window.profile());
    if(wheel && controlled && process.env.TIMERS)stats.input=await page.evaluate(()=>window.spinInputs);
    if(detail)stats.beats=beats;
    const pressure=competitor ? await competitor.evaluate(()=>window.stopLoad()) : null;
    if(pressure){
      const first=stats.origin+rows[0].start,last=stats.origin+rows.at(-1).last;
      pressure.count=pressure.times.filter(t=>t>first&&t<=last).length;
      pressure.fps=pressure.count*1000/(last-first);
      console.log("Additional GPU load",load,"passes/frame at",pressure.fps.toFixed(2),"FPS");
      assert(!pressure.lost && pressure.count>0 && pressure.error===0);
    }
    fs.writeFileSync(out+"/"+tag+".json",JSON.stringify({gpu,errors,rows,pressure,continuous,cycles,wheel,...stats}));
    if(process.env.TIMERS){
      for(const row of rows){
        const f=stats.frames.filter(t=>t.ts>row.start&&t.ts<=row.last&&t.film>0);
        const avg=name=>+(f.reduce((s,t)=>s+(t[name]||0),0)/f.length).toFixed(2);
        console.log(row.from,row.to,f.length,["opaque","sky","rest","fog","panels","glow","film"].map(avg));
      }
    }
    const active=stats.frames.filter(f=>rows.some(r=>f.ts>r.start&&f.ts<=r.last));
    const rendered=active.filter(f=>f.end);
    const elapsed=rows.reduce((t,r)=>t+r.last-r.start,0);
    const gaps=rendered.map(f=>f.gap).sort((a,b)=>a-b);
    console.log("Submitted FPS",(1000*rendered.length/elapsed).toFixed(2),"frames",rendered.length,
      "p95",gaps[Math.floor(.95*(gaps.length-1))]?.toFixed(1),"ms","skips",active.length-rendered.length,
      "gaps >25 ms",gaps.filter(d=>d>25).length,"max",gaps.at(-1)?.toFixed(1));
    if((wheel || continuous && !process.env.FORWARD) && !process.env.FIRST && !process.env.CONTACT){
      const contact=Math.max(...rendered.map(f=>f.contact||0));
      const portrait=Math.max(...rendered.map(f=>f.portrait||0));
      console.log("Peak camera cues",{contact,portrait});
      if(wheel || continuous>=9){
        assert.ok(contact>0 && portrait>.9,"Missed the last scenes during the sweep");
      }
    }
    if(reverse){
      const peaks=[];
      for(let i=0;i<rows.length;i+=2){
        const trip=rendered.filter(f=>f.ts>rows[i].start && f.ts<=rows[i+1].last);
        const peak=Math.max(...trip.map(f=>f.contact||0));
        const back=trip.at(-1)?.portrait||0;
        peaks.push([peak,back]);
      }
      console.log("Reversals",peaks.length,"min contact",Math.min(...peaks.map(p=>p[0])),"min return",Math.min(...peaks.map(p=>p[1])));
      assert.ok(peaks.every(([peak,back])=>peak>0 && back>.8),"Missed a camera cue");
    }
    assert.ok(rendered.length>0,"No GL frames submitted");
    assert.deepEqual(errors,[]);
  }finally{await b.close()}
})();
