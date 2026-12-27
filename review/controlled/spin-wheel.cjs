// Exercise the same fractional target accumulation used by Lenis.
const fs=require('node:fs'),ts=require('typescript'),assert=require('node:assert/strict');
const js=ts.transpileModule(fs.readFileSync('src/journey/stationWheel.ts','utf8'),
 {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const {createStationWheel}=new Function('exports',js+';return exports')({});
for(const h of [570,640,755,844,900,1080,1440,2160]){
 const pts=[0,1.25*h,1.25*h,2.25*h,2.25*h,3.25*h];
 for(const [start,sign] of [[pts[1],1],[pts[3],1],[pts[3],-1]]){
  for(const count of [1,3,10,200,500]){
    let y=start;
    const wheel=createStationWheel();
    for(let i=0;i<count;i++){
      const next=y+wheel(y,sign*h/count,i*275/count,...pts);
      assert(sign*(next-y)>=-1e-6&&sign*(next-start)<=h+.001);
      y=next;
    }
    assert(Math.abs(y-start-sign*h)<.0001);
  }
 }
 const wheel=createStationWheel();
 let y=wheel(0,3*h,0,...pts);
 assert.equal(y,pts[1]);
 for(let i=1;i<10;i++)assert.equal(wheel(y,h,i*90,...pts),0);
 assert(wheel(y,h,970,...pts)>0,'Held wheel stays usable');
 const turn=createStationWheel();
 const destination=pts[5]+turn(pts[5],-3*h,0,...pts);
 assert.equal(destination,pts[3]);
 assert(turn(destination,108,16,...pts)>0,'Immediate reversal');
 const fresh=createStationWheel();
 assert.equal(fresh(pts[1],3*h,0,...pts),h);
 assert(fresh(pts[3],108,250,...pts)>0,'New gesture');
 const tall=[0,h,h+150,2*h+150,2*h+550,3*h+550];
 const read=createStationWheel();
 assert.equal(read(tall[3]+40,50,0,...tall),50);
 assert.equal(read(tall[5],-2*h,200,...tall),-h);
 assert.equal(read(tall[1]+60,-30,400,...tall),-30);
}
console.log('Wheel travel, fractional input, overshoot, reversal, sustained input, tall sections and new gestures passed at 8 heights.');
