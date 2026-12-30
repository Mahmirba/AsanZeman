import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CheckboxComponent, FormFieldComponent, SelectComponent, type SelectOption } from '@sbui/forms';
import { AlertComponent, BadgeComponent, ButtonComponent, ConfirmDialogComponent, ErrorStateComponent, LoadingStateComponent } from '@sbui/ui';
import { CollateralResult, CustomerRequestsApi, Deposit, SubmitResult } from '../../../api/customer-requests.api';
import { formatRials } from '@asanzeman/shared/amount';
import { problemDetail } from '@asanzeman/shared/problem';
import {
  CASH_PERCENTS,
  allocationClass,
  allocationKind,
  allowedForCash,
  cashAmount,
  cashCovered,
  pledgeBase,
  pledgeCovered,
  priceClassTexts,
  readyToCalculate,
  toggleSelection,
} from './collateral.model';

type LoadState = 'loading' | 'ready' | 'error' | 'blocked';

const factorFormat = new Intl.NumberFormat('fa-IR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percentFormat = new Intl.NumberFormat('fa-IR');

/**
 * The collateral step of the customer's request (SRS steps 8 to 15, §4.3), shown once the inquiries passed:
 * the cash share, the deposits for cash and for pledge, the calculation the backend makes from today's balances,
 * and sending the request to the branch. The balances are read live and never kept.
 */
@Component({
  selector: 'app-collateral-panel',
  standalone: true,
  imports: [AlertComponent, BadgeComponent, ButtonComponent, CheckboxComponent, ConfirmDialogComponent, ErrorStateComponent, FormFieldComponent, FormsModule, LoadingStateComponent, SelectComponent],
  templateUrl: './collateral.panel.html',
  styles: [
    '.collateral__facts { display: grid; gap: var(--sbui-space-3) var(--sbui-space-6); grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); margin: 0; }',
    '.collateral__facts dt { color: var(--sbui-color-gray-600); font-size: var(--sbui-font-size-sm); }',
    '.collateral__facts dd { margin: 0; font-weight: 600; }',
    '.collateral { display: grid; gap: var(--sbui-space-4); }',
    '.collateral__intro { margin: 0; line-height: 1.9; }',
    '.collateral__facts--tiles > div { display: grid; gap: var(--sbui-space-1); padding: var(--sbui-space-3); border-radius: var(--sbui-radius-lg); background: var(--sbui-color-gray-50); }',
    '.collateral__total { background: var(--sbui-color-blue-50) !important; }',
    '.collateral__result { padding-block-start: var(--sbui-space-4); border-block-start: 1px solid var(--sbui-color-gray-200); }',
    '.collateral__list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--sbui-space-2); }',
    '.collateral__item:has(input:checked) { border-color: var(--sbui-color-blue-300); background: var(--sbui-color-blue-50); }',
    '.collateral__item { display: flex; align-items: center; justify-content: space-between; gap: var(--sbui-space-3); flex-wrap: wrap; padding: var(--sbui-space-2) var(--sbui-space-3); border: 1px solid var(--sbui-color-gray-200); border-radius: var(--sbui-radius-lg); }',
    '.collateral__balance { color: var(--sbui-color-gray-600); font-size: var(--sbui-font-size-sm); }',
    '.collateral__group { display: grid; gap: var(--sbui-space-2); }',
    '.collateral__group:not(.collateral__result) { padding: var(--sbui-space-3); border: 1px solid var(--sbui-color-gray-200); border-radius: var(--sbui-radius-lg); }',
    '.collateral__group h4 { margin: 0; font-size: var(--sbui-font-size-md); }',
    '.collateral__actions { display: flex; gap: var(--sbui-space-2); flex-wrap: wrap; justify-content: flex-end; }',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollateralPanel implements OnInit {
  private readonly api = inject(CustomerRequestsApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly requestId = input.required<string>();
  /** The guarantee amount in rials. */
  readonly amount = input.required<number>();
  /** The request was sent to the branch. */
  readonly submitted = output<SubmitResult>();

  readonly state = signal<LoadState>('loading');
  readonly deposits = signal<readonly Deposit[]>([]);
  readonly percent = signal<number>(20);
  readonly cashSelected = signal<readonly string[]>([]);
  readonly pledgeSelected = signal<readonly string[]>([]);
  readonly result = signal<CollateralResult | null>(null);
  readonly calculating = signal(false);
  readonly submitting = signal(false);
  readonly confirmOpen = signal(false);
  readonly problem = signal('');
  readonly blockedMessage = signal('');

  readonly percentOptions: readonly SelectOption<number>[] = CASH_PERCENTS.map((value) => ({
    label: `${percentFormat.format(value)} درصد`,
    value,
  }));
  readonly priceClassTexts = priceClassTexts;

  readonly cashRequired = computed(() => cashAmount(this.amount(), this.percent()));
  readonly pledgeRequired = computed(() => pledgeBase(this.amount(), this.percent()));
  readonly pledgeEnabled = computed(() => this.percent() < 100);
  readonly cashDeposits = computed(() => this.deposits().filter(allowedForCash));
  readonly cashOk = computed(() => cashCovered(this.deposits(), this.cashSelected(), this.cashRequired()));
  readonly pledgeOk = computed(() =>
    pledgeCovered(this.deposits(), this.cashSelected(), this.pledgeSelected(), this.cashRequired(), this.pledgeRequired()),
  );
  readonly ready = computed(() =>
    readyToCalculate(this.deposits(), this.amount(), {
      percent: this.percent(),
      cashDeposits: this.cashSelected(),
      pledgeDeposits: this.pledgeSelected(),
    }),
  );
  readonly rows = computed(() =>
    (this.result()?.allocations ?? []).map((allocation) => ({
      deposit: allocation.depositNumber ?? '',
      kind: allocationKind(allocation),
      priceClass: allocationClass(allocation),
      share: allocation.sharePercent === undefined ? '' : `${percentFormat.format(allocation.sharePercent)}٪`,
      factor: allocation.factor === undefined ? '' : factorFormat.format(allocation.factor),
      allocated: formatRials(allocation.allocated),
      collateral: formatRials(allocation.collateral),
    })),
  );

  formatRials = formatRials;

  /** Goes up with every change to the choice, so a calculation sent for an older choice is dropped. */
  private choice = 0;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.state.set('loading');
    this.api.deposits(this.requestId()).subscribe({
      next: (deposits) => {
        this.deposits.set(deposits);
        this.state.set('ready');
        this.showSelf();
      },
      error: (error: unknown) => {
        this.blockedMessage.set(problemDetail(error) ?? '');
        // 409: the inquiries have not passed (any more); 503: the bank's deposit service is down
        this.state.set(error instanceof HttpErrorResponse && (error.status === 409 || error.status === 503) ? 'blocked' : 'error');
      },
    });
  }

  /** The step appears below the inquiries, usually out of sight inside the dialog: bring it into view. */
  private showSelf(): void {
    setTimeout(() => this.host.nativeElement.scrollIntoView?.({ block: 'start', behavior: 'smooth' }));
  }

  /** Any change to the choice makes an earlier calculation stale: it has to be calculated again before sending. */
  private changed(): void {
    this.choice++;
    this.result.set(null);
    this.problem.set('');
  }

  setPercent(value: unknown): void {
    const percent = Number(value);
    if (!CASH_PERCENTS.includes(percent)) return;
    this.percent.set(percent);
    if (percent === 100) this.pledgeSelected.set([]);
    this.changed();
  }

  isCashSelected(deposit: Deposit): boolean {
    return this.cashSelected().includes(deposit.number);
  }

  isPledgeSelected(deposit: Deposit): boolean {
    return this.pledgeSelected().includes(deposit.number);
  }

  toggleCash(deposit: Deposit): void {
    this.cashSelected.update((selected) => toggleSelection(selected, deposit.number));
    this.changed();
  }

  togglePledge(deposit: Deposit): void {
    if (!this.pledgeEnabled()) return;
    this.pledgeSelected.update((selected) => toggleSelection(selected, deposit.number));
    this.changed();
  }

  calculate(): void {
    if (!this.ready() || this.calculating()) return;
    this.problem.set('');
    this.calculating.set(true);
    const choice = this.choice;
    this.api
      .chooseCollateral(this.requestId(), {
        cashPercent: this.percent(),
        cashDeposits: this.cashSelected(),
        pledgeDeposits: this.pledgeSelected(),
      })
      .subscribe({
        next: (result) => {
          this.calculating.set(false);
          // the customer changed the choice meanwhile: this result is not for what is on screen
          if (choice === this.choice) this.result.set(result);
        },
        error: (error: unknown) => {
          if (choice !== this.choice) {
            this.calculating.set(false);
            return;
          }
          this.result.set(null);
          this.problem.set(problemDetail(error) ?? 'محاسبهٔ وثیقه ممکن نشد. بعداً دوباره تلاش کنید.');
          this.calculating.set(false);
        },
      });
  }

  ask(): void {
    if (this.result()) this.confirmOpen.set(true);
  }

  dismiss(): void {
    if (!this.submitting()) this.confirmOpen.set(false);
  }

  send(): void {
    if (this.submitting() || !this.result()) return;
    this.submitting.set(true);
    this.api.submit(this.requestId()).subscribe({
      next: (done) => {
        this.submitting.set(false);
        this.confirmOpen.set(false);
        this.submitted.emit(done);
      },
      error: (error: unknown) => {
        this.problem.set(problemDetail(error) ?? 'ارسال درخواست ممکن نشد. بعداً دوباره تلاش کنید.');
        this.submitting.set(false);
        this.confirmOpen.set(false);
      },
    });
  }
}
