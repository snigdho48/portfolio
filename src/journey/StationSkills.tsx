import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { projects, skillGroups } from "@/data/portfolio";
import { skillsTip } from "./skillsTip";
import { skillsFocus } from "./skillsFocus";
import { select as playSelection } from "@/utils/sfx";

const groups = [
  { title: "Architecture", story: "I designed the campaign APIs and data models behind Braincount’s reporting.", project: "braincount" },
  { title: "Backend", story: "I built Django APIs and Celery workers to process campaign data in the background.", project: "braincount" },
  { title: "Frontend", story: "I connected the Papercable dashboard to live media engagement data.", project: "papercable" },
  { title: "Mobile", story: "I connected the Flutter app to account verification and application tracking.", project: "dbid" },
  { title: "Data", story: "I tuned queries and indexes for large monitoring datasets across concurrent campaigns.", project: "braincount" },
  { title: "Cloud & DevOps", story: "I supported production deployments and monitored services on Linux servers.", project: "braincount" },
  { title: "Mentoring", story: "I review code with junior engineers and help them make architecture decisions.", project: "" },
];
const tileGroups = [1,1,2,5,5,3,4,5,5,3];

export default function StationSkills() {
  const [index,setIndex] = useState(1);
  useEffect(() => {
    function select(event: Event) {
      const tile = (event as CustomEvent<number>).detail;
      playSelection("skill", tile);
      setIndex(tileGroups[tile] ?? 1);
    }
    window.addEventListener("skill:select",select);
    return () => window.removeEventListener("skill:select",select);
  }, []);
  useEffect(()=>{skillsFocus.area=index},[index]);
  const picker=useRef<HTMLDialogElement>(null);
  const group = groups[index];
  const project = projects.find(p => p.slug === group.project);
  function move(direction:number) {
    skillsFocus.idx = -1;
    const next = (index + direction + groups.length) % groups.length;
    playSelection("skill", next);
    setIndex(next);
  }

  return (
    <section id="skills" className="journey-station journey-station--skills" aria-label="Skills">
      <div className="journey-station__inner journey-col">
        <p className="journey-eyebrow">Skills in practice</p>
        <div key={index} className="skill-story" aria-live="polite">
          <h2 className="journey-h2">{group.title}</h2>
          <p className="journey-lead">{group.story}</p>
          <p className="tool-list">{skillGroups[index].items.join(" · ")}</p>
          {project ? <Link to={"/work/"+project.slug}>{project.title} ↗</Link> : <Link to="#about">How I work ↓</Link>}
        </div>
        <div className="skill-nav">
          <button className="step" aria-label="Previous skill" onClick={()=>move(-1)}>←</button>
          <button className="skill-picker" aria-label="Choose skill area" aria-haspopup="dialog" onClick={()=>picker.current?.showModal()}>{index+1} / {groups.length} <span aria-hidden>⌄</span></button>
          <button className="step" aria-label="Next skill" onClick={()=>move(1)}>→</button>
        </div>
      </div>
      <dialog className="career-dialog select-skill" ref={picker} data-lenis-prevent aria-label="Skill areas" onClick={e=>{if(e.target===picker.current)picker.current.close();}}>
        <div>
          <div className="career-dialog-head"><p className="career-kicker">Skills in practice</p><button onClick={()=>picker.current?.close()} aria-label="Close skill areas">×</button></div>
          {groups.map((item,i)=><button key={item.title} className="choose-area" aria-current={i===index} onClick={()=>{move(i-index);picker.current?.close();}}>
            <span>0{i+1}</span>{item.title}
          </button>)}
        </div>
      </dialog>
      <div className="skills-tip" role="tooltip" ref={el=>{skillsTip.el=el;}}/>
    </section>
  );
}
