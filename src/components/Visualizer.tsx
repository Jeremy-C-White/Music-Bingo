import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import { subscribeToGameState, subscribeToClaims, setVisualizerAudioActive, subscribeToReactions, markTrackEnded, Reaction } from '../lib/store';
import { GameState } from '../lib/types';
import { splitSong, getSongFact, getSongTeaser } from '../lib/data';
import { lookupPreview } from '../lib/itunes';
import { Music, Volume2, VolumeX, Trophy, Disc, Radio, Settings, Lightbulb, Type, Flame, PartyPopper, Sparkles, TreePine, Snowflake, Gift } from 'lucide-react';
import { getStagePalettes, isHolidayActive, CLASSIC_SCENE_NAMES, HOLIDAY_SCENE_NAMES, HOLIDAY_LOBBY_SONG, getWaveMode, getHolidayBarClass, hasSnowBurst, AURORA_RGB, getHolidaySceneBackdrop } from '../lib/holiday';
import { HolidayBackdrop, StringLights, Snowfall, FOREGROUND_FLAKES, useHoliday } from './Holiday';
import { GiftPaper, GiftRibbons, Bow, giftStyle, Wreath, PineTreeline, SleighFlyby, GlowingStar } from './HolidayStage';
import { HolidayBingoCelebration, fireHolidayBingoConfetti, FrostCorners, SnowCap, ShootingStars } from './HolidayExtras';
import { getAutoStartTiming, getTrackTiming, INTER_TRACK_DELAY_SECONDS } from '../lib/timing';

const LOBBY_MUSIC_URL = 'https://whije02.github.io/song/Nimbus.mp3';

/**
 * Keeps the screen from dimming or locking while this page is open, so the
 * stage and host screens stay on for the whole game. Browsers drop the lock
 * whenever the tab is hidden, so it is requested again when the page returns.
 * Silently does nothing on browsers without the Screen Wake Lock API.
 */
function useScreenWakeLock() {
  useEffect(() => {
    type WakeLockSentinelLike = { release: () => Promise<void> };
    const wakeLockApi = (navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock;
    if (!wakeLockApi) return;

    let lock: WakeLockSentinelLike | null = null;
    let cancelled = false;
    const request = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        lock = await wakeLockApi.request('screen');
      } catch {
        // Not allowed right now (e.g. battery saver); the screen may sleep as usual.
      }
    };
    const onVisibilityChange = () => { if (document.visibilityState === 'visible') void request(); };

    void request();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void lock?.release().catch(() => {});
    };
  }, []);
}

export default function Visualizer() {
  const holiday = useHoliday();
  const [holidayLobbyUrl, setHolidayLobbyUrl] = useState('');
  const NoteIconA = holiday ? TreePine : Music;
  const NoteIconB = holiday ? Gift : Music;
  const BadgeIcon = holiday ? Gift : Flame;
  useEffect(() => {
    if (!holiday || holidayLobbyUrl) return;
    let cancelled = false;
    lookupPreview(HOLIDAY_LOBBY_SONG.title, HOLIDAY_LOBBY_SONG.artist).then(track => {
      if (!cancelled && track.previewUrl) setHolidayLobbyUrl(track.previewUrl);
    });
    return () => { cancelled = true; };
  }, [holiday, holidayLobbyUrl]);
  useScreenWakeLock();
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [previewData, setPreviewData] = useState<{previewUrl: string; artworkUrl: string} | null>(null);
  const [totalClaims, setTotalClaims] = useState(0);
  const [winnerCount, setWinnerCount] = useState(0);
  const [latestWinnerName, setLatestWinnerName] = useState('');
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [encouragement, setEncouragement] = useState<{ kicker: string, title: string, sub: string, isClaim?: boolean, isWinner?: boolean } | null>(null);
  // True while the banner fades out, so it leaves smoothly instead of vanishing.
  const [encouragementLeaving, setEncouragementLeaving] = useState(false);
  const lastClaimsCountRef = useRef(0);
  const lastWinnerCountRef = useRef(0);
  const initializedClaimsSessionRef = useRef<string | null>(null);
  const visualizerSessionRef = useRef<string | null>(null);
  const lastShownTrackRef = useRef(0);
  const encouragementTimerRef = useRef<NodeJS.Timeout | null>(null);
  const currentTrackRef = useRef<string | null>(null);
  const playingTrackRef = useRef<string | null>(null);
  const playingLobbyMusicRef = useRef(false);
  // Clips that already got their one automatic reload after a load error.
  const retriedClipUrlsRef = useRef(new Set<string>());
  const audioAnimationRunRef = useRef(0);
  
  const [themeIndex, setThemeIndex] = useState(0);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [triviaScale, setTriviaScale] = useState<'normal' | 'large' | 'huge'>('normal');
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [showAudioPanel, setShowAudioPanel] = useState(false);
  const [trackBurst, setTrackBurst] = useState<{ id: string; number: number } | null>(null);
  
  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dataArrayRef = useRef<Uint8Array | null>(null);
  
  const [clockNow, setClockNow] = useState(Date.now());
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [songRemaining, setSongRemaining] = useState(0);
  // Holiday frost: 0 (none) to 1 (full), grows over a song's last 10 seconds, clears on the next song.
  const [frostLevel, setFrostLevel] = useState(0);
  const [songProgressAnimation, setSongProgressAnimation] = useState({
    key: 'idle',
    initialProgress: 0,
    remainingMs: 0,
  });
  const trackTiming = getTrackTiming(gameState, clockNow);
  const autoStartTiming = getAutoStartTiming(gameState, clockNow);
  const autoCallerEnabled = gameState?.autoCallerEnabled === true;
  const nextTrackRemaining = trackTiming.remainingSeconds;
  const autoStartRemaining = autoStartTiming.remainingSeconds;
  const isAutoStartCountdown = autoCallerEnabled && !gameState?.nowPlaying && autoStartRemaining > 0;
  const songHasEnded = typeof gameState?.trackEndedAt === 'number';
  const previewUnavailable = Boolean(gameState?.nowPlaying && previewData && !previewData.previewUrl);
  const isPreTrackIntro = gameState?.started === true
    && !gameState.nowPlaying
    && (gameState.history?.length || 0) === 0;
  const isLobbyMusic = gameState?.started !== true || isPreTrackIntro;
  const lobbyMusicUrl = holiday && holidayLobbyUrl ? holidayLobbyUrl : LOBBY_MUSIC_URL;
  const activeAudioUrl = isLobbyMusic ? lobbyMusicUrl : (previewData?.previewUrl || '');
  const ownsStageAudio = audioUnlocked && !isAudioMuted && volume > 0;
  const dropCountdown = isAutoStartCountdown
    ? autoStartRemaining
    : Math.min(INTER_TRACK_DELAY_SECONDS, nextTrackRemaining);

  useEffect(() => {
    const unlockAudio = () => {
      // The browser requires a real user gesture before stage audio can play.
      // The lobby track is already loaded, so this tap starts it immediately.
      setAudioUnlocked(true);
      initAudioContext();

      const audio = audioRef.current;
      if (audio?.currentSrc && audio.paused && !isAudioMuted && volume > 0) {
        void audio.play().catch(error => console.log('Audio playback info', error));
      }
      
      ['click', 'touchstart', 'keydown'].forEach(evt => document.removeEventListener(evt, unlockAudio));
    };

    if (!audioUnlocked) {
      ['click', 'touchstart', 'keydown'].forEach(evt => document.addEventListener(evt, unlockAudio, { once: true }));
    }
    
    return () => {
      ['click', 'touchstart', 'keydown'].forEach(evt => document.removeEventListener(evt, unlockAudio));
    };
  }, [audioUnlocked, isAudioMuted, volume]);

  useEffect(() => {
    const unsub = subscribeToGameState((state) => {
      setGameState(state);
      if (state) {
        if (visualizerSessionRef.current !== state.sessionId) {
          visualizerSessionRef.current = state.sessionId;
          initializedClaimsSessionRef.current = null;
          lastClaimsCountRef.current = 0;
          lastWinnerCountRef.current = 0;
          lastShownTrackRef.current = 0;
          setTrackBurst(null);
          setTotalClaims(0);
          setWinnerCount(0);
          setLatestWinnerName('');
          setReactions([]);
          triggerEncouragement(null);
        }
        const trackChanged = state.nowPlaying !== currentTrackRef.current;
        currentTrackRef.current = state.nowPlaying;
        const trackNumber = (state.history?.length || 0) + (state.nowPlaying ? 1 : 0);
        const setNumber = Math.max(0, Math.floor((trackNumber - 1) / 5));
        setThemeIndex(setNumber % 5);
        setSceneIndex(Math.max(0, trackNumber - 1) % 5);
        
        if (state.nowPlaying && trackChanged) {
          if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current.currentTime = 0;
          }
          setSongRemaining(0);
          setSongProgressAnimation({
            key: `loading-${state.sessionId}-${state.nowPlaying}`,
            initialProgress: 0,
            remainingMs: 0,
          });
          const { title, artist } = splitSong(state.nowPlaying);
          const requestedTrack = state.nowPlaying;
          lookupPreview(title, artist).then(data => {
            if (currentTrackRef.current === requestedTrack) setPreviewData(data);
          });
        } else if (!state.nowPlaying && trackChanged) {
          setPreviewData(null);
          setSongRemaining(0);
        }
      }
    });
    
    const unsubClaims = subscribeToClaims((claims) => {
      if (gameState?.sessionId) {
        const sessionClaims = claims.filter(c => c.sessionId === gameState.sessionId);
        const winners = sessionClaims.filter(c => c.status === 'valid');
        if (initializedClaimsSessionRef.current !== gameState.sessionId) {
          initializedClaimsSessionRef.current = gameState.sessionId;
          lastClaimsCountRef.current = sessionClaims.length;
          lastWinnerCountRef.current = winners.length;
        }
        setTotalClaims(sessionClaims.length);
        setWinnerCount(winners.length);
        setLatestWinnerName(winners.length ? winners[winners.length - 1].playerName : '');
      }
    });

    const unsubReactions = subscribeToReactions((newReactions) => {
      setReactions(newReactions);
    }, gameState?.sessionId || '', Date.now());
    
    return () => {
      unsub();
      unsubClaims();
      unsubReactions();
    };
  }, [gameState?.sessionId]);

  const triggerEncouragement = (
    data: { kicker: string; title: string; sub: string; isClaim?: boolean; isWinner?: boolean } | null,
    durationMs = 6000
  ) => {
    if (encouragementTimerRef.current) {
      clearTimeout(encouragementTimerRef.current);
      encouragementTimerRef.current = null;
    }
    setEncouragement(data);
    setEncouragementLeaving(false);
    if (data) {
      encouragementTimerRef.current = setTimeout(() => {
        // Fade out first, then remove.
        setEncouragementLeaving(true);
        encouragementTimerRef.current = setTimeout(() => {
          setEncouragement(null);
          setEncouragementLeaving(false);
          encouragementTimerRef.current = null;
        }, 450);
      }, durationMs);
    }
  };

  useEffect(() => {
    if (!gameState?.nowPlaying) {
      setTrackBurst(null);
      if (lastShownTrackRef.current !== 0) {
        lastShownTrackRef.current = 0;
        triggerEncouragement(null);
      }
      return;
    }

    const trackNumber = (gameState.history?.length || 0) + 1;
    const setNumber = Math.floor((trackNumber - 1) / 5) + 1;

    // 1. Verified winner event
    if (winnerCount > 0 && winnerCount > lastWinnerCountRef.current) {
      lastWinnerCountRef.current = winnerCount;
      lastClaimsCountRef.current = Math.max(lastClaimsCountRef.current, totalClaims);
      triggerEncouragement({
        isClaim: true,
        isWinner: true,
        kicker: '🏆 Official Bingo',
        title: 'WE HAVE A WINNER!',
        sub: `${latestWinnerName || 'A player'} just completed a verified line. Make some noise!`
      }, 7500);
      return;
    }

    // 2. A claim that wasn't a win stays off the big screen, so nobody else gets
    // interrupted. Only verified winners are announced (above); the host still
    // sees every claim on the console.
    if (totalClaims > lastClaimsCountRef.current) {
      lastClaimsCountRef.current = totalClaims;
    }

    // 3. Track / Theme transition event
    if (lastShownTrackRef.current !== trackNumber) {
      lastShownTrackRef.current = trackNumber;
      setTrackBurst({
        id: `${gameState.sessionId}-${trackNumber}-${gameState.trackStartedAt ?? 'started'}`,
        number: trackNumber,
      });

      // When starting a new 5-track set (e.g., Track 6 = Set 2, Track 11 = Set 3, etc.)
      if (trackNumber > 1 && trackNumber % 5 === 1) {
        const HYPE_MESSAGES = [
          { title: 'ENERGY SHIFT!', sub: 'Set {set} is live with a fresh visual theme! Listen close for Track {track}.' },
          { title: 'THIS TRACK COULD BE IT!', sub: 'Set {set} brings a new vibe. Mystery Track {track} is playing now!' },
          { title: 'LISTEN CLOSE!', sub: 'New visual theme unlocked for Set {set}! Stay on the beat for Track {track}.' },
          { title: 'FIND THAT SQUARE!', sub: 'Set {set} is live now. Scan your board while Track {track} plays.' },
          { title: 'TRUST YOUR EARS!', sub: 'Focus on Track {track}. A fresh set of music and visuals is in motion.' },
          { title: 'MAKE THIS TRACK COUNT!', sub: 'Track {track} is live in Set {set}. Get ready to shout BINGO!' }
        ];
        const hype = HYPE_MESSAGES[(setNumber - 2) % HYPE_MESSAGES.length] || HYPE_MESSAGES[0];
        triggerEncouragement({
          kicker: `⚡ ENERGY SHIFT • SET ${String(setNumber).padStart(2, '0')} IS LIVE`,
          title: hype.title,
          sub: hype.sub.replace('{track}', String(trackNumber).padStart(2, '0')).replace('{set}', String(setNumber))
        }, 6000);
      }
    }
  }, [gameState?.nowPlaying, gameState?.history?.length, totalClaims, winnerCount, latestWinnerName]);

  // Keep slider changes local to the audio element. Moving the slider should
  // not repeatedly publish stage-audio state to Firestore.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    if (volume === 0 && !audio.paused) audio.pause();
    if (volume > 0 && !isAudioMuted && audioUnlocked && activeAudioUrl && audio.paused) {
      void audio.play().catch(error => console.log('Audio playback info', error));
    }
  }, [volume, isAudioMuted, audioUnlocked, activeAudioUrl]);

  // Audio source and mute handling.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isAudioMuted || volume === 0 || !activeAudioUrl) {
      audio.pause();
      if (!activeAudioUrl) {
        playingTrackRef.current = null;
        playingLobbyMusicRef.current = false;
        audio.removeAttribute('src');
        audio.load();
      }
      return;
    }

    playingLobbyMusicRef.current = isLobbyMusic;
    playingTrackRef.current = isLobbyMusic ? null : currentTrackRef.current;

    if (audio.src !== activeAudioUrl) {
      audio.crossOrigin = "anonymous";
      audio.src = activeAudioUrl;
      audio.load();
    }
    audio.loop = isLobbyMusic;

    if (!audioUnlocked) return;

    const playPromise = audio.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          initAudioContext();
        })
        .catch(e => {
          console.log('Audio playback info', e);
        });
    }
  }, [activeAudioUrl, isLobbyMusic, isAudioMuted, volume, audioUnlocked]);

  // Once the stage sound system is unlocked, this page owns room audio for
  // the whole time it remains unmuted—not only while a clip is playing. That
  // keeps the host console silent during the gap between tracks.
  useEffect(() => {
    const publishOwnership = () => void setVisualizerAudioActive(ownsStageAudio).catch(() => {});
    publishOwnership();
    const heartbeat = ownsStageAudio ? window.setInterval(publishOwnership, 8000) : null;
    const markInactive = () => void setVisualizerAudioActive(false).catch(() => {});
    window.addEventListener('pagehide', markInactive);
    return () => {
      if (heartbeat !== null) window.clearInterval(heartbeat);
      window.removeEventListener('pagehide', markInactive);
      markInactive();
    };
  }, [ownsStageAudio]);

  const initAudioContext = () => {
    if (analyserRef.current || !audioRef.current) {
      const audioCtx = (window as any)._audioCtx;
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      return;
    }
    
    try {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioContext();
      (window as any)._audioCtx = ctx;
      
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.78;
      
      const source = ctx.createMediaElementSource(audioRef.current);
      source.connect(analyser);
      analyser.connect(ctx.destination);
      
      analyserRef.current = analyser;
      dataArrayRef.current = new Uint8Array(analyser.frequencyBinCount);
      
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      
      draw();
    } catch (e) {
      console.error(e);
    }
  };

  const themeIndexRef = useRef(0);
  useEffect(() => { themeIndexRef.current = themeIndex; }, [themeIndex]);
  const sceneIndexRef = useRef(0);
  useEffect(() => { sceneIndexRef.current = sceneIndex; }, [sceneIndex]);
  const barsRef = useRef<(HTMLDivElement | null)[]>([]);
  const canvasTRef = useRef(0);
  // Snow-globe burst: puffs of snow thrown off the bar tops on big beats.
  // Sparks rising from the fireplace visualizer (x, y in on-screen pixels; life runs 1 down to 0).
  const sparksRef = useRef<{ x: number; y: number; vx: number; vy: number; life: number; decay: number; r: number; phase: number }[]>([]);
  const fireBeatRef = useRef({ avg: 0, last: 0 });
  // How big each snowman is (0 = half size, 1 = full size with hat), eased slowly.
  const snowmenRef = useRef<number[]>([]);
  // How tall each stack of presents is (0 = half size, 1 = full size with bow), eased slowly.
  const presentsRef = useRef<number[]>([]);
  // Running quiet/loud range of the song, so the snowmen and presents are sized against each
  // other instead of all maxing out together on loud songs.
  const rowGainRef = useRef({ lo: 0.2, hi: 0.6 });
  // Each snowman's hat (or each stack's bow): whether it is on, how far it has landed (0-1) and
  // how long it has been on, so it lands once and stays put instead of flickering.
  const toppersRef = useRef<{ on: boolean; v: number; held: number }[]>([]);
  // The second and third present of each stack: on/off, how far it has landed, how long it's been on.
  const layersRef = useRef<{ on: boolean; v: number; held: number }[][]>([]);
  const snowFlakesRef = useRef<{ x: number; y: number; vx: number; vy: number; r: number; life: number; phase: number }[]>([]);
  const prevLevelsRef = useRef<number[]>([]);
  const burstCooldownRef = useRef<number[]>([]);
  // Jingle bells: sparkles that pop off a bell when it rings on a loud peak.
  const bellSparklesRef = useRef<{ x: number; y: number; life: number; size: number }[]>([]);
  // Each bell keeps its own swing phase and an eased swing size, so a change in loudness
  // changes how far a bell swings gradually, never with a sudden lurch.
  const bellPhaseRef = useRef<number[]>([]);
  const bellAmpRef = useRef<number[]>([]);
  const bellLastTimeRef = useRef(0);
  // Each bell's extra swing from being rung (angle and speed, a real pendulum), how brightly it is
  // ringing (1 = just struck) and when it may be rung again.
  const bellSwingRef = useRef<{ a: number; v: number; ring: number; rest: number }[]>([]);
  // The beat finder for the bells: last frame's levels, the running average change, the time
  // until the next beat may count, and whose turn it is along the row.
  const bellBeatRef = useRef<{ prev: number[]; avg: number; wait: number; next: number }>({ prev: [], avg: 0, wait: 0, next: 0 });

  const draw = () => {
    requestAnimationFrame(draw);
    if (!analyserRef.current || !dataArrayRef.current) return;
    
    analyserRef.current.getByteFrequencyData(dataArrayRef.current);
    
    // No per-frame CSS variables here: the stage pins its own --bass-* values, so writing them
    // on <body> changed nothing on screen but made the browser restyle the whole page every frame.
    
    const currentThemeIndex = themeIndexRef.current;
    const waveMode = getWaveMode(isHolidayActive(), currentThemeIndex, sceneIndexRef.current);
    
    if (waveMode === 'bars') {
      const barElements = barsRef.current.filter(Boolean);
      if (barElements.length) {
        const total = barElements.length;
        const binCount = dataArrayRef.current.length;
        const isPlaying = audioRef.current && !audioRef.current.paused && audioRef.current.volume > 0;
        const snowBurst = hasSnowBurst(isHolidayActive(), currentThemeIndex, sceneIndexRef.current);
        const canvas = snowBurst ? canvasRef.current : null;
        const ctx = canvas?.getContext('2d');
        const flakes = snowFlakesRef.current;
        for (let i = 0; i < total; i++) {
          const freqIdx = Math.min(binCount - 1, Math.round(Math.abs(i - (total - 1) / 2) * (binCount / (total / 2))));
          const norm = (dataArrayRef.current[freqIdx] || 0) / 255;
          if (isPlaying) {
            barElements[i]!.style.height = Math.max(8, norm * 100) + '%';
            // --lvl drives the tree-top star's glow in the Christmas tree equalizer.
            barElements[i]!.style.setProperty('--lvl', norm.toFixed(2));
          } else {
            barElements[i]!.style.height = '';
            barElements[i]!.style.removeProperty('--lvl');
          }

          if (canvas && isPlaying) {
            const prev = prevLevelsRef.current[i] ?? 0;
            const cooldown = burstCooldownRef.current[i] ?? 0;
            if (cooldown > 0) burstCooldownRef.current[i] = cooldown - 1;
            if (norm > 0.5 && norm - prev > 0.07 && cooldown <= 0 && flakes.length < 220) {
              const w = canvas.width, h = canvas.height;
              const topY = h - Math.max(8, norm * 100) / 100 * h;
              const x = w * (i + 0.5) / total;
              const count = 2 + Math.round(Math.random() * 2);
              for (let k = 0; k < count; k++) {
                // Never throw a flake higher than the area, so none get cut off at the top.
                const maxRise = Math.max(0, topY - 14);
                const vy = -Math.sqrt(2 * 0.05 * maxRise) * (0.45 + Math.random() * 0.55);
                flakes.push({ x: x + (Math.random() - 0.5) * 10, y: topY, vx: (Math.random() - 0.5) * 1.4, vy, r: 1.6 + Math.random() * 2.6, life: 1, phase: Math.random() * 6.28 });
              }
              burstCooldownRef.current[i] = 10;
            }
          }
          prevLevelsRef.current[i] = norm;
        }

        if (canvas && ctx) {
          const w = canvas.width, h = canvas.height;
          const sx = canvas.clientWidth / w || 1, sy = canvas.clientHeight / h || 1;
          ctx.clearRect(0, 0, w, h);
          canvasTRef.current += 0.016;
          for (let f = flakes.length - 1; f >= 0; f--) {
            const flake = flakes[f];
            flake.vy = Math.min(flake.vy + 0.05, 0.9);
            flake.x += flake.vx + Math.sin(canvasTRef.current * 2 + flake.phase) * 0.35;
            flake.y += flake.vy;
            flake.life -= 0.006;
            if (flake.life <= 0 || flake.y > h + 6) { flakes.splice(f, 1); continue; }
            const edgeFade = Math.min(1, flake.y / 24);
            ctx.beginPath();
            // Undo the canvas stretch so flakes stay round.
            ctx.ellipse(flake.x, flake.y, flake.r / sx * 0.7, flake.r / sy * 0.7, 0, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255,255,255,${(0.85 * flake.life * edgeFade).toFixed(3)})`;
            ctx.fill();
          }
        } else if (flakes.length) {
          flakes.length = 0;
          canvasRef.current?.getContext('2d')?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        }
      }
    } else {
      canvasTRef.current += 0.016;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      
      const w = canvas.width;
      const h = canvas.height;
      
      const themes = getStagePalettes(isHolidayActive()).map(palette => ({ a: palette.ar, b: palette.br, c: palette.cr }));
      const sceneRGB = isHolidayActive() && waveMode === 'ribbon' ? AURORA_RGB : (themes[currentThemeIndex] || themes[0]);
      
      const getLevels = (count: number) => {
        const levels = new Array(count).fill(0);
        let energy = 0;
        const bins = dataArrayRef.current!.length;
        for (let i = 0; i < count; i++) {
          const idx = Math.min(bins - 1, Math.round(Math.abs(i - (count - 1) / 2) * (bins / (count / 2))));
          levels[i] = (dataArrayRef.current![idx] || 0) / 255;
          energy += levels[i];
        }
        if (energy / count < 0.01) {
          for (let i = 0; i < count; i++) {
            levels[i] = 0.08 + 0.05 * Math.sin(canvasTRef.current * 1.6 + i * 0.35) + 0.03 * Math.sin(canvasTRef.current * 0.7 + i * 0.11);
          }
        }
        return levels;
      };

      // Levels for the snowmen and presents: the bass and mid range (bass in the middle of the
      // row), measured against the song's own running quiet/loud range so the row always has
      // taller and shorter ones. When the song gets quiet the range follows slowly, so everyone
      // shrinks for a while first.
      const getRowLevels = (count: number) => {
        const bins = dataArrayRef.current!.length;
        const vals: number[] = [];
        let total = 0;
        for (let i = 0; i < count; i++) {
          const d = Math.abs(i - (count - 1) / 2) / Math.max(1, (count - 1) / 2);
          const idx = Math.min(bins - 1, 1 + Math.round(Math.pow(d, 1.3) * bins * 0.55));
          vals.push((dataArrayRef.current![idx] || 0) / 255);
          total += vals[i];
        }
        if (total / count < 0.01) {
          // No sound yet: a gentle idle swell so the row isn't frozen.
          return vals.map((_, i) => 0.25 + 0.15 * Math.sin(canvasTRef.current * 0.8 + i * 0.6));
        }
        const g = rowGainRef.current;
        const top = Math.max(...vals);
        const bottom = Math.min(...vals);
        g.hi = top > g.hi ? g.hi + (top - g.hi) * 0.15 : g.hi - 0.06 * 0.016;
        g.lo = bottom < g.lo ? g.lo + (bottom - g.lo) * 0.15 : g.lo + 0.06 * 0.016;
        if (g.hi - g.lo < 0.3) g.lo = g.hi - 0.3;
        return vals.map((v) => Math.max(0, Math.min(1, (v - g.lo) / (g.hi - g.lo))));
      };

      // Hats and bows: land when a figure is clearly at a peak, stay at least 1.5 s, and only
      // come off once it has shrunk well back. Returns how far each has landed (0-1), eased.
      const getToppers = (sizes: number[]) => {
        if (toppersRef.current.length !== sizes.length) {
          toppersRef.current = sizes.map(() => ({ on: false, v: 0, held: 0 }));
        }
        return sizes.map((s, i) => {
          const st = toppersRef.current[i];
          if (!st.on && s > 0.9) { st.on = true; st.held = 0; }
          else if (st.on) {
            st.held += 0.016;
            if (st.held > 1.5 && s < 0.6) st.on = false;
          }
          st.v = st.on ? Math.min(1, st.v + 1.6 * 0.016) : Math.max(0, st.v - 1.0 * 0.016);
          return 1 - (1 - st.v) * (1 - st.v);
        });
      };

      ctx.clearRect(0, 0, w, h);

      // Garland and bells are drawn in on-screen pixels so bulbs and bells stay round.
      const cw = canvas.clientWidth || w;
      const ch = canvas.clientHeight || h;
      const t = canvasTRef.current;

      if (waveMode === 'garland') {
        ctx.save();
        ctx.setTransform(w / cw, 0, 0, h / ch, 0, 0);
        const swags = Math.max(3, Math.round(cw / 230));
        const period = cw / swags;
        const perSwag = 5;
        const count = swags * perSwag + 1;
        const levels = getLevels(count);
        const avg = levels.reduce((s, v) => s + v, 0) / count;
        const top = Math.max(8, ch * 0.12);
        const sag = ch * 0.3;
        const wireY = (x: number) => {
          const f = (x / period) % 1;
          return top + sag * Math.sin(Math.PI * f) + ch * (0.05 + 0.12 * avg) * Math.sin(x * 0.018 - t * 3.2);
        };
        // Wire, faded out at both sides so it never ends in a hard cut.
        const wireFade = ctx.createLinearGradient(0, 0, cw, 0);
        wireFade.addColorStop(0, 'rgba(20, 70, 40, 0)');
        wireFade.addColorStop(0.04, 'rgba(20, 70, 40, 0.95)');
        wireFade.addColorStop(0.96, 'rgba(20, 70, 40, 0.95)');
        wireFade.addColorStop(1, 'rgba(20, 70, 40, 0)');
        ctx.beginPath();
        for (let x = 0; x <= cw; x += 4) x === 0 ? ctx.moveTo(x, wireY(x)) : ctx.lineTo(x, wireY(x));
        ctx.lineWidth = 2;
        ctx.strokeStyle = wireFade;
        ctx.stroke();
        const colors = ['255,59,79', '61,220,132', '255,209,102', '79,179,255', '255,138,61'];
        for (let b = 0; b < count; b++) {
          const bulbW = Math.min(7, ch * 0.08), bulbH = bulbW * 1.5;
          // Keep the end bulbs fully inside the area.
          const pad = bulbW + 10;
          const x = pad + ((cw - pad * 2) / (count - 1)) * b;
          const wy = wireY(x);
          const lvl = Math.min(1, levels[b] * 1.15);
          const rgb = colors[b % colors.length];
          const cy = wy + 4 + bulbH;
          // Glow fades to nothing before any edge of the area, so it never shows a hard line.
          const glowR = Math.max(0, Math.min(10 + lvl * 26, cy - 1, ch - cy - 1, x - 1, cw - x - 1));
          if (glowR > 2) {
            const g = ctx.createRadialGradient(x, cy, 0, x, cy, glowR);
            g.addColorStop(0, `rgba(${rgb}, ${(0.2 + lvl * 0.55).toFixed(2)})`);
            g.addColorStop(1, `rgba(${rgb}, 0)`);
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(x, cy, glowR, 0, Math.PI * 2); ctx.fill();
          }
          ctx.fillStyle = 'rgba(30, 50, 40, 0.95)';
          ctx.fillRect(x - bulbW * 0.45, wy - 1, bulbW * 0.9, 5);
          ctx.beginPath();
          ctx.ellipse(x, cy, bulbW, bulbH, 0, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${rgb}, ${(0.45 + lvl * 0.55).toFixed(2)})`;
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(x - bulbW * 0.35, cy - bulbH * 0.3, bulbW * 0.28, bulbH * 0.35, -0.3, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 255, 255, ${(0.25 + lvl * 0.5).toFixed(2)})`;
          ctx.fill();
        }
        ctx.restore();
      } else if (waveMode === 'bells') {
        ctx.save();
        ctx.setTransform(w / cw, 0, 0, h / ch, 0, 0);
        const count = Math.max(8, Math.min(16, Math.floor(cw / 58)));
        const levels = getRowLevels(count);
        const H = Math.min(ch * 0.58, 42);
        const bw = H * 0.95;
        const sparkles = bellSparklesRef.current;
        // Real elapsed time, so the sway is the same speed on every screen (capped after a pause).
        const nowMs = performance.now();
        const dt = Math.min(0.05, (nowMs - (bellLastTimeRef.current || nowMs)) / 1000);
        bellLastTimeRef.current = nowMs;
        // Each bell sways gently with its part of the music. On a beat, a couple of bells get a
        // push and swing over like real bells (a pendulum, so never faster than a bell can swing),
        // ring with a soft glow and a sparkle, then rest at least 1.5 s before they can ring again.
        if (bellSwingRef.current.length !== count) {
          bellSwingRef.current = Array.from({ length: count }, () => ({ a: 0, v: 0, ring: 0, rest: 0 }));
        }
        const swings = bellSwingRef.current;
        const beat = bellBeatRef.current;
        // A beat is a sudden jump across the low and middle sounds (songs keep their bass near
        // the top all the time, so the bass level alone never shows the beat).
        const fft = dataArrayRef.current!;
        let jump = 0;
        if (beat.prev.length) {
          for (let i = 1; i <= 20; i++) jump += Math.max(0, (fft[i] || 0) - (beat.prev[i] || 0));
          jump /= 20 * 255;
        }
        beat.prev = Array.from(fft.slice(0, 21));
        beat.wait = Math.max(0, beat.wait - dt);
        let ringNow: number[] = [];
        if (beat.wait === 0 && jump > Math.max(0.012, beat.avg * 3)) {
          beat.wait = 0.45;
          // One bell per beat (two on a strong one): a rested bell, taking turns along the row and
          // favouring the louder ones.
          const ready = levels
            .map((l, i) => ({ i, score: l * 0.5 + (((i - beat.next + count) % count) < 3 ? 1 : 0) + Math.random() * 0.3 }))
            .filter((c) => swings[c.i].rest === 0)
            .sort((x, y) => y.score - x.score);
          ringNow = ready.slice(0, jump > 0.035 ? 2 : 1).map((c) => c.i);
          beat.next = (beat.next + 2 + Math.floor(Math.random() * 3)) % count;
        }
        beat.avg += (jump - beat.avg) * Math.min(1, dt * 2);
        for (let b = 0; b < count; b++) {
          const lvl = Math.min(1, levels[b] * 1.1);
          // Keep a swinging bell's full width inside the area at both ends.
          const pad = bw * 0.75;
          const px = pad + ((cw - pad * 2) / count) * (b + 0.5);
          const py = Math.max(4, ch * 0.06);
          // A slow, steady sway (about 2 to 2.6 seconds per swing), a little wider when loud.
          const phase = (bellPhaseRef.current[b] ?? b * 0.7) + dt * (2.4 + lvl * 0.8);
          bellPhaseRef.current[b] = phase;
          const amp = (bellAmpRef.current[b] ?? 0.06) + ((0.04 + lvl * 0.1) - (bellAmpRef.current[b] ?? 0.06)) * 0.05;
          bellAmpRef.current[b] = amp;
          // The rung swing: a damped pendulum about 1.3 s per swing that settles over ~2.5 s.
          const sw = swings[b];
          if (ringNow.includes(b)) {
            // Push the way it is already swinging, so a ring adds to the swing instead of jolting it.
            sw.v += (Math.abs(sw.v) > 0.05 ? Math.sign(sw.v) : b % 2 ? 1 : -1) * (0.9 + lvl * 0.5);
            sw.ring = 1;
            sw.rest = 1.5;
          }
          const k = 23;
          const damp = 1.6;
          sw.v += (-k * sw.a - damp * sw.v) * dt;
          sw.a += sw.v * dt;
          sw.a = Math.max(-0.45, Math.min(0.45, sw.a));
          sw.ring = Math.max(0, sw.ring - dt * 0.9);
          sw.rest = Math.max(0, sw.rest - dt);
          const angle = Math.sin(phase) * amp + sw.a;
          const ring = sw.ring;
          const top = 9;
          // Faint ring lines either side of a bell that has just been struck.
          if (ring > 0.05) {
            ctx.save();
            ctx.translate(px, py);
            ctx.strokeStyle = `rgba(255, 228, 150, ${(ring * 0.7).toFixed(2)})`;
            ctx.lineWidth = 1.5;
            const spread = 1 + (1 - ring) * 0.6;
            for (const side of [-1, 1]) {
              for (let r = 0; r < 2; r++) {
                const rad = (bw * 0.7 + r * bw * 0.22) * spread;
                ctx.beginPath();
                ctx.arc(0, top + H * 0.55, rad, side > 0 ? -0.5 : Math.PI - 0.5, side > 0 ? 0.5 : Math.PI + 0.5);
                ctx.stroke();
              }
            }
            ctx.restore();
          }
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(angle);
          // Red ribbon and bow
          const ribbon = ctx.createLinearGradient(0, -py, 0, top);
          ribbon.addColorStop(0, 'rgba(220, 40, 60, 0)');
          ribbon.addColorStop(1, 'rgba(220, 40, 60, 0.9)');
          ctx.strokeStyle = ribbon;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(0, -py); ctx.lineTo(0, top); ctx.stroke();
          ctx.fillStyle = 'rgba(232, 36, 60, 0.95)';
          ctx.beginPath(); ctx.ellipse(-4.5, top - 1, 4, 2.6, 0.35, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(4.5, top - 1, 4, 2.6, -0.35, 0, Math.PI * 2); ctx.fill();
          // Bell body
          const grad = ctx.createLinearGradient(-bw * 0.55, 0, bw * 0.55, 0);
          grad.addColorStop(0, '#9c6a1c');
          grad.addColorStop(0.35, '#ffe9a6');
          grad.addColorStop(0.6, '#f2c14a');
          grad.addColorStop(1, '#8f5f17');
          ctx.beginPath();
          ctx.moveTo(-bw * 0.16, top);
          ctx.quadraticCurveTo(-bw * 0.4, top + H * 0.08, -bw * 0.38, top + H * 0.55);
          ctx.quadraticCurveTo(-bw * 0.4, top + H * 0.8, -bw * 0.55, top + H * 0.9);
          ctx.lineTo(bw * 0.55, top + H * 0.9);
          ctx.quadraticCurveTo(bw * 0.4, top + H * 0.8, bw * 0.38, top + H * 0.55);
          ctx.quadraticCurveTo(bw * 0.4, top + H * 0.08, bw * 0.16, top);
          ctx.closePath();
          // A soft glow that follows the music, brightest just after the bell is struck.
          const glow = Math.max(lvl * 0.5, ring);
          ctx.shadowColor = `rgba(255, 209, 102, ${(0.2 + glow * 0.7).toFixed(2)})`;
          ctx.shadowBlur = 6 + glow * 16;
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.shadowBlur = 0;
          // Clapper: lags behind the swing, so it knocks the side when the bell is rung.
          ctx.beginPath();
          ctx.arc(Math.max(-0.3, Math.min(0.3, -sw.v * 0.12 + Math.sin(angle * 2) * 0.5)) * bw, top + H * 0.97, H * 0.09, 0, Math.PI * 2);
          ctx.fillStyle = '#c98f2a';
          ctx.fill();
          ctx.restore();

          // A couple of sparkles from the lip when the bell is struck.
          if (ringNow.includes(b) && sparkles.length < 60) {
            const lipX = px - Math.sin(angle) * (top + H * 0.9);
            const lipY = py + Math.cos(angle) * (top + H * 0.9);
            for (let s = 0; s < 3; s++) {
              sparkles.push({ x: lipX + (Math.random() - 0.5) * bw * 0.9, y: lipY - Math.random() * H * 0.5, life: 1, size: 3 + Math.random() * 4 });
            }
          }
        }
        for (let s = sparkles.length - 1; s >= 0; s--) {
          const sp = sparkles[s];
          sp.life -= 0.035;
          if (sp.life <= 0) { sparkles.splice(s, 1); continue; }
          const r = sp.size * (0.6 + 0.4 * Math.sin(sp.life * Math.PI));
          ctx.fillStyle = `rgba(255, 246, 214, ${sp.life.toFixed(2)})`;
          ctx.beginPath();
          ctx.moveTo(sp.x, sp.y - r);
          ctx.quadraticCurveTo(sp.x, sp.y, sp.x + r, sp.y);
          ctx.quadraticCurveTo(sp.x, sp.y, sp.x, sp.y + r);
          ctx.quadraticCurveTo(sp.x, sp.y, sp.x - r, sp.y);
          ctx.quadraticCurveTo(sp.x, sp.y, sp.x, sp.y - r);
          ctx.fill();
        }
        ctx.restore();
      } else if (waveMode === 'fire') {
        // A crackling log fire in the middle of the box, with the pine trees either side. The bass
        // sits in the middle of the levels, so the fire burns tallest at its heart.
        ctx.save();
        ctx.setTransform(w / cw, 0, 0, h / ch, 0, 0);
        const fireW = Math.min(cw * 0.62, ch * 6.5);
        const left = (cw - fireW) / 2;
        const count = 13;
        // The flames sit over the log pile, a little narrower than the glow.
        const flameW = fireW * 0.82;
        const flameLeft = (cw - flameW) / 2;
        const spacing = flameW / count;
        const levels = getLevels(count);
        const avg = levels.reduce((s, v) => s + v, 0) / count;
        const logH = Math.max(9, ch * 0.16);
        const baseY = ch - logH * 1.25;
        const isPlaying = !!audioRef.current && !audioRef.current.paused && audioRef.current.volume > 0;

        // Beat: a jump in overall level throws a shower of sparks.
        const beat = fireBeatRef.current;
        const isBeat = isPlaying && avg > beat.avg * 1.18 + 0.02 && avg > 0.18 && t - beat.last > 0.22;
        if (isBeat) beat.last = t;
        beat.avg += (avg - beat.avg) * 0.08;

        // Warm firelight spilling over the hearth and up into the trees.
        const glow = ctx.createRadialGradient(cw / 2, ch, 0, cw / 2, ch, fireW * 0.85);
        glow.addColorStop(0, `rgba(255, 130, 45, ${(0.3 + avg * 0.35).toFixed(3)})`);
        glow.addColorStop(0.4, `rgba(220, 70, 20, ${(0.12 + avg * 0.14).toFixed(3)})`);
        glow.addColorStop(1, 'rgba(140, 35, 10, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, cw, ch);

        ctx.globalCompositeOperation = 'lighter';
        // Shared gradients: the higher a flame reaches, the redder and fainter its tip.
        const outer = ctx.createLinearGradient(0, baseY, 0, 0);
        outer.addColorStop(0, 'rgba(255, 175, 60, 0.8)');
        outer.addColorStop(0.3, 'rgba(255, 110, 30, 0.6)');
        outer.addColorStop(0.65, 'rgba(215, 50, 20, 0.32)');
        outer.addColorStop(1, 'rgba(150, 20, 10, 0)');
        const inner = ctx.createLinearGradient(0, baseY + logH * 0.4, 0, baseY - ch * 0.55);
        inner.addColorStop(0, 'rgba(255, 252, 230, 0.95)');
        inner.addColorStop(0.35, 'rgba(255, 225, 130, 0.7)');
        inner.addColorStop(1, 'rgba(255, 150, 40, 0)');

        // A teardrop flame: round and full at the base, curling to a point.
        const flame = (x: number, width: number, height: number, sway: number) => {
          const tipX = x + sway;
          const tipY = baseY - height;
          const bottom = baseY + logH * 0.2;
          ctx.beginPath();
          ctx.moveTo(x - width / 2, bottom);
          ctx.bezierCurveTo(x - width * 0.62, baseY - height * 0.3, tipX - width * 0.3, tipY + height * 0.5, tipX, tipY);
          ctx.bezierCurveTo(tipX + width * 0.3, tipY + height * 0.5, x + width * 0.62, baseY - height * 0.3, x + width / 2, bottom);
          ctx.closePath();
          ctx.fill();
        };

        const tops: { x: number; y: number; lvl: number }[] = [];
        // Three passes: tall outer tongues, shorter licks between them on their own flicker,
        // then the bright yellow-white core.
        for (let pass = 0; pass < 3; pass++) {
          ctx.fillStyle = pass === 2 ? inner : outer;
          const n = pass === 1 ? count - 1 : count;
          for (let i = 0; i < n; i++) {
            const f = (i + (pass === 1 ? 1 : 0.5)) / count;
            const li = Math.min(count - 1, i + (pass === 1 ? 1 : 0));
            // A rounded mound of fire, tallest in the middle.
            const envelope = 0.4 + 0.6 * Math.sin(Math.PI * f);
            const seed = i * 2.17 + pass * 4.1;
            const flicker = 0.8 + 0.13 * Math.sin(t * 8.3 + seed) + 0.07 * Math.sin(t * 13.7 + seed * 0.37);
            const lvl = Math.min(1, levels[li] * 1.15);
            const full = Math.min(baseY - 3, baseY * (0.4 + lvl * 0.78) * envelope * flicker);
            // Narrower at the ends, so the short side flames don't spread into a flat band.
            const girth = 0.55 + 0.45 * envelope;
            const x = flameLeft + f * flameW + Math.sin(t * 1.3 + seed) * spacing * 0.12;
            const sway = Math.sin(t * 2.9 + seed * 0.8) * spacing * (0.3 + lvl * 0.35);
            if (pass === 0) {
              flame(x, spacing * 1.6 * girth, full, sway);
              tops.push({ x: x + sway, y: baseY - full, lvl: lvl * envelope });
            } else if (pass === 1) {
              flame(x, spacing * 1.15 * girth, full * 0.75, sway * 1.2);
            } else {
              flame(x, spacing * 0.9 * girth, full * 0.52, sway * 0.5);
            }
          }
        }

        // Sparks: a few drift up all the time, a shower on each beat.
        const sparks = sparksRef.current;
        const spawn = (n: number) => {
          for (let k = 0; k < n && sparks.length < 90; k++) {
            const src = tops[Math.floor(Math.random() * tops.length)];
            if (!src || src.lvl < 0.15) continue;
            sparks.push({
              x: src.x + (Math.random() - 0.5) * spacing,
              y: src.y + Math.random() * 6,
              vx: (Math.random() - 0.5) * 0.7,
              vy: -(0.5 + Math.random() * 0.9 + src.lvl * 0.7),
              life: 1,
              decay: 0.01 + Math.random() * 0.014,
              r: 0.8 + Math.random() * 1.2,
              phase: Math.random() * 6.28,
            });
          }
        };
        if (Math.random() < 0.3 + avg * 0.5) spawn(1);
        if (isBeat) spawn(6 + Math.round(avg * 10));
        for (let k = sparks.length - 1; k >= 0; k--) {
          const s = sparks[k];
          s.x += s.vx + Math.sin(t * 4 + s.phase) * 0.35;
          s.y += s.vy;
          s.vy *= 0.993;
          s.life -= s.decay;
          if (s.life <= 0 || s.y < 2) { sparks.splice(k, 1); continue; }
          // Fade out before the top edge, so no spark is cut off.
          const edge = Math.min(1, s.y / (ch * 0.3));
          ctx.fillStyle = `rgba(255, ${Math.round(150 + 90 * s.life)}, ${Math.round(60 * s.life)}, ${(s.life * edge).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';

        // The log pile: a long log behind, two crossed in front, each with glowing embers in its cracks.
        const ember = Math.min(0.95, 0.4 + avg * 0.55);
        const drawLog = (cx: number, cy: number, len: number, angle: number, phase: number) => {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(angle);
          const bark = ctx.createLinearGradient(0, -logH / 2, 0, logH / 2);
          bark.addColorStop(0, '#80502f');
          bark.addColorStop(0.45, '#4a2814');
          bark.addColorStop(1, '#1c0d07');
          ctx.fillStyle = bark;
          ctx.beginPath();
          ctx.roundRect(-len / 2, -logH / 2, len, logH, logH / 2);
          ctx.fill();
          // Bark grain.
          ctx.strokeStyle = 'rgba(20, 8, 4, 0.55)';
          ctx.lineWidth = 1;
          for (let g = -1; g <= 1; g += 2) {
            ctx.beginPath();
            ctx.moveTo(-len * 0.4, g * logH * 0.12);
            ctx.lineTo(len * 0.3, g * logH * 0.18);
            ctx.stroke();
          }
          // Glowing ember seams along the top.
          const e = ember * (0.8 + 0.2 * Math.sin(t * 2.4 + phase));
          ctx.strokeStyle = `rgba(255, ${Math.round(120 + avg * 80)}, 40, ${e.toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2, logH * 0.13);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-len * 0.32, -logH * 0.3);
          ctx.quadraticCurveTo(-len * 0.1, -logH * 0.42, len * 0.05, -logH * 0.28);
          ctx.moveTo(len * 0.12, -logH * 0.34);
          ctx.quadraticCurveTo(len * 0.25, -logH * 0.44, len * 0.34, -logH * 0.26);
          ctx.stroke();
          // Cut end, with growth rings.
          const endX = len / 2 - logH * 0.28;
          ctx.fillStyle = '#8a5a36';
          ctx.beginPath();
          ctx.ellipse(endX, 0, logH * 0.3, logH * 0.47, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(60, 30, 15, 0.75)';
          ctx.beginPath();
          ctx.ellipse(endX, 0, logH * 0.16, logH * 0.26, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        };
        // Back log high in the pile, two front logs crossing over each other in the middle.
        drawLog(cw / 2, ch - logH * 1.15, fireW * 0.66, 0, 0);
        drawLog(cw / 2 - fireW * 0.15, ch - logH * 0.62, fireW * 0.44, -0.14, 2.1);
        drawLog(cw / 2 + fireW * 0.15, ch - logH * 0.62, fireW * 0.44, Math.PI + 0.14, 4.2);
        // Glowing coals along the hearth under the logs.
        const coals = ctx.createRadialGradient(cw / 2, ch, 0, cw / 2, ch, fireW * 0.5);
        coals.addColorStop(0, `rgba(255, 150, 50, ${(0.45 + avg * 0.4).toFixed(3)})`);
        coals.addColorStop(1, 'rgba(255, 80, 20, 0)');
        ctx.fillStyle = coals;
        ctx.fillRect(left - fireW * 0.1, ch - logH * 0.45, fireW * 1.2, logH * 0.45);
        ctx.restore();
      } else if (waveMode === 'snowman') {
        // A row of finished snowmen (buttons, twig arms, scarf, coal eyes, carrot nose) that grow
        // taller as the music gets louder and shrink back gently; the hat drops on at the peaks.
        // Growth is eased and slow, so nothing ever moves fast.
        ctx.save();
        ctx.setTransform(w / cw, 0, 0, h / ch, 0, 0);
        const groundY = ch - Math.max(5, ch * 0.07);
        // Full size (with hat) stands about 85% of the box's height.
        const r1 = Math.min(ch * 0.2, 32);
        const count = Math.max(5, Math.min(16, Math.floor(cw / (r1 * 3.1))));
        const spacing = cw / count;
        const raw = getRowLevels(count);
        if (snowmenRef.current.length !== count) snowmenRef.current = new Array(count).fill(0);
        const built = snowmenRef.current;
        const dt = 0.016;
        const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
        const stage = (v: number, from: number, to: number) => {
          const x = clamp01((v - from) / (to - from));
          return 1 - (1 - x) * (1 - x); // ease out: settles softly into place
        };

        // Snowy ground along the bottom.
        const ground = ctx.createLinearGradient(0, groundY - 4, 0, ch);
        ground.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        ground.addColorStop(1, 'rgba(200, 220, 240, 0.85)');
        ctx.fillStyle = ground;
        ctx.beginPath();
        ctx.moveTo(0, ch);
        for (let x = 0; x <= cw; x += 8) ctx.lineTo(x, groundY + Math.sin(x * 0.035) * 1.6 + Math.sin(x * 0.011) * 1.4);
        ctx.lineTo(cw, ch);
        ctx.closePath();
        ctx.fill();

        const ball = (x: number, y: number, r: number) => {
          if (r < 0.6) return;
          const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.6, '#eef3fa');
          g.addColorStop(1, '#b8c7da');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        };
        const dot = (x: number, y: number, r: number, color: string) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        };

        // Every snowman has its own personality, fixed by its place in the row so it stays the
        // same all song: scarf colour (neighbours never match) and stripes, hat style, eyes,
        // mouth, cheeks, mittens, buttons, earmuffs, nose length and direction, and a slight lean.
        const SCARVES = ['#d6283f', '#1f9d57', '#2f7de1', '#8e44ad', '#f2a516', '#ff5c9a', '#14a3a0'];
        const COAL = '#1b1f27';

        const hats = getToppers(built);
        for (let i = 0; i < count; i++) {
          // Grow at a steady pace, shrink back more slowly.
          const target = raw[i];
          const step = target > built[i] ? 0.9 * dt : 0.45 * dt;
          built[i] += Math.max(-step, Math.min(step, target - built[i]));
          const b = built[i];

          const rnd = (k: number) => {
            const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
            return v - Math.floor(v);
          };
          const scarf = SCARVES[(i * 3) % SCARVES.length];
          const accent = SCARVES[(i * 3 + 2) % SCARVES.length];
          const striped = rnd(1) < 0.4;
          const hatStyle = (i * 2 + (rnd(2) < 0.5 ? 0 : 1)) % 3; // 0 top hat, 1 bobble hat, 2 Santa hat
          const eyes = Math.floor(rnd(3) * 3); // 0 round, 1 happy, 2 wink
          const cheeks = rnd(4) < 0.5;
          const mittens = rnd(5) < 0.45;
          const candyButtons = rnd(6) < 0.35;
          const earmuffs = rnd(7) < 0.22;
          const noseLen = 0.7 + rnd(8) * 0.45;
          const noseDir = rnd(9) < 0.5 ? 1 : -1;
          const lean = (rnd(10) - 0.5) * 0.12;
          const singing = rnd(11) < 0.25;
          // Each dances at its own easy tempo (about one sway a second) and timing.
          const tempo = 0.9 + rnd(14) * 0.35;
          const phase = rnd(15) * Math.PI * 2;

          const x = spacing * (i + 0.5);
          // Half size when quiet, full size when loud; the hat only at the peaks.
          const size = 0.5 + 0.5 * stage(b, 0, 1);
          const hat = hats[i];
          // The shimmy: body sways side to side from its base with a little hip shift, the head
          // tilts the other way and the arms pump in turn. Gentle when quiet, bigger when loud.
          const groove = 0.25 + 0.75 * b;
          const step2 = t * Math.PI * 2 * tempo + phase;
          const sway = Math.sin(step2) * 0.085 * groove;
          const hips = Math.sin(step2) * r1 * 0.05 * groove;

          const rb = r1 * size;
          const rm = r1 * 0.74 * size;
          const rh = r1 * 0.54 * size;
          // Heights above the ground (drawn leaning from the base, so y grows upward as negative).
          const y1 = -rb * 0.9;
          const y2 = y1 - rb * 0.78 - rm * 0.8;
          const y3 = y2 - rm * 0.8 - rh * 0.82;

          // Soft shadow on the snow.
          ctx.fillStyle = 'rgba(60, 90, 130, 0.18)';
          ctx.beginPath();
          ctx.ellipse(x + rb * 0.15, groundY + 1, rb * 1.05, Math.max(1.5, rb * 0.16), 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.translate(x + hips, groundY);
          ctx.rotate(lean + sway);

          // Twig arms, waving gently when the music peaks; some wear mittens.
          const wave = Math.sin(t * 1.2 + i * 1.3) * 0.12 * hat;
          ctx.strokeStyle = 'rgb(92, 58, 32)';
          ctx.lineWidth = Math.max(1.2, r1 * 0.07);
          ctx.lineCap = 'round';
          for (const side of [-1, 1]) {
            const pump = Math.sin(step2 + (side > 0 ? 0 : Math.PI)) * 0.28 * groove;
            const angle = -0.55 - wave * side - (rnd(12 + side) - 0.5) * 0.3 - pump;
            const sx = side * rm * 0.85;
            const sy = y2 - rm * 0.1;
            const len = rm * 1.25;
            const ex = sx + side * Math.cos(angle) * len;
            const ey = sy + Math.sin(angle) * len;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(ex, ey);
            if (!mittens) {
              ctx.moveTo(sx + (ex - sx) * 0.7, sy + (ey - sy) * 0.7);
              ctx.lineTo(sx + (ex - sx) * 0.7 + side * len * 0.18, sy + (ey - sy) * 0.7 - len * 0.22);
            }
            ctx.stroke();
            if (mittens) {
              dot(ex, ey, Math.max(1.4, rm * 0.17), accent);
              dot(ex - side * rm * 0.1, ey + rm * 0.06, Math.max(0.8, rm * 0.08), accent);
            }
          }

          ball(0, y1, rb);
          ball(0, y2, rm);
          // Buttons: coal, or bright candy buttons.
          const br = Math.max(0.9, rm * 0.09);
          const candy = ['#d6283f', '#1f9d57', '#f2a516'];
          for (let k = -1; k <= 1; k++) dot(0, y2 + k * rm * 0.32, br * (candyButtons ? 1.15 : 1), candyButtons ? candy[(k + 1 + i) % 3] : '#20242c');
          // Everything from the neck up tilts against the body's sway, like a bobblehead.
          ctx.save();
          const neckY = y2 - rm * 0.8;
          ctx.translate(0, neckY);
          ctx.rotate(-sway * 1.9);
          ctx.translate(0, -neckY);
          ball(0, y3, rh);

          // Scarf where the head meets the body, plain or striped, with its tail on either side.
          const bandY = y3 + rh * 0.62;
          const bandH = Math.max(2, rh * 0.3);
          const tailX = noseDir > 0 ? -rh * 0.62 : rh * 0.32;
          ctx.fillStyle = scarf;
          ctx.beginPath();
          ctx.roundRect(-rh * 0.95, bandY, rh * 1.9, bandH, rh * 0.15);
          ctx.fill();
          ctx.beginPath();
          ctx.roundRect(tailX, bandY + rh * 0.08, Math.max(2, rh * 0.3), rh * 0.85, rh * 0.12);
          ctx.fill();
          if (striped) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
            for (let k = -2; k <= 2; k++) ctx.fillRect(k * rh * 0.36 - rh * 0.05, bandY, rh * 0.1, bandH);
            for (let k = 1; k <= 2; k++) ctx.fillRect(tailX, bandY + rh * 0.08 + k * rh * 0.26, Math.max(2, rh * 0.3), rh * 0.08);
          }

          // Eyes: round coal, happy arcs, or a wink.
          const eyeY = y3 - rh * 0.18;
          const er = Math.max(0.9, rh * 0.11);
          const eyeShift = -noseDir * rh * 0.05;
          const arcEye = (ex: number) => {
            ctx.strokeStyle = COAL;
            ctx.lineWidth = Math.max(0.9, rh * 0.09);
            ctx.beginPath();
            ctx.arc(ex, eyeY + er * 0.6, er * 1.2, Math.PI * 1.15, Math.PI * 1.85);
            ctx.stroke();
          };
          const leftEye = eyeShift - rh * 0.3;
          const rightEye = eyeShift + rh * 0.24;
          if (eyes === 1) { arcEye(leftEye); arcEye(rightEye); }
          else if (eyes === 2) { dot(leftEye, eyeY, er, COAL); arcEye(rightEye); }
          else { dot(leftEye, eyeY, er, COAL); dot(rightEye, eyeY, er, COAL); }

          if (cheeks) {
            dot(eyeShift - rh * 0.48, y3 + rh * 0.12, rh * 0.14, 'rgba(255, 120, 140, 0.45)');
            dot(eyeShift + rh * 0.44, y3 + rh * 0.12, rh * 0.14, 'rgba(255, 120, 140, 0.45)');
          }

          // Carrot nose, its own length, pointing left or right.
          ctx.fillStyle = '#ff8a2a';
          ctx.beginPath();
          ctx.moveTo(-noseDir * rh * 0.02, y3 - rh * 0.02);
          ctx.lineTo(noseDir * rh * noseLen, y3 + rh * 0.1);
          ctx.lineTo(-noseDir * rh * 0.02, y3 + rh * 0.2);
          ctx.closePath();
          ctx.fill();

          // Mouth: a coal smile, or (for the singers) an "o" that opens a little with the music.
          if (singing) {
            ctx.fillStyle = COAL;
            ctx.beginPath();
            ctx.ellipse(eyeShift, y3 + rh * 0.42, rh * 0.11, rh * (0.07 + 0.09 * b), 0, 0, Math.PI * 2);
            ctx.fill();
          } else {
            for (let k = -2; k <= 2; k++) {
              dot(eyeShift + k * rh * 0.17, y3 + rh * 0.42 - Math.abs(k) * rh * 0.05, Math.max(0.6, rh * 0.06), COAL);
            }
          }

          // Earmuffs for the chilly ones, slipping off as a hat arrives.
          if (earmuffs && hat < 0.98) {
            ctx.globalAlpha = 1 - hat;
            ctx.strokeStyle = '#3a3f4a';
            ctx.lineWidth = Math.max(1, rh * 0.12);
            ctx.beginPath();
            ctx.arc(0, y3, rh * 1.02, Math.PI * 1.08, Math.PI * 1.92);
            ctx.stroke();
            dot(-rh * 0.98, y3 - rh * 0.08, rh * 0.28, accent);
            dot(rh * 0.98, y3 - rh * 0.08, rh * 0.28, accent);
            ctx.globalAlpha = 1;
          }

          // The hat drops on when the music peaks.
          if (hat > 0.02) {
            // Drops on from above; when it comes off it just fades where it sits.
            const top = y3 - rh * 0.72 - (toppersRef.current[i]?.on ? (1 - hat) * ch * 0.18 : 0);
            ctx.globalAlpha = hat;
            if (hatStyle === 0) {
              // Top hat with a band in the scarf's colour.
              ctx.fillStyle = '#1d222b';
              ctx.beginPath();
              ctx.roundRect(-rh * 1.0, top - rh * 0.16, rh * 2.0, rh * 0.24, rh * 0.1);
              ctx.fill();
              ctx.beginPath();
              ctx.roundRect(-rh * 0.62, top - rh * 1.05, rh * 1.24, rh * 0.95, rh * 0.08);
              ctx.fill();
              ctx.fillStyle = scarf;
              ctx.fillRect(-rh * 0.62, top - rh * 0.36, rh * 1.24, rh * 0.2);
            } else if (hatStyle === 1) {
              // Bobble hat in a contrasting colour, white trim and pompom.
              ctx.fillStyle = accent;
              ctx.beginPath();
              ctx.ellipse(0, top, rh * 0.9, rh * 0.72, 0, Math.PI, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.roundRect(-rh * 0.95, top - rh * 0.12, rh * 1.9, rh * 0.26, rh * 0.12);
              ctx.fill();
              dot(0, top - rh * 0.78, rh * 0.24, '#ffffff');
            } else {
              // Santa hat, flopping over to one side.
              const flop = -noseDir;
              ctx.fillStyle = '#d6283f';
              ctx.beginPath();
              ctx.moveTo(-rh * 0.85, top);
              ctx.quadraticCurveTo(-rh * 0.3, top - rh * 1.25, flop * rh * 1.05, top - rh * 0.55);
              ctx.quadraticCurveTo(rh * 0.25, top - rh * 0.75, rh * 0.85, top);
              ctx.closePath();
              ctx.fill();
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.roundRect(-rh * 0.95, top - rh * 0.14, rh * 1.9, rh * 0.3, rh * 0.14);
              ctx.fill();
              dot(flop * rh * 1.05, top - rh * 0.55, rh * 0.22, '#ffffff');
            }
            ctx.globalAlpha = 1;
          }
          ctx.restore(); // head
          ctx.restore(); // snowman
        }
        ctx.restore();
      } else if (waveMode === 'presents') {
        // Stacks of presents, large to small, that grow taller as the music gets louder and
        // shrink back gently. Each present is wrapped differently, the tower wobbles a little
        // (more toward the top), and the bow lands on top at the peaks.
        ctx.save();
        ctx.setTransform(w / cw, 0, 0, h / ch, 0, 0);
        const groundY = ch - Math.max(5, ch * 0.07);
        // A full stack (three presents, lids and bow) stands about 2.4 base-widths tall: keep it inside the box.
        const w0 = Math.min(ch * 0.33, 56);
        const count = Math.max(4, Math.min(14, Math.floor(cw / (w0 * 1.45))));
        const spacing = cw / count;
        const raw = getRowLevels(count);
        if (presentsRef.current.length !== count) presentsRef.current = new Array(count).fill(0);
        const heights = presentsRef.current;
        const dt = 0.016;
        const ease = (v: number, from: number, to: number) => {
          const x = Math.max(0, Math.min(1, (v - from) / (to - from)));
          return 1 - (1 - x) * (1 - x);
        };

        // Snowy ground along the bottom.
        const ground = ctx.createLinearGradient(0, groundY - 4, 0, ch);
        ground.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        ground.addColorStop(1, 'rgba(200, 220, 240, 0.85)');
        ctx.fillStyle = ground;
        ctx.beginPath();
        ctx.moveTo(0, ch);
        for (let x = 0; x <= cw; x += 8) ctx.lineTo(x, groundY + Math.sin(x * 0.035) * 1.6 + Math.sin(x * 0.011) * 1.4);
        ctx.lineTo(cw, ch);
        ctx.closePath();
        ctx.fill();

        const WRAPS = ['#d6283f', '#1f9d57', '#2f7de1', '#8e44ad', '#f2a516', '#ff5c9a', '#14a3a0', '#f3ede2'];
        const RIBBONS = ['#ffd76a', '#ffffff', '#d6283f', '#1f9d57', '#c0c8d6'];

        // One present, drawn upward from the middle of its base at (0, 0).
        const drawPresent = (bw: number, bh: number, wrap: string, ribbon: string, pattern: number) => {
          const x0 = -bw / 2;
          const y0 = -bh;
          ctx.fillStyle = wrap;
          ctx.fillRect(x0, y0, bw, bh);
          // Wrapping-paper pattern, kept inside the box.
          ctx.save();
          ctx.beginPath();
          ctx.rect(x0, y0, bw, bh);
          ctx.clip();
          const ink = wrap === '#f3ede2' ? 'rgba(214, 40, 63, 0.55)' : 'rgba(255, 255, 255, 0.32)';
          ctx.fillStyle = ink;
          ctx.strokeStyle = ink;
          if (pattern === 1) {
            // Diagonal stripes.
            ctx.lineWidth = Math.max(1.5, bw * 0.07);
            ctx.beginPath();
            for (let s = -bh; s < bw; s += bw * 0.22) { ctx.moveTo(x0 + s, y0 + bh); ctx.lineTo(x0 + s + bh, y0); }
            ctx.stroke();
          } else if (pattern === 2) {
            // Polka dots.
            const gap = Math.max(5, bw * 0.2);
            for (let yy = y0 + gap * 0.5, row = 0; yy < 0; yy += gap * 0.8, row++) {
              for (let xx = x0 + (row % 2 ? gap * 0.5 : 0) + gap * 0.25; xx < x0 + bw; xx += gap) {
                ctx.beginPath();
                ctx.arc(xx, yy, Math.max(0.9, bw * 0.035), 0, Math.PI * 2);
                ctx.fill();
              }
            }
          } else if (pattern === 3) {
            // Candy stripes.
            const sw = Math.max(2, bw * 0.1);
            for (let xx = x0 + sw * 0.5; xx < x0 + bw; xx += sw * 2) ctx.fillRect(xx, y0, sw, bh);
          }
          // Soft shading: lit from the left.
          const shade = ctx.createLinearGradient(x0, 0, x0 + bw, 0);
          shade.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
          shade.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
          shade.addColorStop(1, 'rgba(0, 0, 0, 0.2)');
          ctx.fillStyle = shade;
          ctx.fillRect(x0, y0, bw, bh);
          ctx.restore();
          // Ribbon down the front.
          ctx.fillStyle = ribbon;
          ctx.fillRect(-bw * 0.07, y0, bw * 0.14, bh);
          // Lid, a touch wider than the box, with the ribbon across it.
          const lidH = Math.max(2.5, bh * 0.2);
          ctx.fillStyle = wrap;
          ctx.fillRect(x0 - bw * 0.04, y0 - lidH * 0.15, bw * 1.08, lidH);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
          ctx.fillRect(x0 - bw * 0.04, y0 - lidH * 0.15, bw * 1.08, lidH * 0.35);
          ctx.fillStyle = ribbon;
          ctx.fillRect(-bw * 0.07, y0 - lidH * 0.15, bw * 0.14, lidH);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
          ctx.fillRect(x0, y0 - lidH * 0.15 + lidH, bw, Math.max(1, lidH * 0.18));
        };

        const drawBow = (y: number, s: number, color: string) => {
          ctx.fillStyle = color;
          // Two loops and two tails around a knot.
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.ellipse(side * s * 0.5, y - s * 0.3, s * 0.55, s * 0.3, side * -0.45, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(side * s * 0.08, y);
            ctx.lineTo(side * s * 0.5, y + s * 0.55);
            ctx.lineTo(side * s * 0.25, y + s * 0.5);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.ellipse(side * s * 0.45, y - s * 0.3, s * 0.25, s * 0.13, side * -0.45, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(0, y - s * 0.12, s * 0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.beginPath();
          ctx.arc(-s * 0.06, y - s * 0.18, s * 0.07, 0, Math.PI * 2);
          ctx.fill();
        };

        const bows = getToppers(heights);
        for (let i = 0; i < count; i++) {
          // Grow at a steady pace, shrink back more slowly.
          const target = raw[i];
          const step = target > heights[i] ? 0.9 * dt : 0.45 * dt;
          heights[i] += Math.max(-step, Math.min(step, target - heights[i]));
          const b = heights[i];
          // The stack builds present by present: one when quiet, a second as the music lifts, a
          // third when it's loud. Each settles in gently and stays at least 2 s, and the upper
          // present always leaves before the one under it.
          const size = 0.85 + 0.15 * ease(b, 0, 1);
          if (layersRef.current.length !== count) {
            layersRef.current = Array.from({ length: count }, () => [0, 1].map(() => ({ on: false, v: 0, held: 0 })));
          }
          const [second, third] = layersRef.current[i];
          if (!second.on && b > 0.33) { second.on = true; second.held = 0; }
          else if (second.on && !third.on && third.v === 0 && second.held > 2 && b < 0.15) second.on = false;
          if (!third.on && b > 0.66 && second.v > 0.9) { third.on = true; third.held = 0; }
          else if (third.on && third.held > 2 && b < 0.4) third.on = false;
          for (const layer of [second, third]) {
            if (layer.on) layer.held += dt;
            layer.v = layer.on ? Math.min(1, layer.v + 1.4 * dt) : Math.max(0, layer.v - 1.0 * dt);
          }
          const landed = [1, second.v, third.v];
          const arriving = [true, second.on, third.on];
          // The bow only goes on a finished three-present stack.
          const bow = Math.min(bows[i], third.v);

          const rnd = (k: number) => {
            const v = Math.sin((i + 1) * 15.731 + k * 61.917) * 43758.5453;
            return v - Math.floor(v);
          };
          // Slow, gentle wobble (one sway every 2.5-3.5 s), each stack at its own tempo; the top sways the most.
          const tempo = 0.28 + rnd(20) * 0.12;
          const wob = Math.sin(t * Math.PI * 2 * tempo + rnd(21) * 6.28) * 0.022 * (0.3 + 0.7 * b);

          const x = spacing * (i + 0.5);
          const baseW = w0 * size * (0.92 + rnd(1) * 0.1);

          // Shadow on the snow.
          ctx.fillStyle = 'rgba(60, 90, 130, 0.2)';
          ctx.beginPath();
          ctx.ellipse(x + baseW * 0.08, groundY + 1, baseW * 0.62, Math.max(1.5, baseW * 0.07), 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.translate(x, groundY);
          let bw = baseW;
          let lastRibbon = RIBBONS[0];
          for (let k = 0; k < 3; k++) {
            if (landed[k] <= 0.01) break;
            const wrapIdx = (i * 3 + k * 5 + Math.floor(rnd(2 + k) * 2)) % WRAPS.length;
            const wrap = WRAPS[wrapIdx];
            let ribbon = RIBBONS[Math.floor(rnd(5 + k) * RIBBONS.length)];
            if (ribbon === wrap || (wrap === '#f3ede2' && ribbon === '#ffffff')) ribbon = '#ffd76a';
            if (wrap === '#f2a516' && ribbon === '#ffd76a') ribbon = '#d6283f';
            const pattern = Math.floor(rnd(8 + k) * 4);
            const bh = bw * (0.62 + rnd(11 + k) * 0.28);
            // Each present sits a little off-centre and askew, like a real pile.
            ctx.rotate(wob * (1 + k * 0.8) + (rnd(14 + k) - 0.5) * 0.08);
            ctx.translate((rnd(17 + k) - 0.5) * bw * 0.12, 0);
            if (landed[k] < 1) {
              // Arriving: settles in from above, fading in as it comes down. Leaving: fades out in place.
              const fall = 1 - (1 - landed[k]) * (1 - landed[k]);
              ctx.save();
              if (arriving[k]) ctx.translate(0, -(1 - fall) * ch * 0.25);
              ctx.globalAlpha = arriving[k] ? Math.min(1, landed[k] * 2.5) : landed[k];
              drawPresent(bw, bh, wrap, ribbon, pattern);
              ctx.restore();
            } else {
              drawPresent(bw, bh, wrap, ribbon, pattern);
            }
            lastRibbon = ribbon;
            ctx.translate(0, -bh - Math.max(2.5, bh * 0.2) * 0.85);
            bw *= 0.74 + rnd(23 + k) * 0.06;
          }
          // The bow lands on top when the music peaks.
          if (bow > 0.02) {
            ctx.globalAlpha = bow;
            // bw is now the next (unused) size down, so scale up from it: about the top present's width.
            const s = bw * 1.15;
            // Sits right on the lid: the knot overlaps the top present, the loops spread over its edge.
            drawBow(s * 0.28 - (toppersRef.current[i]?.on ? (1 - bow) * ch * 0.2 : 0), s, lastRibbon === '#ffffff' || lastRibbon === '#c0c8d6' ? '#d6283f' : lastRibbon);
            ctx.globalAlpha = 1;
          }
          ctx.restore();
        }
        ctx.restore();
      } else if (waveMode === 'dots') {
        const cell = 16, dotR = 4.2;
        const cols = Math.max(8, Math.floor(w / cell));
        const rows = Math.max(4, Math.floor(h / cell));
        const levels = getLevels(cols);
        const xPad = (w - cols * cell) / 2 + cell / 2;
        const bulbs = isHolidayActive() ? ['255,59,79', '61,220,132', '255,209,102', '79,179,255', '255,138,61'] : null;
        for (let c = 0; c < cols; c++) {
          const lit = Math.round(levels[c] * rows);
          for (let r = 0; r < rows; r++) {
            const x = xPad + c * cell;
            const y = h - cell / 2 - r * cell;
            const isLit = r < lit;
            const isPeak = isLit && r === lit - 1;
            ctx.beginPath();
            ctx.arc(x, y, dotR, 0, Math.PI * 2);
            const bulb = bulbs ? bulbs[c % bulbs.length] : null;
            ctx.fillStyle = isPeak
              ? (bulb ? 'rgba(255,250,230,0.98)' : `rgba(${sceneRGB.c}, 0.95)`)
              : isLit
                ? `rgba(${bulb ?? sceneRGB.b}, ${(0.4 + 0.5 * (r / rows)).toFixed(2)})`
                : 'rgba(255,255,255,0.05)';
            ctx.fill();
          }
        }
      } else if (waveMode === 'ribbon') {
        const N = 72;
        const levels = getLevels(N);
        const mid = h / 2;
        const xs: number[] = [], ys: number[] = [];
        for (let i = 0; i < N; i++) {
          xs.push((w / (N - 1)) * i);
          ys.push(Math.max(2.5, levels[i] * mid * 0.94));
        }
        const trace = (sign: number) => {
          ctx.moveTo(xs[0], mid - sign * ys[0]);
          for (let i = 1; i < N - 1; i++) {
            const xc = (xs[i] + xs[i + 1]) / 2;
            const yc = mid - sign * ((ys[i] + ys[i + 1]) / 2);
            ctx.quadraticCurveTo(xs[i], mid - sign * ys[i], xc, yc);
          }
          ctx.lineTo(xs[N - 1], mid - sign * ys[N - 1]);
        };
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, `rgba(${sceneRGB.a}, 0.30)`);
        grad.addColorStop(0.5, `rgba(${sceneRGB.b}, 0.34)`);
        grad.addColorStop(1, `rgba(${sceneRGB.c}, 0.30)`);
        ctx.beginPath();
        trace(1);
        for (let i = N - 1; i >= 0; i--) ctx.lineTo(xs[i], mid + ys[i]);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.shadowBlur = 14;
        ctx.shadowColor = `rgba(${sceneRGB.a}, 0.8)`;
        ctx.strokeStyle = `rgba(${sceneRGB.a}, 0.9)`;
        ctx.beginPath(); trace(1); ctx.stroke();
        ctx.shadowColor = `rgba(${sceneRGB.b}, 0.8)`;
        ctx.strokeStyle = `rgba(${sceneRGB.b}, 0.9)`;
        ctx.beginPath(); trace(-1); ctx.stroke();
        ctx.shadowBlur = 0;
      }
    }
  };

  useEffect(() => {
    setClockNow(Date.now());
    if (!gameState?.started || (!gameState.nowPlaying && typeof gameState.autoStartAt !== 'number')) return;

    const interval = window.setInterval(() => setClockNow(Date.now()), 250);
    return () => clearInterval(interval);
  }, [gameState?.sessionId, gameState?.started, gameState?.nowPlaying, gameState?.trackStartedAt, gameState?.nextTrackAt, gameState?.autoStartAt, gameState?.autoCallerEnabled]);

  const syncSongProgress = (audio: HTMLAudioElement, animate: boolean) => {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;

    const currentTime = Math.min(audio.duration, Math.max(0, audio.currentTime));
    const remainingMs = Math.max(0, (audio.duration - currentTime) * 1000);
    setSongRemaining(Math.ceil(remainingMs / 1000));
    audioAnimationRunRef.current += 1;
    setSongProgressAnimation({
      key: `${gameState?.sessionId ?? 'session'}-${gameState?.nowPlaying ?? 'track'}-${audioAnimationRunRef.current}`,
      initialProgress: currentTime / audio.duration,
      remainingMs: animate ? remainingMs : 0,
    });
  };

  const themes = getStagePalettes(holiday);

  const HOOK_PROMPTS = [
    'Listen closely to the hook and find this song on your board.',
    'Catch the hook, scan your board, and dab that square.',
    'Know it the second it drops? Mark it on your card.',
    'Lock into the melody and hunt it down on your board.',
    'This one on your board? Ears up — find the match.',
    'Trust your gut. Spot this track and claim the square.',
    'One line in and you know it? Get to marking.',
    'Feel that hook? Sweep your board and tag it.',
    'Name that tune in your head, then find it on your grid.',
    'If it\u2019s on your board, don\u2019t sleep — mark it now.',
  ];

  useEffect(() => { setFrostLevel(0); }, [gameState?.nowPlaying, gameState?.sessionId]);
  useEffect(() => {
    if (songRemaining > 10) setFrostLevel(0);
    else if (songRemaining > 0) setFrostLevel(Math.min(1, (11 - songRemaining) / 10));
    // At 0 the song has finished: the frost stays until the next song starts.
  }, [songRemaining]);

  const theme = themes[themeIndex] || themes[0];
  const sceneNames = holiday ? HOLIDAY_SCENE_NAMES : CLASSIC_SCENE_NAMES;
  const sceneName = sceneNames[sceneIndex] || sceneNames[0];

  useEffect(() => {
    if (!encouragement?.isClaim || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (holiday && encouragement.isWinner) return fireHolidayBingoConfetti();

    const colors = [theme.a, theme.b, theme.c, '#ffffff'];
    const confettiShapes = holiday ? { shapes: ['star', 'circle'] as confetti.Shape[] } : {};
    const timers: number[] = [];
    const fireSideCannons = () => {
      confetti({ particleCount: encouragement.isWinner ? 110 : 60, angle: 58, spread: 72, startVelocity: 58, origin: { x: 0.08, y: 0.72 }, colors, ...confettiShapes });
      confetti({ particleCount: encouragement.isWinner ? 110 : 60, angle: 122, spread: 72, startVelocity: 58, origin: { x: 0.92, y: 0.72 }, colors, ...confettiShapes });
    };

    fireSideCannons();
    if (encouragement.isWinner) {
      confetti({ particleCount: 180, spread: 118, startVelocity: 52, scalar: 1.15, origin: { x: 0.5, y: 0.42 }, colors, ...confettiShapes });
      timers.push(window.setTimeout(fireSideCannons, 900));
      timers.push(window.setTimeout(() => {
        confetti({ particleCount: 120, spread: 140, startVelocity: 42, scalar: 1.05, origin: { x: 0.5, y: 0.28 }, colors, ...confettiShapes });
      }, 1800));
    }

    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [encouragement?.isClaim, encouragement?.isWinner, encouragement?.title, themeIndex]);

  const sceneParticles = Array.from({ length: 30 }, (_, i) => ({
    left: 4 + ((i * 29) % 92),
    top: 8 + ((i * 41) % 82),
    size: 3 + ((i * 7) % 8),
    duration: 7 + ((i * 5) % 12),
    delay: -((i * 0.73) % 10),
    color: i % 3 === 0 ? theme.a : i % 3 === 1 ? theme.b : theme.c,
  }));
  const danceStars = Array.from({ length: 26 }, (_, i) => ({
    left: 5 + ((i * 37) % 90),
    top: 45 + ((i * 19) % 48),
    delay: -((i * 0.31) % 3),
    size: 2 + (i % 4),
  }));
  const orbitLights = Array.from({ length: 6 }, (_, i) => i);

  return (
    <div
      className={`music-bingo-stage ${holiday && encouragement?.isWinner ? 'holiday-globe-shake' : ''} w-screen h-screen overflow-hidden bg-[var(--c-04050d)] text-[#f7f8ff] font-sans relative selection:bg-[var(--c-ff4fd8)]`}
      style={{
        '--scene-a': theme.a,
        '--scene-b': theme.b,
        '--scene-c': theme.c,
        '--scene-a-rgb': theme.ar,
        '--scene-b-rgb': theme.br,
        '--scene-c-rgb': theme.cr,
        '--bass-scale': 1,
        '--bass-glow': 0.3,
        '--bass-light': 0.55,
        // Each holiday scene gets its own deep Christmas colour; the waiting screen stays evergreen.
        ...(holiday && gameState?.started ? getHolidaySceneBackdrop(sceneIndex) : {}),
      } as React.CSSProperties}
    >
      <style>{`
        @keyframes mbAmbientDrift {
          0% { transform: scale(1.08) translate3d(-1.5%, -1%, 0) rotate(-1deg); }
          50% { transform: scale(1.14) translate3d(1.8%, 1%, 0) rotate(1.5deg); }
          100% { transform: scale(1.09) translate3d(-0.5%, 2%, 0) rotate(-0.5deg); }
        }
        @keyframes mbSpotlightOne { 0% { transform: rotate(-24deg) translateX(-10vw); } 100% { transform: rotate(24deg) translateX(11vw); } }
        @keyframes mbSpotlightTwo { 0% { transform: rotate(20deg) translateX(8vw); } 100% { transform: rotate(-29deg) translateX(-9vw); } }
        @keyframes mbSpotlightThree { 0% { transform: rotate(-8deg) translateX(-16vw); } 100% { transform: rotate(31deg) translateX(14vw); } }
        @keyframes mbSpotlightFour { 0% { transform: rotate(10deg) translateX(13vw); } 100% { transform: rotate(-34deg) translateX(-12vw); } }
        @keyframes mbGridTravel { 0% { background-position: 0 0, 0 0; } 100% { background-position: 0 72px, 72px 0; } }
        @keyframes mbStarPulse { 0%,100% { opacity: .18; transform: scale(.75); } 45% { opacity: .95; transform: scale(1.8); } }
        @keyframes mbLaserSweep { 0%,100% { opacity: .08; transform: rotate(var(--laser-angle)) scaleY(.8); } 50% { opacity: .72; transform: rotate(calc(var(--laser-angle) + 10deg)) scaleY(1.08); } }
        @keyframes mbParticleFloat { 0% { transform: translate3d(0, 22px, 0) scale(.7); opacity: 0; } 18% { opacity: .75; } 75% { opacity: .38; } 100% { transform: translate3d(14px, -105px, 0) scale(1.35); opacity: 0; } }
        @keyframes mbAuroraOne { 0%,100% { transform: translate3d(-5%, -8%, 0) rotate(-7deg) scaleX(1.05); } 50% { transform: translate3d(8%, 12%, 0) rotate(5deg) scaleX(1.2); } }
        @keyframes mbAuroraTwo { 0%,100% { transform: translate3d(8%, 12%, 0) rotate(7deg) scaleX(1.15); } 50% { transform: translate3d(-9%, -6%, 0) rotate(-5deg) scaleX(.95); } }
        @keyframes mbStarburstSpin { to { transform: translate(-50%, -50%) rotate(360deg); } }
        @keyframes mbOrbit { to { transform: rotate(360deg); } }
        @keyframes mbOrbitReverse { to { transform: rotate(-360deg); } }
        @keyframes mbRingPulse { 0%,100% { transform: scale(.97); opacity: .18; } 50% { transform: scale(1.055); opacity: .72; } }
        @keyframes mbReflectSweep { 0% { transform: translateX(-170%) skewX(-18deg); opacity: 0; } 18% { opacity: .65; } 52%,100% { transform: translateX(230%) skewX(-18deg); opacity: 0; } }
        @keyframes mbTrackBurst { 0% { opacity: .95; transform: scale(.18); } 45% { opacity: .52; } 100% { opacity: 0; transform: scale(2.4); } }
        @keyframes mbVisualizerSweep { 0% { transform: translateX(-120%) skewX(-16deg); } 100% { transform: translateX(520%) skewX(-16deg); } }
        @keyframes mbPanelShimmer { 0%,100% { opacity: .16; transform: translateX(-8%); } 50% { opacity: .34; transform: translateX(8%); } }
        @keyframes mbFloorRush { from { background-position: 0 0, 0 0; } to { background-position: 0 96px, 96px 0; } }
        @keyframes mbBulbChase { 0%,100% { opacity: .3; transform: scale(.82); } 45% { opacity: 1; transform: scale(1.22); } }
        @keyframes mbTrackStamp { 0% { opacity: 0; transform: scale(.35) rotate(-7deg); filter: blur(12px); } 16% { opacity: 1; transform: scale(1.06) rotate(1deg); filter: blur(0); } 76% { opacity: 1; transform: scale(1) rotate(0); } 100% { opacity: 0; transform: scale(1.2); } }
        @keyframes mbReactionHalo { 0%,100% { transform: scale(.7); opacity: .15; } 50% { transform: scale(1.2); opacity: .55; } }
        @keyframes mbCountdownBar { to { transform: scaleX(1); } }
        @keyframes mbCountdownRing { to { stroke-dashoffset: 0; } }
        @keyframes mbNextDropCount { 0% { opacity: 0; transform: scale(.3) rotate(-6deg); filter: blur(10px); } 20% { opacity: 1; transform: scale(1.08) rotate(1deg); filter: blur(0); } 72% { opacity: 1; transform: scale(1); } 100% { opacity: .35; transform: scale(1.18); } }
        @keyframes mbReadyWord { 0% { opacity: 0; transform: translateY(55%) scale(.48) rotate(-5deg); filter: blur(16px); } 62% { opacity: 1; transform: translateY(-4%) scale(1.08) rotate(1deg); filter: blur(0); } 100% { opacity: 1; transform: translateY(0) scale(1) rotate(0); filter: blur(0); } }
        @keyframes mbReadyGlow { 0%,100% { opacity: .42; transform: scale(.9) rotate(-3deg); } 50% { opacity: .72; transform: scale(1.08) rotate(3deg); } }

        .mb-ambient { animation: mbAmbientDrift 20s ease-in-out infinite alternate; }
        /* Soft-edged by their gradient, not a blur filter, so moving them costs almost nothing. */
        .mb-spotlight { transform-origin: 50% 0%; will-change: transform; opacity: var(--bass-light, .55); }
        .mb-spotlight-one { animation: mbSpotlightOne 9s ease-in-out infinite alternate; }
        .mb-spotlight-two { animation: mbSpotlightTwo 12s ease-in-out infinite alternate; }
        .mb-spotlight-three { animation: mbSpotlightThree 14s ease-in-out infinite alternate; }
        .mb-spotlight-four { animation: mbSpotlightFour 11s ease-in-out infinite alternate; }
        .mb-album-bass { transform: scale(var(--bass-scale, 1)); filter: brightness(calc(.92 + var(--bass-glow, .3))); transition: transform 90ms linear, filter 90ms linear; }
        .mb-ring-pulse { animation: mbRingPulse 2.8s ease-in-out infinite; }
        .mb-reflect-sweep { animation: mbReflectSweep 5.2s ease-in-out infinite; }
        .mb-visualizer-sweep { animation: mbVisualizerSweep 4.7s linear infinite; }
        .mb-dance-floor { animation: mbFloorRush 5s linear infinite; }
        .mb-rig-bulb { animation: mbBulbChase 1.8s ease-in-out infinite; }
        .mb-track-stamp { animation: mbTrackStamp 2.6s cubic-bezier(.16,1,.3,1) forwards; }
        .mb-reaction-halo { animation: mbReactionHalo 1.4s ease-in-out infinite; }

        @media (prefers-reduced-motion: reduce) {
          .music-bingo-stage *, .music-bingo-stage *::before, .music-bingo-stage *::after {
            animation-duration: .001ms !important;
            animation-iteration-count: 1 !important;
            scroll-behavior: auto !important;
            transition-duration: .001ms !important;
          }
          .mb-album-bass { transform: none !important; filter: none !important; }
        }
      `}</style>

      {/* Theme-colored ambient background that slowly drifts and responds to bass */}
      <div
        className="mb-ambient fixed -inset-[8%] z-0 pointer-events-none"
        style={{
          background: `radial-gradient(ellipse at 16% 20%, rgba(${theme.ar}, .30) 0%, transparent 39%), radial-gradient(ellipse at 84% 12%, rgba(${theme.br}, .27) 0%, transparent 38%), radial-gradient(ellipse at 52% 94%, rgba(${theme.cr}, .22) 0%, transparent 46%), linear-gradient(140deg, var(--c-04050d), var(--c-0a0b1e) 45%, var(--c-15102e) 72%, var(--c-081426))`,
          filter: 'brightness(var(--bass-light, .7)) saturate(1.15)',
        }}
      />
      <div className="fixed inset-0 z-[1] bg-[radial-gradient(ellipse_at_center,transparent_34%,rgba(0,0,0,0.72)_100%)] pointer-events-none" />

      {/* Four independent, theme-colored moving spotlights */}
      <div className="fixed inset-0 z-[2] pointer-events-none overflow-hidden">
        <div className="mb-spotlight mb-spotlight-one absolute -top-[22%] left-[7%] w-[12vw] min-w-[110px] h-[155vh]" style={{ background: `radial-gradient(ellipse 50% 100% at 50% 0%, rgba(${theme.ar}, .42), transparent 76%)` }} />
        <div className="mb-spotlight mb-spotlight-two absolute -top-[22%] right-[7%] w-[12vw] min-w-[110px] h-[155vh]" style={{ background: `radial-gradient(ellipse 50% 100% at 50% 0%, rgba(${theme.br}, .42), transparent 76%)` }} />
        <div className="mb-spotlight mb-spotlight-three absolute -top-[24%] left-[37%] w-[10vw] min-w-[90px] h-[150vh]" style={{ background: `radial-gradient(ellipse 50% 100% at 50% 0%, rgba(${theme.cr}, .30), transparent 72%)` }} />
        <div className="mb-spotlight mb-spotlight-four absolute -top-[24%] right-[35%] w-[10vw] min-w-[90px] h-[150vh]" style={{ background: `radial-gradient(ellipse 50% 100% at 50% 0%, rgba(${theme.ar}, .26), transparent 72%)` }} />
      </div>

      {/* Venue light rig and a low, receding dance floor add depth without competing with the content. */}
      {/* During a game the snow falls in front of the panel instead; snow moving behind its
          frosted glass made the browser re-blur most of the screen every frame. */}
      {holiday && <HolidayBackdrop lights={false} snow={!gameState?.started} />}
      {/* Snow in front of the game panel, whose frosted glass blurs away the background snow. */}
      {holiday && gameState?.started && <Snowfall className="z-[12]" flakes={FOREGROUND_FLAKES} />}
      {holiday && gameState?.started && sceneIndex === 4 && <ShootingStars />}
      {/* Santa flies behind the foreground: behind the wreath here, and inside the game panel
          (below) behind its header, album art, song details and equalizer. */}
      {holiday && !gameState?.started && <SleighFlyby />}
      {/* During a game the lights hang from the header's divider line instead (below), where the
          snow resting on the panel's top edge can't hide them. */}
      {holiday ? (!gameState?.started && <StringLights className="z-[40]" />) : (
      <div className="fixed inset-x-[7%] top-0 z-[4] pointer-events-none h-10 flex items-start justify-around border-t-2 border-white/10">
        {Array.from({ length: 9 }).map((_, i) => {
          const color = i % 3 === 0 ? theme.a : i % 3 === 1 ? theme.b : theme.c;
          return (
            <span
              key={i}
              className="mb-rig-bulb mt-1.5 w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full"
              style={{ background: color, boxShadow: `0 0 18px 5px ${color}`, animationDelay: `${i * 0.14}s` }}
            />
          );
        })}
      </div>
      )}
      <div
        className="mb-dance-floor fixed -left-[12%] -right-[12%] -bottom-[52%] z-[3] h-[82%] opacity-25 pointer-events-none"
        style={{
          transform: 'perspective(700px) rotateX(67deg)',
          transformOrigin: 'bottom center',
          backgroundImage: `repeating-linear-gradient(0deg, rgba(${theme.ar}, .34) 0 2px, transparent 2px 96px), repeating-linear-gradient(90deg, rgba(${theme.br}, .30) 0 2px, transparent 2px 96px)`,
          maskImage: 'linear-gradient(to top, black 15%, transparent 88%)',
        }}
      />

      {!gameState?.started && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center bg-transparent overflow-hidden">
          {holiday && <PineTreeline className="!h-[16%] opacity-75" />}
          <div className="w-full max-w-[900px] flex flex-col items-center animate-[fadeIn_0.6s_ease-out] z-10 mt-10">
            {/* Integrated Logo Section */}
            <div className={`relative flex flex-col items-center justify-center w-full mt-16 sm:mt-20 animate-[logoFloat_4s_ease-in-out_infinite] ${holiday ? "mb-28 md:mb-32" : "mb-12"}`}>
              
              {holiday ? (
                <>
                  <Wreath className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[360px] h-[360px] md:w-[540px] md:h-[540px]" />
                  {/* The tree, snowflake and gift sit just above the wreath. */}
                  <div className="absolute left-1/2 -translate-x-1/2 top-[calc(50%-180px-46px)] md:top-[calc(50%-270px-62px)] z-20 flex justify-center items-center gap-4">
                    <NoteIconA className="w-10 h-10 md:w-14 md:h-14 text-[var(--c-33d8ff)] animate-pulse drop-shadow-[0_0_15px_rgba(var(--c-33d8ff-rgb),0.8)]" />
                    <Snowflake className="w-10 h-10 md:w-14 md:h-14 text-white animate-[spin_6s_linear_infinite] drop-shadow-[0_0_15px_rgba(255,255,255,0.8)]" />
                    <NoteIconB className="w-10 h-10 md:w-14 md:h-14 text-[var(--c-ff4fd8)] animate-pulse drop-shadow-[0_0_15px_rgba(var(--c-ff4fd8-rgb),0.8)]" />
                  </div>
                </>
              ) : (
              <>
              {/* Spinning Vinyl Background Element */}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[280px] h-[280px] md:w-[400px] md:h-[400px] rounded-full bg-gradient-to-br from-[var(--c-1a0826)]/80 to-[var(--c-050814)]/80 border-[2px] border-white/10 shadow-[0_0_80px_rgba(var(--c-ff4fd8-rgb),0.3)] z-0 overflow-hidden animate-[spin_8s_linear_infinite] backdrop-blur-md opacity-60">
                <div className="absolute inset-4 rounded-full border border-white/5"></div>
                <div className="absolute inset-10 rounded-full border border-white/5"></div>
                <div className="absolute inset-16 rounded-full border border-white/5"></div>
              </div>
              </>
              )}

              {/* Giant Music Bingo Title */}
              <div className="relative z-20 text-center select-none pt-4">
                {!holiday && (
                <div className="flex justify-center items-center gap-4 mb-2">
                  <NoteIconA className="w-10 h-10 md:w-14 md:h-14 text-[var(--c-33d8ff)] animate-pulse drop-shadow-[0_0_15px_rgba(var(--c-33d8ff-rgb),0.8)]" />
                  <Disc className="w-10 h-10 md:w-14 md:h-14 text-[var(--c-ffd76a)] animate-[spin_3s_linear_infinite] drop-shadow-[0_0_15px_rgba(var(--c-ffd76a-rgb),0.8)]" />
                  <NoteIconB className="w-10 h-10 md:w-14 md:h-14 text-[var(--c-ff4fd8)] animate-pulse drop-shadow-[0_0_15px_rgba(var(--c-ff4fd8-rgb),0.8)]" />
                </div>
                )}
                
                <h1 className="text-[clamp(64px,12vw,140px)] font-black leading-[0.9] tracking-tighter uppercase m-0 flex flex-col items-center drop-shadow-2xl">
                  {holiday && <span className="bg-gradient-to-r from-[var(--c-ff4fd8)] via-[var(--c-ffd76a)] to-[var(--c-33d8ff)] bg-clip-text text-transparent text-[clamp(30px,5.5vw,64px)] tracking-[0.08em] leading-none mb-1 px-5 drop-shadow-[0_0_25px_rgba(var(--c-ffd76a-rgb),0.45)] z-20">HOLIDAY</span>}
                  <span className="bg-gradient-to-r from-white via-[var(--c-33d8ff)] to-white bg-[length:200%_auto] bg-clip-text text-transparent drop-shadow-[0_0_25px_rgba(var(--c-33d8ff-rgb),0.5)] z-20 px-5 animate-[gradientShift_3s_linear_infinite]">MUSIC</span>
                  <span className="bg-gradient-to-r from-[var(--c-ffd76a)] via-[var(--c-ff4fd8)] to-[var(--c-ffd76a)] bg-[length:200%_auto] bg-clip-text text-transparent drop-shadow-[0_0_35px_rgba(var(--c-ff4fd8-rgb),0.6)] z-20 px-5 animate-[gradientShift_3s_linear_infinite_reverse]">BINGO</span>
                </h1>
              </div>
            </div>

            {/* Stage Screen Tag (classic only; the wreath title says it all in holiday mode) */}
            {!holiday && (
            <div className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full border border-[var(--c-ff4fd8)]/40 bg-[var(--c-ff4fd8)]/15 text-[var(--c-ff4fd8)] text-xs md:text-sm font-black tracking-[0.25em] uppercase mb-8 shadow-[0_0_25px_rgba(var(--c-ff4fd8-rgb),0.3)] backdrop-blur-md">
              <BadgeIcon className="w-5 h-5 text-[var(--c-ffd76a)] animate-bounce" />
              The Ultimate Party Game
            </div>
            )}

            <p className="text-white/90 text-xl md:text-3xl leading-relaxed tracking-tight font-bold max-w-2xl m-0 mb-8 drop-shadow-lg text-center">
              {holiday ? 'Grab some cocoa! The next game starts soon.' : 'Waiting for Host to Launch the Next Game...'}
            </p>

            {!holiday && (
            <div className="flex items-center gap-3 px-8 py-3 rounded-full bg-white/10 border border-white/15 text-sm md:text-base text-white/90 font-bold backdrop-blur-md shadow-xl">
              <span className="w-3 h-3 rounded-full bg-[#4ade80] animate-pulse shadow-[0_0_15px_#4ade80]"></span>
              Live Stage Sync Active
            </div>
            )}

          </div>
        </div>
      )}

      {gameState?.started && (
        <div className="absolute inset-0 z-10 p-2 sm:p-4 lg:p-6 transition-all">
          {/* Slightly more solid instead of a live backdrop blur: everything that moves behind a
              blurred panel makes the browser re-blur most of the screen every frame. */}
          {holiday && <SnowCap className="z-30 left-10 right-10 sm:left-16 sm:right-16 top-2 sm:top-4 lg:top-6 -translate-y-[55%]" />}
          <div className="h-full min-h-0 bg-[var(--c-0e1226)]/80 border border-white/10 rounded-3xl lg:rounded-[36px] p-[clamp(12px,2vw,28px)] flex flex-col shadow-2xl relative overflow-hidden isolate">
            {holiday && <FrostCorners level={frostLevel} />}

            {/* Per-track scene personalities. The scene changes every track and the palette every five tracks. */}
            <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
              <div
                className="absolute inset-0 opacity-40"
                style={{ background: `radial-gradient(circle at 26% 38%, rgba(${theme.ar}, var(--bass-glow, .3)), transparent 31%), radial-gradient(circle at 76% 52%, rgba(${theme.br}, .20), transparent 35%)` }}
              />

              {sceneIndex === 0 && (
                <>
                  <div
                    className="absolute -left-[15%] -right-[15%] -bottom-[48%] h-[105%] opacity-55"
                    style={{
                      transform: 'perspective(620px) rotateX(66deg)',
                      transformOrigin: 'bottom center',
                      backgroundImage: `repeating-linear-gradient(0deg, rgba(${theme.ar}, .30) 0 2px, transparent 2px 72px), repeating-linear-gradient(90deg, rgba(${theme.br}, .24) 0 2px, transparent 2px 72px)`,
                      animation: 'mbGridTravel 3.6s linear infinite',
                      maskImage: 'linear-gradient(to top, black 15%, transparent 86%)',
                    }}
                  />
                  {danceStars.map((star, i) => (
                    <span
                      key={i}
                      className="absolute rounded-full"
                      style={{
                        left: `${star.left}%`, top: `${star.top}%`, width: star.size, height: star.size,
                        background: i % 2 ? theme.a : theme.c,
                        boxShadow: `0 0 14px ${i % 2 ? theme.a : theme.c}`,
                        animation: `mbStarPulse ${1.7 + (i % 5) * .24}s ease-in-out ${star.delay}s infinite`,
                      }}
                    />
                  ))}
                </>
              )}

              {/* Classic laser sweep (left out of holiday mode, where moving beams felt busy). */}
              {sceneIndex === 1 && !holiday && (
                <div
                  className="absolute inset-0 overflow-hidden opacity-40"
                  style={{ maskImage: 'radial-gradient(ellipse 62% 70% at 50% 60%, transparent 30%, black 78%)' }}
                >
                  {Array.from({ length: 11 }).map((_, i) => {
                    const angle = -48 + i * 9.5;
                    const rgb = i % 3 === 0 ? theme.ar : i % 3 === 1 ? theme.br : theme.cr;
                    return (
                      <div
                        key={i}
                        className="absolute left-1/2 bottom-[-18%] h-[118%] origin-bottom w-[2px] blur-[1px]"
                        style={{
                          '--laser-angle': `${angle}deg`,
                          background: `linear-gradient(to top, rgba(${rgb}, .55), rgba(${rgb}, .06) 72%, transparent)`,
                          boxShadow: `0 0 10px rgba(${rgb}, .35)`,
                          animation: `mbLaserSweep ${3.2 + (i % 4) * .6}s ease-in-out ${-(i * .23)}s infinite`,
                        } as React.CSSProperties}
                      />
                    );
                  })}
                </div>
              )}

              {sceneIndex === 2 && (
                <div className="absolute inset-0">
                  {sceneParticles.map((particle, i) => holiday ? (
                    <span
                      key={i}
                      className="absolute leading-none"
                      style={{
                        left: `${particle.left}%`, top: `${particle.top}%`,
                        fontSize: particle.size * 3.4,
                        color: particle.color,
                        textShadow: `0 0 ${10 + particle.size * 2}px ${particle.color}`,
                        animation: `mbParticleFloat ${particle.duration}s ease-in-out ${particle.delay}s infinite`,
                      }}
                    >{i % 3 === 0 ? '❄' : '✦'}</span>
                  ) : (
                    <span
                      key={i}
                      className="absolute rounded-full"
                      style={{
                        left: `${particle.left}%`, top: `${particle.top}%`,
                        width: particle.size, height: particle.size,
                        background: particle.color,
                        boxShadow: `0 0 ${10 + particle.size * 2}px ${particle.color}`,
                        animation: `mbParticleFloat ${particle.duration}s ease-in-out ${particle.delay}s infinite`,
                      }}
                    />
                  ))}
                </div>
              )}

              {sceneIndex === 3 && (
                <div className="absolute inset-0 opacity-70 mix-blend-screen">
                  <div className="absolute left-[-12%] top-[10%] w-[125%] h-[22%] rounded-[50%] blur-[38px]" style={{ background: `linear-gradient(90deg, transparent, rgba(${theme.ar}, .52), rgba(${theme.br}, .30), transparent)`, animation: 'mbAuroraOne 11s ease-in-out infinite' }} />
                  <div className="absolute left-[-10%] top-[36%] w-[120%] h-[18%] rounded-[50%] blur-[46px]" style={{ background: `linear-gradient(90deg, transparent, rgba(${theme.cr}, .38), rgba(${theme.ar}, .30), transparent)`, animation: 'mbAuroraTwo 14s ease-in-out infinite' }} />
                  <div className="absolute left-[-15%] top-[62%] w-[130%] h-[16%] rounded-[50%] blur-[54px]" style={{ background: `linear-gradient(90deg, transparent, rgba(${theme.br}, .32), rgba(${theme.cr}, .25), transparent)`, animation: 'mbAuroraOne 17s ease-in-out -6s infinite reverse' }} />
                </div>
              )}

              {sceneIndex === 4 && holiday && <GlowingStar color={theme.c} />}
              {sceneIndex === 4 && (
                <div
                  className="absolute left-1/2 top-1/2 w-[150vmax] h-[150vmax] rounded-full opacity-30 mix-blend-screen"
                  style={{
                    background: `repeating-conic-gradient(from 0deg, rgba(${theme.ar}, .52) 0deg 2deg, transparent 2deg 12deg, rgba(${theme.br}, .34) 12deg 14deg, transparent 14deg 25deg)`,
                    animation: 'mbStarburstSpin 24s linear infinite',
                    maskImage: 'radial-gradient(circle, transparent 0 8%, black 27%, transparent 70%)',
                  }}
                />
              )}

              <div className="absolute -inset-[20%] opacity-20" style={{ background: `linear-gradient(115deg, transparent 36%, rgba(${theme.c}, .30) 49%, transparent 62%)`, animation: 'mbPanelShimmer 9s ease-in-out infinite' }} />
              {holiday && <PineTreeline className="opacity-80" />}
            </div>

            {holiday && <SleighFlyby />}

            {/* Keep the room energized after Start Game while Track 1 is still waiting. */}
            {isPreTrackIntro && (
              <div className="absolute inset-0 z-[95] flex items-center justify-center overflow-hidden bg-[var(--c-030612)]/92 backdrop-blur-xl px-5 text-center">
                <div
                  className="absolute left-1/2 top-1/2 h-[110vmax] w-[110vmax] -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{
                    background: `repeating-conic-gradient(from 0deg, rgba(${theme.ar}, .62) 0deg 2deg, transparent 2deg 12deg, rgba(${theme.br}, .42) 12deg 14deg, transparent 14deg 27deg)`,
                    maskImage: 'radial-gradient(circle, transparent 0 8%, black 25%, transparent 68%)',
                    animation: 'mbReadyGlow 5.5s ease-in-out infinite',
                  }}
                />
                <div className="absolute h-[58vmin] w-[58vmin] rounded-full border-2 border-[var(--scene-c)]/55 shadow-[0_0_110px_32px_rgba(var(--scene-a-rgb),0.42),inset_0_0_90px_rgba(var(--scene-b-rgb),0.36)] mb-ring-pulse" />

                <div className="relative z-10 flex max-w-6xl flex-col items-center">
                  <div className="mb-5 text-[clamp(.8rem,1.8vw,1.35rem)] font-black uppercase tracking-[0.38em] text-[var(--c-ffd76a)] drop-shadow-[0_0_22px_var(--c-ffd76a)]">
                    Game Night Starts Now
                  </div>

                  <div aria-label="Are you ready?" className="flex flex-col items-center text-[clamp(4.2rem,13vw,11rem)] font-black uppercase leading-[0.74] tracking-[-0.07em] text-white">
                    {['ARE…', 'YOU…', 'READY?'].map((word, index) => (
                      <span
                        key={word}
                        aria-hidden="true"
                        className={index === 2 ? 'bg-gradient-to-r from-[var(--c-ffd76a)] via-[var(--c-ff4fd8)] to-[var(--c-33d8ff)] bg-clip-text text-transparent' : ''}
                        style={{
                          animation: `mbReadyWord .9s cubic-bezier(.16,1,.3,1) ${index * 480}ms both`,
                          textShadow: index === 2 ? 'none' : `0 0 24px ${theme.a}, 0 0 65px ${theme.b}`,
                        }}
                      >
                        {word}
                      </span>
                    ))}
                  </div>

                  <div aria-live="polite" className="mt-8 rounded-full border border-white/15 bg-white/10 px-6 py-3 text-[clamp(.78rem,1.7vw,1.2rem)] font-black uppercase tracking-[0.24em] text-white/90 shadow-2xl backdrop-blur-md">
                    {isAutoStartCountdown ? `Track 1 Drops In ${autoStartRemaining}` : 'Track 1 Is Cued Up'}
                  </div>
                  <div className="mt-4 text-[clamp(.72rem,1.35vw,1rem)] font-bold uppercase tracking-[0.22em] text-white/55">
                    Music up • Cards ready
                  </div>
                </div>
              </div>
            )}

            {/* A clear, room-readable track-number splash announces each new song. */}
            {trackBurst && (
              <div key={trackBurst.id} className="absolute inset-0 z-[35] pointer-events-none flex items-center justify-center overflow-hidden">
                <div className="absolute left-1/2 top-1/2 w-[125vmax] h-[125vmax] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-35" style={{ background: `repeating-conic-gradient(from 0deg, rgba(${theme.ar}, .6) 0deg 1.5deg, transparent 1.5deg 10deg, rgba(${theme.cr}, .38) 10deg 11.5deg, transparent 11.5deg 22deg)`, animation: 'mbTrackBurst 2.35s cubic-bezier(.16,1,.3,1) forwards' }} />
                <div className="w-[36vmin] h-[36vmin] rounded-full border-[3px]" style={{ borderColor: theme.c, boxShadow: `0 0 80px 26px rgba(${theme.ar}, .48), inset 0 0 70px rgba(${theme.br}, .42)`, animation: 'mbTrackBurst 2.35s cubic-bezier(.16,1,.3,1) forwards' }} />
                <div className="mb-track-stamp absolute text-[clamp(2.8rem,10vw,8.5rem)] font-black tracking-[-0.06em] text-white whitespace-nowrap" style={{ textShadow: `0 0 18px ${theme.a}, 0 0 48px ${theme.b}, 0 0 90px ${theme.c}` }}>
                  TRACK {trackBurst.number}
                </div>
              </div>
            )}

            {/* A full-screen five-count separates later auto-called songs. */}
            {autoCallerEnabled && !isPreTrackIntro && (isAutoStartCountdown || trackTiming.isInterTrackDelay) && dropCountdown > 0 && (
              <div className="absolute inset-0 z-[90] pointer-events-none flex items-center justify-center overflow-hidden bg-[var(--c-030612)]/94 backdrop-blur-xl">
                <div className="absolute left-1/2 top-1/2 w-[135vmax] h-[135vmax] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-40" style={{ background: `repeating-conic-gradient(from 0deg, rgba(${theme.ar}, .72) 0deg 2deg, transparent 2deg 11deg, rgba(${theme.cr}, .48) 11deg 13deg, transparent 13deg 24deg)`, animation: 'mbTrackBurst 5s cubic-bezier(.16,1,.3,1) forwards' }} />
                <div className="absolute w-[48vmin] h-[48vmin] rounded-full border-[3px] opacity-80" style={{ borderColor: theme.c, boxShadow: `0 0 110px 32px rgba(${theme.ar}, .52), inset 0 0 90px rgba(${theme.br}, .45)`, animation: 'mbRingPulse 1s ease-in-out infinite' }} />
                <div className="relative z-10 flex flex-col items-center text-center px-6">
                  <div className="text-[clamp(1rem,2.4vw,2rem)] font-black tracking-[0.34em] uppercase text-[var(--c-ffd76a)] drop-shadow-[0_0_24px_var(--c-ffd76a)] mb-3 sm:mb-5">
                    {isAutoStartCountdown ? 'Track 1 Drops In' : 'Next Track Drops In'}
                  </div>
                  <div
                    key={dropCountdown}
                    aria-live="assertive"
                    className="text-[clamp(8rem,32vw,24rem)] font-black leading-[0.72] text-white"
                    style={{
                      animation: 'mbNextDropCount .95s cubic-bezier(.16,1,.3,1) forwards',
                      textShadow: `0 0 24px ${theme.a}, 0 0 70px ${theme.b}, 0 0 130px ${theme.c}`,
                    }}
                  >
                    {dropCountdown}
                  </div>
                  <div className="mt-6 text-[clamp(.75rem,1.5vw,1.1rem)] font-bold tracking-[0.24em] uppercase text-white/65">
                    Scan your board • Get ready
                  </div>
                </div>
              </div>
            )}

            {/* Organized stage header */}
            <header className="relative z-30 flex-none flex items-center justify-between gap-3 sm:gap-5 pb-3 sm:pb-4 border-b border-white/10">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0 select-none">
                <div className="relative w-8 h-8 sm:w-10 sm:h-10 flex-none mr-1">
                  <div className="absolute -top-1 -left-1 -rotate-12 z-10">
                    <NoteIconA className="w-5 h-5 sm:w-7 sm:h-7 text-[var(--c-33d8ff)] animate-pulse drop-shadow-[0_0_10px_rgba(var(--c-33d8ff-rgb),0.8)]" />
                  </div>
                  <div className="absolute bottom-0 -right-1 rotate-12 z-10">
                    <NoteIconB className="w-5 h-5 sm:w-7 sm:h-7 text-[var(--c-ff4fd8)] animate-pulse drop-shadow-[0_0_10px_rgba(var(--c-ff4fd8-rgb),0.8)]" />
                  </div>
                </div>
                <h1 className="text-lg sm:text-2xl lg:text-3xl font-black tracking-tighter uppercase m-0 leading-none flex items-center gap-1.5 sm:gap-2 whitespace-nowrap">
                  {holiday && <span className="bg-gradient-to-r from-[var(--c-ff4fd8)] via-[var(--c-ffd76a)] to-[var(--c-33d8ff)] bg-clip-text text-transparent drop-shadow-[0_0_15px_rgba(var(--c-ffd76a-rgb),0.3)]">Holiday</span>}
                  <span className={holiday ? 'holiday-frost-text' : 'bg-gradient-to-r from-white via-white to-white/70 bg-clip-text text-transparent drop-shadow-md'}>Music</span>
                  <span className="bg-gradient-to-r from-[var(--c-ffd76a)] via-[var(--c-ff4fd8)] to-[var(--c-33d8ff)] bg-clip-text text-transparent drop-shadow-[0_0_15px_rgba(var(--c-ff4fd8-rgb),0.3)]">Bingo</span>
                </h1>
              </div>

              <div className="flex items-center justify-end gap-2 sm:gap-3 flex-none">
                <div className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-[10px] lg:text-xs font-black tracking-[0.18em] uppercase text-white/65">
                  <Radio className="w-4 h-4 text-[#4ade80] animate-pulse" />
                  Live Stage
                </div>

                <div className="hidden md:flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--scene-a)]/10 border border-[var(--scene-a)]/25 text-[10px] lg:text-xs font-black tracking-[0.16em] uppercase text-[var(--scene-a)] shadow-[0_0_20px_rgba(var(--scene-a-rgb),0.12)]">
                  <Sparkles className="w-4 h-4" />
                  {sceneName}
                </div>

                {totalClaims > 0 && (
                  <div className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl border border-[var(--scene-c)]/45 bg-black/55 backdrop-blur-md shadow-[0_0_24px_var(--scene-c)]">
                    <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--scene-c)]" />
                    <div className="leading-none text-left">
                      <span className="block text-[8px] sm:text-[9px] font-black tracking-widest text-[var(--scene-c)] uppercase">Claims</span>
                      <strong className="block text-lg sm:text-2xl font-black text-[var(--scene-c)] tabular-nums mt-0.5">{String(totalClaims).padStart(2, '0')}</strong>
                    </div>
                  </div>
                )}

                <div className="relative">
                  <button
                    onClick={() => setShowAudioPanel(!showAudioPanel)}
                    className="p-2.5 sm:p-3 rounded-xl bg-black/50 border border-white/15 text-white hover:bg-white/10 transition-colors shadow-xl cursor-pointer"
                    title="Audio controls"
                  >
                    <Settings className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                  {showAudioPanel && (
                    <div className="absolute top-[calc(100%+10px)] right-0 z-50 bg-[var(--c-12182a)]/98 backdrop-blur-xl border border-white/20 p-3 sm:p-4 rounded-2xl flex items-center gap-3 shadow-2xl whitespace-nowrap">
                      <button
                        onClick={() => setIsAudioMuted(!isAudioMuted)}
                        className="px-3 sm:px-4 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-[10px] sm:text-xs font-bold uppercase cursor-pointer flex items-center gap-2"
                      >
                        {isAudioMuted ? <VolumeX className="w-4 h-4 text-[#f87171]" /> : <Volume2 className="w-4 h-4 text-[#4ade80]" />}
                        {isAudioMuted ? 'Muted' : 'Audio On'}
                      </button>
                      <div className="flex items-center gap-2 bg-white/5 px-3 py-2 rounded-xl border border-white/10">
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={volume}
                          onChange={e => setVolume(Number(e.target.value))}
                          className="w-20 sm:w-28 cursor-pointer"
                          aria-label="Stage audio volume"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
              {holiday && <StringLights inline className="z-10" />}
            </header>

            {/* Main stage content */}
            <div className="relative z-20 flex-1 min-h-0 w-full max-w-[1400px] mx-auto grid grid-cols-1 md:grid-cols-[minmax(300px,0.95fr)_minmax(360px,1.05fr)] items-center gap-[clamp(16px,2.4vw,42px)] py-[clamp(8px,1.4vh,18px)] overflow-y-auto md:overflow-hidden">

              {/* Large audio-reactive album art, vinyl, and timer centerpiece */}
              <div className="flex items-center justify-center min-h-0 min-w-0">
                <div
                  className="mb-album-bass relative max-w-full aspect-square flex items-center justify-center flex-none"
                  style={{
                    width: 'min(480px, 46vh, 100%)',
                    height: 'min(480px, 46vh, 100%)',
                    filter: 'brightness(calc(.92 + var(--bass-glow, .3))) drop-shadow(0 0 42px rgba(var(--scene-a-rgb), var(--bass-glow, .3)))',
                  }}
                >
                  {/* Pulsing timer halos */}
                  <div className="mb-ring-pulse absolute inset-[-2.5%] rounded-full border border-[var(--scene-a)]/35 shadow-[0_0_38px_var(--scene-a)]" />
                  <div className="mb-ring-pulse absolute inset-[1%] rounded-full border border-[var(--scene-b)]/30 shadow-[0_0_28px_var(--scene-b)]" style={{ animationDelay: '-1.2s' }} />

                  {/* Orbiting album lights */}
                  <div className="absolute inset-[-3%] rounded-full" style={{ animation: 'mbOrbit 13s linear infinite' }}>
                    {orbitLights.map((light) => (
                      <span
                        key={light}
                        className={`absolute left-1/2 top-1/2 ${holiday ? 'leading-none text-center' : 'rounded-full'}`}
                        style={{
                          width: light % 2 ? 8 : 11,
                          height: light % 2 ? 8 : 11,
                          background: light % 3 === 0 ? theme.a : light % 3 === 1 ? theme.b : theme.c,
                          boxShadow: `0 0 20px ${light % 3 === 0 ? theme.a : light % 3 === 1 ? theme.b : theme.c}`,
                          transform: `rotate(${light * 60}deg) translateY(max(-232px, -22vh, -40vw))`,
                          transformOrigin: '0 0',
                          ...(holiday ? { fontSize: light % 2 ? 18 : 24, width: 'auto', height: 'auto', color: light % 3 === 0 ? theme.a : light % 3 === 1 ? theme.b : theme.c, textShadow: `0 0 14px ${light % 3 === 0 ? theme.a : light % 3 === 1 ? theme.b : theme.c}`, background: 'transparent', boxShadow: 'none' } : {}),
                        }}
                      >{holiday ? (light % 2 ? '❄' : '✦') : null}</span>
                    ))}
                  </div>
                  <div className="absolute inset-[3%] rounded-full border border-white/10" style={{ animation: 'mbOrbitReverse 19s linear infinite' }} />

                  {/* Thick outer progress timer */}
                  <svg className="absolute inset-0 w-full h-full -rotate-90 drop-shadow-[0_0_34px_rgba(var(--scene-a-rgb),0.42)]" viewBox="0 0 400 400">
                    <circle cx="200" cy="200" r="188" fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="11" />
                    <circle
                      key={`ring-${songProgressAnimation.key}`}
                      cx="200" cy="200" r="188" fill="none" stroke="var(--scene-c)" strokeWidth="11" strokeLinecap="round"
                      strokeDasharray="1181" strokeDashoffset={1181 * (1 - songProgressAnimation.initialProgress)}
                      style={{
                        filter: `drop-shadow(0 0 10px ${theme.c})`,
                        animation: songProgressAnimation.remainingMs > 0 ? `mbCountdownRing ${songProgressAnimation.remainingMs}ms linear forwards` : undefined,
                      }}
                    />
                  </svg>

                  {/* Vinyl closer to the timer ring */}
                  <div className={`absolute inset-[3.5%] rounded-full bg-[repeating-radial-gradient(circle_at_center,rgba(255,255,255,0.025)_0,rgba(255,255,255,0.025)_1px,transparent_1px,transparent_4px),radial-gradient(circle_at_center,var(--c-21183b)_0%,var(--c-090814)_76%)] shadow-[inset_0_0_72px_rgba(0,0,0,0.9),0_0_50px_rgba(var(--scene-b-rgb),0.35)] ${themeIndex === 1 ? 'animate-[spin_13s_linear_infinite]' : 'animate-[spin_20s_linear_infinite]'} ${themeIndex === 3 ? 'inset-[2%] opacity-90' : ''}`}>
                    <div className="absolute inset-[42%] rounded-full bg-gradient-to-br from-[var(--scene-a)] via-[var(--scene-b)] to-[var(--scene-c)] opacity-90 shadow-[0_0_25px_var(--scene-a)]" />
                  </div>

                  {/* Larger mystery artwork */}
                  <div
                    className="absolute z-10 overflow-hidden bg-gradient-to-br from-[#2a0a1a] to-[#1a0510] border-[3px] border-[var(--scene-c)]/55 flex items-center justify-center shadow-[0_28px_90px_rgba(0,0,0,0.88),0_0_82px_rgba(var(--scene-b-rgb),0.62)] transition-all duration-700 ease-out"
                    style={{
                      width: themeIndex === 3 ? '90%' : (themeIndex === 4 ? '86%' : '84%'),
                      height: themeIndex === 3 ? '76%' : (themeIndex === 4 ? '86%' : '84%'),
                      borderRadius: themeIndex === 0 ? 'clamp(18px, 2.8vh, 34px)' : (themeIndex === 1 ? '50%' : (themeIndex === 2 ? '48px 14px 48px 14px' : (themeIndex === 3 ? '60px' : '32px'))),
                      clipPath: themeIndex === 4 ? 'polygon(50% 0%, 92% 18%, 100% 60%, 72% 100%, 28% 100%, 0% 60%, 8% 18%)' : 'none',
                      transform: themeIndex === 0 ? 'rotate(0deg)' : (themeIndex === 1 ? 'scale(.99)' : (themeIndex === 2 ? 'rotate(-3deg) scale(.97)' : (themeIndex === 3 ? 'translateY(1%)' : 'scale(.99)'))),
                    }}
                  >
                    {holiday && <GiftPaper variant={themeIndex} />}
                    {previewData?.artworkUrl && (
                      <div className="absolute inset-0 bg-cover bg-center opacity-62 grayscale-[55%] blur-[5px] mix-blend-overlay" style={{ backgroundImage: `url(${previewData.artworkUrl})` }} />
                    )}
                    <div className="absolute inset-0" style={{ background: `radial-gradient(circle at 50% 45%, rgba(${theme.cr}, .08), transparent 52%), linear-gradient(145deg, rgba(${theme.ar}, .14), transparent 48%, rgba(${theme.br}, .12))` }} />
                    <div className="mb-reflect-sweep absolute -top-[20%] -bottom-[20%] left-[-35%] w-[24%] bg-gradient-to-r from-transparent via-white/55 to-transparent blur-[2px] mix-blend-screen" />
                    {holiday && <GiftRibbons variant={themeIndex} />}
                    <div className="relative z-10 text-[clamp(88px,14vh,150px)] font-black text-[var(--scene-c)] animate-[glitch_2.4s_steps(2,end)_infinite] select-none" style={{ textShadow: `0 0 52px rgba(${theme.cr}, .72), 3px 0 0 rgba(${theme.br}, .58), -3px 0 0 rgba(${theme.ar}, .58)` }}>?</div>
                  </div>
                  {holiday && (
                    <Bow
                      color={giftStyle(themeIndex).ribbon}
                      className="absolute z-20 left-1/2 w-[30%] -translate-x-1/2 drop-shadow-[0_10px_18px_rgba(0,0,0,0.55)] pointer-events-none"
                      style={{ top: `calc(${themeIndex === 3 ? 12 : themeIndex === 4 ? 7 : 8}% - 11%)` }}
                    />
                  )}
                </div>
              </div>

              {/* Track information zone */}
              <div className="relative z-30 min-w-0 min-h-0 flex flex-col justify-center text-center md:text-left">
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 mb-2 sm:mb-3">
                  <div className="text-[10px] sm:text-xs font-bold tracking-[0.3em] uppercase text-white/45">Now Playing</div>
                  {gameState.nowPlaying && (
                    <div className="px-2.5 py-1 rounded-full bg-[var(--scene-a)]/10 border border-[var(--scene-a)]/25 text-[9px] sm:text-[10px] font-black tracking-[0.18em] uppercase text-[var(--scene-a)]">
                      Track {String(gameState.history.length + 1).padStart(2, '0')}
                    </div>
                  )}
                </div>

                <h2 className="text-[clamp(2rem,4.6vw,4rem)] font-black leading-[1.08] tracking-tight mb-2 sm:mb-3 pb-[0.08em] text-balance drop-shadow-2xl">
                  {gameState.nowPlaying ? getSongTeaser(gameState.nowPlaying, gameState.history.length + 1) : 'Ready?'}
                </h2>

                <div
                  key={gameState.history.length}
                  className="text-[clamp(0.9rem,1.7vw,1.45rem)] font-medium leading-snug text-white/70 mb-[clamp(10px,2vh,20px)] max-w-3xl animate-[fadeIn_0.45s_ease-out]"
                >
                  {gameState.nowPlaying
                    ? HOOK_PROMPTS[gameState.history.length % HOOK_PROMPTS.length]
                    : 'Next track incoming...'}
                </div>

                {gameState.nowPlaying && (
                  <div className="relative z-30 p-[clamp(12px,1.6vw,22px)] rounded-2xl lg:rounded-3xl bg-black/60 border border-[var(--scene-c)]/50 backdrop-blur-xl max-w-3xl shadow-[0_0_46px_rgba(var(--scene-c-rgb),0.22),0_10px_40px_rgba(0,0,0,0.5)] animate-[fadeIn_0.5s_ease-out] group">
                    <div className="flex flex-wrap items-center justify-between mb-2 border-b border-white/10 pb-2 gap-2">
                      <div className="flex items-center gap-2 text-[var(--scene-c)] font-black text-[10px] sm:text-xs uppercase tracking-widest">
                        <Lightbulb className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--scene-c)] animate-pulse" />
                        <span>Did You Know?</span>
                      </div>
                      <button
                        onClick={() => setTriviaScale(prev => prev === 'normal' ? 'large' : prev === 'large' ? 'huge' : 'normal')}
                        className="opacity-100 lg:opacity-0 group-hover:opacity-100 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[10px] font-bold transition-opacity duration-300 cursor-pointer flex items-center gap-1.5"
                        title="Adjust text size for venue TV/projector screens"
                      >
                        <Type className="w-3.5 h-3.5 text-[var(--scene-c)]" />
                        <span className="hidden sm:inline">Text Size</span>
                        <span className="uppercase font-extrabold text-[var(--scene-c)]">{triviaScale}</span>
                      </button>
                    </div>
                    <p className={`text-white/95 leading-relaxed font-bold m-0 transition-all ${
                      triviaScale === 'normal' ? 'text-[clamp(0.78rem,1.2vw,1.05rem)]' :
                      triviaScale === 'large' ? 'text-[clamp(0.95rem,1.65vw,1.45rem)]' :
                      'text-[clamp(1.05rem,2vw,1.8rem)]'
                    }`}>
                      &ldquo;{getSongFact(gameState.nowPlaying)}&rdquo;
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Compact visualizer and countdown zone */}
            <div className="relative z-20 flex-none rounded-2xl lg:rounded-3xl border border-white/10 bg-black/25 px-3 sm:px-5 pt-2 sm:pt-3 pb-3 sm:pb-4">
              {holiday && <SnowCap className="z-30 left-6 right-6 top-0 -translate-y-[60%] !h-[16px] !bg-[length:128px_16px,195px_16px]" />}
              <div className="relative w-full h-[clamp(64px,12vh,132px)] mb-2 sm:mb-3 overflow-hidden">
                {/* Sweeping glow over the bars (classic only; it distracted from the holiday visualizers). */}
                {!holiday && (
                  <div
                    className="mb-visualizer-sweep absolute inset-y-0 left-0 z-20 w-1/4 pointer-events-none"
                    // A soft oval glow that fades out on every side, so the sweep never shows a hard edge.
                    style={{ background: 'radial-gradient(ellipse 50% 55% at 50% 62%, rgba(255,255,255,0.22), rgba(255,255,255,0.08) 55%, transparent 75%)' }}
                  />
                )}
                {/* Each scene keeps its own equalizer between songs too (it settles into a gentle idle
                    when the music stops); the plain bars stand in only before the stage sound is on. */}
                <div className={`absolute inset-0 flex items-end justify-center w-full px-1 gap-1 sm:gap-1.5 transition-opacity ${getWaveMode(holiday, themeIndex, sceneIndex) === 'bars' || !audioUnlocked ? 'opacity-100' : 'opacity-0'}`}>
                  {Array.from({ length: 32 }).map((_, i) => (
                    <div
                      key={i}
                      ref={el => barsRef.current[i] = el}
                      className={`flex-1 min-w-[2px] sm:min-w-[3px] rounded-t-full transition-[height] duration-75 ease-out h-[10%] ${holiday ? getHolidayBarClass(themeIndex, sceneIndex, i) : 'bg-gradient-to-b from-[var(--scene-a)] via-[var(--scene-b)] to-[var(--scene-c)]'}`}
                    ></div>
                  ))}
                </div>
                <canvas
                  ref={canvasRef}
                  width="1000"
                  height="200"
                  className={`absolute inset-0 w-full h-full transition-opacity ${hasSnowBurst(holiday, themeIndex, sceneIndex) && previewData?.previewUrl && songRemaining > 0 ? 'opacity-100' : getWaveMode(holiday, themeIndex, sceneIndex) === 'bars' || !audioUnlocked ? 'opacity-0' : ['garland', 'bells', 'fire', 'snowman', 'presents'].includes(getWaveMode(holiday, themeIndex, sceneIndex)) ? 'opacity-100' : 'opacity-55'}`}
                ></canvas>
              </div>

              <div className="flex items-center gap-3 sm:gap-5">
                <div className="flex-1 min-w-0">
                  <div className="w-full h-1.5 sm:h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      key={`bar-${songProgressAnimation.key}`}
                      className="h-full w-full bg-gradient-to-r from-[var(--scene-a)] via-[var(--scene-b)] to-[var(--scene-c)] shadow-[0_0_20px_var(--scene-a)]"
                      style={{
                        transformOrigin: 'left center',
                        transform: `scaleX(${songProgressAnimation.initialProgress})`,
                        animation: songProgressAnimation.remainingMs > 0 ? `mbCountdownBar ${songProgressAnimation.remainingMs}ms linear forwards` : undefined,
                        willChange: 'transform',
                      }}
                    />
                  </div>
                  <div className={`mt-2 text-[9px] sm:text-[10px] lg:text-xs font-black tracking-[0.22em] uppercase ${songHasEnded ? 'text-[var(--c-ffd76a)]' : 'text-white/40'}`}>
                    {songHasEnded ? 'Song Complete' : previewUnavailable ? 'Preview Unavailable' : songRemaining > 0 ? 'Song Time Remaining' : 'Loading Track'}
                  </div>
                </div>
                <div aria-live="polite" className={`flex-none text-[clamp(2rem,4.4vw,4rem)] font-black tabular-nums leading-none ${songHasEnded ? 'text-[var(--c-ffd76a)] drop-shadow-[0_0_40px_var(--c-ffd76a)] animate-pulse' : 'text-[var(--scene-c)] drop-shadow-[0_0_30px_var(--scene-c)]'}`}>
                  0:{String(songRemaining).padStart(2, '0')}
                </div>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Holiday Edition: the big ribbon-wrapped BINGO moment for a verified winner. */}
      {encouragement?.isWinner && holiday && (
        <HolidayBingoCelebration winnerName={latestWinnerName} />
      )}

      {/* Encouragement Banner / Milestone Flash */}
      {encouragement && !(encouragement.isWinner && holiday) && (
        <div className={`stage-banner ${encouragementLeaving ? 'stage-banner-leaving' : ''} absolute inset-0 z-[100] flex items-center justify-center pointer-events-none p-4 md:p-8`}>
          {/* A solid dark backdrop so the stage behind never shows through. No blur: blurring the
              whole animated stage every frame made the visuals stutter as the banner popped. The
              backdrop only fades; the card alone pops in. */}
          <div className="stage-banner-backdrop absolute inset-0 bg-[var(--c-030612)]/95"></div>
          
          <div className={`stage-banner-card relative min-w-[min(680px,92vw)] p-8 sm:p-12 md:p-16 rounded-[36px] border-2 ${encouragement.isWinner ? 'border-white bg-[var(--c-0c0f24)] shadow-[0_0_90px_rgba(255,255,255,0.45),0_0_180px_rgba(var(--c-ff4fd8-rgb),0.7)]' : encouragement.isClaim ? 'border-[var(--c-ffd76a)] bg-[var(--c-0c0f24)] shadow-[0_0_150px_rgba(var(--c-ffd76a-rgb),0.6)]' : 'border-[var(--scene-a)] bg-[var(--c-0c0f24)] shadow-[0_0_150px_rgba(var(--c-ff4fd8-rgb),0.6)]'} overflow-hidden`}>
            {/* Ambient inner glow */}
            <div className={`absolute inset-0 ${encouragement.isWinner ? 'bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.22),transparent_32%),conic-gradient(from_45deg,rgba(var(--c-ffd76a-rgb),0.18),rgba(var(--c-ff4fd8-rgb),0.22),rgba(var(--c-33d8ff-rgb),0.2),rgba(var(--c-ffd76a-rgb),0.18))]' : encouragement.isClaim ? 'bg-gradient-to-br from-[var(--c-ffd76a)]/20 via-transparent to-[#4ade80]/15' : 'bg-gradient-to-br from-[var(--scene-a)]/20 via-transparent to-[var(--scene-b)]/20'}`}></div>
            
            {/* Rotating subtle lighting */}
            <div className="absolute inset-[-60%] animate-[spin_6s_linear_infinite] opacity-40 pointer-events-none" style={{ background: 'conic-gradient(from 90deg, transparent, rgba(var(--scene-a-rgb),0.25), transparent, rgba(var(--scene-c-rgb),0.2), transparent)'}}></div>
            
            <div className="relative z-10 text-center">
              {encouragement.isWinner && (
                <div className="flex items-center justify-center gap-4 mb-4 text-[var(--c-ffd76a)]">
                  <PartyPopper className="w-10 h-10 sm:w-14 sm:h-14 -rotate-12 drop-shadow-[0_0_18px_var(--c-ffd76a)]" />
                  <Trophy className="w-14 h-14 sm:w-20 sm:h-20 text-white drop-shadow-[0_0_24px_var(--c-ff4fd8)] animate-[gentlePulse_1.2s_ease-in-out_infinite]" />
                  <PartyPopper className="w-10 h-10 sm:w-14 sm:h-14 rotate-12 drop-shadow-[0_0_18px_var(--c-33d8ff)]" />
                </div>
              )}
              <div className={`text-xs sm:text-sm md:text-base font-extrabold tracking-[0.35em] uppercase mb-2 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] ${encouragement.isClaim ? 'text-[var(--c-ffd76a)]' : 'text-[var(--scene-a)]'}`}>
                {encouragement.kicker}
              </div>
              <h2 className="my-3 sm:my-4 text-4xl sm:text-6xl md:text-8xl xl:text-9xl leading-[0.95] tracking-tight font-black text-white drop-shadow-[0_8px_30px_rgba(0,0,0,0.95)]">
                <span className="text-transparent bg-clip-text" style={{ backgroundImage: encouragement.isWinner ? 'linear-gradient(100deg, #ffffff, var(--c-ffd76a), var(--c-ff4fd8), var(--c-33d8ff), #ffffff)' : encouragement.isClaim ? 'linear-gradient(100deg, #ffffff, var(--c-ffd76a), #4ade80)' : 'linear-gradient(100deg, #ffffff, var(--scene-c), var(--scene-b))' }}>
                  {encouragement.title}
                </span>
              </h2>
              <div className="text-base sm:text-xl md:text-3xl text-white/95 font-bold max-w-2xl mx-auto leading-relaxed drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]">
                {encouragement.sub}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Reactions */}
      {createPortal(
        <div className="fixed inset-0 z-[9999] pointer-events-none">
          {(() => {
            const N = reactions.length;
            // Number of vertical "lanes" scales with the crowd so we never cram
            // everyone into the same few columns. Clamped to keep things sane.
            const lanes = Math.min(16, Math.max(6, Math.ceil(Math.sqrt(N) * 2)));
            // Widen the launch window as more people react so per-second density
            // stays roughly constant instead of piling into a fixed ~2s window.
            const launchWindow = Math.max(2.1, N * 0.12);

            return reactions.map((reaction, i) => {
              // Golden-angle horizontal spread (137.5°) — a low-discrepancy
              // sequence, so consecutive items never cluster the way a fixed
              // step (e.g. +13) can. Position depends only on index, not on the
              // reaction id, so it's robust to low-entropy / sequential ids.
              const leftPercent = 5 + ((i * 137.5) % 90);

              // Round-robin lanes: items sharing a lane are spread across
              // different launch times, so same-lane emojis never rise together.
              const lane = i % lanes;
              const row = Math.floor(i / lanes);
              const delay = lane * (launchWindow / lanes) + row * 0.08;

              // Shrink glyphs as the crowd grows — more effective horizontal
              // room, and less visual overlap.
              const scale = N > 25 ? 0.55 : N > 12 ? 0.75 : 1.0;

              // Deterministic tilt for variety.
              const rot = ((i * 47) % 60) - 30; // -30 to 30

              return (
                <div
                  key={reaction.id}
                  className="absolute bottom-[-100px] text-center flex flex-col items-center animate-emojiFloat"
                  style={{
                    left: `${leftPercent}%`,
                    '--rot': `${rot}deg`,
                    animationDelay: `${delay}s`,
                  } as React.CSSProperties}
                >
                  <div className="flex flex-col items-center" style={{ transform: `scale(${scale})` }}>
                    <div className="relative mb-2">
                      <span className="mb-reaction-halo absolute inset-[-22%] rounded-full bg-white/30 blur-xl" />
                      <div className="relative text-5xl md:text-7xl drop-shadow-[0_0_25px_rgba(255,255,255,0.8)]">{reaction.emoji}</div>
                    </div>
                    <div className="bg-black/80 backdrop-blur-md border border-white/40 text-white text-[10px] md:text-xs font-black uppercase tracking-wider px-3 py-1 rounded-full whitespace-nowrap shadow-2xl">
                      {reaction.playerName}
                    </div>
                  </div>
                </div>
              );
            });
          })()}
        </div>,
        document.body
      )}


      <audio 
        ref={audioRef} 
        preload="auto"
        onLoadedMetadata={event => {
          if (!playingLobbyMusicRef.current && playingTrackRef.current === currentTrackRef.current) syncSongProgress(event.currentTarget, false);
        }}
        onPlaying={event => {
          if (playingLobbyMusicRef.current) {
            void setVisualizerAudioActive(true).catch(() => {});
          } else if (playingTrackRef.current === currentTrackRef.current) {
            syncSongProgress(event.currentTarget, true);
            void setVisualizerAudioActive(true).catch(() => {});
          }
        }}
        onTimeUpdate={event => {
          const audio = event.currentTarget;
          if (!playingLobbyMusicRef.current && playingTrackRef.current === currentTrackRef.current && Number.isFinite(audio.duration) && audio.duration > 0) {
            setSongRemaining(Math.max(0, Math.ceil(audio.duration - audio.currentTime)));
          }
        }}
        onPause={event => {
          if (!playingLobbyMusicRef.current && !event.currentTarget.ended && playingTrackRef.current === currentTrackRef.current) {
            syncSongProgress(event.currentTarget, false);
          }
        }}
        onSeeked={event => {
          if (playingTrackRef.current === currentTrackRef.current) {
            syncSongProgress(event.currentTarget, !event.currentTarget.paused);
          }
        }}
        onEnded={() => {
          if (playingLobbyMusicRef.current) return;
          if (playingTrackRef.current !== currentTrackRef.current) return;
          setSongRemaining(0);
          audioAnimationRunRef.current += 1;
          setSongProgressAnimation({
            key: `ended-${gameState?.sessionId ?? 'session'}-${audioAnimationRunRef.current}`,
            initialProgress: 1,
            remainingMs: 0,
          });
          if (gameState?.nowPlaying) void markTrackEnded(gameState.nowPlaying);
        }}
        onError={event => {
          const audio = event.currentTarget;
          const failedLobbyMusic = playingLobbyMusicRef.current;
          const failedUrl = audio.getAttribute('src') || audio.currentSrc || '';
          // Ignore late errors from a clip we've already moved away from.
          if (!failedUrl || (!failedLobbyMusic && playingTrackRef.current !== currentTrackRef.current)) return;

          // A clip that fails to load is usually a momentary network or CDN hiccup
          // (the same thing a page refresh fixes). Reload it once before giving up.
          if (!failedLobbyMusic && !retriedClipUrlsRef.current.has(failedUrl)) {
            retriedClipUrlsRef.current.add(failedUrl);
            const trackAtError = currentTrackRef.current;
            window.setTimeout(() => {
              if (currentTrackRef.current !== trackAtError || audio.getAttribute('src') !== failedUrl) return;
              audio.load();
              if (!isAudioMuted && volume > 0 && audioUnlocked) {
                void audio.play().catch(error => console.log('Audio playback info', error));
              }
            }, 1200);
            return;
          }

          audio.pause();
          audio.removeAttribute('src');
          audio.load();
          if (!failedLobbyMusic) {
            // Only mark the clip that actually failed, never a newer track's preview.
            setPreviewData(current => current && current.previewUrl === failedUrl ? { ...current, previewUrl: '' } : current);
          }
          setSongRemaining(0);
        }}
      />
      
      {!audioUnlocked && (
        <div className="absolute bottom-0 left-0 right-0 cursor-pointer select-none bg-[var(--c-33d8ff)]/20 border-t border-[var(--c-33d8ff)]/40 text-white text-center p-3 text-xs md:text-sm font-bold uppercase tracking-widest z-[1000] backdrop-blur-md">
          Click or tap anywhere to turn on the stage sound! 🎧
        </div>
      )}
    </div>
  );
}
