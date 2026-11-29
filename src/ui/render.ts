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

/**
 * Truncate to `width` visible characters, preserving ANSI escapes and
 * appending a reset so styling never bleeds past the cut.
 */
function truncateAnsi(s: string, width: number): string {
  let visible = 0;
  let out = '';
  let i = 0;
  let hadAnsi = false;
  while (i < s.length) {
    if (s[i] === '\x1b') {
      const m = /^\x1b\[[0-9;]*m/.exec(s.slice(i));
      if (m) {
        out += m[0];
        i += m[0].length;
        hadAnsi = true;
        continue;
      }
    }
    if (visible >= width) {
      return out + (hadAnsi ? style.reset : '');
    }
    out += s[i];
    visible++;
    i++;
  }
  return out;
}

/** Pad (or truncate) to an exact visible width, ANSI-aware. */
function padVisible(s: string, width: number): string {
  const len = visibleLength(s);
  if (len > width) return truncateAnsi(s, width);
  return s + ' '.repeat(width - len);
}

/** Fit a line to the terminal: truncate overflow (no wrapping), pad shortfall. */
function line(content: string, cols: number): string {
  if (visibleLength(content) > cols) return truncateAnsi(content, cols);
  return content + ' '.repeat(cols - visibleLength(content));
}

export function renderApp(state: AppState, cols: number, rows: number): string {
  const lines = state.rigPicker
    ? renderRigPicker(state, cols, rows)
    : state.view === 'library'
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

function audioBadge(song: LibrarySong): string {
  return song.audioReady === 'backing'
    ? style.green + '● backing' + style.reset
    : song.audioReady === 'full_mix'
      ? style.yellow + '◐ full mix' + style.reset
      : style.red + '○ no audio' + style.reset;
}

function songBadges(song: LibrarySong): string {
  const stems =
    song.stemModel === 'none'
      ? style.dim + 'no stems' + style.reset
      : style.green + song.stemModel + style.reset;
  const tab = song.tabPath
    ? style.green + 'tab' + style.reset
    : song.notesPath
      ? style.green + 'auto-tab' + style.reset
      : style.dim + 'no tab' + style.reset;
  const rig = song.preferredRig
    ? style.cyan + `rig:${song.preferredRig}` + style.reset
    : style.dim + 'no rig' + style.reset;
  return `${audioBadge(song)}  ${stems}  ${tab}  ${rig}`;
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

  // Width-adaptive columns: drop the lower-priority ones as the terminal narrows.
  // marker(3) + title + audio(12) [+ stems(10) + tab(10) + rig(14)] [+ meta(17)] [+ practiced]
  const showBadges = cols >= 70;
  const showMeta = cols >= 96;
  const showPracticed = cols >= 116;
  const fixed = 3 + 12 + (showBadges ? 34 : 0) + (showMeta ? 17 : 0) + (showPracticed ? 16 : 0);
  const titleW = Math.max(16, cols - fixed - 2);

  const listRows = rows - 6;
  const start = Math.max(0, Math.min(state.selectedIndex - Math.floor(listRows / 2), state.songs.length - listRows));

  for (let i = start; i < Math.min(state.songs.length, start + listRows); i++) {
    const song = state.songs[i];
    const isSelected = i === state.selectedIndex;
    const stats = state.stats[song.title];
    const practiced = stats?.lastPracticed ?? song.lastPracticed;

    const marker = isSelected ? style.bold + style.cyan + ' ▸ ' : '   ';
    let row = marker + padVisible(`${song.title}${song.artist ? ' — ' + song.artist : ''}`, titleW) + style.reset;
    row += ' ' + padVisible(audioBadge(song), 11);
    if (showBadges) {
      const stems = song.stemModel === 'none' ? style.dim + '—' + style.reset : style.green + song.stemModel + style.reset;
      const tab = song.tabPath
        ? style.green + 'tab' + style.reset
        : song.notesPath
          ? style.green + 'auto-tab' + style.reset
          : style.dim + '—' + style.reset;
      const rig = song.preferredRig
        ? style.cyan + truncate(song.preferredRig, 12) + style.reset
        : style.dim + '—' + style.reset;
      row += ' ' + padVisible(stems, 9) + ' ' + padVisible(tab, 9) + ' ' + padVisible(rig, 13);
    }
    if (showMeta) {
      const meta = song.bpm ? `${song.bpm}bpm ${song.key}` : '';
      row += style.dim + ' ' + padVisible(meta, 16) + style.reset;
    }
    if (showPracticed) {
      row += style.dim + ' ' + (practiced ? `last ${practiced}` : 'never') + style.reset;
    }
    lines.push(row);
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
  const tabStatus = song.tabPath
    ? style.green + 'tab file' + style.reset + style.dim + ` (${song.tabPath.split('/').pop()})` + style.reset
    : song.notesPath
      ? style.green + 'auto-transcribed' + style.reset + style.dim + ' — drop a tab.txt next to the audio to override' + style.reset
      : style.dim + 'none — run: rr audio transcribe "' + song.title + '"' + style.reset;
  lines.push(`  Tab:    ${tabStatus}`);
  lines.push(
    `  Rig:    ${song.preferredRig ? style.cyan + song.preferredRig + style.reset + style.dim + '  (g: load on Headrush)' + style.reset : style.dim + 'no preferred rig — R: pick from device' + style.reset}`,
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

  lines.push(...footer(state, '←/→: speed  ↑/↓: pitch  0: reset  g: load rig  R: pick rig  b: sync tempo  Enter/c: practice  Esc/v: back', cols));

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

  // Center: real tab file > auto-transcription > placeholder
  const centerRows = rows - lines.length - 4;
  let keysHelp =
    'z/space: play/pause  x: rewind  X: snap loop  c: loop A/B  C: clear  ←/→: seek  ↑/↓: speed  [/]: pitch  0: 100%  h: half  b: tempo→rig  v/Esc: back  q: quit';

  if (state.tabLines && state.tabLines.length > 0) {
    const visible = centerRows - 1;
    const maxScroll = Math.max(0, state.tabLines.length - visible);
    const offset = Math.min(state.tabScroll, maxScroll);
    lines.push(
      style.dim +
        `  ── tab (${offset > 0 ? `line ${offset + 1}` : 'top'}/${state.tabLines.length}, j/k to scroll) ` +
        '─'.repeat(Math.max(0, cols - 40)) +
        style.reset,
    );
    for (let i = 0; i < visible; i++) {
      const tabLine = state.tabLines[offset + i];
      lines.push(tabLine !== undefined ? '  ' + tabLine : '');
    }
    keysHelp = 'j/k: scroll tab  ' + keysHelp;
  } else if (state.transcription && state.transcription.notes.length > 0) {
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

  lines.push(...footer(state, keysHelp, cols));
  return lines;
}

// ─── Rig picker overlay ───────────────────────────────────────────────────────

function renderRigPicker(state: AppState, cols: number, rows: number): string[] {
  const song = selectedSong(state);
  const picker = state.rigPicker!;
  const lines: string[] = [];
  lines.push(header('Pick a Rig', song ? `for ${song.title}` : '', cols));
  lines.push('');
  lines.push(style.dim + `  ${picker.rigs.length} rigs on the Headrush` + style.reset);
  lines.push('');

  const listRows = rows - 8;
  const start = Math.max(0, Math.min(picker.index - Math.floor(listRows / 2), picker.rigs.length - listRows));
  for (let i = start; i < Math.min(picker.rigs.length, start + listRows); i++) {
    const rig = picker.rigs[i];
    const isSelected = i === picker.index;
    const isPreferred = song && rig.name.toLowerCase() === song.preferredRig.toLowerCase();
    const marker = isSelected ? style.bold + style.cyan + ' ▸ ' : '   ';
    lines.push(
      marker +
        padVisible(`${String(rig.index).padStart(3)}. ${rig.name}`, Math.min(50, cols - 12)) +
        style.reset +
        (isPreferred ? style.cyan + ' ★ preferred' + style.reset : ''),
    );
  }

  lines.push('');
  lines.push(...footer(state, '↑/↓: move   Enter/c: load on device   p: set as preferred for this song   Esc/v: close', cols));
  return lines;
}
