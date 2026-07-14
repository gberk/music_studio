export type KeyName =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'enter'
  | 'escape'
  | 'space'
  | 'ctrl-c'
  | 'char';

export interface Key {
  name: KeyName;
  /** Set when name === 'char' */
  char?: string;
}

/** Parse a raw stdin chunk into zero or more key events. */
export function parseKeys(data: Buffer): Key[] {
  const keys: Key[] = [];
  let i = 0;
  while (i < data.length) {
    const byte = data[i];

    if (byte === 0x03) {
      keys.push({ name: 'ctrl-c' });
      i++;
      continue;
    }
    if (byte === 0x1b) {
      // Escape sequence?
      if (data[i + 1] === 0x5b /* [ */ && i + 2 < data.length) {
        const code = data[i + 2];
        const arrow: Record<number, KeyName> = {
          0x41: 'up',
          0x42: 'down',
          0x43: 'right',
          0x44: 'left',
        };
        if (arrow[code]) {
          keys.push({ name: arrow[code] });
          i += 3;
          continue;
        }
        // Unknown CSI sequence: skip conservatively (ESC [ code)
        i += 3;
        continue;
      }
      keys.push({ name: 'escape' });
      i++;
      continue;
    }
    if (byte === 0x0d || byte === 0x0a) {
      keys.push({ name: 'enter' });
      i++;
      continue;
    }
    if (byte === 0x20) {
      keys.push({ name: 'space' });
      i++;
      continue;
    }
    if (byte >= 0x20 && byte < 0x7f) {
      keys.push({ name: 'char', char: String.fromCharCode(byte) });
      i++;
      continue;
    }
    i++; // ignore other control bytes
  }
  return keys;
}
