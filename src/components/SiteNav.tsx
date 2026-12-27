import SoundToggle from "./SoundToggle";
import { scrollNav } from "@/journey/scrollNav";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import ThemeToggle from "./ThemeToggle";
import Socials from "./Socials";
import { navSections, siteConfig } from "@/data/portfolio";

export default function SiteNav() {
  const { pathname, hash } = useLocation();
  const onLanding = pathname === "/";
  const [active, setActive] = useState("hero");
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!onLanding) return;

    // Observe a one-pixel strip at the viewport centre. This handles
    // pinned sections and jumps without reading layout on every scroll.
    let observer: IntersectionObserver | undefined;
    const sections = navSections.map(s=>s.id);
    const waitForMount = new MutationObserver(connect);
    function connect(){
      const nodes=sections.map(id=>document.getElementById(id));
      if(nodes.some(el=>!el))return;
      waitForMount.disconnect();
      observer?.disconnect();
      const top=Math.floor(window.innerHeight/2);
      const bottom=Math.max(0,window.innerHeight-top-1);
      observer=new IntersectionObserver(entries=>{
        for(const entry of entries){
          if(entry.isIntersecting && entry.intersectionRect.height>0)
            setActive(entry.target.id);
        }
      },{threshold:1e-9,rootMargin:`-${top}px 0px -${bottom}px 0px`});
      nodes.forEach(el=>{ if(el)observer?.observe(el); });
    }
    waitForMount.observe(document.body,{childList:true,subtree:true});
    connect();
    window.addEventListener("resize",connect);
    return ()=>{
      waitForMount.disconnect();
      observer?.disconnect();
      window.removeEventListener("resize",connect);
    };
  }, [onLanding]);

  useEffect(() => {
    if (hash && !new URLSearchParams(window.location.search).has("project")) {
      const id = hash.replace("#", "");
      const el = document.getElementById(id);
      if (!scrollNav.toSection(id)) el?.scrollIntoView({ behavior: "instant" });
    }
  }, [hash, pathname]);

  return (
    <header data-theme={onLanding?"dark":undefined} className="site-header" onKeyDown={e => { if (e.key === "Escape") setExpanded(false) }}>
      <div className="container site-header__inner">
        <Link to="/#hero" className="brand-mark" onClick={()=>{if (onLanding && hash==="#hero") scrollNav.toSection("hero");}} aria-label="Snigdho home">
          <img src="/mark.svg" width="42" height="42" alt="Snigdho"/>
        </Link>

        {onLanding && (
          <nav className={expanded ? "site-nav open" : "site-nav"} aria-label="Sections">
            <ul>
              {navSections.slice(1).map((section) => (
                <li key={section.id}>
                  <Link
                    to={`#${section.id}`}
                    onClick={() => {
                      setExpanded(false);
                      if (hash === "#"+section.id) scrollNav.toSection(section.id);
                    }}
                    className={`nav-link ${active === section.id ? "is-active" : ""}`}
                    aria-current={active === section.id ? "true" : undefined}
                  >
                    {section.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <div className="site-header__actions">
          {!onLanding && (
            <Link to={"/?project="+encodeURIComponent(pathname.split("/").pop()??"")+"#work"} className="nav-link">
              Work
            </Link>
          )}
          <a
            href={siteConfig.cvPath}
            className="nav-link nav-link--cv"
            download
          >
            CV ↓
          </a>
          <kbd className="nav-kbd" title="Command palette">
            Ctrl+K
          </kbd>
          <Socials />
          <SoundToggle />
          <ThemeToggle />
          {onLanding && <button className="menu-toggle" aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}>{expanded ? "Close" : "Menu"}</button>}
        </div>
      </div>
    </header>
  );
}
