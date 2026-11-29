import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import type { RegisterBody } from '../../../api/agency-registration.api';
import { isoToJalali, normalizeDigits } from '../../../shared/jalali';
import { isIranianNationalCode } from '../../../shared/national-code';

export const MAX_COMPANIONS = 5;
const MAX_AMOUNT_DIGITS = 16;

export interface CompanionValue {
  fullName: string;
  nationalCode: string;
  birthDate: string;
  passportNumber: string;
}

export interface RegistrationValue {
  nationalCode: string;
  branchCode: string;
  amount: string;
  dueDate: string;
  companions: CompanionValue[];
}

/** Rejects text that is not a valid Iranian national code (D30); empty is left to `required`. */
export const nationalCodeValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = String(control.value ?? '').trim();
  return !value || isIranianNationalCode(value) ? null : { nationalCode: true };
};

/** A whole number of rials, 1 to 16 digits, in any digit script; empty is left to `required`. */
export const amountValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = normalizeDigits(String(control.value ?? '').trim());
  if (!value) return null;
  return /^\d+$/u.test(value) && Number(value) > 0 && value.replace(/^0+/u, '').length <= MAX_AMOUNT_DIGITS
    ? null
    : { amount: true };
};

/** A day (`yyyy-MM-dd`) that is not before `todayIso`; empty is left to `required`. */
export function notBefore(todayIso: () => string): ValidatorFn {
  return (control) => {
    const value = String(control.value ?? '');
    return !value || value >= todayIso() ? null : { past: true };
  };
}

/** A day (`yyyy-MM-dd`) that is not after `todayIso`; empty is left to `required`. */
export function notAfter(todayIso: () => string): ValidatorFn {
  return (control) => {
    const value = String(control.value ?? '');
    return !value || value <= todayIso() ? null : { future: true };
  };
}

export function todayIso(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** The API body for the form. Digits become Latin, dates become Jalali `yyyy/MM/dd`, blank companions are not sent. */
export function toRegisterBody(value: RegistrationValue): RegisterBody {
  const companions = value.companions.map((companion) => ({
    fullName: companion.fullName.trim(),
    nationalCode: normalizeDigits(companion.nationalCode.trim()),
    birthDate: isoToJalali(companion.birthDate) ?? '',
    passportNumber: companion.passportNumber.trim(),
  }));
  return {
    nationalCode: normalizeDigits(value.nationalCode.trim()),
    branchCode: value.branchCode.trim(),
    amount: Number(normalizeDigits(value.amount.trim())),
    dueDate: isoToJalali(value.dueDate) ?? '',
    ...(companions.length ? { companions } : {}),
  };
}
