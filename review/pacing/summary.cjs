// Usage: node review/pacing/summary.cjs before desktop4 phone4
const fs=require("node:fs");
const path=require("node:path");
function percentile(samples,q){
  return [...samples].sort((a,b)=>a-b)[Math.floor(q*(samples.length-1))].toFixed(1);
}
for(const tag of process.argv.slice(2)){
  const {gpu,frames,rows,errors,pressure}=JSON.parse(fs.readFileSync(path.join(__dirname,tag+".json")));
  console.log(tag,gpu.width+"x"+gpu.height,"errors",errors.length);
  if(pressure)console.log("Extra GPU work",pressure.passes,"passes at",pressure.fps.toFixed(2),"FPS");
  for (const [direction,legs] of [["forward",rows.slice(0,rows.findIndex(r=>r.to==="contact")+1)],["all",rows]]){
    if(!legs.length || direction==="forward" && legs.length===rows.length)continue;
    const elapsed=legs.reduce((s,r)=>s+r.last-r.start,0);
    const active=frames.filter(f=>legs.some(r=>f.ts>r.start&&f.ts<=r.last));
    const drawn=active.filter(f=>f.end);
    const gaps=drawn.map(f=>f.gap);
    console.log(direction,(drawn.length*1000/elapsed).toFixed(2),"FPS,",drawn.length,"frames,",
      active.length-drawn.length,"skipped, p95",percentile(gaps,.95),
      "p99",percentile(gaps,.99),"max",percentile(gaps,1),
      "gaps>25",gaps.filter(t=>t>25).length,"cpu95",percentile(active.map(f=>f.cpu),.95),
      "shaders",legs.reduce((s,r)=>s+r.shaders,0));
  }
}
