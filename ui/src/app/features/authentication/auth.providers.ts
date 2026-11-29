import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { authInterceptor, authorizationLoader } from './current-user.store';
import { provideAuthorization } from '@sbui/platform/authz';

/** Keep HTTP authentication and the authorization loader connected to the same identity store. */
export function provideTokenAuthentication() {
  return [provideAuthorization(authorizationLoader), provideHttpClient(withInterceptors([authInterceptor]))];
}
