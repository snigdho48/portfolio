import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { RiArrowLeftLine, RiArrowRightLine, RiArrowRightUpLine, RiFullscreenLine, RiPauseFill, RiPlayFill } from "react-icons/ri";
import { getAdjacentProjects, getProjectBySlug, projects, type Project } from "@/data/portfolio";
import { chapters } from "@/data/chapters";
import Seo from "@/components/Seo";
import { prefersReducedMotion } from "@/utils/heroCapabilities";
import "./study.css";

const ProjectSky=lazy(()=>import("./ProjectSky"));
const Lightbox=lazy(()=>import("@/components/ScreenshotLightbox"));
const number=(n:number)=>String(n).padStart(2,"0");
const back=(slug:string)=>"/?project="+slug+"#work";

function Viewer({project}:{project:Project}){
  const chapter=chapters[project.slug];
  const images=useMemo(()=>project.screenshots.map((image,i)=>({
    ...image,alt:project.title+" · "+chapter.captions[i]
  })),[project,chapter]);
  const count=images.length;
  const [index,setIndex]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [open,setOpen]=useState(false);
  const stage=useRef<HTMLDivElement>(null);
  const start=useRef<number|null>(null);
  const suppress=useRef(false);
  const select=useCallback((step:number)=>{
    setPlaying(false);
    setIndex(i=>(i+step+count)%count);
  },[count]);
  const close=useCallback(()=>setOpen(false),[]);
  const prev=useCallback(()=>select(-1),[select]);
  const next=useCallback(()=>select(1),[select]);
  useEffect(()=>{
    if(!playing)return;
    const interval=window.setInterval(()=>{
      if(!document.hidden)setIndex(i=>(i+1)%count);
    },3900);
    return ()=>window.clearInterval(interval);
  },[playing,count]);

  const phone=chapter.portrait;
  return <div className={"viewer"+(phone?" phones":"")} role="region" aria-label={project.title+" screenshots"}
    onKeyDown={event=>{
      if(open || count<2)return;
      if(event.key==="ArrowLeft"){event.preventDefault();prev();}
      if(event.key==="ArrowRight"){event.preventDefault();next();}
    }}>
    <div className="display-stage" ref={stage}
      onPointerMove={event=>{
        const el=stage.current;
        if(!el||event.pointerType!=="mouse"||prefersReducedMotion())return;
        const bounds=el.getBoundingClientRect();
        el.style.setProperty("--yaw",((event.clientX-bounds.left)/bounds.width-.5)*9+"deg");
        el.style.setProperty("--pitch",(.5-(event.clientY-bounds.top)/bounds.height)*7+"deg");
      }}
      onPointerLeave={()=>{
        stage.current?.style.removeProperty("--yaw");
        stage.current?.style.removeProperty("--pitch");
      }}
      onTouchStart={event=>{start.current=event.touches.length===1?event.touches[0].clientX:null;suppress.current=false;}}
      onTouchEnd={event=>{
        if(start.current===null||count<2)return;
        const diff=event.changedTouches[0].clientX-start.current;
        start.current=null;
        if(Math.abs(diff)>44){suppress.current=true;select(diff<0?1:-1);}
      }}>
      <div className="display-rig">
        {phone && [-1,1].map(side=>{
          const img=images[(index+side+count)%count];
          return <button key={side} className={"aux-screen "+(side<0?"rear-left":"rear-right")}
            aria-label={"Show "+img.alt} onClick={()=>{if(!suppress.current)select(side);}}>
            <img src={img.src} alt="" draggable={false}/>
          </button>;
        })}
        <button type="button" className="display-frame" aria-label={"Enlarge "+images[index].alt}
          onClick={()=>{if(suppress.current){suppress.current=false;return;}setPlaying(false);setOpen(true);}}>
          <img key={index} src={images[index].src} alt={images[index].alt} draggable={false} fetchPriority="high"/>
          <span className="enlarge"><RiFullscreenLine/></span>
        </button>
      </div>
    </div>
    <div className="viewer-controls">
      {count>1&&<button onClick={prev} aria-label="Previous screenshot"><RiArrowLeftLine/></button>}
      <div aria-live={playing?"off":"polite"} className="screen-label">
        {count>1&&<small>{number(index+1)} / {number(count)}</small>}
        {chapter.captions[index]}
      </div>
      {count>1&&<>
        <button aria-label={playing?"Pause slideshow":"Play slideshow"} onClick={()=>setPlaying(!playing)}>
          {playing?<RiPauseFill/>:<RiPlayFill/>}
        </button>
        <button onClick={next} aria-label="Next screenshot"><RiArrowRightLine/></button>
      </>}
    </div>
    {count>1&&<div className="filmstrip">
      {images.map((image,i)=><button key={image.src} aria-label={"Show screenshot "+(i+1)+", "+chapter.captions[i]}
        aria-current={i===index} onClick={()=>{setPlaying(false);setIndex(i);}}>
        <img src={image.src} alt="" loading="lazy"/>
      </button>)}
    </div>}
    {open&&<Suspense fallback={null}><Lightbox images={images} index={index} open onClose={close} onNext={next} onPrev={prev}/></Suspense>}
  </div>;
}

function Story({project:p}:{project:Project}){
  const {prev,next}=getAdjacentProjects(p.slug);
  const chapter=chapters[p.slug];
  const stack=p.stack.filter(item=>!item.includes("[PLACEHOLDER]"));
  const article=useRef<HTMLElement>(null);
  useLayoutEffect(()=>{
    sessionStorage.setItem("work-slug",p.slug);
    window.scrollTo({top:0,behavior:"instant"});
    const root=article.current;
    if(!root || prefersReducedMotion())return;
    const observer=new IntersectionObserver(entries=>{
      for(const item of entries) if(item.isIntersecting){
        item.target.classList.add("exposed");
        observer.unobserve(item.target);
      }
    },{rootMargin:"0px 0px -4% 0px"});
    root.querySelectorAll("[data-reveal]").forEach(el=>observer.observe(el));
    return ()=>observer.disconnect();
  },[p.slug]);
  return <article className="study" ref={article} style={{"--glint":chapter.accent,"--ink":chapter.ink} as CSSProperties}>
    <Seo title={p.title} description={p.purpose} path={"/work/"+p.slug} image={p.screenshots[0].src} type="article"/>
    <div className="project-top">
      <Link to={back(p.slug)}><RiArrowLeftLine/> Selected work</Link>
      <span>Project <b>{number(projects.indexOf(p)+1)}</b> / {number(projects.length)}</span>
    </div>
    <div className="project-opening">
      <header className="project-title">
        <p className="chapter-label">{chapter.category}</p>
        <h1>{p.title}</h1>
        <p className="summary">{chapter.intro}</p>
        {stack.length>0&&<ul className="project-stack" aria-label="Technology stack">{stack.map(s=><li key={s}>{s}</li>)}</ul>}
        <a className="visit" href={p.liveUrl} target="_blank" rel="noreferrer">{p.liveUrl.includes("play.google.com")?"View on Google Play":"Visit project"} <RiArrowRightUpLine/></a>
      </header>
      <Viewer project={p}/>
    </div>
    <section className="project-story" aria-label="Project details">
      <div className="story-intro" data-reveal>
        <p className="chapter-label">{p.title}</p>
        <h2>{p.contributionsArePlaceholder?"How it works":"My contribution"}</h2>
      </div>
      <div className="story-steps">
        {chapter.sections.map(([title,copy],i)=><section data-reveal key={title}>
          <span>{number(i+1)}</span><h3>{title}</h3><p>{copy}</p>
        </section>)}
        {!p.contributionsArePlaceholder&&<details>
          <summary>Full responsibilities</summary>
          <ul>{p.contributions.map(c=><li key={c}>{c}</li>)}</ul>
        </details>}
      </div>
    </section>
    <nav className="project-links" data-reveal aria-label="Other projects">
      <Link to={prev?"/work/"+prev.slug:back(p.slug)}><RiArrowLeftLine/>{prev?.title??"Selected work"}</Link>
      {next?<Link to={"/work/"+next.slug} className="following">
        <small>Next project</small><strong>{next.title}</strong><RiArrowRightLine/>
      </Link>:<Link to="/#contact" className="following"><small>Contact</small><strong>Let’s talk</strong><RiArrowRightLine/></Link>}
    </nav>
  </article>;
}

export default function CaseStudy(){
  const project=getProjectBySlug(useParams().slug??"");
  if(!project)return <Navigate to="/" replace/>;
  return <>
    <Suspense fallback={null}>
      <ProjectSky index={projects.indexOf(project)} accent={chapters[project.slug].accent}/>
    </Suspense>
    <Story key={project.slug} project={project}/>
  </>;
}

