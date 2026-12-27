# Snigdho V6.5 — The Signal

A standalone WebGL 2 portfolio, built from V6's blue Earth and silver signature with V7's ringed planet and scroll motion. Earlier versions can run alongside it.

## Renderer

The WebGL 2 renderer keeps the scene at full resolution. It uses a separate compositing pass as wheel motion settles and preserves the atmospheric lighting, shutter samples and antialiasing.

Skills and About ease into motion on wheel input. A fast gesture stops at the next reading position. Run `node review/controlled/spin-wheel.cjs` to check small steps, continuous input and reversals.

The main journey and case study skies run on Three.js r187 with WebGL 2. The browser supplies WebGL. The project pins Three.js and its type declarations to 0.187.0. The KTX2 loader resolves its matching Basis files from the installed package. Vite serves them directly during development and fingerprints them for production. The six outlines in `src/journey/signature.typeface.json` retain the Helvetiker Bold shapes and license from r170.

The scrolling test prints the engine revision, WebGL version, shader language and drawing buffer size from the active canvas. Run `node cases.cjs` against the local preview to check the project skies.

## Run locally

This checkout has its own dependencies. On a fresh checkout run `npm.cmd ci`, then use the commands below.

```powershell
npm.cmd run build
npm.cmd run preview
```

Open [the production preview](http://127.0.0.1:5195/). For live source edits, `npm.cmd run dev` runs on [port 5194](http://127.0.0.1:5194/). Both servers bind to localhost. Use a browser with WebGL 2 and graphics acceleration enabled.

## Explore

- Drag Earth horizontally. Click the opening in the O or choose Explore work. Scroll in either direction to move the camera with the signal.
- Hover over a project to inspect its miniature and preview the software. Open a case study or use the controls to visit another project.
- Drag a career model to rotate it. Scroll past the infrastructure model to follow the beam through the mechanical aperture.
- Choose a skill area to see the corresponding tools. Point at an orbiting body or click to focus. Escape releases it.
- Continue to About to see the depth tiles lock together into the portrait. At Contact the satellite unfolds and returns the signal to Dhaka.

## Rendering

The WebGL scene shares a single camera. The sun, Earth and ringed planet use procedural shaders with spherical projection. The [NASA Black Marble night map](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) is served as a mipmapped KTX2 texture at its original 3600 × 1800 resolution. The source JPEG is retained for authoring. The local Basis transcoder comes from Three.js.

The ring assembly, star field, faceted wake, project miniatures, career models, skills system and satellite use geometry generated in code. The portrait uses the supplied photo and a 144 × 144 sampled relief stored in `public/orbit/relief.bin`. Each byte gives the depth of one potential tile, with rows ordered from bottom to top. The relief is an estimate from one photograph.

The desktop optical pass uses a full-resolution HDR target, depth, bloom and motion-dependent filtering. It packs RGB into a 32-bit floating-point pixel when EXT_color_buffer_float is available. Nonblocking WebGL fences bound queued work. Narrow and touch viewports run the same 3D journey with a lighter pass. Hidden tabs pause rendering. The project has no static alternative for unsupported browsers.

The camera, light trail and station models share the browser display timestamp. Each station becomes active before its children update their transforms. At startup, the renderer links programs and issues one tiny draw per station across separate frames to prepare buffers and textures. The direct path uses a 16 × 16 viewport before the normal canvas clear. The HDR path uses a separate target. The film compositor keeps native scene resolution and evaluates glow at the first mip level actually used. Work and Skills each submit one instanced cloud mesh.

During continuous scrolling, Lenis, camera progress and 3D animation use the same display clock. On each frame the camera follows the current scroll target, the station transforms and models update, and then the view is composed. The motion test limits camera lag during a fast reversal. The sky has a separate program for the night side and uses screen tiles to confine expensive lighting to the projected planets. All tiles render at the same drawing-buffer resolution. The cloud layers share a WebGL 2 texture array. Solid project screens skip the hidden centers of the backing layers.

## Checks

Run the browser checks against the production preview. Install a Playwright Chromium binary with `npx.cmd playwright install chromium` on a new machine.

- `npm.cmd run lint` checks the source.
- `node inertia.cjs` checks the camera and gallery response at 30, 60 and 120 Hz, including input reversals and pauses.
- `node review.cjs 390 1280` checks all chapters, project navigation, role details, rotation, skill selection, About and form validation.
- `node navigation.cjs` tests desktop and mobile chapter links.
- `node cases.cjs` checks all eight project routes and image viewers at two sizes.
- `node flight.cjs 1280` captures the opening flight. Set one of the environment variables `CAREER`, `SKILLS`, `ABOUT` or `CONTACT` to 1 to capture a later leg.
- `node benchmark.cjs 5195 1280` measures the intervals between frames submitted to WebGL in a 1280 × 720 headless Chromium viewport. Use width 1920 for Full HD. Set `$env:REVERSE='1'` to include the return journey. The JSON reports in `review` include the graphics renderer, median, p95 and maximum gaps in milliseconds. Submission counts do not measure display scanout.

### Measuring frame pacing

Run one test at a time with the production server running. Pause other copies of the scene when measuring one tab. By default each leg advances for 2.2 seconds and settles for about 0.85 seconds. Reports in `review/pacing` include the renderer, drawing buffer dimensions, CPU callback times, shader submissions and timing gaps. Desktop frames are counted at the WebGL fence. Touch viewports use the scene clear because they draw directly to the canvas. A 60 Hz display has a 16.67 ms frame budget. The report counts gaps over 25 ms separately from callbacks that did not draw a frame. GPU competition and system scheduling can affect both.

```powershell
node pacing.cjs desktop 1920
node pacing.cjs touch 390
$env:DETAIL='1'
node pacing.cjs all-stops 1920
Remove-Item Env:DETAIL
```

The default route goes forward and back. Set `$env:FORWARD='1'` for a single direction. Set `$env:FIRST='1'` or `$env:CONTACT='1'` to isolate the opening or final transition. Standalone runs use a new browser session.

For a steady sweep set the number of seconds per direction. The scrollbar reverses immediately at Contact and never pauses between chapters. Wheel mode sends 120-pixel wheel events through Chromium at regular intervals. It lets the site finish scrolling at each endpoint and includes this time in its measurement. The test checks the camera cues for the portrait and Contact so the last sections cannot silently disappear from a quick sweep.

```powershell
$env:CONTINUOUS='18'
node pacing.cjs continuous 1920
$env:CONTINUOUS='9'
node pacing.cjs rapid 1920
$env:CONTINUOUS='14'
$env:WHEEL='1'
node pacing.cjs wheel 1920
Remove-Item Env:WHEEL
$env:CONTINUOUS='12'
node pacing.cjs narrow 390
Remove-Item Env:CONTINUOUS
node review/pacing/summary.cjs continuous rapid wheel narrow
```

The narrow test uses a touch-capable desktop browser viewport.

### Testing continuous scrolling under GPU load

Run against the production preview. Set `GPU_LOAD` to the number of additive 1280 × 720 shader passes per frame on a second WebGL 2 page. The test records both pages so a slowdown of the competing workload is visible. Positive loads write to `review/gpu`. Leave it unset for an ordinary run.

```powershell
$env:GPU_LOAD='6'
$env:CONTINUOUS='18'
node pacing.cjs steady-stress 1920
$env:CONTINUOUS='14'
$env:WHEEL='1'
node pacing.cjs wheel-stress 1920
Remove-Item Env:WHEEL, Env:CONTINUOUS, Env:GPU_LOAD
node review/pacing/summary.cjs ../gpu/steady-stress ../gpu/wheel-stress
```

Performance data is generated locally. Keep browser settings and competing workloads consistent across measurements.

### Testing fast About and Contact reversals

These commands use the running production preview on port 5195. The first run drives eight uninterrupted round trips at 820 ms per leg. The second sends Chromium wheel input in 270 ms bursts and lets the site's inertia settle at each end. Each test checks the camera cues in both directions. The full route test immediately reverses at the bottom, so it may only show the start of the Contact reveal.

```powershell
$env:FULL_CHROMIUM='1'
$env:REVIEWS='1'
$env:GPU_LOAD='10'
$env:CONTACT='1'
$env:CYCLES='8'
$env:CONTINUOUS='0.82'
node pacing.cjs my-rapid 1920
$env:WHEEL='1'
$env:CYCLES='4'
$env:CONTINUOUS='0.27'
node pacing.cjs my-wheel 1920
Remove-Item Env:WHEEL, Env:CONTACT, Env:CYCLES
$env:GPU_LOAD='6'
$env:CONTINUOUS='9'
node pacing.cjs my-sweep 1920
Remove-Item Env:REVIEWS, Env:GPU_LOAD, Env:CONTINUOUS, Env:FULL_CHROMIUM
```

On Windows, `FULL_CHROMIUM=1` runs Playwright's installed full Chromium binary in headless mode. Leave it unset to use the headless shell. Keep the browser and drawing buffer the same across comparisons. The JSON files in `review/reversal` contain per-frame measurements. Use a new name for each run to keep earlier data.

## Deployment and content

Serve `dist` over HTTP with a rewrite to `index.html` for /work/ routes. The project chapters use `src/data/chapters.ts` and `src/data/portfolio.ts`. The contact form opens a prefilled email draft unless the existing EmailJS service, template and public key are configured via `VITE_EMAILJS_SERVICE_ID`, `VITE_EMAILJS_TEMPLATE_ID` and `VITE_EMAILJS_PUBLIC_KEY` before building.
