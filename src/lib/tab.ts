import fs from 'fs-extra';

export interface NoteEvent {
  start: number;
  end: number;
  midi: number;
}

export interface Transcription {
  notes: NoteEvent[];
  duration: number;
}

/** Standard tuning, low → high: E2 A2 D3 G3 B3 E4 */
export const STANDARD_TUNING = [40, 45, 50, 55, 59, 64];
const STRING_LABELS = ['E', 'A', 'D', 'G', 'B', 'e']; // low → high
const MAX_FRET = 22;

export interface FretPosition {
  /** 0 = low E, 5 = high e */
  string: number;
  fret: number;
}

/**
 * Map a MIDI pitch to a playable string/fret in standard tuning.
 * Prefers the position closest to `nearFret` (defaults to the open/low
 * positions), which keeps consecutive notes in one area of the neck.
 */
export function midiToFret(midi: number, nearFret = 3): FretPosition | null {
  let best: FretPosition | null = null;
  let bestCost = Infinity;
  for (let s = 0; s < STANDARD_TUNING.length; s++) {
    const fret = midi - STANDARD_TUNING[s];
    if (fret < 0 || fret > MAX_FRET) continue;
    // Cost: distance from the target area, with a penalty for higher frets so
    // open strings win near the nut while high positions stay sticky
    const cost = Math.abs(fret - nearFret) + fret * 0.3;
    if (cost < bestCost) {
      bestCost = cost;
      best = { string: s, fret };
    }
  }
  return best;
}

/**
 * Assign fret positions to a sequence of notes, biasing each note toward the
 * previous note's fret so lines stay in one neck position.
 */
export function assignPositions(notes: NoteEvent[]): (FretPosition | null)[] {
  const positions: (FretPosition | null)[] = [];
  let lastFret = 3;
  for (const note of notes) {
    const pos = midiToFret(note.midi, lastFret);
    positions.push(pos);
    if (pos && pos.fret > 0) lastFret = pos.fret;
  }
  return positions;
}

export async function loadTranscription(notesPath: string): Promise<Transcription | null> {
  try {
    const raw = await fs.readFile(notesPath, 'utf-8');
    const data = JSON.parse(raw) as Transcription;
    if (!Array.isArray(data.notes)) return null;
    return data;
  } catch {
    return null;
  }
}

/**
 * Render a scrolling ASCII tab window centered on the playhead.
 *
 * Returns 6 tab lines (high e at top) plus a time ruler line. Each column is
 * (windowSeconds / width) seconds; fret numbers are placed at their start
 * column. The playhead sits at a fixed column ~1/3 in from the left so
 * upcoming notes are visible to the right.
 */
export function renderTabWindow(
  transcription: Transcription,
  positionS: number,
  width: number,
  windowSeconds = 8,
): string[] {
  const playheadCol = Math.floor(width / 3);
  const secPerCol = windowSeconds / width;
  const windowStart = positionS - playheadCol * secPerCol;

  // 6 strings, rendered high e (index 5) at top
  const rows: string[][] = Array.from({ length: 6 }, () => Array(width).fill('-'));

  const notes = transcription.notes;
  const positions = assignPositions(notes);

  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    const pos = positions[i];
    if (!pos) continue;
    const col = Math.round((note.start - windowStart) / secPerCol);
    const label = String(pos.fret);
    if (col + label.length <= 0 || col >= width) continue;
    const row = rows[5 - pos.string]; // high string on top
    for (let c = 0; c < label.length; c++) {
      const target = col + c;
      if (target >= 0 && target < width) row[target] = label[c];
    }
  }

  // Playhead marker
  const lines: string[] = [];
  for (let r = 0; r < 6; r++) {
    const row = rows[r];
    if (playheadCol >= 0 && playheadCol < width && row[playheadCol] === '-') {
      row[playheadCol] = '|';
    }
    lines.push(`${STRING_LABELS[5 - r]}|${row.join('')}`);
  }

  // Time ruler: mark whole seconds
  const ruler = Array(width).fill(' ');
  const firstSecond = Math.ceil(windowStart);
  for (let s = firstSecond; s <= windowStart + windowSeconds; s++) {
    if (s < 0) continue;
    const col = Math.round((s - windowStart) / secPerCol);
    const label = formatRulerTime(s);
    if (col >= 0 && col + label.length < width && s % 2 === 0) {
      for (let c = 0; c < label.length; c++) ruler[col + c] = label[c];
    }
  }
  lines.push(`  ${ruler.join('')}`);

  return lines;
}

function formatRulerTime(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Render a whole transcription as a static tab sheet: successive 6-line
 * systems, each covering `secondsPerLine` of the song, separated by blanks.
 */
export function renderTabSheet(
  transcription: Transcription,
  width: number,
  secondsPerLine = 12,
): string[] {
  const duration = Math.max(
    transcription.duration,
    ...transcription.notes.map((n) => n.end),
    1,
  );
  const lines: string[] = [];
  const innerWidth = width - 2; // account for the "e|" prefix
  const secPerCol = secondsPerLine / innerWidth;
  const positions = assignPositions(transcription.notes);

  for (let t0 = 0; t0 < duration; t0 += secondsPerLine) {
    const rows: string[][] = Array.from({ length: 6 }, () => Array(innerWidth).fill('-'));
    for (let i = 0; i < transcription.notes.length; i++) {
      const note = transcription.notes[i];
      const pos = positions[i];
      if (!pos) continue;
      if (note.start < t0 || note.start >= t0 + secondsPerLine) continue;
      const col = Math.min(innerWidth - 1, Math.round((note.start - t0) / secPerCol));
      const label = String(pos.fret);
      const row = rows[5 - pos.string];
      for (let c = 0; c < label.length && col + c < innerWidth; c++) {
        row[col + c] = label[c];
      }
    }
    lines.push(`  ${formatRulerTime(Math.floor(t0))} —`);
    for (let r = 0; r < 6; r++) {
      lines.push(`${STRING_LABELS[5 - r]}|${rows[r].join('')}`);
    }
    lines.push('');
  }
  return lines;
}

/** Load a human tab file (plain text / markdown) as display lines. */
export async function loadTabFile(tabPath: string): Promise<string[] | null> {
  try {
    const raw = await fs.readFile(tabPath, 'utf-8');
    return raw.replace(/\t/g, '    ').split(/\r?\n/);
  } catch {
    return null;
  }
}
