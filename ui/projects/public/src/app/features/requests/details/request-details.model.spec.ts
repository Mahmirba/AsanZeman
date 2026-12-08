import { actionTexts, requestAction, statusVariant } from './request-details.model';

describe('requestAction', () => {
  it('lets the agency withdraw a request until it is issued, also once the branch approved it (D64)', () => {
    expect(requestAction({ type: 'ISSUANCE', status: 'REGISTERED_AT_AGENCY' })).toBe('cancel');
    expect(requestAction({ type: 'ISSUANCE', status: 'PENDING_BRANCH_REVIEW' })).toBe('cancel');
    expect(requestAction({ type: 'ISSUANCE', status: 'UNDER_ACTION' })).toBe('cancel');
  });

  it('asks for a revocation only for an issued guarantee', () => {
    expect(requestAction({ type: 'ISSUANCE', status: 'ISSUED' })).toBe('revoke');
  });

  it('offers nothing while the branch is reviewing the request or its revocation (D65)', () => {
    expect(requestAction({ type: 'ISSUANCE', status: 'UNDER_REVIEW' })).toBeNull();
    expect(requestAction({ type: 'ISSUANCE', status: 'REVOCATION_PENDING' })).toBeNull();
  });

  it('offers nothing for finished requests', () => {
    for (const status of ['REJECTED', 'CANCELLED', 'REVOKED', 'COMPLETED'] as const) {
      expect(requestAction({ type: 'ISSUANCE', status })).toBeNull();
    }
  });

  it('offers nothing for a revocation request, whatever its status', () => {
    expect(requestAction({ type: 'REVOCATION', status: 'PENDING_BRANCH_REVIEW' })).toBeNull();
    expect(requestAction({ type: 'REVOCATION', status: 'ISSUED' })).toBeNull();
  });

  it('offers nothing when the type or status is unknown', () => {
    expect(requestAction({})).toBeNull();
    expect(requestAction({ type: 'ISSUANCE' })).toBeNull();
  });
});

describe('actionTexts', () => {
  it('has Persian texts for both actions', () => {
    expect(actionTexts.cancel.button).toBe('ثبت درخواست انصراف');
    expect(actionTexts.revoke.button).toBe('ثبت درخواست ابطال');
    for (const action of ['cancel', 'revoke'] as const) {
      const text = actionTexts[action];
      expect(text.button).toBeTruthy();
      expect(text.title).toBeTruthy();
      expect(text.description).toBeTruthy();
      expect(text.confirm).toBeTruthy();
    }
  });
});

describe('statusVariant', () => {
  it('colours done, waiting, working and failed requests', () => {
    expect(statusVariant('ISSUED')).toBe('success');
    expect(statusVariant('COMPLETED')).toBe('success');
    expect(statusVariant('REJECTED')).toBe('danger');
    expect(statusVariant('UNDER_REVIEW')).toBe('info');
    expect(statusVariant('UNDER_ACTION')).toBe('info');
    expect(statusVariant('REVOCATION_PENDING')).toBe('info');
    expect(statusVariant('REGISTERED_AT_AGENCY')).toBe('warning');
    expect(statusVariant('PENDING_BRANCH_REVIEW')).toBe('warning');
    expect(statusVariant('CANCELLED')).toBe('neutral');
    expect(statusVariant('REVOKED')).toBe('neutral');
    expect(statusVariant(undefined)).toBe('neutral');
  });
});
