/**
 * Pure (three-free) timelines for the section-entry transitions, all functions of the smoothed
 * journey progress p (station k is centred at p = 0.2 k; hand-offs at 0.1, 0.3, 0.5, 0.7, 0.9).
 * Everything is reversible because it is a pure function of p.
 *
 *  Hero -> Work         0.00-0.045 launch, 0.045-0.148 lens passage and flight, 0.148-0.20 panel arrival
 *  Work -> Experience   0.2-0.26 leave the final display, 0.26-0.38 follow the light into the first role
 *  Experience -> Skills 0.4-0.45 leave Present, 0.45-0.55 chase, 0.55-0.60 enter orbit
 *  Skills -> About      0.60-0.64 leave orbit, 0.64-0.746 skim Earth, 0.746-0.80 frame the portrait
 *  About -> Contact     0.8-0.835 launch from portrait, 0.835-0.963 follow signal, 0.963-1 receive
 */
const c01 = (x: number) => Math.min(1, Math.max(0, x));
const sm = (x: number) => {
  const t = c01(x);
  return t * t * (3 - 2 * t);
};

/** 0..1 hero wordmark parting. */
export const heroSplit = (p: number) => sm(p / .035);
/** Bell around 0.1: streak and camera dive. */
export const hwBell = (p: number) => sm((p - .028) / .078) * (1 - sm((p - .106) / .081));
/** 0..1 panels flying in from depth after the hand-off. */
export const hwFan = (p: number) => sm((p - .145) / .053);
/** Travel from the last gallery display to the beginning of the career ribbon. */
export const careerTransit = (p:number) => sm((p-.203)/.175);
export const careerSpeed = (p:number) => Math.sin(Math.PI*careerTransit(p));
export const galleryExit = (p:number) => sm((p-.2)/.058);
/** 0..1 planets condense into a single point. */
export const saCollapse = (p: number) => sm((p - .624) / .053);
export const aboutTravel = (p: number) => sm((p-.626)/.12);
export const aboutSpeed = (p: number) => Math.sin(Math.PI*aboutTravel(p));
export const contactTravel = (p: number) => sm((p-.828)/.119);
export const contactSpeed = (p: number) => Math.sin(Math.PI*contactTravel(p));
export const relayArrival = (p: number) => sm((p-.904)/.055);
export const relayPulse = (p: number) => sm((p-.959)/.041);
