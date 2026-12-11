/**
 * Drives the holiday string lights from the music, once per animation frame.
 *
 * - Every beat (a jump in the bass) gives the lights a soft glow that fades out gently,
 *   alternating which bulbs glow brightest, like old-fashioned twinkle strings.
 * - There is deliberately no chasing or travelling pulse: a wave racing along the string
 *   pulled attention away from the stage.
 * - When the music is quiet or stopped, the lights hand back to their gentle CSS twinkle.
 *
 * Only opacity and transform are written, so the browser can update the bulbs
 * without repainting anything.
 */
type LightsState = {
  bulbs: HTMLElement[];
  live: boolean;
  last: number;
  bassAvg: number;
  energy: number;
  beat: number;
  beatCount: number;
  lastBeat: number;
};

const state: LightsState = {
  bulbs: [],
  live: false,
  last: 0,
  bassAvg: 0,
  energy: 0,
  beat: 0,
  beatCount: 0,
  lastBeat: 0,
};

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function setLive(live: boolean) {
  if (live === state.live) return;
  state.live = live;
  const container = state.bulbs[0]?.parentElement;
  container?.classList.toggle('holiday-lights-live', live);
  if (!live) {
    for (const bulb of state.bulbs) {
      bulb.style.opacity = '';
      bulb.style.transform = '';
    }
  }
}

export function updateHolidayLights(data: Uint8Array) {
  if (!state.bulbs.length || !state.bulbs[0].isConnected) {
    state.bulbs = Array.from(document.querySelectorAll<HTMLElement>('.music-bingo-stage .holiday-bulb'));
    state.live = false;
  }
  if (!state.bulbs.length || reducedMotion()) return;

  const now = performance.now();
  const dt = Math.min(0.05, (now - (state.last || now)) / 1000);
  state.last = now;

  let bass = 0;
  for (let i = 0; i < 6; i++) bass += (data[i] || 0) / 255;
  bass /= 6;
  let total = 0;
  const span = Math.min(48, data.length);
  for (let i = 0; i < span; i++) total += (data[i] || 0) / 255;
  total /= span || 1;

  // A beat is the bass jumping clearly above its recent average.
  state.bassAvg += (bass - state.bassAvg) * 0.06;
  if (bass > 0.32 && bass > state.bassAvg * 1.15 + 0.035 && now - state.lastBeat > 380) {
    state.beat = 1;
    state.lastBeat = now;
    state.beatCount += 1;
  }
  // Fades over about two thirds of a second, so each beat is a soft swell, not a flicker.
  state.beat = Math.max(0, state.beat - dt * 1.5);
  state.energy += (total - state.energy) * 0.08;

  setLive(state.energy > 0.035);
  if (!state.live) return;

  const bulbs = state.bulbs;
  for (let i = 0; i < bulbs.length; i++) {
    const flashSide = (i + state.beatCount) % 2 === 0 ? 1 : 0.6;
    const glow = state.beat * state.beat; // eases out, so the glow lingers then settles softly
    const level = Math.min(1, 0.62 + state.energy * 0.15 + glow * 0.32 * flashSide);
    const scale = 1 + glow * 0.08 * flashSide;
    bulbs[i].style.opacity = level.toFixed(2);
    bulbs[i].style.transform = `scale(${scale.toFixed(3)})`;
  }
}

/** Hands the lights back to their idle twinkle (when the stage stops listening). */
export function resetHolidayLights() {
  setLive(false);
  state.energy = 0;
  state.beat = 0;
}
