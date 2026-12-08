import { normalizeDigits } from '@asanzeman/shared/jalali';
import type { BadgeVariant } from '@sbui/ui';
import type { BankUser } from '../../auth/bank-session.store';
import type { BranchRequest, RequestStatus } from '../../api/branch-requests.api';

/** A step the branch can take on a request (4.1, 4.2). */
export type ReviewAction = 'take' | 'approve' | 'reject' | 'issue' | 'completeRevocation' | 'abandon' | 'forceRelease';

export const actionLabels: Readonly<Record<ReviewAction, string>> = {
  take: 'اقدام',
  approve: 'تایید درخواست',
  reject: 'رد درخواست',
  issue: 'ثبت شمارهٔ ضمانت‌نامه',
  completeRevocation: 'تایید ابطال در فرانگین',
  abandon: 'انصراف از درخواست',
  forceRelease: 'آزادسازی درخواست',
};

/** The request is held by this user. The backend names the holder by the user name in the token (`sub`). */
export function heldByMe(row: BranchRequest, user: BankUser | null): boolean {
  return !!user && !!row.lockedBy && row.lockedBy === user.name;
}

/** Someone else holds it: the request is read-only for this user (4.1). */
export function heldByOther(row: BranchRequest, user: BankUser | null): boolean {
  return !!row.lockedBy && !heldByMe(row, user);
}

/**
 * What this user may do now, in the order the buttons appear. The rules mirror the backend's (`Review`), which still
 * decides: the branch rule (`canAct`), then the status, then who holds the request. An admin may also free a request
 * someone holds, in any branch.
 */
export function availableActions(row: BranchRequest, user: BankUser | null): ReviewAction[] {
  const actions: ReviewAction[] = [];
  const status = row.request?.status;
  const mine = heldByMe(row, user);
  if (row.canAct && !heldByOther(row, user)) {
    if (status === 'PENDING_BRANCH_REVIEW') actions.push('take');
    if (status === 'UNDER_REVIEW' && mine) actions.push('approve', 'reject', 'abandon');
    if (status === 'UNDER_ACTION' && mine) {
      actions.push(row.request?.type === 'REVOCATION' ? 'completeRevocation' : 'issue', 'abandon');
    }
  }
  if (user?.role === 'admin' && row.lockedBy) actions.push('forceRelease');
  return actions;
}

/** «انصراف از درخواست» while in review, «لغو اقدام» while in action (D44). */
export function abandonLabel(row: BranchRequest): string {
  return row.request?.status === 'UNDER_ACTION' ? 'لغو اقدام' : actionLabels.abandon;
}

/**
 * The button text of a step on this request, as the SRS names it: «تایید/رد درخواست صدور» on an issuance request
 * (UC-AZS-10), «تایید/رد درخواست ابطال» on a revocation request (UC-AZS-12).
 */
export function actionLabel(action: ReviewAction, row: BranchRequest | null): string {
  if (!row) return actionLabels[action];
  const kind = row.request?.type === 'REVOCATION' ? 'ابطال' : 'صدور';
  switch (action) {
    case 'abandon':
      return abandonLabel(row);
    case 'approve':
      return `تایید درخواست ${kind}`;
    case 'reject':
      return `رد درخواست ${kind}`;
    default:
      return actionLabels[action];
  }
}

/** The guarantee number: 1 to 30 letters, digits, `-`, `/` or `_` (the contract's rule). */
export function guaranteeNumberError(value: string): string | null {
  const trimmed = normalizeDigits(value.trim());
  if (!trimmed) return 'شمارهٔ ضمانت‌نامه را وارد کنید.';
  return /^[A-Za-z0-9\-/_]{1,30}$/u.test(trimmed) ? null : 'شمارهٔ ضمانت‌نامه فقط حروف لاتین، رقم و - / _ و حداکثر ۳۰ نویسه است.';
}

/** The badge colour of a status, as in the public app. */
export function statusVariant(status: RequestStatus | undefined): BadgeVariant {
  switch (status) {
    case 'ISSUED':
    case 'COMPLETED':
      return 'success';
    case 'REJECTED':
      return 'danger';
    case 'UNDER_REVIEW':
    case 'UNDER_ACTION':
    case 'REVOCATION_PENDING':
      return 'info';
    case 'PENDING_BRANCH_REVIEW':
    case 'REGISTERED_AT_AGENCY':
      return 'warning';
    default:
      return 'neutral';
  }
}
