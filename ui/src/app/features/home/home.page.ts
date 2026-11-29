import { ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { CurrentUserStore, AccessControl } from '../authentication/current-user.store';
import { APP_ACCESS } from '../authentication/access-policy';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeaderComponent } from '@sbui/layout';
import { CardComponent } from '@sbui/patterns';
import { IconComponent } from '@sbui/ui';

@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, CardComponent, IconComponent],
  templateUrl: './home.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
/** Customize application landing content and quick links in home.page.html. */
export class HomePage {
  private readonly auth = inject(CurrentUserStore);
  readonly canReadMasterData = () => this.access.can(APP_ACCESS.masterData);
  private readonly access = inject(AccessControl);
  readonly errorMessage = signal('');
  readonly denied = toSignal(inject(ActivatedRoute).queryParamMap.pipe(map((params) => params.get('denied') === 'true')), { initialValue: false });

  async logout(): Promise<void> {
    try { await this.auth.logout(); }
    catch { this.errorMessage.set('نشست محلی بسته شد؛ ارتباط با سرور برقرار نشد.'); }
  }

  readonly displayName = "آسان ضمان";
}
