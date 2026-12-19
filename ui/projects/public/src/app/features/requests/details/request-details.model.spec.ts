import { actionTexts, requestAction, statusVariant } from './request-details.model';

describe('requestAction', () => {
  it('lets the agency withdraw a request until a branch user takes it (D66, D73)', () => {
    expect(requestAction({ status: 'REGISTERED_AT_AGENCY' })).toBe('cancel');
    expect(requestAction({ status: 'PENDING_BRANCH_REVIEW' })).toBe('cancel');
  });

  it('asks for a revocation only once it is issued (D73)', () => {
    expect(requestAction({ status: 'ISSUED' })).toBe('revoke');
  });

  it('offers nothing while a branch user works on it, or while its revocation is open (D73)', () => {
    expect(requestAction({ status: 'UNDER_ACTION' })).toBeNull();
    expect(requestAction({ status: 'REVOCATION_PENDING' })).toBeNull();
    expect(requestAction({ status: 'REVOCATION_UNDER_ACTION' })).toBeNull();
  });

  it('offers nothing for finished requests', () => {
    for (const status of ['REJECTED', 'CANCELLED', 'REVOKED'] as const) {
      expect(requestAction({ status })).toBeNull();
    }
  });

  it('offers nothing when the status is unknown', () => {
    expect(requestAction({})).toBeNull();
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
    expect(statusVariant('REJECTED')).toBe('danger');
    expect(statusVariant('UNDER_ACTION')).toBe('info');
    expect(statusVariant('REVOCATION_PENDING')).toBe('info');
    expect(statusVariant('REVOCATION_UNDER_ACTION')).toBe('info');
    expect(statusVariant('REGISTERED_AT_AGENCY')).toBe('warning');
    expect(statusVariant('PENDING_BRANCH_REVIEW')).toBe('warning');
    expect(statusVariant('CANCELLED')).toBe('neutral');
    expect(statusVariant('REVOKED')).toBe('neutral');
    expect(statusVariant(undefined)).toBe('neutral');
  });
});
