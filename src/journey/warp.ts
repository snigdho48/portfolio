import { smooth } from "./layout";

// Shared scroll cues. The camera, light, star field and orbit all rewind
// with progress, including when the user stops in the middle of a bend.
export const launch = (p: number) => smooth((p - .401) / .036);
export const skillsSpeed = (p: number) => smooth((p - .416) / .056) * (1 - smooth((p - .493) / .061));
export const orbitReveal = (p: number) => smooth((p - .519) / .068);
export const orbitCapture = (p: number) => smooth((p - .503) / .056);

