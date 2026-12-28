// Names from the link hash (#to=Rafi&from=Asha). Pure, so it can be unit tested.
// The result is plain text: insert it with textContent only.

export const NAME_MAX = 24;

export interface Names { to: string; from: string }

/** trims, drops control and direction-override characters, keeps at most 24 characters */
export function cleanName(value: string): string {
  const plain = value
    .replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  // by code point, so a surrogate pair is never cut in half
  return Array.from(plain).slice(0, NAME_MAX).join('').trim();
}

/** A name given in the hash overrides the configured one, even when it is empty. */
export function parseNames(hash: string, defaults: Readonly<Names>): Names {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  return {
    to: cleanName(params.get('to') ?? defaults.to),
    from: cleanName(params.get('from') ?? defaults.from),
  };
}
