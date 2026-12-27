const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
  fs.mkdirSync('review',{recursive:true});
  const b=await (await import('./browser.mjs')).launch();
  try {
    const p=await b.newPage({viewport:{width:1120,height:680}});
    const errors=[];
    p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,250))});
    for(const port of process.argv.slice(2)){
      await p.goto('http://127.0.0.1:'+port+'/');
      await p.waitForSelector('canvas[data-ready]');
      await p.waitForFunction(()=>!document.documentElement.dataset.loader);
      await p.waitForTimeout(2400);
      await p.mouse.move(470,350);await p.mouse.down();
      console.log(port,await p.evaluate(()=>[navigator.hardwareConcurrency,navigator.deviceMemory,window.__snapPoints().map(p=>p.id)]));
      for(const [name,from,to] of [['earth','hero','work:0'],['work','work:0','work:7'],['career','work:7','exp:0'],['model','exp:0','exp:2'],['skills','exp:2','skills'],['portrait','skills','about'],['relay','about','contact']]){
        const stats=await p.evaluate(async([from,to])=>{
          const at=id=>window.__snapPoints().find(p=>p.id===id).y;
          const a=at(from),z=at(to), timings=[];
          const frame=()=>new Promise(requestAnimationFrame);
          let start=await frame(),last=start;
          while(last-start<3050){
            const f=Math.min(1,(last-start)/2200);
            window.scrollTo({top:a+(z-a)*f*f*(3-2*f),behavior:'instant'});
            const now=await frame();timings.push(now-last);last=now;
          }
          timings.sort((a,b)=>a-b);
          return {fps:Math.round(1000*timings.length/(last-start)),median:Math.round(timings[Math.floor(timings.length*.5)]),p95:Math.round(timings[Math.floor(timings.length*.95)])}
        },[from,to]);
        console.log(port,name,stats);
        await p.waitForTimeout(850);
        await p.screenshot({path:'review/'+port+'-'+name+'.jpg',quality:90});
      }
      await p.mouse.up();
      assert.deepEqual(errors,[]);
    }
  }finally{await b.close()}
})();
