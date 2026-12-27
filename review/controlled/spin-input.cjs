// Diagnostic-only observer. Enabled only in controlled wheel GPU timer runs.
// The published app and the FPS benchmarks use the original browser bundle.
module.exports=async function observeInput(page){
  await page.route('**/assets/three-*.js',async route=>{
    const response=await route.fetch(),text=await response.text();
    const hook=/\bintersectObject\([^)]*\)\{(?=return )/g;
    const count=Array.from(text.matchAll(hook)).length;
    const body=text.replace(hook,"$&if(window.event?.type==='wheel')window.spinInputs.rays++;");
    await route.fulfill({response,body:'window.spinInputs.hooks+='+count+';'+body});
  });
  await page.addInitScript(()=>{
    const input=window.spinInputs={events:[],rays:0,hooks:0,reads:[],processed:[]};
    const rect=Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect=function(){
      if(this.closest('.journey-canvas'))
        input.reads.push(performance.now());
      return rect.call(this);
    };
    window.addEventListener('wheel',e=>{
      input.events.push({t:performance.now(),canvas:e.target?.tagName==='CANVAS'});
    },{capture:true,passive:true});
    const original=EventTarget.prototype.addEventListener,remove=EventTarget.prototype.removeEventListener;
    const listeners=new WeakMap();
    EventTarget.prototype.addEventListener=function(type,fn,...args){
      if(type==='wheel'&&typeof fn==='function'&&this instanceof Element){
        const handler=fn;
        if(!listeners.has(fn))listeners.set(fn,function(...params){
          if(!this.closest('.journey-canvas'))return handler.apply(this,params);
          const t=performance.now(),n=input.rays;
          try{return handler.apply(this,params)}
          finally{input.processed.push({t,ms:performance.now()-t,rays:input.rays-n})}
        });
        fn=listeners.get(fn);
      }
      return original.call(this,type,fn,...args);
    };
    EventTarget.prototype.removeEventListener=function(type,fn,...args){
      if(type==='wheel'&&this instanceof Element)fn=listeners.get(fn)||fn;
      return remove.call(this,type,fn,...args);
    };
  });
};
