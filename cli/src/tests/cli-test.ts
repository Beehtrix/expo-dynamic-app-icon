import * as fs from 'fs';
import * as path from 'path';

import { run } from '../index';
import { detectColor } from '../ui';
import { captureOutput } from './fixtures';

describe('cli', () => {
  it('prints help with examples', async () => {
    const c = captureOutput();
    expect(await run([], c.io)).toBe(0);
    expect(c.out).toContain('Usage: npx expo-dynamic-app-icon <command>');
    expect(c.out).toContain('Examples');
    for (const topic of ['doctor', 'generate']) {
      const h = captureOutput();
      expect(await run(['help', topic], h.io)).toBe(0);
      expect(h.out).toContain(`Usage: npx expo-dynamic-app-icon ${topic}`);
      const h2 = captureOutput();
      expect(await run([topic, '--help'], h2.io)).toBe(0);
      expect(h2.out).toBe(h.out);
    }
  });

  it('prints the package version', async () => {
    const c = captureOutput();
    expect(await run(['--version'], c.io)).toBe(0);
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'package.json'), 'utf8'));
    expect(c.out.trim()).toBe(pkg.version);
  });

  it('exits 2 on unknown commands and flags', async () => {
    const c = captureOutput();
    expect(await run(['dcotor'], c.io)).toBe(2);
    expect(c.err).toContain('Unknown command "dcotor"');
    expect(await run(['doctor', '--nope'], captureOutput().io)).toBe(2);
    expect(await run(['help', 'nope'], captureOutput().io)).toBe(2);
  });

  it('honours NO_COLOR and FORCE_COLOR', () => {
    expect(detectColor({ isTTY: true }, { NO_COLOR: '1' })).toBe(false);
    expect(detectColor({ isTTY: false }, { FORCE_COLOR: '1' })).toBe(true);
    expect(detectColor({ isTTY: true }, {})).toBe(true);
    expect(detectColor({ isTTY: false }, {})).toBe(false);
  });
});
