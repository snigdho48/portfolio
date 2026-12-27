const fs = require('node:fs');
const ts = require('typescript');
const assert = require('node:assert/strict');
const build=ts.transpileModule(fs.readFileSync('src/journey/motion.ts','utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
});
const {displayInterval,follow,followCamera,trackCamera}=new Function('exports',build.outputText+';return exports')({});

// Standalone stalls and the first frame after resuming must stay gentle.
{
  const stalled={current:false};
  for(const dt of [1/120,1/60,1/30,.08,.125,.2,.239]){
    assert.equal(displayInterval(dt,stalled),dt);
  }
  for(const dt of [0,-1,NaN,.24,1.016,30]){
    assert.equal(displayInterval(dt,stalled),1/60);
    assert.equal(displayInterval(1/60,stalled),1/60);
  }
}

// The embedded browser clock repeatedly took ~1016 ms per tick. Count
// callbacks to each reveal with held input, independently of render FPS.
for(const [from,to] of [[.8,1],[1,.8]]){
  const stalled={current:false}, velocity={current:0};
  let position=from, ticks=0;
  while(Math.abs(position-to)>.005 && ticks<100){
    const previous=position;
    const dt=displayInterval(1.016,stalled);
    position=trackCamera(position,ticks===0?from:to,to,velocity,dt);
    ticks++;
    assert(Math.abs(position-previous)<=.48*.125+1e-6);
    assert(Math.abs(position-to)<=Math.abs(previous-to));
  }
  console.log('Repeated slow callbacks',{from,to,ticks,position});
  assert(ticks<=7,'camera still treating repeated stalls as tab resumes');
  stalled.current=false; // visibility changed
  assert.equal(displayInterval(5,stalled),1/60);
}

// Compare a full 60 Hz reference with periodic late samples on the actual
// About–Contact reversal. The route is a cosine with a .82 s half-period.
for (const steps of [[1],[1,1,3,1,4,1],[4,3,5,4],[6,5,4,3]]) {
  let at=0, i=0, pos=.8, ref=.8, maxError=0;
  const v={current:0}, rv={current:0};
  const target=frame=>.9-.1*Math.cos(Math.PI*frame/(.82*60));
  while (at<780) {
    const n=steps[i++%steps.length];
    for(let j=1;j<=n;j++)ref=followCamera(ref,target(at+j),rv,1/60);
    pos=trackCamera(pos,target(at),target(at+n),v,n/60);
    maxError=Math.max(maxError,Math.abs(pos-ref));
    at+=n;
  }
  console.log('Camera samples',steps,'maximum error',maxError);
  assert(maxError<(steps.length===1?1e-10:.002));
}
for(const [target,rate,limit] of [[.2,14,.132],[1,17,4.8],[.37,18,.75]]){
  const samples=[];
  for(const hz of [30,60,120]){
    const vel={current:0}, s=[];
    let pos=0;
    for(let i=0;i<4*hz;i++){
      const last=pos, goal=i<hz/2?target:0;
      pos=follow(pos,goal,vel,1/hz,rate,limit);
      assert(Math.abs(pos-last)<=limit/hz+.000001);
      assert(pos>=-1e-6 && pos<=target+1e-6);
      if((i+1)%(hz/30)===0)s.push(pos);
    }
    assert.equal(pos,0);
    samples.push(s);
  }
  const error=Math.max(...samples.flatMap(s=>s.map((p,i)=>Math.abs(samples[0][i]-p))));
  assert(error<.000001);
  console.log('30/60/120 Hz reversal', {target, error});
}

for(const [target,rate,limit] of [[.2,14,.132],[1,17,4.8],[.37,18,.75]]){
  const v={current:0};
  let p=0;
  for(const dt of [1/60,1/90,.038,.086,.25,2,0,1/144,1/120,1/60]){
    const previous=p;
    p=follow(p,target,v,dt,rate,limit);
    assert(Number.isFinite(p) && Math.abs(p-previous)<=limit*Math.min(.125,dt)+1e-6);
  }
  for(let i=0;i<300;i++)p=follow(p,0,v,1/60,rate,limit);
  assert.equal(p,0);
  assert.equal(v.current,0);
}
console.log("Delayed frames and resuming after a pause passed");

// The desktop journey spans 15.6 viewports including both pinned sections.
// Reverse without a pause. The lens must still reach the satellite and
// approach Home, even with no time to settle at the ends.
for(const seconds of [18,9]){
  for(const hz of [30,60,120]){
    const v={current:0};
    let pos=0,peak=0,lag=0;
    const clamp=x=>Math.max(0,Math.min(1,x));
    for(let i=1;i<=seconds*hz*2;i++){
      const y=15.6*(1-Math.abs(1-i/(seconds*hz)));
      const target=.2*(clamp(y)+clamp(y-7.4)+clamp((y-12.348)/1.252)+clamp(y-13.6)+clamp(y-14.6));
      const previous=pos;
      pos=followCamera(pos,target,v,1/hz);
      peak=Math.max(peak,pos);
      lag=Math.max(lag,Math.abs(pos-target));
      assert(Math.abs(pos-previous)<=.48/hz+1e-6);
    }
    console.log('Continuous round trip',{seconds,hz,peak,lag});
    assert(peak>.978 && lag<.04 && pos<.04);
    for(let i=0;i<hz;i++)pos=followCamera(pos,0,v,1/hz);
    assert.equal(pos,0);
    assert.equal(v.current,0);
  }
}
