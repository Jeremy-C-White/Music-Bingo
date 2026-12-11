import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { subscribeToGameState } from '../lib/store';
import { getDevHolidayOverride } from '../lib/holiday';

const HolidayContext = createContext(false);

/** True when the host has switched on the Holiday Edition. */
export function useHoliday() {
  return useContext(HolidayContext);
}

/**
 * Follows the host's Holiday Mode switch from the shared game state and puts
 * `data-theme="holiday"` on <html>, which swaps the color tokens everywhere.
 */
export function HolidayProvider({ children }: { children: React.ReactNode }) {
  const [savedMode, setSavedMode] = useState(false);
  const override = getDevHolidayOverride();
  const holiday = override ?? savedMode;

  useEffect(() => subscribeToGameState(state => setSavedMode(state?.holidayMode === true)), []);

  useEffect(() => {
    const root = document.documentElement;
    if (holiday) root.dataset.theme = 'holiday';
    else delete root.dataset.theme;
  }, [holiday]);

  return <HolidayContext.Provider value={holiday}>{children}</HolidayContext.Provider>;
}

type Flake = { glyph: boolean; left: number; size: number; duration: number; delay: number; sway: number; opacity: number };

const FLAKES: Flake[] = Array.from({ length: 64 }, (_, i) => {
  const glyph = i % 3 === 0;
  return {
    glyph,
    left: (i * 37 + (i % 7) * 11) % 100,
    size: glyph ? 11 + ((i * 7) % 14) : 3 + ((i * 5) % 6),
    duration: 9 + ((i * 13) % 14),
    delay: -((i * 1.7) % 22),
    sway: ((i % 5) - 2) * 18,
    opacity: 0.35 + ((i * 11) % 50) / 100,
  };
});

/**
 * A lighter layer of bigger flakes for the stage screen. It falls in front of the
 * frosted-glass game panel, which otherwise blurs the background snow away.
 */
export const FOREGROUND_FLAKES: Flake[] = Array.from({ length: 52 }, (_, i) => {
  const glyph = i % 2 === 0;
  return {
    glyph,
    left: (i * 29 + (i % 5) * 13 + 4) % 100,
    size: glyph ? 18 + ((i * 7) % 18) : 6 + ((i * 3) % 6),
    duration: 10 + ((i * 7) % 10),
    delay: -((i * 2.3) % 21),
    sway: ((i % 7) - 3) * 18,
    opacity: 0.6 + ((i * 13) % 35) / 100,
  };
});

/** Gentle falling snow behind the page content. */
export function Snowfall({ className = 'z-[5]', flakes = FLAKES }: { className?: string; flakes?: Flake[] }) {
  return (
    <div className={`holiday-snow fixed inset-0 pointer-events-none overflow-hidden ${className}`} aria-hidden="true">
      {flakes.map((flake, i) => (
        <span
          key={i}
          className={flake.glyph ? 'holiday-flake holiday-flake-glyph' : 'holiday-flake holiday-flake-dot'}
          style={{
            left: `${flake.left}%`,
            fontSize: flake.glyph ? `${flake.size}px` : undefined,
            width: flake.glyph ? undefined : `${flake.size}px`,
            height: flake.glyph ? undefined : `${flake.size}px`,
            opacity: flake.opacity,
            animationDuration: `${flake.duration}s`,
            animationDelay: `${flake.delay}s`,
            '--sway': `${flake.sway}px`,
          } as React.CSSProperties}
        >
          {flake.glyph ? '❄' : null}
        </span>
      ))}
    </div>
  );
}

const BULB_COLORS = ['#ff3b4f', '#3ddc84', '#ffd166', '#4fb3ff', '#ff8a3d'];
/** Roughly how far apart the bulbs hang; the real gap is stretched so whole swags fill the space. */
const BULB_SPACING = 64;

/**
 * A string of softly twinkling holiday lights across the top of the screen (or, with `inline`,
 * hanging from the bottom edge of its parent, e.g. a divider line).
 *
 * The string is measured and split into a whole number of equal swags, so it always ends neatly
 * at both edges: no half swag or half bulb cut off at the end, at any screen width.
 */
export function StringLights({ className = 'z-[60]', inline = false }: { className?: string; inline?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const count = width > 0 ? Math.max(3, Math.round(width / BULB_SPACING)) : 0;
  const spacing = count > 0 ? width / count : BULB_SPACING;
  const place = inline ? 'absolute inset-x-0 top-full -translate-y-[3px] h-14' : 'fixed inset-x-0 top-0 h-20';

  return (
    <div
      ref={ref}
      className={`holiday-lights ${place} pointer-events-none overflow-hidden ${className}`}
      style={{ backgroundSize: `${spacing}px 24px` }}
      aria-hidden="true"
    >
      {Array.from({ length: count }).map((_, i) => (
        <span
          key={i}
          className="holiday-bulb"
          style={{
            left: `${i * spacing + spacing / 2 - 5}px`,
            '--bulb': BULB_COLORS[i % BULB_COLORS.length],
            // Each bulb has its own slow rhythm (5 to 8 seconds) and starting point, so the
            // string twinkles gently at random instead of pulsing together or in a wave.
            animationDuration: `${5 + ((i * 7) % 7) * 0.5}s`,
            animationDelay: `${-((i * 2.3) % 8).toFixed(2)}s`,
          } as React.CSSProperties}
        />
      ))}
    </div>
  );
}

/** Soft snowdrifts along the bottom edge. */
export function SnowBank({ className = 'z-[3]' }: { className?: string }) {
  return <div className={`holiday-snowbank fixed inset-x-0 bottom-0 pointer-events-none ${className}`} aria-hidden="true" />;
}

/** Everything a page needs for the festive backdrop. */
export function HolidayBackdrop({ lights = true, snow = true }: { lights?: boolean; snow?: boolean }) {
  return (
    <>
      <SnowBank />
      {snow && <Snowfall />}
      {lights && <StringLights />}
    </>
  );
}
