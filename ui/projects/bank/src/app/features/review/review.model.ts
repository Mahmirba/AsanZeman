import { normalizeDigits } from '@asanzeman/shared/jalali';
import type { BadgeVariant } from '@sbui/ui';
import type { BankUser } from '../../auth/bank-session.store';
import type { BranchRequest, RequestStatus } from '../../api/branch-requests.api';
import { inRevocation } from '../requests.model';

/** A step the branch can take on a request (4.1, 4.2). */
export type ReviewAction = 'take' | 'reject' | 'issue' | 'completeRevocation' | 'abandon' | 'forceRelease';

export const actionLabels: Readonly<Record<ReviewAction, string>> = {
  take: 'اقدام',
  reject: 'رد درخواست',
  issue: 'ثبت شمارهٔ ضمانت‌نامه',
  completeRevocation: 'تایید ابطال در فرانگین',
  abandon: 'لغو اقدام',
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
    if (status === 'PENDING_BRANCH_REVIEW' || status === 'REVOCATION_PENDING') actions.push('take');
    // «اقدام» puts the request, or its revocation (D73), in action: the holder finishes it, rejects it, or gives it back
    if (status === 'UNDER_ACTION' && mine) actions.push('issue', 'reject', 'abandon');
    if (status === 'REVOCATION_UNDER_ACTION' && mine) actions.push('completeRevocation', 'reject', 'abandon');
  }
  if (user?.role === 'admin' && row.lockedBy) actions.push('forceRelease');
  return actions;
}

/**
 * The button text of a step on this request, as the SRS names it: «رد درخواست صدور» on the request (UC-AZS-10),
 * «رد درخواست ابطال» on its revocation (UC-AZS-12, D73).
 */
export function actionLabel(action: ReviewAction, row: BranchRequest | null): string {
  if (!row || action !== 'reject') return actionLabels[action];
  return `رد درخواست ${inRevocation(row.request?.status) ? 'ابطال' : 'صدور'}`;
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
      return 'success';
    case 'REJECTED':
      return 'danger';
    case 'UNDER_ACTION':
    case 'REVOCATION_PENDING':
    case 'REVOCATION_UNDER_ACTION':
      return 'info';
    case 'PENDING_BRANCH_REVIEW':
    case 'REGISTERED_AT_AGENCY':
      return 'warning';
    default:
      return 'neutral';
  }
}
