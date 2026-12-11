// Holiday Edition settings shared by every screen.

/** True while the page is showing the Holiday Edition (set by HolidayProvider). */
export function isHolidayActive() {
  return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'holiday';
}

/**
 * Local preview only: `?holiday=1` or `?holiday=0` in the address forces the
 * look on a dev server without touching the live game.
 */
export function getDevHolidayOverride(): boolean | null {
  const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env;
  if (!env?.DEV || typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('holiday');
  return value === null ? null : value !== '0';
}

export type StagePalette = { a: string; b: string; c: string; ar: string; br: string; cr: string };

export const CLASSIC_STAGE_PALETTES: StagePalette[] = [
  { a: '#33d8ff', b: '#ff4fd8', c: '#ffd76a', ar: '51,216,255', br: '255,79,216', cr: '255,215,106' },
  { a: '#7cf7d4', b: '#5aa7ff', c: '#d8ff6a', ar: '124,247,212', br: '90,167,255', cr: '216,255,106' },
  { a: '#ffd166', b: '#ff5f8f', c: '#ff9f43', ar: '255,209,102', br: '255,95,143', cr: '255,159,67' },
  { a: '#b794ff', b: '#ff69d4', c: '#5ce1e6', ar: '183,148,255', br: '255,105,212', cr: '92,225,230' },
  { a: '#ff6b6b', b: '#ff3cac', c: '#ffe66d', ar: '255,107,107', br: '255,60,172', cr: '255,230,109' },
];

export const HOLIDAY_STAGE_PALETTES: StagePalette[] = [
  // Classic Christmas: holly green, berry red, gold
  { a: '#3ddc84', b: '#ff4a5f', c: '#ffd166', ar: '61,220,132', br: '255,74,95', cr: '255,209,102' },
  // Winter frost: ice blue, snow white, pale gold
  { a: '#8fdcff', b: '#e8f6ff', c: '#ffe7a3', ar: '143,220,255', br: '232,246,255', cr: '255,231,163' },
  // Candy cane: red, white, peppermint green
  { a: '#ff3b55', b: '#fff0f2', c: '#7ee8a6', ar: '255,59,85', br: '255,240,242', cr: '126,232,166' },
  // Firelight & gingerbread
  { a: '#ffb347', b: '#ff6b4a', c: '#ffe08a', ar: '255,179,71', br: '255,107,74', cr: '255,224,138' },
  // Northern lights over the pines
  { a: '#5cf2c4', b: '#9d8cff', c: '#ff6b7f', ar: '92,242,196', br: '157,140,255', cr: '255,107,127' },
];

export function getStagePalettes(holiday: boolean) {
  return holiday ? HOLIDAY_STAGE_PALETTES : CLASSIC_STAGE_PALETTES;
}

export const CLASSIC_SCENE_NAMES = ['Neon Dancefloor', 'Laser Club', 'Confetti Rush', 'Electric Aurora', 'Starburst Finale'];
export const HOLIDAY_SCENE_NAMES = ['Snowy Dancefloor', 'Candy Cane Lane', 'Tinsel Rush', 'Northern Lights', 'Starlit Finale'];

/**
 * Holiday stage backdrop for each scene (changes every song), so the night sky moves through
 * Christmas colours instead of always being green. All stay as dark as the original evergreen
 * so text, lights and the visualizer keep the same contrast.
 */
const HOLIDAY_SCENE_BACKDROPS = [
  { bg: '#040a18', deep: '#050c1d', panel: '#10213d' }, // Snowy Dancefloor: frosty midnight blue
  { bg: '#10050a', deep: '#13060b', panel: '#2a0f19' }, // Candy Cane Lane: cranberry
  { bg: '#040d08', deep: '#05100a', panel: '#0e2619' }, // Tinsel Rush: evergreen
  { bg: '#031014', deep: '#041318', panel: '#0a2633' }, // Northern Lights: deep aurora teal
  { bg: '#0b0613', deep: '#0d0717', panel: '#1e1230' }, // Starlit Finale: starry plum
];

/** CSS variable overrides that tint the stage for a holiday scene. */
export function getHolidaySceneBackdrop(sceneIndex: number): Record<string, string> {
  const s = HOLIDAY_SCENE_BACKDROPS[sceneIndex] ?? HOLIDAY_SCENE_BACKDROPS[2];
  return { '--c-04050d': s.bg, '--c-030612': s.deep, '--c-0e1226': s.panel };
}

export type WaveMode = 'bars' | 'dots' | 'ribbon' | 'garland' | 'bells' | 'fire' | 'snowman' | 'presents';

/** Classic stage: the bouncing visualizer follows the colour theme (changes every 5 songs). */
const CLASSIC_WAVE_MODES: WaveMode[] = ['bars', 'bars', 'dots', 'ribbon', 'bars'];

/**
 * Holiday stage: each scene (changes every song) has its own matching visualizer, and
 * two scenes swap styles each 5-song round so the stage keeps changing all night.
 */
type HolidayWave = { mode: WaveMode; barClass?: string; snowBurst?: boolean };
const HOLIDAY_ROUNDS: HolidayWave[][] = [
  [
    { mode: 'bars', barClass: 'holiday-bar-snow', snowBurst: true }, // Snowy Dancefloor: snow-globe burst
    { mode: 'garland' },                                             // Candy Cane Lane: light-up garland
    { mode: 'bars', barClass: 'holiday-bar-ribbon' },                // Tinsel Rush: satin gift ribbons
    { mode: 'ribbon' },                                              // Northern Lights: aurora ribbon
    { mode: 'bars', barClass: 'holiday-bar-tree' },                  // Starlit Finale: Christmas tree equalizer
  ],
  [
    { mode: 'snowman' },                                             // Snowy Dancefloor: snowmen built by the music
    { mode: 'bars', barClass: 'holiday-bar-candy' },                 // Candy Cane Lane: candy-cane bars
    { mode: 'bells' },                                               // Tinsel Rush: jingle bells
    { mode: 'fire' },                                                // Northern Lights: crackling fire under the aurora
    { mode: 'presents' },                                            // Starlit Finale: stacked presents, bows on the peaks
  ],
];

function holidayWave(themeIndex: number, sceneIndex: number): HolidayWave | undefined {
  return HOLIDAY_ROUNDS[themeIndex % HOLIDAY_ROUNDS.length]?.[sceneIndex];
}

export function getWaveMode(holiday: boolean, themeIndex: number, sceneIndex: number): WaveMode {
  return holiday ? (holidayWave(themeIndex, sceneIndex)?.mode ?? 'bars') : (CLASSIC_WAVE_MODES[themeIndex] ?? 'bars');
}

export function getHolidayBarClass(themeIndex: number, sceneIndex: number, barIndex: number): string {
  const base = holidayWave(themeIndex, sceneIndex)?.barClass ?? 'holiday-bar-candy';
  if (base === 'holiday-bar-candy') return barIndex % 2 ? 'holiday-bar-green' : 'holiday-bar-red';
  // Ribbons take turns along the row: red, green, silver, gold.
  if (base === 'holiday-bar-ribbon') return `${base} ${['', 'holiday-ribbon-green', 'holiday-ribbon-silver', 'holiday-ribbon-gold'][barIndex % 4]}`;
  return base;
}

/** Whether the bars throw snow puffs off their tops on big beats. */
export function hasSnowBurst(holiday: boolean, themeIndex: number, sceneIndex: number): boolean {
  return holiday && !!holidayWave(themeIndex, sceneIndex)?.snowBurst;
}

/** Aurora colours for the Northern Lights ribbon. */
export const AURORA_RGB = { a: '61,220,132', b: '64,224,208', c: '155,120,255' };

export const HOLIDAY_CONFETTI_COLORS = ['#ff4a5f', '#3ddc84', '#ffd166', '#ffffff', '#e8243c'];

export const CLASSIC_EMOJI_GROUPS = [
  { label: 'Hype', emojis: ['🔥', '🙌', '🤯', '⚡'] },
  { label: 'Vibe', emojis: ['🕺', '💃', '🪩', '🎧'] },
  { label: 'Music', emojis: ['🎤', '🎸', '🥁', '🎹'] },
  { label: 'Status', emojis: ['👀', '😤', '🧠', '🏆'] },
];

export const HOLIDAY_EMOJI_GROUPS = [
  { label: 'Festive', emojis: ['🎄', '🎅', '⛄', '🦌'] },
  { label: 'Cheer', emojis: ['🔔', '🎁', '✨', '🥳'] },
  { label: 'Cozy', emojis: ['☕', '🍪', '🧦', '❄️'] },
  // Every classic reaction stays available in holiday mode too.
  ...CLASSIC_EMOJI_GROUPS,
];

/** Instrumental lobby music for the Holiday Edition (found through iTunes previews). */
export const HOLIDAY_LOBBY_SONG = { title: 'Linus and Lucy', artist: 'Vince Guaraldi Trio' };
