import React, { useMemo } from 'react';
import confetti from 'canvas-confetti';
import { SleighArt } from './HolidayStage';

// ---------------------------------------------------------------------------
// The big "BINGO!" moment
// ---------------------------------------------------------------------------

const CELEBRATION_COLORS = ['#ffd166', '#ffe9a8', '#f0b429', '#e2233f', '#2fbf71', '#ffffff'];

/**
 * Fires the holiday win effects: a snow-globe swirl of snow from the bottom, a sweep of
 * gold confetti across the screen, then a gentle snowfall. Returns a cleanup function.
 */
export function fireHolidayBingoConfetti(): () => void {
  const timers: number[] = [];
  // Plain-text snowflake symbols (not emoji, which Windows draws blue) so they come out white.
  const font = 'Segoe UI Symbol, DejaVu Sans, Arial Unicode MS, sans-serif';
  const snow = confetti.shapeFromText({ text: '❆', scalar: 2.2, color: '#ffffff', fontFamily: font });
  const snowSmall = confetti.shapeFromText({ text: '❅', scalar: 1.4, color: '#eaf4ff', fontFamily: font });

  // Shaken snow globe: snow swirls up from the bottom of the screen.
  confetti({ particleCount: 60, angle: 90, spread: 150, startVelocity: 48, gravity: 0.32, ticks: 420, origin: { x: 0.5, y: 1.05 }, shapes: [snow], scalar: 2.2, flat: true });
  confetti({ particleCount: 50, angle: 90, spread: 170, startVelocity: 38, gravity: 0.3, ticks: 420, origin: { x: 0.5, y: 1.05 }, shapes: [snowSmall], scalar: 1.4, flat: true });

  // Gold confetti sweeps across from left to right.
  for (let k = 0; k < 7; k++) {
    timers.push(window.setTimeout(() => {
      confetti({
        particleCount: 34,
        angle: 72 - k * 4,
        spread: 52,
        startVelocity: 64,
        gravity: 0.9,
        ticks: 260,
        origin: { x: 0.04 + k * 0.153, y: 1.02 },
        colors: CELEBRATION_COLORS,
        shapes: ['star', 'circle', 'square'],
        scalar: 1.15,
      });
    }, 650 + k * 140));
  }

  // Then snow drifts down over the whole scene.
  timers.push(window.setTimeout(() => {
    confetti({ particleCount: 70, angle: 270, spread: 180, startVelocity: 6, gravity: 0.22, drift: 0.4, ticks: 650, origin: { x: 0.5, y: -0.08 }, shapes: [snowSmall], scalar: 1.4, flat: true });
  }, 2100));
  timers.push(window.setTimeout(() => {
    confetti({ particleCount: 40, angle: 300, spread: 110, startVelocity: 46, gravity: 0.8, ticks: 260, origin: { x: 0, y: 0.25 }, colors: CELEBRATION_COLORS, shapes: ['star'], scalar: 1.2 });
    confetti({ particleCount: 40, angle: 240, spread: 110, startVelocity: 46, gravity: 0.8, ticks: 260, origin: { x: 1, y: 0.25 }, colors: CELEBRATION_COLORS, shapes: ['star'], scalar: 1.2 });
  }, 3300));

  return () => timers.forEach(timer => window.clearTimeout(timer));
}

function Holly({ flip = false, className = '' }: { flip?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 120 80" className={className} style={flip ? { transform: 'scaleX(-1)' } : undefined} aria-hidden="true">
      <path d="M58 46 C44 30 26 30 8 36 C16 40 14 46 20 48 C14 52 18 58 12 62 C30 64 48 58 58 46 Z" fill="#1f7a45" />
      <path d="M58 46 C44 30 26 30 8 36" fill="none" stroke="#0f4d2a" strokeWidth="2" />
      <path d="M62 44 C70 24 88 14 110 12 C104 18 108 24 102 28 C110 30 108 38 114 42 C94 50 76 52 62 44 Z" fill="#26914f" />
      <path d="M62 44 C70 24 88 14 110 12" fill="none" stroke="#0f4d2a" strokeWidth="2" />
      <circle cx="56" cy="50" r="8" fill="#d61f3c" />
      <circle cx="68" cy="52" r="7.5" fill="#e2233f" />
      <circle cx="61" cy="61" r="7.5" fill="#c4152f" />
      <circle cx="53.5" cy="47.5" r="2.4" fill="rgba(255,255,255,0.75)" />
      <circle cx="65.5" cy="49.5" r="2.2" fill="rgba(255,255,255,0.7)" />
      <circle cx="58.5" cy="58.5" r="2.2" fill="rgba(255,255,255,0.6)" />
    </svg>
  );
}

/** A satin ribbon banner with folded tails, drawn behind the BINGO letters. */
function RibbonBanner() {
  return (
    <svg viewBox="0 0 1000 230" className="absolute inset-0 w-full h-full overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id="hb-band" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f03a52" />
          <stop offset="0.45" stopColor="#c8162f" />
          <stop offset="1" stopColor="#8a0d22" />
        </linearGradient>
        <linearGradient id="hb-tail" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b3142c" />
          <stop offset="1" stopColor="#6e0a1a" />
        </linearGradient>
      </defs>
      <g className="hb-tail hb-tail-left">
        <path d="M14 78 L168 78 L168 212 L14 212 L62 145 Z" fill="url(#hb-tail)" />
        <path d="M118 182 L168 212 L168 182 Z" fill="#4a0611" />
      </g>
      <g className="hb-tail hb-tail-right">
        <path d="M986 78 L832 78 L832 212 L986 212 L938 145 Z" fill="url(#hb-tail)" />
        <path d="M882 182 L832 212 L832 182 Z" fill="#4a0611" />
      </g>
      <g className="hb-band">
        <rect x="118" y="34" width="764" height="148" rx="6" fill="url(#hb-band)" />
        <rect x="118" y="46" width="764" height="5" fill="#ffd166" opacity="0.9" />
        <rect x="118" y="165" width="764" height="5" fill="#ffd166" opacity="0.9" />
        <rect x="118" y="56" width="764" height="16" fill="#ffffff" opacity="0.13" />
      </g>
    </svg>
  );
}

const SPARKLES = Array.from({ length: 14 }, (_, i) => ({
  left: 6 + ((i * 37) % 88),
  top: 8 + ((i * 53) % 80),
  size: 14 + ((i * 7) % 18),
  delay: 1.2 + (i % 7) * 0.35,
}));

/**
 * The holiday winner screen: Santa's shadow crosses a glowing full moon behind a
 * ribbon-wrapped "BINGO!" whose gold letters drop in one by one.
 */
export function HolidayBingoCelebration({ winnerName }: { winnerName: string }) {
  const letters = 'BINGO!'.split('');
  return (
    <div className="hb-celebration fixed inset-0 z-[100] flex flex-col items-center justify-center pointer-events-none overflow-hidden" role="status" aria-live="assertive">
      <div className="hb-backdrop absolute inset-0" />
      <div className="hb-moon absolute left-1/2 top-[30%] w-[min(54vmin,560px)] aspect-square" />
      <div className="hb-sleigh absolute left-0 top-[19%] w-[min(46vw,620px)] aspect-[310/64]">
        <SleighArt />
      </div>
      {SPARKLES.map((s, i) => (
        <span key={i} className="hb-sparkle absolute" style={{ left: `${s.left}%`, top: `${s.top}%`, fontSize: `${s.size}px`, animationDelay: `${s.delay}s` }}>✦</span>
      ))}

      <div className="relative z-10 flex flex-col items-center w-full px-4 mt-[8vh]">
        <div className="hb-banner relative w-[min(94vw,1180px)] aspect-[1000/230]">
          <RibbonBanner />
          <Holly className="hb-holly absolute left-[1%] -top-[16%] w-[14%]" />
          <Holly flip className="hb-holly absolute right-[1%] -top-[16%] w-[14%]" />
          <div className="absolute inset-x-[12%] top-[-14%] bottom-[2%] flex items-center justify-center">
            {letters.map((letter, i) => (
              <span
                key={i}
                className="hb-letter"
                data-letter={letter}
                style={{ '--i': i } as React.CSSProperties}
              >
                {letter}
              </span>
            ))}
          </div>
        </div>

        <div className="hb-winner mt-[3vh] flex flex-col items-center text-center">
          <div className="text-[clamp(12px,1.5vw,20px)] font-black tracking-[0.4em] uppercase text-[#ffd166] mb-3">★ We have a winner ★</div>
          <div className="px-[clamp(20px,3vw,44px)] py-[clamp(8px,1.2vw,16px)] rounded-full border-2 border-[#ffd166]/80 bg-[#7a0b1e]/70 shadow-[0_0_40px_rgba(255,209,102,0.35)]">
            <span className="text-[clamp(28px,4.6vw,72px)] font-black text-white leading-none">{winnerName || 'A player'}</span>
          </div>
          <div className="mt-4 text-[clamp(16px,2vw,30px)] font-bold text-white/90">just got a verified Bingo! Make some noise!</div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Frost that creeps in from the corners as a song runs down
// ---------------------------------------------------------------------------

/**
 * Feathery, fern-like ice crystals radiating from a corner, generated once from a fixed seed.
 * Returns path data grouped by thickness: [fine feathers, side fronds, main stems].
 */
function buildFrostPaths() {
  let seed = 20261224;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const groups: string[][] = [[], [], []];
  const line = (g: number, x: number, y: number, x2: number, y2: number) =>
    groups[g].push(`M${x.toFixed(1)} ${y.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`);

  // A frond: a short stem with tiny feathers on both sides, getting smaller toward its tip.
  const frond = (x: number, y: number, angle: number, len: number) => {
    const x2 = x + Math.cos(angle) * len;
    const y2 = y + Math.sin(angle) * len;
    line(1, x, y, x2, y2);
    const feathers = Math.max(2, Math.floor(len / 6));
    for (let k = 1; k <= feathers; k++) {
      const f = k / (feathers + 1);
      const px = x + (x2 - x) * f;
      const py = y + (y2 - y) * f;
      const fl = len * 0.28 * (1 - f * 0.7);
      for (const side of [1, -1]) {
        const a = angle + side * (0.75 + rnd() * 0.2);
        line(0, px, py, px + Math.cos(a) * fl, py + Math.sin(a) * fl);
      }
    }
  };

  const stems = 5;
  for (let s = 0; s < stems; s++) {
    let angle = 0.12 + (s / (stems - 1)) * (Math.PI / 2 - 0.24) + (rnd() - 0.5) * 0.1;
    const len = 110 + rnd() * 90;
    // Each stem wanders slightly as it grows, in short segments.
    let x = 0;
    let y = 0;
    const segs = 8;
    for (let k = 0; k < segs; k++) {
      const segLen = len / segs;
      angle += (rnd() - 0.5) * 0.14;
      const nx = x + Math.cos(angle) * segLen;
      const ny = y + Math.sin(angle) * segLen;
      line(2, x, y, nx, ny);
      if (k > 0) {
        const f = k / segs;
        const fl = len * 0.22 * (1 - f * 0.65) * (0.85 + rnd() * 0.3);
        frond(nx, ny, angle + 0.9 + (rnd() - 0.5) * 0.2, fl);
        frond(nx, ny, angle - 0.9 + (rnd() - 0.5) * 0.2, fl);
      }
      x = nx;
      y = ny;
    }
  }
  return groups;
}

const FROST_CORNERS = [
  { pos: 'left-0 top-0', flip: 'scale(1,1)' },
  { pos: 'right-0 top-0', flip: 'scale(-1,1)' },
  { pos: 'left-0 bottom-0', flip: 'scale(1,-1)' },
  { pos: 'right-0 bottom-0', flip: 'scale(-1,-1)' },
];

/**
 * Window-pane frost inside the game panel. `level` runs 0 (none) to 1 (full); the frost
 * grows out from each corner as it rises and melts back when it drops to 0.
 */
export function FrostCorners({ level }: { level: number }) {
  const paths = useMemo(buildFrostPaths, []);
  return (
    <div className="absolute inset-0 -z-10 pointer-events-none overflow-hidden" aria-hidden="true">
      {FROST_CORNERS.map(corner => (
        <div
          key={corner.pos}
          className={`hb-frost absolute ${corner.pos} w-[min(30vmin,320px)] aspect-square`}
          style={{ transform: corner.flip, '--frost-r': `${Math.round(level * 100)}%` } as React.CSSProperties}
        >
          <svg viewBox="0 0 320 320" className="hb-frost-art w-full h-full">
            <defs>
              <radialGradient id="hb-frost-haze" cx="0" cy="0" r="1">
                <stop offset="0" stopColor="#f2f8ff" stopOpacity="0.32" />
                <stop offset="0.22" stopColor="#e3efff" stopOpacity="0.14" />
                <stop offset="0.55" stopColor="#d9ebff" stopOpacity="0.04" />
                <stop offset="1" stopColor="#d9ebff" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="320" height="320" fill="url(#hb-frost-haze)" />
            <path d={paths[0].join('')} stroke="#eef6ff" strokeOpacity="0.18" strokeWidth="0.45" strokeLinecap="round" fill="none" />
            <path d={paths[1].join('')} stroke="#f4f9ff" strokeOpacity="0.26" strokeWidth="0.7" strokeLinecap="round" fill="none" />
            <path d={paths[2].join('')} stroke="#ffffff" strokeOpacity="0.38" strokeWidth="1.1" strokeLinecap="round" fill="none" />
          </svg>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Snow resting on the top edge of a panel
// ---------------------------------------------------------------------------

export function SnowCap({ className = '' }: { className?: string }) {
  return <div className={`hb-snowcap absolute pointer-events-none ${className}`} aria-hidden="true" />;
}

// ---------------------------------------------------------------------------
// The odd shooting star (Starlit Finale)
// ---------------------------------------------------------------------------

const SHOOTING_STARS = [
  { top: '9%', left: '6%', angle: 16, duration: 13, delay: 3 },
  { top: '4%', left: '38%', angle: 24, duration: 19, delay: 9 },
  { top: '15%', left: '20%', angle: 12, duration: 29, delay: 17 },
];

export function ShootingStars() {
  return (
    <div className="fixed inset-0 z-[12] pointer-events-none overflow-hidden" aria-hidden="true">
      {SHOOTING_STARS.map((star, i) => (
        <div
          key={i}
          className="hb-shooting-star absolute"
          style={{ top: star.top, left: star.left, '--angle': `${star.angle}deg`, animationDuration: `${star.duration}s`, animationDelay: `${star.delay}s` } as React.CSSProperties}
        />
      ))}
    </div>
  );
}
