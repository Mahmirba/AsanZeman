import type { Deposit } from '../../../api/customer-requests.api';
import { CASH_PERCENTS, allowedForCash, cashAmount, cashCovered, pledgeBase, readyToCalculate, selectedBalance, toggleSelection } from './collateral.model';

const deposits: Deposit[] = [
  { number: 'D-100', priceClass: 'CHEAP', availableBalance: 5_000_000_000, allowedFor: ['CASH', 'PLEDGE'] },
  { number: 'D-200', priceClass: 'CHEAP', availableBalance: 100_000_000, allowedFor: ['CASH', 'PLEDGE'] },
  { number: 'D-300', priceClass: 'EXPENSIVE', availableBalance: 3_000_000_000, allowedFor: ['PLEDGE'] },
];

describe('collateral model', () => {
  it('offers 20 to 100 percent in steps of 10', () => {
    expect(CASH_PERCENTS).toEqual([20, 30, 40, 50, 60, 70, 80, 90, 100]);
  });

  it('works out the cash part and the pledge base (the SRS examples, D14)', () => {
    expect(cashAmount(1_000_000_000, 20)).toBe(200_000_000);
    expect(pledgeBase(1_000_000_000, 20)).toBe(800_000_000);
    expect(cashAmount(1_000_000_000, 100)).toBe(1_000_000_000);
    expect(pledgeBase(1_000_000_000, 100)).toBe(0);
    expect(cashAmount(1_000_000_000, 50)).toBe(500_000_000);
  });

  it('rounds the cash part up to the whole rial and stays exact for large amounts (D18)', () => {
    expect(cashAmount(1001, 20)).toBe(201); // 200.2
    expect(cashAmount(Number.MAX_SAFE_INTEGER, 30)).toBe(Number((BigInt(Number.MAX_SAFE_INTEGER) * 30n + 99n) / 100n));
  });

  it('keeps the order of selection', () => {
    expect(toggleSelection(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleSelection(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('only cheap deposits can give cash', () => {
    expect(deposits.map(allowedForCash)).toEqual([true, true, false]);
  });

  it('adds up the selected balances and says whether they cover the cash part', () => {
    expect(selectedBalance(deposits, ['D-100', 'D-200'])).toBe(5_100_000_000);
    expect(cashCovered(deposits, ['D-200'], 200_000_000)).toBe(false);
    expect(cashCovered(deposits, ['D-200', 'D-100'], 200_000_000)).toBe(true);
    expect(cashCovered(deposits, [], 0)).toBe(false);
  });

  it('is ready to calculate only with a covered cash part and, below 100 percent, a pledge deposit', () => {
    const amount = 1_000_000_000;
    expect(readyToCalculate(deposits, amount, { percent: 20, cashDeposits: ['D-100'], pledgeDeposits: [] })).toBe(false);
    expect(readyToCalculate(deposits, amount, { percent: 20, cashDeposits: ['D-100'], pledgeDeposits: ['D-300'] })).toBe(true);
    expect(readyToCalculate(deposits, amount, { percent: 100, cashDeposits: ['D-100'], pledgeDeposits: [] })).toBe(true);
    expect(readyToCalculate(deposits, amount, { percent: 20, cashDeposits: ['D-200'], pledgeDeposits: ['D-300'] })).toBe(false);
    expect(readyToCalculate(deposits, amount, { percent: 15, cashDeposits: ['D-100'], pledgeDeposits: ['D-300'] })).toBe(false);
  });
});
