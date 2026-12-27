// An isolated pause (including tab resume) gets one gentle frame.
// Consecutive gaps are a slow display clock. Use the same bounded step
// as trackCamera so a held scroll target can still come into view.
export function displayInterval(elapsed:number, stalled:{current:boolean}) {
  const wasStalled = stalled.current;
  stalled.current = Number.isFinite(elapsed) && elapsed >= .24;
  if (stalled.current) return wasStalled ? .125 : 1/60;
  return elapsed > 0 && Number.isFinite(elapsed) ? elapsed : 1/60;
}

// Keep the first post-stall pose gentle. During an active crossing, recover
// a bounded part of the interval lost to the 125 ms clamp on later ticks.
// Never carry time through a tab resume, a navigation cut or another scene.
export function flightInterval(elapsed:number, base:number, active:boolean, remaining:{current:number}) {
  if(!active || !(elapsed>0 && elapsed<.75)){
    remaining.current=0;
    return base;
  }
  if(elapsed>.125){
    remaining.current=Math.min(.1,remaining.current+elapsed-.125);
    return base;
  }
  const extra=Math.min(.125-base,base*.15,remaining.current);
  remaining.current-=extra;
  return base+extra;
}

// Exact critically damped response between samples. For long moves limit the
// speed, with small integration steps so braking starts at the same distance
// on 30 / 60 / 120 Hz screens. Signed velocity survives a scroll reversal.
export function follow(position:number, target:number, velocity:{current:number},
                       delta:number, rate:number, limit:number){
  const dt = Math.min(.125,delta);
  const steps = Math.max(1,Math.ceil(dt*120));
  const h = dt/steps, decay=Math.exp(-rate*h);
  let v = velocity.current;
  for(let i=0;i<steps;i++){
    const error = position-target;
    const impulse = (v+rate*error)*h;
    const next=(error+impulse)*decay;
    const proposed = (v-rate*impulse)*decay;
    const dv = h*limit*10;
    // A short step can stay inside the distance bound while leaving
    // excess velocity for the next sample. Check both before committing.
    if(Math.abs(proposed)>limit || Math.abs(proposed-v)>dv || Math.abs(next-error)>limit*h){
      // A flick can change direction instantly, the camera cannot.
      const old = v;
      v=Math.max(-limit,Math.min(limit,v+Math.max(-dv,Math.min(dv,proposed-v))));
      position+=(v+old)*.5*h;
    }else{
      v=proposed;
      position=target+next;
    }
  }
  if(Math.abs(target-position)<.000012 && Math.abs(v)<.0004){
    velocity.current=0;
    return target;
  }
  velocity.current=v;
  return position;
}

// A chapter is .2 of the route. Leave headroom for two viewport heights
// per second so the camera can follow consecutive legs without accumulating
// a backlog. Use the same spring across pin boundaries and on reversal.
export function followCamera(position:number, target:number, velocity:{current:number}, delta:number, pressure=0) {
  const distance=Math.abs(target-position);
  const catchUp=Math.min(1,Math.max(0,(distance-.2)/.48));
  const limit=.48+.312*catchUp*catchUp*(3-2*catchUp);
  const initial=velocity.current;
  let p=follow(position,target,velocity,delta,21*(1+pressure),limit);
  // At the Contact endpoint a delayed tick can still carry outward
  // momentum after the input reverses. Leave enough stopping distance
  // to decelerate continuously instead of zeroing velocity on impact.
  if(pressure>0 && position>=.8 && target>=.8){
    const brake=limit*10;
    const outward=Math.max(0,velocity.current);
    if(p+outward*outward/(2*brake)>1){
      const h=Math.min(.125,delta);
      const half=brake*h*.5;
      // Trapezoidal displacement plus v²/(2a) must fit before 1.
      const safe=Math.sqrt(Math.max(0,half*half+2*brake*(1-position)-brake*h*initial))-half;
      velocity.current=Math.max(0,Math.min(outward,safe));
      p=position+(initial+velocity.current)*h*.5;
    }
  }
  if((p<=0 && velocity.current<0) || (p>=1 && velocity.current>0))velocity.current=0;
  return Math.max(0,Math.min(1,p));
}

// A saturated queue or late display tick already delays visible motion.
// Ease into a shorter response and decay slowly to avoid pumping on and
// off when every second frame is late. Never predict beyond the input.
export function cameraPressure(previous:number, dt:number, skipped:boolean) {
  const load=skipped ? 1 : Math.max(0,Math.min(1,dt*24-1));
  const next=previous+(load-previous)*(1-Math.exp(-dt*(load>previous?12:1.8)));
  return next<.001 ? 0 : next;
}

// After a late display tick the input has travelled farther than one frame.
// Integrate that travel along the interval instead of discarding time or
// applying the final input position to the entire missing interval.
export function trackCamera(position:number, from:number, to:number, velocity:{current:number}, seconds:number, pressure=0) {
  const dt=Math.min(.125,seconds);
  // Keep the unloaded spring and all ordinary frame intervals unchanged.
  pressure*=2-pressure;
  if(dt<=1/24 || from===to)return followCamera(position,to,velocity,dt,pressure);
  // Under pressure, spend less of this step following the stale sample.
  // The same velocity and acceleration bounds apply on every substep.
  const start=from+(to-from)*pressure;
  // During a long gap the moving target can advance by several samples.
  // Let the spring close the remaining distance sooner, ramping from
  // 24 Hz to 12 Hz. The speed, braking and 125 ms limits still apply.
  // At a steady 24 Hz or above, or for a held target, we returned above.
  const late=Math.min(1,dt*24-1);
  const response=pressure+4*pressure*pressure*late;
  const steps=Math.round(dt*60);
  for(let i=1;i<=steps;i++){
    position=followCamera(position,start+(to-start)*i/steps,velocity,dt/steps,response);
  }
  return position;
}
