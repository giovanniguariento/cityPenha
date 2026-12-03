import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Auth, authState } from '@angular/fire/auth';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, take } from 'rxjs';
import { AuthIntentService } from '../../shared/services/auth-intent.service';
import { QrCheckinService } from '../../shared/services/qr-checkin.service';
import { QrCodePreview } from '../../shared/interface/qr-code.interface';
import { NavComponent } from '../../shared/components/nav/nav.component';

type QrRedeemStatus =
  | 'loading'
  | 'need_login'
  | 'redeeming'
  | 'done'
  | 'invalid'
  | 'error';

@Component({
  selector: 'app-qr-redeem',
  standalone: true,
  imports: [NavComponent],
  templateUrl: './qr-redeem.page.html',
  styleUrl: './qr-redeem.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QrRedeemPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(Auth);
  private readonly qrCheckin = inject(QrCheckinService);
  private readonly authIntent = inject(AuthIntentService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly status = signal<QrRedeemStatus>('loading');
  readonly message = signal('Carregando QR Code…');
  readonly preview = signal<QrCodePreview | null>(null);
  private code = '';

  readonly rewardLabel = computed(() => {
    const p = this.preview();
    if (!p) return '';
    const parts: string[] = [];
    if (p.xpReward > 0) parts.push(`+${p.xpReward} XP`);
    if (p.coinReward > 0) parts.push(`+${p.coinReward} moedas`);
    return parts.join(' · ');
  });

  constructor() {
    if (!isPlatformBrowser(this.platformId)) {
      this.status.set('loading');
      return;
    }

    this.code = this.route.snapshot.paramMap.get('code')?.trim() ?? '';
    if (!this.code) {
      this.status.set('invalid');
      this.message.set('Este QR Code é inválido ou não está mais ativo.');
      return;
    }

    authState(this.auth)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => {
        if (!user) {
          void this.loadAnonymousPreview(this.code);
          return;
        }
        void this.runAuthenticatedFlow(this.code);
      });
  }

  loginAndCheckIn(): void {
    const code = this.code;
    if (!code) return;
    this.authIntent.setPendingAction({ type: 'qr-checkin', code });
    const returnUrl = this.authIntent.sanitizeReturnUrl(`/qr/${code}`);
    void this.router.navigate(['/login'], {
      queryParams: this.authIntent.returnUrlQueryParams(returnUrl),
    });
  }

  goHome(): void {
    void this.router.navigate(['/home']);
  }

  private async loadAnonymousPreview(code: string): Promise<void> {
    this.status.set('loading');
    this.message.set('Carregando evento…');
    try {
      const preview = await firstValueFrom(this.qrCheckin.previewCode(code));
      this.preview.set(preview);
      this.status.set('need_login');
      this.message.set('Faça login para registrar o check-in deste evento.');
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) {
        this.status.set('invalid');
        this.message.set('Este QR Code é inválido ou não está mais ativo.');
        return;
      }
      this.status.set('error');
      this.message.set('Não foi possível carregar este QR Code. Tente novamente.');
    }
  }

  private async runAuthenticatedFlow(code: string): Promise<void> {
    const pending = this.authIntent.peekPendingAction();
    if (pending?.type === 'qr-checkin' && pending.code === code) {
      this.authIntent.consumePendingAction();
    }

    this.status.set('redeeming');
    this.message.set('Registrando check-in…');
    const res = await this.qrCheckin.redeemCode(code, { openLoginDialog: false });
    if (!res) {
      this.status.set('error');
      this.message.set('Não foi possível concluir o check-in.');
      return;
    }
    this.status.set('done');
    this.message.set(
      res.status === 'granted'
        ? `Check-in ok! +${res.xpGranted} XP`
        : 'Check-in já registrado hoje. Redirecionando…'
    );
  }
}
