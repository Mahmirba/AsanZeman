import type { BankUser } from '../../auth/bank-session.store';
import type { BranchRequest } from '../../api/branch-requests.api';
import { abandonLabel, actionLabel, availableActions, guaranteeNumberError, heldByMe, heldByOther, statusVariant } from './review.model';

const ali: BankUser = { id: 'u-1', name: 'ali', role: 'branch', branchCode: '0123' };
const admin: BankUser = { id: 'u-9', name: 'boss', role: 'admin', branchCode: '0001' };

function row(status: string, extra: Partial<BranchRequest> = {}, type = 'ISSUANCE'): BranchRequest {
  return { canAct: true, request: { status, type } as BranchRequest['request'], ...extra };
}

describe('review rules', () => {
  it('offers «اقدام» on a waiting request of the branch', () => {
    expect(availableActions(row('PENDING_BRANCH_REVIEW'), ali)).toEqual(['take']);
    expect(availableActions(row('PENDING_BRANCH_REVIEW', { canAct: false }), ali)).toEqual([]);
  });

  it('lets the holder approve, reject or give back a request in review', () => {
    expect(availableActions(row('UNDER_REVIEW', { lockedBy: 'ali' }), ali)).toEqual(['approve', 'reject', 'abandon']);
  });

  it('lets the holder issue an issuance, or complete a revocation, in action', () => {
    expect(availableActions(row('UNDER_ACTION', { lockedBy: 'ali' }), ali)).toEqual(['issue', 'abandon']);
    expect(availableActions(row('UNDER_ACTION', { lockedBy: 'ali' }, 'REVOCATION'), ali)).toEqual(['completeRevocation', 'abandon']);
  });

  it('makes a request someone else holds read-only, except that an admin may free it', () => {
    const held = row('UNDER_REVIEW', { lockedBy: 'reza' });
    expect(heldByOther(held, ali)).toBe(true);
    expect(heldByMe(held, ali)).toBe(false);
    expect(availableActions(held, ali)).toEqual([]);
    expect(availableActions(held, admin)).toEqual(['forceRelease']);
    expect(availableActions(held, null)).toEqual([]);
  });

  it('offers nothing on a finished request', () => {
    expect(availableActions(row('ISSUED'), ali)).toEqual([]);
    expect(availableActions({ canAct: true }, ali)).toEqual([]);
  });

  it('names the give-back step by the status (D44)', () => {
    expect(abandonLabel(row('UNDER_ACTION'))).toBe('لغو اقدام');
    expect(abandonLabel(row('UNDER_REVIEW'))).toBe('انصراف از درخواست');
    expect(actionLabel('abandon', row('UNDER_ACTION'))).toBe('لغو اقدام');
  });

  it('names approval and rejection after the kind of request, as the SRS does', () => {
    const issuance = row('UNDER_REVIEW');
    const revocation = { ...issuance, request: { ...issuance.request, type: 'REVOCATION' as const } };
    expect(actionLabel('approve', issuance)).toBe('تایید درخواست صدور');
    expect(actionLabel('reject', issuance)).toBe('رد درخواست صدور');
    expect(actionLabel('approve', revocation)).toBe('تایید درخواست ابطال');
    expect(actionLabel('reject', revocation)).toBe('رد درخواست ابطال');
    expect(actionLabel('take', issuance)).toBe('اقدام');
    expect(actionLabel('approve', null)).toBe('تایید درخواست');
  });

  it('checks the guarantee number as the contract does, in any digit script', () => {
    expect(guaranteeNumberError('  ')).toContain('وارد کنید');
    expect(guaranteeNumberError('G-1405/۱۲_3')).toBeNull();
    expect(guaranteeNumberError('ضمانت')).toContain('حروف لاتین');
    expect(guaranteeNumberError('x'.repeat(31))).toContain('۳۰');
  });

  it('colours the statuses', () => {
    expect(statusVariant('ISSUED')).toBe('success');
    expect(statusVariant('COMPLETED')).toBe('success');
    expect(statusVariant('REJECTED')).toBe('danger');
    expect(statusVariant('UNDER_ACTION')).toBe('info');
    expect(statusVariant('REVOCATION_PENDING')).toBe('info');
    expect(statusVariant('PENDING_BRANCH_REVIEW')).toBe('warning');
    expect(statusVariant('REVOKED')).toBe('neutral');
    expect(statusVariant(undefined)).toBe('neutral');
  });
});
