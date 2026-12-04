import { ChangeDetectionStrategy, Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { NewlyEarnedBadge } from '../../services/gamification-state.service';

export interface QrCheckinMissionSummary {
  title: string;
  coinReward: number;
  xpReward: number;
}

export interface QrCheckinSuccessDialogData {
  experienceTitle: string;
  venue?: string | null;
  experienceSlug?: string | null;
  xpGranted: number;
  coinsGranted: number;
  scanDay?: string | null;
  missions: QrCheckinMissionSummary[];
  badges: NewlyEarnedBadge[];
  leveledUp: boolean;
  levelNumber?: number;
  levelTitle?: string | null;
}

export type QrCheckinSuccessDialogResult =
  | { action: 'view-experience'; slug: string }
  | { action: 'home' }
  | { action: 'dismiss' };

@Component({
  selector: 'app-qr-checkin-success-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './qr-checkin-success-dialog.component.html',
  styleUrl: './qr-checkin-success-dialog.component.scss',
})
export class QrCheckinSuccessDialogComponent {
  readonly data: QrCheckinSuccessDialogData;
  shareStatus: string | null = null;

  constructor(
    private readonly dialogRef: MatDialogRef<
      QrCheckinSuccessDialogComponent,
      QrCheckinSuccessDialogResult
    >,
    @Inject(MAT_DIALOG_DATA) data: QrCheckinSuccessDialogData
  ) {
    this.data = data;
  }

  get primaryCta(): string {
    return this.data.experienceSlug ? 'Ver experiência' : 'Ir para o início';
  }

  get shareText(): string {
    const parts = [`Check-in em ${this.data.experienceTitle}`];
    if (this.data.xpGranted > 0) parts.push(`+${this.data.xpGranted} XP`);
    if (this.data.coinsGranted > 0) parts.push(`+${this.data.coinsGranted} moedas`);
    return `${parts.join(' · ')} no CityPenha!`;
  }

  async share(): Promise<void> {
    const text = this.shareText;
    const url = typeof window !== 'undefined' ? window.location.origin : 'https://citypenhadigital.com.br';
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: 'CityPenha', text, url });
        this.shareStatus = 'Compartilhado!';
        return;
      }
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      this.shareStatus = 'Copiado!';
    } catch {
      this.shareStatus = 'Não foi possível compartilhar.';
    }
  }

  primary(): void {
    if (this.data.experienceSlug) {
      this.dialogRef.close({ action: 'view-experience', slug: this.data.experienceSlug });
      return;
    }
    this.dialogRef.close({ action: 'home' });
  }

  dismiss(): void {
    this.dialogRef.close({ action: 'dismiss' });
  }
}
