import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AccessControl } from '../authentication/current-user.store';
import { APP_ACCESS } from '../authentication/access-policy';
import { RouterLink } from '@angular/router';
import { PageHeaderComponent } from '@sbui/layout';
import { CardComponent } from '@sbui/patterns';
import { IconComponent } from '@sbui/ui';

@Component({
  selector: 'app-workspace-page', standalone: true,
  imports: [RouterLink, PageHeaderComponent, CardComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<main class="page workspace-page">
    <sbui-page-header title="فضای کاری" description="مشخصات برنامه و قابلیت‌های نصب‌شده در این نسخه." ariaLabel="مسیر صفحه" [items]="[{ label: 'خانه', href: '/home' }]" />
    <sbui-card label="مشخصات برنامه"><h2 cardHeader>مشخصات برنامه</h2>
      <dl class="workspace-metadata"><div><dt>نام سامانه</dt><dd>{{ metadata.name }}</dd></div><div><dt>شناسه برنامه</dt><dd><bdi>{{ metadata.identifier }}</bdi></dd></div><div><dt>نسخه برنامه</dt><dd><bdi>{{ metadata.version }}</bdi></dd></div><div><dt>قابلیت‌های نصب‌شده</dt><dd>{{ metadata.capabilities.length }}</dd></div></dl>
    </sbui-card>
    <section class="workspace-grid" aria-label="بخش‌های سامانه">
  <sbui-card label="خانه"><h2 cardHeader>خانه</h2><p>به صفحه اصلی و دسترسی‌های سریع سامانه برگردید.</p><a cardActions routerLink="/home">بازگشت به خانه <sbui-icon name="chevron-left" size="sm" /></a></sbui-card></section>
    <sbui-card label="قابلیت‌های برنامه"><h2 cardHeader>قابلیت‌های برنامه</h2><p>این فهرست از تنظیمات ثبت‌شده هنگام تولید برنامه تهیه شده است؛ وضعیت اتصال به سرویس‌ها را نشان نمی‌دهد.</p>
      <ul class="workspace-capabilities">@for (capability of metadata.capabilities; track capability.id) { <li><bdi>{{ capability.id }}</bdi><bdi>{{ capability.version }}</bdi></li> }</ul>
    </sbui-card>
  </main>`,
})
export class WorkspacePage {
  private readonly access = inject(AccessControl);
  readonly canReadMasterData = () => this.access.can(APP_ACCESS.masterData);
  // Build-time manifest snapshot, not a live backend health or permission report.
  readonly metadata: { readonly name: string; readonly identifier: string; readonly version: string; readonly capabilities: readonly { readonly id: string; readonly version: string }[] } = {"name":"آسان ضمان","identifier":"asanzeman-ui","version":"0.1.0","capabilities":[{"id":"platform.auth","version":"1.0.2"},{"id":"platform.http","version":"1.0.2"},{"id":"platform.permissions","version":"1.0.2"},{"id":"template.application-shell","version":"1.0.8"},{"id":"template.authentication","version":"1.0.8"}]};
}
