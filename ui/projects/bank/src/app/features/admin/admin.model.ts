import { normalizeDigits } from '@asanzeman/shared/jalali';
import type { AdminAgency, AdminAgencyBody, AdminAgencyRegistration, AdminReason, AdminReasonBody } from '../../api/admin.api';

export interface AgencyDraft {
  cif: string;
  code: string;
  name: string;
  mobile: string;
  active: boolean;
}

export interface ReasonDraft {
  kind: 'ISSUANCE' | 'REVOCATION';
  text: string;
  sortOrder: string;
  active: boolean;
}

export const reasonKindLabels: Readonly<Record<string, string>> = { ISSUANCE: 'رد صدور', REVOCATION: 'رد ابطال' };

export function agencyDraft(agency: AdminAgency | null): AgencyDraft {
  return {
    cif: agency?.cif ?? '',
    code: agency?.code ?? '',
    name: agency?.name ?? '',
    mobile: agency?.mobile ?? '',
    active: agency?.active ?? true,
  };
}

export function reasonDraft(reason: AdminReason | null): ReasonDraft {
  return {
    kind: reason?.kind === 'REVOCATION' ? 'REVOCATION' : 'ISSUANCE',
    text: reason?.text ?? '',
    sortOrder: String(reason?.sortOrder ?? 0),
    active: reason?.active ?? true,
  };
}

/**
 * A change to an agency as the API takes it, or a Persian message saying what is wrong (the contract's rules). The code
 * is the system's (D61) and is sent back as it is.
 */
export function agencyBody(draft: AgencyDraft): AdminAgencyBody | string {
  const cif = normalizeDigits(draft.cif.trim());
  const code = normalizeDigits(draft.code.trim());
  const name = draft.name.trim();
  const mobile = normalizeDigits(draft.mobile.trim());
  if (!cif || cif.length > 20) return 'شمارهٔ مشتری آژانس را وارد کنید (حداکثر ۲۰ نویسه).';
  if (!name || name.length > 200) return 'نام آژانس را وارد کنید (حداکثر ۲۰۰ نویسه).';
  if (mobile && !/^09[0-9]{9}$/u.test(mobile)) return 'شمارهٔ موبایل باید ۱۱ رقم و با ۰۹ شروع شود.';
  return { cif, code, name, active: draft.active, mobile: mobile || null };
}

/**
 * The national ID the admin searches for (D61, UC-AZS-7) in Latin digits, or a Persian message saying what is wrong. A
 * company's national ID is 11 digits; a person running an agency may use their 10-digit national code.
 */
export function nationalIdOf(text: string): { nationalId: string } | string {
  const nationalId = normalizeDigits(text.trim());
  if (!nationalId) return 'شناسهٔ ملی آژانس را وارد کنید.';
  if (!/^[0-9]{10,11}$/u.test(nationalId)) return 'شناسهٔ ملی باید ۱۰ یا ۱۱ رقم باشد.';
  return { nationalId };
}

/** «ثبت» of the agency found under {@code nationalId}, with the optional mobile told about revocations. */
export function registrationBody(nationalId: string, mobileText: string): AdminAgencyRegistration | string {
  const mobile = normalizeDigits(mobileText.trim());
  if (mobile && !/^09[0-9]{9}$/u.test(mobile)) return 'شمارهٔ موبایل باید ۱۱ رقم و با ۰۹ شروع شود.';
  return { nationalId, mobile: mobile || null };
}

/** The longest reason the SRS allows (UC-AZS-5, UC-AZS-6). */
export const REASON_MAX = 50;

/**
 * The reason as the API takes it, or a Persian message saying what is wrong. {@code others} are the reasons already
 * defined: the same text twice in one kind is refused (UC-AZS-5, alternative flow 5).
 */
export function reasonBody(draft: ReasonDraft, others: readonly AdminReason[] = [], editingId: string | null = null): AdminReasonBody | string {
  const text = draft.text.trim();
  const sortOrder = Number(normalizeDigits(draft.sortOrder.trim() || '0'));
  if (!text) return 'فیلد اجباری را پر کنید.';
  if (text.length > REASON_MAX) return `دلیل رد درخواست حداکثر ${REASON_MAX.toLocaleString('fa-IR')} نویسه است.`;
  if (others.some((o) => o.id !== editingId && o.kind === draft.kind && sameText(o.text ?? '', text))) return 'دلیل رد درخواست تکراری است.';
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 99999) return 'ترتیب باید عددی بین ۰ و ۹۹۹۹۹ باشد.';
  return { kind: draft.kind, text, sortOrder, active: draft.active };
}

/** A page of rows for the grid: the admin lists have no paging in the contract, so the grid pages on screen. */
export function pageOf<T>(rows: readonly T[], page: number, size: number): { rows: T[]; total: number } {
  const start = Math.max(0, page - 1) * size;
  return { rows: rows.slice(start, start + size), total: rows.length };
}

function sameText(a: string, b: string): boolean {
  return a.trim().replace(/\s+/gu, ' ') === b.trim().replace(/\s+/gu, ' ');
}

/** The rows whose fields hold the search text (Persian or Latin digits alike), for the admin lists' search box. */
export function matching<T>(rows: readonly T[], search: string, fields: (row: T) => readonly (string | null | undefined)[]): T[] {
  const needle = normalizeDigits(search.trim()).toLowerCase();
  if (!needle) return [...rows];
  return rows.filter((row) => fields(row).some((f) => normalizeDigits(f ?? '').toLowerCase().includes(needle)));
}

/** The agency as it is, switched on or off («فعال/غیرفعال‌سازی», UC-AZS-7). */
export function toggledAgency(agency: AdminAgency): AdminAgencyBody {
  return {
    cif: agency.cif ?? '',
    code: agency.code ?? '',
    name: agency.name ?? '',
    mobile: agency.mobile ?? null,
    active: !agency.active,
  };
}

/** The reason as it is, switched on or off (UC-AZS-5 and 6, alternative flow 7). */
export function toggledReason(reason: AdminReason): AdminReasonBody {
  return {
    kind: reason.kind === 'REVOCATION' ? 'REVOCATION' : 'ISSUANCE',
    text: reason.text ?? '',
    sortOrder: reason.sortOrder ?? 0,
    active: !reason.active,
  };
}

/** The confirmation and outcome texts of every «فعال/غیرفعال‌سازی» in the base data. */
export const toggleTexts = {
  title: 'تأیید فعال/غیرفعال‌سازی',
  question: 'آیا از فعال/غیرفعال‌سازی مطمئن هستید؟',
  done: 'عملیات فعال/غیرفعال‌سازی با موفقیت انجام شد.',
  failed: 'فعال/غیرفعال‌سازی ممکن نشد. بعداً دوباره تلاش کنید.',
} as const;
