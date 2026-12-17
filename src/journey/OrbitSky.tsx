import { useFrame, useLoader } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { prefersReducedMotion } from "@/utils/heroCapabilities";
import { useJourneyProgress } from "./JourneyProgressContext";
import { isLowTier } from "@/utils/heroCapabilities";
import { mulberry32 } from "./rng";
import { smooth } from "./layout";
import { contactSpeed, aboutSpeed, careerSpeed, hwBell } from "./transitions";
import { skillsSpeed } from "./warp";

// A telephoto view of the Earth. Solving the sphere per pixel keeps the
// atmospheric rim subpixel smooth even during a close pass.
const vertex = `
varying vec2 screen;
void main(){
  screen = position.xy;
  gl_Position = vec4(screen, 1., 1.);
}`;

const fragment = `
varying vec2 screen;
uniform sampler2D earth, noiseMap;
uniform float aspect, seconds, orbit, exposure, sunrise, flight, arrival, bank;
uniform vec2 drift, ground;
uniform float cityLock, returnPhase;
uniform vec3 globe, tint;
uniform float chapter, daylight;
uniform float pass, longitude, tilt, sunTrack, altitude;

float cloud(vec2 q) {
  vec2 p = q * .032;
  vec2 curl = texture2D(noiseMap, p*.24).rg - .5;
  p += curl * .008;
  float f = texture2D(noiseMap,p).x * .43;
  f += texture2D(noiseMap,p*2.07).y * .27;
  f += texture2D(noiseMap,p*4.21).x * .16;
  f += texture2D(noiseMap,p*8.74).y * .09;
  f += texture2D(noiseMap,p*17.4).x * .05;
  return smoothstep(.24,.84,f);
}

void main(){
  vec2 p = screen * vec2(aspect,1.);
  vec2 uv = (p - drift) / (1.+.48*flight);
  float band = uv.y - .42*uv.x - .3 + .18*sin(uv.x*2.+orbit);
  float gas = cloud(vec2(uv.x*.62,band*.95)+vec2(orbit,seconds*.003));
  float dust = exp(-abs(band)*2.9)*gas*gas;
  dust *= .52 + .48*smoothstep(-.35,.5,screen.x);
  vec3 col = vec3(.00065,.0019,.0055) + vec3(.012,.053,.106)*dust;
  col += vec3(.009,.04,.055)*gas*exp(-length(uv+vec2(1.,.25))*1.7);
  float c = cos(bank), s = sin(bank);
  vec2 pos = mat2(c,-s,s,c) * (p - drift*.55);
  vec2 v = pos - globe.xy;
  float R = globe.z;
  float d = length(v) - R;
  float px = max(fwidth(d),.0002);
  float edge = 1. - smoothstep(-px,px,d);
  float sunX = min(sunTrack*aspect,R*.57);
  vec2 source = vec2(sunX,sqrt(R*R - sunX*sunX));
  vec2 light = v - source;
  light -= normalize(source)*altitude;
  light.y += (1.-arrival)*.17;
  float r = length(light);
  float hot = exp(-r*2.6)*sunrise;

  // Multiple heights through a thin moving shell. Each sample has a
  // different path length, wind and optical density at grazing angles.
  float limb = exp(-abs(d)*19.);
  if (d < .0015) {
    vec3 n = vec3(v/R,sqrt(max(0.,1.-dot(v,v)/(R*R))));
    // Tilt the equator into view, opening over South Asia.
    float a = .77 + tilt - .18*(1.-smoothstep(.55,1.1,aspect));
    n.yz = mat2(cos(a),sin(a),-sin(a),cos(a)) * n.yz;
    float lon = atan(n.x,n.z);
    float lat = asin(clamp(n.y,-1.,1.));
    vec2 st = vec2(.748,.5) + vec2(lon,lat*2.)*.15915494;
    st.x += longitude + orbit*.072;
    // Take derivatives before wrapping, so the date line stays sharp.
    vec3 map = textureGrad(earth,vec2(fract(st.x),st.y),dFdx(st),dFdy(st)).rgb;
    float city = smoothstep(.10,.84,map.r);
    float land = smoothstep(.05,.32,map.b);
    // Trace a slightly higher shell. The cloud deck slips past coastlines
    // faster near the horizon and the high cirrus shear across lower layers.
    vec2 wind = st - .5;
    if (pass > 0.) {
      float height = .0035 * pass;
      vec2 above = v / (R*(1.+height));
      float z = sqrt(max(0.,1. - dot(above,above)));
      vec2 yz = mat2(cos(a),sin(a),-sin(a),cos(a))*vec2(above.y,z);
      wind += vec2(atan(above.x,yz.y)-lon,2.*(asin(clamp(yz.x,-1.,1.))-lat))*.15915494;
    }
    vec2 weather = wind * vec2(39.,18.);
    weather.x += seconds*.022;
    vec2 curl = vec2(.15*sin(weather.y*4.),.12*cos(weather.x*3.));
    float mist = cloud(weather + curl);
    float veil = 0.;
    if (pass > 0.) {
      vec2 jet = weather * vec2(.49,1.34) + curl * .71;
      jet.x += seconds * .014;
      veil = smoothstep(.38,.92,cloud(jet + .11*sin(3.*jet.yx)));
      mist = mix(mist, smoothstep(.16,.93,mist)*(.36+.9*veil),pass);
    }
    vec3 viewN = vec3(v/R,sqrt(max(0.,1.-dot(v/R,v/R))));
    vec3 sunDir = normalize(vec3(source/R,-.22));
    float gold = smoothstep(.32,1.,dot(viewN,sunDir));
    float trans = 1.;
    float haze = 0.;
    if(pass>0. || cityLock>0.) {
      for(int i=0; i<CLOUD_STEPS; i++){
        float layer = (float(i)+.5)/float(CLOUD_STEPS);
        float h = .0018+.006*layer;
        vec2 disk = v/(R*(1.+h));
        float z = sqrt(max(.0001,1.-dot(disk,disk)));
        vec2 uv = (weather + (z-viewN.z)*vec2(4.,-9.))*.042;
        vec2 cells = texture2D(noiseMap,uv+curl*.011+vec2(seconds*.00045,layer*.009)).rg;
        float density = smoothstep(.43,.81,mist*.47+cells.x*.32+cells.y*.21+veil*.13);
        float attenuation = exp(-density*(1.4-layer*.75)/(float(CLOUD_STEPS)*(.37+z)));
        haze += trans*(1.-attenuation)*(.42+.58*layer);
        trans *= attenuation;
      }
    }
    vec3 water = vec3(.0008,.0035,.009);
    vec3 ground = water + land*vec3(.006,.016,.028);
    ground += vec3(1.84,.78,.19)*city*city*(.96-.48*mist)*(.5+.5*trans);
    vec3 skylight = mix(vec3(.052,.17,.33),vec3(1.,.65,.36),gold*gold);
    ground += haze*skylight*(.33+1.55*limb+1.6*hot);
    ground += vec3(1.,.64,.26)*exp(-r*4.6)*pow(1.-viewN.z,3.)*.39*sunrise;
    ground += vec3(.14,.48,.77)*(mist*mist+.28*land)*(.062+exp(d*11.)*.54+hot*.77);
    // A narrow sunlit ocean path and grazing highlights on upper clouds.
    float reflection = light.x + .38*d*sunX/R;
    float glint = exp(-abs(reflection)*9. + 5.*d)*pass*sunrise;
    ground += vec3(.74,.34,.12) * glint * (.21+.64*mist+.26*veil) * (1.-.71*land);
    ground += vec3(.09,.24,.42) * veil * pass * (.095+.23*exp(6.*d));
    ground *= .34 + .66*smoothstep(-1.,-.58,screen.y);
    col = mix(col,ground,edge*exposure);
  }
  float h = abs(d);
  vec3 rim = vec3(.012,.13,.32)*exp(-h*13.) + vec3(.055,.48,.76)*exp(-h*71.);
  rim += vec3(.42,1.03,1.14)*exp(-h*245.);
  rim *= .33 + .58*exp(-abs(light.x)*.92) + hot;
  // Blue at the limb and a thin amber layer along the terminator.
  vec3 scattering = mix(vec3(.014,.16,.53),vec3(1.,.31,.089),min(1.,hot*1.55));
  col += (rim + scattering*(.41*limb+.13*exp(-abs(d)*5.2)))*exposure;
  if (cityLock>.0) {
    vec2 delta = p-ground;
    float spot = length(delta);
    float wave = fract(seconds*.42);
    float pulse = exp(-abs(spot-.095*wave)*310.)*(1.-wave);
    pulse += exp(-abs(spot-.19*returnPhase)*240.)*(1.-returnPhase)*smoothstep(0.,.16,returnPhase);
    col += cityLock*(vec3(1.,.57,.18)*(.75*exp(-spot*32.)+2.7*exp(-spot*166.))
      +vec3(.13,.85,1.)*pulse);
  }
  float air = exp(-abs(d-.021)*155.) + .32*exp(-abs(d-.037)*211.);
  col += vec3(.054,.21,.36)*air*pass*(.35+.65*hot);
  // Blue limb scattering gives way to a warm solar disc and a thin lens streak.
  vec3 dawn = vec3(1.,.43,.15)*exp(-r*7.)*.93 + vec3(.98,.72,.46)*exp(-r*21.)*2.;
  dawn += vec3(1.,.91,.78)*2.4*(1.-smoothstep(.024,.03,r));
  dawn += vec3(.89,.6,.32)*exp(-abs(light.y)*260.-abs(light.x)*3.8);
  col += dawn * sunrise * (.04+.96*smoothstep(-.025,.004,d));
  col = mix(col, tint*dot(col, vec3(.22,.65,.13))*1.8,chapter*.55);
  // Light mode lifts the sky toward dawn while retaining contrast for white type.
  col += daylight * vec3(.014,.042,.082) * (.55+.45*screen.y) * (1.-edge);
  col += daylight * vec3(.048,.02,.005) * exp(-abs(d)*1.6);
  col *= 1. - .49*smoothstep(.86,1.47,length(screen));
  gl_FragColor = vec4(col,1.);
  #include <colorspace_fragment>
}`;

// An inexpensive repeating lattice shared by the clouds and deep-space dust.
function makeNoise() {
  const random = mulberry32(48);
  const data = Uint8Array.from({length:256*256*2},()=>random()*256);
  const tex = new THREE.DataTexture(data,256,256,THREE.RGFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipMapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = tex.needsUpdate = true;
  return tex;
}

export default function OrbitSky({project}:{project?:{index:number;accent:string}}){
  const earth = useLoader(THREE.TextureLoader, "/orbit/earth.jpg");
  const defines = useMemo(()=>({CLOUD_STEPS:isLowTier()?2:5}),[]);
  const noiseMap = useMemo(()=>makeNoise(),[]);
  useEffect(()=>()=>noiseMap.dispose(),[noiseMap]);
  const {earthRef, progressRef, workIndexRef, expIndexRef, pointerRef} = useJourneyProgress();
  const calm = useMemo(()=>prefersReducedMotion(),[]);
  const uniforms = useMemo(()=>({
    ground:{value:new THREE.Vector2()},cityLock:{value:0},returnPhase:{value:0},
    tint:{value:new THREE.Color(project?.accent ?? "#ffffff")}, chapter:{value:project?1:0}, daylight:{value:0},
    earth:{value:earth}, noiseMap:{value:noiseMap}, aspect:{value:1}, seconds:{value:0},
    pass:{value:0}, longitude:{value:0}, tilt:{value:0}, sunTrack:{value:.42}, altitude:{value:0},
    orbit:{value:0}, exposure:{value:1}, sunrise:{value:0}, flight:{value:0},
    arrival:{value:0}, bank:{value:0}, globe:{value:new THREE.Vector3()}, drift:{value:new THREE.Vector2()}
  }),[earth,noiseMap,project]);
  const voyage = useRef({time:0, turns:0, follow:0, pitch:0, yaw:0});
  const start = useRef<number | null>(null);
  const shader = useRef<THREE.ShaderMaterial>(null);
  useFrame(({size,clock},dt)=>{
    if(!shader.current) return;
    const u = shader.current.uniforms;
    const t = clock.elapsedTime;
    const p = progressRef.current;
    if (start.current === null && !document.documentElement.dataset.loader) start.current = t;
    const intro = calm || !document.documentElement.dataset.intro || p>.01 ? 1 : smooth((t-(start.current??t))/1.65);
    const aspect = size.width/size.height;
    const gallery = workIndexRef.current;
    const career = expIndexRef.current;
    const lift = smooth((p-.012)/.086);
    const enter = smooth((p-.115)/.08);
    const next = smooth((p-.235)/.13);
    const ascent = smooth((p-.415)/.12);
    const home = smooth((p-.649)/.113);
    const glide = calm ? 0 : aboutSpeed(p);
    const signal = calm ? 0 : contactSpeed(p);
    const end = smooth((p-.827)/.134);
    const hero = 1-lift;
    const earth = earthRef.current;
    const motion = voyage.current;
    const step = Math.min(dt, .08);
    const pass = project ? 0 : hero;
    const auto = calm ? 0 : pass;
    const ptr = pointerRef.current;
    if (earth.pointer === -1) {
      const decay = Math.exp(-4.1 * step);
      if (!calm) earth.turns += earth.speed * (1 - decay) / 4.1;
      earth.speed *= decay;
      motion.turns += .0054 * step * auto * intro;
    }
    motion.follow = calm ? earth.turns : THREE.MathUtils.damp(motion.follow,earth.turns,24,step);
    motion.time += auto * step * intro;
    motion.yaw = THREE.MathUtils.damp(motion.yaw,ptr.x,2.6,step);
    motion.pitch = THREE.MathUtils.damp(motion.pitch,ptr.y,2.6,step);
    const time = motion.time;
    // Keep the opening over South Asia. Change heading slowly as land
    // passes beneath the camera and the sun clears the atmosphere.
    const roll = (.068*Math.sin(time*.28) - .044*motion.yaw + (1-intro)*.17)*auto;
    const solarPhase = time*.24;
    u.pass.value = pass;
    u.longitude.value = (calm ? 0 : t*.00032) + (pass > 0 ? motion.turns + motion.follow : 0) + auto*(motion.yaw*.008 - .04*(1-intro));
    u.tilt.value = auto*(.088*Math.sin(time*.177) + motion.pitch*.042);
    u.sunTrack.value = .42 - .78*glide + auto*(.31*Math.sin(solarPhase) - .12 + motion.yaw*.105);
    u.altitude.value = auto*(.022 - .038*Math.cos(time*.49) + .017*motion.pitch);
    const radius = Math.max(1.02,aspect*1.96)*(1+auto*(.075*Math.sin(time*.21)-.31*(1-intro))+.5*lift-.85*enter+.25*next-.24*home+.34*end);
    // Dip the horizon when the sun passes beneath the Explore work button.
    const underButton = 1 - smooth((Math.abs(u.sunTrack.value + roll*2) - .14)/.26);
    const clearance = .052 * underButton + .065 * (1 - smooth((size.height-520)/210));
    const bob = .032*Math.sin(time*.33) + motion.pitch*.019 - clearance;
    const level = -.46 + auto*bob - (1-intro)*.3 - 1.06*lift + .73*enter + .32*next - .95*ascent + 1.36*home + (.27+.36*(1-Math.min(1,aspect)))*glide - .49*end + .26*signal;
    u.globe.value.set(aspect*(.6*enter-.23*next+.58*home-.95*end),level-radius,radius);
    u.bank.value = roll-.29*enter+.49*next-.29*career+.76*ascent+.43*home-1.08*end;
    u.orbit.value = p*2.2 + gallery*.086 + career*.52;
    u.exposure.value = hero + .13*enter + .09*next - .22*ascent + .24*home + .28*glide-.06*end + .32*signal + .16*end;
    u.sunrise.value = hero * (.2+.8*intro) + .26*end + .36*glide + .39*signal;
    u.arrival.value = intro;
    if(project){
      const scroll=calm?0:Math.min(window.scrollY / size.height,2);
      const angle=.22 + .055*project.index;
      const radius=Math.max(1.3,aspect*1.74);
      u.globe.value.set(aspect*.48,-radius-.55+scroll*.46,radius);
      u.bank.value=angle + scroll*.33;
      u.exposure.value=.52-scroll*.17;
      u.sunrise.value=.48-scroll*.2;
      u.orbit.value=project.index*1.4+scroll*.7;
      u.arrival.value=1;
    }
    u.daylight.value = !project && document.documentElement.dataset.theme==="light" ? 1 : 0;
    u.seconds.value = calm ? 0 : t;
    u.flight.value = calm ? 0 : hwBell(p)+.6*careerSpeed(p)+.67*skillsSpeed(p)+.46*glide+.48*signal;
    u.aspect.value = aspect;
    const drift = u.drift.value;
    drift.x = THREE.MathUtils.damp(drift.x,calm?0:ptr.x*.046,3,dt);
    drift.y = THREE.MathUtils.damp(drift.y,calm?0:ptr.y*.027,3,dt);
    const {x,y,z} = u.globe.value;
    const c = Math.cos(u.bank.value), s = Math.sin(u.bank.value);
    earth.centerX = x*c - y*s + drift.x*.55;
    earth.centerY = x*s + y*c + drift.y*.55;
    earth.radius = z;
    // Invert the same spherical UV transform as the shader. Lock the
    // visible ground station to central Dhaka at each end of the last leg.
    const homeLock = smooth((p-.703)/.069)*(1-smooth((p-.81)/.045));
    const landing = smooth((p-.899)/.061);
    const lock = project ? 0 : homeLock+landing;
    u.cityLock.value = lock;
    u.returnPhase.value = smooth((p-.987)/.013);
    if (lock>0) {
      const dx = p<.87 ? -.696 : -.34*aspect/z;
      const dy = p<.87 ? -.37 : .953;
      const nx = dx*c+dy*s, ny = dy*c-dx*s;
      const nz = Math.sqrt(Math.max(.001,1-nx*nx-ny*ny));
      const phi = THREE.MathUtils.degToRad(23.81);
      const pitch = Math.atan2(ny,nz) - Math.asin(Math.sin(phi)/Math.hypot(ny,nz));
      const lon = Math.atan2(nx,Math.sin(pitch)*ny+Math.cos(pitch)*nz);
      u.tilt.value += lock*(pitch-.77+.18*(1-smooth((aspect-.55)/.55)));
      const turn = .5+90.41/360-.748-lon/(2*Math.PI)-u.orbit.value*.072;
      u.longitude.value = THREE.MathUtils.lerp(u.longitude.value,turn,lock);
      earth.groundX = (earth.centerX+dx*z)/aspect;
      earth.groundY = earth.centerY+dy*z;
      u.ground.value.set(earth.groundX*aspect,earth.groundY);
    }
    // Invert the sky shader's camera bank. The trail launches from the
    // actual moving solar disc, including pointer parallax and intro lift.
    const sx = Math.min(u.sunTrack.value*aspect,z*.57);
    const sy = Math.sqrt(z*z-sx*sx);
    const k = 1 + u.altitude.value/z;
    const rise = sy*k - (1-u.arrival.value)*.17;
    earth.sunX = (earth.centerX + c*sx*k - s*rise)/aspect;
    earth.sunY = earth.centerY + s*sx*k + c*rise;
  }, -1);
  return <mesh renderOrder={-100} frustumCulled={false}>
    <planeGeometry args={[2,2]}/>
    <shaderMaterial ref={shader} defines={defines} uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment}
      depthWrite={false} depthTest={false}/>
  </mesh>;
}

