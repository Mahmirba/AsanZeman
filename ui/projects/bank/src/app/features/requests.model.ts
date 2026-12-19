import type { MultiselectOption } from '@sbui/forms';
import type { MyGridColumn } from '@sbui/patterns';
import { formatRials } from '@asanzeman/shared/amount';
import type { BranchRequest, QueueKind, RequestStatus } from '../api/branch-requests.api';

/** One review queue of the branch: issuance requests (SRS UC-AZS-10) or revocation requests (UC-AZS-12). */
export interface Queue {
  readonly kind: QueueKind;
  readonly title: string;
  readonly description: string;
  readonly empty: string;
  /** The statuses a search in this queue may pick; none picked is the queue itself, {@link inbox}. */
  readonly statuses: readonly MultiselectOption[];
  /** What the queue lists when no status is picked: its requests waiting for the branch or in action (D73). */
  readonly inbox: readonly RequestStatus[];
}

const inWork: readonly MultiselectOption[] = [
  { label: 'در انتظار بررسی شعبه', value: 'PENDING_BRANCH_REVIEW' },
  { label: 'در حال اقدام', value: 'UNDER_ACTION' },
];

const revocationInWork: readonly MultiselectOption[] = [
  { label: 'در انتظار بررسی درخواست ابطال ضمانت‌نامه', value: 'REVOCATION_PENDING' },
  { label: 'در حال اقدام ابطال', value: 'REVOCATION_UNDER_ACTION' },
];

export const queues: Readonly<Record<QueueKind, Queue>> = {
  ISSUANCE: {
    kind: 'ISSUANCE',
    title: 'بررسی درخواست صدور ضمانت‌نامه',
    description: 'درخواست‌های صدور که مشتری تکمیل کرده و منتظر شعبه‌اند. با «اقدام» درخواست در اختیار شما قرار می‌گیرد.',
    empty: 'درخواست صدوری در انتظار شعبه نیست.',
    statuses: [
      ...inWork,
      { label: 'ضمانت‌نامه صادر شده', value: 'ISSUED' },
      { label: 'در انتظار بررسی درخواست ابطال ضمانت‌نامه', value: 'REVOCATION_PENDING' },
      { label: 'رد شده', value: 'REJECTED' },
      { label: 'لغو شده', value: 'CANCELLED' },
      { label: 'ابطال شده', value: 'REVOKED' },
    ],
    inbox: ['PENDING_BRANCH_REVIEW', 'UNDER_ACTION'],
  },
  REVOCATION: {
    kind: 'REVOCATION',
    title: 'بررسی درخواست ابطال ضمانت‌نامه',
    description: 'درخواست‌های ابطالی که آژانس ثبت کرده است. ابطال در فرانگین انجام می‌شود و سپس اینجا تأیید می‌شود.',
    empty: 'درخواست ابطالی در انتظار شعبه نیست.',
    statuses: [...revocationInWork, { label: 'ابطال شده', value: 'REVOKED' }],
    inbox: ['REVOCATION_PENDING', 'REVOCATION_UNDER_ACTION'],
  },
};

/** Every status a request can have once it has reached the branch: the report's default, so it lists everything. */
export const reportStatuses: readonly MultiselectOption[] = [
  ...inWork,
  { label: 'ضمانت‌نامه صادر شده', value: 'ISSUED' },
  ...revocationInWork,
  { label: 'رد شده', value: 'REJECTED' },
  { label: 'لغو شده', value: 'CANCELLED' },
  { label: 'ابطال شده', value: 'REVOKED' },
];

/** The request is on its revocation stage, or ended there (D73): the report's «نوع» and the dialog's wording. */
export function inRevocation(status: RequestStatus | undefined): boolean {
  return status === 'REVOCATION_PENDING' || status === 'REVOCATION_UNDER_ACTION' || status === 'REVOKED';
}

/** The report's «نوع درخواست»: a revocation is a stage of the request, so it is the stage its status is in. */
export function stageLabel(status: RequestStatus | undefined): string {
  return inRevocation(status) ? 'ابطال ضمانت‌نامه' : 'صدور ضمانت‌نامه';
}

/** The queue for a route's data, issuance unless it says revocation. */
export function queueFor(kind: unknown): Queue {
  return kind === 'REVOCATION' ? queues.REVOCATION : queues.ISSUANCE;
}

const day = (jalali: string | undefined): string => (jalali ?? '').split(' ')[0];

/** The columns of the two queues (UC-AZS-10, 12). */
export const queueColumns: readonly MyGridColumn<BranchRequest>[] = [
  { id: 'trackingCode', header: 'کد رهگیری', value: (row) => row.request?.trackingCode ?? '', width: '13rem' },
  { id: 'status', header: 'وضعیت', value: (row) => row.request?.statusLabel ?? '', width: '11rem' },
  { id: 'lockedBy', header: 'در اختیار', value: (row) => row.lockedBy ?? '', width: '10rem' },
  { id: 'customerName', header: 'نام مشتری', value: (row) => row.request?.customerName ?? '' },
  { id: 'customerCif', header: 'شمارهٔ مشتری', value: (row) => row.request?.customerCif ?? '', width: '9rem' },
  { id: 'customerCode', header: 'کد ملی', value: (row) => row.request?.customerCode ?? '', width: '9rem' },
  { id: 'amount', header: 'مبلغ (ریال)', value: (row) => formatRials(row.request?.amount), align: 'end', width: '11rem' },
  { id: 'branch', header: 'شعبه', value: (row) => branchOf(row), width: '10rem' },
  { id: 'dueDate', header: 'سررسید', value: (row) => row.request?.dueDate ?? '', width: '8rem' },
  { id: 'registeredAt', header: 'تاریخ ثبت', value: (row) => day(row.request?.registeredAtJalali), width: '9rem' },
  { id: 'agency', header: 'آژانس', value: (row) => row.request?.agencyName ?? '', width: '10rem' },
];

/** The report's columns (UC-AZS-14): the queue's, with the type, the handling branch and the outcome. */
export const reportColumns: readonly MyGridColumn<BranchRequest>[] = [
  ...queueColumns.slice(0, 1),
  { id: 'type', header: 'نوع', value: (row) => stageLabel(row.request?.status), width: '9rem' },
  ...queueColumns.slice(1),
  { id: 'handlingBranch', header: 'شعبهٔ رسیدگی‌کننده', value: (row) => row.handlingBranch ?? '', width: '9rem' },
  { id: 'submittedAt', header: 'زمان تکمیل توسط مشتری', value: (row) => row.request?.submittedAtJalali ?? '', width: '11rem' },
  { id: 'rejectedAt', header: 'زمان رد توسط شعبه', value: (row) => row.request?.rejectedAtJalali ?? '', width: '11rem' },
  { id: 'issuedAt', header: 'زمان صدور', value: (row) => row.request?.issuedAtJalali ?? '', width: '11rem' },
  { id: 'revokedAt', header: 'زمان ابطال', value: (row) => row.request?.revokedAtJalali ?? '', width: '11rem' },
  { id: 'lastInquiry', header: 'آخرین وضعیت استعلام', value: (row) => row.request?.lastInquiryLabel ?? '', width: '11rem' },
  { id: 'mobile', header: 'موبایل مشتری', value: (row) => row.request?.customerMobile ?? '', width: '9rem' },
  { id: 'guaranteeNumber', header: 'شمارهٔ ضمانت‌نامه', value: (row) => row.guaranteeNumber ?? '', width: '10rem' },
  { id: 'rejectionReason', header: 'علت رد', value: (row) => row.rejectionReason ?? '', width: '12rem' },
  { id: 'rejectionComment', header: 'توضیحات رد', value: (row) => row.rejectionComment ?? '', width: '12rem' },
];

function branchOf(row: BranchRequest): string {
  const r = row.request;
  if (!r) return '';
  return r.branchName ? `${r.branchName} (${r.branchCode ?? ''})` : (r.branchCode ?? '');
}
