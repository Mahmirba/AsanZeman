/** Test helper: an unsigned JWT with the given payload (the UI never checks signatures). */
export function fakeJwt(payload: Record<string, unknown>): string {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  const body = btoa(String.fromCharCode(...json)).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
  return `e30.${body}.sig`;
}

/** A token for an agency that expires `seconds` from now (negative = already expired). */
export function agencyToken(seconds = 900, role = 'AGENCY'): string {
  return fakeJwt({ sub: 'Sky Travel', uid: 'u-1', role, exp: Math.floor(Date.now() / 1000) + seconds });
}

/** A token for a customer (the subject is the national code); `seconds` as for `agencyToken`. */
export function customerToken(seconds = 1800): string {
  return fakeJwt({ sub: '1000000011', uid: 'c-1', role: 'CUSTOMER', exp: Math.floor(Date.now() / 1000) + seconds });
}
