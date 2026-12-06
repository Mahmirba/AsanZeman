import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { RegisterRequestDialog } from '../register/register-request.dialog';

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل آژانس' }, { label: 'ثبت درخواست صدور ضمانت‌نامه' }];

/**
 * «ثبت درخواست صدور ضمانت‌نامه بازگشت از سفر» from the menu (SRS UC-AZS-8, step 1): the registration form opens at once;
 * leaving it goes to the tracking list, where the new request is.
 */
@Component({
  selector: 'app-register-page',
  standalone: true,
  imports: [PageHeaderComponent, RegisterRequestDialog],
  template: `
    <main class="page">
      <sbui-page-header
        title="ثبت درخواست صدور ضمانت‌نامه بازگشت از سفر"
        description="مشتری را با کد ملی جستجو کنید، اطلاعات ضمانت‌نامه و همراهان را وارد کنید، پیش‌نمایش را ببینید و ثبت نهایی کنید."
        ariaLabel="مسیر صفحه"
        [items]="breadcrumbs"
      />
      <app-register-request-dialog [open]="true" (closed)="leave()" />
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterPage {
  private readonly router = inject(Router);
  readonly breadcrumbs = breadcrumbs;

  leave(): void {
    void this.router.navigate(['/requests']);
  }
}
