import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Canvas, events } from "@react-three/fiber";
import { afterFirstPaint, isLowTier, isLowPowerDevice } from "@/utils/heroCapabilities";
import { shouldUseJourney3D } from "@/utils/journeyMode";

const JourneyScene = lazy(() => import("./JourneyScene"));

// JourneyScroll owns wheel input. No scene object handles it, so leave
// that listener off the canvas instead of raycasting every interactive
// group on each wheel tick. Keep the standard click, hover and drag paths.
const journeyEvents: typeof events = (store) => {
  const manager = events(store);
  if (manager.handlers) Reflect.deleteProperty(manager.handlers, "onWheel");
  return manager;
};

/**
 * Fixed full-viewport R3F canvas behind HTML stations.
 * Boots after first paint so the hero particle field is visible immediately.
 * Pauses when the tab is hidden or the canvas leaves the viewport.
 * Weak devices (low power / touch / narrow) render at DPR 1 without the bloom pass.
 */
export default function JourneyCanvas() {
  const [ready, setReady] = useState(false);
  const [frameloop, setFrameloop] = useState<"always" | "never">("always");
  const wrapRef = useRef<HTMLDivElement>(null);
  const visibleRef = useRef(true);
  const [low] = useState(isLowTier);

  useEffect(() => {
    if (!shouldUseJourney3D()) return;
    return afterFirstPaint(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready) return;
    const el = wrapRef.current;
    if (!el) return;

    const sync = () => {
      const on = !document.hidden && visibleRef.current;
      setFrameloop(on ? "always" : "never");
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        visibleRef.current = entry?.isIntersecting ?? false;
        sync();
      },
      { threshold: 0 },
    );
    io.observe(el);

    const onVis = () => sync();
    document.addEventListener("visibilitychange", onVis);
    sync();

    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ready]);

  if (!ready) return null;

  return (
    <div ref={wrapRef} className="journey-canvas" aria-hidden>
        {/* Fixed to the viewport. ResizeObserver handles size changes,
            so page scrolling never needs to measure this container. */}
        <Canvas
          events={journeyEvents}
          resize={{ scroll: false }}
          frameloop={frameloop}
          dpr={low ? [1, 1] : [1, 1.75]}
          camera={{ position: [0, 1.2, 8], fov: 45, near: 0.1, far: 80 }}
          gl={{
            antialias: low && !isLowPowerDevice(),
            alpha: false,
            powerPreference: low ? "default" : "high-performance",
            stencil: false,
            // Desktop depth lives on the HDR target. Its final canvas
            // draw is a single fullscreen triangle without a depth test.
            depth: low,
          }}
          style={{ width: "100%", height: "100%" }}
        >
          <Suspense fallback={null}>
            <JourneyScene />
          </Suspense>
        </Canvas>
    </div>
  );
}
