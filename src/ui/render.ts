import type { AppState } from './state.js';
import { selectedSong, activeMessage, effectiveBpm, formatTime } from './state.js';
import type { LibrarySong } from '../lib/library.js';
import { renderTabWindow } from '../lib/tab.js';

// ANSI helpers
const ESC = '\x1b[';
export const style = {
  reset: `${ESC}0m`,
  bold: `${ESC}1m`,
  dim: `${ESC}2m`,
  reverse: `${ESC}7m`,
  green: `${ESC}32m`,
  yellow: `${ESC}33m`,
  red: `${ESC}31m`,
  cyan: `${ESC}36m`,
  magenta: `${ESC}35m`,
};

function truncate(s: string, width: number): string {
  if (s.length <= width) return s;
  return width <= 1 ? s.slice(0, width) : s.slice(0, width - 1) + '…';
}

function pad(s: string, width: number): string {
  return truncate(s, width).padEnd(width);
}

/** Visible length ignoring ANSI escapes */
function visibleLength(s: string): number {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\x1b\[[0-9;]*m/g, '').length;
}

function line(content: string, cols: number): string {
  const len = visibleLength(content);
  return len > cols ? content : content + ' '.repeat(cols - len);
}

export function renderApp(state: AppState, cols: number, rows: number): string {
  const lines =
    state.view === 'library'
      ? renderLibrary(state, cols, rows)
      : state.view === 'detail'
        ? renderDetail(state, cols, rows)
        : renderPractice(state, cols, rows);

  // Pad/trim to exactly `rows` lines
  while (lines.length < rows) lines.push('');
  return lines
    .slice(0, rows)
    .map((l) => line(l, cols))
    .join('\n');
}

// ─── Shared chrome ────────────────────────────────────────────────────────────

function header(title: string, right: string, cols: number): string {
  const left = ` ♪ RiffRaft — ${title}`;
  const gap = Math.max(1, cols - visibleLength(left) - visibleLength(right) - 1);
  return style.reverse + left + ' '.repeat(gap) + right + ' ' + style.reset;
}

function footer(state: AppState, keys: string, cols: number): string[] {
  const msg = activeMessage(state);
  const msgLine = state.busy
    ? style.yellow + ` ⏳ ${state.busy}` + style.reset
    : msg
      ? (msg.kind === 'error' ? style.red : msg.kind === 'ok' ? style.green : style.cyan) +
        ` ${msg.text}` +
        style.reset
      : '';
  return [msgLine, style.dim + ' ' + truncate(keys, cols - 2) + style.reset];
}

// ─── Library view ─────────────────────────────────────────────────────────────

function songBadges(song: LibrarySong): string {
  const audio =
    song.audioReady === 'backing'
      ? style.green + '● backing' + style.reset
      : song.audioReady === 'full_mix'
        ? style.yellow + '◐ full mix' + style.reset
        : style.red + '○ no audio' + style.reset;
  const stems =
    song.stemModel === 'none'
      ? style.dim + 'no stems' + style.reset
      : style.green + song.stemModel + style.reset;
  const tab = song.notesPath ? style.green + 'tab' + style.reset : style.dim + 'no tab' + style.reset;
  const rig = song.preferredRig
    ? style.cyan + `rig:${song.preferredRig}` + style.reset
    : style.dim + 'no rig' + style.reset;
  return `${audio}  ${stems}  ${tab}  ${rig}`;
}

function renderLibrary(state: AppState, cols: number, rows: number): string[] {
  const lines: string[] = [];
  lines.push(header('Library', `${state.songs.length} songs`, cols));
  lines.push('');

  if (state.songs.length === 0) {
    lines.push('  No songs found in the vault.');
    lines.push('');
    lines.push('  Add one with:  rr audio process --file <youtube-url>');
  }

  const listRows = rows - 6;
  const start = Math.max(0, Math.min(state.selectedIndex - Math.floor(listRows / 2), state.songs.length - listRows));

  for (let i = start; i < Math.min(state.songs.length, start + listRows); i++) {
    const song = state.songs[i];
    const isSelected = i === state.selectedIndex;
    const stats = state.stats[song.title];
    const practiced = stats?.lastPracticed ?? song.lastPracticed;

    const titleCol = pad(`${song.title}${song.artist ? ' — ' + song.artist : ''}`, Math.min(44, cols - 40));
    const meta = song.bpm ? `${song.bpm}bpm ${song.key}` : '';
    const practicedStr = practiced ? `last ${practiced}` : 'never practiced';

    const marker = isSelected ? style.bold + style.cyan + ' ▸ ' : '   ';
    const suffix = style.dim + `  ${pad(meta, 16)} ${practicedStr}` + style.reset;
    lines.push(marker + titleCol + style.reset + '  ' + songBadges(song) + suffix);
  }

  lines.push('');
  const sel = selectedSong(state);
  if (sel && sel.audioReady === 'none') {
    lines.push(style.yellow + '  Selected song has no playable audio — Enter opens setup details.' + style.reset);
  }
  lines.push(...footer(state, '↑/↓ or z/x: move   Enter/c: select   r: refresh   q: quit', cols));
  return lines;
}

// ─── Song Detail view ─────────────────────────────────────────────────────────

function renderDetail(state: AppState, cols: number, rows: number): string[] {
  const song = selectedSong(state);
  const lines: string[] = [];
  lines.push(header('Song Detail', song?.title ?? '', cols));
  lines.push('');
  if (!song) {
    lines.push('  No song selected.');
    lines.push(...footer(state, 'Esc: back', cols));
    return lines;
  }

  const stats = state.stats[song.title];
  const bpmEff = effectiveBpm(song.bpm, state.detail.speed);

  lines.push(`  ${style.bold}${song.title}${style.reset}${song.artist ? style.dim + '  by ' + song.artist + style.reset : ''}`);
  lines.push('');
  lines.push(`  Key: ${song.key || '—'}    BPM: ${song.bpm || '—'}    Tuning: ${song.tuning || 'standard'}    Mastery: ${'★'.repeat(song.mastery)}${'☆'.repeat(Math.max(0, 5 - song.mastery))}`);
  lines.push('');
  lines.push(`  Audio:  ${songBadges(song)}`);
  lines.push(
    `  Stems:  ${song.stems.length > 0 ? song.stems.join(', ') : style.dim + 'none — run: rr audio process' + style.reset}`,
  );
  lines.push(
    `  Tab:    ${song.notesPath ? style.green + 'transcribed (notes.json)' + style.reset : style.dim + 'none — run: rr audio transcribe "' + song.title + '"' + style.reset}`,
  );
  lines.push(
    `  Rig:    ${song.preferredRig ? style.cyan + song.preferredRig + style.reset + style.dim + '  (g: load on Headrush)' + style.reset : style.dim + 'no preferred rig set' + style.reset}`,
  );
  if (stats && stats.sessionCount > 0) {
    lines.push(`  Log:    ${stats.sessionCount} sessions, ${Math.round(stats.totalSeconds / 60)} min total, last ${stats.lastPracticed}`);
  }
  lines.push('');
  lines.push(`  ${style.bold}Practice settings${style.reset}`);
  lines.push(
    `    Speed:  ${style.bold}${Math.round(state.detail.speed * 100)}%${style.reset}` +
      (bpmEff ? style.dim + `  (effective ${bpmEff} BPM)` + style.reset : ''),
  );
  lines.push(
    `    Pitch:  ${style.bold}${state.detail.pitch > 0 ? '+' : ''}${state.detail.pitch} st${style.reset}`,
  );
  lines.push('');
  if (song.audioReady === 'none') {
    lines.push(style.red + '  ✗ No playable audio — process this song before practicing:' + style.reset);
    lines.push(style.dim + `    rr audio process "${song.title}" --file <url-or-file>` + style.reset);
  } else {
    lines.push(style.green + `  Enter/c: start practice  ` + style.reset + style.dim + `(plays ${song.audioReady === 'backing' ? 'backing track' : 'full mix'})` + style.reset);
  }

  lines.push(...footer(state, '←/→ or z/x: speed ±5%   ↑/↓: pitch ±1st   0: reset   g: load rig   Enter/c: practice   Esc/v: back', cols));

  // bottom-align footer
  const contentRows = lines.length;
  if (contentRows < rows) {
    const fill = rows - contentRows;
    const fixed = lines.slice(0, lines.length - 2);
    const foot = lines.slice(lines.length - 2);
    return [...fixed, ...Array(fill).fill(''), ...foot];
  }
  return lines;
}

// ─── Practice view ────────────────────────────────────────────────────────────

function progressBar(state: AppState, width: number): string {
  const { position, duration, loop } = state.practice.status;
  const barWidth = Math.max(10, width);
  const chars: string[] = Array(barWidth).fill('─');

  const toCol = (t: number) =>
    duration > 0 ? Math.min(barWidth - 1, Math.max(0, Math.round((t / duration) * (barWidth - 1)))) : 0;

  if (loop.a != null) chars[toCol(loop.a)] = 'A';
  if (loop.b != null) chars[toCol(loop.b)] = 'B';
  if (state.practice.loopPending != null) chars[toCol(state.practice.loopPending)] = 'a';
  chars[toCol(position)] = '●';

  return chars.join('');
}

function renderPractice(state: AppState, cols: number, rows: number): string[] {
  const song = selectedSong(state);
  const st = state.practice.status;
  const lines: string[] = [];

  const playState = st.paused ? style.yellow + '⏸ PAUSED' + style.reset : style.green + '▶ PLAYING' + style.reset;
  lines.push(header('Practice', song ? `${song.title}${song.artist ? ' — ' + song.artist : ''}` : '', cols));
  lines.push('');

  // Status block
  const bpmEff = song ? effectiveBpm(song.bpm, st.speed) : null;
  const loopStr =
    st.loop.a != null && st.loop.b != null
      ? style.magenta + `LOOP ${formatTime(st.loop.a)}–${formatTime(st.loop.b)} (${(st.loop.b - st.loop.a).toFixed(1)}s)` + style.reset
      : state.practice.loopPending != null
        ? style.yellow + `loop A staged at ${formatTime(state.practice.loopPending)} — press c to set B` + style.reset
        : style.dim + 'no loop' + style.reset;

  lines.push(
    `  ${playState}   ${formatTime(st.position)} / ${formatTime(st.duration)}   ` +
      `${style.bold}${Math.round(st.speed * 100)}%${style.reset}` +
      (bpmEff ? style.dim + ` (${bpmEff} BPM)` + style.reset : '') +
      `   pitch ${st.pitch > 0 ? '+' : ''}${st.pitch}st   ${loopStr}`,
  );
  lines.push('');
  lines.push('  ' + progressBar(state, cols - 4));
  lines.push('');

  // Center: tab or placeholder
  const centerRows = rows - lines.length - 4;
  if (state.transcription && state.transcription.notes.length > 0) {
    const tabLines = renderTabWindow(state.transcription, st.position, cols - 6, 8);
    lines.push(style.dim + '  ── tab (auto-transcribed, monophonic) ' + '─'.repeat(Math.max(0, cols - 42)) + style.reset);
    for (const t of tabLines) lines.push('  ' + t);
    for (let i = tabLines.length + 1; i < centerRows; i++) lines.push('');
  } else {
    const mid = Math.floor(centerRows / 2);
    for (let i = 0; i < centerRows; i++) {
      if (i === mid && song) {
        lines.push(
          style.dim +
            `  No tablature yet — generate with:  rr audio transcribe "${song.title}"` +
            style.reset,
        );
      } else {
        lines.push('');
      }
    }
  }

  lines.push(...footer(
    state,
    'z/space: play/pause  x: rewind 5s  X: snap loop  c: loop A/B  C: clear loop  ←/→: seek  ↑/↓: speed  [/]: pitch  0: 100%  h: half  v/Esc: back  q: quit',
    cols,
  ));
  return lines;
}
