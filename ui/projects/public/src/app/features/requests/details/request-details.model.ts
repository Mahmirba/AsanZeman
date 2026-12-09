import type { BadgeVariant } from '@sbui/ui';
import type { RequestSummary } from '../../../api/agency-requests.api';

/**
 * What the agency can still do with a request (SRS 4.2, D66): `cancel` («انصراف») until a branch user takes it;
 * `revoke` (a new REVOCATION request) once one is working on it («در حال اقدام») or it is issued; nothing while a
 * revocation is pending (D65), or once it is finished. The server decides again under its row lock; this only decides
 * which button to show.
 */
export type RequestAction = 'cancel' | 'revoke' | null;

export function requestAction(request: Pick<RequestSummary, 'type' | 'status'>): RequestAction {
  if (request.type !== 'ISSUANCE') return null;
  switch (request.status) {
    case 'REGISTERED_AT_AGENCY':
    case 'PENDING_BRANCH_REVIEW':
      return 'cancel';
    case 'UNDER_ACTION':
    case 'ISSUED':
      return 'revoke';
    default:
      return null;
  }
}

export const actionTexts = {
  cancel: {
    button: 'ثبت درخواست انصراف',
    title: 'ثبت درخواست انصراف',
    description: 'درخواست لغو می‌شود و برای مشتری پیامک ارسال می‌شود. این کار قابل بازگشت نیست.',
    confirm: 'ثبت درخواست انصراف',
  },
  revoke: {
    button: 'ثبت درخواست ابطال',
    title: 'ثبت درخواست ابطال',
    description: 'یک درخواست ابطال با کد رهگیری جدید ثبت می‌شود و به شعبه می‌رسد.',
    confirm: 'ثبت درخواست ابطال',
  },
} as const;

/** The badge colour of a status: done well, waiting, in progress, or ended badly. */
export function statusVariant(status: RequestSummary['status']): BadgeVariant {
  switch (status) {
    case 'ISSUED':
    case 'COMPLETED':
      return 'success';
    case 'REJECTED':
      return 'danger';
    case 'CANCELLED':
    case 'REVOKED':
      return 'neutral';
    case 'UNDER_ACTION':
    case 'REVOCATION_PENDING':
      return 'info';
    case 'REGISTERED_AT_AGENCY':
    case 'PENDING_BRANCH_REVIEW':
      return 'warning';
    default:
      return 'neutral';
  }
}
