/** Gesture-unlocked, procedural sound for the orbit journey. All envelopes
 * run on the audio clock, independent of dropped display frames. */
const KEY = "snigdho-sound";
const roots = [73.42, 98, 65.41, 110, 87.31, 73.42];
const voices = [1, 1.125, 1.3333, 1.5, 1.6667, 2, 2.25];
// Earth escape, mechanical rail, skills orbit, portrait, satellite uplink.
const flights = [
  { air: .165, cutoff: 2150, lift: 102, shine: .022, harmonic: 3 },
  { air: .17, cutoff: 890, lift: 58, shine: .03, harmonic: 2 },
  { air: .09, cutoff: 3000, lift: 84, shine: .05, harmonic: 4 },
  { air: .11, cutoff: 1200, lift: 48, shine: .032, harmonic: 3 },
  { air: .115, cutoff: 2490, lift: 123, shine: .042, harmonic: 5 },
];
type Selection = "work" | "role" | "model" | "skill";
let station = 0;
let rig: ReturnType<typeof createRig> | undefined;
const subscribers = new Set<() => void>();

function createRig(c: AudioContext) {
  const t = c.currentTime;
  const bus = c.createGain();
  const guard = c.createDynamicsCompressor();
  guard.threshold.value = -14;
  guard.knee.value = 12;
  guard.ratio.value = 4;
  guard.attack.value = .005;
  guard.release.value = .22;
  const volume = c.createGain();
  volume.gain.value = 0;
  volume.gain.linearRampToValueAtTime(.86, t + .063);
  bus.connect(guard).connect(volume).connect(c.destination);

  // Reflections cross the stereo field and lose their high end with distance.
  const send = c.createGain();
  send.gain.value = .24;
  const echo = c.createDelay(.6);
  echo.delayTime.value = .235;
  const damp = c.createBiquadFilter();
  damp.frequency.value = 2300;
  const feedback = c.createGain();
  feedback.gain.value = .28;
  const reflections = c.createStereoPanner();
  reflections.pan.value = .36;
  send.connect(echo).connect(damp).connect(reflections).connect(bus);
  damp.connect(feedback).connect(echo);

  const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  // A short pitched transient or filtered burst. The sustained layers below
  // reuse their nodes for the entire trip, even during a fast scroll.
  function sweep(from: number, to: number, peak: number, length: number,
    offset = 0, pan = 0, attack = .009, type: "sine" | "triangle" | "air" = "sine") {
    const at = c.currentTime + offset;
    const env = c.createGain();
    const position = c.createStereoPanner();
    position.pan.value = pan;
    env.connect(position).connect(bus);
    if (from > 190 && length > .1) position.connect(send);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(peak, at + attack);
    env.gain.exponentialRampToValueAtTime(.00005, at + length);
    let source: AudioScheduledSourceNode;
    let pitch: AudioParam;
    if (type === "air") {
      const rush = c.createBufferSource();
      rush.buffer = noise;
      const filter = c.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 1.6;
      rush.connect(filter).connect(env);
      pitch = filter.frequency;
      source = rush;
    } else {
      const partial = c.createOscillator();
      partial.type = type;
      partial.connect(env);
      pitch = partial.frequency;
      source = partial;
    }
    pitch.setValueAtTime(from, at);
    pitch.exponentialRampToValueAtTime(to, at + length * .61);
    source.start(at);
    source.stop(at + length);
  }

  // A breathing harmonic field tuned to the current station.
  const bed = [1, 2.003, 3.002, 4.997].map((ratio, i) => {
    const osc = c.createOscillator();
    osc.frequency.value = roots[station] * ratio;
    const gain = c.createGain();
    const depth = [.024, .014, .011, .005][i];
    gain.gain.value = depth;
    const pan = c.createStereoPanner();
    pan.pan.value = [0, -.32, .42, -.55][i];
    osc.connect(gain).connect(pan).connect(bus);
    const mod = c.createOscillator();
    mod.frequency.value = [.11, .17, .23, .31][i];
    const range = c.createGain();
    range.gain.value = depth * .78;
    mod.connect(range).connect(gain.gain);
    mod.start();
    osc.start();
    return { pitch: osc.frequency, ratio };
  });

  const wind = c.createBufferSource();
  wind.buffer = noise;
  wind.loop = true;
  const band = c.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = 1.1;
  const air = c.createGain();
  air.gain.value = 0;
  const engine = c.createOscillator();
  engine.type = "triangle";
  engine.frequency.value = 68;
  const thrust = c.createGain();
  thrust.gain.value = 0;
  const glint = c.createOscillator();
  const glow = c.createGain();
  glow.gain.value = 0;
  const head = c.createStereoPanner();
  wind.connect(band).connect(air).connect(head);
  glint.connect(glow).connect(head);
  engine.connect(thrust).connect(head).connect(bus);
  head.connect(send);
  glint.start();
  wind.start();
  engine.start();

  let nextUpdate = 0;
  let lastGate = -1;
  let pastGate = station > 0;
  function fly(x: number, speed: number, progress: number, direction: number) {
    const now = c.currentTime;
    if (speed > 0 && now < nextUpdate) return;
    nextUpdate = now + .025;
    const power = Math.tanh(speed);
    const leg = Math.max(0, Math.min(4, Math.floor(progress * 5)));
    const flight = flights[leg];
    const phase = Math.max(0, progress * 5 - leg);
    const glide = phase * phase * (3 - 2 * phase);
    const forward = direction >= 0;
    head.pan.setTargetAtTime(Math.max(-.85, Math.min(.85, x * .78)), now, .065);
    band.frequency.setTargetAtTime(260 + power * flight.cutoff * (forward ? 1 : .65), now, .084);
    air.gain.setTargetAtTime(flight.air * power, now, power ? .058 : .106);
    engine.frequency.setTargetAtTime(roots[leg] + flight.lift * glide, now, .094);
    thrust.gain.setTargetAtTime(.072 * power, now, power ? .074 : .16);
    glint.frequency.setTargetAtTime(roots[leg] * flight.harmonic * (1 + glide), now, .056);
    glow.gain.setTargetAtTime(flight.shine * power, now, power ? .063 : .13);
    // Hysteresis around the physical aperture prevents chatter when scrubbing.
    if (progress < 0 || (pastGate ? progress > .042 : progress < .064)) return;
    pastGate = !pastGate;
    if (now - lastGate < .62) return;
    lastGate = now;
    sweep(171, 43, .19, .92, 0, 0, .028);
    sweep(pastGate ? 330 : 2600, pastGate ? 3400 : 240, .28, .86, 0, -.26, .14, "air");
    sweep(pastGate ? 147 : 588, pastGate ? 588 : 147, .057, .84, .02, .35, .16, "triangle");
  }

  function land(index: number, first: boolean) {
    const root = roots[index];
    for (const layer of bed) layer.pitch.setTargetAtTime(root * layer.ratio, c.currentTime, .13);
    pastGate = index !== 0;
    sweep(155, root * .7, .153, .91, 0, 0, .027);
    if (first || index === 0) {
      sweep(300, 2500, .29, 1.22, 0, -.23, .22, "air");
      sweep(root * 1.4, root * 2, .104, 1.34, .01, 0, .17, "triangle");
      [4, 6, 9].forEach((r, i) => sweep(root * r * .985, root * r, .064 - i * .01, 1.64, .12 + i * .126, -.5 + .47 * i, .038));
    } else if (index === 5) {
      // The satellite acquires the signal, followed by a wider answering ping.
      sweep(2400, 670, .26, .49, 0, -.45, .047, "air");
      sweep(882, 881, .072, .65, .09, -.47);
      sweep(1176, 1175, .06, 1.53, .31, .48);
      sweep(441, 440, .062, 1.73, .34, .17, .075);
    } else {
      const upper = [0, 4, 3, 6, 5][index];
      sweep(root * upper, root * upper, .067, 1.05, .035, -.28, .026);
      sweep(root * 2.99, root * 3, .056, 1.25, .149, .32, .058, "triangle");
      if (index === 2) sweep(1580, 220, .33, .38, 0, 0, .019, "air");
    }
  }

  let nextPress = 0;
  let nextSpin = 0;
  let nextSelect = 0;
  let turns = 0;
  function ratchet(radians: number) {
    turns += radians;
    if (Math.abs(turns) < Math.PI / 9 || c.currentTime < nextSpin) return;
    turns %= Math.PI / 9;
    nextSpin = c.currentTime + .082;
    const pan = .35 * Math.sign(radians);
    sweep(1550, 510, .21, .118, 0, pan, .004, "air");
    sweep(270, 125, .046, .17, .004, pan, .005, "triangle");
  }
  function spin(speed: number) {
    if (c.currentTime < nextSpin || Math.abs(speed) < .009) return;
    nextSpin = c.currentTime + .13;
    const strength = Math.min(1, Math.abs(speed) * 4);
    const pan = Math.sign(speed) * .5;
    sweep(380 + 1440 * strength, 190, .27 * strength, .54, 0, pan, .074, "air");
    sweep(86 + 68 * strength, 82, .068 * strength, .62, 0, pan, .046, "triangle");
  }
  function selection(kind: Selection, index: number) {
    if (c.currentTime < nextSelect) return;
    nextSelect = c.currentTime + .087;
    const pan = index % 2 ? .33 : -.33;
    const ratio = voices[Math.abs(index) % voices.length];
    if (kind === "model") {
      sweep(290, 1630, .33, .78, 0, -pan, .113, "air");
      sweep(105, 222, .088, .67, 0, pan, .081, "triangle");
      sweep(210, 64, .12, .36, .47);
      sweep(2170, 680, .27, .18, .47, pan, .011, "air");
    } else if (kind === "role") {
      sweep(184 * ratio, 62, .15, .49, 0, pan, .009, "triangle");
      sweep(3600, 430, .24, .26, .059, -pan, .008, "air");
    } else if (kind === "skill") {
      const hz = 440 * ratio;
      sweep(hz, hz, .066, .71, 0, pan);
      sweep(hz * 1.501, hz * 1.5, .035, .87, .068, -pan);
    } else {
      sweep(1800, 530, .24, .164, 0, pan, .006, "air");
      sweep(196 * ratio, 147 * ratio, .094, .28, 0, pan, .005, "triangle");
      sweep(392 * ratio, 392 * ratio, .04, .32, .063, -pan);
    }
  }

  return {
    fly, land, spin, ratchet, selection,
    press() {
      if (c.currentTime < nextPress) return;
      nextPress = c.currentTime + .085;
      sweep(1250, 450, .044, .073, 0, 0, .003);
      sweep(3400, 1500, .15, .054, 0, 0, .003, "air");
    },
    resume() { void c.resume().catch(() => {}); },
    pause() { void c.suspend().catch(() => {}); },
    dispose() {
      volume.gain.cancelScheduledValues(c.currentTime);
      volume.gain.setTargetAtTime(0, c.currentTime, .014);
      // Closing this rig also releases any outstanding delays and scheduled hits.
      window.setTimeout(() => { void c.close(); }, 105);
    },
  };
}

export function subscribeSound(fn: () => void) {
  subscribers.add(fn);
  return () => { subscribers.delete(fn); };
}
export function isSoundOn() { return !!rig; }
export function storedPreference() {
  try { return localStorage.getItem(KEY) === "1"; }
  catch { return false; }
}

function visibility() {
  if (document.hidden) rig?.pause();
  else rig?.resume();
}

export function startSound() {
  if (rig) return rig.resume();
  const AC = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  rig = createRig(new AC());
  rig.resume();
  rig.land(station, true);
  document.addEventListener("visibilitychange", visibility);
  subscribers.forEach(fn => fn());
}
export function stopSound() {
  document.removeEventListener("visibilitychange", visibility);
  rig?.dispose();
  rig = undefined;
  subscribers.forEach(fn => fn());
}
export function setSound(enabled: boolean) {
  if (enabled) startSound();
  else stopSound();
  try { localStorage.setItem(KEY, rig ? "1" : "0"); }
  catch { /* Private browsing may disable storage. */ }
}

export function trackSignal(x: number, speed: number, progress = -1, direction = 0) {
  rig?.fly(x, speed, progress, direction);
}
export function arrive(index: number) {
  if (station === index || index < 0 || index >= roots.length) return;
  station = index;
  rig?.land(index, false);
}
export function spinEarth(speed: number) { rig?.spin(speed); }
export function spinModel(radians: number) { rig?.ratchet(radians); }
export function select(kind: Selection, index: number) {
  // The 3D panels also emit their initial index while off screen.
  if ((kind === "work" && station !== 1) || (kind === "role" && station !== 2)) return;
  rig?.selection(kind, index);
}
export function press() { rig?.press(); }
