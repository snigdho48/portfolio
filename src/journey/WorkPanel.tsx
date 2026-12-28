import { getSoftShadowTex } from "./softShadow";
import { useGrain } from "./alloy";
import { isCoarsePointer, isLowTier, prefersReducedMotion } from "@/utils/heroCapabilities";
import { useEffect, useMemo, useRef, useState } from "react";
import { fx } from "./scrollFx";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { useJourneyProgress } from "./JourneyProgressContext";
import { PANEL_FADE_START, panelPose, type PanelPose, type WorkPanelDatum } from "./workPath";
import { goToWorkIndex } from "./workScroll";
import { roundedRectGeometry, monitorFrame, monitorLayer } from "./shapes";
import { getRadialGlow } from "./glow";
import { getPanelVignette } from "./panelFx";
import { chapters } from "@/data/chapters";
import { projectStage, stageMotion } from "./projectStage";
import { hwFan, galleryExit } from "./transitions";


// Solid screens are composited last. Write only their safe interiors to
// the depth buffer before the sky and eleven cloud layers. A zero depth
// marks covered background for the film pass, never a real camera depth.
const coverVertex = `
void main(){
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  gl_Position.z=-gl_Position.w;
}`;
const coverFragment = "void main(){ gl_FragColor=vec4(0.); }";

const CW = 1280;
const CH = 800;

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Tasteful dashboard-skeleton texture carrying the [PLACEHOLDER] label. */
function makePlaceholderTexture(title: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = CW;
  canvas.height = CH;
  const ctx = canvas.getContext("2d")!;

  const bg = ctx.createLinearGradient(0, 0, CW, CH);
  bg.addColorStop(0, "#0d141a");
  bg.addColorStop(1, "#081015");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CW, CH);

  // sidebar
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  ctx.fillRect(0, 0, 210, CH);
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = i === 1 ? "rgba(31,227,194,0.28)" : "rgba(255,255,255,0.07)";
    rr(ctx, 26, 130 + i * 62, 158, 34, 10);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(31,227,194,0.7)";
  rr(ctx, 28, 44, 44, 44, 12);
  ctx.fill();

  // top bar
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  rr(ctx, 250, 36, 520, 46, 14);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.beginPath();
  ctx.arc(CW - 70, 59, 22, 0, Math.PI * 2);
  ctx.fill();

  // stat cards
  for (let i = 0; i < 3; i++) {
    const x = 250 + i * 330;
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    rr(ctx, x, 120, 300, 130, 18);
    ctx.fill();
    ctx.strokeStyle = "rgba(31,227,194,0.25)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    rr(ctx, x + 24, 146, 90, 12, 6);
    ctx.fill();
    ctx.fillStyle = "rgba(31,227,194,0.75)";
    rr(ctx, x + 24, 184, 140 + i * 18, 26, 8);
    ctx.fill();
  }

  // chart
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  rr(ctx, 250, 290, 610, 330, 20);
  ctx.fill();
  ctx.strokeStyle = "rgba(31,227,194,0.9)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const x = 280 + (i / 40) * 550;
    const y = 520 - 120 * Math.sin(i * 0.22 + 1) - i * 2.6 - 30 * Math.sin(i * 0.7);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.strokeStyle = "rgba(34,211,238,0.5)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const x = 280 + (i / 40) * 550;
    const y = 560 - 70 * Math.sin(i * 0.3) - i * 1.4;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // side list
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  rr(ctx, 890, 290, 340, 330, 20);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    rr(ctx, 916, 320 + i * 58, 220 - (i % 3) * 30, 14, 7);
    ctx.fill();
    ctx.fillStyle = "rgba(31,227,194,0.55)";
    rr(ctx, 1160, 318 + i * 58, 40, 18, 9);
    ctx.fill();
  }

  // label + title
  ctx.fillStyle = "#f5c84c";
  rr(ctx, 250, 664, 300, 56, 14);
  ctx.fill();
  ctx.fillStyle = "#1a1400";
  ctx.font = "bold 34px 'IBM Plex Sans', Arial, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText("[PLACEHOLDER]", 272, 693);
  ctx.fillStyle = "#f3f6f8";
  ctx.font = "bold 46px Syne, 'IBM Plex Sans', Arial, sans-serif";
  ctx.fillText(title, 580, 693, 640);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Compose a screenshot into a panel-shaped canvas, always showing the WHOLE image:
 * - images that already carry a device frame (e.g. Play Store phone shots) are shown as-is, no extra frame;
 * - desktop captures with a panel-like aspect fill the screen (tiny crop at most);
 * - everything else is contain-fit with letterboxing on a blurred, darkened backdrop.
 */
function makeShotTexture(img: HTMLImageElement, aspect: number, framed = false): THREE.CanvasTexture {
  const W = isLowTier() ? 864 : 1280;
  const H = Math.round(W / aspect);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const ia = iw / ih;

  if (ia >= 0.8) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#0c141a");
    bg.addColorStop(1, "#070b0f");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  }

  const phone = ia < 0.8;
  // Round 15: never cover-crop - every desktop capture is contain-fitted with the same padding
  const near = false as boolean;

  if (!near && !phone) {
    // blurred, darkened copy of the capture as a glass backdrop
    const sc = Math.max(W / iw, H / ih) * 1.25;
    ctx.save();
    // Diffuse a tiny copy behind the original full-resolution capture.
    const backing=document.createElement("canvas");
    backing.width=32;
    backing.height=Math.round(32*H/W);
    const small=backing.getContext("2d")!;
    small.scale(backing.width/W,backing.height/H);
    small.drawImage(img,(W-iw*sc)/2,(H-ih*sc)/2,iw*sc,ih*sc);
    ctx.globalAlpha=.42;
    ctx.imageSmoothingQuality="high";
    ctx.drawImage(backing,0,0,W,H);
    ctx.restore();
    ctx.fillStyle = "rgba(6,10,13,0.38)";
    ctx.fillRect(0, 0, W, H);
  }

  if (phone && framed) {
    // already a device frame / marketing mock-up: fit whole, no extra bezel
    const sc = Math.min((W * 0.96) / iw, (H * 0.96) / ih);
    const dw = iw * sc;
    const dh = ih * sc;
    const x = (W - dw) / 2;
    const y = (H - dh) / 2;
    ctx.save();
    rr(ctx, x, y, dw, dh, Math.min(dw, dh) * 0.04);
    ctx.clip();
    ctx.drawImage(img, x, y, dw, dh);
    ctx.restore();
  } else if (phone) {
    const ph = H * 0.96;
    const bz = ph * 0.02;
    const sh = ph - bz * 2;
    const sw = sh * ia;
    const pw = sw + bz * 2;
    const x = (W - pw) / 2;
    const y = (H - ph) / 2;
    const r = ph * 0.075;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.7)";
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = "#0a0e11";
    rr(ctx, x, y, pw, ph, r);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#1a2227";
    rr(ctx, x + pw - 1, y + ph * 0.24, 4, ph * 0.09, 2);
    ctx.fill();
    rr(ctx, x + pw - 1, y + ph * 0.36, 4, ph * 0.15, 2);
    ctx.fill();
    ctx.save();
    rr(ctx, x + bz, y + bz, sw, sh, r - bz);
    ctx.clip();
    ctx.drawImage(img, x + bz, y + bz, sw, sh);
    const gl = ctx.createLinearGradient(x, y, x + pw, y + ph * 0.6);
    gl.addColorStop(0, "rgba(255,255,255,0.10)");
    gl.addColorStop(0.35, "rgba(255,255,255,0)");
    ctx.fillStyle = gl;
    ctx.fillRect(x, y, pw, ph);
    ctx.restore();
    ctx.fillStyle = "#020304";
    ctx.beginPath();
    ctx.arc(x + pw / 2, y + bz + ph * 0.026, ph * 0.0125, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(201,255,246,0.45)";
    ctx.lineWidth = 2;
    rr(ctx, x, y, pw, ph, r);
    ctx.stroke();
  } else if (near) {    const sc = Math.max(W / iw, H / ih);
    ctx.drawImage(img, (W - iw * sc) / 2, (H - ih * sc) / 2, iw * sc, ih * sc);
  } else {
    const m = 0.014;
    const sc = Math.min((W * (1 - 2 * m)) / iw, (H * (1 - 2 * m)) / ih);
    const dw = iw * sc;
    const dh = ih * sc;
    const x = (W - dw) / 2;
    const y = (H - dh) / 2;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = "#05080b";
    rr(ctx, x, y, dw, dh, 14);
    ctx.fill();
    ctx.restore();
    ctx.save();
    rr(ctx, x, y, dw, dh, 14);
    ctx.clip();
    ctx.drawImage(img, x, y, dw, dh);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.userData.phone = phone;
  return tex;
}
/** CSS-style "cover" fit, anchored to the top of the image. */
function coverFit(tex: THREE.Texture, aspect: number) {
  const img = tex.image as { width: number; height: number } | undefined;
  if (!img?.width) return;
  const ia = img.width / img.height;
  tex.repeat.set(1, 1);
  tex.offset.set(0, 0);
  if (ia > aspect) {
    tex.repeat.x = aspect / ia;
    tex.offset.x = (1 - tex.repeat.x) / 2;
  } else {
    tex.repeat.y = ia / aspect;
    tex.offset.y = 1 - tex.repeat.y;
  }
}

export default function WorkPanel({ data }: { data: WorkPanelDatum }) {
  const group = useRef<THREE.Group>(null);
  const tilt = useRef(new THREE.Vector2());
  const previous = useRef<number | null>(null);
  const bank = useRef(0);
  const calm = useMemo(() => prefersReducedMotion(), []);
  const hoverRef = useRef(false);
  const TOUCH = useMemo(() => isCoarsePointer(), []); // no hover on touch: the front panel previews on its own
  const hoverMix = useRef(0);
  const lite = isLowTier();
  const altTex = useRef<THREE.Texture[]>([]);
  const altLoading = useRef(false);
  const nextPreview = useRef(0);
  const previewRequest=useRef<HTMLImageElement|null>(null);
  const motion=useMemo(stageMotion,[]);
  const cycleT = useRef(0);
  const cycleIdx = useRef(0);
  const screenShader = useRef<THREE.WebGLProgramParametersWithUniforms | null>(null);
  const dofOn = useMemo(() => !isLowTier(), []);
  const pose = useRef<PanelPose>({
    x: 0, y: 0, z: 0, rotY: 0, bright: 1, fade: 1, front: 0, scale: 1,
  });
  const mats = useRef<Record<string, THREE.Material | null>>({});
  const { startFlyTo, flyActiveRef, workIndexRef, pointerRef, progressRef } = useJourneyProgress();
  const { width: w, height: h, index } = data;

  const accent = chapters[data.slug].accent;
  const grain = useGrain();
  const stageRef = useRef<THREE.Mesh>(null);
  const occluder = useRef<THREE.Mesh>(null);
  const geoms = useMemo(
    () => ({
      rim: monitorLayer(w+.105,h+.105,.212),
      frame: monitorFrame(w,h),
      stage: projectStage(data.slug,accent),
      screen: roundedRectGeometry(w, h, 0.16),
      back: monitorLayer(w + 0.076, h + 0.076, 0.198),
    }),
    [w, h, data.slug, accent],
  );
  useEffect(
    () => () => Object.values(geoms).forEach((g) => g.dispose()),
    [geoms],
  );

  const [map, setMap] = useState<THREE.Texture | null>(null);
  // Upload one cover at a time before the gallery enters the frustum.
  // A canvas-to-GPU upload for eight full-size images in one frame stalls the lens dive.
  const renderer = useThree(s=>s.gl);
  useEffect(()=>{
    if(!map)return;
    const id=window.setTimeout(()=>renderer.initTexture(map),40+index*104);
    return ()=>window.clearTimeout(id);
  },[map,renderer,index]);
  const phone = !!map?.userData.phone;
  const phoneRef = useRef(false);
  useEffect(() => {
    phoneRef.current = phone;
  }, [phone]);
  useEffect(() => {
    let cancelled = false;
    let owned: THREE.Texture | null = null;
    if (data.isPlaceholder) {
      owned = makePlaceholderTexture(data.title);
      coverFit(owned, w / h);
       
      setMap(owned);
    } else {
      const im = new Image();
      im.decoding = "async";
      im.onload = () => {
        if (cancelled) return;
        const tex = makeShotTexture(im, w / h, data.coverFramed);
        owned = tex;
        setMap(tex);
      };
      im.onerror = () => {
        if (cancelled) return;
        owned = makePlaceholderTexture(data.title);
        coverFit(owned, w / h);
        setMap(owned);
      };
      const begin=window.setTimeout(()=>{im.src=data.coverSrc},index*90);
      return ()=>{
        cancelled=true;
        window.clearTimeout(begin);
        im.onload=im.onerror=null;
        owned?.dispose();
      };
    }
    return () => {
      cancelled = true;
      owned?.dispose();
    };
  }, [data.coverSrc, data.coverFramed, data.isPlaceholder, data.title, w, h,index]);

  useEffect(() => {
    const list = altTex.current;
    return () => {
      if(previewRequest.current)previewRequest.current.onload=previewRequest.current.onerror=null;
      previewRequest.current=null;
      altLoading.current=false;
      nextPreview.current=0;
      list.forEach((t) => t.dispose());
      list.length = 0;
    };
  }, []);
  /** Cheap depth-of-field: bias the mip level of the screenshot by how far back the panel is queued. */
  const dofCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uBias = { value: 0 };
    shader.fragmentShader = "uniform float uBias;\n" + shader.fragmentShader.replace("#include <map_fragment>", "#ifdef USE_MAP\n vec4 sampledDiffuseColor = texture2D( map, vMapUv, uBias );\n diffuseColor *= sampledDiffuseColor;\n#endif");
    screenShader.current = shader;
  };

  const glow = getRadialGlow();
  const vig = getPanelVignette();

  useFrame(() => {
    const delta=fx.delta;
    const g = group.current;
    if (!g || !g.parent?.visible) {
      previous.current=null;
      return;
    }
    // Hero -> Work: panels arrive ALONG the light path (queued far back on it, sliding forward into place)
    const flying = flyActiveRef.current;
    const fan = flying ? 1 : hwFan(progressRef.current);
    const exit = flying ? 0 : galleryExit(progressRef.current);
    const centre = workIndexRef.current - (1 - fan) * 3.2 + exit;
    const offset = index - centre;
    const o = panelPose(offset, pose.current);
    const speed = previous.current === null ? 0 : (previous.current - offset) / Math.max(.001,delta);
    previous.current = offset;
    if (o.fade <= 0.002) {
      if (g.visible) g.visible = false;
      return;
    }
    if (!g.visible) g.visible = true;

    const settled = Math.abs(offset) < .12 && Math.abs(speed) < .32;
    const preview = !calm && (hoverRef.current || TOUCH) && settled;
    hoverMix.current = THREE.MathUtils.damp(hoverMix.current, preview ? 1 : 0, 7, delta);
    // Hover: short live preview cycling through the project's other screenshots
    const hot = hoverMix.current > .8;
    // Decode just one picture ahead of the carousel. Avoid a burst of
    // canvas copies and mip uploads as the pointer crosses the gallery.
    if (hot && !altLoading.current && cycleIdx.current===altTex.current.length
        && nextPreview.current<data.altSrcs.length) {
      altLoading.current=true;
      const im=new Image();
      previewRequest.current=im;
      im.decoding="async";
      im.src=data.altSrcs[nextPreview.current++];
      void im.decode().then(()=>{
        if(previewRequest.current!==im)return;
        const preview=makeShotTexture(im,w/h,data.coverFramed);
        renderer.initTexture(preview);
        altTex.current.push(preview);
      },()=>{/* Skip a missing preview. The cover remains available. */}).finally(()=>{
        if(previewRequest.current===im)altLoading.current=false;
      });
    }
    const scr = mats.current.screen as THREE.MeshBasicMaterial | null;
    if (scr && map) {
      const list = altTex.current;
      if (hot && list.length) {
        cycleT.current += delta;
        if (cycleT.current > 2.8) {
          cycleT.current = 0;
          cycleIdx.current = (cycleIdx.current + 1) % (list.length + 1);
        }
      } else if (!hot) {
        cycleIdx.current = 0;
        cycleT.current = 0;
      }
      const want = cycleIdx.current === 0 ? map : (list[cycleIdx.current - 1] ?? map);
      if (scr.map !== want) {
        scr.map = want;
      }
    }
    // Single-screenshot projects: hover gives a slow zoom + pan "live preview" of the same capture
    const cur = scr?.map;
    if (map && cur && !data.altSrcs.length && !phoneRef.current) {
       
      const base = (cur.userData.panBase ??= { rx: cur.repeat.x, ry: cur.repeat.y, ox: cur.offset.x, oy: cur.offset.y });
      const k = hoverMix.current;
      const z = 1 + 0.065 * k;
      const sx = base.rx - base.rx / z;
      const sy = base.ry - base.ry / z;
      const px = 0.5 + 0.5 * Math.sin(fx.t * 0.8);
      const py = 0.5 + 0.5 * Math.sin(fx.t * 0.55 + 1.3);
      cur.repeat.set(base.rx / z, base.ry / z);
      cur.offset.set(base.ox + sx * px, base.oy + sy * py);
    }
    const sh = screenShader.current;
    if (sh) sh.uniforms.uBias.value = dofOn ? (1 - Math.min(1, o.front)) * 2.4 : 0;
    // A slight lean carries momentum into the curves, then relaxes at rest.
    // Keep the centre on the ribbon, even through a direction change.
    const lean = calm || flying ? 0 : Math.tanh(speed * .46);
    bank.current = THREE.MathUtils.damp(bank.current, lean, 10, delta);
    const turn = bank.current;
    const px = tilt.current.x = THREE.MathUtils.damp(tilt.current.x, calm || TOUCH ? 0 : pointerRef.current.x, 6, delta);
    const py = tilt.current.y = THREE.MathUtils.damp(tilt.current.y, calm || TOUCH ? 0 : pointerRef.current.y, 6, delta);
    // The final screen continues down the same outgoing arc as every other project.
    const trMul = (1 - THREE.MathUtils.smoothstep(exit, .29, .86)) * (flying ? 1 : THREE.MathUtils.smoothstep(progressRef.current,.144,.174));
    g.position.set(o.x, o.y, o.z);
    g.rotation.set(
      -py * .06 * o.front + turn * .05,
      o.rotY + px * .085 * o.front - turn * .08,
      turn * .065 * Math.tanh((offset - 2.5) * .9),
    );
    g.scale.setScalar(o.scale * (1 + hoverMix.current * 0.035));

    const m = mats.current;
    const fd = o.fade * trMul;
    const b = o.bright;
    const fr = o.front;
    const set = (k: string, mul: number) => {
      const mm = m[k];
      if (mm) {
        mm.visible=mul>0;
        mm.userData.mul = mul;
      }
    };
    set("glow", fd * (0.4 + 0.4 * fr) * (0.5 + 0.5 * b));
    const nf = phoneRef.current ? 0 : 1; // phone captures: no landscape panel frame
    const reveal = THREE.MathUtils.smoothstep(fr,.52,.98);
    motion.lift.value=reveal;
    motion.inspect.value=hoverMix.current;
    motion.scan.value=calm?-3:THREE.MathUtils.lerp(-1.6,1.6,px*.5+.5)*hoverMix.current+
      ((fx.t*.85+index)%5-2.5)*(1-hoverMix.current);
    if(stageRef.current){
      stageRef.current.visible = reveal>.005;
      stageRef.current.rotation.x=.22+(1-reveal)*.26;
      stageRef.current.position.y = -h*.5-.11-.37*reveal;
    }
    set("stage", fd*reveal);
    // The unlit rim is the visible edge at a distance. Skip the
    // subpixel brushed metal bevel once it recedes along the track.
    const detail=1-THREE.MathUtils.smoothstep(-o.z,19,30);
    // During an opaque pass the display fully covers the centre of the
    // brushed metal. Keep the complete backing during fades and fly-ins.
    const covered=!flying && fd===1 && progressRef.current>=.18 && progressRef.current<=.22;
    geoms.frame.setDrawRange(0,covered ? geoms.frame.attributes.position.count-6 : Infinity);
    geoms.rim.setDrawRange(0,covered ? geoms.rim.index!.count-6 : Infinity);
    const solid=covered && map && cur && !cur.userData.phone;
    // Depth along the gallery is monotonic. Only the nearest completely
    // opaque display can mask other panels. The leaving panel, its own
    // glass and the screen image must still composite in their usual order.
    const front=Math.ceil(centre-PANEL_FADE_START);
    const mask=!!solid && index===front;
    if(occluder.current)occluder.current.visible=mask;
    const base=100+(40+o.z)*2;
    let behindScreen=true;
    for(let j=0;j<g.children.length;j++){
      const child=g.children[j] as THREE.Mesh;
      if(child===occluder.current)continue;
      child.renderOrder=base+j*.1;
      const material=child.material as THREE.Material;
      if(material===m.screen)behindScreen=false;
      material.depthWrite=false;
      material.depthTest=covered && (index>front || (mask && behindScreen));
    }
    geoms.back.setDrawRange(0,solid ? geoms.back.index!.count-6 : Infinity);
    set("frame",fd*nf*detail);
    set("rim",fd*nf*(.2+.62*fr));
    set("glass",fr<.035?0:fd*nf*fr);
    set("back", fd * nf);
    set("screen", map ? fd : 0);
    set("vig", fd * nf * .25);
    const sm = m.screen as THREE.MeshBasicMaterial | null;
    if (sm) sm.color.setScalar(phoneRef.current ? 0.7 + 0.3 * b : 0.09 + 0.87 * b);
  });

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    const g = group.current;
    if (!g?.parent?.visible || !g.visible) return;
    e.stopPropagation();
    if (flyActiveRef.current) return;
    if (pose.current.front > 0.6) {
      // world-space target from the live transform, so the station's portrait scale/shift is respected
      const wp = g.getWorldPosition(new THREE.Vector3());
      const wq = g.getWorldQuaternion(new THREE.Quaternion());
      const ws = g.getWorldScale(new THREE.Vector3()).x;
      const nrm = new THREE.Vector3(0, 0, 1).applyQuaternion(wq);
      startFlyTo({ slug: data.slug, position: wp.clone().addScaledVector(nrm, 4.4 * Math.max(0.5, ws)), lookAt: wp });
    } else {
      goToWorkIndex(index);
    }
  };

  const reg = (k: string) => (el: THREE.Material | null) => {
    mats.current[k] = el;
  };

  return (
    <group
      ref={group}
      position={data.position}
      rotation={[0, data.rotY, 0]}
      onClick={onClick}
      onPointerOver={(e) => {
        if (!group.current?.parent?.visible) return;
        e.stopPropagation();
        hoverRef.current = true;
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        hoverRef.current = false;
        document.body.style.cursor = "";
      }}
    >
      {/* soft teal glow behind the glass */}
      <sprite position={[0, 0, -0.2]} scale={[w * 1.7, h * 1.9, 1]}>
        <spriteMaterial ref={reg("glow")} map={glow} color={accent} transparent opacity={0.055} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
      </sprite>
      {lite ? null : (
        <sprite position={[0, -h * 0.66, -0.12]} scale={[w * 1.15, h * 0.26, 1]}>
          <spriteMaterial map={getSoftShadowTex()} transparent opacity={0.34} depthWrite={false} fog={false} />
        </sprite>
      )}
      <mesh ref={stageRef} geometry={geoms.stage} position-z={.01} rotation-x={.22} raycast={()=>null}>
        <meshStandardMaterial onBeforeCompile={motion.compile} ref={reg("stage")} vertexColors metalness={.38} roughness={.35} transparent depthWrite={false}/>
      </mesh>
      <mesh geometry={geoms.frame} position-z={-.112}>
        <meshStandardMaterial ref={reg("frame")} color="#b8cad8" metalness={.93} roughness={.36} roughnessMap={grain} transparent depthWrite={false}/>
      </mesh>
      <mesh geometry={geoms.rim} position-z={-.029}>
        <meshBasicMaterial ref={reg("rim")} color={accent} transparent depthWrite={false}/>
      </mesh>
      <mesh geometry={geoms.back} position={[0, 0, -0.02]}>
        <meshBasicMaterial ref={reg("back")} color="#111e24" transparent opacity={1} />
      </mesh>
      <mesh geometry={geoms.screen}>
        <meshBasicMaterial ref={reg("screen")} map={map ?? glow} color="#ffffff" toneMapped={false} transparent depthWrite={false} alphaTest={0.01} onBeforeCompile={dofCompile} />
      </mesh>
      <mesh geometry={geoms.screen} position-z={.005}>
        <meshPhysicalMaterial ref={reg("glass")} color="#1d3747" metalness={0} ior={1.52} clearcoat={.68} clearcoatRoughness={.09}
          roughness={.14} envMapIntensity={1.2} transparent opacity={.083} depthWrite={false}/>
      </mesh>
      {/* inner vignette + top-edge glass highlight (no flat veil) */}
      <mesh geometry={geoms.screen} position={[0, 0, 0.008]}>
        <meshBasicMaterial ref={reg("vig")} map={vig} transparent depthWrite={false} toneMapped={false} fog={false} />
      </mesh>
      {/* Stay inside the rounded bezel even at oblique angles. */}
      <mesh ref={occluder} visible={false} renderOrder={-120} raycast={()=>null}>
        <planeGeometry args={[w-.14,h-.14]} />
        <shaderMaterial vertexShader={coverVertex} fragmentShader={coverFragment}
          colorWrite={false} depthTest depthWrite />
      </mesh>
    </group>
  );
}
