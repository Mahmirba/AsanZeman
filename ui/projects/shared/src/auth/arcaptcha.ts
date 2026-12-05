import { Injectable } from '@angular/core';

/**
 * Supplies the one-time ARcaptcha token the backend verifies before every login (D37, fail closed).
 *
 * This default is for development only: the local backend runs against fake services that accept any token.
 * Before production, provide an implementation that renders the bank's ARcaptcha widget
 * (challenge.sb24.ir, site key per panel) and resolves with the token the user earns.
 */
@Injectable({ providedIn: 'root' })
export class ArcaptchaProvider {
  token(): Promise<string> {
    return Promise.resolve('dev-arcaptcha-token');
  }
}
