// Lenis has already normalised line/page units and wheel sensitivity.
// Work in absolute scroll coordinates. Never queue the momentum that would
// carry the reader straight through Skills or About into another chapter.
export function createStationWheel() {
  let lastTarget = NaN, lastInput = -Infinity, direction = 0;
  let landed = -Infinity;
  let travel = 0, distance = 0;

  return function wheel(target: number, delta: number, now: number,
    present: number, skills: number, skillsEnd: number,
    about: number, aboutEnd: number, contact: number) {
    const sign = Math.sign(delta);
    if (!sign || !(present < skills && skillsEnd < about && aboutEnd < contact)) return delta;
    const down = sign > 0;
    const same = sign === direction && Math.abs(target - lastTarget) < 1;
    // A fresh gesture or reversal responds immediately. For a wheel that
    // keeps turning, bound the pause so continuous scrolling still works.
    const tail = same && now - lastInput < 180 && now - landed < 950;
    lastInput = now;
    direction = sign;
    if (tail) return 0;
    landed = -Infinity;

    if (!same || !distance) {
      distance = 0;
      travel = 0;
      if (Math.abs(target - (down ? skillsEnd : skills)) < 2)
        distance = down ? about - target : target - present;
      else if (Math.abs(target - (down ? aboutEnd : about)) < 2)
        distance = down ? contact - target : target - skillsEnd;
    }
    let next = target + delta;
    if (distance > 0) {
      // Ease out of the reading position. A full chapter's worth of input
      // still travels exactly one chapter, including on fractional wheels.
      const ease = (x: number) => x * x * (2 - x);
      const before = travel / distance;
      travel += Math.abs(delta);
      if (travel < distance) {
        next = target + sign * distance * (ease(travel / distance) - ease(before));
      } else {
        next = target + sign * (travel - distance * ease(before));
        distance = 0;
      }
    }
    // On a tall layout enter from the closer edge. Scrolling through the
    // actual text between the two edges is unrestricted.
    const stop = down
      ? (target < skills - .5 ? skills : target < about - .5 ? about : Infinity)
      : (target > aboutEnd + .5 ? aboutEnd : target > skillsEnd + .5 ? skillsEnd : -Infinity);
    if (sign * (next - stop) >= -0.5) {
      next = stop;
      landed = now;
      distance = 0;
    }
    lastTarget = next;
    return next - target;
  };
}
