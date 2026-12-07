import type { BadgeVariant } from '@sbui/ui';
import type { RequestSummary } from '../../../api/agency-requests.api';
import type { InquiryResult, InquiryRun, InquiryType } from '../../../api/customer-requests.api';

/** The nine inquiries, in the order the SRS lists them (5.1), named for the customer. */
export const inquiryTitles: Readonly<Record<InquiryType, string>> = {
  SABT_AHVAL: 'احراز هویت (ثبت احوال)',
  SHAHKAR: 'تطبیق شمارهٔ موبایل (شاهکار)',
  SEPAD: 'سامانهٔ سپاد',
  BLACKLIST: 'فهرست سیاه',
  SAMA_CHEQUE: 'چک‌های برگشتی (صیاد)',
  SAMAT: 'سامانهٔ سمات',
  BOARD_RELATION: 'سمت در هیئت‌مدیره',
  IMPORT_COMMITMENT: 'تعهدات وارداتی',
  EXPORT_COMMITMENT: 'تعهدات صادراتی',
};

export const inquiryOrder = Object.keys(inquiryTitles) as InquiryType[];

export const resultTexts: Readonly<Record<InquiryResult['result'], string>> = {
  PASSED: 'تأیید شد',
  NEGATIVE: 'تأیید نشد',
  FAILED: 'پاسخ نگرفت',
  SKIPPED: 'انجام نشد',
};

export const resultVariants: Readonly<Record<InquiryResult['result'], BadgeVariant>> = {
  PASSED: 'success',
  NEGATIVE: 'danger',
  FAILED: 'warning',
  SKIPPED: 'neutral',
};

/** Why an inquiry got no usable answer (the SRS says nobody is rejected for that: try again later). */
export const failureTexts: Readonly<Record<NonNullable<InquiryResult['failure']>, string>> = {
  TIMEOUT: 'زمان پاسخ‌گویی سرویس تمام شد',
  UNAVAILABLE: 'سرویس در دسترس نیست',
  CIRCUIT_OPEN: 'سرویس موقتاً در دسترس نیست',
  BAD_RESPONSE: 'پاسخ سرویس قابل استفاده نبود',
  CANCELLED: 'استعلام متوقف شد',
};

/** A row of the progress list: every inquiry, with its result once the run has one. */
export interface InquiryRow {
  readonly type: InquiryType;
  readonly title: string;
  readonly result: InquiryResult['result'] | null;
  readonly note: string;
}

export function inquiryRows(run: InquiryRun | null): InquiryRow[] {
  const byType = new Map((run?.inquiries ?? []).map((inquiry) => [inquiry.type, inquiry] as const));
  return inquiryOrder.map((type) => {
    const inquiry = byType.get(type);
    return {
      type,
      title: inquiryTitles[type],
      result: inquiry?.result ?? null,
      note: inquiry?.failure ? failureTexts[inquiry.failure] : '',
    };
  });
}

/** The inquiries run while an issuance request is still at the agency's step (backend `canBeInquired`). */
export function canInquire(request: Pick<RequestSummary, 'type' | 'status'> | null | undefined): boolean {
  return request?.type === 'ISSUANCE' && request.status === 'REGISTERED_AT_AGENCY';
}

/** The run is over (the panel stops polling). A STALE run is over too: it will not change. */
export function runIsOver(run: InquiryRun | null | undefined): boolean {
  return !!run && run.status !== 'RUNNING';
}

export const decisionTexts = {
  PROCEED: 'استعلام‌ها با موفقیت انجام شد و درخواست شما به مرحلهٔ بعد می‌رود.',
  BLOCKED: 'برخی استعلام‌ها پاسخ قابل استفاده‌ای نداشتند. هیچ درخواستی رد نشده است؛ کمی بعد دوباره تلاش کنید.',
  REJECT: 'درخواست شما رد شد.',
} as const;

/** The message under the list: the server's Persian text when it has one, else the default for the decision. */
export function runMessage(run: InquiryRun | null | undefined): string {
  if (!run || !runIsOver(run)) return '';
  if (run.status === 'STALE') return 'نتیجهٔ این بررسی قدیمی شده است؛ دوباره آن را شروع کنید.';
  if (run.message?.trim()) return run.message;
  return run.decision ? decisionTexts[run.decision] : '';
}
