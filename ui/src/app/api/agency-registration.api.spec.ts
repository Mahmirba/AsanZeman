import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AgencyRegistrationApi, branchOption } from './agency-registration.api';

describe('branchOption', () => {
  it('labels a branch with name, city and code', () => {
    expect(branchOption({ code: '0123', name: 'ولیعصر', city: 'تهران' })).toEqual({ value: '0123', label: 'ولیعصر - تهران (0123)' });
  });

  it('copes with missing name and city', () => {
    expect(branchOption({ code: '0456', name: 'سعدی' }).label).toBe('سعدی (0456)');
    expect(branchOption({ code: '0789' })).toEqual({ value: '0789', label: '0789' });
    expect(branchOption({})).toEqual({ value: '', label: '' });
  });
});

describe('AgencyRegistrationApi', () => {
  function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(AgencyRegistrationApi), backend: TestBed.inject(HttpTestingController) };
  }

  it('looks a customer up by national code', () => {
    const { api, backend } = setup();
    let customer: unknown;
    api.lookupCustomer('1000000011').subscribe((value) => (customer = value));
    const request = backend.expectOne('/api/agency/customers/lookup');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ nationalCode: '1000000011' });
    request.flush({ fullName: 'Ali Rezaei' });
    expect(customer).toEqual({ fullName: 'Ali Rezaei' });
    backend.verify();
  });

  it('searches branches and returns autocomplete options', () => {
    const { api, backend } = setup();
    let options: unknown;
    api.branches(' ولی ').subscribe((value) => (options = value));
    const request = backend.expectOne((r) => r.url === '/api/agency/branches');
    expect(request.request.params.get('q')).toBe('ولی');
    request.flush([{ code: '0123', name: 'ولیعصر', city: 'تهران' }]);
    expect(options).toEqual([{ value: '0123', label: 'ولیعصر - تهران (0123)' }]);
    backend.verify();
  });

  it('lists all branches for a blank query', () => {
    const { api, backend } = setup();
    api.branches('  ').subscribe();
    const request = backend.expectOne((r) => r.url === '/api/agency/branches');
    expect(request.request.params.has('q')).toBe(false);
    request.flush([]);
    backend.verify();
  });

  it('registers a request', () => {
    const { api, backend } = setup();
    let result: unknown;
    const body = { nationalCode: '1000000011', branchCode: '0123', amount: 1, dueDate: '1405/10/15' };
    api.register(body).subscribe((value) => (result = value));
    const request = backend.expectOne('/api/agency/requests');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(body);
    request.flush({ id: 'x', trackingCode: 'T', status: 'REGISTERED_AT_AGENCY' });
    expect(result).toEqual({ id: 'x', trackingCode: 'T', status: 'REGISTERED_AT_AGENCY' });
    backend.verify();
  });
});
