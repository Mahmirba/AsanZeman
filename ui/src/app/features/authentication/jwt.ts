/** Claims of a JWT's payload, or null when the token is malformed. The signature is checked by the backend, never here. */
export function jwtClaims(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/gu, '+').replace(/_/gu, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** True when the token has no readable expiry or expires within `skewSeconds` (default 10). */
export function tokenExpired(token: string, nowMs: number = Date.now(), skewSeconds = 10): boolean {
  const exp = jwtClaims(token)?.['exp'];
  return typeof exp !== 'number' || exp * 1000 <= nowMs + skewSeconds * 1000;
}
