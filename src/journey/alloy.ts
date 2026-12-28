import { createContext, useContext } from "react";
import * as THREE from "three";
import { mulberry32 } from "./rng";

export const Grain = createContext<THREE.DataTexture | null>(null);
export function useGrain() {
  return useContext(Grain);
}

// Single-light GGX for procedural surfaces that have their own lighting
// space. Their view direction is approximated by the camera axis, +Z.
export const directBRDF = /* glsl */ `
vec3 directSurface(vec3 base, float metal, float rough, vec3 N, vec3 L) {
  vec3 H = normalize(L + vec3(0.,0.,1.));
  float nl = max(0., dot(N,L));
  float nv = max(.001, N.z);
  float nh = max(0., dot(N,H));
  float alpha = rough*rough;
  float a2 = alpha*alpha;
  float d = nh*nh*(a2-1.)+1.;
  float distribution = a2/(3.141593*d*d);
  float k = .5*alpha;
  float visibility = .25/(mix(nl,1.,k)*mix(nv,1.,k));
  vec3 f0 = mix(vec3(.04),base,metal);
  vec3 F = f0 + (1.-f0)*pow(max(0.,1.-H.z),5.);
  vec3 diffuse = (1.-F)*(1.-metal)*base*.31831;
  return nl*(diffuse + F*(distribution*visibility));
}
`;

// One repeatable machining pattern for the whole scene. Red stores height,
// green stores roughness. Mip filtering keeps fine strokes stable in motion.
export function makeGrain() {
  const width = 128, height = 256;
  const random = mulberry32(4921);
  const data = new Uint8Array(width * height * 2);
  for (let y = 0; y < height; y++) {
    const streak = random() - .5;
    const phase = random() * 2 * Math.PI;
    for (let x = 0; x < width; x++) {
      const cut = streak * (.63 + .24 * Math.cos(x * Math.PI * 2 / width + phase))
        + .34 * (random() - .5);
      const i = (y * width + x) * 2;
      data[i] = 128 + 160 * cut;
      data[i + 1] = 190 + 102 * cut;
    }
  }
  const map = new THREE.DataTexture(data, width, height, THREE.RGFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

// Project after indexing so the metal keeps its shared vertices. A small
// shear continues the grain from the face around the sides of the bevel.
export function machineUV(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute("position");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i*2] = (p.getX(i) + .45 * p.getZ(i)) * .48;
    uv[i*2+1] = (p.getY(i) + .75 * p.getZ(i)) * .48;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
