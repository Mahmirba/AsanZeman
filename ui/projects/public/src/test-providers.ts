import { Provider } from '@angular/core';
import { API_URL } from '@asanzeman/shared/api/api-url';

/** Providers of every public unit test (angular.json, test.providersFile): the specs expect calls under /api. */
const testProviders: Provider[] = [{ provide: API_URL, useValue: '/api' }];

export default testProviders;