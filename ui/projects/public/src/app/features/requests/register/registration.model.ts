import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import type { RegisterBody } from '../../../api/agency-registration.api';
import { amountDigits, parseAmount } from '@asanzeman/shared/amount';
import { pickedDay } from '@asanzeman/shared/day';
import { isoToJalali, normalizeDigits } from '@asanzeman/shared/jalali';
import { isIranianNationalCode } from '@asanzeman/shared/national-code';

export const MAX_COMPANIONS = 5;

/** What a date picker control holds: the picker's own `{ iso, display }`, or a plain `yyyy-MM-dd` day. */
export type PickedDayValue = string | { readonly iso: string; readonly display?: string } | null;

export interface CompanionValue {
  fullName: string;
  nationalCode: string;
  birthDate: PickedDayValue;
  passportNumber: string;
}

export interface RegistrationValue {
  nationalCode: string;
  branchCode: string;
  amount: string;
  dueDate: PickedDayValue;
  companions: CompanionValue[];
}

/** Rejects text that is not a valid Iranian national code (D30); empty is left to `required`. */
export const nationalCodeValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = String(control.value ?? '').trim();
  return !value || isIranianNationalCode(value) ? null : { nationalCode: true };
};

/** A whole number of rials above zero and within what the API can carry; separators and any digit script are fine. Empty is left to `required`. */
export const amountValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const text = String(control.value ?? '');
  return !amountDigits(text) || parseAmount(text) !== null ? null : { amount: true };
};

/** A date picker must hold a day. (`Validators.required` would accept the picker's empty `{ iso: '' }`.) */
export const dayRequired: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  pickedDay(control.value) ? null : { required: true };

/** A picked day that is not before `todayIso`; empty is left to `dayRequired`. */
export function notBefore(todayIso: () => string): ValidatorFn {
  return (control) => {
    const day = pickedDay(control.value);
    return !day || day >= todayIso() ? null : { past: true };
  };
}

/** A picked day that is not after `todayIso`; empty is left to `dayRequired`. */
export function notAfter(todayIso: () => string): ValidatorFn {
  return (control) => {
    const day = pickedDay(control.value);
    return !day || day <= todayIso() ? null : { future: true };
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
    birthDate: isoToJalali(pickedDay(companion.birthDate)) ?? '',
    passportNumber: companion.passportNumber.trim(),
  }));
  return {
    nationalCode: normalizeDigits(value.nationalCode.trim()),
    branchCode: value.branchCode.trim(),
    amount: parseAmount(value.amount) ?? 0,
    dueDate: isoToJalali(pickedDay(value.dueDate)) ?? '',
    ...(companions.length ? { companions } : {}),
  };
}
