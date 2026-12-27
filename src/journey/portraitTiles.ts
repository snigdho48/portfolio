import { mulberry32 } from "./rng";

// Each buffer is an ordered subset of the original draw. Sorting by delay
// would change which shard covers its neighbours when they tumble.
const limits = [.12, .24, .35, .46];

export function portraitBand(gather: number, release: number) {
  // Either smoothstep in the vertex shader can fully collapse the quad.
  // Allow for float32 rounding near both edges of the transition.
  const edge = Math.min(gather * 1.09, (1 - release) / .78) + .001;
  for (let i = 0; i < limits.length; i++) {
    if (edge <= limits[i]) return i;
  }
  return limits.length;
}

export function portraitTiles(map: Uint8Array) {
  const rand = mulberry32(665);
  const data = new Float32Array(map.length * 4);
  const delays = new Float32Array(map.length);
  let count = 0;
  for (let i = 0; i < map.length; i++) {
    const x = (i % 144 + .5) / 72 - 1;
    const y = (Math.floor(i / 144) + .5) / 72 - 1;
    if (x * x + y * y >= 1.021) continue;
    const j = count * 4;
    data[j] = x;
    data[j + 1] = y;
    data[j + 2] = map[i] / 255;
    data[j + 3] = rand();
    delays[count++] = .39 * Math.hypot(data[j], data[j + 1]) + .28 * data[j + 3] - .095 * data[j + 2];
  }
  const packed = new Float32Array(count * 4);
  const bands = limits.map(limit => {
    let n = 0;
    for (let i = 0; i < count; i++) {
      if (delays[i] >= limit) continue;
      for (let j = 0; j < 4; j++) packed[n++] = data[i * 4 + j];
    }
    return packed.slice(0, n);
  });
  bands.push(data.subarray(0, count * 4));
  return bands;
}
