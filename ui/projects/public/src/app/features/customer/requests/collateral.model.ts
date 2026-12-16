import type { CollateralAllocation, Deposit } from '../../../api/customer-requests.api';

/** The cash share is 20 % to 100 % in steps of 10; the pledge is the rest (SRS step 12, §4.3). */
export const CASH_PERCENTS: readonly number[] = [20, 30, 40, 50, 60, 70, 80, 90, 100];
export const MIN_CASH_PERCENT = 20;

export const priceClassTexts = { CHEAP: 'ارزان‌قیمت', EXPENSIVE: 'گران‌قیمت' } as const;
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

/**
 * The pledge rules of the default policy (`azs.collateral.*` in the backend): the blocked amount is the base times
 * the factor (1.00 cheap, 1.05 expensive), and an expensive deposit may be blocked up to 95 % of its balance. Only
 * the tick uses them; the backend applies the configured values and has the last word.
 */
const pledgeRules = {
  CHEAP: { factorHundredths: 100n, maxBalancePercent: 100n },
  EXPENSIVE: { factorHundredths: 105n, maxBalancePercent: 95n },
} as const;

/** What the cash takes from each deposit: the selected deposits in the order chosen, each up to its balance. */
function cashTaken(deposits: readonly Deposit[], selectedCash: readonly string[], required: number): Map<string, bigint> {
  const taken = new Map<string, bigint>();
  let missing = BigInt(Math.max(0, Math.trunc(required)));
  for (const number of selectedCash) {
    const deposit = deposits.find((item) => item.number === number);
    if (!deposit || missing === 0n) continue;
    const balance = BigInt(Math.max(0, Math.trunc(deposit.availableBalance)));
    const take = balance < missing ? balance : missing;
    taken.set(number, take);
    missing -= take;
  }
  return taken;
}

/** The most of the pledge base one deposit can take, rounded down as the backend does (`CollateralCalculator.largestBase`). */
function largestBase(deposit: Deposit, taken: bigint): bigint {
  const rules = pledgeRules[deposit.priceClass];
  const free = BigInt(Math.max(0, Math.trunc(deposit.availableBalance))) - taken;
  if (free <= 0n) return 0n;
  const blockable = (free * rules.maxBalancePercent) / 100n;
  return (blockable * 100n) / rules.factorHundredths;
}

/**
 * The selected pledge deposits hold the pledge base (the green tick next to them, §4.3). This follows the backend's
 * filling: cheap deposits first, then expensive ones, each in the order selected, after what the cash took from a
 * deposit used for both. False when no pledge is needed or none is selected.
 */
export function pledgeCovered(
  deposits: readonly Deposit[],
  selectedCash: readonly string[],
  selectedPledge: readonly string[],
  cashRequired: number,
  pledgeRequired: number,
): boolean {
  if (pledgeRequired <= 0 || !selectedPledge.length) return false;
  const taken = cashTaken(deposits, selectedCash, cashRequired);
  const chosen = selectedPledge
    .map((number) => deposits.find((deposit) => deposit.number === number))
    .filter((deposit): deposit is Deposit => deposit !== undefined);
  const ordered = [...chosen.filter((d) => d.priceClass === 'CHEAP'), ...chosen.filter((d) => d.priceClass === 'EXPENSIVE')];
  let missing = BigInt(Math.trunc(pledgeRequired));
  for (const deposit of ordered) {
    const capacity = largestBase(deposit, taken.get(deposit.number) ?? 0n);
    missing -= capacity < missing ? capacity : missing;
  }
  return missing === 0n;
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
