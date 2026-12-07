import { RequestSummary } from '../../../api/agency-requests.api';
import { canContinue, emptyCustomerFilters, filterRows } from './customer-requests.page';

const rows: RequestSummary[] = [
  { id: 'a', trackingCode: '0123004205090800011', type: 'ISSUANCE', status: 'REGISTERED_AT_AGENCY', registeredAtJalali: '1405/09/08 10:00:00' },
  { id: 'b', trackingCode: '0123004205091000002', type: 'ISSUANCE', status: 'ISSUED', registeredAtJalali: '1405/09/10 09:00:00' },
  { id: 'c', trackingCode: '0123004205091200003', type: 'REVOCATION', status: 'REGISTERED_AT_AGENCY', registeredAtJalali: '1405/09/12 08:00:00' },
];

describe('customer requests search (UC-AZS-9, alternative flow 13)', () => {
  it('keeps every row without filters', () => {
    expect(filterRows(rows, emptyCustomerFilters).map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('filters by status, tracking code (Persian digits too) and the registration window', () => {
    expect(filterRows(rows, { ...emptyCustomerFilters, status: ['ISSUED'] }).map((r) => r.id)).toEqual(['b']);
    expect(filterRows(rows, { ...emptyCustomerFilters, trackingCode: ' ۰۰۰۳ ' }).map((r) => r.id)).toEqual(['c']);
    // 2026-11-30 is 1405/09/09; 2026-12-02 is 1405/09/11
    expect(filterRows(rows, { ...emptyCustomerFilters, registeredFrom: '2026-11-30' }).map((r) => r.id)).toEqual(['b', 'c']);
    expect(filterRows(rows, { ...emptyCustomerFilters, registeredTo: '2026-12-02' }).map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('offers «ادامه عملیات» only on an issuance request that waits for the customer', () => {
    expect(rows.map(canContinue)).toEqual([true, false, false]);
  });
});
