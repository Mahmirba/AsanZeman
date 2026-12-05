/** Test helper: an unsigned JWT with the given payload (the UI never checks signatures). */
export function fakeJwt(payload: Record<string, unknown>): string {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  const body = btoa(String.fromCharCode(...json)).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
  return `e30.${body}.sig`;
}

/** A bank token that expires `seconds` from now (negative = already expired). */
export function bankToken(role = 'BRANCH', seconds = 900, sub = 'ali'): string {
  return fakeJwt({ sub, uid: 'u-1', role, branch_code: '0123', exp: Math.floor(Date.now() / 1000) + seconds });
}
