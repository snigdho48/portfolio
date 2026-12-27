import { useEffect, type ReactNode } from "react";
import { afterFirstPaint, isCoarsePointer, prefersReducedMotion } from "@/utils/heroCapabilities";
import { scrollNav } from "./scrollNav";
import { useJourneyProgress } from "./JourneyProgressContext";
import { createStationUpdater } from "./updateStationOpacity";
import { measureScreenAnchors, portraitAnchor, relayAnchor } from "./screenAnchors";
import { fx } from "./scrollFx";
import { experience, projects } from "@/data/portfolio";
import { EXP_PLATEAU } from "./expTimeline";
import { expScroll, presentY } from "./expScroll";
import { workScroll } from "./workScroll";
import { createStationWheel } from "./stationWheel";

/**
 * Sample Lenis and native scroll through one ScrollTrigger.
 * One shared gsap.ticker drives lenis.raf.
 * Station opacity is updated from the same onUpdate (no per-frame React state).
 */
export default function JourneyScroll({ children }: { children: ReactNode }) {
  const { setTargetProgress, setPointer, workTargetRef, expTargetRef } = useJourneyProgress();

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      const x = (e.clientX / window.innerWidth) * 2 - 1;
      const y = -((e.clientY / window.innerHeight) * 2 - 1);
      setPointer(x, y);
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    return () => window.removeEventListener("pointermove", onPointer);
  }, [setPointer]);

  useEffect(() => {
    let destroy: (() => void) | undefined;
    let cancelled = false;

    const updateStationOpacity=createStationUpdater();
    let lastStation = -1;
    let lastProgress = -1;
    const applyProgress = (progress: number) => {
      // Pinned projects and roles advance their own indices while the
      // section opacity and camera target stay constant.
      if(progress===lastProgress)return;
      lastProgress=progress;
      const st = Math.round(progress * 5);
      if (st !== lastStation) {
        if (lastStation !== -1) window.dispatchEvent(new CustomEvent("journey-station", { detail: st }));
        lastStation = st;
      }
      setTargetProgress(progress);
      updateStationOpacity(progress);
    };

    // Initial paint before Lenis boots
    applyProgress(0);

    const cancel = afterFirstPaint(() => {
      void (async () => {
        const [{ default: Lenis }, gsapMod, stMod] = await Promise.all([
          import("lenis"),
          import("gsap"),
          import("gsap/ScrollTrigger"),
        ]);
        if (cancelled) return;

        const gsap = gsapMod.default;
        const { ScrollTrigger } = stMod;
        gsap.registerPlugin(ScrollTrigger);
        // iOS/Android URL bars resize the viewport while scrolling: do not re-measure on those (small, vertical-only) resizes
        ScrollTrigger.config({ ignoreMobileResize: true });

        const track = document.getElementById("journey-track");
        if (!track) return;

        const count = projects.length;
        expScroll.count = experience.length;
        workScroll.count = count;
        let stableH = window.innerHeight;
        let stableW = window.innerWidth;
        const measurePin = () => {
          // keep the pin lengths steady while the mobile URL bar shows/hides (<150px height-only change)
          if (Math.abs(window.innerHeight - stableH) > 150 || window.innerWidth !== stableW) {
            stableH = window.innerHeight;
            stableW = window.innerWidth;
          }
          const pin = Math.round(stableH * 0.8 * count);
          workScroll.length = pin;
          track.style.setProperty("--work-pin", pin + "px");
          const roleLength = isCoarsePointer() ? 1.06 : 1.4;
          const ep = Math.round(stableH * roleLength * expScroll.count);
          expScroll.length = ep;
          track.style.setProperty("--exp-pin", ep + "px");
        };
        // Scroll (excluding the two pins) at which each station's section reaches the viewport top, and how long it
        // holds there (a section taller than the viewport, e.g. About/Contact on a short landscape phone, keeps its
        // station while its text scrolls). Keeps the 3D in step with the real DOM layout at any viewport size.
        const STATION_IDS = ["hero", "work", "experience", "skills", "about", "contact"];
        let skillsY = 0, skillsEnd = 0, aboutY = 0, aboutEnd = 0, contactY = 0;
        let anchors: Array<[number, number, number]> = [];
        const measureAnchors = (trackStart: number) => {
          const vh = window.innerHeight;
          const out: Array<[number, number, number]> = [];
          let pinsBefore = 0;
          STATION_IDS.forEach((id, k) => {
            const el = id === "hero" ? track : document.getElementById(id);
            if (!el) return;
            const top = id === "hero" ? trackStart : el.getBoundingClientRect().top + window.scrollY;
            if (id === "skills") skillsY = top;
            if (id === "about") aboutY = top;
            const pin = id === "work" ? workScroll.length : id === "experience" ? expScroll.length : 0;
            const h = id === "hero" ? (document.getElementById("hero")?.offsetHeight ?? vh) : el.offsetHeight;
            const a = id === "hero" ? 0 : Math.max(0, top - trackStart - pinsBefore);
            const hold = Math.max(0, h - pin - vh);
            if (id === "skills") skillsEnd = top + hold;
            if (id === "about") aboutEnd = top + hold;
            if (id === "contact") contactY = top;
            out.push([a, a + hold, k * 0.2]);
            if (id === "work") pinsBefore += workScroll.length;
            if (id === "experience") pinsBefore += expScroll.length;
          });
          anchors = out;
        };
        const progressAt = (u: number) => {
          const A = anchors;
          if (A.length < 2) return -1;
          if (u <= A[0][1]) return A[0][2];
          for (let i = 1; i < A.length; i++) {
            if (u <= A[i][0]) {
              const pb = A[i - 1][1];
              const span = Math.max(1, A[i][0] - pb);
              return A[i - 1][2] + (A[i][2] - A[i - 1][2]) * Math.min(1, Math.max(0, (u - pb) / span));
            }
            if (u <= A[i][1]) return A[i][2];
          }
          return A[A.length - 1][2];
        };
        const measureStart = () => {
          const w = document.getElementById("work");
          if (w) workScroll.startY = w.getBoundingClientRect().top + window.scrollY;
          const x = document.getElementById("experience");
          if (x) expScroll.startY = x.getBoundingClientRect().top + window.scrollY;
          const trackTop = track.getBoundingClientRect().top + window.scrollY;
          measureAnchors(trackTop);
          measureScreenAnchors(track);
        };
        measurePin();
        measureStart();

        const stationWheel = createStationWheel();
        const lenis: InstanceType<typeof Lenis> = new Lenis({
          // Premium inertia: long exponential ease-out, slightly damped wheel,
          // native touch on coarse pointers (syncTouch stays off).
          duration: 1.35,
          easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          smoothWheel: !prefersReducedMotion(),
          wheelMultiplier: 0.9,
          virtualScroll: (input) => {
            const e = input.event;
            if (!(e instanceof WheelEvent) || !input.deltaY || e.ctrlKey || e.metaKey ||
                e.defaultPrevented || !e.cancelable || !lenis.options.smoothWheel ||
                lenis.isStopped || lenis.isLocked) return true;
            if (e.target instanceof Element && e.target.closest(
              "[data-lenis-prevent],[data-lenis-prevent-wheel],[data-lenis-prevent-vertical]"
            )) return true;
            input.deltaY = stationWheel(lenis.targetScroll, input.deltaY, e.timeStamp,
              presentY(), skillsY, skillsEnd, aboutY, aboutEnd, contactY);
            if (input.deltaY !== 0) return true;
            // A zero delta makes Lenis return before preventing native
            // scroll. Consume only excess momentum at the landing.
            e.preventDefault();
            return false;
          },
          touchMultiplier: 1.2,
          syncTouch: false,
        });
        lenis.on("scroll", ScrollTrigger.update);
        const frameTime=()=> {
          const t=document.timeline.currentTime;
          return typeof t==="number" ? t : performance.now();
        };
        let prevTime=frameTime();
        lenis.on("scroll", (e: { velocity: number }) => {
          const now=frameTime();
          fx.vel = e.velocity*16.667/Math.max(5,Math.min(55,now-prevTime));
          prevTime = now;
        });

        const ticker=()=>lenis.raf(frameTime());
        gsap.ticker.add(ticker);
        gsap.ticker.lagSmoothing(0);

        // Let touch momentum finish before settling between chapters.
        scrollNav.lenis = lenis as never;
        const snapOn = !prefersReducedMotion();
        const touch = isCoarsePointer();
        let idleT = 0;
        let lastY = -1;
        let pointerDown = false;
        let fingers = 0;
        const inGallery = (y: number) =>
          y >= workScroll.startY && y <= workScroll.startY + workScroll.length;
        const inExperience = (y: number) =>
          y >= expScroll.startY && y <= expScroll.startY + expScroll.length;
        // Sections such as About can extend past a full viewport. Let the
        // reader pause anywhere inside them without being pulled to the top.
        const reading = (y:number) => anchors.some(([start,end],i) => {
          if (i<3 || end<=start) return false;
          const local = y - track.getBoundingClientRect().top - window.scrollY - workScroll.length - expScroll.length;
          return local >= start && local <= end;
        });
        const onIdle = () => {
          if (!snapOn || cancelled) return;
          const y = lenis.scroll;
          const onTrack = inGallery(y) || inExperience(y);
          if (pointerDown || fingers || reading(y) || y+window.innerHeight >= track.getBoundingClientRect().bottom+window.scrollY-1) return;
          // A touchend can leave Lenis in "native" after the final scroll
          // event. The idle timer is reset by every native movement.
          if (lenis.isScrolling === "smooth" || scrollNav.animating || (!onTrack && Math.abs(y - lastY) > 1)) {
            lastY = y;
            arm();
            return;
          }
          // Keep a deliberate pause in the flight until the next scroll.
          // Near either end ease all the way into the chapter.
          if (y > workScroll.startY*.065 && y < workScroll.startY*.84) return;
          const start = workScroll.startY+workScroll.length;
          const gap = expScroll.startY-start;
          const firstRole = expScroll.startY + EXP_PLATEAU[0]*expScroll.length;
          if (gap>0 && y>start+.065*gap && y<start+.87*(firstRole-start)) return;
          const departure = presentY();
          const toOrbit = skillsY - departure;
          if (y>departure+.045*toOrbit && y<departure+.89*toOrbit) return;
          const toAbout = aboutY - skillsEnd;
          if (y>skillsEnd+.05*toAbout && y<skillsEnd+.91*toAbout) return;
          const toContact = contactY - aboutEnd;
          if (y>aboutEnd+.05*toContact && y<aboutEnd+.9*toContact) return;
          const p = scrollNav.nearest(y);
          // When leaving a tall section, its bottom edge is also a valid rest.
          for (const [start,end,index] of anchors){
            if(index < .6 || end <= start) continue;
            const bottom = end + workScroll.length + expScroll.length;
            if(Math.abs(bottom-y)<Math.abs(p.y-y)) p.y=bottom;
          }
          const d = Math.abs(p.y - y);
          if (d > 3) {
            const dur = onTrack ? .25 + .42 * Math.sqrt(d / window.innerHeight)
              : Math.min(1, Math.max(0.6, 0.5 + (d / window.innerHeight) * 0.2));
            scrollNav.to(p.y, { duration: dur });
          }
        };
        const arm = () => {
          window.clearTimeout(idleT);
          if (!snapOn || fingers) return;
          idleT = window.setTimeout(onIdle, touch ? 260 : 150);
        };
        lenis.on("scroll", arm);
        const onDown = () => {
          pointerDown = true;
          scrollNav.cancel();
        };
        const onUp = () => {
          pointerDown = false;
          arm();
        };
        // Browsers cancel pointer events once they own a touch pan. Keep
        // tracking actual touches so a pause mid-swipe cannot trigger a snap.
        const onTouch = (event: TouchEvent) => {
          fingers = event.touches.length;
          if (!fingers) onUp();
        };
        const interrupt = () => scrollNav.cancel();
        const onKey = (e: KeyboardEvent) => {
          if (!e.ctrlKey && !e.metaKey) scrollNav.cancel();
        };
        window.addEventListener("pointerdown", onDown, { passive: true });
        window.addEventListener("pointerup", onUp, { passive: true });
        window.addEventListener("pointercancel", onUp, { passive: true });
        window.addEventListener("touchstart", onTouch, { passive: true });
        window.addEventListener("touchend", onTouch, { passive: true });
        window.addEventListener("touchcancel", onTouch, { passive: true });
        window.addEventListener("wheel", interrupt, { passive: true, capture: true });
        window.addEventListener("keydown", onKey);
        (window as unknown as { __snapPoints?: () => unknown }).__snapPoints = () => scrollNav.points();

        // The camera owns damping. Tracking the actual scrollbar eliminates
        // a second tween that continued ticking after every wheel event.
        const journey=ScrollTrigger.create({
          trigger: track,
          start: "top top",
          end: "bottom bottom",
          invalidateOnRefresh: true,
          onRefreshInit: measurePin,
          onRefresh: measureStart,
          onUpdate: (self) => {
            const range = self.end - self.start;
            const y = self.scroll() - self.start;
            const E = workScroll.length;
            const w0 = workScroll.startY - self.start;
            const pinned = Math.min(E, Math.max(0, y - w0));
            const E2 = expScroll.length;
            const e0 = expScroll.startY - self.start;
            const pinnedE = Math.min(E2, Math.max(0, y - e0));
            const base = range - E - E2;
            // Use the last part of the pin for takeoff. A single wheel step
            // from Present should already move the light.
            const start = presentY();
            const top = y + self.start;
            portraitAnchor.scroll(top);
            relayAnchor.scroll(top);
            const pa = top>start && top<skillsY
              ? .4 + .2*(top-start)/(skillsY-start)
              : progressAt(y - pinned - pinnedE);
            const p = pa >= 0 ? pa : base > 0 ? (y - pinned - pinnedE) / base : self.progress;
            applyProgress(Math.min(1, Math.max(0, p)));
            workTargetRef.current = (pinned / E) * (count - 1);
            const ef = pinnedE / E2;
            expTargetRef.current = ef;
          },
        });
        ScrollTrigger.refresh();
        // Measure after the pinned layout has painted, including when the
        // browser opens an anchor before the portfolio finishes mounting.
        let layoutFrame = requestAnimationFrame(() => {
          layoutFrame = requestAnimationFrame(() => {
            ScrollTrigger.refresh();
            measureStart();
            lenis.resize();
            const selected = new URLSearchParams(location.search).get("project");
            const projectIndex = projects.findIndex(project => project.slug === selected);
            if (location.hash === "#work" && projectIndex >= 0) {
              scrollNav.cutUntil = performance.now() + 250;
              scrollNav.to(scrollNav.points()[projectIndex + 1].y, { immediate: true });
            } else if (location.hash) {
              scrollNav.toSection(location.hash.slice(1));
            }
          });
        });

        // Opening "How I work" changes subsequent section offsets.
        const method = track.querySelector(".method");
        const contact = track.querySelector(".contact-form");
        const refreshLayout = () => { ScrollTrigger.refresh(); lenis.resize(); };
        const formResize = new ResizeObserver(refreshLayout);
        if (contact) formResize.observe(contact);
        method?.addEventListener("toggle", refreshLayout);
        // Reflow of the grid (fonts, validation errors or adaptive content)
        // can move the anchor even if the viewport itself did not change.
        const measureScreens=()=>measureScreenAnchors(track);
        const screenResize=new ResizeObserver(measureScreens);
        for(const el of track.querySelectorAll("#about .journey-about,#contact .journey-contact,.portrait-orbit,.relay-window"))
          screenResize.observe(el);
        document.fonts.addEventListener("loadingdone",measureScreens);
        destroy = () => {
          formResize.disconnect();
          screenResize.disconnect();
          document.fonts.removeEventListener("loadingdone",measureScreens);
          method?.removeEventListener("toggle", refreshLayout);
          cancelAnimationFrame(layoutFrame);
          journey.kill();
          window.clearTimeout(idleT);
          window.removeEventListener("pointerdown", onDown);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          window.removeEventListener("touchstart", onTouch);
          window.removeEventListener("touchend", onTouch);
          window.removeEventListener("touchcancel", onTouch);
          window.removeEventListener("wheel", interrupt, true);
          window.removeEventListener("keydown", onKey);
          scrollNav.cancel();
          scrollNav.animating = false;
          scrollNav.lenis = null;
          gsap.ticker.remove(ticker);
          lenis.destroy();
        };
      })();
    });

    return () => {
      cancelled = true;
      cancel();
      destroy?.();
    };
  }, [setTargetProgress, workTargetRef, expTargetRef]);

  return <>{children}</>;
}
