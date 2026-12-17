const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try {
  fs.mkdirSync('review',{recursive:true});
  for (const width of process.argv.slice(2).map(Number)) {
   const phone=width<550;
   const height=phone?844:width<900?675:755;
   const p=await browser.newPage({viewport:{width,height},hasTouch:phone,reducedMotion:process.env.CALM?'reduce':'no-preference'});
   const errors=[];
   p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
   p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,1400))}});
   await p.goto('http://127.0.0.1:5186/');
   await p.waitForSelector('canvas[data-ready]');
   await p.waitForFunction(()=>!document.documentElement.dataset.loader);
   const snap=async n=>p.screenshot({path:'review/orbit-'+width+'-'+n+'.jpg',quality:95});
   await p.waitForTimeout(2200);
   await snap('opening');
   assert.equal(errors.length,0);
   const x=width*.78, y=height*.83;
   const target = await p.evaluate(([x,y])=>document.elementFromPoint(x,y).className,[x,y]);
   console.log(width,target);
   assert.equal(target,'earth-drag');
   await p.waitForTimeout(3350);
   await snap('moving');
   const touch=phone?await p.context().newCDPSession(p):null;
   const gesture=(type,x,y)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
   if(phone){
    await gesture('touchStart',x,y);
    for(let i=1;i<=8;i++)await gesture('touchMove',x-width*.54*i/8,y);
    await gesture('touchEnd');
   }else{
    await p.mouse.move(x,y);
    await p.mouse.down();
    await p.mouse.move(.24*width,y,{steps:12});
    await p.mouse.up();
   }
   await p.waitForTimeout(850);
   await snap('dragged');
   assert.equal(await p.evaluate(()=>scrollY),0);
   if(phone){
    await gesture('touchStart',x,y);
    for(let i=1;i<=7;i++)await gesture('touchMove',x,y-height*.55*i/7);
    await gesture('touchEnd');
    await p.waitForFunction(()=>scrollY>50);
   }else{
    await p.getByRole('link',{name:'Explore work'}).click({timeout:5000});
    await p.waitForFunction(()=>scrollY>50);
   }
   console.log(width,'scroll OK');
   assert.equal(errors.length,0);
   await p.close();
  }
 } finally { await browser.close() }
})()
