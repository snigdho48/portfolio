import { scrollNav } from "./scrollNav";
/** Shared (three-free) state for the pinned Work sequence. */
export const WORK_EVENT = "journey-work-index";

export const workScroll = {
  /** Absolute scrollY at which the Work pin starts. */
  startY: 0,
  /** Pin length in px. */
  length: 1,
  count: 7,
};

export function goToWorkIndex(i: number) {
  const n = Math.max(1, workScroll.count - 1);
  const y = workScroll.startY + (Math.min(Math.max(i, 0), n) / n) * workScroll.length;
  scrollNav.to(y);
}
