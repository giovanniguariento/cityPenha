import { ChangeDetectionStrategy, Component, Inject, PLATFORM_ID, inject } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { BadgeApiItem } from '../../../shared/interface/home.interface';
import { FeedbackService } from '../../../shared/services/feedback.service';

export interface BadgeDetailDialogData {
  badge: BadgeApiItem;
}

@Component({
  selector: 'app-badge-detail-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule],
  templateUrl: './badge-detail-dialog.component.html',
  styleUrl: './badge-detail-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BadgeDetailDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<BadgeDetailDialogComponent>);
  private readonly feedback = inject(FeedbackService);
  private readonly platformId = inject(PLATFORM_ID);

  readonly badge: BadgeApiItem;

  constructor(@Inject(MAT_DIALOG_DATA) data: BadgeDetailDialogData) {
    this.badge = data.badge;
  }

  get earnedLabel(): string | null {
    if (!this.badge.earned || !this.badge.earnedAt) return null;
    const d = new Date(this.badge.earnedAt);
    if (!Number.isFinite(d.getTime())) return null;
    return `Conquistada em ${d.toLocaleDateString('pt-BR')}`;
  }

  get progressPercent(): number {
    const threshold = this.badge.threshold;
    const progress = this.badge.progress;
    if (threshold == null || threshold <= 0 || progress == null) return 0;
    return Math.max(0, Math.min(100, Math.round((progress / threshold) * 100)));
  }

  get remainingLabel(): string {
    const threshold = this.badge.threshold;
    const progress = this.badge.progress ?? 0;
    if (threshold == null || threshold <= 0) {
      return 'Em progresso';
    }
    const remaining = Math.max(0, threshold - progress);
    return `Faltam ${remaining} para desbloquear`;
  }

  badgeInitial(): string {
    const title = this.badge.title?.trim() || '';
    return title ? title.charAt(0).toUpperCase() : '?';
  }

  close(): void {
    this.dialogRef.close();
  }

  async share(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    const title = this.badge.title;
    const text = `Conquistei a medalha "${title}" no CityPenha!`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, text });
        return;
      }
    } catch {
      // fall through
    }
    try {
      await navigator.clipboard.writeText(text);
      this.feedback.showSuccess('Texto copiado!');
    } catch {
      this.feedback.showError('Não foi possível compartilhar a medalha.');
    }
  }
}
