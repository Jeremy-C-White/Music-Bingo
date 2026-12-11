export interface GameState {
  sessionId: string;
  started: boolean;
  nowPlaying: string | null;
  history: string[];
  visualizerAudioActive: boolean;
  visualizerAudioUpdatedAt?: number | null;
  updatedAt: number;
  trackStartedAt?: number | null;
  nextTrackAt?: number | null;
  trackEndedAt?: number | null;
  autoStartAt?: number | null;
  autoCallerEnabled?: boolean;
  winnerCount?: number;
  /** Host-chosen Holiday Edition: festive look + holiday playlist on every screen. */
  holidayMode?: boolean;
}

export interface Claim {
  id?: string;
  timestamp: number;
  playerName: string;
  sessionId: string;
  songs: string[];
  selected: boolean[];
  status: 'valid' | 'cheating' | 'no_line';
  reason?: string;
  winningLines?: { label: string; indices: number[] }[];
  historyCountAtClaim: number;
  lastCalledAtClaim: string | null;
  position?: number;
}
