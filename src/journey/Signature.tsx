import { fx } from "./scrollFx";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useGrain } from "./alloy";
import { departure, chase, trailEnd } from "./departure";
import type { CareerFlight } from "./careerFlight";
import LightTrail from "./LightTrail";
import Aperture from "./Aperture";
import * as THREE from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
// Six original Helvetiker Bold outlines from Three.js r170, including the font license.
import typeface from "./signature.typeface.json?raw";
import { useJourneyProgress } from "./JourneyProgressContext";
import { smooth } from "./layout";
import { getRadialGlow } from "./glow";
import { scrollNav } from "./scrollNav";
import { prefersReducedMotion } from "@/utils/heroCapabilities";

const font = new FontLoader().parse(JSON.parse(typeface));

// Model the letters around individual pivots so each face catches the light
// at a different angle as it settles into the wordmark.
function buildWord() {
  const letters = [];
  let cursor = 0;
  for (const letter of "SNIGDH") {
    const geometry = new THREE.ExtrudeGeometry(font.generateShapes(letter, 1), {
      depth: .17, bevelSegments: 5, bevelSize: .017, bevelThickness: .022, curveSegments: 16
    });
    geometry.center();
    geometry.computeBoundingBox();
    const width = geometry.boundingBox!.max.x * 2;
    letters.push({ geometry, x: cursor + width / 2 });
    cursor += width + .182;
  }
  const width = cursor + 1.05;
  return { letters, width, lensX: width / 2 - .525 };
}
const word = buildWord();

// The travelling softbox is additional incident radiance. Three's physical
// lighting model applies the same BRDF as the prefiltered environment and
// directional lights, including at the bevels during the camera dive.
function signatureMetal(grain: THREE.Texture | null, offset: number, time: THREE.Uniform<number>, sweep: THREE.Uniform<number>) {
  const metal = new THREE.MeshStandardMaterial({
    color:"#e6f3fa", metalness:.96, roughness:.34, roughnessMap:grain,
    envMapIntensity:.105, fog:false
  });
  metal.onBeforeCompile = shader => {
    shader.uniforms.uTime = time;
    shader.uniforms.uSweep = sweep;
    shader.uniforms.uOffset = {value:offset};
    shader.vertexShader = "varying vec3 vAlloy;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n vAlloy = mat3(modelMatrix)*position / length(modelMatrix[0].xyz);"
    );
    shader.fragmentShader = /* glsl */ `
      uniform float uTime, uOffset, uSweep;
      varying vec3 vAlloy;
    ` + shader.fragmentShader.replace("#include <lights_fragment_maps>", /* glsl */ `
      #include <lights_fragment_maps>
      vec3 bounce = reflect(-geometryViewDir, geometryNormal);
      float x = vAlloy.x + uOffset;
      float y = vAlloy.y + .41*(bounce.y-.34) + .042*sin(1.26*x+uTime*.32);
      float facing = smoothstep(-.18,.76,bounce.z);
      float blur = material.roughness;
      float key = smoothstep(-.19-blur*.48,.33+blur*.31,y);
      float horizon = exp(-abs(y+.47)/(.035+.27*blur));
      float travel = exp(-abs(x - uSweep + y*.37 + .33*bounce.x)*5.);
      vec3 panel = mix(vec3(.027,.064,.092),vec3(1.12,1.16,1.19),key);
      panel += mix(vec3(.18,.57,.89),vec3(.8,.49,.24),smoothstep(-1.,3.,x))*horizon;
      panel += vec3(.38,.72,.86)*travel;
      float edge = exp(-abs(bounce.z-.24)*6.);
      radiance += panel*facing + vec3(.49,1.04,1.17)*edge;
    `);
  };
  return metal;
}

function Lens({ hover, metal }: { hover: RefObject<boolean>; metal: THREE.MeshStandardMaterial }) {
  const glow = useRef<THREE.SpriteMaterial>(null);
  const {progressRef} = useJourneyProgress();
  useFrame(()=>{
    if (glow.current) glow.current.opacity = .85*(1-smooth((progressRef.current-.03)/.042));
  });
  const spokes = useMemo(() => {
    const positions = [];
    for (let i = 0; i < 108; i++) {
      const angle = i * Math.PI / 54;
      for (const radius of [.349, i % 9 === 0 ? .403 : .373]) {
        positions.push(radius * Math.cos(angle), radius * Math.sin(angle), .106);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
    return geo;
  },[]);
  const sleeve = useMemo(() => {
    const shape = new THREE.Shape();
    shape.absarc(0,0,.512,0,Math.PI*2,false);
    const hole = new THREE.Path();
    hole.absarc(0,0,.407,0,Math.PI*2,true);
    shape.holes.push(hole);
    return new THREE.ExtrudeGeometry(shape, {
      depth:.16, curveSegments:64, bevelSegments:4, bevelSize:.013, bevelThickness:.02
    }).center();
  },[]);
  return <group>
    <Aperture hover={hover}/>
    <mesh geometry={sleeve} material={metal}/>
    <lineSegments geometry={spokes}><lineBasicMaterial color="#b4fff9"/></lineSegments>
    <mesh rotation={[Math.PI/2,0,0]} position={[0,0,-.31]}>
      <cylinderGeometry args={[.405,.405,.804,96,1,true]}/>
      <meshStandardMaterial color="#112530" metalness={.64} roughness={.44} side={THREE.DoubleSide}/>
    </mesh>
    {Array.from({length:10},(_,i)=>
      <mesh key={i} position={[0,0,.092 - i*.086]}>
        <torusGeometry args={[i===0?.338:.385,i===0?.012:.006,6,96]}/>
        <meshBasicMaterial color={i%3===0?"#64fff1":"#28646b"} toneMapped={false}/>
      </mesh>
    )}
    <sprite position={[0,0,-.32]} scale={[.88,.88,1]}>
      <spriteMaterial ref={glow} map={getRadialGlow()} color="#26fff5" opacity={.85} transparent blending={THREE.AdditiveBlending} depthWrite={false}/>
    </sprite>
  </group>
}

// A fixed optical axis through the O. The camera arrives on-axis before
// crossing the bevel, then rejoins the existing Work camera at z = -40.
export default function Signature({crossing}:{crossing:CareerFlight}) {
  const { progressRef, pointerRef } = useJourneyProgress();
  const root = useRef<THREE.Group>(null);
  const lens = useRef<THREE.Group>(null);
  const entry = useRef<number | null>(null);
  const hover = useRef(false);
  const yaw = useRef(0);
  const calm = useMemo(()=>prefersReducedMotion(), []);
  const grain = useGrain();
  const finish = useMemo(()=>{
    const time = new THREE.Uniform(0), sweep = new THREE.Uniform(-6);
    const letters = word.letters.map(({x})=>signatureMetal(grain,x-word.width/2,time,sweep));
    const sleeve = signatureMetal(grain,word.lensX,time,sweep);
    return { letters, sleeve, update(seconds:number, position:number){
      time.value = seconds;
      sweep.value = position;
    }};
  },[grain]);
  useEffect(()=>()=>{
    finish.letters.forEach(m=>m.dispose());
    finish.sleeve.dispose();
  },[finish]);
  const size = useThree(s => s.size);
  const aspect = size.width / size.height;
  const scale = Math.min(1.49, 7.08 * aspect * (.74 + .14 * (1-smooth((aspect-.7)/.72))) / word.width);
  const centerY = aspect < 1 ? 1.38 : 1.32;
  const lensX = word.lensX * scale;
  const path = useMemo(()=>departure(size.width,size.height,lensX,centerY),[size.width,size.height,lensX,centerY]);
  useFrame(({ camera, gl }) => {
    const dt=fx.delta;
    const group = root.current;
    if (!group || !lens.current) return;
    if (!gl.domElement.dataset.ready) gl.domElement.dataset.ready = "true";
    const p = progressRef.current;
    group.visible = p < .102;
    if (p > .012) hover.current = false;
    if (p >= .2) return;
    group.position.set(0, centerY, 0);
    group.scale.setScalar(scale);
    const time = fx.time;
    const loading = document.documentElement.dataset.loader === "on";
    if (!loading && entry.current === null) entry.current = time;
    const since = entry.current === null ? 0 : time - entry.current;
    const opening = calm || p > .005 || !document.documentElement.hasAttribute("data-intro") ? 2 : since;
    const align = smooth(p / .052);
    const tilt = 1 - align;
    group.rotation.x = -.105 * tilt;
    yaw.current=THREE.MathUtils.damp(yaw.current,pointerRef.current.x*.058,6,dt);
    group.rotation.y = calm ? 0 : yaw.current*tilt;
    lens.current.rotation.z = calm ? 0 : time * .22 + align * 1.6;
    const sweep = calm ? 9 : opening < 1.99
      ? -5.9 + opening * 6.3
      : 7.2 - 14.4 * smooth((Math.max(0,since-2)%16)/9.5);
    finish.update(calm ? 0 : time, sweep);
    group.children.forEach((letter, index)=>{
      const elapsed = THREE.MathUtils.clamp((opening - .068 * index) / 1.18,0,1);
      const settle = 1 - (1-elapsed)**3;
      letter.rotation.x = (1-settle) * -.94;
      letter.rotation.y = (1-settle) * (.68 - index*.2);
      letter.position.z = (1-settle) * (3.9 - index * .27);
    });
    if (calm || p <= 0) return;
    const travel = smooth((p - .008) / .058);
    const passage = smooth((p - .05) / .047);
    const exit = chase(p);
    const z = 8.5 + (scale * 1.15 - 8.5) * travel - scale * 2.15 * passage;
    const blend = smooth(p / .03) * (1 - smooth((p - .165) / .035));
    const pointer = pointerRef.current;
    // Blend both the pose and the heading. The regular camera can still
    // be catching up in depth when the exit is reached on a fast scroll.
    baseRotation.copy(camera.quaternion);
    // Track just above the luminous spline. Looking ahead rounds each
    // turn and lets us see the light at our feet and the next bend at once.
    path.curve.getPoint(exit*.75, target);
    const follow = smooth((p-.078)/.025) * (1-smooth((p-.135)/.044));
    target.x += (yaw.current * 3.8 - lensX) * tilt;
    target.y += (2.1 - centerY + pointer.y*.132) * tilt + 2.55*follow;
    target.z += z*(1-exit);
    camera.position.lerp(target,blend);
    path.curve.getPoint(exit*.75+.16, ahead);
    path.curve.getPoint(trailEnd(p), lead);
    const focus = follow*.68;
    const aim = smooth((p-.072)/.03) * (1-smooth((p-.14)/.035)) * .36;
    const leadDepth = Math.max(1,target.z-lead.z);
    camera.lookAt(
      target.x + THREE.MathUtils.lerp((ahead.x-target.x)*focus,8.5*(lead.x-target.x)/leadDepth,aim),
      target.y - 1.6*tilt + THREE.MathUtils.lerp((ahead.y-target.y)*focus,8.5*(lead.y-target.y)/leadDepth,aim),
      target.z - 8.5,
    );
    camera.rotateZ(.078*Math.sin(align*Math.PI) + .128*Math.sin(exit*Math.PI*2)*follow);
    camera.quaternion.slerp(baseRotation, 1 - blend);
  }, -2);
  return <>
  <group ref={root}>
    {word.letters.map(({geometry,x},index)=>
      <mesh key={index} geometry={geometry} material={finish.letters[index]} position={[x-word.width/2,0,0]}/>
    )}
    <group ref={lens} position={[word.lensX,0,0]}>
      <Lens hover={hover} metal={finish.sleeve}/>
      <mesh position={[0,0,.12]}
        onPointerOver={() => { hover.current = true; }}
        onPointerOut={() => { hover.current = false; }}
        onClick={event => {
        if (!root.current?.visible || progressRef.current > .012) return;
        event.stopPropagation();
        scrollNav.toSection("work");
      }}>
        <circleGeometry args={[.53,48]}/>
        <meshBasicMaterial transparent opacity={0} depthWrite={false}/>
      </mesh>
    </group>
  </group>
  {!calm && <LightTrail path={path} crossing={crossing}/>}
  </>;
}
const lead = new THREE.Vector3();
const ahead = new THREE.Vector3();
const target = new THREE.Vector3();
const baseRotation = new THREE.Quaternion();
