// Names from the link: escaped (kept as plain text) and limited in length.
import { describe, expect, it } from 'vitest';
import { cleanName, NAME_MAX, parseNames } from '../src/ui/names';

const none = { to: '', from: '' };

describe('names from the link hash', () => {
  it('reads to and from', () => {
    expect(parseNames('#to=Rafi&from=Asha', none)).toEqual({ to: 'Rafi', from: 'Asha' });
  });
  it('limits each name to 24 code points without cutting a surrogate pair', () => {
    expect(NAME_MAX).toBe(24);
    expect(cleanName('x'.repeat(500))).toHaveLength(24);
    const astral = cleanName('\u{1F9F5}'.repeat(40));
    expect(Array.from(astral)).toHaveLength(24);
    expect(astral).not.toMatch(/\p{Surrogate}/u);
  });
  it('keeps HTML as literal text (it is inserted with textContent)', () => {
    const { to } = parseNames('#to=' + encodeURIComponent('<b>a</b>'), none);
    expect(to).toBe('<b>a</b>');
  });
  it('drops control and direction-override characters', () => {
    expect(cleanName('a\u202Eb\u0000c\u2066d')).toBe('abcd');
  });
  it('an empty hash value overrides the configured name', () => {
    expect(parseNames('#to=', { to: 'Rafi', from: 'Asha' })).toEqual({ to: '', from: 'Asha' });
  });
  it('survives malformed percent encoding', () => {
    expect(() => parseNames('#to=%E0%A4%A&from=%', none)).not.toThrow();
  });
});
