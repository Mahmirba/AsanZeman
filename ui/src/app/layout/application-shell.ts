import { ChangeDetectionStrategy, Component, signal, inject, effect, DestroyRef, Injector, afterNextRender, computed, ElementRef, viewChild } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { Router, NavigationEnd, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { IconComponent, ButtonComponent, AvatarComponent, PopoverComponent, PopoverTriggerDirective } from '@sbui/ui';
import { CurrentUserStore, AccessControl } from '../features/authentication/current-user.store';
import { AgencyProfileStore } from '../api/agency-profile.store';
import { filterApplicationShellNavigation } from '@sbui/templates';
import { primaryNavigation, productIdentity, systemName } from './navigation';

@Component({
  selector: 'app-application-shell',
  standalone: true,
  host: { '(window:resize)': 'syncViewport()', '(document:keydown.escape)': 'closeMobileNavigation()' },
  imports: [
    CdkTrapFocus,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    IconComponent,
    ButtonComponent,
    AvatarComponent,
    PopoverComponent,
    PopoverTriggerDirective,
  ],
  templateUrl: './application-shell.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
/** Owns responsive navigation and focus behavior; feature pages render through its outlet. */
export class ApplicationShell {
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  readonly desktopNavigation = signal(this.document.defaultView?.matchMedia('(min-width: 64rem)').matches ?? true);

  syncViewport(): void {
    const desktop = this.document.defaultView?.matchMedia(this.layoutDesktopMediaQuery()).matches ?? true;
    this.desktopNavigation.set(desktop);
    if (desktop) this.closeMobileNavigation();
  }

  constructor() {
    const router = inject(Router);
    const updateNavigation = () => {
      const path = router.url.split(/[?#]/)[0];
      const group = this.navigation.find((item) => item.children?.some((child) => child.path === path));
      this.expandedNavigation.set(group?.label ?? null);
    };
    const subscription = router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) { updateNavigation(); this.closeMobileNavigation(); }
    });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
    updateNavigation();
    effect((onCleanup) => {
      if (!this.mobileNavigationOpen()) return;
      const previous = this.document.body.style.overflow;
      this.document.body.style.overflow = 'hidden';
      onCleanup(() => { this.document.body.style.overflow = previous; });
    });
  }

  readonly product = productIdentity;
  readonly systemName = systemName;
  private readonly access = inject(AccessControl);
  readonly visibleNavigation = computed(() => filterApplicationShellNavigation(primaryNavigation, (rule) => this.access.can(rule)));
  get navigation() { return this.visibleNavigation(); }
  readonly sidebarCollapsed = signal(false);
  readonly mobileNavigationOpen = signal(false);
  readonly expandedNavigation = signal<string | null>(null);

  toggleSubmenu(label: string): void {
    if (this.desktopNavigation() && this.sidebarCollapsed()) {
      this.sidebarCollapsed.set(false);
      this.expandedNavigation.set(label);
      return;
    }
    this.expandedNavigation.update((expanded) =>
      expanded === label ? null : label,
    );
  }

  toggleNavigation(): void {
    if (this.desktopNavigation()) {
      this.sidebarCollapsed.update((collapsed) => !collapsed);
      return;
    }
    this.mobileNavigationOpen.update((open) => !open);
  }

  private layoutDesktopMediaQuery(): string {
    if (typeof globalThis.document === 'undefined') {
      return '(min-width: 64rem)';
    }

    const breakpoint = globalThis
      .getComputedStyle(globalThis.document.documentElement)
      .getPropertyValue('--sbui-layout-breakpoint-desktop')
      .trim();

    return '(min-width: ' + (breakpoint || '64rem') + ')';
  }

  closeMobileNavigation(): void {
    const wasOpen = this.mobileNavigationOpen();
    this.mobileNavigationOpen.set(false);
    if (wasOpen) afterNextRender(() => this.document.querySelector<HTMLButtonElement>('.app-shell__menu-button')?.focus(), { injector: this.injector });
  }

  private readonly auth = inject(CurrentUserStore);
  readonly currentUser = this.auth.currentUser;
  private readonly agencyProfile = inject(AgencyProfileStore);
  /** Load the agency's name and code after sign-in, and forget them at sign-out. */
  private readonly syncProfile = effect(() => {
    if (this.auth.authenticated() && this.auth.panel() === 'agency') this.agencyProfile.ensureLoaded();
    else this.agencyProfile.clear();
  });
  /** The agency's own name once the profile is loaded; until then the name from the token. */
  readonly agencyName = computed(() => (this.isCustomer() ? 'مشتری' : this.agencyProfile.profile()?.name) || this.currentUser()?.displayName || 'مهمان');
  readonly agencyCode = computed(() => this.agencyProfile.profile()?.code ?? '');
  readonly isCustomer = computed(() => this.auth.panel() === 'customer');
  /** The brand link goes to the signed-in user's own home. */
  readonly homePath = computed(() => (this.isCustomer() ? '/customer/requests' : this.product.homePath));
  readonly userInitials = computed(() =>
    this.currentUser()
      ? this.agencyName()
          .split(/\s+/u)
          .filter(Boolean)
          .slice(0, 2)
          .map((part) => part[0]?.toUpperCase() ?? '')
          .join('')
      : '',
  );

  private readonly profileLogout = viewChild('profileLogout', { read: ElementRef<HTMLElement> });

  focusProfileMenu(open: boolean): void {
    if (open) {
      setTimeout(() => this.profileLogout()?.nativeElement.querySelector('button')?.focus());
    }
  }

  async logout(): Promise<void> {
    try { await this.auth.logout(); } catch { /* Local session is already cleared. */ }
  }

}
