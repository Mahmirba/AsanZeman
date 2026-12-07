import { normalizeDigits } from '@asanzeman/shared/jalali';
import type { AdminAgency, AdminAgencyBody, AdminReason, AdminReasonBody } from '../../api/admin.api';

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

/** The agency as the API takes it, or a Persian message saying what is wrong (the contract's rules). */
export function agencyBody(draft: AgencyDraft): AdminAgencyBody | string {
  const cif = normalizeDigits(draft.cif.trim());
  const code = normalizeDigits(draft.code.trim());
  const name = draft.name.trim();
  const mobile = normalizeDigits(draft.mobile.trim());
  if (!cif || cif.length > 20) return 'شمارهٔ مشتری آژانس را وارد کنید (حداکثر ۲۰ نویسه).';
  if (!/^[0-9]{4}$/u.test(code)) return 'کد آژانس باید چهار رقم باشد.';
  if (!name || name.length > 200) return 'نام آژانس را وارد کنید (حداکثر ۲۰۰ نویسه).';
  if (mobile && !/^09[0-9]{9}$/u.test(mobile)) return 'شمارهٔ موبایل باید ۱۱ رقم و با ۰۹ شروع شود.';
  return { cif, code, name, active: draft.active, mobile: mobile || null };
}

/** The reason as the API takes it, or a Persian message saying what is wrong. */
export function reasonBody(draft: ReasonDraft): AdminReasonBody | string {
  const text = draft.text.trim();
  const sortOrder = Number(normalizeDigits(draft.sortOrder.trim() || '0'));
  if (!text || text.length > 500) return 'متن دلیل را وارد کنید (حداکثر ۵۰۰ نویسه).';
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 99999) return 'ترتیب باید عددی بین ۰ و ۹۹۹۹۹ باشد.';
  return { kind: draft.kind, text, sortOrder, active: draft.active };
}

/** A page of rows for the grid: the admin lists have no paging in the contract, so the grid pages on screen. */
export function pageOf<T>(rows: readonly T[], page: number, size: number): { rows: T[]; total: number } {
  const start = Math.max(0, page - 1) * size;
  return { rows: rows.slice(start, start + size), total: rows.length };
}
