import { describe, it, expect } from 'vitest';
import { midiToFret, assignPositions, renderTabWindow, STANDARD_TUNING } from '../lib/tab.js';
import type { Transcription } from '../lib/tab.js';

describe('midiToFret', () => {
  it('maps open strings to fret 0', () => {
    for (let s = 0; s < STANDARD_TUNING.length; s++) {
      const pos = midiToFret(STANDARD_TUNING[s], 0);
      expect(pos).not.toBeNull();
      expect(pos!.fret).toBe(0);
    }
  });

  it('maps E2 (midi 40) to low E string only', () => {
    const pos = midiToFret(40);
    expect(pos).toEqual({ string: 0, fret: 0 });
  });

  it('returns null for notes below the instrument range', () => {
    expect(midiToFret(30)).toBeNull();
  });

  it('prefers a position near the previous fret', () => {
    // A4 = midi 69: playable at e5 (high e), B10, G14...
    const nearNut = midiToFret(69, 3);
    expect(nearNut).toEqual({ string: 5, fret: 5 });
    const nearTwelfth = midiToFret(69, 12);
    expect(nearTwelfth).toEqual({ string: 4, fret: 10 });
  });
});

describe('assignPositions', () => {
  it('keeps a melodic line in one neck area', () => {
    const notes = [52, 55, 57, 55, 52].map((midi, i) => ({ start: i, end: i + 0.5, midi }));
    const positions = assignPositions(notes);
    expect(positions.every((p) => p !== null)).toBe(true);
    const frets = positions.map((p) => p!.fret);
    // Should stay in the open/low position, not jump above fret 7
    expect(Math.max(...frets)).toBeLessThanOrEqual(7);
  });
});

describe('renderTabWindow', () => {
  const transcription: Transcription = {
    duration: 60,
    notes: [
      { start: 10, end: 10.5, midi: 40 }, // open low E
      { start: 11, end: 11.5, midi: 45 }, // open A
    ],
  };

  it('renders 6 string lines plus a ruler', () => {
    const lines = renderTabWindow(transcription, 10, 60, 8);
    expect(lines).toHaveLength(7);
    expect(lines[0].startsWith('e|')).toBe(true);
    expect(lines[5].startsWith('E|')).toBe(true);
  });

  it('places notes on the correct strings', () => {
    const lines = renderTabWindow(transcription, 10, 60, 8);
    expect(lines[5]).toContain('0'); // low E line has the open-E note
    expect(lines[4]).toContain('0'); // A line has the open-A note
    // High e string has no notes
    expect(lines[0].replace(/[e|]/g, '').replace(/-/g, '').replace(/\|/g, '').trim()).toBe('');
  });

  it('contains a playhead marker', () => {
    const lines = renderTabWindow({ duration: 60, notes: [] }, 10, 60, 8);
    expect(lines.slice(0, 6).some((l) => l.includes('|', 3))).toBe(true);
  });
});
