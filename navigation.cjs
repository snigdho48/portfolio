const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await (await import('./browser.mjs')).launch();
  try{
    for(const width of [1152,375]){
      const errors=[];
      const page=await browser.newPage({viewport:{width,height:width<800?812:720},hasTouch:width<800});
      page.on('pageerror',e=>errors.push(e.message));
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,260))});
      await page.goto('http://127.0.0.1:5195/');
      await page.waitForSelector('canvas[data-ready]');
      await page.waitForFunction(()=>!document.documentElement.dataset.loader);
      const nav=async(name,id)=>{
        if(width<800 && name!=='home')await page.getByRole('button',{name:'Menu',exact:true}).click();
        await page.getByRole('link',{name:name==='home'?'Snigdho home':name,exact:true}).click({timeout:4000});
        await page.waitForFunction(id=>Math.abs(scrollY-window.__snapPoints().find(x=>x.id===id).y)<3,id,{timeout:5000});
        await page.waitForFunction(()=>document.querySelector('.chapter-shutter i').getBoundingClientRect().bottom<=0);
        if(name!=="home") await page.waitForFunction(id=>document.querySelector(".site-nav [aria-current=true]")?.hash==="#"+id,id.split(":")[0].replace("exp","experience"),{timeout:2500});
        console.log(width,name,await page.evaluate(()=>[scrollY,location.hash,document.body.scrollWidth]));
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      };
      await nav('Experience','exp:0');
      await page.waitForTimeout(800);
      assert.match(await page.locator('.career-story h2').innerText(),/Machine/);
      await nav('Contact','contact');
      await nav('home','hero');
      await nav('Work','work:0');
      await page.locator('.work-meta a').click();
      await page.waitForURL('**/work/braincount');
      await page.waitForSelector('.study h1');
      console.log('Case study',await page.locator('.study h1').innerText());
      await page.close();
      assert.deepEqual(errors,[]);
    }
  }finally{await browser.close()}
})()
