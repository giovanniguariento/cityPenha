import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Auth, authState } from '@angular/fire/auth';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { take } from 'rxjs';
import { QrCheckinService } from '../../shared/services/qr-checkin.service';
import { NavComponent } from '../../shared/components/nav/nav.component';

@Component({
  selector: 'app-qr-redeem',
  standalone: true,
  imports: [RouterLink, NavComponent],
  templateUrl: './qr-redeem.page.html',
  styleUrl: './qr-redeem.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QrRedeemPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(Auth);
  private readonly qrCheckin = inject(QrCheckinService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly status = signal<'loading' | 'need_login' | 'done' | 'error'>('loading');
  readonly message = signal('Processando QR Code…');

  constructor() {
    if (!isPlatformBrowser(this.platformId)) {
      this.status.set('loading');
      return;
    }

    const code = this.route.snapshot.paramMap.get('code')?.trim() ?? '';
    if (!code) {
      this.status.set('error');
      this.message.set('Código inválido.');
      return;
    }

    authState(this.auth)
      .pipe(
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((user) => {
        if (!user) {
          this.status.set('need_login');
          this.message.set(
            'Faça login para ganhar os pontos deste QR Code. Depois, leia o QR novamente ou volte a este link.'
          );
          void this.qrCheckin.redeemCode(code);
          return;
        }
        void this.runRedeem(code);
      });
  }

  private async runRedeem(code: string): Promise<void> {
    this.status.set('loading');
    this.message.set('Registrando check-in…');
    const res = await this.qrCheckin.redeemCode(code);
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

  goHome(): void {
    void this.router.navigate(['/home']);
  }
}
