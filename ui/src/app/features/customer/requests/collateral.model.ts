import type { CollateralAllocation, Deposit } from '../../../api/customer-requests.api';

/** The cash share is 20 % to 100 % in steps of 10; the pledge is the rest (SRS step 12, §4.3). */
export const CASH_PERCENTS: readonly number[] = [20, 30, 40, 50, 60, 70, 80, 90, 100];
export const MIN_CASH_PERCENT = 20;

export const priceClassTexts = { CHEAP: 'کم‌هزینه', EXPENSIVE: 'پرهزینه' } as const;
export const kindTexts = { CASH: 'وجه نقد', PLEDGE: 'توثیق سپرده' } as const;

/** The cash part of a guarantee in rials, rounded up to the whole rial so the bank is never under-covered (D18). */
export function cashAmount(amount: number, percent: number): number {
  const product = BigInt(Math.trunc(amount)) * BigInt(Math.trunc(percent));
  return Number((product + 99n) / 100n);
}

/** What is left of the guarantee after the cash part; the pledge is worked out from this. */
export function pledgeBase(amount: number, percent: number): number {
  return Math.max(0, amount - cashAmount(amount, percent));
}

/** Add the number to the selection, or take it out; the order of selection is kept (the backend fills deposits in that order). */
export function toggleSelection(selected: readonly string[], number: string): string[] {
  return selected.includes(number) ? selected.filter((item) => item !== number) : [...selected, number];
}

export function allowedForCash(deposit: Deposit): boolean {
  return deposit.allowedFor.includes('CASH');
}

/** The sum of the balances of the selected deposits. */
export function selectedBalance(deposits: readonly Deposit[], selected: readonly string[]): number {
  return deposits.filter((deposit) => selected.includes(deposit.number)).reduce((sum, deposit) => sum + deposit.availableBalance, 0);
}

/** The selected cash deposits hold at least the cash part (the green tick next to them, §4.3). */
export function cashCovered(deposits: readonly Deposit[], selectedCash: readonly string[], required: number): boolean {
  return selectedCash.length > 0 && selectedBalance(deposits, selectedCash) >= required;
}

export interface CollateralDraft {
  readonly percent: number;
  readonly cashDeposits: readonly string[];
  readonly pledgeDeposits: readonly string[];
}

/** Whether the choice can be sent for calculation. The backend decides the rest (the 95 % cap, mixed use of a deposit). */
export function readyToCalculate(deposits: readonly Deposit[], amount: number, draft: CollateralDraft): boolean {
  if (!CASH_PERCENTS.includes(draft.percent)) return false;
  if (!cashCovered(deposits, draft.cashDeposits, cashAmount(amount, draft.percent))) return false;
  return draft.percent === 100 || draft.pledgeDeposits.length > 0;
}

/** The kind of a result row as the customer reads it, with a fallback for an unknown value. */
export function allocationKind(allocation: CollateralAllocation): string {
  return allocation.kind ? kindTexts[allocation.kind] : '';
}

export function allocationClass(allocation: CollateralAllocation): string {
  return allocation.priceClass ? priceClassTexts[allocation.priceClass] : '';
}
