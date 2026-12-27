const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await (await import('./browser.mjs')).launch();
 const errors=[];
 try{
 fs.mkdirSync('review',{recursive:true});
 for(const width of process.argv.slice(2).map(Number)){
 const p=await browser.newPage({viewport:{width,height:width<800?844:Math.round(width*.59)},hasTouch:width<800 || !!process.env.TOUCH});
 p.on('pageerror',e=>{errors.push(e.message); console.log(e.message)});
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,800))}});
 const snap=async n=>{
 await p.screenshot({path:'review/'+width+'-'+n+'.jpg',quality:93});
 console.log(width,n,await p.evaluate(()=>[Math.round(scrollY),document.body.scrollWidth]));
 };
 await p.goto('http://127.0.0.1:5195/');
 await p.waitForSelector('.journey-canvas canvas[data-ready]');
 await p.waitForFunction(()=>!document.documentElement.dataset.loader);
 await p.waitForTimeout(2200);
 await snap('home');
 assert.equal(await p.evaluate(()=>document.body.scrollWidth),width);
 if(process.env.JUSTHOME){await p.close(); continue}
 const jump=async (id,ratio=1)=>{
 await p.evaluate(([id,ratio])=>window.scrollTo({top:window.__snapPoints().find(a=>a.id===id).y*ratio,behavior:'instant'}),[id,ratio]);
 await p.waitForTimeout(2550);
 };
 if(process.env.FLIGHT){
 for(const ratio of [.27,.44,.53,.7]){
 await jump('work:0',ratio);
 await snap('flight'+ratio);
 }}
 await jump('hero');
 if(width>=800) await p.getByRole("button",{name:"Unmute sound",exact:true}).click();
 await p.locator('.signature-caption a').click();
 await p.waitForTimeout(5000);
 await snap('work');
 if(width>=800) await p.getByRole("button",{name:"Mute sound",exact:true}).click();
 await p.getByLabel('Next project').click({timeout:4500});
 await p.waitForTimeout(1650);
 assert.equal(await p.locator('.work-dot[aria-current=true]').getAttribute('aria-label').then(x=>x.startsWith('02')),true);
 for(const id of ['exp:0','exp:1','exp:2','skills','about','contact']){
 await jump(id);
 if(id==='contact') await p.waitForFunction(()=>getComputedStyle(document.querySelector("#contact .journey-contact")).opacity>.98);
 await snap(id.replace(':',''));
 if(id==='skills'){
 await p.locator('button[aria-label="Next skill"]').click({timeout:5000});
 assert.equal(await p.locator('#skills h2').innerText(),'Frontend');
 await p.locator('.skill-picker').click({timeout:5000});
 await p.locator('.choose-area').last().click({timeout:5000});
 assert.equal(await p.locator('#skills h2').innerText(),'Mentoring');
 }
 if(id==='contact'){
 await p.locator('#contact button[type="submit"]').click({timeout:5000});
 assert.equal(await p.locator('#contact .field-err').count(),4);
 }
 if(id==='about'){
 await p.locator('.method summary').click();
 assert(await p.locator('.method[open]').isVisible());
 await p.locator('.method summary').click();
 }
 if(id==='exp:0'){
 await p.locator('.career-more').click({timeout:4000});
 assert(await p.locator('dialog[open]').isVisible());
 await p.keyboard.press('Escape');
 await p.locator('.career-turn').click({timeout:4000});
 const rect=await p.locator('.career-grip').boundingBox();
 await p.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.4);
 await p.mouse.down();
 await p.mouse.move(rect.x+rect.width*.8,rect.y+rect.height*.4,{steps:5});
 await p.mouse.up();
 }
 }
 await p.close();
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})()
