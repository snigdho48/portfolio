const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require('node:fs');
(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try {
  fs.mkdirSync('review',{recursive:true});
  for(const width of process.argv.slice(2).map(Number)){
   const page=await b.newPage({viewport:{width,height:width===390?844:width===584?675:755},deviceScaleFactor:.61});
   const errors=[];
   page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
   page.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,750));errors.push(m.text())}});
   const career = !!process.env.CAREER;
   const skills = !!process.env.SKILLS;
   const about = !!process.env.ABOUT;
   const contact = !!process.env.CONTACT;
   await page.goto('http://127.0.0.1:5186/'+(contact?'#about':about?'#skills':skills?'#exp:2':career?'?project=eddy#work':''));
   await page.waitForSelector('canvas[data-ready]');
   await page.waitForFunction(()=>!document.documentElement.dataset.loader);
   await page.waitForTimeout(2100);
   await page.mouse.move(width*.47,320);
   await page.mouse.down();
   const [start,end]=await page.evaluate(({career,skills,about,contact})=>{
     const points=window.__snapPoints();
     const at=id=>points.find(x=>x.id===id).y;
     return contact?[at('contact')-innerHeight,at('contact')]:about?[at('skills'),at('about')]:skills?[at('exp:2'),at('skills')]:career?[at('work:7'),at('exp:0')]:[0,at('work:0')];
   },{career,skills,about,contact});
   if (skills) assert.ok(Math.abs(await page.evaluate(()=>scrollY)-start)<5, 'Start on Present');
   const shot=async n=>{
    await page.evaluate(top=>window.scrollTo({top,behavior:'instant'}),start+(end-start)*n/100);
    await page.waitForTimeout(1050);
    await page.screenshot({path:'review/'+(contact?'contact':about?'about':skills?'skills':career?'career':'track')+width+'-'+n+'.jpg',quality:91});
    console.log(width,n,await page.evaluate(()=>Math.round(scrollY)));
    assert.equal(errors.length,0);
   };
   for(const n of (process.env.FRAMES||'10 18 25 31 35 39 43 50 55 62 67 72 78 85 92 100').split(' ').map(Number))await shot(n);
   await page.mouse.up();
   await page.close();
  }
 }finally{await b.close()}
})()
