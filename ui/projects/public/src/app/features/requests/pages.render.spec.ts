import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AgencyRegistrationApi } from '../../api/agency-registration.api';
import { AgencyRequestDetailsApi, AgencyRequestsApi } from '../../api/agency-requests.api';
import { RequestDetailsDialog } from './details/request-details.dialog';
import { RegisterRequestDialog } from './register/register-request.dialog';
import { RequestsPage } from './requests.page';

/** Latin words in what the user reads; the data itself (names from the bank's services) is not ours to translate. */
function visibleLatinWords(root: HTMLElement, allowed: readonly string[] = []): string[] {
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
  return (text.match(/[A-Za-z]{2,}/gu) ?? []).filter((word) => !allowed.includes(word));
}

const row = {
  id: 'r1',
  trackingCode: '012300420509080001',
  typeLabel: 'صدور ضمانت‌نامه',
  statusLabel: 'صادر شده',
  customerName: 'علی رضایی',
  customerCode: '1000000011',
  amount: 5000000,
  branchName: 'ولیعصر',
  dueDate: '1405/11/15',
  registeredAtJalali: '1405/09/08 10:00:00',
};

const settle = async (fixture: { whenStable(): Promise<unknown>; detectChanges(): void }) => {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
};

describe('requests list page (rendered)', () => {
  function render() {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AgencyRequestsApi, useValue: { list: () => of({ items: [row], total: 1 }), exportCsv: () => of(new Blob()) } },
        { provide: AgencyRegistrationApi, useValue: { branches: () => of([]) } },
      ],
    });
    return TestBed.createComponent(RequestsPage);
  }

  it('uses the page container with a page header and the grid', async () => {
    const fixture = render();
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('main.page')).not.toBeNull();
    expect(html.querySelectorAll('h1')).toHaveLength(1);
    expect(html.querySelector('sbui-page-header')?.textContent).toContain('پیگیری درخواست‌ها');
    expect(html.querySelector('sbui-my-grid')).not.toBeNull();
    expect(html.textContent).toContain('012300420509080001');
  });

  it('shows the refined filter section with Persian labels', async () => {
    const fixture = render();
    await settle(fixture);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    for (const label of ['کد رهگیری', 'نام مشتری', 'کد ملی مشتری', 'شمارهٔ مشتری', 'نوع درخواست', 'ثبت از تاریخ', 'ثبت تا تاریخ']) {
      expect(text).toContain(label);
    }
    expect(text).toContain('اعمال فیلتر');
  });

  it('has the register button in the grid toolbar, and no English words', async () => {
    const fixture = render();
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.textContent).toContain('ثبت درخواست جدید');
    expect(visibleLatinWords(html)).toEqual([]);
  });

  it('opens the details dialog over the list from a row', async () => {
    const fixture = render();
    await settle(fixture);
    fixture.componentInstance.detailsId.set('r1');
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).querySelector('app-request-details-dialog sbui-modal .modal-dialog')).not.toBeNull();
  });

  it('opens the registration dialog over the list', async () => {
    const fixture = render();
    await settle(fixture);
    fixture.componentInstance.registerOpen.set(true);
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('sbui-modal .modal-dialog')).not.toBeNull();
    expect(html.textContent).toContain('ثبت درخواست ضمانت‌نامه بازگشت از سفر');
    expect(html.textContent).toContain('جستجوی مشتری');
    expect(visibleLatinWords(html)).toEqual([]);
  });
});

describe('registration dialog (rendered)', () => {
  it('shows the form, and adds a companion row', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: AgencyRegistrationApi, useValue: { branches: () => of([]) } }] });
    const fixture = TestBed.createComponent(RegisterRequestDialog);
    fixture.componentRef.setInput('open', true);
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.textContent).toContain('کد ملی مشتری');
    expect(html.textContent).toContain('تاریخ سررسید');
    fixture.componentInstance.addCompanion();
    await settle(fixture);
    expect(html.textContent).toContain('همراه 1');
    expect(visibleLatinWords(html)).toEqual([]);
  });

  it('shows the tracking code after a registration', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: AgencyRegistrationApi, useValue: { branches: () => of([]) } }] });
    const fixture = TestBed.createComponent(RegisterRequestDialog);
    fixture.componentRef.setInput('open', true);
    fixture.componentInstance.result.set({ trackingCode: '012300420509080009' });
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('012300420509080009');
  });
});

describe('request details dialog (rendered)', () => {
  function render(status: string) {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AgencyRequestDetailsApi,
          useValue: {
            details: () =>
              of({
                request: { ...row, type: 'ISSUANCE', status },
                companions: [{ fullName: 'سارا رضایی', nationalCode: '1000000028', birthDate: '1380/01/01', passportNumber: 'P1' }],
              }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(RequestDetailsDialog);
    fixture.componentRef.setInput('requestId', 'r1');
    return fixture;
  }

  it('is a modal with a heading, the facts and the companions', async () => {
    const fixture = render('ISSUED');
    await settle(fixture);
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('sbui-modal .modal-dialog')).not.toBeNull();
    expect(html.querySelector('h2#details-title')?.textContent).toContain('012300420509080001');
    expect(html.textContent).toContain('مشخصات درخواست');
    expect(html.textContent).toContain('سارا رضایی');
    expect(html.textContent).toContain('ثبت درخواست ابطال');
    expect(visibleLatinWords(html)).toEqual([]);
  });

  it('shows no action button for a finished request', async () => {
    const fixture = render('REJECTED');
    await settle(fixture);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).not.toContain('ثبت درخواست ابطال');
    expect(text).not.toContain('ثبت درخواست انصراف');
    expect(text).toContain('بستن');
  });

  it('shows nothing while no request is chosen', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: AgencyRequestDetailsApi, useValue: { details: () => of({}) } }] });
    const fixture = TestBed.createComponent(RequestDetailsDialog);
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).querySelector('.modal-dialog')).toBeNull();
  });
});
