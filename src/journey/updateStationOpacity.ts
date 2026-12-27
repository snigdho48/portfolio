import { heroSplit } from "./transitions";
import { stationActive, type StationKey } from "./stationVisibility";

const STATIONS: Array<{ id: StationKey; htmlId: string }> = [
  { id: "hero", htmlId: "hero" },
  { id: "work", htmlId: "work" },
  { id: "experience", htmlId: "experience" },
  { id: "skills", htmlId: "skills" },
  { id: "about", htmlId: "about" },
  { id: "contact", htmlId: "contact" },
];

/**
 * Drive station opacity / hit-testing from one scroll progress value.
 * Uses the same exclusive ranges as the 3D systems.
 */
export function createStationUpdater() {
  // A scroll tick during the handoff used to read all six inline styles
  // and rewrite the opening's inherited property, even on the last leg.
  const stations=STATIONS.map(({id,htmlId})=>({
    id, htmlId, node:null as HTMLElement|null, alpha:-1,
    dimmed:null as boolean|null, nearby:null as boolean|null
  }));
  let track:HTMLElement|null=null;
  let lastSplit=-1;
  return (progress:number)=>{
    if(!track?.isConnected)track=document.getElementById("journey-track");
    if(!track)return;
    for(const s of stations){
      if(!s.node?.isConnected){
        s.node=document.getElementById(s.htmlId);
        if(!s.node)continue;
        s.alpha=-1;
        s.nearby=s.dimmed=null;
        if(s.id==="hero")lastSplit=-1;
      }
      const el=s.node;
      const nearby=progress>.625;
      if((s.id==="about" || s.id==="contact") && s.nearby!==nearby){
        el.classList.toggle("near-relay",nearby);
        s.nearby=nearby;
      }
      const opacity=stationActive(progress,s.id);
      const alpha=Math.round(opacity*1000);
      if(alpha!==s.alpha){
        el.style.opacity=String(alpha/1000);
        s.alpha=alpha;
      }
      const dimmed=opacity<.05;
      if(s.dimmed!==dimmed){
        el.classList.toggle("is-dimmed",dimmed);
        if(el.inert!==dimmed)el.inert=dimmed;
        s.dimmed=dimmed;
      }
    }
    const split=heroSplit(progress);
    if(split!==lastSplit){
      stations[0].node?.style.setProperty("--hero-split",split.toFixed(3));
      track.classList.toggle("is-hero-split",split>.004);
      lastSplit=split;
    }
  };
}
