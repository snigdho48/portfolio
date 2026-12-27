import { useCloudAtlas } from "./cloudAtlas";
import { eclipseShader } from "./eclipse";
import { fx } from "./scrollFx";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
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
// All of these coordinates are affine on the full-screen plane. Compute
// them at the corners, leaving the non-linear surface and light terms per pixel.
const coordinates = `
varying vec2 screen, v, light, skyUV, rings;
varying vec2 polar;
flat varying vec2 region;
varying vec3 sunDir;
uniform float aspect, seconds, orbit, exposure, sunrise, flight, arrival, bank;
uniform vec2 drift, ground;
uniform float cityLock, returnPhase;
uniform vec3 globe, tint, giant;
uniform vec2 earthCenter;
uniform float chapter, daylight, axis;
uniform float pass, longitude, tilt, sunTrack, altitude;
`;
const vertex = `
${coordinates}
void main(){
  // A non-indexed 32 by 16 grid has six vertices per tile. The two
  // shaders select complementary sets of whole tiles. This only bounds
  // the costly surface calculations, never the image resolution.
  int cell=gl_VertexID/6;
  vec2 halfTile=vec2(aspect/32.,1./16.);
  vec2 tileCenter=vec2(float(2*(cell%32)-31),float(15-2*(cell/32)))*halfTile;
  vec2 closest=max(vec2(0.),abs(tileCenter-earthCenter)-halfTile);
  float shell=pass>.01 ? .165 : .005;
  bool planet=length(closest)<globe.z+shell && (exposure>0. || pass>.01);
  vec2 ringDist=max(vec2(0.),abs(tileCenter-giant.xy)-halfTile);
  // Bound both terms in eclipse(): the spherical halo and the much
  // thinner inclined rings. Rotate the whole tile conservatively, then
  // test the closest point against the widest possible slope (.240).
  float ca=cos(axis),sa=sin(axis);
  mat2 toRing=mat2(ca,-sa,sa,ca);
  vec2 ringExtent=mat2(abs(toRing[0]),abs(toRing[1]))*halfTile;
  vec2 local=max(vec2(0.),abs(toRing*(tileCenter-giant.xy))-ringExtent);
  bool ring=length(ringDist)<giant.z*1.65+.001 ||
            length(local/vec2(1.,.241))<giant.z*2.57+.001;
  // Bound the ground-station pulse by whole tiles, with room for the
  // full halo. At .90 screen units its largest term is below 3e-13.
  vec2 nearCity=max(vec2(0.),abs(tileCenter-ground)-halfTile);
  region=vec2(ring?1.:0.,cityLock>0. && dot(nearCity,nearCity)<.81 ? 1.:0.);
  bool detail=planet || ring;
  #ifdef OPEN_SKY
    detail=!detail;
  #endif
  if(!detail){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  screen = position.xy;
  vec2 p = screen * vec2(aspect,1.);
  skyUV = (p - drift) / (1.+.48*flight);
  float c = cos(bank), s = sin(bank);
  v = mat2(c,-s,s,c) * (p - drift*.55) - globe.xy;
  float R = globe.z;
  float sunX = min(sunTrack*aspect,R*.57);
  vec2 source = vec2(sunX,sqrt(max(0.,R*R - sunX*sunX)));
  light = v - source * (1. + altitude/R);
  light.y += (1.-arrival)*.17;
  sunDir = normalize(vec3(source/R,-.22));
  float a = .77 + tilt - .18*(1.-smoothstep(.55,1.1,aspect));
  polar = vec2(cos(a),sin(a));
  rings=toRing*((p-giant.xy)/giant.z);
  gl_Position = vec4(screen, 1., 1.);
}`;

// Start three independent cloud reads, then issue the next one as each
// result is consumed. Preserve accumulation order and the two mobile taps.
function returnClouds(count:number){
  const layers=Array.from({length:count},(_,i)=>i);
  const samples=layers.map(i=>`
    const float layer${i} = (${i}.+.5)/float(CLOUD_STEPS);
    const float h${i} = .0018+.006*layer${i};
    float z${i} = sqrt(max(.0001,1.-rho2/((1.+h${i})*(1.+h${i}))));
    vec2 uv${i} = baseUV+(z${i}-viewN.z)*vec2(.168,-.378)+vec2(0.,layer${i}*.009);
    vec2 cells${i} = texture2D(noiseMap,uv${i}).rg;`);
  const integrate=layers.map(i=>`
    float density${i} = smoothstep(.43,.81,baseDensity+dot(cells${i},vec2(.32,.21)));
    opticalDepth += density${i}*((1.4-layer${i}*.75)/float(CLOUD_STEPS))/(.37+z${i});
    trans = exp(-opticalDepth);
    ${i<count-1?"intermediate += trans;":""}`);
  const lead=3;
  return [...samples.slice(0,lead),...integrate.flatMap((step,i)=>
    i+lead<count ? [step,samples[i+lead]] : [step]
  )].join("\n");
}

const fragment = `
${coordinates}
// Compile away the entire atmospheric integration on the night side.
// The CPU selects this variant only when all three multipliers are zero.
#if defined(NIGHT_SIDE) || defined(RETURN_ORBIT)
  #define pass 0.0
#endif
// Specialize only exact zero multipliers. The ground station still has
// clouds, a lit atmospheric rim and a sun direction before the disc rises.
#ifdef DARK_THEME
  #define daylight 0.0
#endif
#ifdef NIGHT_SIDE
  #define cityLock 0.0
  #define sunrise 0.0
#endif
#if defined(RETURN_ORBIT) || defined(NIGHT_SIDE)
  // These programs only run on the journey. Project skies use the
  // general program with the case study's tint.
  #define chapter 0.0
#endif
uniform sampler2D earth, noiseMap;
${eclipseShader}
uniform sampler2D cloudAtlas;
float cloud(vec2 q) { return texture2D(cloudAtlas,q*.128).r; }

void main(){
  vec2 p = screen * vec2(aspect,1.);
  vec2 uv = skyUV;
  float band = uv.y - .42*uv.x - .3 + .18*sin(uv.x*2.+orbit);
  float gas = cloud(vec2(uv.x*.62,band*.95)+vec2(orbit,seconds*.003));
  float dust = exp(-abs(band)*2.9)*gas*gas;
  dust *= .52 + .48*smoothstep(-.35,.5,screen.x);
  vec3 col = vec3(.00065,.0019,.0055) + vec3(.012,.053,.106)*dust;
  col += vec3(.009,.04,.055)*gas*exp(-length(uv+vec2(1.,.25))*1.7);
  #ifndef OPEN_SKY
    if(region.x>.5) col = eclipse(col,rings);
  #endif
  col *= 1.-.67*smoothstep(.73,.94,screen.y);
  float R = globe.z;
  float d = length(v) - R;
  #if defined(OPEN_SKY) && (defined(RETURN_ORBIT) || defined(NIGHT_SIDE))
    // No terrain or atmosphere on this tile. Only light mode needs
    // the antialiased edge in the final colour adjustment.
    float edge = 0.;
    if(daylight>0.){
      float px = max(fwidth(d),.0002);
      edge = 1. - smoothstep(-px,px,d);
    }
  #else
    float px = max(fwidth(d),.0002);
    float edge = 1. - smoothstep(-px,px,d);
  #endif
  #ifdef BEFORE_DAWN
  float r = 0.;
  #else
  float r = sunrise > 0. ? length(light) : 0.;
  #endif
  // Keep the zero-valued uniform in the rim calculation. Folding hot
  // into a literal changes rounding in a few HDR pixels on Intel.
  float hot = exp(-r*2.6)*sunrise;
  #ifdef BEFORE_DAWN
    #define sunrise 0.0
  #endif
  mat2 spin = mat2(polar.x,polar.y,-polar.y,polar.x);

  // Multiple heights through a thin moving shell. Each sample has a
  // different path length, wind and optical density at grazing angles.
  float h = abs(d);
  float limb = exp(-h*19.);
  #ifndef OPEN_SKY
  if (exposure > 0. && d < .0015) {
    float rho2 = dot(v,v)/(R*R);
    vec3 viewN = vec3(v/R,sqrt(max(0.,1.-rho2)));
    vec3 n = viewN;
    n.yz = spin * n.yz;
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
      vec2 yz = spin*vec2(above.y,z);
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
    float trans = 1.;
    float haze = 0.;
    if(pass>0. || cityLock>0.) {
      // All shell samples share a viewing ray. Factor the projected
      // radius and the wind coordinates out of the integration loop.
      vec2 baseUV=weather*.042+curl*.011+vec2(seconds*.00045,0.);
      float baseDensity=mist*.47+veil*.13;
      // Accumulate optical depth. Since the weights are linear, the
      // difference between adjacent transmissions telescopes. Keep every
      // layer and sample while avoiding a dependent product per layer.
      float opticalDepth = 0.;
      float intermediate = 0.;
      const float dw = .58 / float(CLOUD_STEPS);
      #ifdef RETURN_ORBIT
        /* RETURN_CLOUDS */
      #else
      for(int i=0; i<CLOUD_STEPS; i++){
        float layer = (float(i)+.5)/float(CLOUD_STEPS);
        float h = .0018+.006*layer;
        float z = sqrt(max(.0001,1.-rho2/((1.+h)*(1.+h))));
        vec2 sampleUV=baseUV+(z-viewN.z)*vec2(.168,-.378)+vec2(0.,layer*.009);
        vec2 cells = texture2D(noiseMap,sampleUV).rg;
        float density = smoothstep(.43,.81,baseDensity+dot(cells,vec2(.32,.21)));
        opticalDepth += density*((1.4-layer*.75)/float(CLOUD_STEPS))/(.37+z);
        trans = exp(-opticalDepth);
        if(i<CLOUD_STEPS-1) intermediate += trans;
      }
      #endif
      haze = max(0.,(.42+.5*dw)+dw*intermediate-(1.-.5*dw)*trans);
    }
    vec3 water = vec3(.0008,.0035,.009);
    vec3 ground = water + land*vec3(.006,.016,.028);
    ground += vec3(1.84,.78,.19)*city*city*(.96-.48*mist)*(.5+.5*trans);
    if (pass>0. || cityLock>0.) {
      float gold = smoothstep(.32,1.,dot(viewN,sunDir));
      vec3 skylight = mix(vec3(.052,.17,.33),vec3(1.,.65,.36),gold*gold);
      ground += haze*skylight*(.33+1.55*limb+1.6*hot);
    }
    if (sunrise>0.) {
      float grazing=1.-viewN.z;
      ground += vec3(1.,.64,.26)*exp(-r*4.6)*(grazing*grazing*grazing)*.39*sunrise;
    }
    ground += vec3(.14,.48,.77)*(mist*mist+.28*land)*(.062+exp(d*11.)*.54+hot*.77);
    if (pass>0.) {
      // A narrow sunlit ocean path and grazing highlights on upper clouds.
      float sunX = min(sunTrack*aspect,R*.57);
      float reflection = light.x + .38*d*sunX/R;
      float glint = exp(-abs(reflection)*9. + 5.*d)*pass*sunrise;
      ground += vec3(.74,.34,.12) * glint * (.21+.64*mist+.26*veil) * (1.-.71*land);
      ground += vec3(.09,.24,.42) * veil * pass * (.095+.23*exp(6.*d));
    }
    ground *= .34 + .66*smoothstep(-1.,-.58,screen.y);
    col = mix(col,ground,edge*exposure);
  }
  #endif
  if (exposure>0.) {
    vec3 rim = vec3(.012,.13,.32)*exp(-h*13.) + vec3(.055,.48,.76)*exp(-h*71.);
    rim += vec3(.42,1.03,1.14)*exp(-h*245.);
    rim *= .33 + .58*exp(-abs(light.x)*.92) + hot;
    // Blue at the limb and a thin amber layer along the terminator.
    vec3 scattering = mix(vec3(.014,.16,.53),vec3(1.,.31,.089),min(1.,hot*1.55));
    col += (rim + scattering*(.41*limb+.13*exp(-h*5.2)))*exposure;
  }
  if (region.y>.5 && cityLock>0.) {
    vec2 delta = p-ground;
    float spot = length(delta);
    float wave = fract(seconds*.42);
    float pulse = exp(-abs(spot-.095*wave)*310.)*(1.-wave);
    if(returnPhase>0. && returnPhase<1.){
      pulse += exp(-abs(spot-.19*returnPhase)*240.)*(1.-returnPhase)*smoothstep(0.,.16,returnPhase);
    }
    col += cityLock*(vec3(1.,.57,.18)*(.75*exp(-spot*32.)+2.7*exp(-spot*166.))
      +vec3(.13,.85,1.)*pulse);
  }
  if (pass>0.) {
    float air = exp(-abs(d-.021)*155.) + .32*exp(-abs(d-.037)*211.);
    col += vec3(.054,.21,.36)*air*pass*(.35+.65*hot);
  }
  // Aurora seen edge-on. Anchor the folds to the rotating limb and
  // keep the hot side clear so the sunrise stays legible.
  #ifndef OPEN_SKY
  if(pass>.01 && d>-.07 && d<.16){
    float az = atan(v.x, v.y);
    float arc = az*R*.37+seconds*.003+longitude*.43;
    vec2 bands = texture2D(noiseMap,vec2(arc*.092,.39+seconds*.002)).rg;
    float fold = .013 + .008*sin(arc*17.+seconds*.25)+.012*bands.x;
    float curtain=exp(-abs(d-fold)*60.)*smoothstep(-.02,.02,d);
    float rays=.28+.72*bands.y*bands.y;
    col+=vec3(.015,.36,.277)*curtain*rays*pass*(1.-smoothstep(-.98,.05,screen.x));
  }
  #endif
  if (sunrise>0.) {
    // Blue limb scattering gives way to a warm solar disc and a thin lens streak.
    float halo=exp(-r*7.);
    vec3 dawn = vec3(1.,.43,.15)*halo*.93 + vec3(.98,.72,.46)*(halo*halo*halo)*2.;
    dawn += vec3(1.,.91,.78)*2.4*(1.-smoothstep(.024,.03,r));
    dawn += vec3(.89,.6,.32)*exp(-abs(light.y)*260.-abs(light.x)*3.8);
    col += dawn * sunrise * (.04+.96*smoothstep(-.025,.004,d));
  }
  col = mix(col, tint*dot(col, vec3(.22,.65,.13))*1.8,chapter*.55);
  if (daylight>0.) {
    // Light mode lifts the sky toward dawn while retaining contrast for white type.
    col += daylight * vec3(.014,.042,.082) * (.55+.45*screen.y) * (1.-edge);
    col += daylight * vec3(.048,.02,.005) * exp(-abs(d)*1.6);
  }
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
  const renderer = useThree(s=>s.gl);
  const earth = useLoader(KTX2Loader, "/orbit/earth.ktx2", loader => {
    // r187 resolves the matching Basis worker and WASM from the Three.js package.
    loader.setWorkerLimit(1).detectSupport(renderer);
  });
  const defines = useMemo(()=>({CLOUD_STEPS:isLowTier()?2:5}),[]);
  const noiseMap = useMemo(()=>makeNoise(),[]);
  const cloudAtlas = useCloudAtlas(noiseMap);
  useEffect(()=>()=>noiseMap.dispose(),[noiseMap]);
  const {earthRef, progressRef, workIndexRef, expIndexRef, pointerRef} = useJourneyProgress();
  const calm = useMemo(()=>prefersReducedMotion(),[]);
  const uniforms = useMemo(()=>({
    earthCenter:{value:new THREE.Vector2()},giant:{value:new THREE.Vector3()},axis:{value:0},
    ground:{value:new THREE.Vector2()},cityLock:{value:0},returnPhase:{value:0},
    tint:{value:new THREE.Color(project?.accent ?? "#ffffff")}, chapter:{value:project?1:0}, daylight:{value:0},
    cloudAtlas:{value:cloudAtlas}, earth:{value:earth}, noiseMap:{value:noiseMap}, aspect:{value:1}, seconds:{value:0},
    pass:{value:0}, longitude:{value:0}, tilt:{value:0}, sunTrack:{value:.42}, altitude:{value:0},
    orbit:{value:0}, exposure:{value:1}, sunrise:{value:0}, flight:{value:0},
    arrival:{value:0}, bank:{value:0}, globe:{value:new THREE.Vector3()}, drift:{value:new THREE.Vector2()}
  }),[earth,noiseMap,project,cloudAtlas]);
  const voyage = useRef({time:0, turns:0, follow:0, pitch:0, yaw:0});
  const start = useRef<number | null>(null);
  const grid=useMemo(()=>new THREE.PlaneGeometry(2,2,32,16).toNonIndexed(),[]);
  const sky=useRef<THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>>(null);
  const night=useRef<THREE.Mesh>(null);
  const clear=useRef<THREE.Mesh>(null);
  const nightSky=useRef<THREE.Mesh>(null);
  const returning=useRef<THREE.Group>(null);
  const returnSky=useRef<THREE.Group>(null);
  const materials=useMemo(()=>{
    // Draw the sky at the far plane after opaque objects and before
    // transparency. Hidden pixels fail the depth test before shading.
    const params={uniforms,vertexShader:vertex,fragmentShader:fragment,depthWrite:false,depthTest:true};
    const returnFragment=fragment.replace("/* RETURN_CLOUDS */",returnClouds(defines.CLOUD_STEPS));
    // The loader warms every child in each of the two return groups.
    // Keep their vertex coverage and uniforms shared across a reversal.
    const variants=project ? [] : (["light","sunrise","beforeDawn"] as const).map(name=>{
      const flags={...defines,RETURN_ORBIT:1,
        ...(name!=="light" && {DARK_THEME:1}),
        ...(name==="beforeDawn" && {BEFORE_DAWN:1})};
      return {
        name,
        planet:new THREE.ShaderMaterial({...params,fragmentShader:returnFragment,defines:flags}),
        space:new THREE.ShaderMaterial({...params,defines:{...flags,OPEN_SKY:1}})
      };
    });
    return {
      clear:new THREE.ShaderMaterial({...params,defines:{...defines,OPEN_SKY:1}}),
      day:new THREE.ShaderMaterial({...params,defines}),
      starlight:project ? null : new THREE.ShaderMaterial({...params,defines:{...defines,OPEN_SKY:1,NIGHT_SIDE:1}}),
      variants,
      dark:project ? null : new THREE.ShaderMaterial({...params,defines:{...defines,NIGHT_SIDE:1}})
    };
  },[uniforms,defines,project]);
  useEffect(()=>()=>{
    const {variants,...base}=materials;
    for(const m of Object.values(base))m?.dispose();
    for(const mode of variants){mode.planet.dispose();mode.space.dispose();}
  },[materials]);
  useEffect(()=>()=>grid.dispose(),[grid]);
  useFrame(({size,clock},rawDt)=>{
    const dt=project?rawDt:fx.delta;
    if(!sky.current)return;
    const u=sky.current.material.uniforms;
    const t = project ? clock.elapsedTime : fx.time;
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
    // sin(PI) leaves a positive residue after arrival. Clamp the exact
    // end of the flight so the settled sky can omit the solar pass.
    const glide = calm || p>=.746 ? 0 : aboutSpeed(p);
    const signal = calm || p>=.947 ? 0 : contactSpeed(p);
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
    // The eclipse sweeps past the lens, then recedes beyond the chapters.
    const wide=smooth((aspect-.58)/.9);
    const drift = u.drift.value;
    const scale = .149+.129*wide;
    const distance = project ? .74 : 1+.74*lift-1.23*enter-.32*next+.18*ascent-.08*home+.37*end;
    const cx = project ? -.86 : -.736-1.29*lift+.31*enter+2.57*next+.32*ascent-2.86*home+2.65*end;
    const cy = project ? .24 : .65-.062*wide+.61*lift-.71*enter-.12*next+.41*ascent-.04*home-.44*end;
    u.giant.value.set(cx*aspect + drift.x*.79+.038*Math.sin(u.seconds.value*.094)*auto,
      cy+drift.y+.035*Math.sin(u.seconds.value*.162)*auto,scale*distance);
    u.axis.value=.39+.039*Math.sin(u.seconds.value*.133)-.19*lift+.26*enter-.64*next+.39*home;
    earth.giantX=u.giant.value.x;
    earth.giantY=u.giant.value.y;
    earth.giantRadius=scale*distance;
    drift.x = THREE.MathUtils.damp(drift.x,calm?0:ptr.x*.046,3,dt);
    drift.y = THREE.MathUtils.damp(drift.y,calm?0:ptr.y*.027,3,dt);
    const {x,y,z} = u.globe.value;
    const c = Math.cos(u.bank.value), s = Math.sin(u.bank.value);
    earth.centerX = x*c - y*s + drift.x*.55;
    earth.centerY = x*s + y*c + drift.y*.55;
    earth.radius = z;
    u.earthCenter.value.set(earth.centerX,earth.centerY);
    // Invert the same spherical UV transform as the shader. Lock the
    // visible ground station to central Dhaka at each end of the last leg.
    const homeLock = smooth((p-.703)/.069)*(1-smooth((p-.81)/.045));
    const landing = smooth((p-.899)/.061);
    const lock = project ? 0 : homeLock+landing;
    u.cityLock.value = lock;
    if(night.current && clear.current && nightSky.current && returning.current && returnSky.current){
      const dark=pass===0 && lock===0 && u.sunrise.value===0;
      // The solar pass is identically zero after leaving the opening
      // orbit. Keep city lighting, cloud integration and dawn on return.
      sky.current.visible=pass>0;
      returning.current.visible=pass===0 && !dark;
      nightSky.current.visible=dark;
      clear.current.visible=pass>0;
      returnSky.current.visible=returning.current.visible;
      if(returning.current.visible){
        const mode=u.daylight.value!==0 ? "light" : u.sunrise.value===0 ? "beforeDawn" : "sunrise";
        for(const child of returning.current.children)child.visible=child.name===mode;
        for(const child of returnSky.current.children)child.visible=child.name===mode;
      }
      night.current.visible=dark;
    }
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
  return <>
    <mesh ref={clear} geometry={grid} material={materials.clear} renderOrder={90} frustumCulled={false}/>
    <mesh ref={sky} geometry={grid} material={materials.day} renderOrder={91} frustumCulled={false}/>
    {materials.dark && <mesh name="night" ref={night} visible={false} material={materials.dark}
      geometry={grid} renderOrder={91} frustumCulled={false}/>}
    {materials.starlight && <mesh name="night-sky" ref={nightSky} visible={false} material={materials.starlight}
      geometry={grid} renderOrder={90} frustumCulled={false}/>}
    {!project && <group name="return-orbit" ref={returning} visible={false}>
      {materials.variants.map(({name,planet})=><mesh key={name} name={name} material={planet}
        geometry={grid} renderOrder={91} frustumCulled={false}/>)}
    </group>}
    {!project && <group name="return-sky" ref={returnSky} visible={false}>
      {materials.variants.map(({name,space})=><mesh key={name} name={name} material={space}
        geometry={grid} renderOrder={90} frustumCulled={false}/>)}
    </group>}
  </>;
}
