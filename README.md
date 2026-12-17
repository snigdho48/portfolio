# Snigdho V6 — The Signal

This is a separate Vite project. V5 can stay open on port 5185.

## Local preview

Run these commands in the V6 folder with the installed dependencies.

```powershell
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1 --port 5186 --strictPort
```

Open [the introduction](http://127.0.0.1:5186/). Drag or swipe horizontally across Earth to turn it. Vertical swipes continue the journey. Select the O or Explore work to follow the lens through to the gallery. The menu can jump directly to a chapter. For live source edits run `npm.cmd run dev -- --host 127.0.0.1 --port 5186 --strictPort` instead of preview.

## Checks

- `npm.cmd run lint` checks the source.
- With the preview running and Chrome installed, `node navigation.cjs` checks desktop and mobile navigation and opens a case study.
- `node review.cjs 390 1280` exercises the gallery, role details, rotation control, skill selector, About disclosure, desktop sound toggle and contact validation. It writes screenshots to the review folder.
- `node flight.cjs 390 1280` captures the opening flight. Set `$env:CAREER='1'` before running it to capture the gallery flight from Eddy to the first role instead. Use one of `CAREER`, `SKILLS`, `ABOUT` or `CONTACT` at a time. To check the final return signal on its own, set `$env:CONTACT='1'` and `$env:FRAMES='76 81 85 89 93 96 100'`.
- `node orbit.cjs 1280 390 584` captures the moving sunrise and checks drag, touch scrolling and entry into Work.
- `node cases.cjs` walks through all eight projects at two screen sizes, checks the images, opens the full-screen viewer and returns to the selected project.

## Project pages and contact

The screen captions, colours, summaries and project notes are in `src/data/chapters.ts`. The original project records in `src/data/portfolio.ts` determine whether each page shows personal contributions or a product walkthrough. Each project uses its own address under `/work/`. A production host needs to serve `index.html` for these deep links.

Contact opens a prefilled draft in the visitor's email app when direct sending is unavailable. To use the existing EmailJS integration, configure `VITE_EMAILJS_SERVICE_ID`, `VITE_EMAILJS_TEMPLATE_ID` and `VITE_EMAILJS_PUBLIC_KEY` before building.

## Visuals

OrbitSky renders a rotating sphere from the [NASA Earth Observatory Black Marble 2016 night map](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/). The 3600 × 1800 JPEG is served locally from public/orbit/earth.jpg. The atmosphere, clouds, sun, and lighting are artistic shader effects. StarFlight projects instanced stars at different depths. GravityWell renders a stylized accretion disk inside the interactive Skills system.

## The Signal

The moving light starts at sunrise, passes through the project displays and career models, enters the Skills system and reappears by the portrait. A satellite receives the light at its animated dish and relays it back to a point on the globe using the approximate coordinates of Dhaka. Scroll backward to reverse the path. Stereo motion audio is opt-in and its setting is saved in the browser.

The miniature models, career assemblies, rotating skill worlds and satellite parts are built in Three.js. See `projectStage.ts`, `CareerModels.tsx`, `SkillWorld.tsx`, `RelayFinish.tsx` and `ContactPortal.tsx` in `src/journey`. The camera and light trail share the flight paths. Desktop postprocessing adds depth blur during movement, gravitational lens distortion, edge smoothing and bloom. Narrow, touch or lower-power devices keep the 3D journey with fewer cloud samples and skip these passes.

