/** The nine inquiries (SRS 5.1) and their results, named alike in every panel. */
export type InquiryCode =
  | 'SABT_AHVAL'
  | 'SHAHKAR'
  | 'SEPAD'
  | 'BLACKLIST'
  | 'SAMA_CHEQUE'
  | 'SAMAT'
  | 'BOARD_RELATION'
  | 'IMPORT_COMMITMENT'
  | 'EXPORT_COMMITMENT';
export type InquiryResultCode = 'PASSED' | 'NEGATIVE' | 'FAILED' | 'SKIPPED';
export type InquiryBadge = 'success' | 'danger' | 'warning' | 'neutral';

/** The nine inquiries, in the order the SRS lists them. */
export const inquiryTitles: Readonly<Record<InquiryCode, string>> = {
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

/** SKIPPED is not a failure: the inquiry does not apply to this customer (D3), so it is «لازم نیست». */
export const resultTexts: Readonly<Record<InquiryResultCode, string>> = {
  PASSED: 'تأیید شد',
  NEGATIVE: 'تأیید نشد',
  FAILED: 'پاسخ نگرفت',
  SKIPPED: 'لازم نیست',
};

/** Why an inquiry is skipped. Only Sepad ever is: it applies to men aged 18 to 50, by Sabte Ahval's answer. */
export const skippedNotes: Readonly<Partial<Record<InquiryCode, string>>> = {
  SEPAD: 'سپاد فقط برای آقایان ۱۸ تا ۵۰ ساله لازم است.',
};

export const resultVariants: Readonly<Record<InquiryResultCode, InquiryBadge>> = {
  PASSED: 'success',
  NEGATIVE: 'danger',
  FAILED: 'warning',
  SKIPPED: 'neutral',
};
