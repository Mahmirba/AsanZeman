import type { Deposit } from '../../../api/customer-requests.api';
import { CASH_PERCENTS, allowedForCash, cashAmount, cashCovered, pledgeBase, pledgeCovered, readyToCalculate, selectedBalance, toggleSelection } from './collateral.model';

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

  describe('pledge coverage (the tick next to the pledge deposits)', () => {
    const cash = 200_000_000; // 20 % of 1,000,000,000
    const pledge = 800_000_000;

    it('is covered by an expensive deposit within 95 % of its balance and the 1.05 factor', () => {
      expect(pledgeCovered(deposits, ['D-100'], ['D-300'], cash, pledge)).toBe(true);
      expect(pledgeCovered(deposits, ['D-100'], ['D-200'], cash, pledge)).toBe(false);
    });

    it('is exact at the 95 % limit, rounding down as the backend does', () => {
      const at = (balance: number): Deposit[] => [{ number: 'E', priceClass: 'EXPENSIVE', availableBalance: balance, allowedFor: ['PLEDGE'] }];
      // 800,000,000 × 1.05 = 840,000,000 must fit in 95 % of the balance
      expect(pledgeCovered(at(884_210_527), [], ['E'], cash, pledge)).toBe(true);
      expect(pledgeCovered(at(884_210_526), [], ['E'], cash, pledge)).toBe(false);
    });

    it('sees only what the cash left in a deposit used for both, and adds up cheap deposits first', () => {
      const both: Deposit[] = [
        { number: 'X', priceClass: 'CHEAP', availableBalance: 900_000_000, allowedFor: ['CASH', 'PLEDGE'] },
        { number: 'D-200', priceClass: 'CHEAP', availableBalance: 100_000_000, allowedFor: ['CASH', 'PLEDGE'] },
      ];
      expect(pledgeCovered(both, ['X'], ['X'], cash, pledge)).toBe(false); // 700,000,000 left
      expect(pledgeCovered(both, ['X'], ['D-200', 'X'], cash, pledge)).toBe(true);
      // the cash is taken in the order selected: D-200 first, so X keeps 800,000,000
      expect(pledgeCovered(both, ['D-200', 'X'], ['X'], cash, pledge)).toBe(true);
    });

    it('is not shown when no pledge is needed, none is chosen, or a chosen number is unknown', () => {
      expect(pledgeCovered(deposits, ['D-100'], ['D-300'], 1_000_000_000, 0)).toBe(false);
      expect(pledgeCovered(deposits, ['D-100'], [], cash, pledge)).toBe(false);
      expect(pledgeCovered(deposits, ['GONE', 'D-100', 'D-200'], ['GONE'], cash, pledge)).toBe(false);
    });

    it('gives nothing from a deposit the cash emptied', () => {
      const small: Deposit[] = [{ number: 'S', priceClass: 'CHEAP', availableBalance: 150_000_000, allowedFor: ['CASH', 'PLEDGE'] }];
      expect(pledgeCovered(small, ['S'], ['S'], cash, pledge)).toBe(false);
    });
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
