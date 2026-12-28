import { siteConfig } from "@/data/portfolio";
import { spinEarth } from "@/utils/sfx";
import { useJourneyProgress } from "./JourneyProgressContext";
import { scrollNav } from "./scrollNav";
import { RiArrowDownLine, RiPlayFill, RiMapPin2Line } from "react-icons/ri";

export default function StationHero() {
  const {earthRef} = useJourneyProgress();
  return (
    <section id="hero" className="journey-station journey-station--hero" aria-label="Introduction">
      <h1 className="orbit-name">MD. Atiquzzaman<span className="journey-sr-only"> Snigdho</span></h1>
      <div className="signature-caption">
        <p>{siteConfig.title}<i/>Full-Stack<i/>Cloud</p>
        <a href="#work" onClick={event => {
          if (!event.metaKey && !event.ctrlKey && scrollNav.toSection("work")) {
            event.preventDefault();
          }
        }}>Explore work <RiArrowDownLine aria-hidden/></a>
      </div>
      <div
        className="earth-drag"
        aria-hidden="true"
        onPointerDown={e => {
          if (e.button !== 0 || !e.isPrimary) return;
          const earth = earthRef.current;
          e.currentTarget.setPointerCapture(e.pointerId);
          earth.pointer = e.pointerId;
          earth.x = e.clientX;
          earth.movedAt = e.timeStamp;
          earth.speed = 0;
        }}
        onPointerMove={e => {
          const earth = earthRef.current;
          if (earth.pointer !== e.pointerId) return;
          const dx = (earth.x - e.clientX) / e.currentTarget.clientWidth * .19;
          const dt = Math.max(8, e.timeStamp - earth.movedAt);
          earth.turns += dx;
          earth.speed = Math.max(-.25, Math.min(.25, .55 * earth.speed + .45 * dx * 1000 / dt));
          spinEarth(earth.speed);
          earth.movedAt = e.timeStamp;
          earth.x = e.clientX;
        }}
        onLostPointerCapture={e => {
          const earth = earthRef.current;
          if (earth.pointer !== e.pointerId) return;
          earth.pointer = -1;
          if (e.timeStamp - earth.movedAt > 80) earth.speed = 0;
        }}
        onPointerCancel={() => { earthRef.current.speed = 0; }}
      />
      <div className="signature-foot">
        <a href="#contact" onClick={event => {
          if (!event.metaKey && !event.ctrlKey && scrollNav.toSection("contact")) event.preventDefault();
        }}><i/>{siteConfig.now.status}</a>
        <button onClick={()=>window.location.assign("/")} aria-label="Replay opening"><RiPlayFill aria-hidden/> Replay The Signal</button>
        <span><RiMapPin2Line aria-hidden/> {siteConfig.now.location}</span>
      </div>
    </section>
  );
}
