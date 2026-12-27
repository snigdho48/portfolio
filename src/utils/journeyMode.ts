import { hasWebGL } from "./heroCapabilities";

/** The 3D route requires a WebGL 2 context on desktop and mobile. */
export function shouldUseJourney3D(): boolean {
  return hasWebGL();
}
