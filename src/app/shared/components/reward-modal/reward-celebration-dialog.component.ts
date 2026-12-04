import { ChangeDetectionStrategy, Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { NewlyEarnedBadge } from '../../services/gamification-state.service';

export interface RewardCelebrationDialogData {
  leveledUp: boolean;
  levelNumber: number;
  levelTitle: string | null;
  levelIconUrl: string | null;
  levelUpBonusXp: number;
  levelUpBonusCoins: number;
  badges: NewlyEarnedBadge[];
}

export type RewardCelebrationDialogResult = 'shared' | 'closed';

@Component({
  selector: 'app-reward-celebration-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reward-celebration-dialog.component.html',
  styleUrl: './reward-celebration-dialog.component.scss',
})
export class RewardCelebrationDialogComponent {
  readonly data: RewardCelebrationDialogData;
  shareStatus: string | null = null;

  constructor(
    private readonly dialogRef: MatDialogRef<
      RewardCelebrationDialogComponent,
      RewardCelebrationDialogResult
    >,
    @Inject(MAT_DIALOG_DATA) data: RewardCelebrationDialogData
  ) {
    this.data = data;
  }

  get headline(): string {
    if (this.data.leveledUp) {
      return `Você subiu para o Nível ${this.data.levelNumber}!`;
    }
    if (this.data.badges.length === 1) {
      return 'Nova insígnia desbloqueada!';
    }
    if (this.data.badges.length > 1) {
      return 'Novas insígnias desbloqueadas!';
    }
    return 'Conquista!';
  }

  get shareText(): string {
    if (this.data.leveledUp) {
      const title = this.data.levelTitle ? ` — ${this.data.levelTitle}` : '';
      return `Subi para o Nível ${this.data.levelNumber}${title} no CityPenha!`;
    }
    const badge = this.data.badges[0];
    return badge
      ? `Desbloqueei a insígnia “${badge.title}” no CityPenha!`
      : 'Conquistei uma conquista no CityPenha!';
  }

  close(): void {
    this.dialogRef.close('closed');
  }

  async share(): Promise<void> {
    const text = this.shareText;
    const url = typeof window !== 'undefined' ? window.location.origin : 'https://citypenhadigital.com.br';
    const payload: ShareData = { title: 'CityPenha', text, url };

    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share(payload);
        this.shareStatus = 'Compartilhado!';
        this.dialogRef.close('shared');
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
}
