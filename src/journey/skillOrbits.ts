import * as THREE from "three";

/** Orbits are slightly squashed horizontally so the outer ones stay in frame. */
export const SQ = 0.85;

type OrbitDef = { r: number; tau: number; zeta: number };
/**
 * Round 15 declutter: three orbits with two planets each, opposite each other, and ONE angular speed for
 * every planet, so the relative geometry is rigid and never converges (checked numerically across a full turn:
 * min tile gap ~0.6 and clear of the sun). The moons stay small and close to their parents.
 */
export const ORBITS: OrbitDef[] = [
  { r: 2.6, tau: 0.95, zeta: 0.05 },
  { r: 3.3, tau: 0.95, zeta: -0.08 },
  { r: 4.3, tau: 0.95, zeta: 0.08 },
];
export const orbitQ = ORBITS.map((o) => new THREE.Quaternion().setFromEuler(new THREE.Euler(o.tau, 0, o.zeta)));
