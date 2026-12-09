import { androidResourceName, compareVersions, findCollisions, suggestKey, validateKey } from '../rules';

const codes = (key: string, legacyAndroid = false) => validateKey(key, { legacyAndroid }).map((p) => `${p.level}:${p.code}`);

describe('validateKey', () => {
  it('accepts simple keys', () => {
    expect(codes('summer')).toEqual([]);
    expect(codes('Dark_2')).toEqual([]);
  });

  it('rejects characters Android component names and the iOS build setting cannot hold', () => {
    expect(codes('my-icon')).toContain('error:key-invalid-chars');
    expect(codes('my icon')).toContain('error:key-invalid-chars');
    expect(codes('über')).toContain('error:key-invalid-chars');
  });

  it('rejects the reserved DEFAULT name in any case', () => {
    expect(codes('default')).toContain('error:key-reserved');
    expect(codes('DEFAULT')).toContain('error:key-reserved');
  });

  it('treats a leading digit as an error only for plain Android PNG icons', () => {
    expect(codes('2024')).toEqual(['warning:key-leading-digit']);
    expect(codes('2024', true)).toEqual(['error:key-leading-digit']);
  });

  it('protects the primary launcher icon resource', () => {
    expect(codes('ic_launcher', true)).toContain('error:key-shadows-launcher');
    expect(codes('ic_launcher')).toEqual([]);
  });
});

describe('findCollisions', () => {
  it('finds case-insensitive and sanitised collisions once each', () => {
    const result = findCollisions(['Dark', 'dark', 'light', 'blue_1', 'blue-1']);
    expect(result).toHaveLength(2);
    expect(result[0].keys).toEqual(['Dark', 'dark']);
    expect(result[1].keys).toEqual(['blue_1', 'blue-1']);
  });
  it('is empty for distinct keys', () => {
    expect(findCollisions(['a', 'b'])).toEqual([]);
  });
});

describe('helpers', () => {
  it('mirrors the plugin resource naming', () => {
    expect(androidResourceName('My-Icon')).toBe('my_icon');
  });
  it('suggests a valid key', () => {
    expect(suggestKey('my-icon')).toBe('myIcon');
    expect(suggestKey('2024 xmas')).toBe('icon2024Xmas');
    expect(validateKey(suggestKey('hello world!'))).toEqual([]);
  });
  it('compares versions', () => {
    expect(compareVersions('3.0.2', '3.0.2')).toBe(0);
    expect(compareVersions('3.0.10', '3.0.2')).toBe(1);
    expect(compareVersions('4.0.0-beta.1', '4.0.0')).toBe(0);
    expect(compareVersions('3.9.9', '4.0.0')).toBe(-1);
  });
});
