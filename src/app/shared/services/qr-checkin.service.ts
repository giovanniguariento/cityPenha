import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { Observable, firstValueFrom, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiSuccessEnvelope, BadgeApiItem, MissionApiItem, UserLevel } from '../interface/home.interface';
import { QrCodePreview, QrScanResult } from '../interface/qr-code.interface';
import { QrScannerDialogComponent } from '../components/qr-scanner-dialog/qr-scanner-dialog.component';
import { LoginRequiredDialogComponent } from '../components/login-required-dialog/login-required-dialog.component';
import { extractCityPenhaQrCode, isOnExperiencePage } from '../utils/qr-code-parse';
import { apiErrorMessage } from '../utils/api-error-message';
import { AuthIntentService } from './auth-intent.service';
import { CelebrationService } from './celebration.service';
import { FeedbackService } from './feedback.service';
import { GamificationStateService } from './gamification-state.service';
import { MissionFeedbackService } from './mission-feedback.service';

export const QR_ALREADY_SCANNED_MSG =
  'Check-in de hoje já feito ✓ Volte amanhã para ganhar novamente';
export const QR_NOT_CITYPENHA_MSG = 'Este QR code não é do CityPenha.';

@Injectable({ providedIn: 'root' })
export class QrCheckinService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly feedback = inject(FeedbackService);
  private readonly celebration = inject(CelebrationService);
  private readonly gamification = inject(GamificationStateService);
  private readonly missionFeedback = inject(MissionFeedbackService);
  private readonly authIntent = inject(AuthIntentService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly api = environment.apiUrl.replace(/\/$/, '');

  scanCode(code: string): Observable<QrScanResult> {
    return this.http
      .post<ApiSuccessEnvelope<QrScanResult>>(`${this.api}/qr-codes/scan`, { code })
      .pipe(map((r) => r.data));
  }

  /** Public preview for anonymous `/qr/:code` screens (no writes). */
  previewCode(code: string): Observable<QrCodePreview> {
    const encoded = encodeURIComponent(code.trim());
    return this.http
      .get<ApiSuccessEnvelope<QrCodePreview>>(`${this.api}/qr-codes/${encoded}/preview`)
      .pipe(map((r) => r.data));
  }

  /** Abre o scanner (nav / página do evento). */
  async openScanner(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    if (!this.auth.currentUser) {
      this.dialog.open(LoginRequiredDialogComponent, {
        data: {
          action: 'qr',
          returnUrl: this.router.url,
        },
      });
      return;
    }

    const ref = this.dialog.open(QrScannerDialogComponent, {
      panelClass: 'qr-scanner-dialog-panel',
      maxWidth: '100vw',
      width: '100vw',
      height: '100dvh',
      maxHeight: '100dvh',
      autoFocus: false,
      restoreFocus: true,
    });

    const result = await firstValueFrom(ref.afterClosed());
    if (!result || result.kind !== 'scanned') return;
    await this.handleRawPayload(result.raw);
  }

  /**
   * Authenticated redeem for `/qr/:code` or the in-app scanner.
   * Guests should use the dedicated QR preview CTA instead of this dialog path.
   */
  async redeemCode(code: string, opts?: { openLoginDialog?: boolean }): Promise<QrScanResult | null> {
    if (!isPlatformBrowser(this.platformId)) return null;

    if (!this.auth.currentUser) {
      if (opts?.openLoginDialog !== false) {
        const normalized = extractCityPenhaQrCode(code) ?? (code.trim() || null);
        const returnUrl = normalized
          ? this.authIntent.sanitizeReturnUrl(`/qr/${normalized}`)
          : this.authIntent.sanitizeReturnUrl(this.router.url);
        this.dialog.open(LoginRequiredDialogComponent, {
          data: {
            action: 'qr',
            returnUrl,
            ...(normalized
              ? { pendingAction: { type: 'qr-checkin' as const, code: normalized } }
              : {}),
          },
        });
      }
      return null;
    }

    const normalized = extractCityPenhaQrCode(code) ?? (code.trim() || null);
    if (!normalized) {
      this.feedback.showError(QR_NOT_CITYPENHA_MSG);
      return null;
    }

    return this.submitAndFeedback(normalized);
  }

  async handleRawPayload(raw: string): Promise<QrScanResult | null> {
    const code = extractCityPenhaQrCode(raw);
    if (!code) {
      this.feedback.showError(QR_NOT_CITYPENHA_MSG);
      return null;
    }
    return this.submitAndFeedback(code);
  }

  private async submitAndFeedback(code: string): Promise<QrScanResult | null> {
    try {
      this.missionFeedback.invalidatePendingSeed();
      const res = await firstValueFrom(this.scanCode(code));
      await this.applyScanResult(res);
      return res;
    } catch (err) {
      this.feedback.showError(this.scanErrorMessage(err));
      return null;
    }
  }

  async applyScanResult(res: QrScanResult): Promise<void> {
    if (res.status === 'granted') {
      const diff = this.gamification.applyWriteSnapshot({
        user: res.user,
        level: res.level as UserLevel | null,
        badges: res.badges as BadgeApiItem[] | null,
        rewards: res.rewards as never,
      });
      const { newlyCompleted } = this.missionFeedback.consumeMissionUpdate(
        res.missions as MissionApiItem[] | null,
        res.rewards
      );

      const result = await this.celebration.openQrCheckinSuccess(res, {
        newlyCompleted,
        diff,
      });

      if (result?.action === 'view-experience' && result.slug) {
        await this.router.navigate(['/experiencias', result.slug]);
        return;
      }
      if (result?.action === 'home') {
        await this.router.navigate(['/home']);
      }
      // dismiss / null: stay put — no abrupt mid-celebration redirect
      return;
    }

    // already_scanned_today — neutral info, never showError
    const slug = res.experience?.slug;
    this.celebration.showInfo(QR_ALREADY_SCANNED_MSG, 4500);

    // Soft navigate only when not already on the experience page
    if (slug && !isOnExperiencePage(this.router.url, slug)) {
      // Delay slightly so the info toast is visible; still avoid "error" UX
      setTimeout(() => {
        void this.router.navigate(['/experiencias', slug]);
      }, 1200);
    }
  }

  maybeNavigateToExperience(slug: string): void {
    if (!slug) return;
    if (isOnExperiencePage(this.router.url, slug)) return;
    void this.router.navigate(['/experiencias', slug]);
  }

  scanErrorMessage(err: unknown): string {
    if (err instanceof HttpErrorResponse && err.status === 404) {
      const details = err.error?.details;
      const reason =
        details && typeof details === 'object' && details !== null && 'reason' in details
          ? String((details as { reason?: unknown }).reason)
          : '';
      if (reason === 'expired') {
        return 'Este QR Code expirou e não dá mais XP nem moedas.';
      }
      if (reason === 'invalid') {
        return 'Este QR Code é inválido ou não está mais ativo.';
      }
      return 'QR Code não encontrado.';
    }
    return apiErrorMessage(err, 'Não foi possível registrar o check-in.');
  }
}
