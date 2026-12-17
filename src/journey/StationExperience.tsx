import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { experience } from "@/data/portfolio";
import { EXP_EVENT, ROTATE_MODEL_EVENT, goToExpIndex } from "./expScroll";
import { prefersReducedMotion } from "@/utils/heroCapabilities";

const roles = [...experience].reverse();
const chapters = [
  {
    title: "Building for mobile",
    story: "I started with mobile apps and the services behind them. At Machine Xtreme, I also contributed to a customer support chatbot that improved response times by 40%.",
    tools: ["Mobile apps", "Chatbot development"],
  },
  {
    title: "Connecting the layers",
    story: "At Mysoftheaven, I connected Flutter apps to backend services and worked on keeping their data consistent. I stayed involved through testing, deployment and production support.",
    tools: ["Flutter", "Service integration"],
  },
  {
    title: "Engineering at scale",
    story: "On Braincount, I build the backend behind campaign monitoring and reporting. I design Django APIs, move processing into Celery workers, and tune the database as the datasets grow.",
    tools: ["Django REST", "Celery", "Redis"],
  },
];
const dateFormat = new Intl.DateTimeFormat("en", {month:"short",year:"numeric",timeZone:"UTC"});
function formatDate(part: string) {
  const [month,year] = part.trim().split("/").map(Number);
  return year ? dateFormat.format(new Date(Date.UTC(year, month - 1, 1))) : part.trim();
}
const periods=roles.map(job=>job.period.split(" - ").map(formatDate).join(" – "));
const labels=roles.map(job=>/present/i.test(job.period)?"Present":job.period.match(/\d{4}/)?.[0]);
export default function StationExperience() {
  const [index,setIndex]=useState(0);
  const [detail,setDetail]=useState(0);
  const copy=useRef<HTMLDivElement>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const drag=useRef<{id:number;x:number}|null>(null);
  const rotate=(radians:number)=>window.dispatchEvent(new CustomEvent("career-drag",{detail:{index,radians}}));
  const dots=useRef<(HTMLButtonElement|null)[]>([]);
  const previous=useRef(0);
  useEffect(()=>{
    const select=(event:Event)=>setIndex((event as CustomEvent<number>).detail);
    window.addEventListener(EXP_EVENT,select);
    return ()=>window.removeEventListener(EXP_EVENT,select);
  },[]);
  useLayoutEffect(()=>{
    const direction=Math.sign(index-previous.current);
    previous.current=index;
    if(!copy.current || !direction || prefersReducedMotion())return;
    const animations=Array.from(copy.current.children,(child,i)=>child.animate([
      {opacity:0,transform:`translateY(${direction*10}px)`},{opacity:1,transform:"translateY(0)"}
    ],{duration:355,delay:i*23,easing:"cubic-bezier(.18,.72,.25,1)",fill:"backwards"}));
    return ()=>animations.forEach(a=>a.cancel());
  },[index]);
  const job=roles[index], chapter=chapters[index], selected=roles[detail];
  return <section id="experience" className="journey-station journey-station--experience" aria-label="Experience">
    <div className="work-pin career-pin">
      <div className="career-grip" aria-hidden="true"
        onPointerDown={e=>{
          if(!e.isPrimary||e.button!==0)return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current={id:e.pointerId,x:e.clientX};
        }}
        onPointerMove={e=>{
          if(drag.current?.id!==e.pointerId)return;
          const dx=e.clientX-drag.current.x;
          drag.current.x=e.clientX;
          rotate(dx*5/e.currentTarget.clientWidth);
        }}
        onLostPointerCapture={()=>{drag.current=null;}}
      />
      <article className="career-story">
        <div className="career-kicker"><i aria-hidden/>Experience <span>/</span> {String(index+1).padStart(2,"0")}</div>
        <div ref={copy} aria-live="polite">
          <p className="career-dates">{periods[index]}</p>
          <h2>{job.company}</h2>
          <p className="career-role">{job.role}</p>
          <p className="career-storyline">{chapter.story}</p>
          <ul className="career-tech" aria-label="Areas of work">{chapter.tools.map(tool=><li key={tool}>{tool}</li>)}</ul>
        </div>
        <div className="career-actions"><button className="career-more" aria-haspopup="dialog" onClick={()=>{
          setDetail(index); dialog.current?.showModal();
        }}>Role details <span aria-hidden>↗</span></button>
          <button className="career-turn" onClick={() => window.dispatchEvent(new CustomEvent(ROTATE_MODEL_EVENT, { detail: index }))}>
            <span aria-hidden>⟳</span> Rotate model
          </button>
        </div>
      </article>
      <div className="career-timeline" style={{"--milestone":index} as React.CSSProperties} role="group" aria-label="Career milestones" onKeyDown={event=>{
        const d=event.key==="ArrowRight"?1:event.key==="ArrowLeft"?-1:0;
        if(!d)return;
        event.preventDefault();event.stopPropagation();
        const i=Math.max(0,Math.min(roles.length-1,dots.current.indexOf(document.activeElement as HTMLButtonElement)+d));
        dots.current[i]?.focus({preventScroll:true});goToExpIndex(i);
      }}>
        {roles.map((role,i)=><button key={role.company} ref={el=>{dots.current[i]=el}}
          aria-label={labels[i]+" "+role.company} aria-current={i===index}
          onClick={()=>goToExpIndex(i)}>
            <i aria-hidden/><span>{labels[i]}</span><small>{chapters[i].title}</small>
        </button>)}
      </div>
      <dialog ref={dialog} className="career-dialog" data-lenis-prevent aria-labelledby="career-detail-title"
        onClick={e=>{if(e.target===dialog.current)dialog.current?.close()}}>
        <div>
          <div className="career-dialog-head"><p className="career-kicker">Role details</p><button autoFocus onClick={()=>dialog.current?.close()} aria-label="Close role details">×</button></div>
          <p className="career-dates">{periods[detail]}</p>
          <h2 id="career-detail-title">{selected.company}</h2>
          <p className="career-role">{selected.role} · {selected.location}</p>
          <ul>{selected.bullets.map(item=><li key={item}>{item}</li>)}</ul>
          {detail===2&&<Link to="/work/braincount">Explore Braincount ↗</Link>}
        </div>
      </dialog>
    </div>
  </section>;
}
