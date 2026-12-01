import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { Observable, firstValueFrom, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiSuccessEnvelope } from '../interface/home.interface';
import { QrScanResult } from '../interface/qr-code.interface';
import { QrScannerDialogComponent } from '../components/qr-scanner-dialog/qr-scanner-dialog.component';
import { LoginRequiredDialogComponent } from '../components/login-required-dialog/login-required-dialog.component';
import { ReadRewardToastComponent } from '../components/read-reward-toast/read-reward-toast.component';
import { extractCityPenhaQrCode, isOnExperiencePage } from '../utils/qr-code-parse';
import { apiErrorMessage } from '../utils/api-error-message';
import { FeedbackService } from './feedback.service';
import { MissionFeedbackService } from './mission-feedback.service';

export const QR_ALREADY_SCANNED_MSG =
  'Os pontos deste QR code são liberados uma vez por dia. Volte amanhã!';
export const QR_NOT_CITYPENHA_MSG = 'Este QR code não é do CityPenha.';

@Injectable({ providedIn: 'root' })
export class QrCheckinService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly feedback = inject(FeedbackService);
  private readonly missionFeedback = inject(MissionFeedbackService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly api = environment.apiUrl.replace(/\/$/, '');

  scanCode(code: string): Observable<QrScanResult> {
    return this.http
      .post<ApiSuccessEnvelope<QrScanResult>>(`${this.api}/qr-codes/scan`, { code })
      .pipe(map((r) => r.data));
  }

  /** Abre o scanner (nav / página do evento). */
  async openScanner(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    if (!this.auth.currentUser) {
      this.dialog.open(LoginRequiredDialogComponent, {
        data: { points: 50, actionLabel: 'escanear o QR Code' },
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

  /** Fluxo da rota `/qr/:code` (câmera nativa / deep link). */
  async redeemCode(code: string): Promise<QrScanResult | null> {
    if (!isPlatformBrowser(this.platformId)) return null;

    if (!this.auth.currentUser) {
      this.dialog.open(LoginRequiredDialogComponent, {
        data: {
          points: 50,
          actionLabel: 'resgatar o QR Code',
        },
      });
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
      this.applyScanResult(res);
      return res;
    } catch (err) {
      this.feedback.showError(this.scanErrorMessage(err));
      return null;
    }
  }

  applyScanResult(res: QrScanResult): void {
    if (res.missions) {
      this.missionFeedback.handleMissionsUpdate(res.missions as never);
    }

    if (res.status === 'granted') {
      if (res.xpGranted > 0) {
        this.showXpToast(res.xpGranted);
      } else if (res.coinsGranted > 0) {
        this.feedback.showSuccess(`+${res.coinsGranted} moedas`);
      } else {
        this.feedback.showSuccess('Check-in registrado!');
      }
    } else {
      this.feedback.showError(QR_ALREADY_SCANNED_MSG, 4500);
    }

    this.maybeNavigateToExperience(res.experience.slug);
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
        return 'Este QR Code expirou e não dá mais pontos.';
      }
      if (reason === 'invalid') {
        return 'Este QR Code é inválido ou não está mais ativo.';
      }
      return 'QR Code não encontrado.';
    }
    return apiErrorMessage(err, 'Não foi possível registrar o check-in.');
  }

  private showXpToast(points: number): void {
    try {
      this.snackBar.openFromComponent(ReadRewardToastComponent, {
        data: { points },
        duration: 3500,
        horizontalPosition: 'right',
        verticalPosition: 'bottom',
        panelClass: ['read-reward-snackbar'],
      });
    } catch {
      this.feedback.showSuccess(`+${points} XP`);
    }
  }
}
