import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { CollateralResult, CustomerRequestsApi, Deposit } from '../../../api/customer-requests.api';
import { CollateralPanel } from './collateral.panel';

const deposits: Deposit[] = [
  { number: 'D-100', priceClass: 'CHEAP', availableBalance: 5_000_000_000, allowedFor: ['CASH', 'PLEDGE'] },
  { number: 'D-300', priceClass: 'EXPENSIVE', availableBalance: 3_000_000_000, allowedFor: ['PLEDGE'] },
];
const result: CollateralResult = {
  cash: 200_000_000,
  pledgeBase: 800_000_000,
  totalCollateral: 1_040_000_000,
  allocations: [
    { depositNumber: 'D-100', kind: 'CASH', priceClass: 'CHEAP', sharePercent: 20, factor: 1, allocated: 200_000_000, collateral: 200_000_000 },
    { depositNumber: 'D-300', kind: 'PLEDGE', priceClass: 'EXPENSIVE', sharePercent: 80, factor: 1.05, allocated: 800_000_000, collateral: 840_000_000 },
  ],
};

function setupFixture(api: Record<string, unknown>) {
  TestBed.configureTestingModule({ providers: [{ provide: CustomerRequestsApi, useValue: api }] });
  const fixture = TestBed.createComponent(CollateralPanel);
  fixture.componentRef.setInput('requestId', 'r1');
  fixture.componentRef.setInput('amount', 1_000_000_000);
  fixture.detectChanges();
  return fixture;
}

function setup(api: Record<string, unknown>) {
  return setupFixture(api).componentInstance;
}

describe('CollateralPanel', () => {
  it('loads the deposits and starts at the 20 percent minimum', () => {
    const panel = setup({ deposits: () => of(deposits) });
    expect(panel.state()).toBe('ready');
    expect(panel.percent()).toBe(20);
    expect(panel.cashRequired()).toBe(200_000_000);
    expect(panel.pledgeRequired()).toBe(800_000_000);
    expect(panel.cashDeposits().map((d) => d.number)).toEqual(['D-100']);
    expect(panel.ready()).toBe(false);
  });

  it('says the deposits cannot be read when the inquiries have not passed, with the backend message', () => {
    const error = new HttpErrorResponse({ status: 409, error: { detail: 'ابتدا استعلام‌ها باید انجام شود.' } });
    const panel = setup({ deposits: () => throwError(() => error) });
    expect(panel.state()).toBe('blocked');
    expect(panel.blockedMessage()).toBe('ابتدا استعلام‌ها باید انجام شود.');
  });

  it('calculates with the order of selection, and clears the result when the choice changes', () => {
    const chooseCollateral = vi.fn(() => of(result));
    const panel = setup({ deposits: () => of(deposits), chooseCollateral });
    panel.toggleCash(deposits[0]);
    panel.togglePledge(deposits[1]);
    expect(panel.ready()).toBe(true);
    panel.calculate();
    expect(chooseCollateral).toHaveBeenCalledWith('r1', { cashPercent: 20, cashDeposits: ['D-100'], pledgeDeposits: ['D-300'] });
    expect(panel.result()?.totalCollateral).toBe(1_040_000_000);
    expect(panel.rows()[1]).toMatchObject({ deposit: 'D-300', kind: 'توثیق سپرده', factor: '۱٫۰۵' });
    panel.setPercent(30);
    expect(panel.result()).toBeNull();
  });

  it('ticks the cash and pledge deposits once each part is covered', () => {
    const fixture = setupFixture({ deposits: () => of([...deposits, { number: 'D-400', priceClass: 'CHEAP', availableBalance: 1_000, allowedFor: ['CASH', 'PLEDGE'] }]) });
    const panel = fixture.componentInstance;
    const ticks = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('sbui-badge')].filter((b) => b.textContent?.includes('پوشش کامل')).length;
    const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

    panel.toggleCash(deposits[0]);
    panel.togglePledge({ ...deposits[0], number: 'D-400' });
    fixture.detectChanges();
    expect(panel.cashOk()).toBe(true);
    expect(panel.pledgeOk()).toBe(false);
    expect(ticks()).toBe(1);
    expect(text()).toContain('موجودی سپرده‌های انتخاب‌شده برای توثیق کافی نیست');

    panel.togglePledge(deposits[1]);
    fixture.detectChanges();
    expect(panel.pledgeOk()).toBe(true);
    expect(ticks()).toBe(3);
    expect(text()).not.toContain('برای توثیق کافی نیست');
  });

  it('has no pledge at 100 percent and forgets the pledge deposits', () => {
    const panel = setup({ deposits: () => of(deposits) });
    panel.togglePledge(deposits[1]);
    expect(panel.pledgeSelected()).toEqual(['D-300']);
    panel.setPercent(100);
    expect(panel.pledgeEnabled()).toBe(false);
    expect(panel.pledgeSelected()).toEqual([]);
    panel.togglePledge(deposits[1]);
    expect(panel.pledgeSelected()).toEqual([]);
    panel.toggleCash(deposits[0]);
    expect(panel.ready()).toBe(true);
  });

  it('ignores a percent that is not offered', () => {
    const panel = setup({ deposits: () => of(deposits) });
    panel.setPercent(15);
    expect(panel.percent()).toBe(20);
  });

  it('shows the backend text when the balances are not enough, and no result', () => {
    const error = new HttpErrorResponse({ status: 400, error: { detail: 'موجودی کافی نیست.' } });
    const panel = setup({ deposits: () => of(deposits), chooseCollateral: () => throwError(() => error) });
    panel.toggleCash(deposits[0]);
    panel.togglePledge(deposits[1]);
    panel.calculate();
    expect(panel.problem()).toBe('موجودی کافی نیست.');
    expect(panel.result()).toBeNull();
    expect(panel.calculating()).toBe(false);
  });

  it('sends the request to the branch only after a calculation, and only after the confirmation', () => {
    const submit = vi.fn(() => of({ status: 'PENDING_BRANCH_REVIEW' as const, statusLabel: 'در انتظار بررسی شعبه' }));
    const panel = setup({ deposits: () => of(deposits), chooseCollateral: () => of(result), submit });
    const submitted = vi.fn();
    panel.submitted.subscribe(submitted);
    panel.ask();
    expect(panel.confirmOpen()).toBe(false);
    panel.toggleCash(deposits[0]);
    panel.togglePledge(deposits[1]);
    panel.calculate();
    panel.ask();
    expect(panel.confirmOpen()).toBe(true);
    expect(submit).not.toHaveBeenCalled();
    panel.send();
    expect(submit).toHaveBeenCalledWith('r1');
    expect(submitted).toHaveBeenCalledWith({ status: 'PENDING_BRANCH_REVIEW', statusLabel: 'در انتظار بررسی شعبه' });
    expect(panel.confirmOpen()).toBe(false);
  });

  it('shows the backend text when the submit is refused', () => {
    const error = new HttpErrorResponse({ status: 409, error: { detail: 'درخواست قابل ارسال نیست.' } });
    const panel = setup({ deposits: () => of(deposits), chooseCollateral: () => of(result), submit: () => throwError(() => error) });
    panel.toggleCash(deposits[0]);
    panel.togglePledge(deposits[1]);
    panel.calculate();
    panel.send();
    expect(panel.problem()).toBe('درخواست قابل ارسال نیست.');
    expect(panel.submitting()).toBe(false);
  });

  it('drops a calculation made for a choice the customer changed meanwhile', () => {
    const answer = new Subject<CollateralResult>();
    const panel = setup({ deposits: () => of(deposits), chooseCollateral: () => answer });
    panel.toggleCash(deposits[0]);
    panel.togglePledge(deposits[1]);
    panel.calculate();

    panel.setPercent(30); // changed while the calculation is on its way
    answer.next(result);

    expect(panel.calculating()).toBe(false);
    expect(panel.result()).toBeNull(); // nothing to send until the new choice is calculated
  });

  it('drops the failure of a calculation for an older choice too', () => {
    const answer = new Subject<CollateralResult>();
    const panel = setup({ deposits: () => of(deposits), chooseCollateral: () => answer });
    panel.toggleCash(deposits[0]);
    panel.togglePledge(deposits[1]);
    panel.calculate();

    panel.togglePledge(deposits[1]);
    answer.error(new HttpErrorResponse({ status: 400, error: { detail: 'موجودی کافی نیست.' } }));

    expect(panel.calculating()).toBe(false);
    expect(panel.problem()).toBe('');
  });
});