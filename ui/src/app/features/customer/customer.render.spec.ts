import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ArcaptchaProvider } from '../authentication/arcaptcha';
import { CustomerRequestsApi } from '../../api/customer-requests.api';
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

const summary = {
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
};

describe('customer login page (rendered)', () => {
  function render() {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: HttpClient, useValue: {} }, { provide: ArcaptchaProvider, useValue: { token: () => Promise.resolve('t') } }],
    });
    return TestBed.createComponent(CustomerLoginPage);
  }

  it('asks for the user name and password first, in Persian', async () => {
    const fixture = render();
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.textContent).toContain('پنل مشتریان');
    expect(html.textContent).toContain('دریافت کد تأیید');
    expect(html.querySelector('#login-username')).not.toBeNull();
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

describe('customer requests page (rendered)', () => {
  const api = {
    list: () => of([summary]),
    details: () => of({ request: summary, companions: [] }),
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
    expect(html.querySelector('sbui-page-header')?.textContent).toContain('درخواست‌های من');
    expect(html.textContent).toContain('012300420509080001');
    expect(html.textContent).toContain('۵٬۰۰۰٬۰۰۰');
    expect(visibleLatinWords(html)).toEqual([]);
  });

  it('opens a request in a dialog over the list, never on another page', async () => {
    const fixture = render();
    await settle(fixture);
    fixture.componentInstance.detailsId.set('r1');
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('app-customer-request-dialog sbui-modal .modal-dialog')).not.toBeNull();
    expect(html.textContent).toContain('شروع استعلام');
    expect(visibleLatinWords(html)).toEqual([]);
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
