/**
 * Three-free scroll navigation + section/station snapping helpers.
 * JourneyScroll registers the Lenis instance; everything else (nav, palette,
 * arrow keys, dots) goes through `scrollNav.to*` so they all share one eased motion
 * and are cancelable by user input. Falls back to native scrolling without Lenis.
 */
import { expScroll, presentY } from "./expScroll";
import { EXP_PLATEAU } from "./expTimeline";
import { workScroll } from "./workScroll";

type LenisLike = {
  scroll: number;
  isScrolling: boolean | string;
  scrollTo: (
    target: number,
    opts?: {
      immediate?: boolean;
      duration?: number;
      easing?: (t: number) => number;
      lock?: boolean;
      force?: boolean;
      onComplete?: () => void;
    },
  ) => void;
};

export const easeInOutQuad = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export type SnapPoint = { y: number; id: string };

const maxScroll = () =>
  Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

const topOf = (id: string) => {
  const el = document.getElementById(id);
  return el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null;
};

let shutter: Animation[] = [];
function stopCut(){
  for(const animation of shutter) animation.cancel();
  shutter = [];
}

// Echo the opening shot when a navigation link skips several screens.
// The change of camera position occurs while the two shutters meet.
function cutTo(y:number){
  stopCut();
  const panels = document.querySelectorAll<HTMLElement>(".chapter-shutter i");
  if (panels.length !== 2) return scrollNav.to(y,{immediate:true});
  const phase = Array.from(panels, (panel,i) => {
    const away = "translateY("+(i===0 ? -103 : 103)+"%)";
    return panel.animate([{transform:away},{transform:"translateY(0)"}],
      {duration:285,easing:"cubic-bezier(.68,0,.3,1)",fill:"forwards"});
  });
  shutter=phase;
  phase[0].onfinish=()=>{
    if (shutter!==phase) return;
    scrollNav.cutUntil = performance.now()+250;
    scrollNav.to(y,{immediate:true});
    phase[0].onfinish=null;
    for(const panel of phase) {
      panel.effect?.updateTiming({duration:480,delay:0,endDelay:0,direction:"reverse",easing:"cubic-bezier(.66,0,.7,.96)"});
      panel.currentTime=0;
      panel.play();
    }
    phase[0].onfinish=()=>{if(shutter===phase) stopCut();};
  };
}

export const scrollNav = {
  cutUntil:0,
  lenis: null as LenisLike | null,
  /** true while a programmatic snap/nav animation is running */
  animating: false,

  /** Every focal point where the view is allowed to rest, ascending in y. */
  points(): SnapPoint[] {
    const pts: SnapPoint[] = [{ y: 0, id: "hero" }];
    const n = workScroll.count;
    for (let i = 0; i < n; i++) {
      pts.push({
        y: Math.round(workScroll.startY + (n > 1 ? i / (n - 1) : 0) * workScroll.length),
        id: `work:${i}`,
      });
    }
    EXP_PLATEAU.forEach((q, i) =>
      pts.push({ y: Math.round(expScroll.startY + q * expScroll.length), id: `exp:${i}` }),
    );
    for (const id of ["skills", "about", "contact"]) {
      const y = topOf(id);
      if (y != null) pts.push({ y: Math.min(y, maxScroll()), id });
    }
    return pts
      .map((p) => ({ ...p, y: Math.min(p.y, maxScroll()) }))
      .sort((a, b) => a.y - b.y);
  },

  nearest(y: number): SnapPoint {
    const pts = this.points();
    let best = pts[0];
    for (const p of pts) if (Math.abs(p.y - y) < Math.abs(best.y - y)) best = p;
    return best;
  },

  to(y: number, opts: { duration?: number; immediate?: boolean } = {}) {
    const l = this.lenis;
    const target = Math.min(Math.max(0, y), maxScroll());
    if (!l) {
      window.scrollTo({ top: target, behavior: opts.immediate ? "auto" : "smooth" });
      return;
    }
    const dist = Math.abs(target - l.scroll);
    const vh = window.innerHeight || 900;
    const end = workScroll.startY + workScroll.length;
    const firstRole = expScroll.startY + EXP_PLATEAU[0]*expScroll.length;
    const crossing = Math.min(l.scroll,target)>=end-4 && Math.max(l.scroll,target)<=firstRole+4;
    const skills = topOf("skills");
    const toOrbit = skills != null && Math.min(l.scroll,target)>=presentY()-4 && Math.max(l.scroll,target)<=skills+4;
    const about = topOf("about");
    const toAbout = skills != null && Math.min(l.scroll,target)>=skills-4 && Math.max(l.scroll,target)<=(about ?? 0)+4;
    const toContact = about != null && Math.min(l.scroll,target)>=about-4 && Math.max(l.scroll,target)<=(topOf("contact") ?? 0)+4;
    const duration = (crossing || toOrbit || toAbout || toContact) && dist>.35*vh
      ? Math.min(3.25,.55+dist/vh*1.64)
      : opts.duration ?? Math.min(1.6, Math.max(0.7, 0.55 + (dist / vh) * 0.22));
    this.animating = true;
    l.scrollTo(target, {
      immediate: opts.immediate || window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      duration,
      easing: t => (1 - Math.cos(Math.PI * t)) / 2,
      lock: false,
      onComplete: () => {
        this.animating = false;
      },
    });
    if (opts.immediate || dist<1) this.animating = false;
  },

  /** Stop an in-flight programmatic scroll where it is. */
  cancel() {
    stopCut();
    this.cutUntil = 0;
    const l = this.lenis;
    if (!l || !this.animating) return;
    this.animating = false;
    l.scrollTo(l.scroll, { immediate: true, force: true });
  },

  /** Nav/palette entry: scroll to the first focal point of a section id. */
  toSection(id: string): boolean {
    const pts = this.points();
    const first =
      id === "work"
        ? pts.find((p) => p.id === "work:0")
        : id === "experience"
          ? pts.find((p) => p.id === "exp:0")
          : pts.find((p) => p.id === id);
    if (!first && id !== "hero") return false;
    if (!this.lenis) return false;
    this.cancel();
    const enteringLens = id === "work" && window.scrollY < window.innerHeight * .8;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.to(first?.y ?? 0, { immediate: true });
    } else if (first && Math.abs(first.y-window.scrollY)>2.5*window.innerHeight) {
      cutTo(first.y);
    } else {
      this.to(first?.y ?? 0, enteringLens ? { duration: 2.85 } : {});
    }
    return true;
  },
};
