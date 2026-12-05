import { agencyBody, agencyDraft, pageOf, reasonBody, reasonDraft } from './admin.model';

describe('admin forms', () => {
  it('starts an agency form empty or from the agency', () => {
    expect(agencyDraft(null)).toEqual({ cif: '', code: '', name: '', mobile: '', active: true });
    expect(agencyDraft({ id: 'a', cif: '9001', code: '0042', name: 'Sky', mobile: null, active: false }).active).toBe(false);
  });

  it('builds the agency body with Latin digits and an optional mobile', () => {
    expect(agencyBody({ cif: ' ۹۰۰۱ ', code: '۰۰۴۲', name: ' Sky ', mobile: '', active: true }))
      .toEqual({ cif: '9001', code: '0042', name: 'Sky', mobile: null, active: true });
    expect(agencyBody({ cif: '9001', code: '0042', name: 'Sky', mobile: '09121234567', active: true }))
      .toMatchObject({ mobile: '09121234567' });
  });

  it('says what is wrong with an agency', () => {
    const ok = { cif: '9001', code: '0042', name: 'Sky', mobile: '', active: true };
    expect(agencyBody({ ...ok, cif: '' })).toContain('شمارهٔ مشتری');
    expect(agencyBody({ ...ok, code: '42' })).toContain('چهار رقم');
    expect(agencyBody({ ...ok, name: ' ' })).toContain('نام آژانس');
    expect(agencyBody({ ...ok, mobile: '0912' })).toContain('موبایل');
  });

  it('builds and checks a rejection reason', () => {
    expect(reasonDraft(null)).toEqual({ kind: 'ISSUANCE', text: '', sortOrder: '0', active: true });
    expect(reasonDraft({ id: 'r', kind: 'REVOCATION', text: 't', sortOrder: 3, active: true }).kind).toBe('REVOCATION');
    expect(reasonBody({ kind: 'REVOCATION', text: ' Still in use ', sortOrder: '۲', active: false }))
      .toEqual({ kind: 'REVOCATION', text: 'Still in use', sortOrder: 2, active: false });
    expect(reasonBody({ kind: 'ISSUANCE', text: 'a', sortOrder: '', active: true })).toMatchObject({ sortOrder: 0 });
    expect(reasonBody({ kind: 'ISSUANCE', text: '', sortOrder: '1', active: true })).toContain('متن دلیل');
    expect(reasonBody({ kind: 'ISSUANCE', text: 'a', sortOrder: '-1', active: true })).toContain('ترتیب');
  });

  it('pages a list on screen', () => {
    expect(pageOf([1, 2, 3, 4, 5], 2, 2)).toEqual({ rows: [3, 4], total: 5 });
    expect(pageOf([1, 2], 0, 10)).toEqual({ rows: [1, 2], total: 2 });
  });
});
