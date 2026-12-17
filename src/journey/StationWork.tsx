import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { prefersReducedMotion } from "@/utils/heroCapabilities";
import { chapters } from "@/data/chapters";
import { Link } from "react-router-dom";
import { ordered } from "./workPath";
import { WORK_EVENT, goToWorkIndex } from "./workScroll";

/**
 * Pinned Work sequence: this column stays locked while the page scrolls and
 * swaps content per active project; the 3D panels advance along the path.
 * Content comes only from portfolio.ts.
 */
export default function StationWork() {
  const list = useMemo(() => ordered(), []);
  const [idx, setIdx] = useState(0);
  const meta = useRef<HTMLDivElement>(null);
  const previous = useRef(0);

  // Retain the touch target and keyboard focus across project changes.
  // Replacing this subtree can lose touchend when a swipe starts on the text.
  useLayoutEffect(() => {
    const direction = Math.sign(idx - previous.current);
    previous.current = idx;
    if (!direction || !meta.current || prefersReducedMotion()) return;
    const animations = Array.from(meta.current.children, (row, i) =>
      row.animate([
        { opacity: 0, transform: `translateY(${direction * 9}px)` },
        { opacity: 1, transform: "translateY(0)" },
      ], { duration: 320, delay: i * 25, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" })
    );
    return () => animations.forEach(animation => animation.cancel());
  }, [idx]);

  useEffect(() => {
    const on = (e: Event) => setIdx((e as CustomEvent<number>).detail);
    window.addEventListener(WORK_EVENT, on);
    return () => window.removeEventListener(WORK_EVENT, on);
  }, []);

  const p = list[Math.min(idx, list.length - 1)];
  const chapter=chapters[p.slug];
  const stack=p.stack.filter(item=>!item.startsWith("[")).slice(0,6);
  const n = String(idx + 1).padStart(2, "0");
  const total = String(list.length).padStart(2, "0");

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      goToWorkIndex(Math.min(list.length - 1, idx + 1));
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      goToWorkIndex(Math.max(0, idx - 1));
    }
  };

  return (
    <section
      id="work"
      className="journey-station journey-station--work"
      aria-label="Featured work"
    >
      <div className="work-pin" style={{"--project-glow":chapter.accent} as React.CSSProperties}>
        <div className="journey-station__inner journey-col">
          <p className="journey-eyebrow">{chapter.category}</p>
          <p className="work-counter" aria-hidden>
            <b>{n}</b> / {total}
          </p>
          <div ref={meta} className="work-meta" aria-live="polite">
            <h2 className="work-name">{p.title}</h2>
            <p className="journey-lead">{chapter.intro}</p>
            {stack.length>0&&<ul className="work-chips" aria-label="Stack">
              {stack.map((s) => (
                <li key={s} className="work-chip">
                  {s}
                </li>
              ))}
            </ul>}
            <div>
              <Link to={`/work/${p.slug}`} className="journey-cta">
                View case study <span aria-hidden>&rarr;</span>
              </Link>

            </div>
          </div>
          <div
            className="work-dots"
            role="group"
            aria-label="Projects"
            onKeyDown={onKey}
          >
            <button className="step" onClick={() => goToWorkIndex((idx + list.length - 1) % list.length)} aria-label="Previous project">←</button>
            {list.map((q, i) => (
              <button
                key={q.slug}
                type="button"
                className="work-dot"
                title={q.title} aria-label={`${String(i + 1).padStart(2, "0")} ${q.title}`}
                aria-current={i === idx}
                onClick={() => goToWorkIndex(i)}
              />
            ))}
            <button className="step" onClick={() => goToWorkIndex((idx + 1) % list.length)} aria-label="Next project">→</button>
          </div>
        </div>
      </div>
    </section>
  );
}
