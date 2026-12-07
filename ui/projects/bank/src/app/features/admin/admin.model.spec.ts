import { agencyBody, agencyDraft, matching, nationalIdOf, pageOf, reasonBody, reasonDraft, registrationBody, toggledAgency, toggledReason } from './admin.model';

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
    expect(agencyBody({ ...ok, name: ' ' })).toContain('نام آژانس');
    expect(agencyBody({ ...ok, mobile: '0912' })).toContain('موبایل');
  });

  it('checks the national ID searched for, in Latin digits (D61)', () => {
    expect(nationalIdOf(' ۱۰۱۰۱۲۳۴۵۶۷ ')).toEqual({ nationalId: '10101234567' });
    expect(nationalIdOf('0012345678')).toEqual({ nationalId: '0012345678' });
    expect(nationalIdOf(' ')).toContain('وارد کنید');
    expect(nationalIdOf('123')).toContain('۱۰ یا ۱۱ رقم');
    expect(nationalIdOf('101012345678')).toContain('۱۰ یا ۱۱ رقم');
  });

  it('registers the agency found with an optional mobile', () => {
    expect(registrationBody('10101234567', '')).toEqual({ nationalId: '10101234567', mobile: null });
    expect(registrationBody('10101234567', '۰۹۱۲۱۲۳۴۵۶۷')).toEqual({ nationalId: '10101234567', mobile: '09121234567' });
    expect(registrationBody('10101234567', '0912')).toContain('موبایل');
  });

  it('builds and checks a rejection reason', () => {
    expect(reasonDraft(null)).toEqual({ kind: 'ISSUANCE', text: '', sortOrder: '0', active: true });
    expect(reasonDraft({ id: 'r', kind: 'REVOCATION', text: 't', sortOrder: 3, active: true }).kind).toBe('REVOCATION');
    expect(reasonBody({ kind: 'REVOCATION', text: ' Still in use ', sortOrder: '۲', active: false }))
      .toEqual({ kind: 'REVOCATION', text: 'Still in use', sortOrder: 2, active: false });
    expect(reasonBody({ kind: 'ISSUANCE', text: 'a', sortOrder: '', active: true })).toMatchObject({ sortOrder: 0 });
    expect(reasonBody({ kind: 'ISSUANCE', text: '', sortOrder: '1', active: true })).toContain('فیلد اجباری');
    expect(reasonBody({ kind: 'ISSUANCE', text: 'x'.repeat(51), sortOrder: '1', active: true })).toContain('حداکثر');
    expect(reasonBody({ kind: 'ISSUANCE', text: 'x'.repeat(50), sortOrder: '1', active: true })).toMatchObject({ text: 'x'.repeat(50) });
    expect(reasonBody({ kind: 'ISSUANCE', text: 'a', sortOrder: '-1', active: true })).toContain('ترتیب');
  });

  it('refuses the same reason twice in one kind, but not in the other kind or for the reason itself', () => {
    const others = [{ id: 'r1', kind: 'ISSUANCE', text: 'وثیقه  معتبر نیست', sortOrder: 0, active: true }];
    const draft = { kind: 'ISSUANCE' as const, text: ' وثیقه معتبر نیست ', sortOrder: '0', active: true };
    expect(reasonBody(draft, others)).toBe('دلیل رد درخواست تکراری است.');
    expect(reasonBody(draft, others, 'r1')).toMatchObject({ text: 'وثیقه معتبر نیست' });
    expect(reasonBody({ ...draft, kind: 'REVOCATION' }, others)).toMatchObject({ kind: 'REVOCATION' });
  });

  it('switches an agency or a reason on and off, keeping the rest', () => {
    expect(toggledAgency({ id: 'a', cif: '9001', code: '0042', name: 'Sky', mobile: null, active: true }))
      .toEqual({ cif: '9001', code: '0042', name: 'Sky', mobile: null, active: false });
    expect(toggledAgency({ id: 'a', active: false })).toEqual({ cif: '', code: '', name: '', mobile: null, active: true });
    expect(toggledReason({ id: 'r', kind: 'REVOCATION', text: 't', sortOrder: 3, active: false }))
      .toEqual({ kind: 'REVOCATION', text: 't', sortOrder: 3, active: true });
    expect(toggledReason({ id: 'r' })).toEqual({ kind: 'ISSUANCE', text: '', sortOrder: 0, active: true });
  });

  it('searches a list by any field, with Persian digits too', () => {
    const rows = [{ n: 'Sky Travel', c: '0042' }, { n: 'Blue', c: '0050' }];
    expect(matching(rows, '۰۰۵', (r) => [r.n, r.c])).toEqual([rows[1]]);
    expect(matching(rows, ' sky ', (r) => [r.n, null])).toEqual([rows[0]]);
    expect(matching(rows, '', (r) => [r.n])).toEqual(rows);
  });

  it('pages a list on screen', () => {
    expect(pageOf([1, 2, 3, 4, 5], 2, 2)).toEqual({ rows: [3, 4], total: 5 });
    expect(pageOf([1, 2], 0, 10)).toEqual({ rows: [1, 2], total: 2 });
  });
});
