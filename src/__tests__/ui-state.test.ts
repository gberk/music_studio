import { describe, it, expect } from 'vitest';
import {
  initialState,
  moveSelection,
  clampSpeed,
  clampPitch,
  effectiveBpm,
  loopPress,
  activeMessage,
  formatTime,
  setMessage,
} from '../ui/state.js';
import type { LibrarySong } from '../lib/library.js';

function fakeSong(title: string): LibrarySong {
  return {
    path: `/vault/Songs/${title}.md`,
    title,
    artist: '',
    bpm: 120,
    key: 'E minor',
    tuning: '',
    mastery: 1,
    lastPracticed: '',
    preferredRig: '',
    defaultSpeed: 1,
    defaultTranspose: 0,
    backingPath: null,
    fullMixPath: null,
    stemsDir: null,
    stems: [],
    stemModel: 'none',
    audioReady: 'none',
    notesPath: null,
  };
}

describe('moveSelection', () => {
  it('clamps at list boundaries', () => {
    const state = initialState([fakeSong('A'), fakeSong('B')], {});
    moveSelection(state, -1);
    expect(state.selectedIndex).toBe(0);
    moveSelection(state, 1);
    expect(state.selectedIndex).toBe(1);
    moveSelection(state, 5);
    expect(state.selectedIndex).toBe(1);
  });

  it('is a no-op on an empty library', () => {
    const state = initialState([], {});
    moveSelection(state, 1);
    expect(state.selectedIndex).toBe(0);
  });
});

describe('clampSpeed / clampPitch', () => {
  it('clamps speed to 0.5–2.0', () => {
    expect(clampSpeed(0.3)).toBe(0.5);
    expect(clampSpeed(2.5)).toBe(2.0);
    expect(clampSpeed(0.75)).toBe(0.75);
  });

  it('avoids float drift on repeated 5% steps', () => {
    let speed = 1.0;
    for (let i = 0; i < 3; i++) speed = clampSpeed(speed - 0.05);
    expect(speed).toBe(0.85);
  });

  it('clamps pitch to ±12', () => {
    expect(clampPitch(-13)).toBe(-12);
    expect(clampPitch(13)).toBe(12);
    expect(clampPitch(3)).toBe(3);
  });
});

describe('effectiveBpm', () => {
  it('scales bpm by speed', () => {
    expect(effectiveBpm(120, 0.75)).toBe(90);
  });
  it('returns null when bpm unknown', () => {
    expect(effectiveBpm(0, 0.75)).toBeNull();
  });
});

describe('loopPress', () => {
  const noLoop = { a: null, b: null };

  it('stages A on first press', () => {
    expect(loopPress(null, noLoop, 30)).toEqual({ type: 'set-a', a: 30 });
  });

  it('completes the loop on second press when B is after A', () => {
    expect(loopPress(30, noLoop, 45)).toEqual({ type: 'set-loop', a: 30, b: 45 });
  });

  it('rejects when B would be before or at A (spec: reject, not swap)', () => {
    const action = loopPress(30, noLoop, 25);
    expect(action.type).toBe('reject');
    expect(loopPress(30, noLoop, 30).type).toBe('reject');
  });

  it('snaps to loop start when a loop is active', () => {
    expect(loopPress(null, { a: 30, b: 45 }, 40)).toEqual({ type: 'snap' });
  });
});

describe('activeMessage', () => {
  it('expires info messages after 4s but keeps errors for 8s', () => {
    const state = initialState([], {});
    setMessage(state, 'hello', 'info');
    const at = state.message!.at;
    expect(activeMessage(state, at + 3000)).not.toBeNull();
    expect(activeMessage(state, at + 5000)).toBeNull();

    setMessage(state, 'boom', 'error');
    const at2 = state.message!.at;
    expect(activeMessage(state, at2 + 5000)).not.toBeNull();
    expect(activeMessage(state, at2 + 9000)).toBeNull();
  });
});

describe('formatTime', () => {
  it('formats m:ss', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(65.7)).toBe('1:05');
    expect(formatTime(600)).toBe('10:00');
  });
});
