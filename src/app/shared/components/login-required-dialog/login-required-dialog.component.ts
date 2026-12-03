import { ChangeDetectionStrategy, Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';
import {
  AuthIntentService,
  PendingAuthAction,
} from '../../services/auth-intent.service';

/** Contextual gate copy — never invent XP for actions that don't grant it. */
export type LoginGateAction =
  | 'read'
  | 'comment'
  | 'like'
  | 'save'
  | 'qr'
  | 'frequency'
  | 'missions';

export interface LoginRequiredDialogData {
  /** Preferred explicit action context. */
  action?: LoginGateAction;
  /** Direct XP for read/comment when known from backend config. */
  xpAmount?: number;
  /**
   * Legacy alias for `xpAmount` (read/comment). Ignored for like/save/qr.
   * @deprecated Prefer `xpAmount` + `action`.
   */
  points?: number;
  /**
   * Legacy free-text label used to infer action when `action` is omitted.
   * @deprecated Prefer `action`.
   */
  actionLabel?: string;
  noRedirect?: boolean;
  isFrequencyContext?: boolean;
  isMissionsGateContext?: boolean;
  /** Current route to resume after auth (validated by AuthIntentService). */
  returnUrl?: string;
  /** Optional one-shot action to replay after login. */
  pendingAction?: PendingAuthAction;
}

const REDEMPTION_COPY =
  'Acumule moedas hoje para trocar por benefícios de comércios locais em breve';

@Component({
  selector: 'app-login-required-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatIconModule],
  templateUrl: './login-required-dialog.component.html',
  styleUrls: ['./login-required-dialog.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginRequiredDialogComponent {
  readonly redemptionCopy = REDEMPTION_COPY;
  readonly action: LoginGateAction;
  readonly xpAmount: number;
  /** When true, buttons only close the dialog without navigating. */
  noRedirect = false;
  private returnUrl = '/home';

  constructor(
    private router: Router,
    private dialogRef: MatDialogRef<LoginRequiredDialogComponent>,
    private authIntent: AuthIntentService,
    @Inject(MAT_DIALOG_DATA) public data: LoginRequiredDialogData | null
  ) {
    this.action = this.resolveAction(data);
    const rawXp = data?.xpAmount ?? data?.points;
    this.xpAmount =
      typeof rawXp === 'number' && Number.isFinite(rawXp) && rawXp > 0
        ? Math.floor(rawXp)
        : this.action === 'comment'
          ? 1
          : 10;

    if (data?.noRedirect === true) {
      this.noRedirect = true;
    }
    this.returnUrl = this.authIntent.sanitizeReturnUrl(
      data?.returnUrl ?? this.router.url
    );
    if (data?.pendingAction) {
      this.authIntent.setPendingAction(data.pendingAction);
    }
  }

  get mainText(): string {
    switch (this.action) {
      case 'frequency':
        return 'Com uma conta, você ganha XP e moedas entrando todo dia no site e lendo uma notícia.';
      case 'missions':
        return 'Para acessar as missões e usar os recursos da sua conta, você precisa estar logado.';
      case 'comment':
        return `Entre para comentar e ganhar +${this.xpAmount} XP por comentário.`;
      case 'like':
        return 'Entre para curtir e avançar em missões que dão XP e moedas.';
      case 'save':
        return 'Salve matérias e avance em missões que dão XP e moedas.';
      case 'qr':
        return 'Escaneie QR codes em eventos para ganhar XP e moedas.';
      case 'read':
      default:
        return `+${this.xpAmount} XP por leitura concluída — entre para creditá-los na sua conta.`;
    }
  }

  get subText(): string {
    if (this.action === 'missions') {
      return `Com login, você acumula XP e moedas em missões e leituras. ${REDEMPTION_COPY}.`;
    }
    return `${REDEMPTION_COPY}.`;
  }

  close() {
    this.dialogRef.close('cancel');
  }

  login() {
    this.dialogRef.close('login');
    if (!this.noRedirect) {
      void this.router.navigate(['/login'], {
        queryParams: this.authIntent.returnUrlQueryParams(this.returnUrl),
      });
    }
  }

  private resolveAction(data: LoginRequiredDialogData | null): LoginGateAction {
    if (data?.action) return data.action;
    if (data?.isFrequencyContext) return 'frequency';
    if (data?.isMissionsGateContext) return 'missions';

    const label = (data?.actionLabel ?? '').toLowerCase();
    if (
      label.includes('qr') ||
      label.includes('check-in') ||
      label.includes('checkin') ||
      label.includes('escanear')
    ) {
      return 'qr';
    }
    if (label.includes('curtir')) return 'like';
    if (label.includes('salvar') || label.includes('guarde')) return 'save';
    if (label.includes('comentar') || label.includes('comentário')) return 'comment';
    return 'read';
  }
}
