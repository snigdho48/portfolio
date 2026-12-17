import { education, languages, siteConfig } from "@/data/portfolio";

/** Calmer HTML overlay for About - soft 3D field behind. */
export default function StationAbout() {
  return (
    <section
      id="about"
      className="journey-station journey-station--about"
      aria-label="About"
    >
      <div className="journey-station__inner journey-about">
        <div className="portrait-orbit">
          <div className="portrait-frame">
            <img className="author" src="/snigdho.png" alt={siteConfig.name} loading="lazy" />
          </div>
        </div>
        <div className="profile-heading">
          <p className="journey-eyebrow">About · Dhaka <span className="ground-coordinates">23.81° N &nbsp; 90.41° E</span></p>
          <h2 className="journey-h2">{siteConfig.name}</h2>
        </div>
        <p className="journey-lead journey-lead--wide">I’m a software engineer based in Dhaka with three years of experience building production backend systems. I build REST APIs and background workers with Python and Django, then follow the data through to React dashboards and Flutter apps. I spend much of my time improving database performance, keeping services reliable and mentoring junior engineers.</p>
        <details className="method"><summary>How I work</summary>{siteConfig.howIWork.map(line=><p key={line}>{line}</p>)}</details>
        <div className="journey-glass-cards journey-glass-cards--about">
          <article className="journey-glass-card">
            <h3 className="h3">Education</h3>
            <p>{education.degree}</p>
            <p className="journey-glass-card__meta">
              {education.school} | {education.period} | {education.location}
            </p>
            <p>GPA {education.gpa}</p>
          </article>
          <article className="journey-glass-card">
            <h3 className="h3">Languages</h3>
            <ul>
              {languages.map((lang) => (
                <li key={lang.name}>
                  {lang.name} - {lang.level}
                </li>
              ))}
            </ul>
          </article>
          <article className="journey-glass-card">
            <h3 className="h3">Now</h3>
            <p>{siteConfig.now.role}</p>
            <p className="journey-glass-card__meta">
              {siteConfig.now.location} | {siteConfig.now.status}
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}
