/** Terminal output helpers: colors (NO_COLOR / FORCE_COLOR / TTY aware) and symbols. */

export type Output = {
  write(text: string): void;
  error(text: string): void;
  color: boolean;
};

export function detectColor(stream: { isTTY?: boolean } = process.stdout, env = process.env): boolean {
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== '') return false;
  if (env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== '0') return true;
  if (env.TERM === 'dumb') return false;
  return !!stream.isTTY;
}

export function processOutput(): Output {
  return {
    write: (t) => process.stdout.write(t),
    error: (t) => process.stderr.write(t),
    color: detectColor(),
  };
}

const codes = {
  bold: [1, 22],
  dim: [2, 22],
  red: [31, 39],
  green: [32, 39],
  yellow: [33, 39],
  blue: [34, 39],
  cyan: [36, 39],
  gray: [90, 39],
} as const;

export type Style = keyof typeof codes;
export type Painter = Record<Style, (s: string) => string>;

export function painter(enabled: boolean): Painter {
  const p = {} as Painter;
  for (const [name, [open, close]] of Object.entries(codes)) {
    p[name as Style] = enabled ? (s: string) => `\u001b[${open}m${s}\u001b[${close}m` : (s: string) => s;
  }
  return p;
}

export function symbols(unicode = process.platform !== 'win32' || !!process.env.WT_SESSION) {
  return unicode
    ? { ok: '✓', warn: '⚠', error: '✗', info: 'ℹ', bullet: '•', arrow: '→' }
    : { ok: 'v', warn: '!', error: 'x', info: 'i', bullet: '*', arrow: '->' };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function plural(n: number, word: string, many = `${word}s`): string {
  return `${n} ${n === 1 ? word : many}`;
}
