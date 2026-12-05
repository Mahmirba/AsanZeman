import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AgencyProfileStore } from './agency-profile.store';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { store: TestBed.inject(AgencyProfileStore), backend: TestBed.inject(HttpTestingController) };
}

describe('AgencyProfileStore', () => {
  it('loads the profile once', () => {
    const { store, backend } = setup();
    store.ensureLoaded();
    store.ensureLoaded();
    backend.expectOne('/api/agency/profile').flush({ name: 'آژانس آسمان', code: '0042' });
    expect(store.profile()).toEqual({ name: 'آژانس آسمان', code: '0042' });
    store.ensureLoaded();
    backend.verify();
  });

  it('stays empty when the call fails, and may try again later', () => {
    const { store, backend } = setup();
    store.ensureLoaded();
    backend.expectOne('/api/agency/profile').flush({}, { status: 503, statusText: 'Unavailable' });
    expect(store.profile()).toBeNull();
    store.ensureLoaded();
    backend.expectOne('/api/agency/profile').flush({ name: 'x', code: '1' });
    expect(store.profile()?.code).toBe('1');
  });

  it('forgets the profile', () => {
    const { store, backend } = setup();
    store.ensureLoaded();
    backend.expectOne('/api/agency/profile').flush({ name: 'x', code: '1' });
    store.clear();
    expect(store.profile()).toBeNull();
  });
});
