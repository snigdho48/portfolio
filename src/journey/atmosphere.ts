import * as THREE from "three";

// A telephoto camera sees the same column of air all the way around
// a sphere. Tabulate the column once, then light it from the moving sun.
// Distances are in planet radii. The two scale heights are exaggerated
// for the shot so the aerosol layer remains visible on small screens.
const width = 1024;
const span = .32;
const molecularHeight = .009;
const aerosolHeight = .0017;
const steps = 64;

function column(height: number) {
  const impact = 1 + height;
  const near = Math.sqrt(Math.max(0, 1 - impact * impact));
  const far = Math.sqrt((1 + span / 2) ** 2 - impact * impact);
  const step = (far - near) / steps;
  let rayleigh = 0, mie = 0;
  for (let i = 0; i < steps; i++) {
    const z = near + (i + .5) * step;
    const altitude = Math.sqrt(impact * impact + z * z) - 1;
    // A faint high-altitude tail softens the transition into space.
    rayleigh += Math.exp(-altitude / molecularHeight) + .025 * Math.exp(-altitude / .032);
    mie += Math.exp(-altitude / aerosolHeight);
  }
  // The surface obscures the back half of the ray below the horizon.
  // Smooth the tangent over a narrow footprint to keep moving edges stable.
  const path = step * (1 + THREE.MathUtils.smoothstep(height, -.0006, .0006));
  return [rayleigh * path, mie * path];
}

function integrateAtmosphere() {
  const data = new Uint16Array(width * 4);
  const half = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < width; i++) {
    const h = ((i + .5) / width - .5) * span;
    const [air, mist] = column(h);
    // Beer–Lambert loss for three wavelengths and the short aerosol layer.
    // The rest of the ground lighting already contains the near-field haze.
    const taper = 1 - THREE.MathUtils.smoothstep(Math.abs(h), .12, span / 2);
    const weight = Math.exp(30 * Math.min(h, 0)) * taper;
    data[i*4]   = half(weight * (1 - Math.exp(-.24 * air)));
    data[i*4+1] = half(weight * (1 - Math.exp(-1.48 * air)));
    data[i*4+2] = half(weight * (1 - Math.exp(-5.5 * air)));
    data[i*4+3] = half(weight * (1 - Math.exp(-9.4 * mist)));
  }
  return data;
}

// Keep the 8 KiB table across project visits. Each mounted WebGL scene
// owns its texture handle and can dispose of it independently.
let table: ReturnType<typeof integrateAtmosphere> | undefined;

export function makeAtmosphere() {
  table ??= integrateAtmosphere();
  const map = new THREE.DataTexture(table, width, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export const atmosphereShader = /* glsl */ `
uniform sampler2D atmosphere;
uniform float airScale;

vec3 throughAir(vec3 background, float distanceToLimb, float solarGlow) {
  float offset = distanceToLimb * airScale;
  if (abs(offset) >= .5) return background;
  vec4 air = textureLod(atmosphere, vec2(.5 + offset, .5), 0.);
  float facing = clamp(dot(v, sunDir.xy)/globe.z, 0., 1.);
  float ambient = .4 + .42*facing*facing;
  vec3 blue = air.rgb * vec3(.54,1.68,1.63);
  vec3 haze = air.a * vec3(.44,1.66,1.48);
  vec3 radiance = (blue + haze)*ambient;
  if (sunrise > 0.) {
    // View-to-sun angle in the camera plane. Rayleigh has a wide lobe,
    // the normalized Henyey–Greenstein peak is much tighter (g = .67).
    float mu = inversesqrt(1. + dot(light,light));
    float rayleigh = .5*(1. + mu*mu);
    float q = 1. / (1. + 12.3*(1. - mu));
    float forward = q*sqrt(q)*sunrise;
    // Longer paths through the lower atmosphere redden the solar aureole.
    vec3 amber = air.a*vec3(3.1,.94,.15) + air.rgb*vec3(12.,1.48,.18);
    radiance += blue * rayleigh * solarGlow;
    radiance = mix(radiance, amber, forward*(2. - forward));
  }
  vec3 extinction = air.rgb*.55 + air.a*.25;
  return background + (radiance - background*extinction)*exposure;
}
`;

export function atmosphereScale(radius: number) {
  // Let the shell grow with the planet, keeping it readable in portrait.
  return 1 / (span * THREE.MathUtils.clamp(radius, 2.1, 4.4));
}
