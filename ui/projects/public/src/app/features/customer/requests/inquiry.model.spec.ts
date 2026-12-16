import type { InquiryRun } from '../../../api/customer-requests.api';
import { canInquire, inquiryOrder, inquiryRows, inquiryTitles, runIsOver, runMessage } from './inquiry.model';

const run = (patch: Partial<InquiryRun>): InquiryRun => ({ runId: 'r1', status: 'RUNNING', inquiries: [], ...patch });

describe('inquiry model', () => {
  it('names all nine inquiries in Persian', () => {
    expect(inquiryOrder).toHaveLength(9);
    for (const type of inquiryOrder) expect(inquiryTitles[type]).toMatch(/[؀-ۿ]/u);
  });

  it('lists every inquiry, with results only for those that have one', () => {
    const rows = inquiryRows(run({ inquiries: [{ type: 'SHAHKAR', result: 'PASSED' }, { type: 'SEPAD', result: 'FAILED', failure: 'TIMEOUT' }] }));
    expect(rows).toHaveLength(9);
    expect(rows.find((r) => r.type === 'SHAHKAR')?.result).toBe('PASSED');
    const sepad = rows.find((r) => r.type === 'SEPAD');
    expect(sepad?.result).toBe('FAILED');
    expect(sepad?.note).toContain('زمان');
    expect(rows.find((r) => r.type === 'BLACKLIST')?.result).toBeNull();
    expect(inquiryRows(null).every((r) => r.result === null)).toBe(true);
  });

  it('says why Sepad was skipped, so a skip does not read as a failure', () => {
    const sepad = inquiryRows(run({ inquiries: [{ type: 'SEPAD', result: 'SKIPPED' }] })).find((r) => r.type === 'SEPAD');
    expect(sepad?.result).toBe('SKIPPED');
    expect(sepad?.note).toContain('۱۸ تا ۵۰');
    const passed = inquiryRows(run({ inquiries: [{ type: 'SHAHKAR', result: 'PASSED' }] })).find((r) => r.type === 'SHAHKAR');
    expect(passed?.note).toBe('');
  });

  it('allows inquiries only for an issuance still at the agency step', () => {
    expect(canInquire({ type: 'ISSUANCE', status: 'REGISTERED_AT_AGENCY' })).toBe(true);
    expect(canInquire({ type: 'ISSUANCE', status: 'PENDING_BRANCH_REVIEW' })).toBe(false);
    expect(canInquire({ type: 'REVOCATION', status: 'REGISTERED_AT_AGENCY' })).toBe(false);
    expect(canInquire(null)).toBe(false);
  });

  it('knows when a run is over, and says what the decision means', () => {
    expect(runIsOver(run({ status: 'RUNNING' }))).toBe(false);
    expect(runIsOver(run({ status: 'FINISHED' }))).toBe(true);
    expect(runIsOver(run({ status: 'STALE' }))).toBe(true);
    expect(runIsOver(null)).toBe(false);
    expect(runMessage(run({ status: 'RUNNING' }))).toBe('');
    expect(runMessage(run({ status: 'FINISHED', decision: 'PROCEED' }))).toContain('موفقیت');
    expect(runMessage(run({ status: 'FINISHED', decision: 'BLOCKED' }))).toContain('هیچ درخواستی رد نشده');
    expect(runMessage(run({ status: 'FINISHED', decision: 'REJECT', message: 'متن بانک' }))).toBe('متن بانک');
    expect(runMessage(run({ status: 'STALE' }))).toContain('قدیمی');
  });
});
