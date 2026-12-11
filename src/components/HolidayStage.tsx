import React, { useEffect, useState } from 'react';

// Festive extras for the stage screen. Only rendered in Holiday Mode.

/** Deterministic pseudo-random number in [0, 1) so the art never flickers between renders. */
function seeded(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// ---------------------------------------------------------------------------
// Wrapped present for the mystery cover
// ---------------------------------------------------------------------------

type GiftStyle = { paper: string; pattern: string; ribbon: string; ribbonEdge: string };

const GIFT_STYLES: GiftStyle[] = [
  // holly green paper, red ribbon
  { paper: 'linear-gradient(145deg, #12603a, #0a3b24)', pattern: 'rgba(255,255,255,0.16)', ribbon: '#d61f3c', ribbonEdge: '#ffd166' },
  // frosty midnight paper, silver ribbon
  { paper: 'linear-gradient(145deg, #1b4466, #0c2238)', pattern: 'rgba(200,235,255,0.22)', ribbon: '#e9f2fa', ribbonEdge: '#9fd8ff' },
  // candy red paper, white ribbon
  { paper: 'linear-gradient(145deg, #b3172f, #7a0c1f)', pattern: 'rgba(255,255,255,0.18)', ribbon: '#fff4f5', ribbonEdge: '#7ee8a6' },
  // deep berry paper, gold ribbon
  { paper: 'linear-gradient(145deg, #7a1226, #45081a)', pattern: 'rgba(255,214,130,0.2)', ribbon: '#f2b53c', ribbonEdge: '#fff0b8' },
  // evergreen-teal paper, gold ribbon
  { paper: 'linear-gradient(145deg, #0f5a50, #08302c)', pattern: 'rgba(255,255,255,0.15)', ribbon: '#f2b53c', ribbonEdge: '#fff0b8' },
];

export function giftStyle(variant: number) {
  return GIFT_STYLES[variant % GIFT_STYLES.length];
}

/** Wrapping paper: sits under the blurred artwork so a hint of the cover shows through. */
export function GiftPaper({ variant }: { variant: number }) {
  const style = giftStyle(variant);
  return (
    <div className="absolute inset-0" aria-hidden="true" style={{ background: style.paper }}>
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(circle, ${style.pattern} 0 2px, transparent 2.5px), radial-gradient(circle, ${style.pattern} 0 1.2px, transparent 1.7px)`,
          backgroundSize: '34px 34px, 34px 34px',
          backgroundPosition: '0 0, 17px 17px',
        }}
      />
    </div>
  );
}

/** Ribbon bands crossing the present, faded in the middle so the "?" stays readable. */
export function GiftRibbons({ variant }: { variant: number }) {
  const style = giftStyle(variant);
  const satin = (direction: string) =>
    `linear-gradient(${direction}, ${style.ribbonEdge} 0 5%, ${style.ribbon} 5% 30%, color-mix(in srgb, ${style.ribbon} 70%, white) 50%, ${style.ribbon} 70% 95%, ${style.ribbonEdge} 95%)`;
  const mask = 'radial-gradient(circle at 50% 50%, transparent 0 19%, black 31%)';
  return (
    <div className="absolute inset-0 pointer-events-none" aria-hidden="true" style={{ maskImage: mask, WebkitMaskImage: mask }}>
      <div className="absolute inset-y-0 left-1/2 w-[15%] -translate-x-1/2 shadow-[0_0_18px_rgba(0,0,0,0.45)]" style={{ background: satin('90deg') }} />
      <div className="absolute inset-x-0 top-1/2 h-[15%] -translate-y-1/2 shadow-[0_0_18px_rgba(0,0,0,0.45)]" style={{ background: satin('180deg') }} />
    </div>
  );
}

/** A satin bow. Colors default to Christmas red. */
export function Bow({ color = '#d61f3c', className = '', style }: { color?: string; className?: string; style?: React.CSSProperties }) {
  const id = React.useId().replace(/:/g, '');
  return (
    <svg className={className} style={style} viewBox="0 0 120 84" aria-hidden="true">
      <defs>
        <linearGradient id={`bow-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${color} 60%, white)` }} />
          <stop offset="0.55" style={{ stopColor: color }} />
          <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${color} 65%, black)` }} />
        </linearGradient>
      </defs>
      <path d="M56 44 L38 80 L48 75 L53 83 L62 46 Z" fill={`url(#bow-${id})`} />
      <path d="M64 44 L82 80 L72 75 L67 83 L58 46 Z" fill={`url(#bow-${id})`} />
      <path d="M58 40 C42 8 6 10 12 34 C16 52 44 50 58 40 Z" fill={`url(#bow-${id})`} />
      <path d="M62 40 C78 8 114 10 108 34 C104 52 76 50 62 40 Z" fill={`url(#bow-${id})`} />
      <path d="M54 38 C42 22 22 20 22 32" stroke="rgba(0,0,0,0.28)" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M66 38 C78 22 98 20 98 32" stroke="rgba(0,0,0,0.28)" strokeWidth="3" fill="none" strokeLinecap="round" />
      <ellipse cx="60" cy="41" rx="10" ry="9" fill={`url(#bow-${id})`} />
      <ellipse cx="57" cy="38" rx="4" ry="2.5" fill="rgba(255,255,255,0.35)" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Wreath for the waiting screen
// ---------------------------------------------------------------------------

const WREATH_LEAVES = Array.from({ length: 150 }, (_, i) => {
  const angle = (i / 150) * Math.PI * 2 + seeded(i) * 0.08;
  const radius = 150 + (seeded(i + 500) - 0.5) * 46;
  return {
    x: 200 + Math.cos(angle) * radius,
    y: 200 + Math.sin(angle) * radius,
    rotate: (angle * 180) / Math.PI + 90 + (seeded(i + 900) - 0.5) * 110,
    length: 15 + seeded(i + 1300) * 10,
    color: ['#0f4d2c', '#16653a', '#1f7d46', '#2b9a57', '#0b3b22'][Math.floor(seeded(i + 1700) * 5)],
  };
});

const WREATH_BERRIES = Array.from({ length: 11 }, (_, i) => {
  const angle = (i / 11) * Math.PI * 2 - Math.PI / 2 + 0.3;
  const radius = 150 + (seeded(i + 40) - 0.5) * 26;
  return { x: 200 + Math.cos(angle) * radius, y: 200 + Math.sin(angle) * radius };
});

const WREATH_LIGHTS = Array.from({ length: 24 }, (_, i) => {
  const angle = (i / 24) * Math.PI * 2;
  const radius = 150 + Math.sin(i * 1.7) * 20;
  return {
    x: 200 + Math.cos(angle) * radius,
    y: 200 + Math.sin(angle) * radius,
    color: ['#ffd166', '#fff2c4', '#ff5a6a', '#ffd166'][i % 4],
    delay: (i % 6) * 0.4,
  };
});

export function Wreath({ className = '' }: { className?: string }) {
  return (
    <div className={className} aria-hidden="true">
      <svg viewBox="0 0 400 400" className="w-full h-full overflow-visible drop-shadow-[0_0_40px_rgba(61,220,132,0.25)]">
        <circle cx="200" cy="200" r="150" fill="none" stroke="#0a2a18" strokeWidth="44" />
        {WREATH_LEAVES.map((leaf, i) => (
          <ellipse
            key={i}
            cx={leaf.x}
            cy={leaf.y}
            rx={leaf.length}
            ry={leaf.length * 0.28}
            fill={leaf.color}
            transform={`rotate(${leaf.rotate} ${leaf.x} ${leaf.y})`}
          />
        ))}
        {WREATH_BERRIES.map((berry, i) => (
          <g key={i}>
            {[[-6, 0], [5, -3], [1, 6]].map(([dx, dy], j) => (
              <g key={j}>
                <circle cx={berry.x + dx} cy={berry.y + dy} r="6" fill="#d61f3c" />
                <circle cx={berry.x + dx - 2} cy={berry.y + dy - 2} r="1.8" fill="rgba(255,255,255,0.7)" />
              </g>
            ))}
          </g>
        ))}
      </svg>
      {/* Twinkling lights sit in their own layer so a twinkle never redraws the whole wreath. */}
      {WREATH_LIGHTS.map((light, i) => (
        <span
          key={i}
          className="holiday-wreath-light"
          style={{
            left: `${(light.x / 400) * 100}%`,
            top: `${(light.y / 400) * 100}%`,
            background: `radial-gradient(circle, #fff 0 14%, ${light.color} 30%, color-mix(in srgb, ${light.color} 35%, transparent) 48%, transparent 70%)`,
            animationDelay: `${light.delay}s`,
          }}
        />
      ))}
      <Bow className="absolute left-1/2 bottom-[4%] w-[24%] -translate-x-1/2 drop-shadow-[0_8px_16px_rgba(0,0,0,0.5)]" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pine treeline along the bottom of the stage
// ---------------------------------------------------------------------------

function treeTile(fill: string, snow: string) {
  const tree = (x: number, scale: number) => {
    const t = (px: number, py: number) => `${x + px * scale},${150 - (150 - py) * scale}`;
    return `
      <polygon points="${t(0, 150)} ${t(22, 112)} ${t(44, 150)}" fill="${fill}"/>
      <polygon points="${t(4, 122)} ${t(22, 82)} ${t(40, 122)}" fill="${fill}"/>
      <polygon points="${t(8, 94)} ${t(22, 52)} ${t(36, 94)}" fill="${fill}"/>
      <path d="M${t(22, 52)} L${t(31, 72)} Q${t(28, 69)} ${t(26, 73)} Q${t(23, 69)} ${t(20, 73)} Q${t(17, 69)} ${t(13, 72)} Z" fill="${snow}"/>
      <path d="M${t(22, 82)} L${t(30, 98)} Q${t(26, 95)} ${t(22, 99)} Q${t(18, 95)} ${t(14, 98)} Z" fill="${snow}" opacity=".6"/>`;
  };
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='150' viewBox='0 0 220 150'>${tree(6, 0.78)}${tree(48, 1)}${tree(104, 0.62)}${tree(142, 0.9)}${tree(186, 0.7)}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// Soft, low-contrast snow caps (no hard outlines) so the trees sit quietly in the background.
const FAR_TREES = treeTile('#15402b', 'rgba(235,245,240,0.22)');
const NEAR_TREES = treeTile('#0b2418', 'rgba(235,245,240,0.32)');

export function PineTreeline({ className = '' }: { className?: string }) {
  return (
    <div className={`absolute inset-x-0 bottom-0 h-[30%] pointer-events-none ${className}`} aria-hidden="true">
      <div className="absolute inset-x-0 bottom-[10%] h-[70%] opacity-70" style={{ backgroundImage: FAR_TREES, backgroundRepeat: 'repeat-x', backgroundPosition: '40px bottom', backgroundSize: 'auto 100%' }} />
      <div className="absolute inset-x-0 bottom-0 h-full" style={{ backgroundImage: NEAR_TREES, backgroundRepeat: 'repeat-x', backgroundPosition: 'left bottom', backgroundSize: 'auto 100%' }} />
      <div className="absolute inset-x-0 bottom-0 h-[16%] bg-gradient-to-t from-white/25 to-transparent" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Santa's sleigh fly-by
// ---------------------------------------------------------------------------

/** Each leg swings from its hip; `delay` keeps the three reindeer out of step. */
function Reindeer({ x, delay }: { x: number; delay: number }) {
  const leg = (hipX: number, hipY: number, footX: number, footY: number, kind: string, offset: number) => (
    <path
      d={`M${hipX} ${hipY} L${footX} ${footY}`}
      className={`holiday-reindeer-leg ${kind}`}
      // The hip is the top corner of the leg's own box: top-left when the foot points forward, top-right when back.
      style={{ transformOrigin: footX > hipX ? '0 0' : '100% 0', animationDelay: `${-(delay + offset)}s` }}
      fill="none"
      strokeWidth="2.6"
      strokeLinecap="round"
    />
  );
  return (
    <g transform={`translate(${x} 0)`}>
      <ellipse cx="20" cy="31" rx="15" ry="6.5" />
      <path d="M30 28 L37 16 L42 18 L36 31 Z" />
      <ellipse cx="43" cy="15" rx="6.5" ry="3.6" transform="rotate(-12 43 15)" />
      <path d="M39 12 L35 3 M37 7 L32 5 M42 12 L43 2 M43 6 L47 3" fill="none" strokeWidth="1.8" strokeLinecap="round" />
      {leg(29, 34, 34, 45, 'holiday-reindeer-leg-front', 0)}
      {leg(26, 35, 29, 46, 'holiday-reindeer-leg-front', 0.07)}
      {leg(12, 34, 7, 45, 'holiday-reindeer-leg-back', 0)}
      {leg(15, 35, 11, 46, 'holiday-reindeer-leg-back', 0.07)}
      <path d="M5 29 L1 25" fill="none" strokeWidth="2" strokeLinecap="round" />
    </g>
  );
}

export function SleighArt() {
  return (
    <svg viewBox="0 0 310 64" className="w-full h-full overflow-visible" fill="currentColor" stroke="currentColor">
      {/* reins */}
      <path d="M118 30 C150 28 170 24 190 26 S 240 24 262 22" fill="none" strokeWidth="1.2" opacity="0.8" />
      {/* sleigh, sack and Santa */}
      <circle cx="60" cy="18" r="11" />
      <rect x="74" y="12" width="18" height="16" rx="6" />
      <circle cx="84" cy="9" r="5.5" />
      <path d="M79 7 L92 1 L96 9 Z" />
      <circle cx="96" cy="2" r="2.4" />
      <path d="M44 24 L112 24 Q122 24 120 32 L114 44 L60 44 Q46 44 44 32 Z" />
      <path d="M38 52 L118 52 Q132 52 128 40" fill="none" strokeWidth="3" strokeLinecap="round" />
      <path d="M60 44 L56 52 M100 44 L104 52" fill="none" strokeWidth="2.4" />
      <Reindeer x={170} delay={0.2} />
      <Reindeer x={216} delay={0.1} />
      <Reindeer x={262} delay={0} />
    </svg>
  );
}

type Flight = {
  id: number;
  rtl: boolean;
  style: React.CSSProperties;
};

/**
 * Picks a fresh flight path. `depth` runs 0 (far off) to 1 (close): far sleighs are smaller,
 * fainter, softer and slower; close ones are bigger, darker, crisper and a little quicker.
 */
function planFlight(id: number): Flight {
  const depth = Math.random();
  const rtl = Math.random() < 0.45;
  const height = 2.8 + depth * 5.2; // vh
  const startY = 4 + (1 - depth) * 6 + Math.random() * 16; // vh from the top of the screen
  const climb = -7 + Math.random() * 10; // vh over the whole crossing (mostly climbing)
  const duration = 14.5 - depth * 5.5 + Math.random() * 2; // seconds
  return {
    id,
    rtl,
    style: {
      top: `${startY}vh`,
      height: `${height}vh`,
      opacity: 0.45 + depth * 0.45,
      animationDuration: `${duration.toFixed(1)}s`,
      '--sleigh-blur': `${(2.2 - depth * 1.5).toFixed(2)}px`,
      '--sleigh-climb': `${climb.toFixed(1)}vh`,
      '--sleigh-tilt': `${(climb * (rtl ? 0.35 : -0.35)).toFixed(2)}deg`,
    } as React.CSSProperties,
  };
}

/**
 * A soft, shadowy sleigh silhouette that glides across the sky every so often. Every pass
 * is different: near or far, high or low, left-to-right or right-to-left, climbing or dipping.
 */
export function SleighFlyby({ className = 'z-[5]' }: { className?: string } = {}) {
  const [flight, setFlight] = useState<Flight | null>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let id = 0;
    let timer = window.setTimeout(function launch() {
      id += 1;
      setFlight(planFlight(id));
      // The next one comes 35 to 70 seconds later (the flight itself takes 9 to 16 seconds).
      timer = window.setTimeout(launch, 35000 + Math.random() * 35000);
    }, 12000 + Math.random() * 8000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className={`holiday-sleigh-lane fixed inset-x-0 top-0 h-[46vh] min-h-[220px] pointer-events-none overflow-hidden ${className}`} aria-hidden="true">
      {flight && (
        <div
          key={flight.id}
          className={`holiday-sleigh ${flight.rtl ? 'holiday-sleigh-rtl' : 'holiday-sleigh-ltr'}`}
          style={flight.style}
          onAnimationEnd={event => { if (event.target === event.currentTarget) setFlight(null); }}
        >
          <div className="holiday-sleigh-facing">
            <div className="holiday-sleigh-trail" />
            <div className="holiday-sleigh-bob"><SleighArt /></div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Giant star for the Starlit Finale scene
// ---------------------------------------------------------------------------

export function GlowingStar({ color = '#ffd166' }: { color?: string }) {
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? 100 : 42;
    return `${100 + Math.cos(angle) * radius},${100 + Math.sin(angle) * radius}`;
  }).join(' ');
  return (
    <div className="holiday-big-star absolute left-1/2 top-1/2 w-[46vmin] h-[46vmin] -translate-x-1/2 -translate-y-1/2" aria-hidden="true">
      {/* The glow is a soft gradient behind the star rather than a blur filter, which is costly to animate. */}
      <div className="absolute -inset-[45%] rounded-full" style={{ background: `radial-gradient(circle, color-mix(in srgb, ${color} 55%, transparent) 0%, color-mix(in srgb, ${color} 22%, transparent) 30%, transparent 62%)` }} />
      <svg viewBox="0 0 200 200" className="relative w-full h-full overflow-visible">
        <polygon points={points} fill={color} opacity="0.32" />
        <polygon points={points} fill="none" stroke="#fff6d6" strokeWidth="2" opacity="0.55" />
      </svg>
    </div>
  );
}
