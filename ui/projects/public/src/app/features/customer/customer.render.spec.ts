import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ArcaptchaProvider } from '@asanzeman/shared/auth/arcaptcha';
import { RequestSummary } from '../../api/agency-requests.api';
import { CustomerRequestsApi } from '../../api/customer-requests.api';
import { CurrentUserStore } from '../authentication/current-user.store';
import { CustomerLoginPage } from './customer-login.page';
import { CustomerRequestDialog } from './requests/customer-request.dialog';
import { CustomerRequestsPage } from './requests/customer-requests.page';

/** Latin words in what the user reads; data from the bank's services is shown as it comes and is skipped (`bdi`). */
function visibleLatinWords(root: HTMLElement): string[] {
  const clone = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('script, style, bdi').forEach((node) => node.remove());
  const text = [
    clone.textContent ?? '',
    ...Array.from(clone.querySelectorAll('[aria-label], [placeholder], [title]')).flatMap((node) => [
      node.getAttribute('aria-label') ?? '',
      node.getAttribute('placeholder') ?? '',
      node.getAttribute('title') ?? '',
    ]),
  ].join(' ');
  return (text.match(/[A-Za-z]{2,}/gu) ?? []).filter((word) => word !== 'sbui');
}

const settle = async (fixture: { whenStable(): Promise<unknown>; detectChanges(): void }) => {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
};

const summary: RequestSummary = {
  id: 'r1',
  trackingCode: '012300420509080001',
  type: 'ISSUANCE',
  typeLabel: 'صدور ضمانت‌نامه',
  status: 'REGISTERED_AT_AGENCY',
  statusLabel: 'ثبت‌شده در آژانس',
  amount: 5000000,
  branchName: 'ولیعصر',
  agencyName: 'آژانس نمونه',
  dueDate: '1405/11/15',
  registeredAtJalali: '1405/09/08 10:00:00',
  customerName: 'علی رضایی',
  customerCif: '55511',
  customerCode: '1000000011',
};

describe('customer login page (rendered)', () => {
  function render() {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: HttpClient, useValue: {} }, { provide: ArcaptchaProvider, useValue: { token: () => Promise.resolve('t') } }],
    });
    return TestBed.createComponent(CustomerLoginPage);
  }

  it('asks for the national code first, in Persian, with no password', async () => {
    const fixture = render();
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.textContent).toContain('پنل مشتریان');
    expect(html.textContent).toContain('دریافت کد تأیید');
    expect(html.querySelector('#login-national-code')).not.toBeNull();
    expect(html.querySelector('input[type=password]')).toBeNull();
    expect(html.querySelector('#login-code')).toBeNull();
    expect(visibleLatinWords(html)).toEqual([]);
  });

  it('asks for the code once it was sent, with the countdown', async () => {
    const fixture = render();
    fixture.componentInstance.challenge.set({ challengeId: 'c1', expiresInSeconds: 120 });
    fixture.componentInstance.secondsLeft.set(90);
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('#login-code')).not.toBeNull();
    expect(html.textContent).toContain('۰۱:۳۰');
    expect(html.textContent).toContain('بازگشت و دریافت کد جدید');
    fixture.componentInstance.secondsLeft.set(0);
    await settle(fixture);
    expect(html.textContent).toContain('زمان کد تمام شد');
    expect(visibleLatinWords(html)).toEqual([]);
  });
});

describe('customer login page, national code', () => {
  function render(startCustomerLogin: (code: string) => Promise<unknown>) {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: CurrentUserStore, useValue: { startCustomerLogin } }] });
    return TestBed.createComponent(CustomerLoginPage);
  }

  it('sends the national code in Latin digits, and asks for the code once it was sent', async () => {
    const start = vi.fn(() => Promise.resolve({ challengeId: 'c1', expiresInSeconds: 120 }));
    const fixture = render(start);
    const page = fixture.componentInstance;
    page.form.controls.nationalCode.setValue(' ۱۰۰۰۰۰۰۰۱۱ ');
    await page.submit();
    expect(start).toHaveBeenCalledWith('1000000011');
    expect(page.challenge()?.challengeId).toBe('c1');
    page.restart();
    expect(page.form.controls.nationalCode.value).toBe(' ۱۰۰۰۰۰۰۰۱۱ ');
  });

  it('stops an empty or wrong national code before asking the server', async () => {
    const start = vi.fn(() => Promise.resolve({ challengeId: 'c1', expiresInSeconds: 120 }));
    const page = render(start).componentInstance;
    await page.submit();
    expect(page.nationalCodeError()).toBe('کد ملی را وارد کنید.');
    page.form.controls.nationalCode.setValue('1234567890');
    await page.submit();
    expect(page.nationalCodeError()).toBe('کد ملی معتبر نیست.');
    expect(start).not.toHaveBeenCalled();
  });

  it("shows the server's Persian answer when no agency registered the customer", async () => {
    const problem = new HttpErrorResponse({ status: 403, error: { detail: 'برای این کد ملی درخواستی ثبت نشده است.' } });
    const page = render(() => Promise.reject(problem)).componentInstance;
    page.form.controls.nationalCode.setValue('1000000011');
    await page.submit();
    expect(page.errorMessage()).toBe('برای این کد ملی درخواستی ثبت نشده است.');
    expect(page.challenge()).toBeNull();
  });
});

describe('customer requests page (rendered)', () => {
  const api = {
    list: () => of([summary]),
    details: () => of({ request: summary, companions: [] }),
    latestInquiryRun: () => of(null),
    terms: () => of({ issuanceFee: 1500000 }),
    startInquiries: () => of({ runId: 'x', status: 'RUNNING', inquiries: [] }),
    inquiryRun: () => of({ runId: 'x', status: 'RUNNING', inquiries: [] }),
  };

  function render() {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: CustomerRequestsApi, useValue: api }] });
    return TestBed.createComponent(CustomerRequestsPage);
  }

  it('uses the page container with a page header and the grid, in Persian', async () => {
    const fixture = render();
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('main.page')).not.toBeNull();
    expect(html.querySelectorAll('h1')).toHaveLength(1);
    expect(html.querySelector('sbui-page-header')?.textContent).toContain('تکمیل / پیگیری درخواست');
    expect(html.querySelector('[aria-label="مشخصات مشتری"]')?.textContent).toContain('علی رضایی');
    expect(html.textContent).toContain('ادامه عملیات');
    expect(html.textContent).toContain('012300420509080001');
    expect(html.textContent).toContain('۵٬۰۰۰٬۰۰۰');
    expect(visibleLatinWords(html)).toEqual([]);
  });

  it('opens a request in a dialog over the list, never on another page', async () => {
    const fixture = render();
    await settle(fixture);
    fixture.componentInstance.show(summary, 'continue');
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('app-customer-request-dialog sbui-modal .modal-dialog')).not.toBeNull();
    expect(html.textContent).toContain('شروع استعلام');
    expect(visibleLatinWords(html)).toEqual([]);
  });

  it('shows only the details with «مشاهده جزئیات»', async () => {
    const fixture = render();
    await settle(fixture);
    fixture.componentInstance.show(summary, 'view');
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('app-customer-request-dialog .modal-dialog')).not.toBeNull();
    expect(html.textContent).not.toContain('شروع استعلام');
  });
});

describe('collateral step (rendered)', () => {
  it('shows the cash share, both deposit lists and no English words once the inquiries passed', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CustomerRequestsApi,
          useValue: {
            details: () => of({ request: summary, companions: [] }),
            latestInquiryRun: () => of(null),
            terms: () => of({ issuanceFee: 1500000 }),
            startInquiries: () => of({ runId: 'x', status: 'FINISHED', decision: 'PROCEED', inquiries: [] }),
            deposits: () =>
              of([
                { number: 'D-100', priceClass: 'CHEAP', availableBalance: 5000000000, allowedFor: ['CASH', 'PLEDGE'] },
                { number: 'D-300', priceClass: 'EXPENSIVE', availableBalance: 3000000000, allowedFor: ['PLEDGE'] },
              ]),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(CustomerRequestDialog);
    fixture.componentRef.setInput('requestId', 'r1');
    await settle(fixture);
    fixture.componentInstance.start();
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    // «شرایط و ضوابط» first: the collateral comes only after «قبول شرایط» and «ادامه» (UC-AZS-9, steps 5 and 6)
    expect(html.textContent).toContain('شرایط و ضوابط');
    expect(html.querySelector('app-collateral-panel')).toBeNull();
    fixture.componentInstance.acceptTerms();
    expect(fixture.componentInstance.termsAccepted()).toBe(false);
    fixture.componentInstance.termsTicked.set(true);
    fixture.componentInstance.acceptTerms();
    await settle(fixture);
    await settle(fixture);
    expect(html.querySelector('app-collateral-panel')).not.toBeNull();
    const text = html.textContent ?? '';
    for (const label of ['انتخاب وثیقه', 'سهم وجه نقد', 'سپرده‌های وجه نقد', 'سپرده‌های توثیق', 'محاسبهٔ وثیقه']) expect(text).toContain(label);
    expect(html.querySelectorAll('.collateral__item').length).toBeGreaterThanOrEqual(3); // one cash row, two pledge rows
    expect(visibleLatinWords(html)).toEqual([]);
    fixture.componentInstance.close();
  });
});

describe('customer request dialog (rendered)', () => {
  it('lists all nine inquiries once a run has started', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CustomerRequestsApi,
          useValue: {
            details: () => of({ request: summary, companions: [] }),
            latestInquiryRun: () => of(null),
            terms: () => of({ issuanceFee: 1500000 }),
            startInquiries: () => of({ runId: 'x', status: 'RUNNING', inquiries: [] }),
            inquiryRun: () => of({ runId: 'x', status: 'RUNNING', inquiries: [] }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(CustomerRequestDialog);
    fixture.componentRef.setInput('requestId', 'r1');
    await settle(fixture);
    fixture.componentInstance.start();
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelectorAll('.inquiry__item')).toHaveLength(9);
    expect(html.textContent).toContain('در حال انجام');
    fixture.componentInstance.close();
  });
});
