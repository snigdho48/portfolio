const {chromium}=require('playwright'),assert=require('node:assert/strict');
const slugs=['braincount','papercable','maaty','reachable','omnichannel','dbid','authentiqa','eddy'];
(async()=>{
 const b=await (await import('./browser.mjs')).launch();
 try{
 for(const width of [1280,390]){
 const p=await b.newPage({viewport:{width,height:width===390?844:760},hasTouch:width===390});
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))});
 p.setDefaultTimeout(7000);
 await p.goto('http://127.0.0.1:5195/work/braincount');
 for(const slug of slugs){
 await p.waitForURL('**/work/'+slug);
 await p.waitForSelector('.display-frame img');
 await p.waitForFunction(()=>document.querySelector('.display-frame img')?.naturalWidth>0);
 await p.waitForSelector('.project-sky canvas[data-engine]');
 assert.ok(await p.locator('.project-sky canvas').evaluate(canvas=>{
   const gl=canvas.getContext('webgl2');
   return gl instanceof WebGL2RenderingContext && !gl.isContextLost();
 }), 'Expected an active WebGL 2 sky on '+slug);
 await p.waitForTimeout(1250);
 await p.screenshot({path:'review/'+width+'-'+slug+'.jpg',quality:91});
 const n=await p.locator('.filmstrip button').count();
 const details=await p.evaluate(()=>[document.body.scrollWidth,document.querySelector('h1').innerText,document.querySelector('h1').offsetHeight,document.body.innerText.includes('[PLACEHOLDER]')]);
 console.log(width,slug,n,details,errors);
 assert.equal(details[0],width);
 assert(!details[3]);
 await p.waitForFunction(()=>Array.from(document.querySelectorAll('.filmstrip img')).every(img=>img.complete && img.naturalWidth>0));
 if(n===0)assert.equal(await p.locator('.viewer-controls button').count(),0);
 if(n){
 await p.getByRole('button',{name:'Next screenshot'}).click();
 assert.equal(await p.locator('.display-frame img').getAttribute('src'),'/projects/'+slug+'/frame-2.webp');
 await p.locator('.filmstrip button').last().click();
 assert.equal(await p.locator('.display-frame img').getAttribute('src'),'/projects/'+slug+'/frame-'+n+'.webp');
 }
 await p.locator('.display-frame').click();
 await p.waitForSelector('dialog[open]');
 if(n)await p.keyboard.press('ArrowRight');
 assert.equal(await p.locator('dialog img').getAttribute('src'),'/projects/'+slug+'/frame-1.webp');
 await p.keyboard.press('Escape');
 await p.waitForSelector('dialog[open]',{state:'detached'});
 if(slug!=='eddy')await p.locator('.following').click();
 }
 await p.locator('.project-top a').click();
 await p.waitForFunction(()=>document.querySelector('.work-name')?.textContent==='Eddy',null,{timeout:15000});
 await p.waitForTimeout(1000);
 console.log('Return',await p.evaluate(()=>[scrollY,document.querySelector('.work-name').innerText]));
 assert.deepEqual(errors,[]);
 await p.close();
 }
 }finally{await b.close()}
})()
