const c01 = (x: number) => Math.min(1, Math.max(0, x));
const sm = (x: number) => {
  const t = c01(x);
  return t * t * (3 - 2 * t);
};
const seg = (q: number, a: number, b: number) => sm((q - a) / (b - a));
const bump = (q: number, a: number, b: number) => Math.sin(Math.PI * c01((q - a) / (b - a)));

/** Scroll position (q) where each role is fully shown; used by dots and arrow keys. */
export const EXP_PLATEAU = [0.17, 0.54, 0.94];

/** Ball progress 0..3: 0 = landing point, 1 = 2018 node, 2 = 2023 node, 3 = Present node. */
export function expBall(q: number): number {
  return seg(q, 0, .12) + seg(q, .235, .485) + seg(q, .625, .875);
}

/** 0 at the moment of impact, 1 when the ripple has faded. */
export function expImpact(q: number): number {
  return c01(q / .07);
}

/** Camera zoom-in weight per node (0 = follow cam, 1 = close on the node). */
export function expZoom(q: number): [number, number, number] {
  return [
    seg(q, .055, .15) * (1-seg(q,.235,.345)),
    seg(q,.405,.525) * (1-seg(q,.625,.735)),
    seg(q,.79,.925),
  ];
}

/** 0..1 while the ball is on a fast travel segment. */
export function expTravel(q: number): number {
  return Math.max(bump(q,0,.12)*.4, bump(q,.235,.485), bump(q,.625,.875));
}

/** Which role the counter and dots show. */
export function expIndexAt(q: number): number {
  return q < .37 ? 0 : q < .755 ? 1 : 2;
}