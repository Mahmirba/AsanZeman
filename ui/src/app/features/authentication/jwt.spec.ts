import { jwtClaims, tokenExpired } from './jwt';

function token(payload: unknown): string {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  const body = btoa(String.fromCharCode(...json)).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
  return `e30.${body}.sig`;
}

describe('jwtClaims', () => {
  it('reads the payload, including Persian text', () => {
    expect(jwtClaims(token({ sub: 'آژانس', role: 'AGENCY' }))).toEqual({ sub: 'آژانس', role: 'AGENCY' });
  });

  it('returns null for a token that is not three parts', () => {
    expect(jwtClaims('abc')).toBeNull();
  });

  it('returns null when the payload is not JSON', () => {
    expect(jwtClaims('a.!!!.c')).toBeNull();
  });

  it('returns null when the payload is not an object', () => {
    expect(jwtClaims(token([1, 2]))).toBeNull();
    expect(jwtClaims(token('text'))).toBeNull();
  });
});

describe('tokenExpired', () => {
  const now = 1_700_000_000_000;

  it('is false while the token is valid beyond the skew', () => {
    expect(tokenExpired(token({ exp: now / 1000 + 600 }), now)).toBe(false);
  });

  it('is true once the expiry has passed', () => {
    expect(tokenExpired(token({ exp: now / 1000 - 1 }), now)).toBe(true);
  });

  it('is true inside the skew window', () => {
    expect(tokenExpired(token({ exp: now / 1000 + 5 }), now)).toBe(true);
  });

  it('is true when there is no readable expiry', () => {
    expect(tokenExpired(token({}), now)).toBe(true);
    expect(tokenExpired('garbage', now)).toBe(true);
  });
});
