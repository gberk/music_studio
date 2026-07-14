import type { LibrarySong } from '../lib/library.js';
import type { PlaybackStatus } from '../lib/playback.js';
import type { SongStats } from '../lib/db.js';
import type { Transcription } from '../lib/tab.js';

export type View = 'library' | 'detail' | 'practice';

export type MessageKind = 'info' | 'ok' | 'error';

export interface Message {
  text: string;
  kind: MessageKind;
  at: number; // epoch ms, for timeout
}

export interface DetailSettings {
  /** Playback speed multiplier (0.5–2.0) */
  speed: number;
  /** Pitch transposition in semitones (-12..12) */
  pitch: number;
}

export interface PracticeState {
  status: PlaybackStatus;
  /** Loop A point staged, waiting for B */
  loopPending: number | null;
  /** SQLite practice session id */
  sessionId: number | null;
  loopUsed: boolean;
}

export interface RigPickerState {
  rigs: { id: string; name: string; index: number }[];
  index: number;
}

export interface AppState {
  view: View;
  songs: LibrarySong[];
  stats: Record<string, SongStats>;
  selectedIndex: number;
  detail: DetailSettings;
  practice: PracticeState;
  transcription: Transcription | null;
  /** Real (human) tab file contents, shown instead of the auto-transcription */
  tabLines: string[] | null;
  /** Scroll offset into tabLines (manual scrolling, j/k) */
  tabScroll: number;
  /** Device rig picker overlay (Song Detail) */
  rigPicker: RigPickerState | null;
  message: Message | null;
  busy: string | null; // label of an in-flight long action
}

export const SPEED_STEP = 0.05;
export const SEEK_STEP_S = 5;

export function initialState(songs: LibrarySong[], stats: Record<string, SongStats>): AppState {
  return {
    view: 'library',
    songs,
    stats,
    selectedIndex: 0,
    detail: { speed: 1.0, pitch: 0 },
    practice: {
      status: emptyStatus(),
      loopPending: null,
      sessionId: null,
      loopUsed: false,
    },
    transcription: null,
    tabLines: null,
    tabScroll: 0,
    rigPicker: null,
    message: null,
    busy: null,
  };
}

export function emptyStatus(): PlaybackStatus {
  return {
    active_song: null,
    position: 0,
    duration: 0,
    speed: 1,
    pitch: 0,
    loop: { a: null, b: null },
    paused: false,
  };
}

export function selectedSong(state: AppState): LibrarySong | null {
  return state.songs[state.selectedIndex] ?? null;
}

export function moveSelection(state: AppState, delta: number): void {
  if (state.songs.length === 0) return;
  state.selectedIndex = Math.min(
    state.songs.length - 1,
    Math.max(0, state.selectedIndex + delta),
  );
}

export function clampSpeed(speed: number): number {
  return Math.round(Math.max(0.5, Math.min(2.0, speed)) * 100) / 100;
}

export function clampPitch(pitch: number): number {
  return Math.max(-12, Math.min(12, Math.round(pitch)));
}

/** Effective practice tempo, or null when song BPM is unknown. */
export function effectiveBpm(songBpm: number, speed: number): number | null {
  if (!songBpm || songBpm <= 0) return null;
  return Math.round(songBpm * speed);
}

// ─── Loop button logic (spec: Practice transport, button 3) ──────────────────

export type LoopAction =
  | { type: 'set-a'; a: number }
  | { type: 'set-loop'; a: number; b: number }
  | { type: 'reject'; reason: string }
  | { type: 'snap' };

/**
 * Decide what the loop button should do given the current loop state.
 * - No loop, no pending point → stage A at current position.
 * - Pending A → complete the loop at current position (reject if B <= A).
 * - Active loop → snap to loop start.
 */
export function loopPress(
  loopPending: number | null,
  loop: { a: number | null; b: number | null },
  position: number,
): LoopAction {
  if (loop.a != null && loop.b != null) {
    return { type: 'snap' };
  }
  if (loopPending == null) {
    return { type: 'set-a', a: position };
  }
  if (position <= loopPending) {
    return { type: 'reject', reason: 'Loop end must be after loop start — press C again later in the song' };
  }
  return { type: 'set-loop', a: loopPending, b: position };
}

export function setMessage(state: AppState, text: string, kind: MessageKind = 'info'): void {
  state.message = { text, kind, at: Date.now() };
}

/** Messages fade after a few seconds (errors linger longer). */
export function activeMessage(state: AppState, now: number = Date.now()): Message | null {
  if (!state.message) return null;
  const ttl = state.message.kind === 'error' ? 8000 : 4000;
  return now - state.message.at < ttl ? state.message : null;
}

export function formatTime(totalSeconds: number): string {
  if (!isFinite(totalSeconds) || totalSeconds < 0) totalSeconds = 0;
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
